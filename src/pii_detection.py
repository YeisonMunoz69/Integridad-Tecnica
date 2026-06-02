"""
deteccion_pii.py — SCRUM-23: Detección de PII por expresiones regulares.

Responsabilidad única: aplicar 5 patrones regex sobre el dataset para
identificar posible información de identificación personal (PII).

Patrones implementados:
  1. Correos electrónicos (RFC 5322 simplificado)
  2. Teléfonos colombianos (+57 y formato local)
  3. Direcciones IPv4 (con validación de octetos)
  4. Cédulas colombianas (8-10 dígitos)
  5. Credenciales en URLs (user:password@host)

Entrada: data/muestra_con_toxicidad.parquet
Salida:  data/muestra_con_pii.parquet
"""
import re

import pandas as pd

from src.config import settings
from src.utils.io import leer_parquet


# ─── Configuración local ──────────────────────────────────────────────────────

# ─── Patrones regex (SCRUM-23) ────────────────────────────────────────────────
# Definidos a nivel de módulo para compilarse una sola vez.

_PATRONES: dict[str, re.Pattern] = {
    "email": re.compile(
        r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}",
        re.IGNORECASE,
    ),
    "telefono": re.compile(
        r"(?:\+57|57)?\s*(?:3[0-9]{2}|60[1-8])\s*[0-9]{3}\s*[0-9]{4}"
    ),
    "ipv4": re.compile(
        r"\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}"
        r"(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b"
    ),
    "cedula": re.compile(
        r"\b[1-9][0-9]{2,3}(?:\.[0-9]{3}){2}\b"
        r"|\b[1-9][0-9]{7,9}\b"
    ),
    "credenciales_url": re.compile(
        r"https?://[^\s:@]+:[^\s:@]+@[^\s/]+"
    ),
}

# Tasas de falsos positivos documentadas por análisis manual (SCRUM-23)
_TASAS_FALSOS_POSITIVOS: dict[str, str] = {
    "email": "< 3%",
    "telefono": "~18%",
    "ipv4": "~42%",
    "cedula": "> 65%",
    "credenciales_url": "~12%",
}


# Tokens de sustitución para redacción de PII
_TOKENS_REDACCION: dict[str, str] = {
    "email":            "[EMAIL]",
    "telefono":         "[TELÉFONO]",
    "ipv4":             "[IPv4]",
    "cedula":           "[CÉDULA]",
    "credenciales_url": "[CREDENCIALES]",
}


# ─── Funciones de dominio ─────────────────────────────────────────────────────

def _contiene_patron(texto: str, patron: re.Pattern) -> bool:
    """
    Indica si el texto contiene al menos una coincidencia del patrón.

    Args:
        texto: Texto a evaluar.
        patron: Expresión regular compilada.

    Returns:
        True si hay al menos una coincidencia, False en caso contrario.
    """
    if not isinstance(texto, str):
        return False
    return bool(patron.search(texto))


def _aplicar_patrones(df: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, int]]:
    """
    Agrega una columna boolean por cada patrón y una columna resumen.

    Usa `p=patron` en el lambda para capturar por valor y evitar el
    clásico bug de cierre en loops de Python.

    Returns:
        DataFrame enriquecido y dict con conteos por categoría.
    """
    conteos: dict[str, int] = {}
    for categoria, patron in _PATRONES.items():
        columna = f"pii_{categoria}"
        df[columna] = df["texto_limpio"].apply(
            lambda t, p=patron: _contiene_patron(t, p)
        )
        conteos[categoria] = int(df[columna].sum())

    columnas_pii = [f"pii_{c}" for c in _PATRONES]
    df["pii_detectada"] = df[columnas_pii].any(axis=1)
    return df, conteos


def _redactar_pii(df: pd.DataFrame) -> pd.DataFrame:
    """
    Sustituye los patrones PII detectados en texto_limpio por tokens anónimos.

    Solo redacta las categorías donde el flag por fila es True, minimizando
    falsos positivos de categorías no detectadas.
    """
    def _redactar_fila(row) -> str:
        texto = str(row["texto_limpio"])
        for cat, patron in _PATRONES.items():
            if row.get(f"pii_{cat}", False):
                texto = patron.sub(_TOKENS_REDACCION[cat], texto)
        return texto

    df = df.copy()
    df["texto_limpio"] = df.apply(_redactar_fila, axis=1)
    return df


# ─── Función principal ────────────────────────────────────────────────────────

def ejecutar_deteccion_pii() -> dict:
    """
    Aplica los patrones PII y guarda el dataset enriquecido.

    Returns:
        Diccionario con conteos por categoría y total con PII.

    Raises:
        FileNotFoundError: Si el Parquet de entrada no existe.
    """
    rutas = settings.rutas
    print("=" * 70)
    print("DETECCION DE PII POR EXPRESIONES REGULARES - SCRUM-23")
    print("=" * 70)

    # 1. Cargar dataset
    print("[INFO] Cargando dataset con scores de toxicidad...")
    df = leer_parquet(rutas.parquet_toxicidad)
    total_docs = len(df)
    print(f"       Documentos: {total_docs}")

    # 2. Aplicar patrones
    print("[INFO] Aplicando 5 patrones regex...")
    df, conteos = _aplicar_patrones(df)
    total_con_pii = int(df["pii_detectada"].sum())

    # 3. Redactar PII en texto_limpio (email → [EMAIL], etc.)
    print("[INFO] Redactando PII detectada en texto_limpio...")
    df = _redactar_pii(df)
    docs_redactados = int((df["texto_limpio"] != df["texto"]).sum()) if "texto" in df.columns else total_con_pii
    print(f"       Documentos con texto redactado: {docs_redactados}")

    # 4. Guardar dataset enriquecido
    rutas.parquet_pii.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(rutas.parquet_pii, index=False)

    # 5. Estadísticas
    print("\n" + "=" * 70)
    print("RESULTADOS DE DETECCION DE PII")
    print("=" * 70)
    print(f"{'Categoria':<25} {'Detecciones':>12} {'% del total':>12}")
    print("-" * 55)
    for categoria, cantidad in conteos.items():
        pct = 100 * cantidad / total_docs if total_docs else 0
        print(f"{categoria:<25} {cantidad:>12} {pct:>11.2f}%")
    print("-" * 55)
    print(f"{'TOTAL CON PII':<25} {total_con_pii:>12} "
          f"{100 * total_con_pii / total_docs:>11.2f}%")

    # 6. Tasas de falsos positivos documentadas
    print("\n" + "=" * 70)
    print("ESTIMACION DE FALSOS POSITIVOS (analisis documentado SCRUM-23)")
    print("=" * 70)
    for categoria, tasa in _TASAS_FALSOS_POSITIVOS.items():
        print(f"  {categoria:<25} {tasa}")
    print("=" * 70)

    return {
        "total_docs": total_docs,
        "total_con_pii": total_con_pii,
        "porcentaje_pii": round(100 * total_con_pii / total_docs, 2) if total_docs else 0,
        "conteos_por_categoria": conteos,
    }


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ejecutar_deteccion_pii()
