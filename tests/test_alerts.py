"""Ejecutar desde la raíz con python -m unittest discover -s tests."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import pandas as pd

from backend.app.config import settings as api_settings
from backend.app.routers.pipeline import descargar_scorecard
from backend.app.services.pipeline_service import _construir_scorecard_resumen
from src.alerts import evaluar_alertas
from src.config import settings
from src.scorecard import generar_scorecard


STUDY = Path(__file__).resolve().parents[1] / "data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json"


def ejemplo(duplicados=10, pii=2, media=0.001, conservados=95, porcentaje=0):
    return {
        "fecha_generacion": "2026-05-17T21:27:58",
        "metricas": {
            "MI-01_ratio_duplicados": {"valor": duplicados},
            "MI-02_pct_pii": {"valor": pii},
            "MI-03_toxicidad": {"score_promedio": media, "pct_documentos_toxicos": porcentaje},
            "MI-04_registros_limpios": {"valor": conservados},
        },
    }


def estados(sc):
    return [bloque["estado"] for bloque in sc["metricas"].values()]


class TestAlertas(unittest.TestCase):
    def test_igualdad_y_ambos_lados_de_cada_umbral(self):
        for valores, estado in [
            ((10, 2, 0.001, 95), "ok"),
            ((9.99, 1.99, 0.000999, 95.01), "ok"),
            ((10.01, 2.01, 0.001001, 94.99), "alerta"),
        ]:
            with self.subTest(valores=valores):
                self.assertEqual(estados(evaluar_alertas(ejemplo(*valores))), [estado] * 4)

    def test_mi03_solo_depende_del_promedio(self):
        for media, porcentaje, esperado in [(0.000224, 5.51, "ok"), (0.0011, 1, "alerta")]:
            resumen = _construir_scorecard_resumen(ejemplo(media=media, porcentaje=porcentaje))
            self.assertEqual(resumen.mi_03_toxicidad.estado, esperado)
            self.assertEqual(resumen.mi_03_toxicidad.valor, media)
            self.assertEqual(resumen.mi_03_toxicidad.recomendacion, resumen.recomendaciones[2])

    def test_una_metrica_ausente_no_se_marca_como_correcta(self):
        datos = ejemplo()
        del datos["metricas"]["MI-03_toxicidad"]
        self.assertEqual(_construir_scorecard_resumen(datos).mi_03_toxicidad.estado, "sin_datos")

    def test_estudio_y_descarga_sin_modificar_el_archivo(self):
        original = STUDY.read_bytes()
        datos = json.loads(original)
        resumen = _construir_scorecard_resumen(datos)
        with patch.object(api_settings, "RUNS_DIR", STUDY.parents[2]):
            descarga = json.loads(descargar_scorecard("test-nuevo").body)
        self.assertEqual(estados(descarga), ["ok", "alerta", "ok", "ok"])
        self.assertEqual(resumen.recomendaciones, descarga["recomendaciones"])
        self.assertEqual(resumen.mi_03_toxicidad.score_promedio, 0.000224)
        self.assertEqual(resumen.mi_03_toxicidad.documentos_toxicos, 1834)
        self.assertEqual(datos, json.loads(original))
        self.assertEqual(STUDY.read_bytes(), original)

    def test_informe_nuevo_y_api_coinciden(self):
        with TemporaryDirectory() as folder:
            ruta = Path(folder)
            parquet = ruta / "textos.parquet"
            pd.DataFrame({"score_toxicidad": [0.002] + [0.0]*9, "pii_detectada": [False]*10}).to_parquet(parquet)
            with patch.object(settings, "rutas", type(settings.rutas)(
                parquet_pii=parquet, duplicados=ruta / "pares.json",
                metadatos_ingesta=ruta / "entrada.json", dir_scorecards=ruta,
            )):
                sc = generar_scorecard()
            self.assertEqual(estados(sc), ["ok"]*4)
            self.assertEqual(sc["metricas"]["MI-03_toxicidad"]["pct_documentos_toxicos"], 10)
            self.assertEqual(sc["recomendaciones"], _construir_scorecard_resumen(sc).recomendaciones)
            self.assertEqual(sc, json.loads(next(ruta.glob("scorecard_*.json")).read_bytes()))
