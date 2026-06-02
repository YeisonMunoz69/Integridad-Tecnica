"""
config.py — Fuente unica de verdad para toda la configuracion del pipeline.

REGLA: Este es el UNICO archivo que define constantes, umbrales y rutas.
Ningun otro modulo en src/ debe hardcodear valores numericos o rutas.

Para aislar outputs por ejecucion:
    settings.configurar_run("nombre_del_run")
    # A partir de aqui, todos los modulos escriben en data/runs/nombre_del_run/
"""
from dataclasses import dataclass, field
from pathlib import Path


# ============================================================
# RUTAS (relativas a la raíz del proyecto)
# ============================================================

@dataclass(frozen=True)
class Rutas:
    """Todas las rutas de entrada/salida del pipeline."""
    # Entrada — muestra de prueba (54 docs, dev/testing)
    muestra_jsonl: Path = Path("data/muestra.jsonl")
    # Entrada — muestra Common Crawl real descargada (~199 MB, producción)
    muestra_cc_jsonl: Path = Path("data/muestra_cc.jsonl")

    # Parquet intermedios y finales
    parquet_crudo: Path = Path("data/muestra.parquet")
    parquet_depurado: Path = Path("data/muestra_depurada.parquet")
    parquet_toxicidad: Path = Path("data/muestra_con_toxicidad.parquet")
    parquet_pii: Path = Path("data/muestra_con_pii.parquet")

    # Resultados estructurados
    metadatos_ingesta: Path = Path("data/metadatos_ingesta.json")
    duplicados: Path = Path("data/duplicados_encontrados.json")
    latencias: Path = Path("data/latencias_pipeline.json")

    # Scorecards
    dir_scorecards: Path = Path("data/scorecards")

    # Diccionario de toxicidad
    diccionario_toxicidad: Path = Path("toxicidad_dic.json")

    # Reportes HTML
    dir_reportes: Path = Path("reportes")


# ============================================================
# PARÁMETROS DE INGESTA (SCRUM-19)
# ============================================================

@dataclass(frozen=True)
class ConfigIngesta:
    """Parámetros del pipeline de ingesta."""
    chunk_size: int = 10_000           # Filas por lote (ajustado para ~500 MB+)
    columnas_parquet: tuple = ("url", "texto", "texto_limpio")


# ============================================================
# PARÁMETROS DE LIMPIEZA HEURÍSTICA (SCRUM-21)
# ============================================================

@dataclass(frozen=True)
class ConfigLimpieza:
    """Umbrales de los filtros heurísticos."""
    umbral_ratio_html: float = 0.30    # Ratio HTML/texto máximo permitido
    longitud_minima: int = 100         # Caracteres mínimos en texto_limpio


# ============================================================
# PARÁMETROS DE DEDUPLICACIÓN MINHASH (SCRUM-20)
# ============================================================

@dataclass(frozen=True)
class ConfigDeduplicacion:
    """Parámetros del algoritmo MinHash + LSH."""
    n_gramas: int = 5                  # Tamaño de shingles de caracteres
    num_perm: int = 64                 # Funciones hash (64=rapido, 128=preciso)
    umbral_jaccard: float = 0.80       # Similitud mínima para considerar duplicado
    bandas: int = 8                    # Bandas LSH (num_perm debe ser divisible)

    @property
    def filas_por_banda(self) -> int:
        return self.num_perm // self.bandas


# ============================================================
# PARÁMETROS DE TOXICIDAD (SCRUM-22)
# ============================================================

@dataclass(frozen=True)
class ConfigToxicidad:
    """Umbral de clasificación de toxicidad."""
    umbral_toxico: float = 0.50        # Score > umbral → documento tóxico


# ============================================================
# PARÁMETROS DEL SCORECARD (SCRUM-24)
# ============================================================

@dataclass(frozen=True)
class ConfigScorecard:
    """Umbrales de alerta para las métricas de integridad."""
    umbral_alerta_duplicados: float = 10.0   # % máximo recomendado
    umbral_alerta_pii: float = 2.0           # % máximo recomendado
    umbral_alerta_toxicidad: float = 0.001   # Score promedio máximo
    umbral_alerta_limpieza: float = 5.0      # % máximo de descarte recomendado


# ============================================================
# CONFIGURACIÓN GLOBAL (instancia única)
# ============================================================

@dataclass  # NO frozen — permite configurar_run() mutar self.rutas
class Settings:
    """Configuracion completa del pipeline. Instanciar una sola vez."""
    rutas: Rutas = field(default_factory=Rutas)
    ingesta: ConfigIngesta = field(default_factory=ConfigIngesta)
    limpieza: ConfigLimpieza = field(default_factory=ConfigLimpieza)
    deduplicacion: ConfigDeduplicacion = field(default_factory=ConfigDeduplicacion)
    toxicidad: ConfigToxicidad = field(default_factory=ConfigToxicidad)
    scorecard: ConfigScorecard = field(default_factory=ConfigScorecard)

    def configurar_run(self, nombre: str) -> Path:
        """
        Configura un contexto de ejecucion aislado para el run nombrado.

        Crea la carpeta data/runs/{nombre}/ y actualiza self.rutas para que
        todos los outputs del pipeline se dirijan ahi. Los inputs compartidos
        (fuente JSONL, diccionario de toxicidad) se mantienen en su ruta original.

        Pensado para:
          - CLI: python pipeline.py --nombre mi_experimento
          - API: POST /api/pipeline/ejecutar  { "nombre": "run_2024_cc" }

        Args:
            nombre: Identificador del run. Se sanitiza automaticamente
                    (espacios -> guion, mayusculas -> minusculas).

        Returns:
            Path al directorio del run creado.
        """
        # Sanitizar nombre: solo alfanumerico, guiones y guiones bajos
        import re
        nombre_limpio = re.sub(r"[^\w\-]", "_", nombre.strip().lower())
        if not nombre_limpio:
            raise ValueError("El nombre del run no puede estar vacio.")

        run_dir = Path("data/runs") / nombre_limpio
        run_dir.mkdir(parents=True, exist_ok=True)
        (run_dir / "scorecards").mkdir(exist_ok=True)

        # Crear nueva instancia Rutas apuntando al run_dir
        # Los inputs (JSONL fuente, diccionario) se mantienen compartidos
        self.rutas = Rutas(
            muestra_jsonl=self.rutas.muestra_jsonl,
            parquet_crudo=run_dir / "muestra.parquet",
            parquet_depurado=run_dir / "muestra_depurada.parquet",
            parquet_toxicidad=run_dir / "muestra_con_toxicidad.parquet",
            parquet_pii=run_dir / "muestra_con_pii.parquet",
            metadatos_ingesta=run_dir / "metadatos_ingesta.json",
            duplicados=run_dir / "duplicados_encontrados.json",
            latencias=run_dir / "latencias_pipeline.json",
            dir_scorecards=run_dir / "scorecards",
            diccionario_toxicidad=self.rutas.diccionario_toxicidad,
            dir_reportes=self.rutas.dir_reportes,
        )
        return run_dir

    @property
    def run_activo(self) -> str | None:
        """Nombre del run activo, o None si se usan rutas por defecto."""
        parts = self.rutas.parquet_crudo.parts
        if "runs" in parts:
            idx = parts.index("runs")
            return parts[idx + 1] if idx + 1 < len(parts) else None
        return None


# Instancia singleton — importar desde aqui en todos los modulos
settings = Settings()
