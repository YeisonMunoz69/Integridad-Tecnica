"""
routers/metrics.py — Endpoints de métricas detalladas por run.

Expone desglose de PII, pares de duplicados y distribución de toxicidad,
leyendo directamente los artefactos generados por el pipeline.
"""
from fastapi import APIRouter, HTTPException, Query

from backend.app.infrastructure.pipeline_runner import leer_diff_run, leer_metricas_detalle

router = APIRouter(prefix="/metrics", tags=["metrics"])


@router.get("/diff/{run}", summary="Diff documento a documento de un run")
def diff_run(
    run: str,
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=30, ge=1, le=100),
    filtro: str = Query(default="todos"),
) -> dict:
    """
    Devuelve la lista paginada de documentos comparando el dataset original
    con el dataset depurado. Cada documento incluye su estado (conservado/removido)
    y las razones de modificación (heuristica, pii, toxicidad, duplicado).
    """
    data = leer_diff_run(run, page=page, per_page=per_page, filtro=filtro)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Run '{run}' no encontrado.")
    if "error" in data:
        raise HTTPException(status_code=500, detail=data["error"])
    return data


@router.get("/detail/{run}", summary="Desglose detallado de métricas de un run")
def metricas_detalle(run: str) -> dict:
    """
    Retorna el desglose completo de métricas para un run:
    - pii: conteo por categoría (email, teléfono, IPv4, cédula, credenciales)
    - duplicados: total de pares y lista (máx. 20)
    - toxicidad: score promedio y distribución limpio/leve/moderado/alto
    """
    data = leer_metricas_detalle(run)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Run '{run}' no encontrado.")
    return data
