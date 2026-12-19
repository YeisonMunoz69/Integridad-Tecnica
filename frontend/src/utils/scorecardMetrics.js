// Los estados y las recomendaciones los calcula la API para cada indicador.
export function scorecardMetrics(sc) {
  if (!sc) return [];
  return [
    ['MI-01', 'Pares por 100 textos', sc.mi_01_duplicados, 2],
    ['MI-02', 'Indicios de PII', sc.mi_02_pii, 2],
    ['MI-03', 'Toxicidad media', sc.mi_03_toxicidad, 6],
    ['MI-04', 'Textos conservados', sc.mi_04_limpios, 2],
  ].map(([id, label, metric, precision]) => ({
    id, label,
    value: metric?.valor == null ? '—' : metric.valor.toFixed(precision) + (metric.unidad ?? ''),
    threshold: metric?.umbral_alerta?.replace('score_promedio', 'media'),
    status: { ok: 'ok', alerta: 'danger' }[metric?.estado] ?? 'warn',
    message: metric?.recomendacion,
  }));
}
