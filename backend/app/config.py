"""
config.py — Configuracion de la API FastAPI via pydantic-settings.

REGLA: Unico archivo que lee variables de entorno.
Los demas modulos importan desde aqui, nunca leen os.getenv directamente.
"""
from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Configuracion completa de la API. Lee desde .env si existe."""

    # ─── Aplicacion ───────────────────────────────────────────────────────────
    APP_NAME: str = "Integridad Tecnica API"
    VERSION: str = "1.0.0"
    DEBUG: bool = False

    # ─── CORS ─────────────────────────────────────────────────────────────────
    # Separar con coma para multiples origenes: "http://localhost:5173,https://mi-app.com"
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]

    # ─── Pipeline ─────────────────────────────────────────────────────────────
    # Directorio raiz del proyecto (donde vive src/, data/, pipeline.py)
    PIPELINE_ROOT: Path = Path(__file__).parent.parent.parent

    # Directorio donde se guardan los runs
    RUNS_DIR: Path = PIPELINE_ROOT / "data" / "runs"

    # Timeout maximo para una ejecucion de pipeline en segundos
    PIPELINE_TIMEOUT_SECONDS: int = 3600  # 1 hora max

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


# Singleton — importar desde aqui en todos los modulos del backend
settings = Settings()
