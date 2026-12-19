"""
models/pipeline.py — Schemas Pydantic de request/response para el pipeline.

REGLA: Sin logica de negocio aqui. Solo forma de los datos.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field


# ─── Enums ────────────────────────────────────────────────────────────────────

class FuenteDatos(str, Enum):
    """Fuentes de datos soportadas por el pipeline."""
    INCLUIDA     = "incluida"       # data/muestra_cc.jsonl (CC descargado)
    DESCARGAR    = "descargar"      # descarga nueva desde CC
    PERSONALIZADO = "personalizado" # dataset subido por el usuario


class EstadoRun(str, Enum):
    """Estado de una ejecucion del pipeline."""
    PENDIENTE = "pendiente"
    EJECUTANDO = "ejecutando"
    COMPLETADO = "completado"
    FALLIDO = "fallido"


# ─── Requests ─────────────────────────────────────────────────────────────────

class EjecutarPipelineRequest(BaseModel):
    """Payload para POST /api/pipeline/ejecutar."""

    nombre: str = Field(
        ...,
        min_length=3,
        max_length=60,
        pattern=r"^[a-zA-Z0-9_\-]+$",
        description="Nombre del run. Solo alfanumerico, guiones y guiones bajos.",
        examples=["cc_2024_espanol", "mi_dataset_v2"],
    )
    fuente: FuenteDatos = Field(
        default=FuenteDatos.INCLUIDA,
        description="Fuente de datos a procesar.",
    )
    ruta_dataset: str | None = Field(
        default=None,
        description="Ruta relativa al dataset cuando fuente=personalizado.",
        examples=["data/mi_dataset.jsonl"],
    )
    tamano_mb: int | None = Field(
        default=None,
        ge=5,
        le=200,
        description="Tamano deseado de la muestra en MB. Se convierte a limite de registros.",
    )


# ─── Responses ────────────────────────────────────────────────────────────────

class MetricaIntegridad(BaseModel):
    """Snapshot de una metrica de integridad del scorecard."""
    valor: float | None
    unidad: str
    umbral_alerta: str
    estado: str  # "ok" | "alerta" | "sin_datos"
    recomendacion: str
    # Campos extra del scorecard — opcionales según la métrica
    score_promedio: float | None = None
    pct_documentos_toxicos: float | None = None
    documentos_toxicos: int | None = None
    documentos_con_pii: int | None = None
    registros_originales: int | None = None
    registros_finales: int | None = None
    pares_duplicados: int | None = None


class ScorecardResumen(BaseModel):
    """Resumen del scorecard de un run."""
    scorecard_id: str
    run: str
    fecha_generacion: datetime
    mi_01_duplicados: MetricaIntegridad
    mi_02_pii: MetricaIntegridad
    mi_03_toxicidad: MetricaIntegridad
    mi_04_limpios: MetricaIntegridad
    recomendaciones: list[str]


class LatenciasRun(BaseModel):
    """Tiempos de ejecucion por modulo."""
    run: str
    latencias: dict[str, float]
    total_s: float


class RunResumen(BaseModel):
    """Resumen de un run completo."""
    nombre: str
    estado: EstadoRun
    fecha_inicio: datetime | None = None
    fecha_fin: datetime | None = None
    total_documentos: int | None = None
    scorecard: ScorecardResumen | None = None
    latencias: LatenciasRun | None = None
    error: str | None = None


class EjecutarPipelineResponse(BaseModel):
    """Respuesta a POST /api/pipeline/ejecutar."""
    run: str
    estado: EstadoRun
    mensaje: str
    run_dir: str


class ListarRunsResponse(BaseModel):
    """Respuesta a GET /api/runs."""
    total: int
    runs: list[RunResumen]


class HealthResponse(BaseModel):
    """Respuesta a GET /health."""
    status: str
    version: str
    pipeline_root: str
