import BackButton from '../components/BackButton';

export default function About() {
  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 6rem' }}>
      <div style={{ maxWidth: 740, margin: '0 auto' }}>

        <BackButton to="/" label="Inicio" />

        <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '1.25rem' }}>
          Acerca del proyecto
        </div>
        <h1 className="section-title anim-fadeup-2" style={{ marginBottom: '2rem' }}>
          LLM <em>Integrity</em>
        </h1>

        <div className="card anim-fadeup-3" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Contexto académico</div>
          <p style={{ color: 'var(--text-dim)', fontSize: '0.875rem', lineHeight: 1.75 }}>
            En Ingeniería Informática de la Institución Universitaria Colegio Mayor del Cauca
            estudiamos cómo revisar los textos que se usan para entrenar modelos de lenguaje.
            En 2026 construimos esta aplicación para buscar similitudes, indicios de datos
            personales y expresiones que requieren una lectura en contexto.
          </p>
        </div>

        <div className="card anim-fadeup-3" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '0.75rem' }}>Hallazgo principal</div>
          <p style={{ color: 'var(--text-dim)', fontSize: '0.875rem', lineHeight: 1.75 }}>
            De los 33.451 textos de Common Crawl (CC-MAIN-2024-10), 33.289 pasaron los filtros.
            En la ejecución <code>test-nuevo</code>, <strong style={{ color: 'var(--text)' }}>10.953 textos
            (32,9 %)</strong> coincidieron con al menos un patrón de datos personales.
            Un número de pedido, por ejemplo, puede parecer un teléfono.
          </p>
        </div>

        <div className="card anim-fadeup-4" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '1rem' }}>Tecnologías</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            {[
              { cat: 'Pipeline', items: ['Python 3.11+', 'pandas', 'datasketch (MinHash LSH)', 'pyarrow (Parquet)'] },
              { cat: 'Backend',  items: ['FastAPI', 'uvicorn', 'pydantic-settings', 'WebSockets'] },
              { cat: 'Frontend', items: ['React 19', 'Vite 8', 'React Router DOM', 'CSS vanilla'] },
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
          <div className="eyebrow" style={{ marginBottom: '1rem' }}>Probar la muestra de 54 textos</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {[
              '# 1. Desde la raíz del repositorio, en un entorno virtual activo',
              'python -m pip install -r requirements_llm_data.txt',
              'python pipeline.py --fuente personalizado --ruta data/muestra.jsonl --nombre ejemplo-54',
              '# 2. Iniciar la API',
              'python -m pip install fastapi uvicorn pydantic-settings python-multipart psutil',
              'python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000',
              '# 3. En otra terminal, desde la raíz',
              'cd frontend',
              'npm ci',
              'npm run dev -- --port 5173 --strictPort',
            ].map((l, i) => (
              <div key={i} className="code-block" style={{ overflowX: 'auto', padding: '0.5rem 1rem' }}>{l}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
