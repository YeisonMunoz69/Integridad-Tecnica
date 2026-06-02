"""
scripts/descargar_common_crawl.py — Descarga y convierte un segmento WET de
Common Crawl a JSONL con selección completamente aleatoria.

Estrategia de aleatoriedad (doble):
  1. Archivo WET: se descarga el índice wet.paths.gz del crawl (~90.000 archivos)
     y se selecciona uno al azar. El índice se cachea localmente para no
     repetir la descarga en cada ejecución.
  2. Offset interno: dentro del archivo descargado, se saltan un número
     aleatorio de registros antes de empezar a recopilar, de modo que
     incluso reutilizando el mismo WET en caché se obtiene contenido diferente.

Resultado: dos ejecuciones sucesivas producen muestras de textos distintos.
"""
import gzip
import json
import random
import urllib.request
from pathlib import Path

from src.config import settings

# ─── Constantes ───────────────────────────────────────────────────────────────

_CC_BASE = "https://data.commoncrawl.org"

# Crawl por defecto (febrero 2024). Podría cambiarse a otro como CC-MAIN-2024-18.
_CRAWL_DEFAULT = "CC-MAIN-2024-10"

# Longitud mínima de un texto para considerarse útil
LONGITUD_MINIMA_TEXTO = 150

# Límite de registros por defecto si se llama como script standalone
LIMITE_REGISTROS_DEFAULT = 80_000

# Pool de respaldo: 60 archivos verificados de CC-MAIN-2024-10, segmento 0.
# Se usa solo si falla la descarga del índice remoto.
_SEG_FB  = "1707947473347.0"
_PFX_FB  = "CC-MAIN-20240220211055-20240221001055"
_FALLBACK_POOL: list[str] = [
    f"{_CC_BASE}/crawl-data/{_CRAWL_DEFAULT}/segments/{_SEG_FB}/wet/{_PFX_FB}-{i:05d}.warc.wet.gz"
    for i in range(60)
]

_rutas = settings.rutas


# ─── Pool de URLs ─────────────────────────────────────────────────────────────

def _obtener_pool_urls(crawl_id: str = _CRAWL_DEFAULT) -> list[str]:
    """
    Retorna una lista de URLs WET disponibles para el crawl dado.

    Flujo:
      1. Si existe caché local (cc_paths_{crawl_id}.cache), la carga y la usa.
      2. Si no, descarga el índice wet.paths.gz del crawl (~3-5 MB comprimido,
         ~90.000 rutas), guarda 500 paths aleatorios en caché y los devuelve.
      3. Si la red falla, usa _FALLBACK_POOL (60 URLs hardcodeadas).

    El caché evita descargar el índice en cada ejecución.
    """
    cache_dir  = _rutas.muestra_jsonl.parent
    cache_file = cache_dir / f"cc_paths_{crawl_id}.cache"

    if cache_file.exists() and cache_file.stat().st_size > 200:
        paths = [l.strip() for l in cache_file.read_text(encoding="utf-8").splitlines() if l.strip()]
        if paths:
            return [f"{_CC_BASE}/{p}" for p in paths]

    try:
        url_index = f"{_CC_BASE}/crawl-data/{crawl_id}/wet.paths.gz"
        print(f"[INFO] Descargando índice de rutas WET ({crawl_id})...", flush=True)
        tmp_gz = cache_dir / f"_idx_{crawl_id}.gz"
        urllib.request.urlretrieve(url_index, tmp_gz)
        with gzip.open(tmp_gz, "rt", encoding="utf-8") as f:
            all_paths = [l.strip() for l in f if l.strip()]
        try:
            tmp_gz.unlink()
        except Exception:
            pass
        n_cache = min(500, len(all_paths))
        sample  = random.sample(all_paths, n_cache)
        cache_file.write_text("\n".join(sample), encoding="utf-8")
        print(
            f"[INFO] Índice cargado: {len(all_paths):,} archivos disponibles "
            f"→ {n_cache} cacheados en {cache_file.name}",
            flush=True,
        )
        return [f"{_CC_BASE}/{p}" for p in sample]

    except Exception as exc:
        print(
            f"[WARN] No se pudo descargar el índice ({exc}). "
            f"Usando pool de respaldo ({len(_FALLBACK_POOL)} archivos).",
            flush=True,
        )
        return list(_FALLBACK_POOL)


# ─── Descarga con progreso ────────────────────────────────────────────────────

def _descargar_archivo(url: str, destino: Path) -> None:
    """Descarga un archivo HTTP mostrando progreso cada 5 %."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    last_emitted = [-1]

    def _progreso(blocks: int, bloque_bytes: int, total_bytes: int) -> None:
        descargado_mb = (blocks * bloque_bytes) / (1024 * 1024)
        if total_bytes > 0:
            pct      = min(100.0, blocks * bloque_bytes * 100 / total_bytes)
            total_mb = total_bytes / (1024 * 1024)
            print(f"\r  Descargando... {pct:.1f}% ({descargado_mb:.1f}/{total_mb:.1f} MB)", end="", flush=True)
            pct_5 = int(pct) // 5 * 5
            if pct_5 > last_emitted[0] and pct_5 > 0:
                last_emitted[0] = pct_5
                print(f"\n[DESCARGA] {pct:.1f}%", flush=True)
        else:
            print(f"\r  Descargando... {descargado_mb:.1f} MB", end="", flush=True)

    print(f"[INFO] Origen : {url}")
    print(f"[INFO] Destino: {destino}")
    urllib.request.urlretrieve(url, destino, reporthook=_progreso)
    print(flush=True)


# ─── Parser de archivos WET ───────────────────────────────────────────────────

def _parsear_wet_gz(ruta_wet: Path, limite: int, skip: int = 0) -> list[dict]:
    """
    Lee un archivo WET.gz de Common Crawl y extrae pares (url, texto).

    Args:
        ruta_wet : Ruta al archivo .warc.wet.gz.
        limite   : Máximo de registros a recopilar.
        skip     : Registros válidos a omitir antes de empezar a recopilar.
                   Permite obtener una ventana diferente del mismo archivo.

    Returns:
        Lista de dicts con claves 'url' y 'texto'.
    """
    registros:        list[dict] = []
    url_actual:       str | None = None
    en_contenido      = False
    lineas_contenido: list[str]  = []
    es_tipo_conversion = False
    saltados           = 0

    print(f"[INFO] Parseando {ruta_wet.name} (skip={skip:,}, límite={limite:,})...")

    with gzip.open(ruta_wet, "rt", encoding="utf-8", errors="replace") as gz:
        for linea in gz:
            linea = linea.rstrip("\r\n")

            if linea == "WARC/1.0":
                if es_tipo_conversion and url_actual and lineas_contenido:
                    texto = " ".join(l for l in lineas_contenido if l.strip())
                    if len(texto) >= LONGITUD_MINIMA_TEXTO:
                        if saltados < skip:
                            saltados += 1
                        else:
                            registros.append({"url": url_actual, "texto": texto[:15_000]})
                            if len(registros) % 5_000 == 0:
                                print(f"\r  Registros extraídos: {len(registros):,}", end="")
                            if len(registros) >= limite:
                                break

                url_actual         = None
                en_contenido       = False
                lineas_contenido   = []
                es_tipo_conversion = False
                continue

            if not en_contenido:
                if linea.startswith("WARC-Type:"):
                    es_tipo_conversion = (linea.split(":", 1)[1].strip() == "conversion")
                elif linea.startswith("WARC-Target-URI:"):
                    url_actual = linea.split(":", 1)[1].strip()
                elif linea == "" and es_tipo_conversion and url_actual:
                    en_contenido = True
            else:
                if linea:
                    lineas_contenido.append(linea)

    print(f"\r  Total registros extraídos: {len(registros):,}          ")
    return registros


# ─── Conversión a JSONL ───────────────────────────────────────────────────────

def _guardar_jsonl(registros: list[dict], ruta_destino: Path) -> None:
    """Guarda los registros en formato JSONL."""
    ruta_destino.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta_destino, "w", encoding="utf-8") as f:
        for registro in registros:
            f.write(json.dumps(registro, ensure_ascii=False) + "\n")
    tamanio_mb = ruta_destino.stat().st_size / (1024 * 1024)
    print(f"[INFO] JSONL guardado: {ruta_destino} ({tamanio_mb:.1f} MB)")


# ─── Función principal exportada ──────────────────────────────────────────────

def descargar_muestra(
    url:           str | None = None,
    limite:        int        = LIMITE_REGISTROS_DEFAULT,
    ruta_destino:  Path | None = None,
    crawl_id:      str        = _CRAWL_DEFAULT,
) -> Path:
    """
    Descarga un segmento WET aleatorio de Common Crawl y lo convierte a JSONL.

    Aleatoriedad garantizada mediante dos mecanismos independientes:
      - Archivo WET: seleccionado al azar del pool del crawl (~90.000 opciones).
      - Offset interno: se saltan N registros aleatorios antes de recopilar,
        obteniendo una ventana distinta incluso con el mismo archivo en caché.

    Args:
        url           : URL WET específica. Si None, se elige aleatoriamente.
        limite        : Máximo de registros a extraer del WET.
        ruta_destino  : Ruta JSONL de salida. Por defecto: data/muestra_cc.jsonl.
        crawl_id      : ID del crawl de Common Crawl (default: CC-MAIN-2024-10).

    Returns:
        Path al archivo JSONL generado, listo para pasarse a ejecutar_ingesta().
    """
    if ruta_destino is None:
        ruta_destino = _rutas.muestra_jsonl.parent / "muestra_cc.jsonl"

    ruta_wet = _rutas.muestra_jsonl.parent / "descarga_cc.warc.wet.gz"

    print("=" * 70)
    print("DESCARGA DE MUESTRA — COMMON CRAWL (ALEATORIA)")
    print("=" * 70)
    print()

    # ── 1. Seleccionar URL aleatoria ─────────────────────────────────────────
    if url is None:
        pool = _obtener_pool_urls(crawl_id)
        url  = random.choice(pool)
        print(f"[INFO] Archivo seleccionado al azar (pool: {len(pool):,} opciones):")
        print(f"       ...{url[-70:]}")

    # ── 2. Calcular offset aleatorio ─────────────────────────────────────────
    # Un WET típico contiene 25.000-60.000 registros válidos.
    # Saltamos entre 0 y (15.000 - límite) para asegurar que queden
    # suficientes registros sin agotar el archivo.
    max_skip = max(0, 15_000 - limite)
    skip     = random.randint(0, max_skip) if max_skip > 0 else 0
    print(f"[INFO] Offset aleatorio: {skip:,} registros omitidos al inicio")
    print()

    # ── 3. Descargar o reusar archivo WET ────────────────────────────────────
    if ruta_wet.exists():
        print(f"[INFO] Archivo WET en caché: {ruta_wet} ({ruta_wet.stat().st_size / (1024*1024):.1f} MB).")
        print(f"       Se usará con offset aleatorio {skip:,} → contenido diferente al run anterior.")
        print(f"       (Usa 'Eliminar descarga' en la UI para forzar un archivo WET completamente nuevo.)")
    else:
        print("  ADVERTENCIA: Se descargará ~150-250 MB de datos de Common Crawl.")
        print("  Asegúrate de tener buena conexión a internet.")
        print()
        _descargar_archivo(url, ruta_wet)

    print(f"[INFO] Tamaño del WET: {ruta_wet.stat().st_size / (1024*1024):.1f} MB")

    # ── 4. Parsear WET con offset aleatorio ──────────────────────────────────
    registros = _parsear_wet_gz(ruta_wet, limite=limite, skip=skip)

    # Si el skip fue demasiado alto (pocas páginas válidas en el archivo), reintentar
    if not registros and skip > 0:
        print(f"[WARN] Sin registros con skip={skip:,}. Reintentando desde el inicio...")
        registros = _parsear_wet_gz(ruta_wet, limite=limite, skip=0)

    if not registros:
        raise RuntimeError(
            "No se extrajeron registros del archivo WET. "
            "Usa 'Eliminar descarga' en la UI para descargar un nuevo segmento."
        )

    # ── 5. Guardar como JSONL ─────────────────────────────────────────────────
    _guardar_jsonl(registros, ruta_destino)

    print()
    print("=" * 70)
    print("DESCARGA COMPLETADA")
    print("=" * 70)
    print(f"  Archivo WET         : ...{url[-60:]}")
    print(f"  Offset utilizado    : {skip:,} registros omitidos")
    print(f"  Registros extraídos : {len(registros):,}")
    print(f"  Archivo de salida   : {ruta_destino}")
    print(f"  Tamaño JSONL        : {ruta_destino.stat().st_size / (1024*1024):.1f} MB")
    print()
    print("  Muestra lista para el pipeline.")

    return ruta_destino


# ─── Entry point standalone ───────────────────────────────────────────────────

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Descarga un segmento WET aleatorio de Common Crawl y lo convierte a JSONL"
    )
    parser.add_argument("--url",     default=None,                    help="URL WET específica (omitir = aleatoria)")
    parser.add_argument("--limite",  type=int, default=LIMITE_REGISTROS_DEFAULT, help="Máximo de registros")
    parser.add_argument("--destino", type=Path, default=None,         help="Ruta JSONL de salida")
    parser.add_argument("--crawl",   default=_CRAWL_DEFAULT,          help="ID del crawl CC (default: CC-MAIN-2024-10)")
    args = parser.parse_args()

    descargar_muestra(url=args.url, limite=args.limite, ruta_destino=args.destino, crawl_id=args.crawl)
