"""
app/main.py — Factory de la aplicacion FastAPI.

REGLA: Solo registra routers y middleware. Sin logica de negocio aqui.
Maximo 60 lineas (segun clean-code-architecture.md).
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import settings
from backend.app.routers import health, metrics, pipeline, system, websocket


def create_app() -> FastAPI:
    """Crea y configura la instancia de FastAPI."""
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.VERSION,
        description=(
            "API para el pipeline de evaluacion de integridad tecnica "
            "en datos de entrenamiento de LLMs. "
            "Proyecto academico — Colegio Mayor del Cauca."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
    )

    # ─── Middleware ────────────────────────────────────────────────────────────
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ─── Routers ──────────────────────────────────────────────────────────────
    app.include_router(health.router)
    app.include_router(pipeline.router, prefix="/api")
    app.include_router(system.router, prefix="/api")
    app.include_router(metrics.router, prefix="/api")
    app.include_router(websocket.router)  # sin prefix — la ruta /ws/... ya la trae

    return app


app = create_app()
