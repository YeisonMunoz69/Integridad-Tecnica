"""
dependencies.py — Dependencias compartidas de FastAPI.

REGLA: Un solo lugar para intercambiar implementaciones (inyeccion de dependencias).
Nunca instanciar servicios directamente en los routers.
"""
from functools import lru_cache

from backend.app.services.pipeline_service import PipelineService


@lru_cache(maxsize=1)
def get_pipeline_service() -> PipelineService:
    """Retorna la instancia singleton del PipelineService."""
    return PipelineService()
