"""
infrastructure/pipeline_runner.py — Ejecuta el pipeline en un proceso separado.

Responsabilidad unica: lanzar pipeline.py como subproceso y leer su salida.
No contiene logica de negocio — eso vive en src/ del pipeline.

IMPORTANTE: Usa threading.Thread + subprocess.Popen (NO asyncio.create_task)
porque las tareas asyncio se garbage-collectan cuando el handler HTTP retorna,
matando silenciosamente el subprocess.

REGLA: Este archivo nunca importa de services/ o routers/.
"""
import asyncio
import json
import logging
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path

from backend.app.config import settings
from src.config import settings as pipeline_settings

_log = logging.getLogger("pipeline_runner")

# Registro de subprocesos activos — permite cancelación desde el router
_procesos_activos: dict[str, subprocess.Popen] = {}


def cancelar_pipeline(nombre: str) -> bool:
    """
    Cancela el pipeline activo del run dado (síncrono).

    1. Envía SIGTERM al subproceso.
    2. Espera hasta 3 s a que termine.
    3. Elimina data/runs/{nombre}/ para no dejar residuos.
    """
    proc = _procesos_activos.pop(nombre, None)
    had_proc = False
    if proc and proc.poll() is None:
        had_proc = True
        proc.terminate()
        try:
            proc.wait(timeout=3.0)
        except subprocess.TimeoutExpired:
            proc.kill()

    import time as _time
    run_dir = settings.RUNS_DIR / nombre
    if run_dir.exists():
        for attempt in range(4):
            try:
                shutil.rmtree(run_dir)
                break
            except Exception:
                if attempt < 3:
                    _time.sleep(0.5)
    return had_proc


def _run_pipeline_thread(
    nombre: str,
    fuente: str,
    ruta_dataset: str | None,
    tamano_mb: int | None = None,
):
    """
    Función que corre en un thread separado.
    Lanza subprocess.Popen y escribe stdout linea-a-linea a pipeline.log
    para que el WebSocket pueda hacer tail en tiempo real.
    """
    python = sys.executable
    pipeline_py = str(settings.PIPELINE_ROOT / "pipeline.py")

    cmd = [python, "-u", pipeline_py, "--fuente", fuente, "--nombre", nombre]
    if ruta_dataset:
        cmd += ["--ruta", ruta_dataset]
    if tamano_mb:
        cmd += ["--limite", str(tamano_mb * 160)]

    run_dir  = settings.RUNS_DIR / nombre
    log_path = run_dir / "pipeline.log"

    _log.info("THREAD: Lanzando pipeline '%s' cmd=%s", nombre, " ".join(cmd))

    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(settings.PIPELINE_ROOT),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        _procesos_activos[nombre] = proc

        with open(log_path, "w", encoding="utf-8") as log_file:
            for raw_line in proc.stdout:
                decoded = raw_line.decode("utf-8", errors="replace")
                log_file.write(decoded)
                log_file.flush()

        proc.wait(timeout=settings.PIPELINE_TIMEOUT_SECONDS)
        exito = proc.returncode == 0

        if exito:
            _log.info("Pipeline '%s' completado exitosamente.", nombre)
        else:
            try:
                tail = "\n".join(log_path.read_text(encoding="utf-8").splitlines()[-25:])
            except Exception:
                tail = "(no log)"
            _log.error("Pipeline '%s' falló (exit=%s).\n%s", nombre, proc.returncode, tail)

    except subprocess.TimeoutExpired:
        _log.error("Pipeline '%s' timeout (%ss)", nombre, settings.PIPELINE_TIMEOUT_SECONDS)
        proc.kill()
    except Exception as exc:
        _log.error("Pipeline '%s' error inesperado: %s", nombre, exc)
    finally:
        _procesos_activos.pop(nombre, None)


def lanzar_pipeline_background(
    nombre: str,
    fuente: str,
    ruta_dataset: str | None = None,
    tamano_mb: int | None = None,
):
    """
    Lanza el pipeline en un daemon thread.
    Retorna inmediatamente — el thread corre en background independiente del HTTP.
    """
    t = threading.Thread(
        target=_run_pipeline_thread,
        args=(nombre, fuente, ruta_dataset, tamano_mb),
        daemon=True,
        name=f"pipeline-{nombre}",
    )
    t.start()
    _log.info("Thread '%s' lanzado (id=%s)", t.name, t.ident)


# ─── Streaming de progreso ────────────────────────────────────────────────────

_TOTAL_MODULOS = 6

# Prefijos del stdout del pipeline → nombre canónico del frontend
_PREFIX_MAP = [
    ("Ingesta",               "Ingesta"),
    ("Filtros Heuristicos",   "Filtros Heurísticos"),
    ("Deduplicacion",         "Deduplicación"),
    ("Analisis de Toxicidad", "Toxicidad"),
    ("Deteccion de PII",      "Detección de PII"),
    ("Scorecard",             "Scorecard"),
]

_RE_OK       = re.compile(r"\[OK\]\s+(.+?)\s+completad[ao]\s+en\s+([\d.]+)\s*s")
_RE_FAIL     = re.compile(r"\[X\]\s+(.+?)\s+fall")
_RE_MOD      = re.compile(r"MODULO:\s+([^(]+)")
_RE_DESCARGA = re.compile(r"\[DESCARGA\]\s+([\d.]+)%")


def _normalizar(raw: str) -> str:
    raw = raw.strip()
    for prefix, canonical in _PREFIX_MAP:
        if raw.startswith(prefix):
            return canonical
    return raw


async def ejecutar_pipeline_streaming(
    nombre: str,
    fuente: str = "incluida",
    ruta_dataset: str | None = None,
):
    """
    Async generator: hace tail del pipeline.log que el thread background escribe
    y emite eventos de progreso en tiempo real.

    NO lanza un subproceso — observa el que ya fue lanzado por POST /ejecutar.

    Eventos:
      {"tipo": "descarga", "pct": float}
      {"tipo": "progreso", "modulo": str, "status": "ejecutando"|"completado"|"fallido",
       "duracion": float|None, "pct": int}
      {"tipo": "fin", "exito": bool}
    """
    run_dir = settings.RUNS_DIR / nombre
    log_path = run_dir / "pipeline.log"

    for _ in range(120):
        if log_path.exists() and log_path.stat().st_size > 0:
            break
        await asyncio.sleep(1)

    if not log_path.exists():
        yield {"tipo": "fin", "exito": False, "error": "Timeout esperando pipeline"}
        return

    completados = 0
    pos = 0

    while True:
        try:
            with open(log_path, "r", encoding="utf-8", errors="replace") as f:
                f.seek(pos)
                new_content = f.read()
                pos = f.tell()
        except Exception:
            await asyncio.sleep(0.5)
            continue

        if new_content:
            for line in new_content.splitlines():
                line = line.strip()
                if not line:
                    continue

                m = _RE_DESCARGA.search(line)
                if m:
                    yield {"tipo": "descarga", "pct": float(m.group(1))}
                    continue

                m = _RE_MOD.search(line)
                if m:
                    yield {"tipo": "progreso", "modulo": _normalizar(m.group(1)),
                           "status": "ejecutando", "duracion": None,
                           "pct": round(completados / _TOTAL_MODULOS * 100)}
                    await asyncio.sleep(0.35)
                    continue

                m = _RE_OK.search(line)
                if m:
                    completados += 1
                    yield {"tipo": "progreso", "modulo": _normalizar(m.group(1)),
                           "status": "completado", "duracion": float(m.group(2)),
                           "pct": round(completados / _TOTAL_MODULOS * 100)}
                    await asyncio.sleep(0.35)
                    continue

                m = _RE_FAIL.search(line)
                if m:
                    yield {"tipo": "progreso", "modulo": _normalizar(m.group(1)),
                           "status": "fallido", "duracion": None,
                           "pct": round(completados / _TOTAL_MODULOS * 100)}
                    await asyncio.sleep(0.35)

        pipeline_ended = nombre not in _procesos_activos

        if pipeline_ended:
            await asyncio.sleep(0.5)
            try:
                with open(log_path, "r", encoding="utf-8", errors="replace") as f:
                    f.seek(pos)
                    final = f.read()
                for line in final.splitlines():
                    line = line.strip()
                    if not line:
                        continue
                    m = _RE_OK.search(line)
                    if m:
                        completados += 1
                        yield {"tipo": "progreso", "modulo": _normalizar(m.group(1)),
                               "status": "completado", "duracion": float(m.group(2)),
                               "pct": round(completados / _TOTAL_MODULOS * 100)}
                        await asyncio.sleep(0.35)
                    m = _RE_FAIL.search(line)
                    if m:
                        yield {"tipo": "progreso", "modulo": _normalizar(m.group(1)),
                               "status": "fallido", "duracion": None,
                               "pct": round(completados / _TOTAL_MODULOS * 100)}
                        await asyncio.sleep(0.35)
            except Exception:
                pass

            latencias_path = run_dir / "latencias_pipeline.json"
            exito = latencias_path.exists() and completados >= _TOTAL_MODULOS
            yield {"tipo": "fin", "exito": exito}
            return

        await asyncio.sleep(0.5)


def leer_scorecard_run(nombre: str) -> dict | None:
    """
    Lee el scorecard mas reciente del run especificado.

    Args:
        nombre: Nombre del run (nombre de la carpeta en data/runs/).

    Returns:
        Diccionario con el scorecard, o None si no existe.
    """
    sc_dir = settings.RUNS_DIR / nombre / "scorecards"
    if not sc_dir.exists():
        return None
    archivos = sorted(sc_dir.glob("scorecard_*.json"))
    if not archivos:
        return None
    return json.loads(archivos[-1].read_text(encoding="utf-8"))


def leer_latencias_run(nombre: str) -> dict | None:
    """
    Lee el archivo de latencias del run especificado.

    Args:
        nombre: Nombre del run.

    Returns:
        Diccionario con latencias, o None si no existe.
    """
    ruta = settings.RUNS_DIR / nombre / "latencias_pipeline.json"
    if not ruta.exists():
        return None
    return json.loads(ruta.read_text(encoding="utf-8"))


def listar_runs_disponibles() -> list[str]:
    """
    Lista los nombres de todos los runs existentes en data/runs/.

    Returns:
        Lista de nombres de carpetas (runs), ordenada por fecha descendente.
    """
    if not settings.RUNS_DIR.exists():
        return []
    return sorted(
        [d.name for d in settings.RUNS_DIR.iterdir() if d.is_dir()],
        reverse=True,
    )


def leer_diff_run(nombre: str, page: int = 1, per_page: int = 30, filtro: str = "todos") -> dict | None:
    """
    Construye el diff documento a documento entre el dataset original y el depurado.

    Lee muestra.parquet (original), muestra_depurada.parquet (conservados),
    muestra_con_pii.parquet (flags PII/toxicidad) y duplicados_encontrados.json.

    Returns dict con paginación y lista de docs, o None si el run no existe.
    """
    run_dir = settings.RUNS_DIR / nombre
    if not run_dir.exists():
        return None

    try:
        import pyarrow.parquet as pq
        import pandas as pd

        orig = pq.read_table(str(run_dir / "muestra.parquet")).to_pandas()
        dep_path = run_dir / "muestra_depurada.parquet"
        dep = pq.read_table(str(dep_path)).to_pandas() if dep_path.exists() else pd.DataFrame(columns=["url"])

        urls_conservadas: set[str] = set(dep["url"].astype(str).tolist())

        # PII / toxicidad por URL — también lleva texto_limpio redactado
        pii_map: dict = {}
        pii_path = run_dir / "muestra_con_pii.parquet"
        if pii_path.exists():
            pii_cols = ["url", "pii_email", "pii_telefono", "pii_ipv4",
                        "pii_cedula", "pii_credenciales_url", "pii_detectada",
                        "score_toxicidad", "texto_limpio"]
            pii_df = pq.read_table(str(pii_path), columns=pii_cols).to_pandas()
            for _, r in pii_df.iterrows():
                pii_map[str(r["url"])] = r.to_dict()

        # Duplicados por índice dentro del dataset depurado
        dup_indices: set[int] = set()
        dup_of: dict[int, list[int]] = {}
        dup_path = run_dir / "duplicados_encontrados.json"
        if dup_path.exists():
            dup_data = json.loads(dup_path.read_text(encoding="utf-8"))
            for par in dup_data.get("duplicados", []):
                a, b = par["doc_a"], par["doc_b"]
                dup_indices.update([a, b])
                dup_of.setdefault(a, []).append(b)
                dup_of.setdefault(b, []).append(a)

        # Construir lista unificada
        docs: list[dict] = []
        for pos, (_, row) in enumerate(orig.iterrows()):
            url = str(row.get("url", f"doc_{pos}"))
            conservado = url in urls_conservadas

            pii_row = pii_map.get(url, {})
            pii_detectada = bool(pii_row.get("pii_detectada", False))
            score_tox = float(pii_row.get("score_toxicidad", 0.0))

            razones: list[str] = []
            if not conservado:
                razones.append("heuristica")
            else:
                if pii_detectada:
                    razones.append("pii")
                if score_tox > pipeline_settings.scorecard.umbral_alerta_toxicidad:
                    razones.append("toxicidad")
                if pos in dup_indices:
                    razones.append("duplicado")

            estado = "conservado" if conservado else "removido"

            pii_flags = {
                "email":        bool(pii_row.get("pii_email", False)),
                "telefono":     bool(pii_row.get("pii_telefono", False)),
                "ipv4":         bool(pii_row.get("pii_ipv4", False)),
                "cedula":       bool(pii_row.get("pii_cedula", False)),
                "credenciales": bool(pii_row.get("pii_credenciales_url", False)),
            }

            # Usar texto_limpio redactado de pii_map cuando disponible
            texto_limpio_redactado = pii_row.get("texto_limpio", row.get("texto_limpio", ""))
            docs.append({
                "idx":            pos,
                "url":            url,
                "estado":         estado,
                "razones":        razones,
                "pii_flags":      pii_flags,
                "score_toxicidad": round(score_tox, 6),
                "texto_original": str(row.get("texto", ""))[:900],
                "texto_limpio":   str(texto_limpio_redactado)[:900] if conservado else None,
                "duplicado_de":   dup_of.get(pos, []),
            })

        # Totales antes de filtrar
        total_orig = len(orig)
        total_dep  = sum(1 for d in docs if d["estado"] == "conservado")
        total_rem  = total_orig - total_dep
        total_pii  = sum(1 for d in docs if "pii" in d["razones"])
        total_dup  = sum(1 for d in docs if "duplicado" in d["razones"])

        # Aplicar filtro
        filtros_map = {
            "eliminados":  lambda d: d["estado"] == "removido",
            "conservados": lambda d: d["estado"] == "conservado",
            "pii":         lambda d: "pii" in d["razones"],
            "duplicados":  lambda d: "duplicado" in d["razones"],
            "toxicidad":   lambda d: "toxicidad" in d["razones"],
        }
        if filtro in filtros_map:
            docs = [d for d in docs if filtros_map[filtro](d)]

        total = len(docs)
        total_pages = max(1, (total + per_page - 1) // per_page)
        page = max(1, min(page, total_pages))
        docs_page = docs[(page - 1) * per_page : page * per_page]

        return {
            "run":              nombre,
            "total_originales": total_orig,
            "total_conservados":total_dep,
            "total_removidos":  total_rem,
            "total_pii":        total_pii,
            "total_duplicados": total_dup,
            "filtro":           filtro,
            "total":            total,
            "page":             page,
            "per_page":         per_page,
            "total_pages":      total_pages,
            "docs":             docs_page,
        }

    except Exception as exc:
        return {"run": nombre, "error": str(exc), "docs": []}


def leer_metricas_detalle(nombre: str) -> dict | None:
    """
    Lee archivos del run y construye el desglose detallado de métricas.

    Combina:
      - muestra_con_pii.parquet      → conteo por categoría de PII
      - duplicados_encontrados.json  → pares duplicados (máx. 20)
      - muestra_con_toxicidad.parquet → distribución de scores

    Returns:
        Diccionario con claves pii, duplicados, toxicidad; o None si el run no existe.
    """
    run_dir = settings.RUNS_DIR / nombre
    if not run_dir.exists():
        return None

    resultado: dict = {}

    # ── PII breakdown ─────────────────────────────────────────────────────────
    pii_path = run_dir / "muestra_con_pii.parquet"
    if pii_path.exists():
        try:
            import pyarrow.parquet as pq  # importación lazy — pyarrow puede no estar en entornos ligeros
            cols = ["pii_email", "pii_telefono", "pii_ipv4", "pii_cedula",
                    "pii_credenciales_url", "pii_detectada"]
            df = pq.read_table(str(pii_path), columns=cols).to_pandas()
            resultado["pii"] = {
                "total":        int(df["pii_detectada"].sum()),
                "email":        int(df["pii_email"].sum()),
                "telefono":     int(df["pii_telefono"].sum()),
                "ipv4":         int(df["pii_ipv4"].sum()),
                "cedula":       int(df["pii_cedula"].sum()),
                "credenciales": int(df["pii_credenciales_url"].sum()),
            }
        except Exception:
            resultado["pii"] = None

    # ── Duplicados pares ──────────────────────────────────────────────────────
    dup_path = run_dir / "duplicados_encontrados.json"
    if dup_path.exists():
        try:
            dup_data = json.loads(dup_path.read_text(encoding="utf-8"))
            resultado["duplicados"] = {
                "total_pares": dup_data.get("total_duplicados", 0),
                "pares": dup_data.get("duplicados", [])[:20],
            }
        except Exception:
            resultado["duplicados"] = None

    # ── Toxicidad distribución ────────────────────────────────────────────────
    tox_path = run_dir / "muestra_con_toxicidad.parquet"
    if tox_path.exists():
        try:
            import pyarrow.parquet as pq
            scores = (
                pq.read_table(str(tox_path), columns=["score_toxicidad"])
                .to_pandas()["score_toxicidad"]
            )
            referencia = pipeline_settings.scorecard.umbral_alerta_toxicidad
            resultado["toxicidad"] = {
                "referencia": referencia,
                "score_promedio": round(float(scores.mean()), 6),
                "distribucion": {
                    "limpio":   int((scores == 0).sum()),
                    "leve":     int(((scores > 0) & (scores <= referencia)).sum()),
                    "moderado": int(((scores > referencia) & (scores < 0.01)).sum()),
                    "alto":     int((scores >= 0.01).sum()),
                },
            }
        except Exception:
            resultado["toxicidad"] = None

    return resultado
