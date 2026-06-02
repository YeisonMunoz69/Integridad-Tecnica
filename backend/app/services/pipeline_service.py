"""
services/pipeline_service.py — Logica de negocio del pipeline de integridad.

Responsabilidad unica: orquestar la ejecucion del pipeline y construir
las respuestas estructuradas. Sin awareness de HTTP ni de FastAPI.

REGLA: No importa nada de fastapi aqui.
"""
import re
from datetime import datetime

from backend.app.config import settings
from backend.app.infrastructure.pipeline_runner import (
    lanzar_pipeline_background,
    leer_latencias_run,
    leer_scorecard_run,
    listar_runs_disponibles,
)
from backend.app.models.pipeline import (
    EstadoRun,
    EjecutarPipelineResponse,
    FuenteDatos,
    LatenciasRun,
    ListarRunsResponse,
    MetricaIntegridad,
    RunResumen,
    ScorecardResumen,
)


# ─── Helpers privados ─────────────────────────────────────────────────────────

def _sanitizar_nombre(nombre: str) -> str:
    """Convierte el nombre del run al formato seguro para carpetas."""
    return re.sub(r"[^\w\-]", "_", nombre.strip().lower())


def _construir_scorecard_resumen(sc: dict) -> ScorecardResumen:
    """Transforma el JSON del scorecard en el schema de respuesta."""
    m = sc.get("metricas", {})

    def _metrica(key: str, valor_key: str = "valor") -> MetricaIntegridad:
        bloque = m.get(key, {})
        valor = bloque.get(valor_key, bloque.get("score_promedio", 0.0))
        umbral = bloque.get("umbral_alerta", "N/A")
        estado = "alerta" if bloque.get("pct_documentos_toxicos", 0) > 5 or valor > 30 else "ok"
        return MetricaIntegridad(
            valor=valor,
            unidad=bloque.get("unidad", ""),
            umbral_alerta=umbral,
            estado=estado,
            score_promedio=bloque.get("score_promedio"),
            pct_documentos_toxicos=bloque.get("pct_documentos_toxicos"),
            documentos_toxicos=bloque.get("documentos_toxicos"),
            documentos_con_pii=bloque.get("documentos_con_pii"),
            registros_originales=bloque.get("registros_originales"),
            registros_finales=bloque.get("registros_finales"),
            pares_duplicados=bloque.get("pares_duplicados"),
        )

    return ScorecardResumen(
        scorecard_id=sc.get("scorecard_id", ""),
        run=sc.get("run", "default"),
        fecha_generacion=datetime.fromisoformat(sc["fecha_generacion"]),
        mi_01_duplicados=_metrica("MI-01_ratio_duplicados"),
        mi_02_pii=_metrica("MI-02_pct_pii"),
        mi_03_toxicidad=_metrica("MI-03_toxicidad", "score_promedio"),
        mi_04_limpios=_metrica("MI-04_registros_limpios"),
        recomendaciones=sc.get("recomendaciones", []),
    )


def _construir_run_resumen(nombre: str) -> RunResumen:
    """
    Construye el resumen de un run a partir de los archivos en disco.
    - COMPLETADO  → scorecard encontrado
    - EJECUTANDO  → directorio existe pero sin scorecard (pipeline en curso)
    - FALLIDO     → ningún caso de los anteriores (no existe el dir)
    """
    import time as _time
    from pathlib import Path as _Path

    run_dir = settings.RUNS_DIR / nombre
    sc_data = leer_scorecard_run(nombre)
    lat_data = leer_latencias_run(nombre)

    if sc_data:
        estado = EstadoRun.COMPLETADO
        scorecard = _construir_scorecard_resumen(sc_data)
        fecha_fin = scorecard.fecha_generacion
        docs = sc_data.get("metricas", {}).get(
            "MI-04_registros_limpios", {}
        ).get("registros_finales")
    elif run_dir.exists():
        # El directorio fue creado por el pipeline — está en curso
        estado = EstadoRun.EJECUTANDO
        scorecard = None
        fecha_fin = None
        docs = None
    else:
        estado = EstadoRun.FALLIDO
        scorecard = None
        fecha_fin = None
        docs = None

    latencias = None
    if lat_data:
        latencias = LatenciasRun(
            run=nombre,
            latencias=lat_data.get("latencias", lat_data),
            total_s=lat_data.get("total_s", sum(lat_data.values()) if isinstance(lat_data, dict) and "latencias" not in lat_data else 0),
        )

    return RunResumen(
        nombre=nombre,
        estado=estado,
        fecha_fin=fecha_fin,
        total_documentos=docs,
        scorecard=scorecard,
        latencias=latencias,
    )


# ─── Servicio principal ───────────────────────────────────────────────────────

class PipelineService:
    """
    Servicio de orquestacion del pipeline de integridad tecnica.

    Coordina la ejecucion del pipeline y la lectura de resultados.
    Es el unico lugar que conoce la logica de negocio del dominio.
    """

    async def ejecutar(
        self,
        nombre: str,
        fuente: FuenteDatos,
        ruta_dataset: str | None,
    ) -> EjecutarPipelineResponse:
        """
        Lanza el pipeline completo y espera su resultado.

        Args:
            nombre: Nombre del run (se sanitiza internamente).
            fuente: Fuente de datos a procesar.
            ruta_dataset: Ruta al dataset si fuente=personalizado.

        Returns:
            EjecutarPipelineResponse con estado y ubicacion de resultados.
        """
        nombre_limpio = _sanitizar_nombre(nombre)
        run_dir = settings.RUNS_DIR / nombre_limpio
        run_dir.mkdir(parents=True, exist_ok=True)

        lanzar_pipeline_background(
            nombre=nombre_limpio,
            fuente=fuente.value,
            ruta_dataset=ruta_dataset,
        )

        return EjecutarPipelineResponse(
            run=nombre_limpio,
            estado=EstadoRun.EJECUTANDO,
            mensaje=f"Pipeline '{nombre_limpio}' lanzado en background.",
            run_dir=str(run_dir),
        )

    def listar_runs(self) -> ListarRunsResponse:
        """
        Lista todos los runs existentes con su scorecard y latencias.

        Returns:
            ListarRunsResponse con la lista paginada de runs.
        """
        nombres = listar_runs_disponibles()
        runs = [_construir_run_resumen(n) for n in nombres]
        return ListarRunsResponse(total=len(runs), runs=runs)

    def obtener_run(self, nombre: str) -> RunResumen | None:
        """
        Obtiene el detalle de un run especifico.

        Args:
            nombre: Nombre del run.

        Returns:
            RunResumen o None si no existe.
        """
        run_dir = settings.RUNS_DIR / nombre
        if not run_dir.exists():
            return None
        return _construir_run_resumen(nombre)
