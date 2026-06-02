import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, FolderOpen, BarChart3 } from 'lucide-react';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import BackButton from '../components/BackButton';
import { listarRuns } from '../services/pipelineService';

export default function ModeSelector() {
  const navigate = useNavigate();
  const [runCount, setRunCount] = useState(null);

  useEffect(() => {
    listarRuns().then(r => setRunCount(r?.runs?.length ?? 0)).catch(() => {});
  }, []);

  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>

        <BackButton to="/" label="Inicio" />

        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '1.25rem' }}>
            Selecciona tu fuente de datos
          </div>
          <h1 className="section-title anim-fadeup-2">
            ¿Cómo quieres <em>empezar</em>?
          </h1>
        </div>

        <div className="anim-fadeup-3" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '1.25rem',
        }}>

          {/* DEMO Common Crawl */}
          <div className="card card-hover" style={{ cursor: 'pointer' }}
            onClick={() => navigate('/demo')}>
            <div style={{ marginBottom: '1.25rem', color: 'rgba(255,255,255,0.55)' }}>
              <Globe size={30} strokeWidth={1} />
            </div>
            <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Demo</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 400, marginBottom: '0.75rem' }}>
              Common Crawl
            </h2>
            <p style={{ color: 'var(--text-dim)', fontSize: '0.83rem', lineHeight: 1.65, marginBottom: '1.5rem' }}>
              Descarga una muestra real de páginas web rastreadas. Aprende cómo el pipeline
              detecta PII, duplicados y contenido tóxico en datos reales de internet.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {['~33K docs', 'Español + inglés', 'CC-MAIN-2024-10'].map(t => (
                <span key={t} className="badge idle">{t}</span>
              ))}
            </div>
            <AnimatedGlowButton variant="primary" fullWidth onClick={() => navigate('/demo')}>
              Explorar demo →
            </AnimatedGlowButton>
          </div>

          {/* MI DATASET */}
          <div className="card card-hover" style={{ cursor: 'pointer' }}
            onClick={() => navigate('/guia')}>
            <div style={{ marginBottom: '1.25rem', color: 'rgba(255,255,255,0.55)' }}>
              <FolderOpen size={30} strokeWidth={1} />
            </div>
            <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Propio</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 400, marginBottom: '0.75rem' }}>
              Mi Dataset
            </h2>
            <p style={{ color: 'var(--text-dim)', fontSize: '0.83rem', lineHeight: 1.65, marginBottom: '1.5rem' }}>
              Usa tu propio conjunto de datos. El pipeline soporta JSONL, CSV y Parquet.
              El archivo permanece en tu equipo — solo se indica la ruta.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {['JSONL', 'CSV', 'Parquet'].map(t => (
                <span key={t} className="badge idle">{t}</span>
              ))}
            </div>
            <AnimatedGlowButton variant="ghost" fullWidth onClick={() => navigate('/guia')}>
              Ver guía de formatos →
            </AnimatedGlowButton>
          </div>

          {/* VER RESULTADOS */}
          <div className="card card-hover" style={{ cursor: 'pointer' }}
            onClick={() => navigate('/dashboard')}>
            <div style={{ marginBottom: '1.25rem', color: 'rgba(255,255,255,0.55)' }}>
              <BarChart3 size={30} strokeWidth={1} />
            </div>
            <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Historial</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 400, marginBottom: '0.75rem' }}>
              Ver resultados
            </h2>
            <p style={{ color: 'var(--text-dim)', fontSize: '0.83rem', lineHeight: 1.65, marginBottom: '1.5rem' }}>
              Consulta los scorecards de ejecuciones anteriores, compara runs y
              descarga los reportes generados.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {['Scorecards', 'Comparación', 'Exportar'].map(t => (
                <span key={t} className="badge idle">{t}</span>
              ))}
              {runCount !== null && runCount > 0 && (
                <span className="badge ok">{runCount} run{runCount !== 1 ? 's' : ''}</span>
              )}
              {runCount === 0 && (
                <span className="badge idle">Sin runs aún</span>
              )}
            </div>
            <AnimatedGlowButton variant="ghost" fullWidth onClick={() => navigate('/dashboard')}>
              Ir al dashboard →
            </AnimatedGlowButton>
          </div>

        </div>
      </div>
    </div>
  );
}
