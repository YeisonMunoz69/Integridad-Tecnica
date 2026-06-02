import { useEffect, useState } from 'react';
import { ArrowLeft, Cpu, HardDrive, Monitor, CheckCircle } from 'lucide-react';
import AnimatedGlowButton from './AnimatedGlowButton';

const OPCIONES = [
  { id: 'pequena', label: 'Pequeña', mb: 50,  docs: '5–8 000', tiempo: '~1–2 min', rango: '5–50 MB' },
  { id: 'media',   label: 'Media',   mb: 100, docs: '~16 000', tiempo: '~5 min' },
  { id: 'grande',  label: 'Grande',  mb: 200, docs: '~33 000', tiempo: '~15 min' },
];

function MetricRow({ icon: Icon, label, value, sub, delay, visible }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '1rem',
      padding: '0.85rem 0',
      borderBottom: '0.5px solid rgba(255,255,255,0.07)',
      opacity: visible ? 1 : 0,
      transform: visible ? 'translateY(0)' : 'translateY(10px)',
      transition: `opacity 0.5s ease ${delay}ms, transform 0.5s ease ${delay}ms`,
    }}>
      <span style={{ color: 'rgba(255,255,255,0.35)', flexShrink: 0 }}>
        <Icon size={18} strokeWidth={1.2} />
      </span>
      <span style={{ flex: 1, fontSize: '0.80rem', color: 'var(--text-dim)' }}>{label}</span>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', color: 'var(--text)', lineHeight: 1 }}>
          {value}
        </div>
        {sub && <div style={{ fontSize: '0.62rem', color: 'var(--text-faint)', marginTop: '0.15rem' }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function HardwareAnalysisModal({ sysInfo, onContinuar, onVolver }) {
  const [fase, setFase] = useState(0);

  useEffect(() => {
    if (!sysInfo) return;
    const t1 = setTimeout(() => setFase(1), 400);
    const t2 = setTimeout(() => setFase(2), 950);
    const t3 = setTimeout(() => setFase(3), 1450);
    const t4 = setTimeout(() => setFase(4), 2100);
    const t5 = setTimeout(() => setFase(5), 3100);
    return () => [t1, t2, t3, t4, t5].forEach(clearTimeout);
  }, [sysInfo]);

  // Determine recommended option
  const ramDisp = sysInfo?.ram_disponible_gb ?? 0;
  const recomMaxMb = sysInfo?.recomendacion_max_mb ?? 50;
  const recomendada = [...OPCIONES].reverse().find(o => o.mb <= recomMaxMb) ?? OPCIONES[0];
  const ramPct = sysInfo?.ram_total_gb
    ? Math.round((ramDisp / sysInfo.ram_total_gb) * 100)
    : null;
  const ramUsoEstimadoPct = sysInfo?.ram_disponible_gb
    ? Math.round(((recomendada.mb * 5) / (sysInfo.ram_disponible_gb * 1024)) * 100)
    : null;

  const cargando = !sysInfo || fase === 0;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 500,
      background: 'rgba(6,6,10,0.97)',
      backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '2rem',
      animation: 'fadeIn 0.3s ease',
    }}>
      {/* Botón volver — top-left */}
      {onVolver && (
        <button
          onClick={onVolver}
          style={{
            position: 'absolute', top: '1.5rem', left: '1.75rem',
            background: 'rgba(255,255,255,0.04)',
            border: '0.5px solid rgba(255,255,255,0.10)',
            borderRadius: 100,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            color: 'var(--text-dim)',
            fontSize: '0.70rem',
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            padding: '0.40rem 0.85rem 0.40rem 0.65rem',
            transition: 'background 0.2s, border-color 0.2s, color 0.2s',
            zIndex: 10,
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.22)';
            e.currentTarget.style.color = 'var(--text)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.10)';
            e.currentTarget.style.color = 'var(--text-dim)';
          }}
        >
          <ArrowLeft size={12} strokeWidth={2} />
          Volver
        </button>
      )}

      <div style={{ maxWidth: 520, width: '100%' }}>

        {/* Eyebrow */}
        <div className="eyebrow" style={{ marginBottom: '1.5rem', justifyContent: 'center' }}>
          Demo · Common Crawl
        </div>

        {/* Título / spinner */}
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          {cargando ? (
            <>
              <div className="spinner" style={{ margin: '0 auto 1.25rem', width: 28, height: 28, borderWidth: 2 }} />
              <p style={{ fontSize: '0.85rem', color: 'var(--text-dim)' }}>
                Analizando tu hardware...
              </p>
            </>
          ) : (
            <h2 style={{
              fontFamily: 'var(--font-display)', fontSize: 'clamp(1.5rem, 4vw, 2rem)',
              fontWeight: 400, lineHeight: 1.1,
              opacity: fase >= 1 ? 1 : 0,
              transform: fase >= 1 ? 'none' : 'translateY(8px)',
              transition: 'opacity 0.5s ease, transform 0.5s ease',
            }}>
              Hardware <em>detectado</em>
            </h2>
          )}
        </div>

        {/* Métricas */}
        {!cargando && (
          <div className="card" style={{ marginBottom: '1.25rem', padding: '0.25rem 1.5rem' }}>
            <MetricRow
              icon={HardDrive}
              label="RAM disponible"
              value={`${ramDisp} GB`}
              sub={ramPct != null ? `${ramPct}% del total (${sysInfo.ram_total_gb} GB)` : undefined}
              delay={0}
              visible={fase >= 1}
            />
            <MetricRow
              icon={Cpu}
              label="CPU (núcleos físicos)"
              value={sysInfo?.cpu_cores ?? '—'}
              delay={80}
              visible={fase >= 2}
            />
            <MetricRow
              icon={Monitor}
              label="Sistema operativo"
              value={sysInfo?.os ?? '—'}
              delay={0}
              visible={fase >= 3}
            />
          </div>
        )}

        {/* Recomendación */}
        {!cargando && (
          <div style={{
            opacity: fase >= 4 ? 1 : 0,
            transform: fase >= 4 ? 'translateY(0)' : 'translateY(12px)',
            transition: 'opacity 0.6s ease, transform 0.6s ease',
            marginBottom: '1.5rem',
          }}>
            <div style={{
              background: 'rgba(34,197,94,0.07)',
              border: '0.5px solid rgba(34,197,94,0.25)',
              borderRadius: 'var(--radius-card)',
              padding: '1.25rem 1.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <CheckCircle size={16} strokeWidth={1.5} style={{ color: 'var(--ok)', flexShrink: 0 }} />
                <span style={{ fontSize: '0.60rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ok)' }}>
                  Recomendación para tu equipo
                </span>
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-dim)', lineHeight: 1.7, marginBottom: '0.6rem' }}>
                Con <strong style={{ color: 'var(--text)' }}>{ramDisp} GB</strong> de RAM disponible,
                te recomendamos la muestra{' '}
                <strong style={{ color: 'var(--text)' }}>{recomendada.label}</strong>{' '}
                ({recomendada.rango ?? `${recomendada.mb} MB`} · {recomendada.docs} documentos · {recomendada.tiempo}).
              </p>
              {ramUsoEstimadoPct != null && (
                <p style={{ fontSize: '0.75rem', color: 'var(--text-faint)', lineHeight: 1.6 }}>
                  Usará aproximadamente <strong style={{ color: 'var(--text-dim)' }}>{recomendada.mb * 5} MB de RAM</strong>{' '}
                  durante el procesamiento —{' '}
                  <span style={{ color: ramUsoEstimadoPct < 30 ? 'var(--ok)' : 'var(--warn)' }}>
                    {ramUsoEstimadoPct}% de tu RAM disponible
                  </span>.
                </p>
              )}
            </div>
          </div>
        )}

        {/* CTA */}
        <div style={{
          opacity: fase >= 5 ? 1 : 0,
          transform: fase >= 5 ? 'translateY(0)' : 'translateY(8px)',
          transition: 'opacity 0.5s ease, transform 0.5s ease',
        }}>
          <AnimatedGlowButton variant="primary" fullWidth onClick={() => onContinuar(recomendada.id)}>
            Entendido — Configurar análisis →
          </AnimatedGlowButton>
        </div>

      </div>
    </div>
  );
}
