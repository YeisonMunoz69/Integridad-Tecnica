# Evaluación de Integridad Técnica en Datos de Entrenamiento para LLMs

Pipeline modular de auditoría de calidad para datasets web destinados al preentrenamiento de Modelos de Lenguaje de Gran Escala (LLMs), con interfaz web fullstack.

**Institución:** Institución Universitaria Colegio Mayor del Cauca — Ingeniería Informática  
**Autores:** Yeison Muñoz · Fabián Hoyos · Juan Torres · Alex Santacruz  
**Repositorio:** https://github.com/YeisonMunoz69/Integridad-Tecnica

---

## Resumen del Proyecto

Los modelos de lenguaje de gran escala (LLM) se preentrenan sobre corpus masivos extraídos de la web. Sin embargo, los pipelines de curación industriales (ej. C4, RefinedWeb) requieren infraestructura distribuida con GPU de alta memoria (80 GB VRAM+), haciéndolos inaccesibles para entornos académicos.

Este proyecto presenta un **pipeline modular de evaluación de integridad técnica** ejecutable en hardware académico sin GPU dedicada. Implementa enfoques heurísticos (MinHash+LSH, diccionarios ponderados, expresiones regulares) para detectar problemas críticos como duplicación masiva, información personal (PII) y toxicidad en corpus web como Common Crawl. Adicionalmente, cuenta con una interfaz web fullstack (FastAPI + React) para la orquestación y monitoreo sin necesidad de interactuar con la terminal.

---

## Inicio rápido

### 1. Prerrequisitos

| Herramienta | Versión mínima | Verificar con |
|-------------|:--------------:|---------------|
| Python      | 3.11           | `python --version` |
| Node.js     | 18             | `node --version` |
| npm         | 9              | `npm --version` |
| Git         | cualquiera     | `git --version` |

### 2. Clonar el repositorio

```bash
git clone https://github.com/YeisonMunoz69/Integridad-Tecnica.git
cd Integridad-Tecnica
```

### 3. Configurar el entorno Python

```bash
# Crear entorno virtual
python -m venv .venv

# Activar (Windows)
.venv\Scripts\activate

# Activar (macOS / Linux)
source .venv/bin/activate

# Instalar dependencias del pipeline
pip install -r requirements_llm_data.txt

# Instalar dependencias del backend (API REST)
pip install fastapi "uvicorn[standard]" pydantic-settings python-multipart psutil
```

### 4. Instalar dependencias del frontend

```bash
cd frontend
npm install
cd ..
```

### 5. Lanzar el sistema

Necesitas **dos terminales abiertas** con el entorno virtual activado en ambas.

**Terminal 1 — Backend:**
```bash
uvicorn backend.app.main:app --reload
```
> API en `http://localhost:8000`  
> Documentación interactiva (Swagger): `http://localhost:8000/docs`

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```
> Interfaz web en `http://localhost:5173`

### 6. Ejecutar el primer análisis

1. Abre `http://localhost:5173` en el navegador.
2. Selecciona **"Usar muestra incluida"** — procesa los 54 documentos de desarrollo en segundos, sin necesidad de descargar nada.
3. Asigna un nombre al run (ej: `prueba-inicial`) y haz clic en **Iniciar análisis**.
4. Observa el progreso módulo por módulo y consulta el scorecard al finalizar.

---

## Usar la muestra real de Common Crawl (opcional)

La muestra de Common Crawl de 33,451 documentos (199.3 MB) no está incluida en el repositorio por su tamaño. Para descargarla de forma automatizada:

```bash
python -m scripts.descargar_common_crawl
```

El archivo se guarda en `data/muestra_cc.jsonl`. A partir de ese momento, la opción **"Usar muestra incluida"** en la interfaz lo detecta y lo procesará automáticamente.

> **Tiempo estimado de descarga:** ~5 min (102 MB comprimidos de AWS desde Common Crawl).  
> **Tiempo de procesamiento:** ~14 min en hardware académico sin GPU dedicada con escalabilidad lineal observada.

---

## Uso por línea de comandos

El pipeline también funciona directamente desde terminal, sin necesidad de levantar el backend ni el frontend:

```bash
# Menú interactivo (selección de fuente paso a paso)
python pipeline.py

# Muestra incluida, run con nombre específico
python pipeline.py --fuente incluida --nombre mi-run

# Dataset propio (JSONL, CSV o Parquet — debe tener columna 'texto')
python pipeline.py --fuente personalizado --ruta data/mi_dataset.jsonl --nombre analisis-1

# Descargar muestra de Common Crawl y procesar en un solo paso
python pipeline.py --fuente descargar --nombre cc-2024
```

Los resultados se guardan en `data/runs/<nombre>/` con todos los artefactos JSON y el scorecard.

---

## ¿Qué evalúa el pipeline?

El pipeline se compone de seis módulos secuenciales que cubren las principales dimensiones de integridad técnica según el marco conceptual en investigación. Su uso reduce riesgos críticos como la contaminación de datos (data poisoning), el sesgo por sobrerepresentación, memorización de información sensible y propagación de toxicidad.

| # | Módulo | Función | Limitaciones documentadas | Artefacto generado |
|---|--------|---------|-------------------------|-------------------|
| 1 | **Ingesta** | Convierte JSONL / CSV / Parquet → columnar Parquet con cálculo de SHA-256 por archivo para trazabilidad. | Solo soporta archivos locales en un solo nodo. | `muestra.parquet`, `metadatos_ingesta.json` |
| 2 | **Filtros heurísticos** | Elimina HTML residual, documentos demasiado cortos y campos vacíos. | Las heurísticas de línea son deterministas y carecen de contexto semántico. | `muestra_depurada.parquet` |
| 3 | **Deduplicación MinHash+LSH** | Detecta cuasi-duplicados con similitud de Jaccard ≥ 0.80 para evitar sobrerepresentación. | No realiza deduplicación semántica (requeriría GPU/Embeddings). | `duplicados_encontrados.json` |
| 4 | **Toxicidad** | Score probabilístico usando diccionario ponderado de 208 términos (ES/EN/PT/FR), normalizado por número de tokens. | No detecta toxicidad implícita, sesgos sutiles, ironía ni eufemismos. | columna `score_toxicidad` en Parquet |
| 5 | **Detección de PII** | Detección mediante expresiones regulares para emails (RFC 5322), teléfonos, IPs, cédulas y credenciales en URL. | No usa NER profundo, por lo que asume una tasa conocida de falsos positivos/negativos. | columna `pii_detectada` + texto redactado |
| 6 | **Scorecard** | Consolida las métricas anteriores bajo umbrales de alerta (OK/ALERTA/CRÍTICO). | Ninguna, es módulo de unificación. | `scorecards/scorecard_*.json` |

### Métricas de integridad

| ID | Métrica | Umbral de alerta | Método |
|----|---------|:----------------:|--------|
| MI-01 | Ratio de duplicados | > 10 % | MinHash + LSH (Jaccard ≥ 0.80) |
| MI-02 | % documentos con PII | > 2 % | 5 patrones regex |
| MI-03 | Score de toxicidad promedio | > 0.001 | Diccionario ponderado 208 términos |
| MI-04 | % registros estructuralmente limpios | < 95 % | Filtros heurísticos |

---

## Resultados de referencia

La prueba de ejecución principal se corrió sobre un subconjunto real **CC-MAIN-2024-10** (33,451 documentos, 199.3 MB, hash SHA-256: `d1260c04...`). Las métricas obtenidas confirmaron la viabilidad de uso en hardware de consumo sin GPU dedicada.

| Métrica de Integridad | Valor Obtenido | Estado en Scorecard |
|-----------------------|:--------------:|:-------------------:|
| **MI-01** (Ratio Duplicados) | 5.06 % | **OK** |
| **MI-02** (% Documentos con PII) | 32.9 % | **ALERTA** |
| **MI-03** (Toxicidad Promedio) | 0.000224 | **OK** |
| **MI-04** (% Limpieza Estructural) | 99.52 % | **OK** |
| **Rendimiento** (Tiempo total) | 840 s (~14 min) | — |

*El estado de ALERTA para la métrica PII evidencia que los sets web no filtrados contienen grandes volúmenes de datos personales que representan un riesgo importante si se utilizan crudos para entrenar LLMs (riesgo de memorización).*

---

## Arquitectura del Sistema

El proyecto fue diseñado aplicando metodologías de arquitectura C4, transicionando desde una aproximación teórica a un sistema modular escalable:

- **Frontend (SPA):** Desarrollado en React 19 + Vite 6 para el consumo visual de métricas, permitiendo ejecución de runs y visualizaciones diff (ej. texto limpio vs. texto con PII redactada).
- **Backend (API REST):** FastAPI expone los endpoints de ejecución sin bloqueo y provee websockets para emitir progreso de la auditoría en tiempo real.
- **Pipeline Data (Python):** Capa de analítica central (`src/`) soportada por Apache Parquet para almacenamiento columnar, Snappy para compresión, y `datasketch` para los conjuntos de LSH en la deduplicación concurrente.

---

## Estructura del proyecto

```
Integridad-Tecnica/
├── pipeline.py                  ← Entry point del pipeline (CLI + invocado por backend)
├── toxicidad_dic.json           ← Diccionario de toxicidad (208 términos)
├── requirements_llm_data.txt    ← Dependencias del pipeline
│
├── src/                         ← Módulos del pipeline
│   ├── config.py                ← Fuente única de verdad (umbrales, rutas, parámetros)
│   ├── ingestion.py
│   ├── cleaning.py
│   ├── deduplication.py
│   ├── toxicity.py
│   ├── pii_detection.py
│   ├── scorecard.py
│   └── utils/
│
├── backend/                     ← API REST (FastAPI + Uvicorn)
│   └── app/
│       ├── main.py
│       ├── config.py
│       ├── routers/             ← pipeline, system, health, websocket
│       ├── services/
│       ├── infrastructure/      ← Ejecución no bloqueante (threading + subprocess)
│       └── models/              ← Schemas Pydantic v2
│
├── frontend/                    ← Interfaz web (React 19 + Vite 6)
│   └── src/
│       ├── pages/               ← Landing, DemoSetup, PipelineRun, Dashboard, DiffView
│       ├── components/
│       ├── context/
│       └── services/
│
├── scripts/
│   └── descargar_common_crawl.py
│
└── data/
    ├── muestra.jsonl            ← Muestra de desarrollo (54 docs, incluida en el repo)
    ├── muestra_cc.jsonl         ← [no incluida] Muestra CC real (199 MB — ver paso 6)
    └── runs/                    ← Artefactos por run (scorecards, latencias, logs)
```

---

## Stack tecnológico

| Capa | Tecnología |
|------|-----------|
| Pipeline | Python 3.11+, pandas, pyarrow, datasketch |
| Backend | FastAPI, Uvicorn, Pydantic v2 |
| Frontend | React 19, Vite 6, React Router 7 |
| Formato de datos | Apache Parquet (Snappy), JSON |
| Control de versiones | Git + GitHub |

---

*Colegio Mayor del Cauca — Ingeniería Informática, 2026*
