<p align="right"><a href="README.md" lang="en">English</a> · <strong>Español</strong></p>

<p align="center"><img src="frontend/public/llm-integrity.svg" width="156" alt="Personaje con el cartel de LLM Integrity"></p>
<h1 align="center">LLM Integrity</h1>
<p align="center">Evaluación de textos antes de entrenar un modelo de lenguaje</p>
<p align="center"><a href="#el-estudio">Estudio</a> · <a href="#prueba-con-54-textos">Prueba local</a> · <a href="#aplicación-web">Aplicación web</a> · <a href="Documentacion/REPORTE-COMPLETO.md">Informe de investigación</a></p>

Un anuncio de arriendo puede estar bien escrito y conservar el teléfono de quien lo publicó. Si aparece en varios portales, ese dato también se repite. ¿Cómo encontrar estos casos entre miles de páginas?

En la Institución Universitaria Colegio Mayor del Cauca desarrollamos **LLM Integrity** para decidir qué textos revisar antes de usarlos en el entrenamiento de un modelo de lenguaje. La aplicación compara documentos, busca patrones de datos personales y señala expresiones que requieren una lectura en contexto.

[![Portada de LLM Integrity con las opciones para iniciar un análisis o consultar resultados](Documentacion/figuras/portada.png)](Documentacion/figuras/portada.png)

## El estudio

El 17 de mayo de 2026 analizamos **33.451 textos** de Common Crawl, del rastreo `CC-MAIN-2024-10`. Los filtros descartaron 162 registros por exceso de HTML, falta de contenido o longitud insuficiente. De los 33.289 restantes, **10.953 coincidieron con al menos un patrón de datos personales**.

[![Recorrido de los 33.451 textos de Common Crawl hasta el informe de cuatro indicadores. Tras la limpieza quedaron 33.289.](Documentacion/figuras/flujo-es.svg)](Documentacion/figuras/flujo-es.svg)

La siguiente tabla recoge los valores del [informe JSON de la ejecución *test-nuevo*](data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json).

| Indicador | Resultado | Cómo se interpreta |
| --- | ---: | --- |
| MI-01 · Similitud | 1.684 pares | Hay 5,06 pares por cada 100 textos conservados. Un documento puede aparecer en varios pares. |
| MI-02 · Posibles datos personales | 32,90 % | Cada texto cuenta una sola vez, aunque coincida con varios patrones. |
| MI-03 · Lenguaje potencialmente ofensivo | 0,000224 | Promedio de las puntuaciones que asigna el diccionario a cada documento. |
| MI-04 · Conservación | 99,52 % | Proporción de los textos de entrada que pasaron la limpieza. |

El 32,90 % describe esta muestra. Una referencia de pedido puede parecer un teléfono. Para confirmar qué coincidencias exponen datos de una persona hay que leer los textos. De igual modo, el diccionario puede marcar una expresión ofensiva aunque el autor la esté citando para cuestionarla.

### Cómo se calculan los resultados

1. La [lectura](src/ingestion.py) registra la huella SHA-256 del archivo y prepara los datos en Parquet. La [limpieza](src/cleaning.py) descarta registros vacíos, textos con menos de 100 caracteres útiles y documentos cuyo contenido original supera el 30 % de HTML.
2. La [comparación](src/deduplication.py) usa grupos de cinco caracteres. MinHash genera firmas de 64 valores y LSH propone candidatos. El informe cuenta los pares con una similitud estimada de Jaccard de al menos 0,80. Dos paráfrasis pueden pasar inadvertidas.
3. El [análisis de lenguaje](src/toxicity.py) divide la suma de los pesos del [diccionario](toxicidad_dic.json) entre el número de palabras. El [detector de datos personales](src/pii_detection.py) busca correos, teléfonos, direcciones IPv4, números de cédula y credenciales en enlaces.
4. El [informe](src/scorecard.py) reúne los resultados y las recomendaciones. La [configuración](src/config.py) permite revisar los umbrales de cada etapa.

En esta ejecución, la comparación de textos tomó 781,53 de los 840,19 segundos registrados. Es la etapa que más tiempo consumió en esta prueba. Se pueden consultar los [tiempos por etapa](data/runs/test-nuevo/latencias_pipeline.json), los [pares encontrados](data/runs/test-nuevo/duplicados_encontrados.json) y los [metadatos de entrada](data/runs/test-nuevo/metadatos_ingesta.json).

## Prueba con 54 textos

El repositorio incluye una [muestra pequeña](data/muestra.jsonl) para ejecutar las seis etapas en CPU. Basta con Git y Python 3.11 o posterior. Probamos estos pasos con Python 3.13 en Windows.

```sh
git clone https://github.com/YeisonMunoz69/Integridad-Tecnica.git
cd Integridad-Tecnica
python -m venv .venv
```

Activa el entorno con `.\.venv\Scripts\Activate.ps1` en PowerShell o `source .venv/bin/activate` en macOS y Linux. Desde la raíz del repositorio, ejecuta lo siguiente.

```sh
python -m pip install -r requirements_llm_data.txt
python pipeline.py --fuente personalizado --ruta data/muestra.jsonl --nombre ejemplo-54
```

En esta prueba pasan la limpieza **52 de los 54 textos**. El análisis encuentra **cinco pares similares** y **tres documentos** con posibles datos personales. Abre el JSON de `data/runs/ejemplo-54/scorecards/` para comprobarlo. Utiliza un nombre distinto para conservar las salidas de cada prueba.

El comando indica el archivo de forma explícita porque `--fuente incluida` da prioridad a `data/muestra_cc.jsonl` si ya existe. El archivo de 199,3 MiB del estudio queda fuera del repositorio. El [programa de descarga](scripts/descargar_common_crawl.py) selecciona segmentos al azar, por lo que otra descarga puede dar resultados distintos.

## Aplicación web

La interfaz está en español. Para abrirla, instala Node.js 22.12 o posterior y npm. En la terminal donde activaste el entorno de Python, inicia la [API de FastAPI](backend/app/main.py).

```sh
python -m pip install fastapi uvicorn pydantic-settings python-multipart psutil
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

En una segunda terminal, desde la raíz del repositorio, inicia la [interfaz de React y Vite](frontend/src/App.jsx).

```sh
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Abre `http://localhost:5173`. En **Ver resultados**, selecciona **test-nuevo** para consultar el estudio o **ejemplo-54** para revisar tu prueba. El panel muestra MI-03 con seis decimales. En **test-nuevo** solo se activa la alerta de MI-02. La puntuación media es de 0,000224. El 5,51 % indica cuántos textos superaron individualmente el valor de referencia.

El resumen, el panel y la descarga en JSON comparten [los mismos criterios](src/alerts.py). Se activa una alerta cuando hay más de 10 pares similares por cada 100 textos, más del 2 % de textos con posibles datos personales, una media superior a 0,001 o una conservación inferior al 95 %. La igualdad queda dentro del límite. La API actualiza las recomendaciones a partir de las mediciones guardadas. El [JSON original](data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json) conserva el texto anterior, que señalaba MI-03 por error.

Si quieres descargar una muestra nueva de Common Crawl, elige **Iniciar análisis → Explorar demo**. Esa opción requiere conexión a internet. Para ejecutar la prueba de 54 textos usa el comando anterior.

### Analizar otro archivo

En **Mis datos**, elige un archivo JSONL, CSV o Parquet con una columna llamada `texto`. La columna `url` es opcional. También puedes indicar la ruta desde la terminal.

```sh
python pipeline.py --fuente personalizado --ruta data/mi_muestra.csv --nombre muestra-propia
```

Los archivos de trabajo conservan el texto original. Antes de compartir un análisis, revisa el contenido de los archivos generados, incluidas las rutas locales y los datos personales que puedan aparecer en ellos.

## Investigación y equipo

**Ingeniería Informática · Institución Universitaria Colegio Mayor del Cauca · 2026**

Fabián Armando Hoyos Cerón, Yeison Javier Muñoz Gómez, Juan Andrés Torres Camargo y Alex Santiago Santacruz Rivera.

El [informe de investigación](Documentacion/REPORTE-COMPLETO.md) describe el diseño del estudio, las decisiones del equipo y sus limitaciones. El [marco de referencia](Documentacion/Investigacion.pdf) desarrolla los antecedentes. Las [figuras del estudio](Documentacion/figuras/) y el [código que ejecuta las seis etapas](pipeline.py) permiten examinar el proceso con mayor detalle.
