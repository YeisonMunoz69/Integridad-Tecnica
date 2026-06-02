"""
backend/main.py — Entry point del servidor FastAPI.

Una sola responsabilidad: arrancar uvicorn.
Maximo 10 lineas (clean-code: entry point delgado).
"""
import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "backend.app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
    )
