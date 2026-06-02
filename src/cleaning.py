"""
limpieza_heuristica.py — SCRUM-21: Filtros heurísticos sobre el dataset.

Responsabilidad única: descartar registros de baja calidad aplicando
tres reglas sobre el dataset Parquet crudo.

Reglas aplicadas:
  1. Ratio HTML/texto > 0.30 en columna 'texto' original → descartar
  2. Longitud de texto_limpio < 100 caracteres → descartar
  3. Campo texto_limpio vacío o nulo → descartar

Entrada: data/muestra.parquet
Salida:  data/muestra_depurada.parquet
"""
import pandas as pd

from src.config import settings
from src.utils.io import leer_parquet
from src.utils.text import calcular_ratio_html


# ─── Configuración local ──────────────────────────────────────────────────────
_cfg = settings.limpieza


# ─── Funciones de dominio ─────────────────────────────────────────────────────

def _aplicar_filtro_html(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """
    Descarta registros donde el HTML supera el umbral configurado.

    IMPORTANTE: el ratio se calcula sobre 'texto' (original),
    NO sobre 'texto_limpio' (ya sin etiquetas).
    """
    columna = "texto" if "texto" in df.columns else "texto_limpio"
    mascara = df[columna].apply(calcular_ratio_html) > _cfg.umbral_ratio_html
    return df[~mascara].copy(), int(mascara.sum())


def _aplicar_filtro_longitud(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Descarta registros con texto_limpio más corto que el mínimo configurado."""
    mascara = df["texto_limpio"].str.len() < _cfg.longitud_minima
    return df[~mascara].copy(), int(mascara.sum())


def _aplicar_filtro_vacios(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Descarta registros con texto_limpio nulo o vacío."""
    mascara = df["texto_limpio"].isna() | (df["texto_limpio"].str.strip() == "")
    return df[~mascara].copy(), int(mascara.sum())


# ─── Función principal ────────────────────────────────────────────────────────

def ejecutar_limpieza() -> dict:
    """
    Aplica los tres filtros heurísticos y guarda el dataset depurado.

    Returns:
        Diccionario con el resumen de la ejecución (totales y descartados).

    Raises:
        FileNotFoundError: Si el Parquet de entrada no existe.
    """
    rutas = settings.rutas
    print("=" * 70)
    print("FILTROS HEURISTICOS - SCRUM-21")
    print("=" * 70)

    # 1. Cargar dataset
    print("[INFO] Cargando dataset desde Parquet...")
    df = leer_parquet(rutas.parquet_crudo)
    total_inicial = len(df)
    print(f"       Registros cargados: {total_inicial}")

    # 2. Aplicar filtros en secuencia
    print(f"\n[INFO] Filtro 1: Ratio HTML/texto > {_cfg.umbral_ratio_html} ...")
    df, desc_html = _aplicar_filtro_html(df)
    print(f"       Descartados: {desc_html} ({100 * desc_html / total_inicial:.2f}%)")

    print(f"[INFO] Filtro 2: Longitud < {_cfg.longitud_minima} caracteres ...")
    df, desc_cortos = _aplicar_filtro_longitud(df)
    print(f"       Descartados: {desc_cortos} ({100 * desc_cortos / total_inicial:.2f}%)")

    print("[INFO] Filtro 3: texto_limpio vacio o nulo ...")
    df, desc_vacios = _aplicar_filtro_vacios(df)
    print(f"       Descartados: {desc_vacios} ({100 * desc_vacios / total_inicial:.2f}%)")

    # 3. Guardar dataset depurado
    rutas.parquet_depurado.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(rutas.parquet_depurado, index=False)

    # 4. Resumen
    total_final = len(df)
    total_desc = total_inicial - total_final

    print("\n" + "=" * 70)
    print("RESUMEN DE FILTROS HEURISTICOS")
    print("=" * 70)
    print(f"{'Regla':<40} {'Descartados':>12} {'%':>8}")
    print("-" * 62)
    print(f"{'Ratio HTML/texto':<40} {desc_html:>12} {100*desc_html/total_inicial:>7.2f}%")
    print(f"{'Longitud minima':<40} {desc_cortos:>12} {100*desc_cortos/total_inicial:>7.2f}%")
    print(f"{'Texto vacio':<40} {desc_vacios:>12} {100*desc_vacios/total_inicial:>7.2f}%")
    print("-" * 62)
    print(f"{'TOTAL DESCARTADO':<40} {total_desc:>12} {100*total_desc/total_inicial:>7.2f}%")
    print(f"{'TOTAL REGISTROS LIMPIOS':<40} {total_final:>12} {100*total_final/total_inicial:>7.2f}%")
    print("=" * 70)

    return {
        "total_inicial": total_inicial,
        "total_final": total_final,
        "descartados_html": desc_html,
        "descartados_cortos": desc_cortos,
        "descartados_vacios": desc_vacios,
    }


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ejecutar_limpieza()
