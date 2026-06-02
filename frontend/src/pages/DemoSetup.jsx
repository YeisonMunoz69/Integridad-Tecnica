import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Monitor, TriangleAlert, Trash2 } from 'lucide-react';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import BackButton from '../components/BackButton';
import ConfirmDialog from '../components/ConfirmDialog';
import HardwareAnalysisModal from '../components/HardwareAnalysisModal';
import { checkDescargaExistente, ejecutarPipeline, eliminarDescargas } from '../services/pipelineService';
import { obtenerInfoSistema } from '../services/systemService';

const OPCIONES_TAMANO = [
  { id: 'pequena',   label: 'Pequeña',       mb: null, docs: null,       tiempoBase: null, dynamic: true },
  { id: 'media',     label: 'Media',          mb: 100, docs: '~16,000', tiempoBase: 5  },
  { id: 'grande',    label: 'Grande',         mb: 200, docs: '~33,000', tiempoBase: 15 },
  { id: 'existente', label: 'Ya descargada',  mb: 0,   docs: '?',       tiempoBase: 0  },
];

/** Tiempo estimado ajustado por CPU cores (en minutos). */
function calcTiempoEstimado(mb, cpuCores) {
  if (!mb || mb === 0) return 'inmediato';
  const base = mb / 25;
  const factor = cpuCores >= 8 ? 0.6 : cpuCores >= 4 ? 1.0 : 1.6;
  const mins = Math.max(1, Math.round(base * factor));
  return `~${mins} min`;
}

function calcDocsEstimados(mb) {
  return `~${Math.round(mb * 160).toLocaleString()}`;
}

/** Devuelve el id de la opción óptima según RAM disponible */
function calcRecomendada(ramGb) {
  if (!ramGb) return 'pequena';
  // Regla: usar hasta el 6-8% de la RAM disponible (en MB)
  const maxMb = ramGb * 1024 * 0.07;
  if (maxMb >= 200) return 'grande';
  if (maxMb >= 100) return 'media';
  return 'pequena';
}

export default function DemoSetup() {
  const navigate = useNavigate();
  const [sysInfo, setSysInfo]             = useState(null);
  const [opcion, setOpcion]               = useState('pequena');
  const [tamanoMb, setTamanoMb]           = useState(50);
  const [nombre, setNombre]               = useState(`cc_${new Date().toISOString().slice(0,10).replace(/-/g,'')}`);
  const [yaDescargado, setYaDesc]         = useState(false);
  const [descargaInfo, setDescargaInfo]   = useState(null);
  const [dialogRam, setDialogRam]         = useState(false);
  const [dialogConfirm, setDialogConfirm] = useState(false);
  const [dialogEliminar, setDialogEliminar] = useState(false);
  const [eliminando, setEliminando]       = useState(false);
  const [showHardwareModal, setShowHardwareModal] = useState(true);

  // id de la opción recomendada — se actualiza cuando llega sysInfo o cuando
  // el modal cierra y pasa su cálculo de vuelta
  const [opcionRecomendada, setOpcionRecomendada] = useState('pequena');

  useEffect(() => {
    obtenerInfoSistema().then(setSysInfo).catch(() => setSysInfo({}));
    checkDescargaExistente().then(r => {
      setYaDesc(r?.existe ?? false);
      setDescargaInfo(r);
    }).catch(() => {});
  }, []);

  const ramDisponible      = sysInfo?.ram_disponible_gb;
  const opcionSeleccionada = OPCIONES_TAMANO.find(o => o.id === opcion);
  const mbEfectivo         = opcion === 'pequena' ? tamanoMb : (opcionSeleccionada?.mb ?? 0);
  const excedeLimite       = ramDisponible && mbEfectivo > ramDisponible * 500;

  const lanzandoRef = useRef(false); // evita doble POST por StrictMode
  const [iniciando, setIniciando] = useState(false);
  const [errorInicio, setErrorInicio] = useState(null);

  function handleLanzar() {
    if (excedeLimite) { setDialogRam(true); }
    else              { setDialogConfirm(true); }
  }

  async function iniciarRun() {
    if (lanzandoRef.current) return; // guard anti-doble-click / StrictMode
    lanzandoRef.current = true;
    setDialogConfirm(false);
    setIniciando(true);
    setErrorInicio(null);
    const fuente = opcion === 'existente' ? 'incluida' : 'descargar';
    const runName = nombre.trim() || 'run_demo';
    const tamano = opcion === 'existente' ? null : (opcion === 'pequena' ? tamanoMb : opcionSeleccionada?.mb);
    try {
      const res = await ejecutarPipeline({ nombre: runName, fuente, ruta_dataset: null, tamano_mb: tamano });
      const runNormalizado = res.run ?? runName;
      navigate(`/pipeline/${runNormalizado}?fuente=${fuente}`);
    } catch (err) {
      setErrorInicio(err.message ?? 'Error al iniciar el pipeline');
      lanzandoRef.current = false; // solo resetear en error (en éxito ya navegamos)
    } finally {
      setIniciando(false);
    }
  }

  return (
    <>
      {showHardwareModal && (
        <HardwareAnalysisModal
          sysInfo={sysInfo}
          onVolver={() => navigate('/modo')}
          onContinuar={(opcionId) => {
            // El modal calcula la recomendación y la pasa como argumento
            setOpcion(opcionId);
            setOpcionRecomendada(opcionId);
            setShowHardwareModal(false);
          }}
        />
      )}

    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 680, margin: '0 auto' }}>

        <BackButton to="/modo" label="Fuente de datos" />

        {/* Header */}
        <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '1.25rem' }}>
          Demo · Common Crawl
        </div>
        <h1 className="section-title anim-fadeup-2" style={{ marginBottom: '0.75rem' }}>
          Elige cuánto <em>descargar</em>
        </h1>
        <p className="anim-fadeup-2" style={{ color: 'var(--text-dim)', fontSize: '0.875rem', lineHeight: 1.65, marginBottom: '2.5rem' }}>
          El pipeline descargará un fragmento real de Common Crawl (CC-MAIN-2024-10).
          Texto ya extraído de páginas web reales — sin HTML.
        </p>

        {/* Info RAM */}
        {ramDisponible && (
          <div className="card anim-fadeup-2" style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <Monitor size={20} strokeWidth={1.5} style={{ color: 'rgba(255,255,255,0.55)' }} />
              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text)' }}>
                  Tu equipo tiene <strong>{ramDisponible} GB</strong> de RAM disponible
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                  Recomendamos no superar {Math.floor(ramDisponible * 0.4 * 1024)} MB de muestra
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Selector de tamaño */}
        <div className="anim-fadeup-3" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2rem' }}>
          {OPCIONES_TAMANO.filter(o => o.id !== 'existente' || yaDescargado).map(op => {
            const opMb = op.dynamic ? tamanoMb : op.mb;
            const excede = ramDisponible && opMb > ramDisponible * 500 && op.id !== 'existente';
            const isSelected = opcion === op.id;
            return (
              <label
                key={op.id}
                className="card"
                style={{
                  cursor: excede ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: op.dynamic && isSelected ? 'flex-start' : 'center', gap: '1rem',
                  padding: '1rem 1.25rem',
                  border: isSelected
                    ? '0.5px solid rgba(255,255,255,0.4)'
                    : excede ? '0.5px solid rgba(239,68,68,0.3)' : undefined,
                  opacity: excede ? 0.5 : 1,
                  transition: 'border-color 0.2s',
                }}
              >
                <input
                  type="radio" name="tamano" value={op.id}
                  checked={isSelected}
                  disabled={excede}
                  onChange={() => !excede && setOpcion(op.id)}
                  style={{ accentColor: 'white', marginTop: op.dynamic && isSelected ? '0.25rem' : 0 }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                    <span style={{ fontWeight: 400 }}>{op.label}</span>
                    {op.id === opcionRecomendada && <span className="badge ok">Recomendado</span>}
                    {excede && <span className="badge danger">Excede RAM disponible</span>}
                    {op.id === 'existente' && <span className="badge idle">Ya en disco</span>}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                    {op.id === 'existente'
                      ? `muestra_cc.jsonl · ${descargaInfo?.tamano_total_mb ?? '?'} MB en disco · inmediato`
                      : `${opMb} MB · ${op.dynamic ? calcDocsEstimados(opMb) : op.docs} documentos · ${calcTiempoEstimado(opMb, sysInfo?.cpu_cores)}`}
                    {sysInfo?.cpu_cores && op.id !== 'existente' && (
                      <span style={{ color: 'var(--text-faint)', marginLeft: '0.4rem' }}>
                        ({sysInfo.cpu_cores} núcleos)
                      </span>
                    )}
                  </div>
                  {/* Info de archivos + botón eliminar para "Ya descargada" */}
                  {op.id === 'existente' && descargaInfo?.archivos?.length > 0 && (
                    <div style={{ marginTop: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-faint)' }}>
                        {descargaInfo.archivos.map(a => `${a.nombre} (${a.tamano_mb} MB)`).join(' + ')}
                      </div>
                      <button
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDialogEliminar(true); }}
                        style={{
                          background: 'rgba(239,68,68,0.08)',
                          border: '0.5px solid rgba(239,68,68,0.25)',
                          borderRadius: 'var(--radius-pill)',
                          padding: '0.2rem 0.6rem',
                          fontSize: '0.62rem',
                          color: 'var(--danger)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          transition: 'background 0.2s',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(239,68,68,0.15)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'rgba(239,68,68,0.08)'}
                      >
                        <Trash2 size={10} strokeWidth={1.5} />
                        Eliminar descarga
                      </button>
                    </div>
                  )}
                  {/* Slider dinámico para Pequeña */}
                  {op.dynamic && isSelected && (
                    <div style={{ marginTop: '0.85rem' }} onClick={e => e.stopPropagation()}>
                      <input
                        type="range"
                        className="range-slider"
                        min={5} max={50} step={5}
                        value={tamanoMb}
                        onChange={e => setTamanoMb(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: 'var(--text-faint)', marginTop: '0.25rem' }}>
                        <span>5 MB</span>
                        <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>{tamanoMb} MB</span>
                        <span>50 MB</span>
                      </div>
                    </div>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        {/* Nombre del run */}
        <div className="anim-fadeup-3" style={{ marginBottom: '2rem' }}>
          <label style={{ fontSize: '0.72rem', letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-dim)', display: 'block', marginBottom: '0.5rem' }}>
            Nombre del run
          </label>
          <input
            className="input-field"
            value={nombre}
            onChange={e => setNombre(e.target.value.replace(/[^a-zA-Z0-9_\-]/g, '_'))}
            placeholder="cc_20240516"
            maxLength={60}
          />
          <div style={{ fontSize: '0.70rem', color: 'var(--text-faint)', marginTop: '0.4rem' }}>
            Los resultados se guardarán en <code style={{ color: 'var(--text-dim)' }}>data/runs/{nombre || '...'}/</code>
          </div>
        </div>

        {/* Advertencia si excede límite y aun así lo quiere lanzar */}
        {excedeLimite && (
          <div className="card" style={{ borderColor: 'rgba(239,68,68,0.4)', background: 'var(--danger-bg)', marginBottom: '1.5rem' }}>
            <p style={{ fontSize: '0.82rem', color: 'rgba(239,68,68,0.9)', lineHeight: 1.6, display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              <TriangleAlert size={14} style={{ flexShrink: 0, marginTop: '0.18rem' }} />
              <span><strong>Límite de RAM superado.</strong> Esta muestra requiere aproximadamente {mbEfectivo * 5} MB de RAM durante el procesamiento.
              Tu equipo tiene {ramDisponible} GB disponible. Selecciona una muestra más pequeña para evitar bloqueos del sistema.</span>
            </p>
          </div>
        )}

        {errorInicio && (
          <div style={{ marginBottom: '1rem', padding: '0.75rem 1rem', background: 'rgba(239,68,68,0.1)', borderRadius: 8, border: '0.5px solid rgba(239,68,68,0.3)', fontSize: '0.8rem', color: 'rgba(239,68,68,0.9)' }}>
            {errorInicio}
          </div>
        )}
        <AnimatedGlowButton
          variant="primary"
          fullWidth
          disabled={iniciando}
          onClick={handleLanzar}
        >
          {iniciando ? 'Iniciando pipeline...' : 'Descargar y analizar →'}
        </AnimatedGlowButton>
      </div>

      {/* Dialog 1: Advertencia de RAM (si excede límite) */}
      {dialogRam && (
        <ConfirmDialog
          title="RAM insuficiente"
          body={`Esta muestra de ${mbEfectivo} MB puede requerir hasta ${mbEfectivo * 5} MB de RAM durante el procesamiento. Tu equipo tiene ${ramDisponible} GB disponibles. El proceso puede ser muy lento o fallar. ¿Deseas continuar de todas formas?`}
          confirmLabel="Entendido, continuar"
          cancelLabel="Elegir tamaño menor"
          onConfirm={() => { setDialogRam(false); setDialogConfirm(true); }}
          onCancel={() => setDialogRam(false)}
          danger
        />
      )}

      {/* Dialog 2: Confirmación principal de lanzamiento */}
      {dialogConfirm && (
        <ConfirmDialog
          title="¿Iniciar el análisis?"
          body={`Se ${opcion === 'existente' ? 'usará la muestra ya descargada' : `descargará ~150-250 MB de Common Crawl y extraerá ${mbEfectivo} MB de datos`}. Se ejecutará el pipeline completo (${calcTiempoEstimado(mbEfectivo, sysInfo?.cpu_cores)}). Los resultados se guardarán en data/runs/${nombre.trim() || 'run_demo'}/`}
          confirmLabel="Sí, analizar →"
          cancelLabel="Cancelar"
          onConfirm={iniciarRun}
          onCancel={() => setDialogConfirm(false)}
        />
      )}

      {/* Dialog 3: Confirmar eliminación de descargas */}
      {dialogEliminar && (
        <ConfirmDialog
          title="¿Eliminar archivos descargados?"
          body={`Se eliminarán ${descargaInfo?.archivos?.length ?? 0} archivo(s) de Common Crawl (${descargaInfo?.tamano_total_mb ?? '?'} MB en total). La opción "Ya descargada" dejará de estar disponible hasta que se descargue una nueva muestra.`}
          confirmLabel={eliminando ? 'Eliminando...' : 'Sí, eliminar'}
          cancelLabel="Cancelar"
          danger
          onConfirm={async () => {
            setEliminando(true);
            try {
              await eliminarDescargas();
              setYaDesc(false);
              setDescargaInfo(null);
              if (opcion === 'existente') setOpcion('pequena');
            } catch { /* ignorar */ }
            setEliminando(false);
            setDialogEliminar(false);
          }}
          onCancel={() => setDialogEliminar(false)}
        />
      )}
    </div>
    </>
  );
}
