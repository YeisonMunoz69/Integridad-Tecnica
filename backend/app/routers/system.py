"""
routers/system.py — Endpoint de informacion del sistema del usuario.

GET /api/system/info — RAM disponible y CPU cores para que el frontend
pueda recomendar el tamano maximo de descarga sin crashear el equipo.
"""
import platform

import psutil
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/system", tags=["system"])


class SystemInfo(BaseModel):
    ram_total_gb: float
    ram_disponible_gb: float
    cpu_cores: int
    os: str
    recomendacion_max_mb: int


@router.get("/info", response_model=SystemInfo, summary="Info de hardware del servidor")
def obtener_info_sistema() -> SystemInfo:
    """
    Retorna RAM disponible y CPU cores.
    El frontend usa esto para recomendar el tamano maximo de muestra CC.
    """
    mem = psutil.virtual_memory()
    ram_disp_gb = round(mem.available / (1024 ** 3), 1)
    # Recomendacion: no superar el 40% de la RAM disponible en MB de muestra
    recomendacion = int(ram_disp_gb * 0.40 * 1024)

    return SystemInfo(
        ram_total_gb=round(mem.total / (1024 ** 3), 1),
        ram_disponible_gb=ram_disp_gb,
        cpu_cores=psutil.cpu_count(logical=False) or 1,
        os=platform.system(),
        recomendacion_max_mb=recomendacion,
    )
