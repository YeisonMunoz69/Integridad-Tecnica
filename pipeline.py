"""
pipeline.py — Entry point del pipeline de integridad tecnica.

Responsabilidad: mostrar el menu de seleccion de fuente de datos,
luego orquestar la ejecucion secuencial de los 6 modulos.

Ninguna logica de negocio vive aqui — solo conecta modulos.

Uso:
    python pipeline.py
    python pipeline.py --clean    (limpia salidas anteriores primero)
    python pipeline.py --fuente incluida     (sin menu interactivo)
    python pipeline.py --fuente personalizado --ruta data/mi_dataset.csv
"""
import argparse
import sys
import time
from pathlib import Path

from src.config import settings
from src.utils.io import guardar_json

# Modulos del pipeline en src/
from src.ingestion import ejecutar_ingesta
from src.cleaning import ejecutar_limpieza
from src.deduplication import ejecutar_deduplicacion
from src.toxicity import ejecutar_analisis_toxicidad
from src.pii_detection import ejecutar_deteccion_pii
from src.scorecard import generar_scorecard


# ─── Configuracion ────────────────────────────────────────────────────────────

PASOS_ANALISIS = [
    ("Filtros Heuristicos",           "SCRUM-21", ejecutar_limpieza),
    ("Deduplicacion (MinHash + LSH)", "SCRUM-20", ejecutar_deduplicacion),
    ("Analisis de Toxicidad",         "SCRUM-22", ejecutar_analisis_toxicidad),
    ("Deteccion de PII (Regex)",      "SCRUM-23", ejecutar_deteccion_pii),
    ("Scorecard de Integridad",       "SCRUM-24", generar_scorecard),
]


# ─── Menu interactivo ─────────────────────────────────────────────────────────

def mostrar_menu_bienvenida() -> tuple[str, Path | None]:
    """
    Muestra el menu de seleccion de fuente de datos.

    Returns:
        Tupla (fuente, ruta_personalizada):
          fuente = 'incluida' | 'descargar' | 'personalizado'
          ruta_personalizada = Path si fuente='personalizado', None en otro caso
    """
    print()
    print("=" * 66)
    print("  PIPELINE DE EVALUACION DE INTEGRIDAD TECNICA EN DATOS DE LLMs")
    print("  Colegio Mayor del Cauca — Ingenieria Informatica")
    print("=" * 66)
    print()
    print("  Seleccione la fuente de datos:")
    print()
    print("  [1] Usar muestra incluida (~500 MB de Common Crawl real)")
    print(f"      -> Archivo: {settings.rutas.muestra_jsonl}")
    print()
    print("  [2] Descargar muestra de Common Crawl (~150 MB comprimido)")
    print("      ADVERTENCIA: Requiere internet. Puede demorar varios")
    print("      minutos. Muestras >1 GB aumentan significativamente")
    print("      el consumo de RAM y tiempo de procesamiento.")
    print()
    print("  [3] Usar su propio dataset")
    print("      Formatos soportados: JSONL, CSV, Parquet")
    print("      Requisito: columna 'texto' (y opcionalmente 'url')")
    print()
    print("  [0] Salir")
    print()

    while True:
        opcion = input("  Opcion: ").strip()

        if opcion == "0":
            print("  Saliendo...")
            sys.exit(0)

        elif opcion == "1":
            if not settings.rutas.muestra_jsonl.exists():
                print(f"\n  [!] No se encontro {settings.rutas.muestra_jsonl}.")
                print("      Ejecute la opcion [2] para descargar primero.\n")
                continue
            return "incluida", None

        elif opcion == "2":
            return "descargar", None

        elif opcion == "3":
            ruta_str = input("\n  Ingrese la ruta al archivo: ").strip().strip('"')
            ruta = Path(ruta_str)
            if not ruta.exists():
                print(f"  [!] Archivo no encontrado: {ruta}\n")
                continue
            ext = ruta.suffix.lower()
            if ext not in (".jsonl", ".json", ".csv", ".parquet"):
                print("  [!] Formato no soportado. Use .jsonl, .csv o .parquet\n")
                continue
            return "personalizado", ruta

        else:
            print("  Opcion no valida. Ingrese 1, 2, 3 o 0.\n")


# ─── Funciones de soporte ─────────────────────────────────────────────────────

def _limpiar_salidas() -> None:
    """Elimina archivos generados por ejecuciones anteriores."""
    print("[CLEAN] Limpiando salidas anteriores...")
    targets = [
        settings.rutas.parquet_crudo, settings.rutas.parquet_depurado,
        settings.rutas.parquet_toxicidad, settings.rutas.parquet_pii,
        settings.rutas.metadatos_ingesta, settings.rutas.duplicados, settings.rutas.latencias,
    ]
    for ruta in targets:
        if ruta.exists():
            ruta.unlink()
            print(f"  Eliminado: {ruta}")
    print()


def _mostrar_resumen(latencias: dict[str, float], exitos: int, total: int) -> None:
    """Muestra el resumen de archivos y latencias al final del pipeline."""
    archivos = [
        (settings.rutas.parquet_crudo,       "Dataset columnar (SCRUM-19)"),
        (settings.rutas.metadatos_ingesta,   "Metadatos de procedencia (SCRUM-19)"),
        (settings.rutas.parquet_depurado,    "Dataset depurado (SCRUM-21)"),
        (settings.rutas.duplicados,          "Pares duplicados (SCRUM-20)"),
        (settings.rutas.parquet_toxicidad,   "Dataset con toxicidad (SCRUM-22)"),
        (settings.rutas.parquet_pii,         "Dataset con PII (SCRUM-23)"),
    ]
    print("\n" + "=" * 70)
    print("ARCHIVOS GENERADOS")
    print("=" * 70)
    for ruta, desc in archivos:
        estado = "[OK]" if ruta.exists() else "[X] "
        print(f"  {estado} {ruta}  <- {desc}")
    for sc in sorted(settings.rutas.dir_scorecards.glob("scorecard_*.json")):
        print(f"  [OK] {sc}  <- Scorecard")

    print("\n" + "=" * 70)
    print("LATENCIAS POR MODULO")
    print("=" * 70)
    for nombre, dur in latencias.items():
        print(f"  {nombre:<42} {dur:.2f} s")
    print(f"  {'TOTAL':<42} {sum(latencias.values()):.2f} s")
    print("=" * 70)


# ─── Entry point ──────────────────────────────────────────────────────────────

def ejecutar_pipeline(
    fuente: str = "menu",
    ruta_personalizada: Path | None = None,
    limpiar: bool = False,
    nombre_run: str | None = None,
    limite_registros: int | None = None,
) -> None:
    """
    Orquesta el pipeline completo.

    Args:
        fuente: 'menu' (interactivo) | 'incluida' | 'descargar' | 'personalizado'
        ruta_personalizada: Ruta al dataset cuando fuente='personalizado'.
        limpiar: Si True, elimina salidas anteriores antes de ejecutar.
        limite_registros: Limite de registros a extraer del WET (solo para fuente='descargar').
    """
    from datetime import datetime
    if nombre_run:
        run_dir = settings.configurar_run(nombre_run)
    else:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        run_dir = settings.configurar_run(f"run_{ts}")

    print()
    print("=" * 70)
    print("  PIPELINE — Run: " + str(settings.run_activo))
    print("  Carpeta: " + str(run_dir))
    print("=" * 70)
    print()

    if limpiar:
        _limpiar_salidas()

    # Paso 0: Seleccion de fuente
    ruta_ingesta: Path | None = None

    if fuente == "menu":
        fuente, ruta_personalizada = mostrar_menu_bienvenida()
        print()

    if fuente == "descargar":
        from scripts.descargar_common_crawl import descargar_muestra
        print("[INFO] Descargando muestra de Common Crawl...", flush=True)
        kwargs = {}
        if limite_registros:
            kwargs["limite"] = limite_registros
        ruta_ingesta = descargar_muestra(**kwargs)

    elif fuente == "personalizado":
        ruta_ingesta = ruta_personalizada

    else:  # incluida — usar la muestra de Common Crawl descargada
        cc_path = settings.rutas.muestra_cc_jsonl
        ruta_ingesta = cc_path if cc_path.exists() else settings.rutas.muestra_jsonl
        if not cc_path.exists():
            print(f"[WARN] {cc_path} no encontrado — usando muestra de desarrollo ({settings.rutas.muestra_jsonl})")

    # Paso 1: Ingesta
    print("-" * 70)
    print("MODULO: Ingesta (JSONL/CSV/Parquet -> Parquet) (SCRUM-19)")
    print("-" * 70)
    latencias: dict[str, float] = {}
    exitos = 0

    t0 = time.time()
    try:
        ejecutar_ingesta(ruta_entrada=ruta_ingesta)
        latencias["Ingesta"] = round(time.time() - t0, 2)
        exitos += 1
        print(f"\n[OK] Ingesta completada en {latencias['Ingesta']:.2f} s.\n")
    except Exception as exc:
        latencias["Ingesta"] = round(time.time() - t0, 2)
        print(f"\n[X] Ingesta fallo: {exc}")
        return

    # Pasos 2-6: Modulos de analisis
    for nombre, scrum, funcion in PASOS_ANALISIS:
        print("-" * 70)
        print(f"MODULO: {nombre} ({scrum})")
        print("-" * 70)
        t0 = time.time()
        try:
            funcion()
            dur = round(time.time() - t0, 2)
            latencias[nombre] = dur
            exitos += 1
            print(f"\n[OK] {nombre} completado en {dur:.2f} s.\n")
        except Exception as exc:
            latencias[nombre] = round(time.time() - t0, 2)
            print(f"\n[X] {nombre} fallo: {exc}")
            break

    # Guardar latencias y mostrar resumen
    total_pasos = 1 + len(PASOS_ANALISIS)
    guardar_json(
        {"latencias": latencias, "total_s": round(sum(latencias.values()), 2)},
        settings.rutas.latencias,
    )
    print(f"\n  Modulos completados: {exitos}/{total_pasos}")
    if exitos == total_pasos:
        print(f"\n[INFO] Pipeline completado exitosamente.")
        print(f"[INFO] Resultados guardados en: {run_dir}")
    _mostrar_resumen(latencias, exitos, total_pasos)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Pipeline de integridad tecnica en datos de LLMs")
    parser.add_argument(
        "--fuente",
        choices=["menu", "incluida", "descargar", "personalizado"],
        default="menu",
        help="Fuente de datos (default: menu interactivo)",
    )
    parser.add_argument("--ruta", type=Path, default=None, help="Ruta al dataset personalizado")
    parser.add_argument("--clean", action="store_true", help="Limpiar salidas anteriores")
    parser.add_argument(
        "--nombre",
        type=str,
        default=None,
        help="Nombre del run (ej: 'cc_2024_español'). Si no se da, se genera con timestamp.",
    )
    parser.add_argument(
        "--limite",
        type=int,
        default=None,
        help="Limite de registros a extraer del WET (solo para fuente='descargar').",
    )
    args = parser.parse_args()
    ejecutar_pipeline(
        fuente=args.fuente,
        ruta_personalizada=args.ruta,
        limpiar=args.clean,
        nombre_run=args.nombre,
        limite_registros=args.limite,
    )
