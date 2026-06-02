import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import NavPill from '../components/NavPill';
import { listarRuns } from '../services/pipelineService';
import useIntersectionFade from '../hooks/useIntersectionFade';

/* Pasos del pipeline para las cards */
const PIPELINE_STEPS = [
  { n: '01', title: 'Ingesta', sub: 'Multi-formato', desc: 'Carga JSONL, CSV o Parquet y lo convierte al formato columnar estándar con metadatos SHA-256.' },
  { n: '02', title: 'Limpieza', sub: 'Filtros heurísticos', desc: 'Elimina HTML residual, textos vacíos, registros fuera de rango y duplicados exactos.' },
  { n: '03', title: 'Deduplicación', sub: 'MinHash + LSH', desc: 'Detecta cuasi-duplicados semánticos. Umbral Jaccard ≥ 0.8 configurable.' },
  { n: '04', title: 'Toxicidad', sub: 'Dict. ponderado', desc: 'Score 0–1 por documento. Diccionario de 200+ términos normalizado por longitud.' },
  { n: '05', title: 'Detección PII', sub: 'Regex por categoría', desc: 'Identifica emails, teléfonos, IPv4, cédulas y credenciales expuestas.' },
  { n: '06', title: 'Scorecard', sub: 'MI-01 a MI-04', desc: 'JSON estructurado con alertas y recomendaciones accionables por umbral.' },
];

/* Métricas del run real ejecutado */
const STATS = [
  { value: '33,289', label: 'Docs procesados', sub: 'post-limpieza' },
  { value: '32.9%', label: 'Documentos con PII', sub: 'emails · teléfonos · IPv4' },
  { value: '5.06%', label: 'Cuasi-duplicados', sub: 'Jaccard ≥ 0.8' },
  { value: '~13 min', label: 'Tiempo total', sub: 'hardware estándar' },
];

export default function Landing() {
  const navigate = useNavigate();
  const [runsCount, setRunsCount] = useState(0);
  const [stepOpen, setStepOpen] = useState(null);

  const [refProblema,  visProblema]  = useIntersectionFade(0.12);
  const [refPipeline,  visPipeline]  = useIntersectionFade(0.08);
  const [refStats,     visStats]     = useIntersectionFade(0.12);
  const [refCta,       visCta]       = useIntersectionFade(0.15);

  useEffect(() => {
    listarRuns().then(r => setRunsCount(r?.total ?? 0)).catch(() => { });
  }, []);

  return (
    <div>

      {/* ═══════════════════════════════════════════════════════
          HERO — Video scroll-sync (cinematic-llm-frontend skill)
      ═══════════════════════════════════════════════════════ */}
      <section style={{
        position: 'relative',
        width: '100%',
        height: '100vh',
        minHeight: 640,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'hidden',
      }}>
        {/* El fondo lo provee el div fixed global en App.jsx */}

        {/* Nav píldora — solo en hero */}
        <NavPill />

        {/* Contenido central */}
        <div style={{
          position: 'relative', zIndex: 20,
          flex: 1, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          textAlign: 'center',
          padding: '0 1.5rem 5rem',
          gap: '1.75rem',
          marginTop: '1rem',
        }}>
          <div className="eyebrow anim-fadeup-2">
            ✦ &nbsp; Colegio Mayor del Cauca · Ingeniería Informática · 2026
          </div>

          <h1 className="display-title anim-fadeup-3">
            Datos que <em>alimentan</em><br />
            modelos que razonan.
          </h1>

          <p className="anim-fadeup-4" style={{
            color: 'rgba(255,255,255,0.58)',
            maxWidth: 520, fontSize: '1rem', lineHeight: 1.7,
          }}>
            Pipeline de auditoría para datos de entrenamiento de LLMs —
            detecta duplicados semánticos, PII y toxicidad antes de que lleguen al modelo.
          </p>

          {runsCount > 0 && (
            <div className="eyebrow anim-fadeup-4" style={{ fontSize: '0.62rem' }}>
              {runsCount} run{runsCount > 1 ? 's' : ''} ejecutado{runsCount > 1 ? 's' : ''}
            </div>
          )}

          <div className="anim-fadeup-5" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <AnimatedGlowButton variant="cta" onClick={() => navigate('/modo')}>
              Iniciar análisis →
            </AnimatedGlowButton>
            <AnimatedGlowButton variant="ghost" onClick={() => navigate('/dashboard')}>
              Ver resultados
            </AnimatedGlowButton>
          </div>
        </div>

        {/* Separador hero → contenido */}
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          height: 160, zIndex: 10, pointerEvents: 'none',
        }} />

        {/* Indicador de scroll */}
        <div style={{
          position: 'absolute', bottom: '2.5rem', left: '50%',
          transform: 'translateX(-50%)', zIndex: 20,
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem',
        }}>
          <span style={{ fontSize: '0.58rem', letterSpacing: '0.15em', color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase' }}>
            scroll
          </span>
          <div style={{
            width: 1, height: 40,
            background: 'linear-gradient(to bottom, rgba(255,255,255,0.4), transparent)',
            animation: 'fadeUp 1.5s ease infinite alternate',
          }} />
        </div>
      </section>
      <div className="divider" />
      {/* ═══════════════════════════════════════════════════════
          EL PROBLEMA
      ═══════════════════════════════════════════════════════ */}
      <section className="page-section" style={{ textAlign: 'center' }}>
        <div ref={refProblema} className={`parallax-inner fade-section${visProblema ? ' in-view' : ''}`}>
          <div className="eyebrow" style={{ marginBottom: '1.5rem' }}>El problema</div>
          <h2 className="section-title" style={{ marginBottom: '1.5rem', maxWidth: 680, margin: '0 auto 1.5rem' }}>
            Los LLMs aprenden de <em>todo</em>.<br />Incluso de lo que no deberían.
          </h2>
          <p style={{
            color: 'var(--text-dim)', maxWidth: 620, margin: '0 auto',
            lineHeight: 1.8, fontSize: '0.92rem',
          }}>
            Common Crawl — la fuente de datos más usada para pre-entrenar modelos como GPT, Llama y Mistral —
            contiene{' '}
            <strong style={{ color: 'var(--text)' }}>~32.9% de páginas con PII real</strong>:{' '}
            emails, teléfonos, contraseñas y cédulas. Sin auditoría, llegan directamente al modelo
            y pueden reproducirse en sus respuestas.
          </p>
        </div>
      </section>

      <div className="divider" />

      {/* ═══════════════════════════════════════════════════════
          CÓMO FUNCIONA — 6 módulos
      ═══════════════════════════════════════════════════════ */}
      <section className="page-section">
        <div
          ref={refPipeline}
          className={`parallax-inner fade-section${visPipeline ? ' in-view' : ''}`}
          style={{ textAlign: 'center', marginBottom: '3.5rem' }}
        >
          <div className="eyebrow" style={{ marginBottom: '1.25rem' }}>Cómo funciona</div>
          <h2 className="section-title">
            6 módulos. <em>Un scorecard.</em>
          </h2>
          <p style={{ color: 'var(--text-dim)', marginTop: '0.75rem', fontSize: '0.875rem' }}>
            Haz click en cualquier módulo para ver los detalles técnicos.
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '1rem',
        }}>
          {PIPELINE_STEPS.map((step, i) => (
            <div
              key={i}
              className="card card-hover"
              style={{ cursor: 'pointer', position: 'relative' }}
              onClick={() => setStepOpen(stepOpen === i ? null : i)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                <span style={{
                  fontFamily: 'var(--font-display)', fontSize: '2.2rem',
                  color: 'rgba(255,255,255,0.12)', lineHeight: 1, userSelect: 'none',
                }}>
                  {step.n}
                </span>
                <span style={{
                  fontSize: '0.75rem', color: stepOpen === i ? 'var(--text)' : 'var(--text-faint)',
                  transition: 'color 0.2s',
                }}>
                  {stepOpen === i ? '↑' : '↓'}
                </span>
              </div>

              <h3 style={{
                fontFamily: 'var(--font-display)', fontSize: '1.25rem',
                fontWeight: 400, marginBottom: '0.3rem',
              }}>
                {step.title}
              </h3>
              <span className="badge idle" style={{ marginBottom: '0.5rem' }}>{step.sub}</span>

              {stepOpen === i && (
                <p style={{
                  color: 'var(--text-dim)', fontSize: '0.82rem',
                  lineHeight: 1.65, marginTop: '0.75rem',
                  animation: 'fadeUp 0.25s ease',
                }}>
                  {step.desc}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* CTA inline */}
        <div style={{ textAlign: 'center', marginTop: '2.5rem' }}>
          <AnimatedGlowButton variant="cta" onClick={() => navigate('/modo')}>
            Ejecutar el pipeline →
          </AnimatedGlowButton>
        </div>
      </section>

      <div className="divider" />

      {/* ═══════════════════════════════════════════════════════
          DATOS REALES — Estadísticas del run sobre CC
      ═══════════════════════════════════════════════════════ */}
      <section className="page-section" style={{ textAlign: 'center' }}>
        <div ref={refStats} className={`parallax-inner fade-section${visStats ? ' in-view' : ''}`}>
        <div className="eyebrow" style={{ marginBottom: '1.5rem' }}>Evidencia real</div>
        <h2 className="section-title" style={{ marginBottom: '3rem' }}>
          Resultados sobre <em>33,451</em> páginas reales.
        </h2>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1px',
          background: 'var(--border)',
          border: '0.5px solid var(--border)',
          borderRadius: 'var(--radius-card)',
          overflow: 'hidden',
          maxWidth: 860, margin: '0 auto',
        }}>
          {STATS.map(({ value, label, sub }) => (
            <div key={label} style={{
              background: 'var(--bg)',
              padding: '2.5rem 1.5rem',
              textAlign: 'center',
            }}>
              <div style={{
                fontFamily: 'var(--font-display)', fontSize: '2.4rem',
                fontWeight: 400, marginBottom: '0.4rem', lineHeight: 1,
              }}>
                {value}
              </div>
              <div style={{
                fontSize: '0.60rem', letterSpacing: '0.14em',
                textTransform: 'uppercase', color: 'var(--text-dim)',
                marginBottom: '0.25rem',
              }}>
                {label}
              </div>
              <div style={{ fontSize: '0.70rem', color: 'var(--text-faint)' }}>{sub}</div>
            </div>
          ))}
        </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════
          CTA FINAL
      ═══════════════════════════════════════════════════════ */}
      <section style={{
        textAlign: 'center',
        padding: '6rem 2rem 7rem',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Glow sutil de fondo */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'radial-gradient(ellipse 80% 60% at 50% 50%, rgba(30,35,55,0.25) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />
        <div
          ref={refCta}
          className={`fade-section${visCta ? ' in-view' : ''}`}
          style={{ position: 'relative', zIndex: 1 }}
        >
          <div className="eyebrow" style={{ marginBottom: '1.5rem' }}>
            Empieza ahora
          </div>
          <h2 className="section-title" style={{ marginBottom: '2rem' }}>
            ¿Listo para <em>auditar</em> tus datos?
          </h2>
          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <AnimatedGlowButton variant="primary" onClick={() => navigate('/modo')}>
              Iniciar análisis →
            </AnimatedGlowButton>
            <AnimatedGlowButton variant="ghost" onClick={() => navigate('/guia')}>
              Subir mi dataset
            </AnimatedGlowButton>
            <AnimatedGlowButton variant="ghost" onClick={() => navigate('/acerca')}>
              Acerca del proyecto
            </AnimatedGlowButton>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{
        borderTop: '0.5px solid var(--border)',
        padding: '2rem', textAlign: 'center',
        color: 'var(--text-faint)', fontSize: '0.70rem',
        letterSpacing: '0.10em', textTransform: 'uppercase',
      }}>
        Integridad-Tecnica-LLMs &nbsp;·&nbsp; Colegio Mayor del Cauca &nbsp;·&nbsp; 2026
      </footer>
    </div>
  );
}
