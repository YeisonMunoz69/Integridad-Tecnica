import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ChevronDown } from 'lucide-react';
import NavPill from '../components/NavPill';
import { listarRuns } from '../services/pipelineService';
import './Landing.css';

function scrollToStart() {
  window.scrollTo({ top: 0, behavior: 'instant' });
}

const STEPS = [
  {
    title: 'Lectura de los textos',
    detail: 'El sistema lee el campo texto de archivos JSONL, CSV o Parquet. Guarda una huella SHA-256 del archivo para reconocer la muestra que se analizó.',
  },
  {
    title: 'Limpieza',
    detail: 'Se eliminan las etiquetas HTML y se descartan los textos vacíos, los que quedan con menos de 100 caracteres y aquellos cuyo contenido original supera el 30 % de HTML.',
  },
  {
    title: 'Similitud entre documentos',
    detail: 'MinHash y LSH permiten localizar candidatos a partir de grupos de cinco caracteres. El informe cuenta los pares cuya similitud estimada de Jaccard alcanza 0,80.',
  },
  {
    title: 'Lenguaje potencialmente ofensivo',
    detail: 'Un diccionario asigna un peso a cada término. El sistema divide la suma entre el número de palabras del documento. Una palabra puede aparecer en una cita o en un insulto. La diferencia está en el contexto.',
  },
  {
    title: 'Indicios de datos personales',
    detail: 'Se buscan patrones de correos, teléfonos, direcciones IPv4, números de cédula y credenciales en enlaces. Una coincidencia requiere revisión.',
  },
  {
    title: 'Informe de resultados',
    detail: 'El informe en JSON reúne las cuatro métricas, los umbrales de alerta y las recomendaciones. El panel permite consultar y comparar ejecuciones.',
  },
];

// data/runs/test-nuevo/scorecards/scorecard_20260517_212758.json
const SAMPLE = [
  ['33.451', 'Textos de entrada'],
  ['33.289', 'Tras la limpieza'],
  ['1.684', 'Pares similares'],
  ['10.953', 'Textos con indicios de datos personales'],
];

export default function Landing() {
  const [hasSample, setHasSample] = useState(false);

  useEffect(() => {
    listarRuns()
      .then(result => setHasSample(result.runs.some(run => run.nombre === 'test-nuevo')))
      .catch(() => setHasSample(false));
  }, []);

  return (
    <main className="integrity">
      <NavPill />
      <section className="integrity-cover" aria-labelledby="landing-title">
        <div className="integrity-intro">
          <div className="integrity-copy anim-fadeup-2">
            <p className="integrity-kicker">Auditoría de datos para LLM</p>
            <h1 id="landing-title">¿Qué hay en<br /><em>tus datos?</em></h1>
            <p className="integrity-lead">
              Antes de entrenar un modelo de lenguaje, identifica textos casi
              idénticos, posibles datos personales y expresiones que conviene
              revisar en contexto.
            </p>
            <div className="integrity-actions">
              <Link to="/modo" className="integrity-primary">Iniciar análisis <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link to="/dashboard">Ver resultados</Link>
            </div>
          </div>
          <div className="integrity-art anim-fadeup-3">
            <img src="/llm-integrity.svg" alt="Personaje que sostiene un cartel con el nombre LLM Integrity" width="650" height="680" />
          </div>
        </div>
        <div className="integrity-credit">
          <span>UNIMAYOR <span aria-hidden="true">·</span> Ingeniería Informática</span>
          <a href="#metodo">Cómo funciona <ArrowDown size={15} aria-hidden="true" /></a>
        </div>
      </section>

      <section id="metodo" className="integrity-block" aria-labelledby="method-title">
        <div>
          <p className="integrity-kicker">El método</p>
          <h2 id="method-title">Del texto <em>al informe</em></h2>
          <p>Dos páginas pueden compartir el mismo aviso legal. Una secuencia de números podría ser un teléfono o una referencia de pedido. El informe ayuda a decidir qué documentos revisar primero.</p>
          <Link onClick={scrollToStart} className="integrity-link" to="/guia">Preparar mis datos <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="integrity-steps">
          {STEPS.map(({ title, detail }, index) => (
            <details key={title}>
              <summary>
                <span aria-hidden="true">0{index + 1}</span>
                {title}
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <p>{detail}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="integrity-sample" aria-labelledby="sample-title">
        <p className="integrity-kicker">Common Crawl · 17 de mayo de 2026</p>
        <h2 id="sample-title">Una muestra <em>bajo la lupa</em></h2>
        <dl>
          {SAMPLE.map(([value, label]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <p>En la ejecución <code>test-nuevo</code>, el 32,9 % de los textos que pasaron la limpieza coincidió con al menos un patrón de datos personales. El porcentaje describe esta muestra. Hay que revisar las coincidencias para saber cuáles corresponden a una persona.</p>
        <div className="integrity-actions">
          <Link onClick={scrollToStart} to={hasSample ? '/dashboard?run=test-nuevo' : '/dashboard'} className="integrity-primary">
            {hasSample ? 'Abrir este análisis' : 'Ver resultados'} <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link onClick={scrollToStart} to="/acerca">Acerca del proyecto</Link>
        </div>
      </section>
      <footer>LLM Integrity · Institución Universitaria Colegio Mayor del Cauca · 2026</footer>
    </main>
  );
}
