import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, Mail, Phone, Globe, CreditCard, KeyRound, Copy } from 'lucide-react';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import BackButton from '../components/BackButton';
import GlassRadioGroup from '../components/GlassRadioGroup';
import MetricCard from '../components/MetricCard';
import { listarRuns, obtenerRun, urlScorecardDescarga, urlDatasetDescarga, obtenerMetricasDetalle, obtenerEjemplosEliminados } from '../services/pipelineService';

function calcStatus(metrica, valor) {
  const umbrales = {
    mi_01: 5, mi_02: 2, mi_03: 5, mi_04: 90,
  };
  if (metrica === 'mi_04') return valor >= umbrales.mi_04 ? 'ok' : valor >= 70 ? 'warn' : 'danger';
  const u = umbrales[metrica];
  return valor <= u ? 'ok' : valor <= u * 3 ? 'warn' : 'danger';
}

function RunCompare({ run1, run2 }) {
  if (!run1 || !run2) return null;
  const sc1 = run1.scorecard, sc2 = run2.scorecard;
  const metricas = [
    { key: 'mi_01_duplicados', label: 'Duplicados %', campo: 'mi_01' },
    { key: 'mi_02_pii',        label: 'PII %',         campo: 'mi_02' },
    { key: 'mi_04_limpios',    label: 'Limpios %',     campo: 'mi_04' },
  ];
  return (
    <div className="card" style={{ marginTop: '2rem' }}>
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.25rem' }}>
        Comparación de runs
      </h3>
      <table className="run-table">
        <thead>
          <tr>
            <th>Métrica</th>
            <th>{run1.nombre}</th>
            <th>{run2.nombre}</th>
            <th>Δ</th>
          </tr>
        </thead>
        <tbody>
          {metricas.map(({ key, label }) => {
            const v1 = sc1?.[key]?.valor;
            const v2 = sc2?.[key]?.valor;
            const delta = v1 != null && v2 != null ? (v2 - v1).toFixed(2) : '—';
            const deltaColor = parseFloat(delta) > 0 ? 'var(--danger)' : 'var(--ok)';
            return (
              <tr key={key}>
                <td>{label}</td>
                <td>{v1?.toFixed(2) ?? '—'}%</td>
                <td>{v2?.toFixed(2) ?? '—'}%</td>
                <td style={{ color: deltaColor, fontWeight: 400 }}>
                  {delta !== '—' ? `${parseFloat(delta) >= 0 ? '+' : ''}${delta}%` : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const runParam = params.get('run');

  const [runs, setRuns]               = useState([]);
  const [runActivo, setRunActivo]     = useState(null);
  const [runCompare, setRunCompare]   = useState(null);
  const [loading, setLoading]         = useState(true);
  const [detalle, setDetalle]         = useState(null);
  const [ejemplos, setEjemplos]       = useState(null);
  const [showEjemplos, setShowEjemplos] = useState(false);

  /** Carga el detalle completo de un run (scorecard + latencias incluidas) */
  function cargarRun(runBasico) {
    setRunActivo(runBasico);   // muestra el nombre de inmediato
    setRunCompare(null);
    obtenerRun(runBasico.nombre)
      .then(runCompleto => setRunActivo(runCompleto))
      .catch(() => {});        // fallback: se queda con los datos básicos de lista
  }

  useEffect(() => {
    listarRuns().then(r => {
      const lista = r?.runs ?? [];
      setRuns(lista);
      const inicial = runParam ? lista.find(x => x.nombre === runParam) : lista[0];
      if (inicial) cargarRun(inicial);
      setLoading(false);
    }).catch(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runParam]);

  useEffect(() => {
    if (!runActivo) return;
    setDetalle(null);
    setEjemplos(null);
    setShowEjemplos(false);
    obtenerMetricasDetalle(runActivo.nombre)
      .then(setDetalle)
      .catch(() => setDetalle(null));
    obtenerEjemplosEliminados(runActivo.nombre)
      .then(setEjemplos)
      .catch(() => setEjemplos(null));
  }, [runActivo?.nombre]);

  const sc = runActivo?.scorecard;

  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>

        <BackButton to="/" label="Inicio" />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '2.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '0.75rem' }}>Dashboard</div>
            <h1 className="section-title anim-fadeup-2">
              Resultados de <em>integridad</em>
            </h1>
          </div>
          <AnimatedGlowButton variant="primary" className="anim-fadeup-2" onClick={() => navigate('/modo')}>
            + Nuevo análisis
          </AnimatedGlowButton>
        </div>

        {loading && (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-dim)' }}>
            <div className="spinner" style={{ margin: '0 auto 1rem' }} />
            Cargando runs...
          </div>
        )}

        {!loading && runs.length === 0 && (
          <div className="card" style={{ textAlign: 'center', padding: '4rem' }}>
            <p style={{ color: 'var(--text-dim)', marginBottom: '1.5rem' }}>
              Aún no hay runs ejecutados.
            </p>
            <AnimatedGlowButton variant="primary" onClick={() => navigate('/modo')}>
              Iniciar primer análisis →
            </AnimatedGlowButton>
          </div>
        )}

        {!loading && runs.length > 0 && (
          <>
            <div style={{ marginBottom: '2rem' }}>
              <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '0.65rem' }}>
                {runs.length > 1 ? 'Selecciona un "run" para ver sus métricas' : 'Run activo'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <GlassRadioGroup
                  name="run-select"
                  items={runs.map(r => ({ id: r.nombre, label: r.nombre }))}
                  value={runActivo?.nombre ?? ''}
                  onChange={(id) => {
                    if (id === runActivo?.nombre) {
                      setRunActivo(null);
                      setRunCompare(null);
                    } else {
                      const r = runs.find(x => x.nombre === id);
                      if (r) cargarRun(r);
                    }
                  }}
                />
                {runActivo && !runActivo.scorecard && (
                  <span className="spinner" style={{ width: 14, height: 14, borderWidth: 1.5 }} />
                )}
              </div>
            </div>

            {/* Métricas MI-01 a MI-04 */}
            {sc && (
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '1rem', marginBottom: '2rem',
              }}>
                <MetricCard
                  label="MI-01 · Duplicados"
                  value={sc.mi_01_duplicados?.valor}
                  unit="%" status={calcStatus('mi_01', sc.mi_01_duplicados?.valor)}
                  detail={sc.mi_01_duplicados?.umbral_alerta}
                />
                <MetricCard
                  label="MI-02 · PII Detectada"
                  value={sc.mi_02_pii?.valor}
                  unit="%" status={calcStatus('mi_02', sc.mi_02_pii?.valor)}
                  detail={sc.mi_02_pii?.umbral_alerta}
                />
                <MetricCard
                  label="MI-03 · Toxicidad"
                  value={sc.mi_03_toxicidad?.score_promedio}
                  unit="" status={calcStatus('mi_03', (sc.mi_03_toxicidad?.pct_documentos_toxicos ?? 0))}
                  detail={`${sc.mi_03_toxicidad?.pct_documentos_toxicos?.toFixed(1) ?? '—'}% documentos tóxicos`}
                />
                <MetricCard
                  label="MI-04 · Registros Limpios"
                  value={sc.mi_04_limpios?.valor}
                  unit="%" status={calcStatus('mi_04', sc.mi_04_limpios?.valor)}
                  detail={`${sc.mi_04_limpios?.registros_originales ?? '—'} → ${sc.mi_04_limpios?.registros_finales ?? '—'} docs`}
                />
              </div>
            )}

            {/* Desglose PII */}
            {detalle && (
              <div className="card" style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.5rem' }}>
                  Desglose PII
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem' }}>

                  {/* Categorías PII */}
                  {detalle.pii && (
                    <div>
                      <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '0.9rem' }}>
                        Categorías detectadas
                      </div>
                      {[
                        { label: 'Emails',        val: detalle.pii.email,        Icon: Mail },
                        { label: 'Teléfonos',     val: detalle.pii.telefono,     Icon: Phone },
                        { label: 'IPv4',           val: detalle.pii.ipv4,         Icon: Globe },
                        { label: 'Cédulas',        val: detalle.pii.cedula,       Icon: CreditCard },
                        { label: 'Credenciales',   val: detalle.pii.credenciales, Icon: KeyRound },
                      ].map(({ label, val, Icon }) => (
                        <div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.45rem 0', borderBottom: '0.5px solid var(--border)' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                            <Icon size={13} strokeWidth={1.5} />
                            {label}
                          </span>
                          <span style={{
                            fontSize: '0.78rem',
                            color: val > 0 ? 'var(--danger)' : 'var(--text-faint)',
                            fontFamily: val > 0 ? 'var(--font-display)' : undefined,
                          }}>
                            {val > 0 ? val : '—'}
                          </span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.6rem', marginTop: '0.2rem' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Total docs con PII</span>
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: detalle.pii.total > 0 ? 'var(--danger)' : 'var(--ok)' }}>
                          {detalle.pii.total}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Toxicidad distribución */}
                  {detalle.toxicidad && (
                    <div>
                      <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '0.9rem' }}>
                        Distribución de toxicidad
                      </div>
                      {[
                        { label: 'Limpios (score = 0)',      val: detalle.toxicidad.distribucion.limpio,   color: 'var(--ok)' },
                        { label: 'Leve (0–0.001)',           val: detalle.toxicidad.distribucion.leve,     color: 'var(--warn)' },
                        { label: 'Moderado (0.001–0.01)',    val: detalle.toxicidad.distribucion.moderado, color: 'var(--warn)' },
                        { label: 'Alto (≥ 0.01)',            val: detalle.toxicidad.distribucion.alto,     color: 'var(--danger)' },
                      ].map(({ label, val, color }) => {
                        const total = Object.values(detalle.toxicidad.distribucion).reduce((a, b) => a + b, 0);
                        const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                        return (
                          <div key={label} style={{ marginBottom: '0.65rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{label}</span>
                              <span style={{ fontSize: '0.75rem', color }}>{val} <span style={{ color: 'var(--text-faint)', fontSize: '0.68rem' }}>({pct}%)</span></span>
                            </div>
                            <div className="progress-track" style={{ height: 3 }}>
                              <div className="progress-fill done" style={{ width: `${pct}%`, background: color, opacity: 0.8 }} />
                            </div>
                          </div>
                        );
                      })}
                      <div style={{ paddingTop: '0.4rem', borderTop: '0.5px solid var(--border)' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-faint)' }}>
                          Score promedio: <strong style={{ color: 'var(--text-dim)' }}>{detalle.toxicidad.score_promedio.toFixed(6)}</strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Pares duplicados */}
                  {detalle.duplicados && detalle.duplicados.total_pares > 0 && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.9rem' }}>
                        <Copy size={13} strokeWidth={1.5} style={{ color: 'var(--text-faint)' }} />
                        <span style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)' }}>
                          Pares cuasi-duplicados ({detalle.duplicados.total_pares})
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: 180, overflowY: 'auto' }}>
                        {detalle.duplicados.pares.map((p, i) => (
                          <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                            <span style={{ fontFamily: 'var(--font-display)', color: 'var(--text-faint)', minWidth: 16 }}>#{i + 1}</span>
                            <span>Doc {p.doc_a} ↔ Doc {p.doc_b}</span>
                            <span style={{ marginLeft: 'auto', color: p.jaccard >= 1 ? 'var(--danger)' : 'var(--warn)', fontFamily: 'var(--font-display)' }}>
                              J={p.jaccard.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              </div>
            )}

            {/* Ejemplos de documentos eliminados */}
            {ejemplos && ejemplos.total_removidos > 0 && (
              <div className="card" style={{ marginBottom: '2rem' }}>
                <button
                  onClick={() => setShowEjemplos(s => !s)}
                  style={{
                    width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: 0, color: 'var(--text)',
                  }}
                >
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, margin: 0 }}>
                    Documentos eliminados
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: '0.75rem', color: 'var(--text-faint)', fontWeight: 400, marginLeft: '0.75rem' }}>
                      {ejemplos.total_removidos} en total
                    </span>
                  </h3>
                  <span style={{ color: 'var(--text-faint)', fontSize: '0.75rem', transition: 'transform 0.2s', display: 'inline-block', transform: showEjemplos ? 'rotate(180deg)' : 'none' }}>
                    ▼
                  </span>
                </button>

                {showEjemplos && (
                  <div style={{ marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {ejemplos.docs.map((doc) => {
                      const razonColor = { heuristica: 'idle', pii: 'danger', toxicidad: 'warn', duplicado: 'idle' };
                      return (
                        <div key={doc.idx} style={{
                          background: 'rgba(239,68,68,0.04)',
                          border: '0.5px solid rgba(239,68,68,0.2)',
                          borderRadius: 'var(--radius-card)',
                          padding: '0.9rem 1.1rem',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-faint)', fontFamily: 'monospace', wordBreak: 'break-all', flex: 1 }}>
                              {doc.url.length > 80 ? doc.url.slice(0, 80) + '…' : doc.url}
                            </span>
                            <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                              {doc.razones.map(r => (
                                <span key={r} className={`badge ${razonColor[r] ?? 'idle'}`}>{r}</span>
                              ))}
                            </div>
                          </div>
                          {doc.texto_original && (
                            <p style={{
                              fontSize: '0.75rem', color: 'var(--text-dim)', lineHeight: 1.6,
                              margin: 0, display: '-webkit-box', WebkitLineClamp: 3,
                              WebkitBoxOrient: 'vertical', overflow: 'hidden',
                            }}>
                              {doc.texto_original.slice(0, 300)}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {ejemplos.total_removidos > 5 && (
                      <div style={{ textAlign: 'center', paddingTop: '0.25rem' }}>
                        <AnimatedGlowButton variant="ghost" onClick={() => navigate(`/diff/${runActivo.nombre}?filtro=eliminados`)}>
                          Ver todos los eliminados en Diff →
                        </AnimatedGlowButton>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Antes / Después */}
            {sc && (
              <div className="card" style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.25rem' }}>
                  Antes y después del pipeline
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '1.5rem', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '0.75rem' }}>
                      Dataset original
                    </div>
                    {[
                      { l: 'Documentos', v: sc.mi_04_limpios?.registros_originales },
                      { l: 'Con PII',    v: `~${((sc.mi_02_pii?.valor ?? 0) * (sc.mi_04_limpios?.registros_originales ?? 0) / 100).toFixed(0)} docs` },
                      { l: 'Duplicados', v: `~${((sc.mi_01_duplicados?.valor ?? 0) * (sc.mi_04_limpios?.registros_originales ?? 0) / 100).toFixed(0)} pares` },
                    ].map(({ l, v }) => (
                      <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '0.5px solid var(--border)' }}>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>{l}</span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text)' }}>{v ?? '—'}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: '1.5rem', color: 'var(--text-faint)' }}>→</div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)' }}>
                        Después del pipeline
                      </span>
                      <AnimatedGlowButton
                        variant="ghost"
                        onClick={() => window.open(urlScorecardDescarga(runActivo.nombre), '_blank')}
                      >
                        ↓ Scorecard
                      </AnimatedGlowButton>
                      <AnimatedGlowButton
                        variant="ghost"
                        onClick={() => window.open(urlDatasetDescarga(runActivo.nombre), '_blank')}
                      >
                        ↓ Dataset limpio
                      </AnimatedGlowButton>
                    </div>
                    {[
                      { l: 'Documentos limpios', v: sc.mi_04_limpios?.registros_finales },
                      { l: 'Con PII marcada',    v: `${sc.mi_02_pii?.documentos_con_pii ?? '—'} docs` },
                      { l: 'Tóxicos detectados', v: `${sc.mi_03_toxicidad?.documentos_toxicos ?? '—'} docs` },
                    ].map(({ l, v }) => (
                      <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '0.5px solid var(--border)' }}>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>{l}</span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--ok)' }}>{v ?? '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* CTA: Ver diff completo */}
            {sc && (
              <div style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'flex-end' }}>
                <AnimatedGlowButton
                  variant="ghost"
                  onClick={() => navigate(`/diff/${runActivo.nombre}`)}
                >
                  Ver diff completo (antes / después) →
                </AnimatedGlowButton>
              </div>
            )}

            {/* Recomendaciones */}
            {sc?.recomendaciones?.length > 0 && (
              <div className="card" style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.25rem' }}>
                  Recomendaciones automáticas
                </h3>
                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {sc.recomendaciones.map((r, i) => {
                    const isAlerta = r.startsWith('ALTA') || r.startsWith('PII') || r.startsWith('TOXIC') || r.startsWith('BAJA');
                    return (
                      <li key={i} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                        <span style={{ color: isAlerta ? 'var(--danger)' : 'var(--ok)', flexShrink: 0, marginTop: '0.1rem', display: 'flex' }}>
                          {isAlerta ? <AlertTriangle size={14} strokeWidth={1.75} /> : <Check size={14} strokeWidth={2} />}
                        </span>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-dim)', lineHeight: 1.6 }}>{r}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Latencias */}
            {runActivo?.latencias && (
              <div className="card" style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.25rem' }}>
                  Latencias por módulo
                </h3>
                {Object.entries(runActivo.latencias.latencias ?? {}).map(([mod, dur]) => (
                  <div key={mod} style={{ marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>{mod}</span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text)' }}>{dur}s</span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill done"
                        style={{ width: `${Math.min(100, (dur / (runActivo.latencias.total_s || 1)) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
                <div style={{ borderTop: '0.5px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Total</span>
                  <span style={{ fontSize: '0.85rem', fontFamily: 'var(--font-display)' }}>{runActivo.latencias.total_s}s</span>
                </div>
              </div>
            )}

            {/* Comparación de runs */}
            {runs.length >= 2 && (
              <div style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    Comparar con:
                  </span>
                  <GlassRadioGroup
                    name="run-compare"
                    items={runs.filter(r => r.nombre !== runActivo?.nombre).map(r => ({ id: r.nombre, label: r.nombre }))}
                    value={runCompare?.nombre ?? ''}
                    onChange={(id) => {
                      if (id === runCompare?.nombre) {
                        setRunCompare(null);
                      } else {
                        setRunCompare(runs.find(x => x.nombre === id) ?? null);
                      }
                    }}
                  />
                </div>
                <RunCompare run1={runActivo} run2={runCompare} />
              </div>
            )}

            {/* Historial de todos los runs */}
            <div className="card">
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 400, marginBottom: '1.25rem' }}>
                Historial de runs
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="run-table">
                  <thead>
                    <tr>
                      <th>Run</th>
                      <th>Estado</th>
                      <th>Docs</th>
                      <th>MI-01 Dup</th>
                      <th>MI-02 PII</th>
                      <th>MI-04 Limpios</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map(r => (
                      <tr key={r.nombre} style={{ cursor: 'pointer' }} onClick={() => { if (runActivo?.nombre !== r.nombre) cargarRun(r); }}>
                        <td>{r.nombre}</td>
                        <td><span className={`badge ${r.estado === 'completado' ? 'ok' : r.estado === 'fallido' ? 'danger' : 'idle'}`}>{r.estado}</span></td>
                        <td>{r.total_documentos ?? '—'}</td>
                        <td>{r.scorecard?.mi_01_duplicados?.valor?.toFixed(1) ?? '—'}%</td>
                        <td>{r.scorecard?.mi_02_pii?.valor?.toFixed(1) ?? '—'}%</td>
                        <td>{r.scorecard?.mi_04_limpios?.valor?.toFixed(1) ?? '—'}%</td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <AnimatedGlowButton
                              variant="ghost"
                              onClick={e => { e.stopPropagation(); window.open(urlScorecardDescarga(r.nombre), '_blank'); }}
                            >
                              ↓ JSON
                            </AnimatedGlowButton>
                            <AnimatedGlowButton
                              variant="ghost"
                              onClick={e => { e.stopPropagation(); navigate(`/diff/${r.nombre}`); }}
                            >
                              Diff
                            </AnimatedGlowButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
