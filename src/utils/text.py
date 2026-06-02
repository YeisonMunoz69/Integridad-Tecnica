"""
src/utils/text.py — Funciones puras de procesamiento de texto.

REGLA: Solo funciones puras. Sin imports de módulos del proyecto,
sin efectos secundarios, sin I/O. Testeable de forma aislada.
"""
import re


def limpiar_html(texto: str) -> str:
    """
    Elimina etiquetas HTML residuales y colapsa espacios múltiples.

    Para el MVP se usa regex simple. En producción se podría usar
    BeautifulSoup, pero añadiría dependencias pesadas.

    Args:
        texto: Texto crudo que puede contener etiquetas HTML.

    Returns:
        Texto limpio sin etiquetas, con espacios normalizados.
    """
    if not isinstance(texto, str):
        return ""
    limpio = re.sub(r"<[^>]*>", " ", texto)
    return re.sub(r"\s+", " ", limpio).strip()


def calcular_ratio_html(texto: str) -> float:
    """
    Estima la proporción de caracteres dentro de etiquetas HTML.

    Args:
        texto: Texto a evaluar (texto original, no limpiado).

    Returns:
        Float entre 0.0 y 1.0. 0.0 si el texto está vacío.
    """
    if not isinstance(texto, str) or len(texto) == 0:
        return 0.0
    etiquetas = re.findall(r"<[^>]*>", texto)
    len_etiquetas = sum(len(t) for t in etiquetas)
    return len_etiquetas / len(texto)


def tokenizar(texto: str) -> list[str]:
    """
    Tokenización ligera: minúsculas, eliminar puntuación, dividir por espacios.

    Alternativa ligera a spaCy/NLTK para el MVP.

    Args:
        texto: Texto a tokenizar.

    Returns:
        Lista de tokens (strings). Lista vacía si la entrada es inválida.
    """
    if not isinstance(texto, str):
        return []
    texto = texto.lower()
    # Conservar letras unicode (latín extendido, cirílico, etc.) para soporte multilingüe
    texto = re.sub(r"[^\w\s]", "", texto, flags=re.UNICODE)
    return texto.split()


def generar_shingles(texto: str, n: int = 5) -> set[str]:
    """
    Convierte un texto en un conjunto de n-gramas de caracteres.

    Normaliza a minúsculas y conserva solo alfanuméricos y espacios
    para reducir ruido antes del shingling.

    Args:
        texto: Texto a convertir en shingles.
        n: Tamaño de cada shingle. Por defecto 5 caracteres.

    Returns:
        Conjunto de strings (shingles únicos).
    """
    if not isinstance(texto, str):
        return set()
    texto = texto.lower()
    texto = "".join(c for c in texto if c.isalnum() or c.isspace())
    texto = " ".join(texto.split())
    if len(texto) < n:
        return {texto}
    return {texto[i:i + n] for i in range(len(texto) - n + 1)}
