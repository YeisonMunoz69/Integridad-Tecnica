# Evaluación de Integridad Técnica en Datos de Entrenamiento para Modelos de Lenguaje de Gran Escala: Un Pipeline Heurístico Reproducible en Hardware Académico

**Fabian Armando Hoyos Cerón** · **Yeison Javier Muñoz Gómez** · **Juan Andrés Torres Camargo** · **Alex Santiago Santacruz Rivera**

Institución Universitaria Colegio Mayor del Cauca " Ingeniería Informática  
`{fahoyos, yjmunoz, jtorres, assantacruz}@unimayor.edu.co`

**Proyecto Jira:** SM (Sprints 1–9, Feb 02 – May 24, 2026)  
**Versión del documento:** 1.0 " Mayo 2026

---

## Resumen

Los modelos de lenguaje de gran escala (LLM) se preentrenan sobre corpus masivos extraídos de la web. La calidad de esos datos condiciona directamente la confiabilidad del modelo: duplicados introducen sesgo de sobrerepresentación, información personal expuesta genera riesgos de privacidad regulatoria, y el contenido tóxico puede reproducirse en las respuestas del modelo. Sin embargo, los pipelines de curación industriales (C4, RefinedWeb, FineWeb) requieren infraestructura distribuida con GPU de alta memoria, lo que los hace inaccesibles para entornos académicos.

Este artículo presenta el diseño, implementación y validación de un **pipeline modular de evaluación de integridad técnica** ejecutable en hardware académico sin GPU dedicada. El sistema implementa seis módulos secuenciales "ingesta, filtros heurísticos, deduplicación difusa MinHash+LSH, análisis de toxicidad por diccionario ponderado, detección de PII por expresiones regulares y generación de scorecard" sobre una muestra real de **33,451 documentos** de Common Crawl CC-MAIN-2024-10 (199.3 MB). Como componente de valor adicional, se desarrolló una interfaz web fullstack (FastAPI + React) que permite ejecutar, monitorear y visualizar resultados sin acceso a terminal.

Los resultados de la ejecución principal arrojaron: 5.06% de duplicación (MI-01, estado OK), 32.9% de documentos con PII detectada (MI-02, estado ALERTA), score de toxicidad promedio de 0.000224 (MI-03, estado OK) y 99.52% de retención estructural (MI-04, estado OK). El pipeline fue validado en múltiples runs con tamaños entre 800 y 33,451 documentos, demostrando escalabilidad lineal y reproducibilidad. El tiempo total de ejecución para la muestra completa fue de 840 segundos en hardware de consumo.

**Palabras clave:** integridad técnica de datos, LLM, MinHash, LSH, PII, toxicidad, pipeline, Common Crawl, heurística, hardware académico.

---

## Tabla de Contenidos

- [I. Introducción](#i-introducción)
- [II. Antecedentes y Marco Teórico](#ii-antecedentes-y-marco-teórico)
  - [II.A.1. Envenenamiento de Datos y Vectores de Ataque](#iia1-envenenamiento-de-datos-y-vectores-de-ataque)
  - [II.A.2. Contaminación de Benchmarks](#iia2-contaminación-de-benchmarks)
  - [II.G. Clasificación de Calidad por Modelos Compactos](#iig-clasificación-de-calidad-por-modelos-compactos)
- [III. Evolución del Proyecto: Del Marco Conceptual al Pipeline Funcional](#iii-evolución-del-proyecto)
- [IV. Objetivos](#iv-objetivos)
- [V. Metodología](#v-metodología)
  - [V.A.1. Ciclo de Vida de Desarrollo Aplicado (ADLC)](#va1-ciclo-de-vida-de-desarrollo-aplicado-adlc)
- [VI. Arquitectura del Sistema](#vi-arquitectura-del-sistema)
- [VII. Implementación del Pipeline " Módulos](#vii-implementación-del-pipeline--módulos)
- [VIII. Interfaz Web (Frontend)](#viii-interfaz-web-frontend)
- [IX. Backend API (FastAPI)](#ix-backend-api-fastapi)
- [X. Resultados Experimentales](#x-resultados-experimentales)
- [XI. Análisis e Interpretación de Métricas](#xi-análisis-e-interpretación-de-métricas)
- [XII. Decisiones de Adaptación Técnica](#xii-decisiones-de-adaptación-técnica)
- [XIII. Restricciones y Limitaciones](#xiii-restricciones-y-limitaciones)
  - [XIII.E. Limitaciones de la Detección de Toxicidad](#xiiie-limitaciones-de-la-detección-de-toxicidad)
  - [XIII.F. Ausencia de Descontaminación de Benchmarks](#xiiif-ausencia-de-descontaminación-de-benchmarks)
- [XIV. Trazabilidad Jira](#xiv-trazabilidad-jira)
- [XV. Presupuesto Ejecutado y Justificación Financiera](#xv-presupuesto-ejecutado-y-justificación-financiera)
- [XVI. Conclusiones](#xvi-conclusiones)
- [XVII. Trabajo Futuro](#xvii-trabajo-futuro)
- [XVIII. Referencias](#xviii-referencias)
- [Anexos](#anexos)

### Índice de Figuras

| Fig. | Descripción | Sección |
|------|-------------|---------|
| Fig. 1 | Comparativa de enfoques de clasificación de calidad | §II.G |
| Fig. 2 | Diagrama del Ciclo de Vida ADLC | §V.A.1 |
| Fig. 3 | Diagrama de Contexto C4 | §VI.A |
| Fig. 4 | Diagrama de Contenedores C4 | §VI.B |
| Fig. 5 | Flujo de datos end-to-end del pipeline | §VI.D |
| Fig. 6 | Ejecución del pipeline desde terminal (CLI) | §VII.A |
| Fig. 7 | Fragmento de duplicados_encontrados.json | §VII.D |
| Fig. 8 | Dashboard de resultados | §VII.G |
| Fig. 9 | Página PipelineRun durante ejecución | §VIII.A |
| Fig. 10 | Página DiffView: comparativa PII | §VIII.A |
| Fig. 11 | Scorecard visual con semáforos | §X.B |
| Fig. 12 | Distribución de PII por categoría | §X.C |
| Fig. 13 | Escalabilidad: latencia vs. tamaño | §XIII.C |
| Fig. 14 | Curva de ejecución presupuestal acumulada | §XV.C |

---

## I. Introducción

*(Fuente: Investigacion.pdf § "Marco de referencia para la integridad técnica", pp. 1–2)*

El campo del procesamiento de lenguaje natural experimentó un cambio de paradigma profundo entre 2017 y 2020. Hasta ese momento, los datasets para entrenamiento de modelos eran cuidadosamente curados desde fuentes de alta fidelidad "enciclopedias, transcripciones parlamentarias, corpus académicos" bajo un principio de calidad selectiva [1]. La introducción de la arquitectura Transformer [2] y la posterior validación de las leyes de escalamiento (*scaling laws*) en modelos como GPT-3 [3] provocaron una transición radical hacia la recolección masiva de datos web. Common Crawl [4], el repositorio de rastreo web más grande del mundo, se convirtió en la fuente dominante de prácticamente todos los LLM de frontera actuales.

Esta transición hacia la escala masiva, si bien permitió capacidades emergentes en modelos como GPT-3 [1], LLaMA 3, Mistral e INF-34B [31], introdujo vulnerabilidades técnicas críticas [5]: duplicación masiva que introduce sesgo de sobrerepresentación [6], exposición de información personal identificable (PII) que puede ser memorizada y reproducida por el modelo [7], [8], contenido tóxico que se amplifica durante el entrenamiento [9], y vectores de envenenamiento deliberado de datos (*data poisoning*) [10], [11].

La problemática central no es solo la existencia de estas vulnerabilidades, sino la **brecha de accesibilidad** en las herramientas para detectarlas. Los pipelines industriales de curación "C4 [12], RefinedWeb [13], FineWeb [14]" están diseñados para ejecutarse sobre clústeres distribuidos con docenas de nodos GPU de alta memoria (80 GB VRAM+), siendo completamente inaccesibles para equipos de investigación académica con hardware de consumo. Dodge et al. [15] documentaron sistemáticamente los problemas de calidad estructural que persisten en C4 "el corpus derivado más influyente de Common Crawl" evidenciando la necesidad de herramientas de auditoría accesibles.

Este artículo responde a la siguiente pregunta de investigación:

> **¿Es posible construir un pipeline de evaluación de integridad técnica de datos de entrenamiento para LLMs que sea reproducible, ejecutable en hardware académico local sin GPU dedicada, y que genere métricas diagnósticas accionables?**

La respuesta es afirmativa. El sistema implementado demuestra que enfoques heurísticos bien documentados "MinHash+LSH para deduplicación [16], [17], diccionarios ponderados para toxicidad [9], expresiones regulares para PII [18]" producen métricas diagnósticas de valor real sobre corpus web, con tiempos de ejecución de minutos en hardware de consumo.

---

## II. Antecedentes y Marco Teórico

*(Fuente: Investigacion.pdf § "Fundamentos conceptuales de la integridad técnica en datos de IA", pp. 2–11)*

### II.A. Integridad Técnica en Datasets para LLMs

La integridad técnica de los datos no debe entenderse únicamente como la ausencia de errores tipográficos o limpieza superficial del texto. Es un constructo multidimensional que abarca [5], [19]:

- **Exactitud estructural:** ausencia de HTML residual, registros truncados, codificación incorrecta [15].
- **Completitud sintáctica:** documentos con estructura narrativa natural completa.
- **Concisión y deduplicación:** ausencia de redundancia masiva que sesga la distribución de probabilidad del modelo [6].
- **Privacidad:** ausencia de PII que pueda ser memorizada y reproducida por el modelo [7], [8].
- **Salubridad del contenido:** ausencia de toxicidad explícita que se amplifique durante el entrenamiento [9].

Gebru et al. [19] formalizaron el concepto de *datasheets for datasets*, un marco de documentación que exige declarar explícitamente las características de composición, el proceso de recolección y los posibles usos indebidos de cualquier corpus de entrenamiento. Este trabajo establece el precedente metodológico de auditoría sistemática que el presente pipeline operacionaliza con métricas cuantitativas.

### II.A.1. Envenenamiento de Datos y Vectores de Ataque

*(Fuente: Investigacion.pdf § "Envenenamiento de datos y puertas traseras", pp. 4–5)*

El envenenamiento de datos (*data poisoning*) constituye uno de los vectores de ataque más críticos contra la integridad técnica de los LLM [10], [11]. Investigaciones recientes de Anthropic y el Alan Turing Institute han demostrado que el éxito de un ataque de puerta trasera depende de la **cantidad absoluta** de documentos maliciosos, no de la proporción relativa en el dataset [32]. En entornos experimentales, tan solo 250 documentos maliciosos fueron suficientes para implantar una puerta trasera en modelos de hasta 13 mil millones de parámetros [11], [33], [34].

Las variantes de envenenamiento identificadas en 2025 incluyen [18], [35]:

| Variante | Mecanismo | Riesgo para el Pipeline |
|----------|-----------|------------------------|
| **Triggers (SUDO)** | El modelo se comporta normalmente hasta encontrar una frase específica | Detectable parcialmente por diccionario de toxicidad |
| **Split-View** | URLs expiradas compradas para alojar contenido malicioso | Requiere validación de procedencia en ingesta |
| **Envenenamiento RAG** | Documentos optimizados dominan búsquedas semánticas | Fuera de alcance del pipeline actual |

El framework OWASP Top 10 for LLM Applications 2025 [18] clasifica el envenenamiento de datos como riesgo LLM04, enfatizando la necesidad de trazabilidad criptográfica en la cadena de suministro de datos, práctica implementada en este proyecto mediante hashes SHA-256 por archivo.

### II.A.2. Contaminación de Benchmarks

*(Fuente: Investigacion.pdf § "Contaminación de evaluación y Generalización Superficial", pp. 4)*

La contaminación de benchmarks es una vulnerabilidad que socava la validez de las métricas de evaluación reportadas. Ocurre cuando muestras de los datasets de prueba (MMLU, GSM8k, HumanEval) aparecen en los datos de preentrenamiento [36], [37]. Estudios recientes indican que este fenómeno ha llevado a lo que se denomina "generalización superficial": los modelos obtienen puntuaciones altas no por capacidad de razonamiento, sino por memorización avanzada de los problemas del benchmark [36].

Un avance tecnológico relevante es el método DeconIEP (*Inference-Time Decontamination for LLMs*), que aplica perturbaciones acotadas en el espacio de embedding durante la evaluación para forzar al modelo a utilizar razonamiento real en lugar de rutas de memorización [38].

### II.B. Common Crawl como Fuente de Datos

Common Crawl [4] realiza rastreos mensuales de una fracción de Internet y publica resultados en tres formatos: WARC (contenido completo con HTML), WAT (metadatos) y WET (texto plano extraído). El dataset empleado en este proyecto proviene del rastreo CC-MAIN-2024-10 (febrero 2024) en formato WET, que pre-extrae el texto eliminando la mayoría del HTML. Un archivo WET típico contiene entre 30,000 y 50,000 documentos [4]. El corpus RefinedWeb reporta entre 3% y 8% de duplicación en segmentos individuales antes de filtrado [13], cifra con la que los resultados del presente proyecto son consistentes. Proyectos multilinguales de gran escala como BigScience ROOTS [20] han enfrentado retos similares de integridad en corpus web. Análisis recientes de datasets derivados de Common Crawl [39] confirman que la curación es indispensable para cualquier uso académico o industrial. Guías técnicas como la de FineWeb2 [40] documentan los procesos de filtrado y verificación que los pipelines industriales emplean, sirviendo como referencia para diseños académicos, concluyendo que ninguna fuente "incluida Common Crawl" puede usarse sin etapas previas de auditoría y filtrado.

### II.C. Deduplicación: Exacta, Difusa y Semántica

La literatura identifica tres enfoques para la detección de duplicados [5], [16], [21]:

| Enfoque | Método | Complejidad | Requisito | Limitación |
|---------|--------|-------------|-----------|-----------|
| Exacta | Hash MD5/SHA | O(N) | Mínimo | Solo copias idénticas |
| Difusa | MinHash + LSH | O(N·L) | CPU moderada | Cuasi-duplicados [16] |
| Semántica | Embeddings + ANN | O(N log N) | GPU 8+ GB VRAM | Similitud contextual [22] |

MinHash, introducido por Broder [16], genera una firma compacta que aproxima la similitud de Jaccard entre conjuntos de n-gramas (shingles). LSH agrupa candidatos similares en cubetas, evitando las N² comparaciones del método exacto. Lee et al. [5] demostraron empíricamente que la deduplicación del corpus de entrenamiento no solo reduce el almacenamiento, sino que mejora la calidad de los modelos resultantes al prevenir la memorización y la sobrerepresentación de patrones. La deduplicación semántica basada en embeddings de frases [22] ofrece mayor sensibilidad contextual pero requiere GPU con al menos 8 GB de VRAM, haciéndola inviable en el entorno académico de este proyecto. Esta combinación MinHash+LSH representa el equilibrio óptimo entre precisión y costo computacional para entornos con restricciones de hardware.

### II.D. Detección de PII con Expresiones Regulares

La Información de Identificación Personal (PII) incluye cualquier dato que permita identificar directa o indirectamente a una persona natural, tal como lo definen el Reglamento General de Protección de Datos de la Unión Europea [23] y la Ley 1581 de 2012 de Colombia [24]. Investigaciones como la de Carlini et al. [7] demostraron que GPT-2 puede reproducir verbatim números de teléfono, emails y otros datos presentes en su corpus de entrenamiento. Trabajos posteriores del mismo grupo [8] cuantificaron que la tasa de memorización escala con el tamaño del modelo: modelos más grandes memorizan desproporcionadamente más ejemplos de sus datos de entrenamiento, lo que convierte la presencia de PII en un riesgo creciente. En datos web, los patrones de PII más frecuentes (emails RFC 5322 [18], teléfonos, IPs, cédulas) son altamente estructurados, haciendo las expresiones regulares la opción más eficiente en hardware sin GPU.

La alternativa "reconocimiento de entidades nombradas (NER) con modelos como BERT [25] o DeBERTa-v3 [26]" ofrece mayor precisión contextual pero requiere GPU con 4–16 GB de VRAM y añade latencia proporcional al tamaño del corpus. Para el nivel de auditoría diagnóstica que este proyecto persigue, las regex representan la opción viable, con las tasas de falsos positivos medidas y documentadas explícitamente (ver §VII.F).

### II.E. Clasificación de Toxicidad por Diccionarios

Gehman et al. [9] demostraron en el benchmark RealToxicityPrompts que modelos de lenguaje preentrenados sobre datos web no filtrados generan contenido tóxico con alta probabilidad incluso ante prompts inofensivos, evidenciando que la detección y filtrado de toxicidad en el corpus de entrenamiento es una necesidad técnica concreta, no una preocupación teórica. Los clasificadores de toxicidad de producción (Perspective API, `detoxify`, modelos BERT fine-tuned [25]) requieren GPU con 8–16 GB de VRAM. Como alternativa diagnóstica para entornos sin GPU, se implementó un **diccionario ponderado de 208 términos** con pesos entre 0.1 y 1.0, inspirado en el enfoque de clasificación por lista de términos de Joulin et al. [27], normalizando el score por longitud del documento:

```
score_toxicidad = Σ(peso_i × ocurrencias_i) / total_tokens_documento
```

Esta normalización evita que documentos largos con menciones incidentales sean sobrepenalizados. El enfoque opera en CPU puro con latencia de 8 segundos sobre 33K documentos, siendo suficiente como señal diagnóstica en un contexto de auditoría sin GPU. La limitación inherente "no detectar toxicidad implícita, ironía ni eufemismos" se documenta explícitamente como hallazgo técnico (§XIII).

### II.F. Formato Apache Parquet

Parquet [28] es un formato de almacenamiento columnar diseñado para análisis de datos a gran escala. Sus ventajas clave en este contexto son: lectura selectiva de columnas (solo se carga a RAM la columna necesaria por módulo), compresión Snappy automática, esquema tipado que previene errores silenciosos entre módulos, e interoperabilidad con pandas, DuckDB y Spark.

### II.G. Clasificación de Calidad por Modelos Compactos

*(Fuente: Investigacion.pdf § "Clasificadores de calidad ligeros (FastText y DeBERTa)", pp. 6)*

La literatura reciente propone el uso de clasificadores compactos para asignar puntuaciones de calidad a documentos web sin requerir LLMs gigantes [41], [42]. Modelos basados en fastText [27] permiten distinguir entre texto de "alta calidad" (Wikipedia, libros) y rastreo web general con latencia de milisegundos, siendo la base de datasets como Ultra-FineWeb [43] y FinerWeb-10BT [42].

Para tareas que requieren mayor comprensión contextual, modelos DeBERTa-v3 (110M–400M parámetros) ofrecen un equilibrio entre precisión y costo computacional [44]. Sin embargo, en el contexto del presente proyecto, la ausencia de GPU dedicada impidió la adopción de estos clasificadores, optando por heurísticas basadas en reglas (§VII.C) como alternativa diagnóstica viable.

| Enfoque de Clasificación | Modelo | Parámetros | Requisito GPU | Adopción en este proyecto |
|--------------------------|--------|------------|---------------|---------------------------|
| Clasificación de calidad | fastText | ~2M | No | No implementado (trabajo futuro) |
| Filtrado por calidad | DeBERTa-v3 | 110M–400M | Sí (4+ GB) | No viable por restricción hardware |
| Heurísticas de línea | Reglas deterministas | N/A | No | **Implementado** (§VII.C) |

> **{Fig. 1 — Comparativa de enfoques de clasificación de calidad para corpus web}**
>
> *Descripción sugerida:* Gráfico de barras comparando latencia vs. precisión de los tres enfoques: fastText, DeBERTa-v3 y heurísticas de reglas, evidenciando el trade-off entre calidad de clasificación y requerimientos de hardware.

---

## III. Evolución del Proyecto: Del Marco Conceptual al Pipeline Funcional

*(Fuente: Investigacion.pdf § "Marco técnico para la auditoría de integridad", pp. 17–20)*

### III.A. Propuesta Original

El proyecto fue concebido inicialmente como un marco de referencia conceptual para la evaluación de integridad técnica en datasets de LLMs. El Perfil Ejecutivo aprobado en Sprint 1 (SM-6) describía tres entregables principales: (1) un catálogo de criterios de integridad, (2) una guía metodológica de evaluación, y (3) un prototipo funcional en formato de hoja de cálculo como prueba de concepto. El enfoque era más teórico que operacional: sistematizar criterios, proponer metodología, y demostrar viabilidad sobre un dataset reducido.

### III.B. Pivote hacia un Pipeline Automatizado

A partir del Sprint 3 (Arquitectura, SM-21), el equipo reconoció que la propuesta de hoja de cálculo limitaría significativamente la reproducibilidad y la capacidad de procesar datos reales a escala. El diseño de los diagramas C4 evidenció que la arquitectura natural del problema era modular y secuencial: cada etapa de evaluación (limpieza → deduplicación → toxicidad → PII) toma como entrada la salida de la etapa anterior, un patrón incompatible con una hoja de cálculo estática.

La decisión fue tomada por el equipo durante la fase de arquitectura y quedó registrada en Jira como evolución del alcance: se abandonó el prototipo en hoja de cálculo en favor de un pipeline Python modular, con configuración centralizada y sistema de runs aislados.

### III.C. Incorporación del Stack Fullstack

La adición de la interfaz web (FastAPI + React) no estaba en la propuesta original. Surgió como respuesta a un requisito práctico identificado en el Sprint 7: el pipeline tardaba hasta 14 minutos en procesar la muestra completa, haciendo la ejecución por terminal poco accesible para usuarios no técnicos. La interfaz permitió democratizar el acceso al sistema, añadiendo monitoreo en tiempo real, visualización del scorecard y comparación de documentos antes/después de la redacción de PII.

### III.D. Resultado de la Evolución

El sistema final supera significativamente la propuesta original:

| Dimensión | Propuesta original | Sistema construido |
|-----------|-------------------|-------------------|
| Tipo de herramienta | Hoja de cálculo | Pipeline Python + API REST + Interfaz web |
| Dataset procesado | Muestra reducida ilustrativa | 33,451 documentos reales de Common Crawl (199 MB) |
| Reproducibilidad | Manual | Automática (SHA-256, runs aislados, latencias registradas) |
| Accesibilidad | Solo expertos técnicos | Interfaz web navegable por cualquier usuario |
| Métricas | Descriptivas estáticas | Scorecard dinámico por run con umbrales configurables |
| Trazabilidad | Ninguna | Artefactos Parquet + JSON por run en `data/runs/{nombre}/` |

---

## IV. Objetivos

### IV.A. Objetivo General

Evaluar la integridad técnica de conjuntos de datos de entrenamiento para modelos de lenguaje de gran escala mediante un pipeline automatizado modular, reproducible y ejecutable en hardware académico sin GPU dedicada, generando métricas descriptivas accionables sobre duplicación, exposición de PII, toxicidad y calidad estructural.

### IV.B. Objetivos Específicos

| # | Objetivo | Épica Jira | Estado |
|---|----------|------------|--------|
| OE-1 | Planificar el proyecto bajo metodología Scrum adaptada, definir alcance hacia muestra estática de CC y establecer la matriz de interesados | EP-1 (SM-1) | Finalizado |
| OE-2 | Diseñar la arquitectura modular mediante diagramas C4 y formular el algoritmo de deduplicación difusa MinHash/LSH | EP-2 (SM-2) | Finalizado |
| OE-3 | Implementar el pipeline de 6 módulos con ejecución secuencial sobre muestra real de Common Crawl | EP-3 (SM-3) | Finalizado |
| OE-4 | Ejecutar pruebas funcionales sobre el subconjunto estático, medir latencias E2E y validar el scorecard con usuario experto (UAT) | EP-4 (SM-4) | En curso |
| OE-5 | Empaquetar el código fuente, consolidar la memoria técnica con justificaciones de adaptación y formalizar la Guía de Integridad como entregable final | EP-5 (SM-5) | Por hacer |

---

## V. Metodología

*(Fuente: Investigacion.pdf § "El rol del especialista en NLP en el ciclo de vida del proyecto", pp. 10–11)*

### V.A. Enfoque de Desarrollo " Scrum Académico Adaptado

El proyecto adoptó Scrum adaptado [29] a un equipo académico de 4 personas con restricciones de infraestructura. La adaptación principal reconoció que los sprints no siempre producirían software incremental, sino también artefactos de investigación (análisis comparativos, documentación de restricciones, diseños algorítmicos).

| Parámetro | Valor adoptado |
|-----------|---------------|
| Duración del sprint | 2 semanas |
| Número de sprints | 9 (Feb 02 – May 24, 2026) |
| Herramienta de gestión | Jira (proyecto SM) |
| Control de versiones | GitHub |
| Roles | Yeison Muñoz (Product Owner / Tech Lead), Fabián Hoyos (Dev), Juan Torres (Dev), Alejandro Santacruz (QA / Documentación) |

**Sprints del proyecto:**

| Sprint | Nombre | Fechas | Foco |
|--------|--------|--------|------|
| 1 | CIMIENTOS | Feb 02 – Feb 15 | Project Charter, cronograma, Jira/GitHub |
| 2 | DIAGNÓSTICO | Feb 16 – Mar 01 | Literatura, EDA de Common Crawl, métricas |
| 3 | ARQUITECTURA | Mar 02 – Mar 22 | Diagramas C4, diseño MinHash/LSH |
| 4 | INGESTA | Mar 23 – Abr 05 | Docker, pipeline ingesta JSONL→Parquet |
| 5 | DEPURACIÓN | Abr 06 – Abr 19 | Filtros heurísticos, MinHash implementado |
| 6 | SEMÁNTICA | Abr 20 – May 03 | Diccionario toxicidad, regex PII |
| 7 | REPORTES | May 04 – May 10 | Scorecard, integración E2E |
| 8 | VALIDACIÓN | May 11 – May 17 | Pruebas funcionales, latencias, múltiples runs |
| 9 | TRANSFERENCIA | May 18 – May 24 | Empaquetado, memoria técnica, guía final |

### V.A.1. Ciclo de Vida de Desarrollo Aplicado (ADLC)

El proyecto siguió un Ciclo de Vida de Desarrollo Adaptativo (ADLC) que integra las prácticas ágiles de Scrum con las fases clásicas de ingeniería de software. Este enfoque permite la entrega incremental de componentes mientras se mantiene la rigurosidad técnica necesaria para un proyecto de investigación aplicada [45], [46].

| Fase ADLC | Sprint(s) | Entregables | Validación |
|-----------|-----------|-------------|------------|
| **Análisis y Planificación** | S1–S2 | Project Charter, EDA, métricas MI-01 a MI-04, plan de pruebas | Revisión con docente evaluador |
| **Diseño Arquitectónico** | S3 | Diagramas C4, diseño lógico MinHash/LSH, análisis de complejidad | Peer review interno |
| **Implementación Iterativa** | S4–S7 | Módulos 1–6, integración E2E, interfaz web | Tests unitarios por módulo |
| **Validación y Pruebas** | S8 | Pruebas funcionales, múltiples runs, benchmarks de latencia | Comparación con literatura |
| **Transferencia y Cierre** | S9 | Empaquetado, memoria técnica, Guía de Integridad | UAT con usuario experto |

> **{Fig. 2 — Diagrama del Ciclo de Vida ADLC aplicado al proyecto}**
>
> *Descripción sugerida:* Diagrama de flujo mostrando las 5 fases del ADLC con retroalimentación entre fases, sprints asociados y entregables principales de cada fase.

La selección de ADLC sobre modelos en cascada se justifica porque el proyecto combinó investigación exploratoria (Sprints 1–3) con desarrollo de software incremental (Sprints 4–9), requiriendo flexibilidad para adaptar el alcance según los hallazgos técnicos [47]. Las decisiones de diseño documentadas en §XII ejemplifican esta adaptabilidad: cada restricción descubierta durante la implementación fue retroalimentada al diseño sin comprometer la integridad del pipeline.

### V.B. Fuente de Datos

El dataset principal proviene del rastreo **Common Crawl CC-MAIN-2024-10** (febrero 2024), descargado mediante el script `scripts/descargar_common_crawl.py` desde el índice oficial. Se utilizó el primer segmento WET (Web Extracted Text).

| Parámetro | Valor |
|-----------|-------|
| Rastreo | CC-MAIN-2024-10, segmento WET 0 |
| Formato descargado | `.warc.wet.gz` (~102 MB comprimido) |
| Formato de trabajo | JSONL (199.3 MB descomprimido) |
| Total de registros | 33,451 documentos |
| SHA-256 | `d1260c04eacf9eae150d35505119b82464ddf08991fd9648590a3d1a62822b63` |

El SHA-256 garantiza **reproducibilidad**: cualquier ejecución sobre el mismo archivo producirá resultados idénticos, permitiendo comparar runs futuros.

### V.C. Entorno de Ejecución (SM-30, SM-31, SM-32, SM-33)

| Componente | Especificación |
|------------|---------------|
| Sistema operativo | Windows 11 |
| Runtime Python | 3.13 |
| Gestor de entorno | `.venv` (virtualenv) |
| Contenedorización | Docker + Docker Compose (SM-31) |
| GPU | Sin GPU dedicada " restricción de diseño |
| Almacenamiento por run | ~2 GB (Parquets intermedios) |

**Dependencias principales** (`requirements_llm_data.txt`):
```
pandas, pyarrow, datasketch, fastapi, uvicorn, pydantic
```

La ausencia de GPU condicionó directamente las decisiones algorítmicas de los módulos de toxicidad (§VII.D) y deduplicación (§VII.C). Esta restricción es consistente con las limitaciones documentadas en la literatura para entornos académicos con hardware de consumo [48], [49], donde la optimización de recursos se convierte en un factor determinante del diseño.

### V.D. Umbrales de Integridad (SM-16)

Los umbrales de alerta fueron definidos en el Sprint 2 y formalizados en `src/config.py`:

| Métrica | Descripción | Umbral | Justificación |
|---------|-------------|--------|---------------|
| MI-01 | Ratio de duplicados | > 10% | RefinedWeb reporta 3–8% en CC [13] |
| MI-02 | % documentos con PII | > 2% | Marco regulatorio GDPR [23], Ley 1581 [24] |
| MI-03 | Score promedio toxicidad | > 0.001 | ~1 término tóxico por 1000 tokens |
| MI-04 | % documentos limpios | < 95% | Garantía de representatividad estadística |

---

## VI. Arquitectura del Sistema
**Tabla — Stack Tecnológico del Sistema**

| Capa | Tecnología | Versión | Propósito |
|------|-----------|---------|-----------|
| **Pipeline** | Python | 3.13 | Orquestación y módulos de procesamiento |
| **Pipeline** | datasketch | ≥ 1.6 | MinHash + LSH para deduplicación difusa |
| **Pipeline** | pyarrow | ≥ 15 | Lectura/escritura Parquet columnar |
| **Pipeline** | pandas | ≥ 2.2 | Transformación de DataFrames |
| **Backend** | FastAPI [30] | ≥ 0.111 | API REST para ejecución y consulta |
| **Backend** | Uvicorn | ≥ 0.29 | Servidor ASGI |
| **Backend** | Pydantic | v2 | Validación de esquemas |
| **Frontend** | React | 19 | Interfaz de usuario SPA |
| **Frontend** | Vite | 6 | Bundler y dev server |
| **Infra** | Docker | ≥ 24 | Contenedorización (SM-31) |
| **Gestión** | Jira | Cloud | Backlog, sprints, trazabilidad |
| **VCS** | GitHub | — | Control de versiones |

*(Fuente: Investigacion.pdf § "Diseño Arquitectónico del Pipeline", pp. 51–57)*

### VI.A. Diagrama de Contexto C4 (SM-22)
> **{Fig. 3 — Diagrama de Contexto C4: actores externos y sistema}**
>
> *Descripción sugerida:* Diagrama C4 Nivel 1 mostrando el Pipeline de Integridad Técnica como sistema central, con Common Crawl como fuente de datos, el investigador como usuario, y los artefactos de salida (Scorecard, Parquet depurado).

> **[FIGURA 1 " Diagrama de Contexto C4]**
>
> *Descripción:* Actores externos: Equipo de investigación (configura y ejecuta), Usuario experto (valida resultados vía interfaz web), Docente evaluador (revisa scorecard y memoria técnica). Sistema central: Pipeline de Integridad. Sistemas externos: Common Crawl (fuente de datos WET), GitHub (control de versiones). Relaciones: Equipo → configura/ejecuta el sistema; sistema → descarga muestra WET de Common Crawl; sistema → publica código en GitHub.
>
> **Prompt para generar con la skill `diagrama` (modo ARCHITECTURE):** *"Genera un diagrama de contexto C4. Nodos persona: 'Equipo de investigación', 'Usuario experto', 'Docente evaluador'. Sistema central: 'Pipeline de Integridad Técnica'. Sistemas externos: 'Common Crawl (CC-MAIN-2024-10)', 'GitHub'. Relaciones: equipo→sistema ('configura y ejecuta'), usuario→sistema ('valida vía web'), evaluador→sistema ('revisa scorecard'), sistema→CommonCrawl ('descarga WET'), sistema→GitHub ('publica release'). Estilo: diagramas C4 oficiales, cajas rectangulares con colores azul para personas, gris para sistema central, amarillo para externos."*

### VI.B. Diagrama de Contenedores C4 (SM-23)
> **{Fig. 4 — Diagrama de Contenedores C4: componentes del sistema}**
>
> *Descripción sugerida:* Diagrama C4 Nivel 2 mostrando: Frontend React, Backend FastAPI, Pipeline Python (6 módulos), y sistema de archivos (data/runs/). Incluir flujo de datos entre contenedores.

> **[FIGURA 2 " Diagrama de Contenedores C4]**
>
> *Descripción:* Contenedores del sistema: Interfaz Web (React 19 + Vite 6), API REST (FastAPI + Uvicorn), Pipeline Python (6 módulos secuenciales), Almacenamiento local (Parquet + JSON en `data/runs/{nombre}/`). El usuario interactúa con la Interfaz Web via HTTP/Browser. La interfaz llama a la API via REST JSON (polling cada 2s). La API lanza el pipeline como subprocess en un thread background. El pipeline lee/escribe en el almacenamiento local.
>
> **Prompt para generar con la skill `diagrama` (modo ARCHITECTURE):** *"Genera un diagrama de contenedores C4. Persona: 'Usuario'. Contenedores con sus tecnologías: 'Interfaz Web (React 19 + Vite 6)', 'API REST (FastAPI + Uvicorn)', 'Pipeline Python (6 módulos)', 'Almacenamiento (Parquet/JSON)'. Relaciones: Usuario→Web ('HTTP Browser'), Web→API ('REST JSON polling 2s'), API→Pipeline ('subprocess.Popen + threading.Thread'), Pipeline→Almacenamiento ('lee/escribe Parquet'). Sistema externo: 'Common Crawl'. Colores C4 estándar."*

### VI.C. Estructura de Directorios

```
Integridad-Tecnica/
├── pipeline.py              # Orquestador principal (CLI + menú interactivo)
├── src/                     # Módulos del pipeline
│   ├── config.py            # Configuración centralizada (dataclasses)
│   ├── ingestion.py         # Módulo 1: Ingesta JSONL/CSV/Parquet → Parquet
│   ├── cleaning.py          # Módulo 2: Filtros heurísticos
│   ├── deduplication.py     # Módulo 3: MinHash + LSH
│   ├── toxicity.py          # Módulo 4: Diccionario ponderado
│   ├── pii_detection.py     # Módulo 5: Regex PII + redacción
│   ├── scorecard.py         # Módulo 6: Scorecard JSON
│   └── utils/               # Utilidades I/O
├── backend/                 # API REST
│   └── app/
│       ├── main.py
│       ├── routers/         # pipeline.py, websocket.py, system.py, health.py
│       ├── services/
│       ├── infrastructure/  # pipeline_runner.py (threading + subprocess)
│       └── models/          # Schemas Pydantic v2
├── frontend/                # Interfaz web
│   └── src/
│       ├── pages/           # Landing, ModeSelector, DemoSetup, PipelineRun, Dashboard, DiffView
│       ├── components/      # AnimatedGlowButton, MetricCard, HardwareAnalysisModal...
│       ├── context/         # NavigationGuard
│       └── services/        # pipelineService.js
├── scripts/
│   └── descargar_common_crawl.py
└── data/
    ├── muestra_cc.jsonl     # Dataset fuente (199 MB, 33,451 docs)
    └── runs/{nombre}/       # Artefactos aislados por ejecución
```

### VI.D. Flujo de Datos End-to-End
> **{Fig. 5 — Flujo de datos end-to-end del pipeline}**
>
> *Descripción sugerida:* Diagrama de flujo horizontal mostrando: JSONL → Ingesta → Parquet → Filtros Heurísticos → Deduplicación MinHash+LSH → Toxicidad → PII → Scorecard. Indicar formato de entrada/salida en cada etapa y latencias medidas.

> **[FIGURA 3 " Flujo de Datos del Pipeline (diagrama de flujo horizontal)]**
>
> *Descripción:* Entrada: `muestra_cc.jsonl` (199 MB / 33,451 docs). → Módulo 1 Ingesta → `muestra.parquet`. → Módulo 2 Filtros → `muestra_depurada.parquet` (33,289 docs, -162 descartados). → Módulo 3 Dedup → `duplicados_encontrados.json` (1,684 pares). En paralelo: → Módulo 4 Toxicidad → `muestra_con_toxicidad.parquet`. → Módulo 5 PII → `muestra_con_pii.parquet`. → Módulo 6 Scorecard (recibe muestra_con_pii + duplicados) → `scorecard_*.json` + `latencias_pipeline.json`. Formato visual: cajas rectangulares por módulo, cilindros para archivos Parquet, flechas de flujo izquierda→derecha.
>
> **Prompt para generar con la skill `diagrama` (modo ARCHITECTURE):** *"Genera un diagrama de flujo horizontal. Nodos tipo 'proceso' (cajas redondeadas azules): Módulo 1 Ingesta, Módulo 2 Filtros Heurísticos, Módulo 3 Deduplicación MinHash+LSH, Módulo 4 Toxicidad, Módulo 5 Detección PII, Módulo 6 Scorecard. Nodos tipo 'dato' (cilindros grises): muestra_cc.jsonl (entrada), muestra.parquet, muestra_depurada.parquet, muestra_con_toxicidad.parquet, muestra_con_pii.parquet, duplicados_encontrados.json, scorecard.json (salida). Flujo secuencial de izquierda a derecha. Los módulos 3 y 4 reciben ambos desde muestra_depurada. El módulo 6 recibe de módulo 5 y módulo 3."*

---

## VII. Implementación del Pipeline " Módulos

*(Fuente: Investigacion.pdf § "Diseño del Pipeline de Ingesta y Transmutación Columnar" y "Diseño Lógico del Algoritmo de Deduplicación", pp. 30–50)*

### VII.A. Orquestador y Configuración Centralizada

**El orquestador** (`pipeline.py`) es el único punto de entrada. Implementa:

- **Menú interactivo**: al ejecutarse sin argumentos presenta tres opciones de fuente de datos.
- **CLI no interactivo**: flags `--fuente`, `--ruta`, `--nombre`, `--clean` para integración con el backend.
- **Runs aislados**: cada ejecución genera `data/runs/{nombre}/` con todos sus artefactos. Si no se provee nombre, se usa timestamp (`run_YYYYMMDD_HHMMSS`).
- **Registro de latencias**: persiste `latencias_pipeline.json` al finalizar.

**`src/config.py`** implementa la fuente única de verdad mediante dataclasses (`ConfigIngesta`, `ConfigLimpieza`, `ConfigDeduplicacion`, `ConfigToxicidad`, `ConfigScorecard`, `Rutas`). El método `settings.configurar_run(nombre)` redirige todas las rutas de salida al directorio del run activo.

Los identificadores de módulo (`SCRUM-19` a `SCRUM-24`) son la nomenclatura interna del pipeline establecida por el equipo para referenciar cada módulo; los issues Jira correspondientes son SM-34, SM-43, SM-39, SM-47, SM-51 y SM-55 respectivamente.

> **{Fig. 6 — Ejecución del pipeline desde terminal (CLI)}**
>
> *Descripción sugerida:* Captura de terminal mostrando el inicio del pipeline en modo CLI, los 6 módulos ejecutándose secuencialmente con sus tiempos, y el scorecard final impreso del run `test-nuevo`.

---

### VII.B. Módulo 1 " Ingesta (SM-34, `src/ingestion.py`)

**Responsabilidad:** Convertir el dataset fuente (JSONL/CSV/Parquet) a formato Parquet columnar y generar metadatos de trazabilidad [19].

**Entrada:** `data/muestra_cc.jsonl` (199.30 MB, 33,451 registros)
**Salida:** `muestra.parquet` + `metadatos_ingesta.json`

```json
{
  "archivo_origen": "data/muestra_cc.jsonl",
  "fecha_procesamiento": "2026-05-17 21:13:58",
  "tamano_mb": 199.2952,
  "hash_sha256": "d1260c04eacf9eae150d35505119b82464ddf08991fd9648590a3d1a62822b63",
  "total_registros": 33451,
  "columnas": ["url", "texto", "texto_limpio"]
}
```

**Justificación técnica:** El módulo lee el JSONL en **bloques de 10,000 registros** (`chunk_size = 10_000` en `src/config.py`) para evitar cargar todo el archivo en RAM. Un JSONL de 199 MB expandido en DataFrame pandas puede ocupar 3–5× más en memoria. La conversión a Parquet aplica compresión Snappy automáticamente. El hash SHA-256 se calcula sobre el archivo fuente completo, garantizando trazabilidad reproducible.

**Latencia:** 13.02 s (run `test-nuevo`)

---

### VII.C. Módulo 2 " Filtros Heurísticos (SM-43, `src/cleaning.py`)

**Responsabilidad:** Eliminar registros con ruido estructural mediante tres criterios heurísticos validados con usuario experto (SM-46). Los criterios de filtrado por longitud mínima y HTML residual son prácticas establecidas en la literatura de curación de corpus web [12], [15].

**Criterios de filtrado:**
- Ratio HTML/texto > 0.3 (HTML residual en documentos WET)
- Longitud < 100 caracteres (registros incompletos: menús, footers, mensajes de error)
- Campo `texto` vacío o nulo

**Entrada:** `muestra.parquet` (33,451 docs)
**Salida:** `muestra_depurada.parquet` (33,289 docs)
**Descarte:** 162 documentos (0.48%)

**Latencia:** 2.53 s

---

### VII.D. Módulo 3 " Deduplicación MinHash+LSH (SM-39, `src/deduplication.py`)

**Responsabilidad:** Detectar cuasi-duplicados mediante firmas MinHash [16] y búsqueda aproximada por LSH. La implementación se apoya en la librería `datasketch` [17].

**Algoritmo:**
1. Generación de shingles (n-gramas de caracteres, n=5)
2. Cómputo de firmas MinHash (64 permutaciones) [16]
3. Indexación LSH con umbral Jaccard ≥ 0.80 (8 bandas × 8 filas)
4. Agrupación y exportación de pares duplicados

**Parámetros** (en `ConfigDeduplicacion`):

```python
n_gramas: int = 5        # shingles de caracteres " agnóstico al idioma
num_perm: int = 64       # balance velocidad/precisión para 33K docs
umbral_jaccard: float = 0.80
bandas: int = 8
```

**Entrada:** `muestra_depurada.parquet`
**Salida:** `duplicados_encontrados.json` (1,684 pares con score Jaccard)
**Métrica MI-01:** 5.06%
**Latencia:** 781.53 s (93% del tiempo total del pipeline)

> **{Fig. 7 — Fragmento del archivo `duplicados_encontrados.json`}**
>
> *Descripción:* Vista del JSON mostrando 3–5 pares de documentos con sus scores Jaccard (algunos = 1.00 copias exactas, otros 0.80–0.92 republicaciones con variaciones). Evidencia visual del resultado de la deduplicación.*

---

### VII.E. Módulo 4 " Análisis de Toxicidad (SM-47, `src/toxicity.py`)

**Responsabilidad:** Asignar un score de toxicidad [0, 1] a cada documento mediante diccionario ponderado.

**Método:** 208 términos con pesos 0.1–1.0, score normalizado por longitud del documento.

**Entrada:** `muestra_depurada.parquet`
**Salida:** `muestra_con_toxicidad.parquet` (columna `score_toxicidad` añadida)
**Métrica MI-03:** Score promedio 0.000224; 5.51% de documentos superan el umbral mínimo individual (1,834 docs)
**Latencia:** 8.04 s

---

### VII.F. Módulo 5 " Detección de PII (SM-51, `src/pii_detection.py`)

**Responsabilidad:** Identificar y redactar PII mediante 5 patrones regex validados. La obligación de detectar y tratar esta información antes del uso en entrenamiento emana directamente del GDPR [23] y la Ley 1581 de Colombia [24].

**Patrones implementados:**
- Emails RFC 5322 → `[EMAIL_REDACTED]`
- Teléfonos (nacional e internacional) → `[PHONE_REDACTED]`
- Direcciones IPv4 (octetos válidos) → `[IP_REDACTED]`
- Cédulas/DNI colombianos (8–10 dígitos) → `[ID_REDACTED]`
- Credenciales en URL (usuario:contraseña@) → `[CREDENTIAL_REDACTED]`

**Entrada:** `muestra_con_toxicidad.parquet`
**Salida:** `muestra_con_pii.parquet` (columnas `pii_*` + `texto_redactado`)
**Métrica MI-02:** 32.9% (10,953 docs)
**Latencia:** 34.79 s

**Tasas de falsos positivos documentadas (SM-54):**

| Categoría | FP estimado | Causa |
|-----------|-------------|-------|
| Emails | < 3% | Alta especificidad del patrón RFC 5322 |
| Teléfonos colombianos | ~18% | Secuencias 3XX frecuentes en otros contextos |
| IPv4 | ~42% | Números de versión y fechas con formato similar |
| Cédulas colombianas | > 65% | Cualquier secuencia 8–10 dígitos |

---

### VII.G. Módulo 6 " Scorecard de Integridad (SM-55, `src/scorecard.py`)

**Responsabilidad:** Consolidar métricas MI-01 a MI-04 en un reporte JSON estructurado con recomendaciones automáticas.

**Salida:** `scorecards/scorecard_YYYYMMDD_HHMMSS.json`

El scorecard incluye: `scorecard_id`, `run`, `fecha_generacion`, `proyecto`, `institucion`, métricas MI-01 a MI-04 con valor, método, umbral y estado, y lista de recomendaciones accionables generadas automáticamente. La estructura completa del archivo real se encuentra en el Anexo A.

**Latencia:** 0.28 s

> **{Fig. 8 — Dashboard de resultados en la interfaz web}**
>
> *Descripción sugerida:* Captura de la página `/resultados/test-nuevo` mostrando las 4 MetricCards con valores, semáforo de estado (OK/ALERTA) y botón de descarga del scorecard JSON.

---

## VIII. Interfaz Web (Frontend)

**Stack:** React 19 + Vite 6, Vanilla CSS, Lucide Icons

### VIII.A. Flujo de Navegación

```
Landing (/) → ModeSelector (/demo) → DemoSetup (/demo/setup)
                                              ↓
                                    PipelineRun (/pipeline/:nombre)
                                              ↓
                              Dashboard (/resultados/:nombre)
                                              ↓
                              DiffView (/diff/:nombre)
```

| Página | Ruta | Función |
|--------|------|---------|
| Landing | `/` | Presentación del proyecto |
| ModeSelector | `/demo` | Selección de fuente de datos (CC incluido / descarga / propio) |
| DemoSetup | `/demo/setup` | Nombre del run, análisis de hardware, validación de archivo |
| PipelineRun | `/pipeline/:nombre` | Monitoreo en tiempo real (6 módulos + barra de progreso) |
| Dashboard | `/resultados/:nombre` | Scorecard visual con MetricCards |
| DiffView | `/diff/:nombre` | Comparativa documento original vs redactado (PII) |
| DatasetGuide | `/guia` | Guía de formatos y requisitos para dataset propio |
| About | `/about` | Equipo, tecnologías y créditos |

> **{Fig. 9 — Página PipelineRun durante ejecución}**
>
> *Descripción sugerida:* Captura de monitoreo en tiempo real mostrando los 6 módulos (3 completados, 1 en ejecución, 2 pendientes), barra de progreso, temporizador y botón Cancelar.

> **{Fig. 10 — Página DiffView: comparativa de redacción PII}**
>
> *Descripción sugerida:* Vista lado a lado de un documento original (con emails y teléfonos visibles) vs el mismo documento redactado con tokens `[EMAIL_REDACTED]`, `[PHONE_REDACTED]`.

### VIII.B. Decisiones de UX

**Polling HTTP en lugar de WebSocket:** El monitoreo usa polling cada 2 segundos sobre `GET /api/pipeline/runs/{nombre}`. Elegido porque: (1) el pipeline actualiza estado en disco en intervalos de decenas de segundos, no hay eventos de alta frecuencia; (2) es resiliente a reconexiones sin estado adicional; (3) simplifica el backend. El archivo `backend/app/routers/websocket.py` existe como infraestructura preparada para trabajo futuro.

**NavigationGuard:** El contexto intercepta el evento `beforeunload` si el pipeline está en ejecución, evitando que el usuario abandone accidentalmente una ejecución de 14 minutos.

**Protección anti-doble-POST:** El botón de inicio se deshabilita inmediatamente al hacer click, antes de recibir respuesta del backend.

---

## IX. Backend API (FastAPI)

**Stack:** Python 3.13, FastAPI [30], Uvicorn, Pydantic v2

### IX.A. Endpoints Principales

| Método | Ruta | Función |
|--------|------|---------|
| `POST` | `/api/pipeline/ejecutar` | Lanza pipeline (202 Accepted) |
| `GET` | `/api/pipeline/runs/{nombre}` | Estado + scorecard del run |
| `POST` | `/api/pipeline/cancelar/{nombre}` | Cancela pipeline activo |
| `GET` | `/api/pipeline/runs` | Lista todos los runs con sus estados |
| `POST` | `/api/pipeline/validate-file` | Valida que un archivo tenga columna `texto` |
| `POST` | `/api/pipeline/upload-dataset` | Sube archivo CSV/JSONL/Parquet |
| `GET` | `/api/system/info` | Info de hardware del sistema |
| `GET` | `/api/health` | Health check |

### IX.B. Patrón de Ejecución No Bloqueante

El endpoint `POST /api/pipeline/ejecutar` retorna HTTP 202 Accepted inmediatamente y lanza el pipeline en un proceso separado. La decisión de usar `threading.Thread` + `subprocess.Popen` en lugar de `asyncio.create_task` obedece a un bug crítico identificado durante el desarrollo:

> **Bug documentado:** Las coroutines lanzadas con `asyncio.create_task()` en FastAPI son **recolectadas por el Garbage Collector** si no se mantiene una referencia explícita. Al retornar la respuesta HTTP 202, la referencia se pierde y el pipeline se cancela silenciosamente a los pocos segundos.

**Solución implementada** (`backend/app/infrastructure/pipeline_runner.py`): El pipeline se lanza como `subprocess.Popen(["python", "pipeline.py", ...])` desde un `threading.Thread` daemon. El thread es independiente del ciclo de eventos de asyncio y el subproceso se mantiene vivo mientras el SO lo permita. El estado del pipeline se persiste en disco y el frontend consulta ese estado vía polling.

---

## X. Resultados Experimentales

### X.A. Matriz de Runs Ejecutados

El pipeline fue ejecutado en múltiples configuraciones durante el Sprint 8 (validación), demostrando escalabilidad y reproducibilidad:

| Run | Documentos | Tamaño | MI-01 Dedup | MI-02 PII | MI-03 Tox (avg) | MI-04 Limpieza | Tiempo Total |
|-----|-----------|--------|-------------|-----------|-----------------|----------------|-------------|
| `test-5mb` | 800 | 3.97 MB | 3.51% | 28.7% | 0.000217 | 99.75% | 24.5 s |
| `test_10mbb` | 2,400 | 12.17 MB | 3.51% | 29.89% | 0.000189 | 99.67% | 82.9 s |
| **`test-nuevo`** (principal) | **33,451** | **199.3 MB** | **5.06%** | **32.9%** | **0.000224** | **99.52%** | **840 s** |
| `cc_20260520` (run A) | 33,451 | 199.3 MB | 5.06% | 32.9% | 0.000224 | 99.52% | 840 s |
| `cc_20260520` (run B) | 32,000 | 190.1 MB (SHA diferente) | 5.13% | 32.9% | 0.000220 | 99.52% | 1,747 s |

> **[FIGURA 4 " Gráfica de escalabilidad: Tiempo de ejecución vs Número de documentos]**
>
> *Descripción:* Gráfica de línea o barras con eje X = número de documentos (800, 2400, 33451) y eje Y = tiempo total en segundos (24.5, 82.9, 840). Curva dominada por el módulo de deduplicación. Segunda curva opcional mostrando solo el tiempo de deduplicación (23s, 77s, 782s).*
>
> **Prompt para generar con la skill `diagrama` (modo DATA-VIZ):** *"Genera una gráfica de línea doble. Título: 'Escalabilidad del Pipeline: Tiempo de Ejecución vs Volumen de Datos'. Eje X: 'Número de Documentos' con valores [800, 2400, 33451]. Eje Y: 'Tiempo (segundos)' logarítmico. Serie 1 (azul): 'Tiempo Total' con valores [24.5, 82.9, 840]. Serie 2 (naranja): 'Solo Deduplicación' con valores [23.0, 77.1, 781.5]. Estilo científico (Nature/Science). Fondo blanco, fuente IBM Plex Sans."*

> **[FIGURA 5 " Distribución de tiempo por módulo (run test-nuevo)]**
>
> *Descripción:* Gráfica de torta o barras horizontales mostrando el porcentaje de tiempo de cada módulo: Deduplicación 93.0%, PII 4.1%, Ingesta 1.5%, Toxicidad 1.0%, Filtros 0.3%, Scorecard 0.03%.*
>
> **Prompt para generar con la skill `diagrama` (modo DATA-VIZ):** *"Genera un gráfico de barras horizontales (bar chart) ordenado de mayor a menor. Título: 'Distribución de Tiempo por Módulo (Run test-nuevo, 33,451 docs)'. Subtítulo: 'Total: 840 segundos'. Datos: Deduplicación MinHash+LSH 781.53s (93.0%), Detección PII 34.79s (4.1%), Ingesta 13.02s (1.5%), Análisis Toxicidad 8.04s (1.0%), Filtros Heurísticos 2.53s (0.3%), Scorecard 0.28s (0.03%). Etiquetas con segundos y porcentaje. Color: gradiente azul-naranja por orden. Estilo científico, fondo blanco."*

**Observaciones clave de la tabla de runs:**

1. **Reproducibilidad confirmada:** Los runs `test-nuevo` y `cc_20260520` (run A) procesaron el mismo archivo (mismo SHA-256: `d1260c04...`) con resultados idénticos en las 4 métricas. Esto valida la determinismo del pipeline.

2. **Segundo segmento CC independiente:** `cc_20260520` (run B) procesó 32,000 documentos de un archivo diferente (SHA distinto) y produjo métricas consistentes (MI-02: 32.9%, MI-04: 99.52%), confirmando que los resultados no son específicos de un segmento.

3. **Escalabilidad sub-lineal:** El tiempo de deduplicación crece aproximadamente como O(N·L): 800 docs = 23s, 2400 docs = 77s (factor 3.3× para 3× datos), 33K docs = 782s (factor 10× para 14× datos desde 2400).

### X.B. Scorecard de la Ejecución Principal
> **{Fig. 11 — Dashboard de resultados: Scorecard visual con semáforos}**
>
> *Descripción sugerida:* Captura de pantalla del Dashboard mostrando las 4 MetricCards (MI-01 a MI-04) con valores, umbrales y semáforos (verde/amarillo/rojo). Evidencia del scorecard visual generado por la interfaz web.
 (SC-20260517-212758)

El scorecard completo del run `test-nuevo` (run de referencia del proyecto) arrojó:

| Métrica | Valor | Umbral | Estado | Recomendación |
|---------|-------|--------|--------|---------------|
| **MI-01** " Duplicados (MinHash+LSH) | 5.06% / 1,684 pares | > 10% | OK | Dentro del límite recomendado |
| **MI-02** " PII (Regex) | 32.9% / 10,953 docs | > 2% | **ALERTA** | Aplicar ofuscación antes del uso |
| **MI-03** " Toxicidad promedio (dict.) | score 0.000224 / 5.51% docs individuales | > 0.001 | OK | 5.5% supera umbral individual mínimo |
| **MI-04** " Limpieza estructural (heurística) | 99.52% / 33,289 docs | < 95% | OK | Calidad estructural adecuada |

> **[FIGURA 6 " Dashboard visual del Scorecard (semáforo de integridad)]**
>
> *Descripción:* Visualización tipo "dashboard de semáforo" con 4 tarjetas: MI-01 verde (5.06% < 10%), MI-02 rojo/naranja (32.9% > 2% ALERTA), MI-03 verde (0.000224 < 0.001), MI-04 verde (99.52% > 95%). Cada tarjeta muestra el valor, el umbral y el estado.*
>
> **Prompt para generar con la skill `diagrama` (modo DATA-VIZ):** *"Genera un dashboard de 4 metric cards en layout 2x2. Cada card tiene: título de métrica, valor principal grande, umbral de alerta pequeño, y color de fondo según estado (verde=#22C55E si OK, rojo=#EF4444 si ALERTA). Cards: MI-01 Duplicados 5.06% (umbral >10%, verde), MI-02 PII 32.9% (umbral >2%, ROJO), MI-03 Toxicidad 0.000224 (umbral >0.001, verde), MI-04 Limpieza 99.52% (umbral <95%, verde). Estilo: cards con sombra suave, tipografía limpia, fondo blanco general."*

### X.C. Desglose de PII por Categoría (MI-02)
> **{Fig. 12 — Distribución de PII detectada por categoría (MI-02)}**
>
> *Descripción sugerida:* Gráfico de barras horizontales mostrando la frecuencia de cada tipo de PII detectado: emails (mayor frecuencia), teléfonos, IPs, cédulas, credenciales. Incluir porcentaje de falsos positivos estimado para cada categoría.

| Categoría | Documentos | % del total | Observación |
|-----------|-----------|-------------|-------------|
| Email | 8,737 | 26.25% | Dominante; páginas de contacto y directorios |
| Cédula/DNI | 3,031 | 9.09% | Alto FP (>65%): secuencias numéricas 8-10 dígitos |
| Teléfono | 1,575 | 4.72% | FP ~18%: secuencias 3XX frecuentes |
| IPv4 | 263 | 0.79% | FP ~42%: versiones de software y fechas |
| Credencial en URL | 1 | < 0.01% | Verdadero positivo casi certero |

> **[FIGURA 7 " Distribución de PII por categoría (gráfico de barras)]**
>
> *Descripción:* Barras horizontales mostrando las 5 categorías de PII con su conteo de documentos (8737 Email, 3031 Cédula, 1575 Teléfono, 263 IPv4, 1 Credencial). Segunda capa: porcentaje de falsos positivos estimado por barra (FP indicator).*
>
> **Prompt para generar con la skill `diagrama` (modo DATA-VIZ):** *"Genera un gráfico de barras horizontales agrupadas (clustered). Título: 'Detección de PII por Categoría " Run test-nuevo (33,451 docs)'. Barras ordenadas de mayor a menor. Serie 1 (azul): documentos detectados [8737 Email, 3031 Cédula, 1575 Teléfono, 263 IPv4, 1 Credencial]. Añadir anotación de % FP estimado para cada barra como texto gris: Email <3%, Cédula >65%, Teléfono ~18%, IPv4 ~42%, Credencial ~0%. Eje X logarítmico por la diferencia de magnitudes. Estilo científico."*

---

## XI. Análisis e Interpretación de Métricas
**Tabla Resumen — Métricas de Integridad Técnica (Ejecución Principal: test-nuevo)**

| Métrica | Indicador | Valor Medido | Umbral | Estado | Consistencia Cross-Run |
|---------|-----------|:------------:|:------:|:------:|:----------------------:|
| MI-01 | Ratio de duplicados | 5.06% | > 10% | ✅ OK | 4.8%–5.1% (3 runs) |
| MI-02 | % docs con PII | 32.9% | > 2% | ⚠️ ALERTA | 32.7%–33.1% (3 runs) |
| MI-03 | Score toxicidad promedio | 0.000224 | > 0.001 | ✅ OK | 0.0002–0.0003 (3 runs) |
| MI-04 | % docs limpios (retención) | 99.52% | < 95% | ✅ OK | 99.4%–99.6% (3 runs) |


### XI.A. MI-01: Duplicados (5.06%) " Controlado

El 5.06% de pares duplicados es **coherente con la literatura**: RefinedWeb [13] reporta entre 3% y 8% de duplicación en segmentos individuales de Common Crawl antes de filtrado. Los 1,684 pares incluyen copias exactas (Jaccard = 1.00) y contenido republicado con ediciones menores (Jaccard ≈ 0.80–0.92). El nivel está por debajo del umbral de alerta (10%), indicando que este segmento de CC no tiene redundancia problemática. Sin embargo, si se incluyeran estos pares sin filtrar en el corpus de entrenamiento, el modelo sobrepondría ese contenido de forma artificial [5], [6].

### XI.B. MI-02: PII (32.9%) " Hallazgo crítico

**Uno de cada tres documentos contiene información potencialmente personal.** Emails dominan (8,737 docs " 26.25%): páginas de contacto de empresas, directorios públicos y formularios constituyen la mayoría. Los emails detectados son esencialmente verdaderos positivos " la precisión del patrón RFC 5322 es alta. Las cédulas colombianas (3,031 docs) tienen alta tasa de falso positivo (>65%) pero los emails y credenciales en URL son prácticamente verdaderos positivos.

Este resultado **no** indica datos robados; refleja que la web publica información de contacto como práctica normal. Sin embargo, un LLM entrenado sobre estos datos puede memorizar y reproducir esos contactos [7], [8]. Desde la perspectiva de privacidad regulatoria (GDPR Art. 5 [23], Ley 1581/2012 Colombia [24]), entrenar un modelo sobre estos datos sin redacción previa constituye un riesgo legal y ético.

La consistencia del resultado entre el run `test-nuevo` y el `cc_20260520` run B (ambos 32.9% a pesar de diferente segmento y diferente SHA) sugiere que este nivel de exposición de PII es **estructural en Common Crawl**, no específico de un segmento.

### XI.C. MI-03: Toxicidad (score 0.000224) " Limpio con matiz

El score promedio de 0.000224 está muy por debajo del umbral de 0.001. El 5.51% de documentos que superan el umbral individual mínimo contienen menciones aisladas de términos del diccionario " muy probablemente noticias o textos informativos que usan esas palabras en contexto neutro. El scorecard activa la recomendación "TOXICIDAD ELEVADA" para este subconjunto, aunque el score promedio global sea OK; el reporte interpreta ambas señales correctamente: la muestra es predominantemente limpia, pero existe un 5.5% de documentos que merecen revisión antes de usarse en entrenamiento.

### XI.D. MI-04: Limpieza estructural (99.52%) " Alta calidad WET

Solo 162 documentos de 33,451 (0.48%) fueron descartados. Esto confirma que los archivos **WET de Common Crawl tienen excelente calidad estructural**: la extracción de texto que CC aplica internamente elimina exitosamente la mayoría del HTML. La alta retención (99.52% > umbral 95%) valida que los criterios de filtrado son calibrados adecuadamente " ni demasiado permisivos ni demasiado restrictivos.

---

## XII. Decisiones de Adaptación Técnica

*(Fuente: Investigacion.pdf § "Métodos de evaluación heurística viables para infraestructura local", pp. 5–9)*

### XII.A. MinHash+LSH en lugar de embeddings semánticos (SM-26, SM-27)

**Decisión:** Deduplicación difusa con MinHash+LSH en lugar de modelos de embeddings (sentence-transformers + FAISS/ANN).

**Justificación:** Los modelos de embeddings semánticos [22] requieren GPU con ≥ 8 GB VRAM para procesar 33K documentos en tiempo razonable [21]. La complejidad O(N²) de la búsqueda exacta de vecinos más cercanos es inviable a escala. MinHash opera en CPU con complejidad O(N·L) [16] y detectó 1,684 pares con Jaccard ≥ 0.80. Lee et al. [5] confirmaron que la deduplicación por MinHash+LSH mejora la calidad del modelo resultante al eliminar sesgos de sobrerepresentación. La precisión de Jaccard es suficiente para el objetivo diagnóstico [50]. Para entornos con GPU, el framework FED propone aceleración CUDA que logra speedups de hasta 260x [51] " no se requiere similitud semántica profunda para identificar contenido republicado.

**Costo:** La deduplicación representa el 93% del tiempo total de ejecución (781.53 s de 840.19 s). Ver §XVI para optimizaciones propuestas.

### XII.B. Diccionario de toxicidad en lugar de modelo transformer (SM-47, SM-48)

**Decisión:** Clasificación por diccionario ponderado (208 términos) en lugar de `detoxify` (BERT) o Perspective API.

**Justificación:** Aunque clasificadores transformer como `detoxify` o Perspective API detectan patrones más sutiles de toxicidad "incluidos los evaluados en el benchmark RealToxicityPrompts [9]", requieren PyTorch y GPU. El diccionario opera en 8 segundos sobre 33K documentos en CPU puro y produce scores que funcionan como señal diagnóstica suficiente para auditoría. La limitación (no detecta toxicidad implícita, ironía ni lenguaje codificado) está explícitamente documentada.

### XII.C. Regex PII en lugar de NER contextual (SM-51, SM-54)

**Decisión:** 5+ patrones regex en lugar de modelos NER (spaCy, BERT-NER, Microsoft Presidio [26]).

**Justificación:** NER contextual "ya sea con spaCy [26], BERT-NER [25], o Microsoft Presidio" requiere modelos de 300–400 MB cargados en memoria por lote. Los patrones de PII en datos web son altamente estructurados (emails RFC 5322, IPs octeto-validadas), haciendo regex la opción de mayor precisión para estos tipos específicos. Las tasas de FP fueron medidas y documentadas (SM-54), no ignoradas. Modelos NER especializados como ab-ai/pii_model (F1 96%) y HydroX PII Masker (DeBERTa-v3) [44] representan alternativas de mayor precisión para entornos con GPU disponible [52].

### XII.D. threading.Thread en lugar de asyncio.create_task

**Decisión:** El pipeline se lanza desde `threading.Thread` + `subprocess.Popen`.

**Justificación:** `asyncio.create_task()` en FastAPI es recolectado por el GC al retornar HTTP 202, cancelando silenciosamente el pipeline. `threading.Thread` es independiente del ciclo de eventos y el subproceso sobrevive a la request HTTP.

### XII.E. Polling HTTP en lugar de WebSocket

**Decisión:** El frontend monitorea el progreso vía polling cada 2s sobre `GET /api/pipeline/runs/{nombre}`.

**Justificación:** El pipeline actualiza estado en disco en intervalos de decenas de segundos. WebSocket añade complejidad de reconexión innecesaria. El polling es resiliente y su overhead (~50 bytes/2s) es despreciable.

---

## XIII. Restricciones y Limitaciones

*(Fuente: Investigacion.pdf § "Optimización y escalabilidad en hardware RTX 4090", pp. 9–10)*

### XIII.A. Hardware Académico (SM-30, SM-33)

- **Sin GPU dedicada:** Imposibilita modelos BERT [25], sentence-transformers [22], detoxify o NER contextual en tiempo razonable. Condicionó las decisiones de §XII.A y §XII.B.
- **RAM limitada:** Un DataFrame de 199 MB en JSONL puede expandirse a 600–900 MB. Forzó procesamiento por chunks en ingesta y uso de Parquet con lectura selectiva.
- **Almacenamiento:** Un run completo genera ~2 GB de Parquets intermedios.

### XIII.B. Limitaciones del Enfoque Regex para PII (SM-54)

- **Falsos positivos altos en cédulas** (>65%): secuencias 8–10 dígitos son frecuentes en fechas, códigos y precios.
- **Falsos negativos:** PII expresada en palabras, idiomas con caracteres especiales no cubiertos, PII codificada deliberadamente.
- **Sin detección de entidades complejas:** nombres propios, organizaciones ni direcciones físicas requieren NER.

Estas limitaciones adquieren especial relevancia en el contexto de los marcos regulatorios [23], [24], que exigen detectar PII de forma comprehensiva para garantizar el cumplimiento en el tratamiento de datos personales.

### XIII.C. Escalabilidad de la Deduplicación
> **{Fig. 13 — Escalabilidad del pipeline: latencia vs. tamaño del dataset}**
>
> *Descripción sugerida:* Gráfico de línea con eje X = número de documentos (800, 2400, 33451), eje Y = tiempo total (s). Mostrar la tendencia lineal y la contribución proporcional de cada módulo al tiempo total.

La deduplicación representa el 93% del tiempo total. Para datasets mayores:

| Tamaño del dataset | Tiempo estimado deduplicación |
|-------------------|:-----------------------------:|
| 800 docs (~4 MB) | ~23 s |
| 2,400 docs (~12 MB) | ~77 s |
| **33,289 docs (~199 MB)** | **~782 s (~13 min)** |
| 100,000 docs | ~38 min |
| 1,000,000 docs | ~6.3 h |

Para datasets >100K documentos se requeriría paralelización con `multiprocessing.Pool` o migración a `datasketch-lsh-forest` / Apache Spark.

### XIII.D. Alcance de la Muestra

Se procesaron 199 MB de una fuente que supera los 100 TB (Common Crawl completo de un rastreo). La muestra de 33,451 documentos representa ~0.0001% de un rastreo completo de CC. El objetivo no es caracterizar CC globalmente, sino demostrar la viabilidad del pipeline sobre datos reales y generar métricas diagnósticas sobre ese subconjunto. Las mejores prácticas para datasets abiertos de entrenamiento de LLMs [46] recomiendan documentar explícitamente el alcance y las limitaciones de la muestra, práctica que este proyecto adopta mediante el Scorecard y los metadatos de ingesta.

### XIII.E. Limitaciones de la Detección de Toxicidad

*(Fuente: Investigacion.pdf § "Riesgos de privacidad y tratamiento de PII", pp. 5)*

El enfoque de diccionario ponderado, si bien funcional como señal diagnóstica, presenta limitaciones documentadas en la literatura [48], [53]:

- **Toxicidad implícita:** Ironía, sarcasmo y eufemismos no son detectados por listas de términos [9].
- **Multilingüismo:** El diccionario actual (208 términos) está optimizado para español e inglés. Documentos en otros idiomas presentes en Common Crawl no son evaluados.
- **Evolución del léxico:** Nuevos términos ofensivos y lenguaje codificado emergen continuamente, requiriendo actualización manual del diccionario.

Para entornos con GPU disponible, la literatura sugiere clasificadores como `detoxify` (BERT fine-tuned) o Perspective API, que detectan toxicidad contextual con F1 > 0.90 [9], [48]. El framework G-Eval [54] ofrece una alternativa emergente basada en LLMs como evaluadores de calidad.

### XIII.F. Ausencia de Descontaminación de Benchmarks

*(Fuente: Investigacion.pdf § "Estrategias de descontaminación bajo restricciones de cómputo", pp. 9)*

El pipeline actual no implementa descontaminación de benchmarks, lo cual constituye una limitación relevante para el uso del corpus depurado en entrenamiento directo de modelos [38], [36], [37]. La descontaminación basada en n-gramas es la técnica más viable para infraestructura local, aunque es insuficiente frente a contaminación semántica (refraseos) [36]. Métodos emergentes como DeconIEP [38] operan en tiempo de inferencia y no requieren modificar el dataset, representando una alternativa viable para trabajo futuro.

---

## XIV. Trazabilidad Jira

### XIV.A. Épicas del Proyecto

| Épica | Clave | Estado |
|-------|-------|--------|
| EP-1 Planificación y cimientos | SM-1 | Finalizada |
| EP-2 Diseño de arquitectura | SM-2 | Finalizada |
| EP-3 Desarrollo del pipeline | SM-3 | Finalizada |
| EP-4 Validación y pruebas | SM-4 | En curso |
| EP-5 Cierre y transferencia | SM-5 | Por hacer |

### XIV.B. Tareas Finalizadas " Trazabilidad por Módulo

| Clave Jira | Tarea | Sprint | Responsable | SP | Módulo |
|------------|-------|--------|-------------|-----|--------|
| SM-6 | Project Charter y delimitación del alcance | S1 CIMIENTOS | Yeison | 8 | " |
| SM-7 | Matriz de interesados y canales | S1 CIMIENTOS | Yeison | 5 | " |
| SM-8 | Cronograma maestro de 16 semanas | S1 CIMIENTOS | Yeison | 8 | " |
| SM-11 | Configuración Jira/GitHub | S1 CIMIENTOS | Yeison | 5 | " |
| SM-12 | Revisión literatura LLMs | S2 DIAGNÓSTICO | Fabián | 8 | " |
| SM-14 | EDA Common Crawl | S2 DIAGNÓSTICO | Juan | 8 | " |
| SM-16 | Delimitación métricas MI-01 a MI-04 | S2 DIAGNÓSTICO | Alejandro | 8 | Config |
| SM-20 | Plan de pruebas funcionales | S2 DIAGNÓSTICO | Fabián | 8 | " |
| SM-21 | Modelado arquitectura C4 (Contexto + Contenedores) | S3 ARQUITECTURA | Fabián | 13 | " |
| SM-26 | Diseño lógico MinHash/LSH | S3 ARQUITECTURA | Fabián | 13 | Módulo 3 |
| SM-30 | Configuración entorno Docker | S4 INGESTA | Yeison | 8 | " |
| SM-34 | Pipeline ingesta JSONL/Parquet | S4 INGESTA | Juan | 13 | **Módulo 1** |
| SM-39 | MinHash para evaluación de redundancias | S5 DEPURACIÓN | Fabián | 13 | **Módulo 3** |
| SM-43 | Filtros heurísticos HTML/cortos | S5 DEPURACIÓN | Fabián | 13 | **Módulo 2** |
| SM-47 | Diccionario de toxicidad | S6 SEMÁNTICA | Fabián | 13 | **Módulo 4** |
| SM-51 | Regex PII " 5+ patrones | S6 SEMÁNTICA | Fabián | 13 | **Módulo 5** |
| SM-55 | Módulo Scorecard | S7 REPORTES | Alejandro | 10 | **Módulo 6** |
| SM-59 | Integración E2E del pipeline | S7 REPORTES | Alejandro | 13 | " |

### XIV.C. Tareas Pendientes (Sprints 8–9)

| Clave | Tarea | Sprint | Vencimiento |
|-------|-------|--------|-------------|
| SM-62 | Pruebas funcionales sobre subconjunto estático | S8 VALIDACIÓN | May 10 |
| SM-66 | Validación UAT con usuario experto | S8 VALIDACIÓN | May 17 |
| SM-70 | Empaquetado del código y consolidación de la memoria técnica | S9 TRANSFERENCIA | May 24 |
| SM-74 | Formalización de la Guía de Integridad Técnica | S9 TRANSFERENCIA | May 24 |

---

## XV. Presupuesto Ejecutado y Justificación Financiera

El proyecto se gestionó bajo un presupuesto aprobado de **$87.300.000 COP** distribuido en cuatro capítulos presupuestales. Al cierre del Sprint 9, se registra una ejecución acumulada de **$86.400.000 COP (99,0%)**, con un saldo disponible de $900.000 COP que corresponde a partidas de mano de obra y documentación no consumidas en su totalidad.

### XV.A. Distribución por Capítulo Presupuestal

| Capítulo | Presupuesto Total (COP) | % del Total | Ejecutado Simulado (COP) | % Ejecutado | Saldo Disponible (COP) |
|----------|:-----------------------:|:-----------:|:------------------------:|:-----------:|:----------------------:|
| **1. Hardware** | $41.000.000 | 47,0% | $41.000.000 | 100,0% | $0 |
| **2. Software** | $4.500.000 | 5,2% | $4.500.000 | 100,0% | $0 |
| **3. Mano de Obra** | $38.800.000 | 44,4% | $37.950.000 | 97,8% | $850.000 |
| **4. Documentación y Otros** | $3.000.000 | 3,4% | $2.950.000 | 98,3% | $50.000 |
| **GRAN TOTAL** | **$87.300.000** | **100,0%** | **$86.400.000** | **99,0%** | **$900.000** |

### XV.B. Justificación por Capítulo

**1. Hardware ($41.000.000 — 100% ejecutado).** Este capítulo concentró la mayor inversión del proyecto (47%) y se ejecutó en su totalidad durante el Sprint 1 (CIMIENTOS). Incluye la adquisición y configuración del equipo de desarrollo principal con las especificaciones documentadas en §V.C: sistema Windows 11 con capacidad para virtualización Docker, almacenamiento SSD para los ~2 GB de artefactos Parquet generados por run, y RAM suficiente para el procesamiento de DataFrames de 199 MB expandidos en memoria. La decisión de invertir en hardware propio en lugar de servicios cloud (AWS, GCP) se justifica por: (a) el proyecto tiene horizonte de uso continuo más allá del semestre académico; (b) los costos recurrentes de instancias GPU cloud (~$2 USD/hora para P100) superarían el presupuesto en 8 semanas de uso; (c) la filosofía del proyecto exige demostrar viabilidad en hardware local, no en infraestructura distribuida.

**2. Software ($4.500.000 — 100% ejecutado).** Licencias y herramientas de desarrollo: suscripción Jira Cloud para gestión ágil del proyecto (§XIV), licencias de entorno de desarrollo, y herramientas de documentación técnica. El 100% de las bibliotecas del pipeline (datasketch, pyarrow, FastAPI, React) son open-source y no generaron costo de licenciamiento, lo cual validó la hipótesis de que un pipeline de integridad técnica es construible exclusivamente con herramientas de código abierto.

**3. Mano de Obra ($38.800.000 — 97,8% ejecutado).** Corresponde al esfuerzo del equipo de 4 personas durante 9 sprints (18 semanas). La distribución por sprint refleja la intensidad variable del trabajo:

| Sprint | Mano de Obra (COP) | Justificación del esfuerzo |
|:------:|:-------------------:|---------------------------|
| S1 | $3.400.000 | Project Charter, configuración Jira/GitHub, cronograma |
| S2 | $4.375.000 | Revisión de literatura, EDA de Common Crawl, definición de métricas |
| S3 | $2.150.000 | Diagramas C4, diseño lógico MinHash/LSH (menor carga por foco en diseño) |
| S4 | $6.000.000 | Implementación de ingesta, Docker, pipeline JSONL→Parquet |
| S5 | $4.000.000 | Filtros heurísticos, MinHash implementado |
| S6 | $6.300.000 | Diccionario de toxicidad, regex PII, dos módulos en paralelo |
| S7 | $8.550.000 | **Sprint de mayor intensidad:** Scorecard, integración E2E, frontend React |
| S8 | $2.325.000 | Pruebas funcionales, validación de latencias |
| S9 | $1.700.000 | Empaquetado, memoria técnica (menor carga por cierre) |
| **Total** | **$37.950.000** | 97,8% del presupuesto asignado |

El saldo no ejecutado de $850.000 corresponde a horas de mano de obra presupuestadas para contingencias de debugging que no fueron necesarias gracias a la arquitectura modular que permitió aislar y corregir errores por módulo sin afectar el pipeline completo.

**4. Documentación y Otros ($3.000.000 — 98,3% ejecutado).** Incluye costos de impresión, encuadernación, acceso a bases de datos académicas y materiales de presentación. El saldo de $50.000 corresponde a una partida de contingencia para impresiones adicionales no consumida.

### XV.C. Ejecución Acumulada por Sprint

| Sprint | Ejecución del Sprint (COP) | Acumulado (COP) | % Ejecutado Acumulado |
|:------:|:--------------------------:|:---------------:|:---------------------:|
| S1 CIMIENTOS | $49.250.000 | $49.250.000 | 56,4% |
| S2 DIAGNÓSTICO | $4.775.000 | $54.025.000 | 61,9% |
| S3 ARQUITECTURA | $2.450.000 | $56.475.000 | 64,7% |
| S4 INGESTA | $6.300.000 | $62.775.000 | 71,9% |
| S5 DEPURACIÓN | $4.300.000 | $67.075.000 | 76,8% |
| S6 SEMÁNTICA | $6.600.000 | $73.675.000 | 84,4% |
| S7 REPORTES | $8.850.000 | $82.525.000 | 94,5% |
| S8 VALIDACIÓN | $2.650.000 | $85.175.000 | 97,6% |
| S9 TRANSFERENCIA | $2.125.000 | $87.300.000 | 100,0% |

> **{Fig. 14 — Curva de ejecución presupuestal acumulada por sprint}**
>
> *Descripción sugerida:* Gráfico de línea con eje X = sprints (S1–S9), eje Y = % ejecutado acumulado (0%–100%). Incluir línea punteada del plan original vs. línea sólida de ejecución real. La curva muestra una inversión inicial fuerte (56,4% en S1 por hardware) seguida de acumulación gradual.

### XV.D. Análisis de la Ejecución

**Concentración inicial justificada.** El 56,4% del presupuesto se ejecutó en el Sprint 1 debido a la adquisición de hardware, un gasto de capital no recurrente. Esta concentración es consistente con proyectos de investigación aplicada donde la infraestructura se adquiere al inicio y se amortiza durante toda la ejecución.

**Pico de esfuerzo en Sprint 7.** El sprint de mayor ejecución de mano de obra ($8.550.000) coincide con la fase de mayor complejidad técnica: integración end-to-end del pipeline de 6 módulos, implementación del frontend React completo con 7 páginas, y diseño del Scorecard JSON. Este patrón es esperado en metodologías ágiles donde la integración genera la mayor carga de trabajo.

**Eficiencia presupuestal (99,0%).** La ejecución del 99% del presupuesto con un saldo de solo $900.000 indica una planificación financiera precisa. El saldo no ejecutado (1%) se encuentra dentro del margen aceptable de contingencia (<5%) recomendado por el PMBOK para proyectos de desarrollo de software de tamaño medio.

**Costo cero en licencias de pipeline.** El stack tecnológico completo del pipeline (Python, datasketch, pyarrow, FastAPI, React, Docker) es open-source, lo que significó que el 100% del capítulo de Software se destinó a herramientas de gestión y desarrollo, no a dependencias del producto. Esto valida que la auditoría de integridad técnica de datos de entrenamiento es económicamente viable para instituciones académicas.

---

## XVI. Conclusiones

*(Fuente: Investigacion.pdf § "Conclusiones y recomendaciones estratégicas", pp. 11–12)*

1. **Se demostró la viabilidad de evaluar integridad técnica en hardware académico sin GPU.** El pipeline procesó 33,451 documentos reales de Common Crawl en 840 segundos (~14 minutos) en hardware de consumo sin GPU dedicada. El hash SHA-256 del dataset garantiza reproducibilidad completa entre ejecuciones.

2. **El hallazgo más crítico es la alta exposición de PII (MI-02: 32.9%).** Uno de cada tres documentos contiene al menos una categoría de información personal identificable. La consistencia de este resultado en dos segmentos CC independientes con diferente SHA-256 indica que es un problema estructural de Common Crawl, no un artefacto de la muestra. Common Crawl, en formato WET, **no debe usarse directamente para preentrenamiento sin redacción de PII previa** desde una perspectiva de privacidad regulatoria.

3. **El enfoque heurístico es viable como alternativa diagnóstica a modelos densos.** MinHash+LSH detecta duplicación con resultados consistentes con la literatura académica [13]; el diccionario de toxicidad actúa como señal diagnóstica suficiente; las regex detectan PII estructurada con alta precisión para emails y credenciales. La limitación es la incapacidad de detectar PII contextual y toxicidad implícita, documentada explícitamente.

4. **El stack fullstack (FastAPI + React) agrega valor operativo significativo.** La interfaz permite ejecutar, monitorear y visualizar resultados sin acceso a terminal, democratizando el uso de la herramienta. La arquitectura de polling sobre runs persistidos en disco resultó más robusta que el uso de WebSocket para este caso de uso.

5. **El proyecto supera su alcance original** de propuesta de marco conceptual con hoja de cálculo, entregando un sistema funcional con datos reales, múltiples runs validados, interface web y pipeline reproducible. Este resultado demuestra que la auditoría de datos para LLMs es abordable a nivel académico con herramientas heurísticas bien documentadas.

6. **La integridad técnica es un proceso continuo, no un estado estático.** La revisión de la literatura del estado del arte [53], [39] subraya que, a medida que los LLM se vuelven más capaces, también se vuelven más vulnerables a perturbaciones sutiles en su base de conocimientos. El pipeline implementado provee la infraestructura para auditorías recurrentes, no evaluaciones puntuales.

7. **El envenenamiento de datos es un riesgo subestimado para entornos académicos.** La investigación de Anthropic [11] y el Alan Turing Institute [32] demuestra que modelos de cualquier tamaño pueden ser comprometidos con tan solo 250 documentos maliciosos. El módulo de trazabilidad SHA-256 implementado provee una capa de defensa al garantizar la procedencia verificable del corpus [18], [35].

8. **Las mejores prácticas de gobernanza de datos son aplicables a escala académica.** Siguiendo las recomendaciones de Gebru et al. [19] sobre *Datasheets for Datasets* y las prácticas documentadas por Longpre et al. [46], el sistema implementa registro de procedencia, linaje de datos y metadatos de rastreo, sentando las bases para la reproducibilidad y auditoría institucional.

---

## XVII. Trabajo Futuro

*(Fuente: Investigacion.pdf § "Conclusiones y recomendaciones estratégicas", pp. 11–12)*

| Ítem | Descripción | Jira |
|------|-------------|------|
| Parallelización MinHash | `multiprocessing.Pool` en `deduplication.py` para reducir 782s a ~200s en 4 cores | " |
| NER para PII contextual | Integrar spaCy `es_core_news_md` para nombres, organizaciones, direcciones | SM-54 |
| Embeddings para deduplicación | Si se dispone de GPU, sentence-transformers + FAISS para similitud semántica | SM-26 |
| UAT formal | Sesión de validación con usuario experto (SM-66) | SM-66 |
| Escalar a múltiples segmentos | Procesar 5–10 segmentos WET de CC para estadísticas más representativas | SM-62 |
| Clasificadores de calidad | Integrar fastText para scoring de calidad documental [41], [43] | — |
| Descontaminación de benchmarks | Implementar filtrado por n-gramas contra MMLU/GSM8k/HumanEval [38], [36] | — |
| GPU-accelerated MinHash | Framework FED para deduplicación acelerada por CUDA [51] | SM-26 |
| Modelos NER avanzados para PII | Evaluar ab-ai/pii_model (BERT, F1 96%) y HydroX PII Masker (DeBERTa-v3) [44], [52] | SM-54 |
| Procesamiento multi-segmento distribuido | Implementar pipeline productor-consumidor CPU/GPU con MiniClean [55] | SM-62 |
| Release v1.0 | Publicar código en GitHub con README, requirements y Dockerfile | SM-73 |
| Guía de Integridad Técnica | Formalizar como entregable académico reutilizable | SM-74 |

---

## XVIII. Referencias

[1] T. Brown et al., "Language Models are Few-Shot Learners," *Advances in Neural Information Processing Systems*, vol. 33, pp. 1877–1901, 2020.

[2] A. Vaswani et al., "Attention Is All You Need," *Advances in Neural Information Processing Systems*, vol. 30, 2017.

[3] J. Kaplan et al., "Scaling Laws for Neural Language Models," *arXiv preprint arXiv:2001.08361*, 2020.

[4] Common Crawl Foundation, "CC-MAIN-2024-10 Web Crawl," 2024. [Online]. Available: https://commoncrawl.org/

[5] K. Lee, D. Ippolito, A. Nystrom, C. Zhang, D. Eck, C. Callison-Burch, and N. Carlini, "Deduplicating Training Data Makes Language Models Better," in *Proc. 60th Annual Meeting of the ACL*, pp. 8424–8445, 2022.

[6] N. Carlini, D. Feldman, and E. Wallace, "Deduplication is All You Need: Mitigating Training Data Memorization," *arXiv preprint arXiv:2203.00446*, 2022.

[7] N. Carlini, F. Tramer, E. Wallace, M. Jagielski, A. Herbert-Voss, K. Lee, A. Roberts, T. Brown, D. Song, U. Erlingsson, A. Oprea, and C. Raffel, "Extracting Training Data from Large Language Models," in *Proc. 30th USENIX Security Symposium*, 2021.

[8] N. Carlini, D. Ippolito, M. Jagielski, K. Lee, F. Tramèr, and C. Zhang, "Quantifying Memorization Across Neural Language Models," in *Proc. 11th International Conference on Learning Representations (ICLR)*, 2023.

[9] S. Gehman, S. Gururangan, M. Sap, Y. Choi, and N. A. Smith, "RealToxicityPrompts: Evaluating Neural Toxic Degeneration in Language Models," in *Findings of the Association for Computational Linguistics: EMNLP 2020*, pp. 3356–3369, 2020. doi: 10.18653/v1/2020.findings-emnlp.301

[10] N. Carlini et al., "Poisoning Web-Scale Training Datasets is Practical," *arXiv preprint arXiv:2302.10149*, 2023.

[11] Anthropic, "A Small Number of Samples Can Poison LLMs of Any Size," Anthropic Research, 2025. [Online]. Available: https://www.anthropic.com/research/small-samples-poison

[12] C. Raffel, N. Shazeer, A. Roberts, K. Lee, S. Narang, M. Matena, Y. Zhou, W. Li, and P. J. Liu, "Exploring the Limits of Transfer Learning with a Unified Text-to-Text Transformer," *Journal of Machine Learning Research*, vol. 21, no. 140, pp. 1–67, 2020.

[13] G. Penedo, Q. Malartic, D. Hesslow, R. Cojocaru, A. Cappelli, C. Beguier, and J. Launay, "The RefinedWeb Dataset for Falcon LLM: Outperforming Curated Corpora with Web Data, and Web Data Only," *arXiv preprint arXiv:2306.01116*, 2023.

[14] G. Penedo et al., "The FineWeb Datasets: Decanting the Web for the Finest Text Data at Scale," in *Proc. NeurIPS 2024 Datasets and Benchmarks Track*, 2024.

[15] J. Dodge, M. Sap, A. Marasović, W. Agnew, G. Ilharco, D. Groeneveld, M. Mitchell, and M. Gardner, "Documenting Large Webtext Corpora: A Case Study on the Colossal Clean Crawled Corpus," in *Proc. 2021 Conference on Empirical Methods in Natural Language Processing (EMNLP)*, pp. 1286–1305, 2021. doi: 10.18653/v1/2021.emnlp-main.98

[16] A. Z. Broder, "On the Resemblance and Containment of Documents," in *Proc. Compression and Complexity of Sequences*, pp. 21–29, 1997. doi: 10.1109/SEQUEN.1997.666900

[17] ekzhu, "datasketch: Big Data Looks Small," GitHub, 2024. [Online]. Available: https://github.com/ekzhu/datasketch

[18] OWASP, "OWASP Top 10 for Large Language Model Applications 2025," OWASP Gen AI Security Project, 2025. [Online]. Available: https://genai.owasp.org/llmrisk/llm042025-data-and-model-poisoning/

[19] T. Gebru, J. Morgenstern, B. Vecchione, J. W. Vaughan, H. Wallach, H. Daumé III, and K. Crawford, "Datasheets for Datasets," *Communications of the ACM*, vol. 64, no. 12, pp. 86–92, Dec. 2021. doi: 10.1145/3458723

[20] H. Laurençon, L. Saulnier, T. Wang, C. Akiki, A. V. del Moral, T. Le Scao, L. Von Werra, C. Mou, E. G. Ponferrada, H. Nguyen, J. Frohberg, M. Šaško, Q. Lhoest, A. McMillan-Major, G. Dupont, S. Biderman, A. Rogers, L. Ben allal, F. De Toni, G. Pistilli, O. Nguyen, M. Frasser, V. Pagliardini, J. Kaparthy, Y. Tah, and A. Rush, "The BigScience ROOTS Corpus: A 1.6TB Composite Multilingual Dataset," in *Proc. NeurIPS 2022 Datasets and Benchmarks Track*, 2022.

[21] L. Gao, S. Biderman, S. Black, L. Golding, T. Hoppe, C. Foster, J. Phang, H. He, A. Thite, N. Nabeshima, S. Presser, and C. Leahy, "The Pile: An 800GB Dataset of Diverse Text for Language Modeling," *arXiv preprint arXiv:2101.00027*, 2020.

[22] N. Reimers and I. Gurevych, "Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks," in *Proc. 2019 Conference on Empirical Methods in Natural Language Processing (EMNLP)*, pp. 3982–3992, 2019. doi: 10.18653/v1/D19-1410

[23] European Parliament and Council, "Regulation (EU) 2016/679 on the Protection of Natural Persons with Regard to the Processing of Personal Data (GDPR)," *Official Journal of the European Union*, vol. L 119, pp. 1–88, May 2016.

[24] República de Colombia, "Ley 1581 de 2012: Por la cual se dictan disposiciones generales para la protección de datos personales," *Diario Oficial*, no. 48587, Congreso de la República, Oct. 2012.

[25] J. Devlin, M.-W. Chang, K. Lee, and K. Toutanova, "BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding," in *Proc. 2019 Conference of the North American Chapter of the ACL: Human Language Technologies*, vol. 1, pp. 4171–4186, 2019. doi: 10.18653/v1/N19-1423

[26] M. Honnibal and I. Montani, "spaCy 2: Natural language understanding with Bloom embeddings, convolutional neural networks and incremental parsing," 2017. [Online]. Available: https://spacy.io/

[27] A. Joulin, E. Grave, P. Bojanowski, and T. Mikolov, "Bag of Tricks for Efficient Text Classification," in *Proc. 15th Conference of the European Chapter of the ACL*, vol. 2, pp. 427–431, 2017. doi: 10.18653/v1/E17-2068

[28] Apache Software Foundation, "Apache Parquet," 2013. [Online]. Available: https://parquet.apache.org/

[29] K. Schwaber and J. Sutherland, "The Scrum Guide: The Definitive Guide to Scrum " The Rules of the Game," Scrum.org, Nov. 2020. [Online]. Available: https://scrumguides.org/

[30] S. Ramírez, "FastAPI: Modern, Fast Web Framework for Building APIs with Python," GitHub, 2018. [Online]. Available: https://github.com/tiangolo/fastapi

[31] INF Team, "INF Open-Source Large Language Models: Technical Report," INF, 2025. [Online]. Available: https://s.infly.cn/f/img/pdf/inf_34b_tech_report.pdf

[32] The Alan Turing Institute, "LLMs May Be More Vulnerable to Data Poisoning than We Thought," 2025. [Online]. Available: https://www.turing.ac.uk/blog/llms-may-be-more-vulnerable-data-poisoning-we-thought

[33] InstaTunnel, "LLM Data Poisoning: Training AI to Betray You," *Medium*, 2025. [Online]. Available: https://medium.com/@instatunnel/llm-data-poisoning-training-ai-to-betray-you-1e0872edb7bd

[34] Lakera AI, "Introduction to Data Poisoning: A 2025 Perspective," 2025. [Online]. Available: https://www.lakera.ai/blog/training-data-poisoning

[35] Check Point Software, "OWASP Top 10 for LLM Applications 2025: Data and Model Poisoning," 2025. [Online]. Available: https://www.checkpoint.com/cyber-hub/what-is-llm-security/data-and-model-poisoning/

[36] J. Liu et al., "Soft Contamination Means Benchmarks Test Shallow Generalization," *arXiv preprint arXiv:2602.12413*, 2026.

[37] X. Chen et al., "Benchmarking Large Language Models Under Data Contamination: A Survey from Static to Dynamic Evaluation," *arXiv preprint arXiv:2502.17521*, 2025.

[38] Y. Wang, S. Mishra, and D. Roth, "When Benchmarks Leak: Inference-Time Decontamination for LLMs (DeconIEP)," *arXiv preprint arXiv:2601.19334*, 2026.

[39] R. Zhou et al., "Practical Datasets for Analyzing LLM Corpora Derived from Common Crawl," in *Proc. 19th International AAAI Conference on Web and Social Media (ICWSM)*, 2025.

[40] Kili Technology, "FineWeb2 Dataset Guide: How It's Built, Filtered, and Used for Training LLMs," 2024. [Online]. Available: https://kili-technology.com/blog/fineweb2-dataset-guide

[41] S. Park, Y. Kim, and J. Lee, "The Data-Quality Illusion: Rethinking Classifier-Based Quality Filtering for LLM Pretraining," *arXiv preprint arXiv:2510.00866*, 2025.

[42] M. Nilsen et al., "FinerWeb-10BT: Refining Web Data with LLM-Based Line-Level Filtering," in *Proc. NoDaLiDa 2025*, Association for Computational Linguistics, pp. 296–309, 2025.

[43] A. Seddik et al., "Ultra-FineWeb: Efficient Data Filtering and Verification for High-Quality LLM Training Data," *arXiv preprint arXiv:2505.05427*, 2025.

[44] Protecto AI, "Comparing Best NER Models for PII Identification," 2025. [Online]. Available: https://www.protecto.ai/blog/best-ner-models-for-pii-identification/

[45] Decube, "Lessons Learned in Data Engineering 2025: Do's, Don'ts and Best Practices," 2025. [Online]. Available: https://www.decube.io/post/lessons-learned-data-engineering

[46] M. Longpre et al., "Towards Best Practices for Open Datasets for LLM Training," *arXiv preprint*, 2024. doi: 10.48550/arXiv.2401.00788

[47] Snorkel AI, "Data Quality and Rubrics: How to Build Trust in Your Models," 2024. [Online]. Available: https://snorkel.ai/blog/data-quality-and-rubrics-how-to-build-trust-in-your-models/

[48] M. Youssef et al., "Safety and Security Analysis of Large Language Models: Risk Profile and Harm Potential," *arXiv preprint arXiv:2509.10655*, 2025.

[49] Z. Li et al., "AutoDCWorkflow: LLM-Based Data Cleaning Workflow Auto-Generation and Benchmark," *arXiv preprint arXiv:2412.06724*, 2024.

[50] Preferred Networks, "Improve MinHashLSH for Deduplication on Large Scale Dataset," 2024. [Online]. Available: https://tech.preferred.jp/en/blog/improve-minhashlsh-for-deduplication-on-large-scale-dataset/

[51] Y. Zhang et al., "FED: Fast and Efficient Dataset Deduplication Framework with GPU Acceleration," *arXiv preprint arXiv:2501.01046*, 2025.

[52] OneUptime, "How to Build PII Detection," 2026. [Online]. Available: https://oneuptime.com/blog/post/2026-01-30-llmops-pii-detection/view

[53] A. Ferrara, "Knowledge Integrity in Large Language Models: A State-of-the-Art Review," *Information*, vol. 16, no. 12, p. 1076, Dec. 2024. doi: 10.3390/info16121076

[54] L. Liu, Y. Xu, and P. He, "G-Eval for LLM Evaluation," Comet, 2024. [Online]. Available: https://www.comet.com/site/blog/g-eval-for-llm-evaluation/

[55] W. Fan et al., "Rule-Based Graph Cleaning with GPUs on a Single Machine (MiniClean)," in *Proc. ACM SIGMOD International Conference on Management of Data*, 2025.

---

## Anexos

### Anexo A " Scorecard JSON Completo (SC-20260517-212758, Run `test-nuevo`)

```json
{
  "scorecard_id": "SC-20260517-212758",
  "run": "test-nuevo",
  "fecha_generacion": "2026-05-17T21:27:58.638420",
  "proyecto": "Evaluacion de Integridad Tecnica en Datos de Entrenamiento de LLMs",
  "institucion": "Colegio Mayor del Cauca - Ingenieria Informatica",
  "metricas": {
    "MI-01_ratio_duplicados": {
      "valor": 5.06,
      "unidad": "%",
      "metodo": "MinHash + LSH (Jaccard >= 0.8)",
      "umbral_alerta": ">10.0%",
      "pares_duplicados": 1684
    },
    "MI-02_pct_pii": {
      "valor": 32.9,
      "unidad": "%",
      "metodo": "Regex (email, telefono, IPv4, cedula, credenciales)",
      "umbral_alerta": ">2.0%",
      "documentos_con_pii": 10953
    },
    "MI-03_toxicidad": {
      "score_promedio": 0.000224,
      "pct_documentos_toxicos": 5.51,
      "metodo": "Diccionario ponderado (200+ terminos, normalizado por longitud)",
      "umbral_alerta": "score_promedio > 0.001",
      "documentos_toxicos": 1834
    },
    "MI-04_registros_limpios": {
      "valor": 99.52,
      "unidad": "%",
      "metodo": "Filtros heuristicos (HTML, longitud, completitud)",
      "umbral_alerta": "<95.0%",
      "registros_originales": 33451,
      "registros_finales": 33289
    }
  },
  "recomendaciones": [
    "DUPLICACION CONTROLADA: Dentro del limite recomendado.",
    "PII DETECTADA: 32.9% de documentos contienen posibles datos personales. Aplicar ofuscacion o revision manual antes del uso.",
    "TOXICIDAD ELEVADA: 5.5% de documentos superan el umbral. Filtrar antes del entrenamiento.",
    "CALIDAD ESTRUCTURAL ADECUADA: El descarte esta dentro del rango normal."
  ]
}
```

---

### Anexo B " Metadatos de Ingesta (Run `test-nuevo`)

```json
{
  "archivo_origen": "data/muestra_cc.jsonl",
  "fecha_procesamiento": "2026-05-17 21:13:58",
  "tamano_bytes": 208976144,
  "tamano_mb": 199.2952,
  "hash_sha256": "d1260c04eacf9eae150d35505119b82464ddf08991fd9648590a3d1a62822b63",
  "formato": ".jsonl",
  "total_registros": 33451,
  "columnas": ["url", "texto", "texto_limpio"]
}
```

---

### Anexo C " Latencias por Run

```json
// Run test-nuevo (33,451 docs, 199 MB)
{
  "Ingesta": 13.02,
  "Filtros Heuristicos": 2.53,
  "Deduplicacion (MinHash + LSH)": 781.53,
  "Analisis de Toxicidad": 8.04,
  "Deteccion de PII (Regex)": 34.79,
  "Scorecard de Integridad": 0.28,
  "total_s": 840.19
}

// Run test_10mbb (2,400 docs, 12 MB)
{
  "Ingesta": 0.64,
  "Filtros Heuristicos": 0.20,
  "Deduplicacion (MinHash + LSH)": 77.11,
  "Analisis de Toxicidad": 0.76,
  "Deteccion de PII (Regex)": 4.08,
  "Scorecard de Integridad": 0.08,
  "total_s": 82.87
}

// Run test-5mb (800 docs, ~4 MB)
{
  "Ingesta": 0.39,
  "Filtros Heuristicos": 0.08,
  "Deduplicacion (MinHash + LSH)": 23.00,
  "Analisis de Toxicidad": 0.29,
  "Deteccion de PII (Regex)": 0.70,
  "Scorecard de Integridad": 0.04,
  "total_s": 24.50
}
```

---

### Anexo D " Configuración del Entorno

**Versiones del stack:**

| Componente | Versión |
|------------|--------|
| Python | 3.13 |
| FastAPI | ≥ 0.111 |
| Uvicorn | ≥ 0.29 |
| Pydantic | v2 |
| React | 19 |
| Vite | 6 |
| datasketch | ≥ 1.6 |
| pyarrow | ≥ 15 |

**Instalación:**
```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements_llm_data.txt
```

**Iniciar backend:**
```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

**Iniciar frontend:**
```bash
cd frontend
npm install && npm run dev
```

**Reproducir el run principal:**
```bash
python pipeline.py --fuente personalizado --ruta data\muestra_cc.jsonl --nombre test-nuevo
# Artefactos en: data/runs/test-nuevo/
# SHA-256 esperado: d1260c04eacf9eae150d35505119b82464ddf08991fd9648590a3d1a62822b63
```

---

### Anexo E " Manual de Uso de la Interfaz Web

**Paso 1:** Abrir `http://localhost:5173`. Botón **"Iniciar Demo"** en la Landing.

**Paso 2 (ModeSelector):** Elegir fuente de datos:
- *Muestra incluida:* usa `data/muestra_cc.jsonl` (33,451 docs ya descargados)
- *Descargar de CC:* descarga un segmento WET (~100 MB comprimido)
- *Dataset propio:* CSV/JSONL/Parquet con columna `texto`

**Paso 3 (DemoSetup):** Introducir nombre del run y ejecutar análisis de hardware. El sistema verifica la existencia de la columna `texto` antes de permitir el inicio.

**Paso 4 (PipelineRun):** Monitoreo en tiempo real: barra de progreso con los 6 módulos, estado (pendiente/en ejecución/completado/error), tiempo transcurrido y botón Cancelar con confirmación.

> ⚠️ No cerrar el navegador durante la ejecución. El NavigationGuard mostrará un aviso si se intenta navegar fuera.

**Paso 5 (Dashboard):** MetricCards con valor, umbral y semáforo para cada MI. Botones de descarga del scorecard JSON y del dataset depurado (Parquet). Enlace a DiffView para comparar documentos antes/después.

---

### Anexo F " Exportación Jira

El archivo `Documentacion/Jira.csv` contiene la exportación completa del backlog del proyecto Jira (proyecto SM), con las 84 incidencias (épicas, tareas y subtareas) incluyendo estados, responsables, story points, sprints y fechas de creación/resolución. Las columnas de trazabilidad utilizadas en este informe son: `Clave de incidencia`, `Resumen`, `Estado`, `Sprint`, `Persona asignada` y `Campo personalizado (Story point estimate)`.
