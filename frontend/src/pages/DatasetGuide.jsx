import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Table2, Database, CheckCircle, XCircle, Upload } from 'lucide-react';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import BackButton from '../components/BackButton';
import ConfirmDialog from '../components/ConfirmDialog';
import { validarArchivo, subirDataset } from '../services/pipelineService';

const FORMATOS = [
  {
    id: 'jsonl', label: 'JSONL', Icon: FileText,
    desc: 'Un objeto JSON por línea. Formato más flexible y recomendado.',
    ejemplo: '{"texto": "Contenido del documento...", "url": "https://ejemplo.com/pagina"}',
    req: ['texto (obligatorio)', 'url (opcional — para trazabilidad)'],
  },
  {
    id: 'csv', label: 'CSV', Icon: Table2,
    desc: 'Archivo de valores separados por comas o punto y coma.',
    ejemplo: 'texto,url\n"Contenido del documento...","https://ejemplo.com"',
    req: ['columna texto (obligatorio)', 'columna url (opcional)', 'delimitador: , o ;'],
  },
  {
    id: 'parquet', label: 'Parquet', Icon: Database,
    desc: 'Formato columnar de Apache. Más rápido para datasets grandes.',
    ejemplo: '# Desde pandas:\ndf.to_parquet("mi_dataset.parquet")\n# Columna requerida: "texto"',
    req: ['columna texto (obligatorio)', 'columna url (opcional)'],
  },
];

export default function DatasetGuide() {
  const navigate = useNavigate();
  const [formatoActivo, setFormatoActivo] = useState('jsonl');
  const [ruta, setRuta]               = useState('');
  const [nombre, setNombre]           = useState('mi_dataset');
  const [validando, setValidando]     = useState(false);
  const [validacion, setValidacion]   = useState(null); // { ok, mensaje, registros }
  const [dialog, setDialog]           = useState(false);
  const fileInputRef = useRef();

  const formatoSelec = FORMATOS.find(f => f.id === formatoActivo);

  async function handleValidar() {
    if (!ruta.trim()) return;
    setValidando(true);
    setValidacion(null);
    try {
      const res = await validarArchivo(ruta.trim());
      setValidacion(res);
    } catch (e) {
      setValidacion({ ok: false, mensaje: e.message, registros: null });
    } finally {
      setValidando(false);
    }
  }

  function handleLanzar() {
    setDialog(false);
    const params = new URLSearchParams({ fuente: 'personalizado' });
    if (ruta.trim()) params.set('ruta', ruta.trim());
    navigate(`/pipeline/${nombre.trim() || 'mi_dataset'}?${params}`);
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setValidando(true);
    setValidacion(null);
    setRuta(file.name);
    try {
      const res = await subirDataset(file);
      setValidacion(res);
      if (res.ruta_guardada) setRuta(res.ruta_guardada);
    } catch (err) {
      setValidacion({ ok: false, mensaje: err.message, registros: null });
    } finally {
      setValidando(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 780, margin: '0 auto' }}>

        <BackButton to="/modo" label="Fuente de datos" />

        <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '1.25rem' }}>
          Mi dataset · Guía de formatos
        </div>
        <h1 className="section-title anim-fadeup-2" style={{ marginBottom: '0.75rem' }}>
          Usa tus <em>propios datos</em>
        </h1>
        <p className="anim-fadeup-2" style={{ color: 'var(--text-dim)', lineHeight: 1.65, fontSize: '0.875rem', marginBottom: '3rem' }}>
          El pipeline acepta tres formatos. El archivo permanece en tu equipo —
          solo necesitas indicar la ruta. La columna <code style={{ color: 'var(--text)' }}>texto</code> es obligatoria.
        </p>

        <div className="anim-fadeup-3" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          {FORMATOS.map(f => (
            <AnimatedGlowButton
              key={f.id}
              variant={formatoActivo === f.id ? 'cta' : 'ghost'}
              onClick={() => setFormatoActivo(f.id)}
            >
              <f.Icon size={15} strokeWidth={1.5} /> {f.label}
            </AnimatedGlowButton>
          ))}
        </div>

        {/* Descripción del formato */}
        {formatoSelec && (
          <div className="card anim-fadeup-3" style={{ marginBottom: '2rem' }}>
            <p style={{ color: 'var(--text-dim)', fontSize: '0.85rem', marginBottom: '1rem' }}>
              {formatoSelec.desc}
            </p>
            <div style={{ marginBottom: '1rem' }}>
              <span style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', display: 'block', marginBottom: '0.4rem' }}>
                Requisitos
              </span>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {formatoSelec.req.map(r => (
                  <li key={r} style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                    ✦ {r}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <span style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', display: 'block', marginBottom: '0.4rem' }}>
                Ejemplo
              </span>
              <div className="code-block">{formatoSelec.ejemplo}</div>
            </div>
          </div>
        )}

        {/* Input de ruta + botón explorar */}
        <div className="anim-fadeup-4" style={{ marginBottom: '1rem' }}>
          <label style={{ fontSize: '0.72rem', letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-dim)', display: 'block', marginBottom: '0.5rem' }}>
            Ruta del archivo
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              className="input-field"
              value={ruta}
              onChange={e => { setRuta(e.target.value); setValidacion(null); }}
              placeholder="C:\Users\...\mi_dataset.jsonl  o  data/mi_dataset.csv"
            />
            <AnimatedGlowButton variant="ghost" disabled={validando} onClick={() => fileInputRef.current?.click()}>
              {validando ? 'Subiendo...' : 'Explorar'}
            </AnimatedGlowButton>
            <input
              type="file"
              ref={fileInputRef}
              accept=".jsonl,.csv,.parquet"
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />
          </div>
          <div style={{ fontSize: '0.70rem', color: 'var(--text-faint)', marginTop: '0.4rem' }}>
            Al usar "Explorar" el archivo se sube al servidor para validarlo. También puedes ingresar una ruta absoluta manualmente.
          </div>
        </div>

        <AnimatedGlowButton
          variant="ghost"
          style={{ marginBottom: '1.5rem' }}
          onClick={handleValidar}
          disabled={!ruta.trim() || validando}
        >
          {validando ? 'Validando...' : '→ Validar archivo'}
        </AnimatedGlowButton>

        {/* Resultado de validación */}
        {validacion && (
          <div className="card" style={{
            marginBottom: '1.5rem',
            borderColor: validacion.ok ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)',
            background: validacion.ok ? 'var(--ok-bg)' : 'var(--danger-bg)',
          }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', minWidth: 0 }}>
              <span style={{ display: 'flex', flexShrink: 0, color: validacion.ok ? 'var(--ok)' : 'var(--danger)' }}>
                {validacion.ok ? <CheckCircle size={18} strokeWidth={1.5} /> : <XCircle size={18} strokeWidth={1.5} />}
              </span>
              <div style={{ minWidth: 0, overflow: 'hidden' }}>
                <div style={{ fontSize: '0.83rem', color: validacion.ok ? 'var(--ok)' : 'var(--danger)', marginBottom: '0.25rem' }}>
                  {validacion.ok ? 'Archivo válido' : 'Archivo inválido'}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{validacion.mensaje}</div>
                {validacion.registros && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.3rem' }}>
                    {validacion.registros} registros detectados
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Nombre del run */}
        {validacion?.ok && (
          <div style={{ marginBottom: '2rem', animation: 'fadeUp 0.3s ease' }}>
            <label style={{ fontSize: '0.72rem', letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-dim)', display: 'block', marginBottom: '0.5rem' }}>
              Nombre del run
            </label>
            <input
              className="input-field"
              value={nombre}
              onChange={e => setNombre(e.target.value.replace(/[^a-zA-Z0-9_\-]/g, '_'))}
              placeholder="mi_dataset_v1"
              maxLength={60}
            />
          </div>
        )}

        <AnimatedGlowButton
          variant="primary"
          fullWidth
          onClick={() => setDialog(true)}
          disabled={!validacion?.ok}
        >
          Analizar mi dataset →
        </AnimatedGlowButton>
      </div>

      {dialog && (
        <ConfirmDialog
          title="¿Iniciar el análisis?"
          body={`Se ejecutará el pipeline completo sobre "${ruta}". El proceso tomará varios minutos dependiendo del tamaño del archivo. Los resultados se guardarán en data/runs/${nombre}/.`}
          confirmLabel="Sí, analizar"
          cancelLabel="Cancelar"
          onConfirm={handleLanzar}
          onCancel={() => setDialog(false)}
        />
      )}
    </div>
  );
}
