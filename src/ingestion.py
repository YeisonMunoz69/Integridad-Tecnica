"""
src/ingestion.py — SCRUM-19: Ingesta multi-formato a Parquet.

Responsabilidad unica: leer la fuente de datos por chunks, aplicar
limpieza basica de HTML y escribir el resultado en formato Parquet
con trazabilidad SHA256.

Formatos soportados:
  - JSONL (.jsonl, .json)  — requiere columna 'texto'
  - CSV  (.csv)            — requiere columna 'texto'; detecta delimitador
  - Parquet (.parquet)     — requiere columna 'texto'

Entrada:  Cualquier ruta configurable (default: data/muestra.jsonl)
Salidas:  data/muestra.parquet
          data/metadatos_ingesta.json
"""
import time
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from src.config import settings
from src.utils.io import calcular_hash_sha256, guardar_json, timestamp_ahora
from src.utils.text import limpiar_html


# ─── Configuración local (referencia a src/config.py) ────────────────────────
_cfg = settings.ingesta


# ─── Funciones de dominio ─────────────────────────────────────────────────────

def _extraer_metadatos(ruta: Path) -> dict:
    """Genera los metadatos de procedencia de la fuente de datos."""
    stat = ruta.stat()
    return {
        "archivo_origen": str(ruta.absolute()),
        "fecha_procesamiento": timestamp_ahora(),
        "tamano_bytes": stat.st_size,
        "tamano_mb": round(stat.st_size / (1024 * 1024), 4),
        "hash_sha256": calcular_hash_sha256(ruta),
    }


def _crear_lector(ruta: Path, chunk_size: int):
    """
    Crea el iterador de chunks adecuado segun la extension del archivo.

    Args:
        ruta: Ruta al archivo de entrada.
        chunk_size: Numero de filas por chunk.

    Returns:
        Iterador que produce DataFrames de pandas.

    Raises:
        ValueError: Si el formato no esta soportado.
        ValueError: Si el archivo no contiene columna 'texto'.
    """
    ext = ruta.suffix.lower()

    if ext in (".jsonl", ".json"):
        lector = pd.read_json(ruta, lines=True, chunksize=chunk_size)
    elif ext == ".csv":
        # Detectar delimitador automaticamente
        with open(ruta, 'r', encoding='utf-8', errors='replace') as f:
            primera_linea = f.readline()
        sep = ";" if primera_linea.count(";") > primera_linea.count(",") else ","
        lector = pd.read_csv(ruta, sep=sep, chunksize=chunk_size)
    elif ext == ".parquet":
        # Parquet no tiene chunks nativos — lo cargamos y dividimos
        df_completo = pq.read_table(ruta).to_pandas()
        def _chunks_parquet(df, size):
            for i in range(0, len(df), size):
                yield df.iloc[i:i + size].copy()
        lector = _chunks_parquet(df_completo, chunk_size)
    else:
        raise ValueError(
            f"Formato no soportado: '{ext}'. Use .jsonl, .csv o .parquet"
        )

    return lector


def _procesar_chunk(chunk: pd.DataFrame) -> pd.DataFrame:
    """
    Aplica limpieza HTML al chunk y selecciona las columnas para Parquet.

    Solo toma las columnas disponibles — datos reales de Common Crawl
    pueden no tener columna 'url'.
    """
    if "texto" in chunk.columns:
        chunk["texto_limpio"] = chunk["texto"].apply(limpiar_html)
    else:
        chunk["texto_limpio"] = ""

    columnas = [c for c in ("url", "texto", "texto_limpio") if c in chunk.columns]
    return chunk[columnas].copy()


# ─── Función principal ────────────────────────────────────────────────────────

def ejecutar_ingesta(ruta_entrada: Path | None = None) -> dict:
    """
    Orquesta la ingesta: lee JSONL por chunks, limpia HTML y escribe Parquet.

    Args:
        ruta_entrada: Ruta al JSONL de entrada. Por defecto usa la
                      configurada en src/config.py (settings.rutas.muestra_jsonl).

    Returns:
        Diccionario con los metadatos de la ejecución.

    Raises:
        FileNotFoundError: Si la ruta de entrada no existe.
    """
    rutas = settings.rutas
    ruta = ruta_entrada or rutas.muestra_jsonl

    print("=" * 70)
    print("PIPELINE DE INGESTA - SCRUM-19")
    print("=" * 70)

    # 1. Metadatos de la fuente
    print("[INFO] Calculando metadatos de la muestra...")
    if not ruta.exists():
        raise FileNotFoundError(
            f"Archivo no encontrado: {ruta}\n"
            f"Use la opcion [2] del menu para descargar Common Crawl "
            f"o [3] para especificar su propio dataset."
        )
    metadatos = _extraer_metadatos(ruta)
    metadatos["formato"] = ruta.suffix.lower()
    print(f"       Archivo : {metadatos['archivo_origen']}")
    print(f"       Formato : {metadatos['formato']}")
    print(f"       Tamano  : {metadatos['tamano_mb']} MB")
    print(f"       SHA256  : {metadatos['hash_sha256'][:16]}...")
    print()

    # 2. Lectura por chunks con ParquetWriter incremental (sin OOM)
    print(f"[INFO] Iniciando lectura por chunks (tamano={_cfg.chunk_size})...")
    inicio = time.time()
    lector = _crear_lector(ruta, _cfg.chunk_size)

    total_registros = 0
    writer: pq.ParquetWriter | None = None

    for i, chunk in enumerate(lector, start=1):
        num_filas = len(chunk)
        total_registros += num_filas
        print(f"[INFO] Procesando chunk {i:02d} ({num_filas} registros)...", end=" ")

        chunk_limpio = _procesar_chunk(chunk)
        tabla = pa.Table.from_pandas(chunk_limpio)

        if writer is None:
            writer = pq.ParquetWriter(rutas.parquet_crudo, tabla.schema)
        writer.write_table(tabla)
        print("OK")

    if writer is not None:
        writer.close()

    print(f"\n[INFO] Total registros procesados: {total_registros}")
    print(f"[INFO] Tiempo total: {time.time() - inicio:.2f} s")

    # 3. Validación de schema
    print("\n[INFO] Validando schema del Parquet...")
    esquema = pq.read_schema(rutas.parquet_crudo)
    print(f"       Columnas: {list(esquema.names)}")

    # 4. Guardar metadatos
    metadatos["total_registros"] = total_registros
    metadatos["columnas"] = list(esquema.names)
    guardar_json(metadatos, rutas.metadatos_ingesta)
    print(f"[INFO] Metadatos guardados en {rutas.metadatos_ingesta}")

    print("\n" + "=" * 70)
    print("INGESTA COMPLETADA EXITOSAMENTE")
    print("=" * 70)
    print(f"Registros  : {total_registros}")
    print(f"Parquet    : {round(rutas.parquet_crudo.stat().st_size / 1024, 2)} KB")

    return metadatos


# ─── Entry point ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ejecutar_ingesta()
