/**
 * pipelineService.js — Todas las llamadas HTTP al pipeline.
 * REGLA: Los componentes NUNCA llaman fetch() directamente.
 */

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, options);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? `HTTP ${res.status}`);
  }
  return res.json();
}

/** Ejecutar el pipeline con un run nombrado */
export async function ejecutarPipeline({ nombre, fuente, ruta_dataset, tamano_mb }) {
  return request('/api/pipeline/ejecutar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre, fuente, ruta_dataset, tamano_mb }),
  });
}

/** Listar todos los runs disponibles */
export async function listarRuns() {
  return request('/api/pipeline/runs');
}

/** Obtener detalle de un run */
export async function obtenerRun(nombre) {
  return request(`/api/pipeline/runs/${nombre}`);
}

/** URL de descarga del scorecard JSON de un run */
export function urlScorecardDescarga(nombre) {
  return `${BASE}/api/pipeline/runs/${nombre}/scorecard/download`;
}

/** URL de descarga del dataset depurado (parquet) de un run */
export function urlDatasetDescarga(nombre) {
  return `${BASE}/api/pipeline/runs/${nombre}/dataset/download`;
}

/** Obtener los primeros documentos eliminados de un run (para preview) */
export async function obtenerEjemplosEliminados(nombre) {
  return request(`/api/metrics/diff/${nombre}?filtro=eliminados&per_page=5&page=1`);
}

/** Verificar si el archivo WET ya está descargado (con info de archivos) */
export async function checkDescargaExistente() {
  return request('/api/pipeline/check-download');
}

/** Eliminar archivos descargados de Common Crawl */
export async function eliminarDescargas() {
  return request('/api/pipeline/downloads', { method: 'DELETE' });
}

/** Validar un archivo de dataset por ruta absoluta en el servidor */
export async function validarArchivo(ruta) {
  return request('/api/pipeline/validate-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ruta }),
  });
}

/**
 * Subir un archivo de dataset al servidor para validarlo.
 * El backend lo guarda en data/uploads/ y devuelve la ruta_guardada
 * que el pipeline puede usar directamente.
 */
export async function subirDataset(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${BASE}/api/pipeline/upload-dataset`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? `HTTP ${res.status}`);
  }
  return res.json();
}

/** Obtener métricas detalladas (PII breakdown, duplicados, toxicidad) */
export async function obtenerMetricasDetalle(nombre) {
  return request(`/api/metrics/detail/${nombre}`);
}

/** Cancelar un pipeline en ejecución */
export async function cancelarPipeline(nombre) {
  return request(`/api/pipeline/cancelar/${nombre}`, { method: 'POST' });
}

/**
 * Abrir conexión WebSocket para el progreso en tiempo real de un run.
 * El backend recibe fuente y ruta como query params, inicia el pipeline
 * y emite eventos JSON line-by-line.
 *
 * @param {string} nombre - Nombre del run
 * @param {string} fuente - 'incluida' | 'descargar' | 'personalizado'
 * @param {string|null} ruta - Ruta al dataset (solo si fuente='personalizado')
 * @param {(event: object) => void} onMessage - Callback por evento de módulo
 * @param {() => void} onDone - Callback cuando el pipeline termina
 * @param {(err: string) => void} onError - Callback de error
 * @returns {WebSocket}
 */
export function conectarWebSocketProgreso(nombre, fuente, ruta, onMessage, onDone, onError) {
  const wsBase = BASE.replace('http', 'ws');
  const params = new URLSearchParams({ fuente: fuente ?? 'incluida' });
  if (ruta) params.set('ruta', ruta);
  const ws = new WebSocket(`${wsBase}/ws/pipeline/${nombre}?${params}`);

  ws.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.tipo === 'fin') { onDone(); ws.close(); }
      else { onMessage(data); }
    } catch { /* ignorar mensajes no-JSON */ }
  };

  ws.onerror = () => onError('Error de conexión WebSocket');
  ws.onclose = (e) => { if (!e.wasClean) onError('Conexión perdida'); };
  return ws;
}
