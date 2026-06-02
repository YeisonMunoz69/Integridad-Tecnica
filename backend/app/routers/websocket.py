"""
routers/websocket.py — WebSocket para progreso en tiempo real del pipeline.

REGLA: Sin lógica de negocio aquí. Solo acepta la conexión y delega
       al generador de pipeline_runner.
"""
import re as _re

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from backend.app.infrastructure.pipeline_runner import ejecutar_pipeline_streaming

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/pipeline/{nombre}")
async def ws_pipeline_progreso(
    websocket: WebSocket,
    nombre: str,
    fuente: str = Query(default="incluida"),
    ruta: str | None = Query(default=None),
) -> None:
    """
    Inicia el pipeline y emite eventos JSON en tiempo real.

    Eventos emitidos:
      {"tipo": "progreso", "modulo": str, "status": str, "duracion": float|None, "pct": int}
      {"tipo": "fin", "exito": bool}
    """
    nombre = _re.sub(r"[^\w\-]", "_", nombre.strip().lower())
    await websocket.accept()
    try:
        async for evento in ejecutar_pipeline_streaming(nombre, fuente, ruta):
            await websocket.send_json(evento)
    except WebSocketDisconnect:
        pass
    except Exception:
        try:
            await websocket.send_json({"tipo": "fin", "exito": False, "error": "Error interno"})
        except Exception:
            pass
