"""
src/utils/io.py — Funciones de I/O compartidas entre módulos del pipeline.

REGLA: Solo lectura/escritura de archivos. Sin lógica de negocio.
"""
import hashlib
import json
import time
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq


def calcular_hash_sha256(ruta: Path) -> str:
    """
    Calcula el hash SHA256 de un archivo sin cargarlo completo en RAM.

    Lee el archivo en bloques de 8 KB para soportar archivos grandes.

    Args:
        ruta: Ruta al archivo a hashear.

    Returns:
        Hash SHA256 como string hexadecimal.
    """
    sha256 = hashlib.sha256()
    with open(ruta, "rb") as f:
        while bloque := f.read(8192):
            sha256.update(bloque)
    return sha256.hexdigest()


def leer_parquet(ruta: Path) -> pd.DataFrame:
    """
    Lee un archivo Parquet y lo retorna como DataFrame de pandas.

    Args:
        ruta: Ruta al archivo .parquet.

    Returns:
        DataFrame con los datos del Parquet.

    Raises:
        FileNotFoundError: Si el archivo no existe.
    """
    if not ruta.exists():
        raise FileNotFoundError(
            f"Archivo Parquet no encontrado: {ruta}\n"
            f"Asegúrate de ejecutar el paso anterior del pipeline."
        )
    return pq.read_table(ruta).to_pandas()


def guardar_json(datos: dict, ruta: Path, *, indent: int = 2) -> None:
    """
    Serializa un diccionario a JSON y lo escribe en disco.

    Args:
        datos: Diccionario a serializar.
        ruta: Ruta destino del archivo JSON.
        indent: Espaciado de indentación. Por defecto 2.
    """
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=indent, ensure_ascii=False)


def leer_json(ruta: Path) -> dict:
    """
    Lee un archivo JSON y retorna el diccionario.

    Args:
        ruta: Ruta al archivo .json.

    Returns:
        Diccionario con el contenido del JSON.

    Raises:
        FileNotFoundError: Si el archivo no existe.
    """
    if not ruta.exists():
        raise FileNotFoundError(f"Archivo JSON no encontrado: {ruta}")
    with open(ruta, "r", encoding="utf-8") as f:
        return json.load(f)


def timestamp_ahora() -> str:
    """Retorna el timestamp actual en formato YYYY-MM-DD HH:MM:SS."""
    return time.strftime("%Y-%m-%d %H:%M:%S")
