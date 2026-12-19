"""Criterios comunes para los informes, las descargas y las vistas de la API."""
from copy import deepcopy
from math import isfinite

from src.config import settings


def evaluar_alertas(scorecard: dict) -> dict:
    """Evalúa los valores publicados sin alterar la ejecución original.

    El porcentaje de documentos marcados en MI-03 es descriptivo. Solo la
    media de sus puntuaciones se compara con el umbral del conjunto.
    """
    cfg = settings.scorecard
    resultado = deepcopy(scorecard)
    metricas = resultado["metricas"]
    recomendaciones = []

    def evaluar(clave, limite, nombre, accion, *, campo="valor", minimo=False):
        bloque = metricas.setdefault(clave, {})
        valor = bloque.get(campo)
        unidad = "" if campo == "score_promedio" else "%"
        operador = "<" if minimo else ">"
        prefijo = "score_promedio " if campo == "score_promedio" else ""
        bloque["umbral_alerta"] = f"{prefijo}{operador} {limite:g}{unidad}"

        if valor is None or not isfinite(valor):
            estado = "sin_datos"
            mensaje = f"{nombre} sin datos para evaluar."
        elif (valor < limite if minimo else valor > limite):
            estado = "alerta"
            mensaje = f"{nombre} fuera del umbral. {accion}"
        else:
            estado = "ok"
            mensaje = f"{nombre} dentro del umbral."

        bloque["estado"] = estado
        bloque["recomendacion"] = mensaje
        recomendaciones.append(mensaje)

    evaluar("MI-01_ratio_duplicados", cfg.umbral_alerta_duplicados,
            "Proporción de pares similares", "Revisa los pares antes de retirar textos.")
    evaluar("MI-02_pct_pii", cfg.umbral_alerta_pii,
            "Proporción de posibles datos personales",
            "Comprueba las coincidencias y protege la información personal antes de usar los datos.")
    evaluar("MI-03_toxicidad", cfg.umbral_alerta_toxicidad,
            "Puntuación media de toxicidad", "Revisa en contexto los textos con mayor puntuación.",
            campo="score_promedio")
    evaluar("MI-04_registros_limpios", 100 - cfg.umbral_alerta_limpieza,
            "Proporción de registros conservados", "Comprueba el formato y la longitud de los textos descartados.",
            minimo=True)
    resultado["recomendaciones"] = recomendaciones
    return resultado
