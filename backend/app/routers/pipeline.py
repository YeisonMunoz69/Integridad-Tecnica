"""
routers/pipeline.py — Endpoints para ejecutar y consultar el pipeline.

REGLA: Sin logica de negocio aqui. Delegar todo a PipelineService.
"""
import csv
import io
import json
import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from backend.app.config import settings
from backend.app.dependencies import get_pipeline_service
from backend.app.models.pipeline import (
    EjecutarPipelineRequest,
    EjecutarPipelineResponse,
    ListarRunsResponse,
    RunResumen,
)
from backend.app.services.pipeline_service import PipelineService

router = APIRouter(prefix="/pipeline", tags=["pipeline"])


# ─── Ejecutar pipeline ────────────────────────────────────────────────────────

@router.post(
    "/ejecutar",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Lanzar el pipeline en background (no bloqueante)",
)
async def ejecutar_pipeline(
    request: EjecutarPipelineRequest,
) -> dict:
    """
    Inicia el pipeline en un thread background y retorna inmediatamente (202).
    El frontend puede monitorear el progreso vía GET /runs/{nombre}.
    """
    import re as _re
    nombre = _re.sub(r"[^\w\-]", "_", request.nombre.strip().lower())
    fuente = request.fuente.value
    ruta   = request.ruta_dataset

    # Crear el directorio del run al instante — el frontend ya puede hacer polling
    run_dir = settings.RUNS_DIR / nombre
    run_dir.mkdir(parents=True, exist_ok=True)

    # Lanzar pipeline en un thread independiente del ciclo HTTP
    from backend.app.infrastructure.pipeline_runner import lanzar_pipeline_background
    lanzar_pipeline_background(nombre, fuente, ruta, tamano_mb=request.tamano_mb)

    return {"run": nombre, "estado": "ejecutando", "mensaje": f"Pipeline '{nombre}' iniciado en background."}


# ─── Utilidades de datos ──────────────────────────────────────────────────────

@router.get("/check-download", summary="Verificar si el WET ya fue descargado")
def check_descarga_existente() -> dict:
    """Retorna info detallada sobre archivos descargados de Common Crawl."""
    data_dir = settings.PIPELINE_ROOT / "data"
    jsonl_path = data_dir / "muestra_cc.jsonl"
    wet_path = data_dir / "descarga_cc.warc.wet.gz"

    archivos = []
    for p, label in [(jsonl_path, "muestra_cc.jsonl"), (wet_path, "descarga_cc.warc.wet.gz")]:
        if p.exists():
            stat = p.stat()
            archivos.append({
                "nombre": label,
                "tamano_mb": round(stat.st_size / (1024 * 1024), 1),
                "fecha": stat.st_mtime,
            })

    return {
        "existe": jsonl_path.exists(),
        "archivos": archivos,
        "tamano_total_mb": round(sum(a["tamano_mb"] for a in archivos), 1),
    }


@router.delete("/downloads", summary="Eliminar archivos descargados de Common Crawl")
def eliminar_descargas() -> dict:
    """Elimina muestra_cc.jsonl y descarga_cc.warc.wet.gz de data/."""
    data_dir = settings.PIPELINE_ROOT / "data"
    eliminados = []
    for nombre in ("muestra_cc.jsonl", "descarga_cc.warc.wet.gz"):
        p = data_dir / nombre
        if p.exists():
            try:
                p.unlink()
                eliminados.append(nombre)
            except Exception as e:
                return {"ok": False, "mensaje": f"Error eliminando {nombre}: {e}"}
    return {"ok": True, "eliminados": eliminados}


class ValidarArchivoRequest(BaseModel):
    ruta: str


def _validar_ruta(ruta: Path) -> dict:
    """Verifica extensión y columna 'texto'. Ruta debe existir en disco."""
    if ruta.suffix not in {".jsonl", ".csv", ".parquet"}:
        return {"ok": False, "mensaje": f"Formato no soportado: '{ruta.suffix}'. Usa .jsonl, .csv o .parquet", "registros": None, "ruta_guardada": None}
    try:
        if ruta.suffix in (".jsonl", ".json"):
            with open(ruta, encoding="utf-8") as f:
                primera = json.loads(f.readline())
            if "texto" not in primera:
                return {"ok": False, "mensaje": "El JSONL no contiene la clave 'texto'. Asegúrate de que cada línea tenga {\"texto\": \"...\"}.", "registros": None, "ruta_guardada": None}
            registros = sum(1 for _ in open(ruta, encoding="utf-8"))
        elif ruta.suffix == ".csv":
            with open(ruta, encoding="utf-8") as f:
                header = next(csv.reader(f))
            if "texto" not in header:
                return {"ok": False, "mensaje": f"El CSV no tiene columna 'texto'. Columnas encontradas: {header}", "registros": None, "ruta_guardada": None}
            registros = sum(1 for _ in open(ruta, encoding="utf-8")) - 1
        else:
            import pyarrow.parquet as pq
            schema = pq.read_schema(ruta)
            if "texto" not in schema.names:
                return {"ok": False, "mensaje": f"El Parquet no tiene columna 'texto'. Columnas encontradas: {list(schema.names)}", "registros": None, "ruta_guardada": None}
            registros = pq.read_metadata(ruta).num_rows
        return {"ok": True, "mensaje": f"Archivo válido — columna 'texto' encontrada.", "registros": registros, "ruta_guardada": str(ruta)}
    except Exception as e:
        return {"ok": False, "mensaje": f"Error al leer el archivo: {e}", "registros": None, "ruta_guardada": None}


@router.post("/validate-file", summary="Validar un dataset por ruta absoluta")
def validar_archivo(req: ValidarArchivoRequest) -> dict:
    """Verifica que la ruta exista en el servidor y que el archivo tenga columna 'texto'."""
    ruta = Path(req.ruta)
    if not ruta.exists():
        return {
            "ok": False,
            "mensaje": (
                f"Archivo no encontrado en la ruta '{ruta}'. "
                "Verifica que la ruta sea absoluta y correcta, o usa el botón "
                "'Explorar' para seleccionar el archivo directamente."
            ),
            "registros": None,
            "ruta_guardada": None,
        }
    return _validar_ruta(ruta)


@router.post("/upload-dataset", summary="Subir un archivo de dataset para validarlo")
async def subir_dataset(file: UploadFile = File(...)) -> dict:
    """
    Recibe un archivo CSV / JSONL / Parquet, lo guarda en data/uploads/ y
    valida que contenga la columna 'texto'. Devuelve la ruta guardada para
    que el pipeline pueda usarla directamente.
    """
    nombre = Path(file.filename or "dataset").name
    sufijo = Path(nombre).suffix.lower()

    if sufijo not in {".jsonl", ".csv", ".parquet"}:
        return {
            "ok": False,
            "mensaje": f"Formato no soportado: '{sufijo}'. Usa .jsonl, .csv o .parquet",
            "registros": None,
            "ruta_guardada": None,
        }

    uploads_dir = settings.PIPELINE_ROOT / "data" / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    ruta_destino = uploads_dir / nombre

    try:
        with open(ruta_destino, "wb") as f_out:
            shutil.copyfileobj(file.file, f_out)
    except Exception as exc:
        return {"ok": False, "mensaje": f"Error al guardar el archivo: {exc}", "registros": None, "ruta_guardada": None}

    resultado = _validar_ruta(ruta_destino)

    # Si no pasó la validación, borrar el archivo para no acumular basura
    if not resultado.get("ok"):
        try:
            ruta_destino.unlink(missing_ok=True)
        except Exception:
            pass
        resultado["ruta_guardada"] = None

    return resultado


# ─── Cancelar pipeline en ejecución ──────────────────────────────────────────

@router.post("/cancelar/{nombre}", summary="Cancelar un pipeline en ejecución")
def cancelar_pipeline_endpoint(nombre: str) -> dict:
    """
    Envía SIGTERM al subproceso activo y elimina el directorio del run.
    """
    import re as _re
    nombre = _re.sub(r"[^\w\-]", "_", nombre.strip().lower())
    from backend.app.infrastructure.pipeline_runner import cancelar_pipeline
    ok = cancelar_pipeline(nombre)
    return {"cancelado": ok, "eliminado": True, "nombre": nombre}


# ─── Consultar runs ───────────────────────────────────────────────────────────

@router.get("/runs", response_model=ListarRunsResponse, summary="Listar todos los runs")
def listar_runs(service: PipelineService = Depends(get_pipeline_service)) -> ListarRunsResponse:
    return service.listar_runs()


@router.get("/runs/{nombre}/dataset/download", summary="Descargar dataset depurado de un run")
def descargar_dataset(nombre: str) -> FileResponse:
    """Descarga el archivo muestra_depurada.parquet del run especificado."""
    ruta = settings.RUNS_DIR / nombre / "muestra_depurada.parquet"
    if not ruta.exists():
        raise HTTPException(status_code=404, detail=f"Dataset depurado no encontrado para run '{nombre}'.")
    return FileResponse(
        path=str(ruta),
        filename=f"dataset_limpio_{nombre}.parquet",
        media_type="application/octet-stream",
    )


@router.get("/runs/{nombre}/scorecard/download", summary="Descargar scorecard JSON de un run")
def descargar_scorecard(nombre: str) -> JSONResponse:
    """Retorna el scorecard del run para descarga directa."""
    sc_dir = settings.RUNS_DIR / nombre / "scorecards"
    if not sc_dir.exists():
        raise HTTPException(status_code=404, detail=f"Run '{nombre}' sin scorecard.")
    archivos = sorted(sc_dir.glob("scorecard_*.json"))
    if not archivos:
        raise HTTPException(status_code=404, detail="Scorecard no encontrado.")
    datos = json.loads(archivos[-1].read_text(encoding="utf-8"))
    return JSONResponse(
        content=datos,
        headers={"Content-Disposition": f'attachment; filename="scorecard_{nombre}.json"'},
    )


@router.get("/runs/{nombre}", response_model=RunResumen, summary="Detalle de un run")
def obtener_run(nombre: str, service: PipelineService = Depends(get_pipeline_service)) -> RunResumen:
    run = service.obtener_run(nombre)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Run '{nombre}' no encontrado.")
    return run
