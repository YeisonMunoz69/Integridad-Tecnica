<p align="right"><strong>English</strong> · <a href="README.es.md" lang="es">Español</a></p>

<p align="center"><img src="frontend/public/llm-integrity.svg" width="156" alt="Illustration of a person holding an LLM Integrity sign"></p>
<h1 align="center">LLM Integrity</h1>
<p align="center">Auditing text before training a language model</p>
<p align="center"><a href="#the-study">Study</a> · <a href="#try-it-with-54-texts">Quick start</a> · <a href="#web-app">Web app</a> · <a href="Documentacion/REPORTE-COMPLETO.md">Research report</a></p>

A well-written rental listing can still contain the owner's phone number. When other sites repost the listing, they copy that number too. How do you find these cases among thousands of pages?

At Institución Universitaria Colegio Mayor del Cauca, we built **LLM Integrity** to help decide which documents to review before using them to train a language model. The application compares texts, flags patterns that may identify people and highlights language that needs a closer look.

[![LLM Integrity home page with options to start an analysis or explore saved results](Documentacion/figuras/portada.png)](Documentacion/figuras/portada.png)

## The study

On May 17, 2026, we analyzed **33,451 texts** from the `CC-MAIN-2024-10` release of Common Crawl. The filters removed 162 records that were empty, too short or contained too much HTML. Of the 33,289 texts that remained, **10,953 matched at least one pattern for personal information**.

[![The study started with 33,451 Common Crawl texts. After cleaning, 33,289 went through the analysis that produced four metrics.](Documentacion/figuras/flujo-en.svg)](Documentacion/figuras/flujo-en.svg)

These figures come from the [JSON report for the *test-nuevo* run](data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json).

| Metric | Result | How to read it |
| --- | ---: | --- |
| MI-01 · Similarity | 1,684 pairs | There were 5.06 pairs per 100 retained documents. A document can occur in more than one pair. |
| MI-02 · Potential personal information | 32.90% | Each document counts once, even when several patterns match. |
| MI-03 · Potentially offensive language | 0.000224 | Mean of the dictionary scores assigned to individual documents. |
| MI-04 · Retention | 99.52% | Share of the original texts that passed the cleaning filters. |

The 32.90% figure applies to this sample. An order number can look like a phone number. Reviewing the text is necessary to establish whether a match reveals personal information. Similarly, the dictionary can flag an offensive phrase when an author quotes it to criticize it.

### How the analysis works

1. The [reader](src/ingestion.py) records the input file's SHA-256 hash and writes the data to Parquet. The [cleaning stage](src/cleaning.py) removes empty records, texts shorter than 100 characters after stripping markup, and documents where HTML accounts for more than 30% of the original content.
2. The [similarity check](src/deduplication.py) uses sequences of five characters. MinHash produces signatures of 64 values, and LSH finds candidate pairs. The report counts pairs with an estimated Jaccard similarity of at least 0.80. Paraphrases can go undetected.
3. The [language check](src/toxicity.py) divides the sum of matched [dictionary](toxicidad_dic.json) weights by the word count. The [personal information detector](src/pii_detection.py) looks for email addresses, phone numbers, IPv4 addresses, national ID numbers and credentials embedded in URLs.
4. The [report](src/scorecard.py) brings the metrics and recommendations together. The [configuration](src/config.py) defines the thresholds used at each stage.

Text comparison took 781.53 of the 840.19 seconds recorded in this run, making it the most time-consuming step. See the [stage timings](data/runs/test-nuevo/latencias_pipeline.json), [matching pairs](data/runs/test-nuevo/duplicados_encontrados.json) and [input metadata](data/runs/test-nuevo/metadatos_ingesta.json).

## Try it with 54 texts

A [small sample](data/muestra.jsonl) lets you run all six stages on a CPU. You need Git and Python 3.11 or later. We tested the steps below with Python 3.13 on Windows.

```sh
git clone https://github.com/YeisonMunoz69/Integridad-Tecnica.git
cd Integridad-Tecnica
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS and Linux. Run the following commands from the repository root.

```sh
python -m pip install -r requirements_llm_data.txt
python pipeline.py --fuente personalizado --ruta data/muestra.jsonl --nombre ejemplo-54
```

You should see **52 of 54 texts** pass the filters, **five similar pairs** and **three documents** flagged for potential personal information. Check the JSON file in `data/runs/ejemplo-54/scorecards/`. Give each run a unique name to keep its outputs separate.

The command selects the file explicitly because `--fuente incluida` prefers `data/muestra_cc.jsonl` when available. The 199.3 MiB file used for the study is excluded from the repository. The [download script](scripts/descargar_common_crawl.py) samples segments at random, so a new download can produce different results.

## Web app

The interface is in Spanish. Install Node.js 22.12 or later and npm. Start the [FastAPI server](backend/app/main.py) in the terminal where you activated the Python environment.

```sh
python -m pip install fastapi uvicorn pydantic-settings python-multipart psutil
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, start the [React and Vite interface](frontend/src/App.jsx) from the repository root.

```sh
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Open `http://localhost:5173` and choose **Ver resultados**. Select **test-nuevo** for the study or **ejemplo-54** for your local run. The panel shows MI-03 to six decimal places. For **test-nuevo**, only MI-02 crosses its threshold. The mean language score is 0.000224. The 5.51% figure describes individual texts above the reference value.

The [same rules](src/alerts.py) drive the summary, dashboard and JSON download. Alerts trigger above 10 similar pairs per 100 texts, above 2% of texts flagged for personal information, above a mean score of 0.001, or below 95% retention. An exact match at the threshold is within range. The API recalculates recommendations from saved measurements. The [original JSON](data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json) preserves the earlier wording, which incorrectly flagged MI-03.

To download a new Common Crawl sample, choose **Iniciar análisis → Explorar demo**. This option requires an internet connection. Use the command above for the 54-text example.

### Analyze your own file

Under **Mis datos**, choose a JSONL, CSV or Parquet file with a column named `texto`. The `url` column is optional. You can also supply the file path on the command line.

```sh
python pipeline.py --fuente personalizado --ruta data/mi_muestra.csv --nombre muestra-propia
```

Flagged records retain the original text. Before sharing results, check the generated files for personal information and local file paths.

## Research and team

**Ingeniería Informática · Institución Universitaria Colegio Mayor del Cauca · 2026**

Fabián Armando Hoyos Cerón, Yeison Javier Muñoz Gómez, Juan Andrés Torres Camargo and Alex Santiago Santacruz Rivera.

The [research report](Documentacion/REPORTE-COMPLETO.md) describes the study design, the team's decisions and the limitations. The [background document](Documentacion/Investigacion.pdf) covers prior work. For more detail, see the [study figures](Documentacion/figuras/) and the [code that runs the six stages](pipeline.py).
