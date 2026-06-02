"""
routers/health.py — Endpoint de salud de la API.

GET /health — verifica que el servidor esta vivo y el pipeline accesible.
Sin logica de negocio. Sin dependencias de servicio.
"""
from fastapi import APIRouter

from backend.app.config import settings
from backend.app.models.pipeline import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Estado de la API")
def health_check() -> HealthResponse:
    """Retorna el estado operativo de la API y la version del proyecto."""
    return HealthResponse(
        status="ok",
        version=settings.VERSION,
        pipeline_root=str(settings.PIPELINE_ROOT),
    )
