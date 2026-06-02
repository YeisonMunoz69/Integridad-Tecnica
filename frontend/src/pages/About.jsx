import { useNavigate } from 'react-router-dom';
import BackButton from '../components/BackButton';

export default function About() {
  const navigate = useNavigate();
  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 6rem' }}>
      <div style={{ maxWidth: 740, margin: '0 auto' }}>

        <BackButton to="/" label="Inicio" />

        <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '1.25rem' }}>
          Acerca del proyecto
        </div>
        <h1 className="section-title anim-fadeup-2" style={{ marginBottom: '2rem' }}>
          Integridad-<em>Tecnica</em>-LLMs
        </h1>

        <div className="card anim-fadeup-3" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Contexto académico</div>
          <p style={{ color: 'var(--text-dim)', fontSize: '0.875rem', lineHeight: 1.75 }}>
            Proyecto de grado — Ingeniería Informática, Colegio Mayor del Cauca, 2026.
            Aborda la problemática de la calidad de los datos de entrenamiento para Modelos de Lenguaje Grande (LLMs).
            El pipeline automatiza la detección de duplicados semánticos, Información Personal Identificable (PII) y
            contenido tóxico en cualquier corpus textual.
          </p>
        </div>

        <div className="card anim-fadeup-3" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Hallazgo principal</div>
          <p style={{ color: 'var(--text-dim)', fontSize: '0.875rem', lineHeight: 1.75 }}>
            Al ejecutar el pipeline sobre <strong style={{ color: 'var(--text)' }}>33,451 páginas reales de Common Crawl</strong> (CC-MAIN-2024-10),
            se detectó que el <strong style={{ color: 'var(--danger)' }}>32.9% de los documentos contiene PII real</strong>:
            emails, teléfonos, IPv4 y credenciales expuestas. Esto corrobora la necesidad de pipelines de auditoría
            antes del entrenamiento de cualquier LLM.
          </p>
        </div>

        <div className="card anim-fadeup-4" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '1rem' }}>Stack tecnológico</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            {[
              { cat: 'Pipeline', items: ['Python 3.11', 'pandas', 'datasketch (MinHash LSH)', 'pyarrow (Parquet)'] },
              { cat: 'Backend',  items: ['FastAPI', 'uvicorn', 'pydantic-settings', 'WebSockets'] },
              { cat: 'Frontend', items: ['React 18', 'Vite 6', 'React Router DOM', 'CSS vanilla'] },
              { cat: 'Datos',    items: ['Common Crawl WET', 'CC-MAIN-2024-10', 'JSONL · CSV · Parquet'] },
            ].map(({ cat, items }) => (
              <div key={cat}>
                <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>{cat}</div>
                {items.map(i => (
                  <div key={i} style={{ fontSize: '0.78rem', color: 'var(--text-dim)', padding: '0.2rem 0' }}>✦ {i}</div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="card anim-fadeup-4">
          <div className="eyebrow" style={{ marginBottom: '1rem' }}>Reproducir el experimento</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {[
              '# 1. Clonar el repositorio',
              'git clone https://github.com/YeisonMunoz69/Integridad-Tecnica.git',
              '# 2. Instalar dependencias',
              'pip install -r requirements_llm_data.txt',
              '# 3. Ejecutar el pipeline con la muestra incluida',
              'python pipeline.py --fuente incluida --nombre mi_primer_run',
              '# 4. Iniciar el backend',
              'python -m uvicorn backend.app.main:app --reload',
              '# 5. Iniciar el frontend',
              'cd frontend && npm install && npm run dev',
            ].map((l, i) => (
              <div key={i} className="code-block" style={{ padding: '0.5rem 1rem' }}>{l}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
