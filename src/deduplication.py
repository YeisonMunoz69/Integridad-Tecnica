"""
src/deduplication.py — SCRUM-20: Deduplicacion difusa con MinHash + LSH.

Responsabilidad unica: detectar pares de documentos cuasi-duplicados
usando firmas MinHash e indexacion LSH, y registrar los resultados.

Optimizaciones para escala real (10K-100K documentos):
  - Usa df.itertuples() en lugar de df.iterrows() (10x mas rapido)
  - No almacena el set 'revisados' — el filtro doc_a < doc_b evita duplicados
  - Limita el numero maximo de pares reportados para no saturar el JSON
  - Muestra progreso cada N documentos

Entrada: data/muestra_depurada.parquet
Salida:  data/duplicados_encontrados.json
"""
import time

from datasketch import MinHash, MinHashLSH

from src.config import settings
from src.utils.io import guardar_json, leer_parquet
from src.utils.text import generar_shingles


# ─── Configuracion local ──────────────────────────────────────────────────────
_cfg = settings.deduplicacion

# Limite de pares a almacenar en el JSON (no limita la deteccion, solo el reporte)
MAX_PARES_GUARDADOS = 10_000
# Intervalo de progreso por consola
INTERVALO_PROGRESO = 5_000


# ─── Funciones de dominio ─────────────────────────────────────────────────────

def _crear_firma(texto: str) -> MinHash:
    """
    Crea una firma MinHash directamente desde el texto.

    Combina shingling y firma en un solo paso para evitar
    crear sets intermedios grandes en memoria.
    """
    firma = MinHash(num_perm=_cfg.num_perm)
    texto = texto.lower() if isinstance(texto, str) else ""
    n = _cfg.n_gramas
    texto_limpio = "".join(c for c in texto if c.isalnum() or c.isspace())
    texto_limpio = " ".join(texto_limpio.split())
    if len(texto_limpio) < n:
        firma.update(texto_limpio.encode("utf-8"))
    else:
        for i in range(len(texto_limpio) - n + 1):
            firma.update(texto_limpio[i:i + n].encode("utf-8"))
    return firma


def _construir_indice(df) -> tuple[dict, MinHashLSH, list]:
    """
    Construye las firmas MinHash y el indice LSH de forma eficiente.

    Usa itertuples() (10x mas rapido que iterrows()) y muestra
    progreso cada INTERVALO_PROGRESO documentos.

    Returns:
        Tupla (firmas, lsh, ids_lista)
    """
    total = len(df)
    lsh = MinHashLSH(
        threshold=_cfg.umbral_jaccard,
        num_perm=_cfg.num_perm,
        params=(_cfg.bandas, _cfg.filas_por_banda),
    )
    firmas: dict[int, MinHash] = {}
    ids: list[int] = []

    print(f"[INFO] Generando firmas ({total:,} documentos, puede tomar 1-2 min)...")
    for row in df.itertuples(index=True):
        idx = row.Index
        texto = getattr(row, "texto_limpio", "") or ""
        firma = _crear_firma(texto)
        firmas[idx] = firma
        lsh.insert(idx, firma)
        ids.append(idx)

        if len(ids) % INTERVALO_PROGRESO == 0:
            print(f"\r  Procesados: {len(ids):,}/{total:,}", end="")

    print(f"\r  Firmas generadas: {len(ids):,}/{total:,}          ")
    return firmas, lsh, ids


def _detectar_duplicados(
    firmas: dict[int, MinHash],
    lsh: MinHashLSH,
    ids: list[int],
) -> list[dict]:
    """
    Consulta el indice LSH y recolecta pares duplicados.

    Optimizaciones clave:
    - Usa `candidato > doc_id` para evitar el set 'revisados' (elimina O(n) por par)
    - Para cada doc, solo procesa candidatos con ID mayor (evita duplicar pares)
    - Limita a MAX_PARES_GUARDADOS para no saturar el JSON de salida

    Returns:
        Lista de dicts con doc_a, doc_b y jaccard.
    """
    duplicados: list[dict] = []
    total = len(ids)

    print(f"[INFO] Buscando pares duplicados (umbral Jaccard >= {_cfg.umbral_jaccard})...")
    for i, doc_id in enumerate(ids):
        candidatos = [c for c in lsh.query(firmas[doc_id]) if c > doc_id]
        for candidato in candidatos:
            jaccard = firmas[doc_id].jaccard(firmas[candidato])
            if jaccard >= _cfg.umbral_jaccard:
                duplicados.append({
                    "doc_a": int(doc_id),
                    "doc_b": int(candidato),
                    "jaccard": round(jaccard, 4),
                })
                if len(duplicados) >= MAX_PARES_GUARDADOS:
                    print(f"\r  Limite de {MAX_PARES_GUARDADOS:,} pares alcanzado. "
                          f"Deteniendo busqueda.")
                    return duplicados

        if i % INTERVALO_PROGRESO == 0:
            print(f"\r  Revisados: {i:,}/{total:,} | Pares: {len(duplicados):,}", end="")

    print(f"\r  Revisados: {total:,}/{total:,} | Pares: {len(duplicados):,}          ")
    return duplicados


# ─── Funcion principal ────────────────────────────────────────────────────────

def ejecutar_deduplicacion() -> dict:
    """
    Ejecuta el pipeline de deduplicacion difusa.

    Returns:
        Diccionario con parametros usados y resultados de la deduplicacion.

    Raises:
        FileNotFoundError: Si el Parquet de entrada no existe.
    """
    rutas = settings.rutas
    print("=" * 70)
    print("DEDUPLICACION DIFUSA (MinHash + LSH) - SCRUM-20")
    print("=" * 70)

    # 1. Cargar dataset
    print("[INFO] Cargando dataset depurado...")
    df = leer_parquet(rutas.parquet_depurado)
    total_docs = len(df)
    print(f"       Documentos: {total_docs:,}")

    # 2. Construir firmas e indice LSH
    inicio = time.time()
    firmas, lsh, ids = _construir_indice(df)
    t_firmas = time.time() - inicio
    print(f"       Tiempo construccion: {t_firmas:.1f} s")
    print(f"       Indice LSH: {_cfg.bandas} bandas x {_cfg.filas_por_banda} filas")

    # 3. Detectar pares
    duplicados = _detectar_duplicados(firmas, lsh, ids)
    t_total = time.time() - inicio

    # 4. Guardar resultados
    pct = round(100 * len(duplicados) / total_docs, 2) if total_docs else 0
    resultado = {
        "parametros": {
            "n_gramas": _cfg.n_gramas,
            "num_perm": _cfg.num_perm,
            "umbral_jaccard": _cfg.umbral_jaccard,
            "bandas": _cfg.bandas,
            "filas_por_banda": _cfg.filas_por_banda,
        },
        "total_documentos": total_docs,
        "total_duplicados": len(duplicados),
        "porcentaje_duplicados": pct,
        "nota": f"Limitado a primeros {MAX_PARES_GUARDADOS} pares" if len(duplicados) >= MAX_PARES_GUARDADOS else "",
        "duplicados": duplicados,
    }
    guardar_json(resultado, rutas.duplicados)

    # 5. Resumen
    print("\n" + "=" * 70)
    print("RESULTADOS DE DEDUPLICACION")
    print("=" * 70)
    print(f"Documentos analizados       : {total_docs:,}")
    print(f"Pares duplicados detectados : {len(duplicados):,}")
    print(f"Porcentaje de duplicados    : {pct:.2f}%")
    print(f"Tiempo total                : {t_total:.1f} s")
    if duplicados:
        print("\nEjemplos de pares duplicados:")
        for d in duplicados[:5]:
            print(f"  Doc {d['doc_a']} <-> Doc {d['doc_b']} (Jaccard: {d['jaccard']:.3f})")
    print("=" * 70)

    return resultado


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ejecutar_deduplicacion()
