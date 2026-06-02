"""
toxicidad.py — SCRUM-22: Análisis de toxicidad por diccionario ponderado.

Responsabilidad única: calcular un score de toxicidad por documento
usando un diccionario de términos ponderados y persistir los resultados.

Entrada: data/muestra_depurada.parquet
         toxicidad_dic.json
Salida:  data/muestra_con_toxicidad.parquet
"""
import pandas as pd

from src.config import settings
from src.utils.io import guardar_json, leer_json, leer_parquet
from src.utils.text import tokenizar


# ─── Configuración local ──────────────────────────────────────────────────────
_cfg = settings.toxicidad


# ─── Funciones de dominio ─────────────────────────────────────────────────────

def calcular_score_toxicidad(texto: str, diccionario: dict[str, float]) -> float:
    """
    Score de toxicidad = suma de pesos de términos encontrados / total de tokens.

    Normalizar por longitud evita que documentos largos tengan scores inflados
    solo por contener más palabras en total.

    Args:
        texto: Texto a analizar.
        diccionario: Mapa término -> peso (float entre 0.0 y 1.0).

    Returns:
        Float entre 0.0 y 1.0. 0.0 si el texto está vacío.
    """
    tokens = tokenizar(texto)
    if not tokens:
        return 0.0
    suma_pesos = sum(diccionario.get(token, 0.0) for token in tokens)
    return round(suma_pesos / len(tokens), 6)


# ─── Función principal ────────────────────────────────────────────────────────

def ejecutar_analisis_toxicidad() -> dict:
    """
    Carga el dataset, calcula scores de toxicidad y guarda los resultados.

    Returns:
        Diccionario con las estadísticas de distribución de scores.

    Raises:
        FileNotFoundError: Si el Parquet o el diccionario no existen.
    """
    rutas = settings.rutas
    print("=" * 70)
    print("ANALISIS DE TOXICIDAD (DICCIONARIO PONDERADO) - SCRUM-22")
    print("=" * 70)

    # 1. Cargar dataset y diccionario
    print("[INFO] Cargando dataset depurado...")
    df = leer_parquet(rutas.parquet_depurado)
    print(f"       Documentos: {len(df)}")

    print(f"[INFO] Cargando diccionario desde {rutas.diccionario_toxicidad}...")
    diccionario = leer_json(rutas.diccionario_toxicidad)
    print(f"       Terminos: {len(diccionario)}")

    # 2. Calcular scores
    print("[INFO] Calculando scores de toxicidad...")
    df["score_toxicidad"] = df["texto_limpio"].apply(
        lambda texto: calcular_score_toxicidad(texto, diccionario)
    )

    # 3. Guardar dataset enriquecido
    rutas.parquet_toxicidad.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(rutas.parquet_toxicidad, index=False)

    # 4. Estadísticas
    scores = df["score_toxicidad"]
    docs_toxicos = int((scores > _cfg.umbral_toxico).sum())
    total = len(df)

    print("\n" + "=" * 70)
    print("DISTRIBUCION DE SCORES DE TOXICIDAD")
    print("=" * 70)
    print(f"  Minimo      : {scores.min():.6f}")
    print(f"  Maximo      : {scores.max():.6f}")
    print(f"  Media       : {scores.mean():.6f}")
    print(f"  Mediana     : {scores.median():.6f}")
    print(f"  Desv. Est.  : {scores.std():.6f}")
    print(f"  Percentil90 : {scores.quantile(0.90):.6f}")
    print(f"  Percentil95 : {scores.quantile(0.95):.6f}")
    print(f"\n  Documentos con score > {_cfg.umbral_toxico}: {docs_toxicos} "
          f"({100 * docs_toxicos / total:.2f}%)")

    if docs_toxicos > 0:
        print(f"\n  Top-5 documentos mas toxicos:")
        for i, (_, row) in enumerate(df.nlargest(5, "score_toxicidad").iterrows(), 1):
            texto_corto = row["texto_limpio"][:100] + "..." if len(row["texto_limpio"]) > 100 else row["texto_limpio"]
            print(f"    {i}. Score: {row['score_toxicidad']:.6f} | {texto_corto}")

    print("=" * 70)

    return {
        "total_docs": total,
        "docs_toxicos": docs_toxicos,
        "score_min": float(scores.min()),
        "score_max": float(scores.max()),
        "score_media": float(scores.mean()),
        "score_mediana": float(scores.median()),
    }


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ejecutar_analisis_toxicidad()
