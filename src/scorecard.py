"""
scorecard.py — SCRUM-24: Generacion del Scorecard de Integridad Tecnica.

Responsabilidad unica: consolidar las metricas MI-01 a MI-04 producidas
por los modulos anteriores y emitir un JSON estructurado con alertas
y recomendaciones automaticas.

Metricas:
  MI-01: Ratio de duplicados   (desde duplicados_encontrados.json)
  MI-02: % documentos con PII  (desde muestra_con_pii.parquet)
  MI-03: Score de toxicidad    (desde muestra_con_pii.parquet)
  MI-04: % registros limpios   (comparando total original vs. final)

Entrada: data/runs/{run}/duplicados_encontrados.json
         data/runs/{run}/muestra_con_pii.parquet
         data/runs/{run}/metadatos_ingesta.json
Salida:  data/runs/{run}/scorecards/scorecard_{timestamp}.json
"""
from datetime import datetime
from pathlib import Path

import pandas as pd

from src.config import settings
from src.utils.io import guardar_json, leer_json, leer_parquet


# ─── Configuracion local ──────────────────────────────────────────────────────
_cfg = settings.scorecard


# ─── Funciones de calculo de metricas ────────────────────────────────────────

def _calcular_mi01_duplicados(rutas) -> tuple[float, int]:
    """MI-01: Lee el JSON de deduplicacion y extrae el ratio de duplicados."""
    if not rutas.duplicados.exists():
        return 0.0, 0
    datos = leer_json(rutas.duplicados)
    return datos.get("porcentaje_duplicados", 0.0), datos.get("total_duplicados", 0)


def _calcular_mi02_pii(df: pd.DataFrame) -> tuple[float, int]:
    """MI-02: Calcula el % de documentos con PII detectada."""
    if "pii_detectada" not in df.columns:
        return 0.0, 0
    total = len(df)
    con_pii = int(df["pii_detectada"].sum())
    return (100 * con_pii / total if total else 0.0), con_pii


def _calcular_mi03_toxicidad(df: pd.DataFrame) -> tuple[float, float, int]:
    """MI-03: Calcula el score promedio y % de documentos toxicos."""
    if "score_toxicidad" not in df.columns:
        return 0.0, 0.0, 0
    total = len(df)
    score_promedio = float(df["score_toxicidad"].mean())
    toxicos = int((df["score_toxicidad"] > _cfg.umbral_alerta_toxicidad).sum())
    return score_promedio, (100 * toxicos / total if total else 0.0), toxicos


def _calcular_mi04_limpieza(total_final: int, rutas) -> tuple[float, int]:
    """MI-04: Compara el total final con el total original para medir descarte."""
    if not rutas.metadatos_ingesta.exists():
        return 100.0, total_final
    metadatos = leer_json(rutas.metadatos_ingesta)
    total_original = metadatos.get("total_registros", total_final)
    pct = 100 * total_final / total_original if total_original else 0.0
    return round(pct, 2), total_original


def _generar_recomendaciones(
    ratio_dup: float,
    pct_pii: float,
    pct_toxicos: float,
    pct_limpios: float,
) -> list[str]:
    """Genera recomendaciones automaticas segun los umbrales del scorecard."""
    recs: list[str] = []

    if ratio_dup > _cfg.umbral_alerta_duplicados:
        recs.append(
            f"ALTA DUPLICACION: {ratio_dup:.1f}% de documentos son cuasi-duplicados. "
            f"Se recomienda ajustar el umbral Jaccard a >= 0.7."
        )
    else:
        recs.append("DUPLICACION CONTROLADA: Dentro del limite recomendado.")

    if pct_pii > _cfg.umbral_alerta_pii:
        recs.append(
            f"PII DETECTADA: {pct_pii:.1f}% de documentos contienen posibles datos "
            f"personales. Aplicar ofuscacion o revision manual antes del uso."
        )
    else:
        recs.append("PII CONTROLADA: Por debajo del umbral de riesgo.")

    if pct_toxicos > _cfg.umbral_alerta_toxicidad:
        recs.append(
            f"TOXICIDAD ELEVADA: {pct_toxicos:.1f}% de documentos superan el umbral. "
            f"Filtrar antes del entrenamiento."
        )
    else:
        recs.append("TOXICIDAD CONTROLADA: Dentro de los limites aceptables.")

    if pct_limpios < (100.0 - _cfg.umbral_alerta_limpieza):
        recs.append(
            f"BAJA CALIDAD ESTRUCTURAL: Solo {pct_limpios:.1f}% de registros superaron "
            f"los filtros. Revisar la fuente de datos."
        )
    else:
        recs.append("CALIDAD ESTRUCTURAL ADECUADA: El descarte esta dentro del rango normal.")

    return recs


# ─── Funcion principal ────────────────────────────────────────────────────────

def generar_scorecard() -> dict:
    """
    Consolida las 4 metricas y emite el Scorecard JSON con recomendaciones.

    Returns:
        Diccionario con el scorecard completo (mismo que se guarda en disco).

    Raises:
        FileNotFoundError: Si el Parquet final no existe.
    """
    rutas = settings.rutas  # Lee el valor actual (puede ser run-especifico)
    print("=" * 70)
    print("SCORECARD DE INTEGRIDAD TECNICA - SCRUM-24")
    print("=" * 70)

    # 1. Cargar dataset final
    print("[INFO] Cargando dataset final (con PII y toxicidad)...")
    df = leer_parquet(rutas.parquet_pii)
    total_final = len(df)
    print(f"       Documentos: {total_final}")

    # 2. Calcular las 4 metricas
    print("[INFO] Calculando metricas de integridad...")
    ratio_dup, total_dup = _calcular_mi01_duplicados(rutas)
    pct_pii, docs_pii = _calcular_mi02_pii(df)
    score_tox, pct_tox, docs_tox = _calcular_mi03_toxicidad(df)
    pct_limpios, total_orig = _calcular_mi04_limpieza(total_final, rutas)

    print(f"  MI-01 Duplicados : {ratio_dup:.2f}%")
    print(f"  MI-02 PII        : {pct_pii:.2f}%")
    print(f"  MI-03 Toxicidad  : {score_tox:.4f} (promedio)")
    print(f"  MI-04 Limpios    : {pct_limpios:.2f}%")

    # 3. Construir scorecard
    ahora = datetime.now()
    run_nombre = settings.run_activo or "default"
    scorecard = {
        "scorecard_id": ahora.strftime("SC-%Y%m%d-%H%M%S"),
        "run": run_nombre,
        "fecha_generacion": ahora.isoformat(),
        "proyecto": "Evaluacion de Integridad Tecnica en Datos de Entrenamiento de LLMs",
        "institucion": "Colegio Mayor del Cauca - Ingenieria Informatica",
        "metricas": {
            "MI-01_ratio_duplicados": {
                "valor": round(ratio_dup, 2),
                "unidad": "%",
                "metodo": "MinHash + LSH (Jaccard >= 0.8)",
                "umbral_alerta": f">{_cfg.umbral_alerta_duplicados}%",
                "pares_duplicados": total_dup,
            },
            "MI-02_pct_pii": {
                "valor": round(pct_pii, 2),
                "unidad": "%",
                "metodo": "Regex (email, telefono, IPv4, cedula, credenciales)",
                "umbral_alerta": f">{_cfg.umbral_alerta_pii}%",
                "documentos_con_pii": docs_pii,
            },
            "MI-03_toxicidad": {
                "score_promedio": round(score_tox, 6),
                "pct_documentos_toxicos": round(pct_tox, 2),
                "metodo": "Diccionario ponderado (200+ terminos, normalizado por longitud)",
                "umbral_alerta": f"score_promedio > {_cfg.umbral_alerta_toxicidad}",
                "documentos_toxicos": docs_tox,
            },
            "MI-04_registros_limpios": {
                "valor": pct_limpios,
                "unidad": "%",
                "metodo": "Filtros heuristicos (HTML, longitud, completitud)",
                "umbral_alerta": f"<{100 - _cfg.umbral_alerta_limpieza}%",
                "registros_originales": total_orig,
                "registros_finales": total_final,
            },
        },
        "recomendaciones": _generar_recomendaciones(ratio_dup, pct_pii, pct_tox, pct_limpios),
    }

    # 4. Guardar en el directorio del run
    nombre = f"scorecard_{ahora.strftime('%Y%m%d_%H%M%S')}.json"
    ruta_destino = rutas.dir_scorecards / nombre
    guardar_json(scorecard, ruta_destino)

    # 5. Resumen en consola
    print("\n" + "=" * 70)
    print("SCORECARD GENERADO")
    print("=" * 70)
    print(f"Run    : {run_nombre}")
    print(f"Archivo: {ruta_destino}")
    print("\nRECOMENDACIONES:")
    for i, rec in enumerate(scorecard["recomendaciones"], 1):
        print(f"  {i}. {rec}")
    print("=" * 70)

    return scorecard


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    generar_scorecard()