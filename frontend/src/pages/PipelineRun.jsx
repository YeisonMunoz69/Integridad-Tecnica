import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import BackButton from '../components/BackButton';
import ConfirmDialog from '../components/ConfirmDialog';
import ModuleTooltip from '../components/ModuleTooltip';
import { useNavigationGuard } from '../context/NavigationGuard';
import { cancelarPipeline, conectarWebSocketProgreso, obtenerRun } from '../services/pipelineService';

const MODULOS = [
  { id: 'Ingesta',             scrum: 'SCRUM-19', tooltip: 'Convierte el dataset (JSONL/CSV/Parquet) al formato columnar Parquet y genera metadatos de trazabilidad SHA-256.' },
  { id: 'Filtros Heurísticos', scrum: 'SCRUM-21', tooltip: 'Elimina registros con HTML excesivo, textos vacíos, duplicados exactos y longitudes fuera de rango.' },
  { id: 'Deduplicación',       scrum: 'SCRUM-20', tooltip: 'Detecta cuasi-duplicados semánticos con firmas MinHash y búsqueda aproximada por LSH (Jaccard ≥ 0.8).' },
  { id: 'Toxicidad',           scrum: 'SCRUM-22', tooltip: 'Asigna un score de toxicidad 0–1 a cada documento usando un diccionario ponderado de 200+ términos.' },
  { id: 'Detección de PII',    scrum: 'SCRUM-23', tooltip: 'Identifica emails, teléfonos, IPv4, cédulas y credenciales expuestas mediante patrones regex por categoría.' },
  { id: 'Scorecard',           scrum: 'SCRUM-24', tooltip: 'Consolida las métricas MI-01 a MI-04 en un JSON estructurado con alertas y recomendaciones automáticas.' },
];

function statusColor(s) {
  if (s === 'completado') return 'var(--ok)';
  if (s === 'ejecutando') return 'rgba(255,255,255,0.8)';
  if (s === 'fallido')    return 'var(--danger)';
  return 'var(--text-faint)';
}

function formatDuration(seconds) {
  if (seconds == null) return null;
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
}

const LATENCIA_MAP = {
  'Ingesta':             'Ingesta',
  'Filtros Heurísticos': 'Filtros Heuristicos',
  'Deduplicación':       'Deduplicacion (MinHash + LSH)',
  'Toxicidad':           'Analisis de Toxicidad',
  'Detección de PII':    'Deteccion de PII (Regex)',
  'Scorecard':           'Scorecard de Integridad',
};

function extraerLatencia(lats, moduloId) {
  if (!lats) return null;
  const key = LATENCIA_MAP[moduloId];
  return key ? (lats[key] ?? null) : null;
}

export default function PipelineRun() {
  const { nombre } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fuente = searchParams.get('fuente') ?? 'incluida';
  const ruta   = searchParams.get('ruta') ?? null;
  const wsRef = useRef(null);

  // Clave de sessionStorage para runs cancelados en esta sesión del browser
  const CANCEL_KEY = `pipeline_cancelado_${nombre}`;

  const [estados, setEstados] = useState(
    Object.fromEntries(MODULOS.map(m => [m.id, { status: 'pendiente', duracion: null, pct: 0 }]))
  );
  const [log, setLog]                   = useState([]);
  // Fase de descarga (solo cuando fuente=descargar)
  const [descarga, setDescarga]         = useState(
    fuente === 'descargar' ? { pct: 0, status: 'descargando' } : null
  );
  // Si este run fue cancelado antes, iniciamos directamente en fallido
  const [terminado, setTerminado]       = useState(false);
  const [fallido, setFallido]           = useState(() => sessionStorage.getItem(CANCEL_KEY) === '1');
  const [tiempoTotal, setTiempoTotal]   = useState(0);
  // Timestamps de inicio por módulo para mostrar elapsed time en vivo
  const moduleStartRef = useRef({});
  const [elapsed, setElapsed] = useState({});
  // Cuando el WS entrega su primer evento, apagamos el polling (el WS manda)
  const wsConectadoRef = useRef(false);
  const [dialogSalida, setDialogSalida]         = useState(false);
  const [dialogEjecucion, setDialogEjecucion]   = useState(false);
  const [dialogCancelar, setDialogCancelar]     = useState(false);
  const [cancelando, setCancelando]             = useState(false);
  const [resumenRun, setResumenRun]     = useState(null);
  // Marca el instante en que se montó el componente para detectar runs ya completados
  const startedAtRef = useRef(Date.now());

  // — Timer para elapsed time de módulos en ejecución —
  useEffect(() => {
    if (terminado || fallido) return;
    const interval = setInterval(() => {
      const now = Date.now();
      setElapsed(() => {
        const next = {};
        for (const [id, ts] of Object.entries(moduleStartRef.current)) {
          next[id] = Math.round((now - ts) / 1000);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [terminado, fallido]);

  // — Registrar guard de navegación mientras el pipeline corre —
  // Intercepta NavPill, BackButton, y cualquier navigate() del app
  useNavigationGuard({
    activo: !terminado && !fallido,
    onBlocked: () => setDialogSalida(true),
  });

  // — También bloquear cierre de pestaña / recarga —
  useEffect(() => {
    if (terminado || fallido) return;
    const handleBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    // popstate para el botón back del browser
    const handlePopState = () => {
      window.history.pushState(null, '', window.location.href);
      setDialogSalida(true);
    };
    window.history.pushState(null, '', window.location.href);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [terminado, fallido]);

  // Fallback: polling real al backend si el WS no está disponible
  const pollingRef = useRef(null);

  function detenerPolling() {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }

  function iniciarPolling() {
    let checkCount = 0;
    pollingRef.current = setInterval(async () => {
      checkCount++;
      try {
        const run = await obtenerRun(nombre);
        const estadoRun = run?.estado;

        if (estadoRun === 'completado') {
          const fechaFin = run?.fecha_fin ? new Date(run.fecha_fin).getTime() : null;
          const esReciente = fechaFin ? fechaFin >= startedAtRef.current - 5000 : checkCount >= 3;
          if (!esReciente) return;
          setDescarga(prev => prev ? { ...prev, pct: 100, status: 'completado' } : prev);
          const lats = run?.latencias?.latencias ?? null;
          setEstados(() => Object.fromEntries(MODULOS.map(m => [m.id, {
            status: 'completado',
            duracion: extraerLatencia(lats, m.id),
            pct: 100,
          }])));
          setResumenRun(run);
          detenerPolling();
          setTerminado(true);
          return;
        }

        if (estadoRun === 'fallido') {
          detenerPolling();
          setFallido(true);
          return;
        }

        // No animar módulos fake — dejar que el WS maneje el progreso real.
        // Solo mostrar estado de espera si no hay progreso del WS aún.
      } catch {
        // 404 o error de red — el run dir aún no existe, seguir esperando
      }
    }, 4000);
  }

  useEffect(() => {
    if (!nombre) return;

    wsConectadoRef.current = false;

    // El pipeline ya fue lanzado por DemoSetup (POST /ejecutar).
    // Arrancar polling real de inmediato.
    iniciarPolling();

    // Intentar también WS para recibir eventos de módulo en tiempo real
    // (mejora visual — si falla, el polling sigue funcionando)
    let ws;
    // Flag para ignorar callbacks tras cierre intencional (ej: React Strict Mode double-mount)
    let wsActivo = true;
    try {
      ws = conectarWebSocketProgreso(
        nombre, fuente, ruta,
        (evento) => {
          if (!wsActivo) return;
          // Primer evento → el WS funciona, apagar polling para que no sobrescriba
          if (!wsConectadoRef.current) {
            wsConectadoRef.current = true;
            detenerPolling();
          }
          if (evento.tipo === 'descarga') {
            setDescarga(prev => prev ? { ...prev, pct: evento.pct, status: 'descargando' } : null);
            setLog(prev => [...prev.slice(-50), `[${new Date().toLocaleTimeString()}] Descarga: ${evento.pct.toFixed(1)}%`]);
            return;
          }
          // Primer evento de módulo → descarga completada
          setDescarga(prev => prev && prev.status !== 'completado' ? { ...prev, pct: 100, status: 'completado' } : prev);
          if (evento.status === 'ejecutando' && !moduleStartRef.current[evento.modulo]) {
            moduleStartRef.current[evento.modulo] = Date.now();
          } else if (evento.status === 'completado' || evento.status === 'fallido') {
            delete moduleStartRef.current[evento.modulo];
          }
          setEstados(prev => ({ ...prev, [evento.modulo]: { status: evento.status, duracion: evento.duracion, pct: evento.pct ?? 100 } }));
          setLog(prev => [...prev.slice(-50), `[${new Date().toLocaleTimeString()}] ${evento.modulo}: ${evento.status}${evento.duracion ? ` (${evento.duracion}s)` : ''}`]);
        },
        () => {
          if (!wsActivo) return;
          obtenerRun(nombre).then(run => {
            moduleStartRef.current = {};
            detenerPolling();
            if (run?.estado === 'completado') {
              const lats = run?.latencias?.latencias ?? null;
              setDescarga(prev => prev ? { ...prev, pct: 100, status: 'completado' } : prev);
              setEstados(prev => Object.fromEntries(MODULOS.map(m => [m.id, {
                status: prev[m.id]?.status === 'fallido' ? 'fallido' : 'completado',
                duracion: extraerLatencia(lats, m.id) ?? prev[m.id]?.duracion,
                pct: 100,
              }])));
              setResumenRun(run);
              setTerminado(true);
            } else if (run?.estado === 'fallido') {
              setFallido(true);
            }
          }).catch(() => {});
        },
        () => {
          // WS falló — si ya había detenido el polling, reiniciarlo como fallback
          if (wsConectadoRef.current) iniciarPolling();
        }
      );
      wsRef.current = ws;
    } catch { /* WS no disponible — polling sigue */ }

    return () => {
      wsActivo = false;
      if (ws) {
        if (ws.readyState === WebSocket.CONNECTING) {
          // Diferir el cierre para que no dispare "closed before established"
          ws.onopen = () => ws.close();
          ws.onerror = null;
          ws.onmessage = null;
        } else {
          ws.close();
        }
      }
      detenerPolling();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);


  const completados = Object.values(estados).filter(e => e.status === 'completado').length;
  const progresoPct = Math.round((completados / MODULOS.length) * 100);
  // Ruta de retroceso según la fuente de datos usada
  const rutaAtras = fuente === 'personalizado' ? '/guia' : '/demo';

  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>

        <BackButton
          label={fuente === 'personalizado' ? 'Mi dataset' : 'Fuente de datos'}
          onClick={() => {
            if (terminado || fallido) { navigate(rutaAtras); }
            else { setDialogSalida(true); }
          }}
        />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '0.5rem' }}>
              Ejecutando pipeline
            </div>
            <h1 className="section-title anim-fadeup-2" style={{ fontSize: '1.6rem' }}>
              <em>{nombre}</em>
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {terminado
              ? <span className="badge ok">Completado</span>
              : fallido
              ? <span className="badge danger">Fallido</span>
              : <span className="badge idle" style={{ gap: '0.5rem' }}>
                  <span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5 }} />
                  Ejecutando
                </span>
            }
          </div>
        </div>

        {/* Barra global */}
        <div style={{ marginBottom: '2.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              Progreso general
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text)' }}>
              {completados}/{MODULOS.length} módulos
            </span>
          </div>
          <div className="progress-track" style={{ height: 5 }}>
            <div
              className={`progress-fill ${terminado ? 'done' : ''}`}
              style={{ width: `${progresoPct}%` }}
            />
          </div>
        </div>

        {/* Fase de descarga (solo cuando fuente=descargar) */}
        {descarga && (
          <div className="card" style={{
            padding: '1rem 1.25rem',
            marginBottom: '0.75rem',
            border: descarga.status === 'descargando' ? '0.5px solid rgba(255,255,255,0.25)' : undefined,
            transition: 'border-color 0.3s',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.65rem' }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: descarga.status === 'completado' ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)',
                border: `0.5px solid ${descarga.status === 'completado' ? 'var(--ok)' : 'rgba(255,255,255,0.8)'}`,
                fontSize: '0.75rem',
              }}>
                {descarga.status === 'completado'
                  ? <Check size={12} strokeWidth={2.5} />
                  : <span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5 }} />}
              </div>
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text)' }}>
                  Descarga de Common Crawl
                </span>
              </div>
              {descarga.status === 'descargando' && descarga.pct > 0 && (
                <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{descarga.pct.toFixed(0)}%</span>
              )}
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${descarga.status === 'completado' ? 'done' : descarga.status === 'descargando' ? 'running' : ''}`}
                style={{ width: `${descarga.pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Módulos */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2.5rem' }}>
          {MODULOS.map((m, i) => {
            const e = estados[m.id];
            const ejecucionIdx = Object.values(estados).findIndex(x => x.status === 'ejecutando');
            const esActual = e.status === 'ejecutando';
            return (
              <div key={m.id} className="card" style={{
                padding: '1rem 1.25rem',
                border: esActual ? '0.5px solid rgba(255,255,255,0.25)' : undefined,
                transition: 'border-color 0.3s',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: e.status !== 'pendiente' ? '0.65rem' : 0 }}>
                  {/* Indicador */}
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: e.status === 'completado' ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)',
                    border: `0.5px solid ${statusColor(e.status)}`,
                    fontSize: '0.75rem',
                  }}>
                    {e.status === 'completado' ? <Check size={12} strokeWidth={2.5} /> :
                     e.status === 'ejecutando' ? <span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5 }} /> :
                     e.status === 'fallido' ? <X size={12} strokeWidth={2.5} /> :
                     String(i + 1).padStart(2, '0')}
                  </div>

                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.85rem', color: e.status === 'pendiente' ? 'var(--text-dim)' : 'var(--text)' }}>
                        {m.id}
                      </span>
                      <span style={{ fontSize: '0.60rem', color: 'var(--text-faint)' }}>{m.scrum}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {e.status === 'completado' && e.duracion != null && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--ok)' }}>{formatDuration(Math.round(e.duracion))}</span>
                    )}
                    {e.status === 'ejecutando' && elapsed[m.id] != null && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>{formatDuration(elapsed[m.id])}</span>
                    )}
                    <ModuleTooltip text={m.tooltip} />
                  </div>
                </div>

                {/* Barra de progreso por módulo */}
                {e.status !== 'pendiente' && (
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${e.status === 'completado' ? 'done' : e.status === 'ejecutando' ? 'running' : ''}`}
                      style={{ width: `${e.pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Log */}
        {log.length > 0 && (
          <details style={{ marginBottom: '2rem' }}>
            <summary style={{ fontSize: '0.72rem', letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-dim)', cursor: 'pointer', marginBottom: '0.75rem' }}>
              Log de ejecución ({log.length} líneas)
            </summary>
            <div className="code-block" style={{ maxHeight: 200, overflow: 'auto' }}>
              {log.map((l, i) => <div key={i}>{l}</div>)}
            </div>
          </details>
        )}

        {/* Botón cancelar — solo durante ejecución */}
        {!terminado && !fallido && (
          <div style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'center' }}>
            <AnimatedGlowButton
              variant="danger"
              disabled={cancelando}
              onClick={() => setDialogCancelar(true)}
            >
              {cancelando ? 'Cancelando...' : '✕ Cancelar análisis'}
            </AnimatedGlowButton>
          </div>
        )}

        {/* Botones de acción — siempre visibles, bloqueados hasta que termine */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>

          {/* Resumen rápido de métricas (solo cuando terminó) */}
          {terminado && !fallido && resumenRun?.scorecard && (
            <div className="card" style={{ marginBottom: '0.5rem' }}>
              <div style={{ fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: '1rem' }}>
                Resumen del análisis
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
                {[
                  { label: 'Duplicados',     value: resumenRun.scorecard.mi_01_duplicados?.valor,  unit: '%', ok: (resumenRun.scorecard.mi_01_duplicados?.valor ?? 100) <= 5 },
                  { label: 'PII detectada',  value: resumenRun.scorecard.mi_02_pii?.valor,         unit: '%', ok: (resumenRun.scorecard.mi_02_pii?.valor ?? 100) <= 2 },
                  { label: 'Score toxicidad',value: resumenRun.scorecard.mi_03_toxicidad?.valor,   unit: '',  ok: (resumenRun.scorecard.mi_03_toxicidad?.valor ?? 1) < 0.001 },
                  { label: 'Docs limpios',   value: resumenRun.scorecard.mi_04_limpios?.valor,     unit: '%', ok: (resumenRun.scorecard.mi_04_limpios?.valor ?? 0) >= 95 },
                ].map(({ label, value, unit, ok }) => (
                  <div key={label} style={{ padding: '0.65rem 0.85rem', background: 'rgba(255,255,255,0.03)', borderRadius: 8, borderLeft: `2px solid ${ok ? 'var(--ok)' : 'var(--warn)'}` }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-faint)', marginBottom: '0.25rem' }}>{label}</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', color: ok ? 'var(--ok)' : 'var(--warn)' }}>
                      {value != null ? `${typeof value === 'number' && value < 0.01 ? value.toFixed(6) : value.toFixed(1)}${unit}` : '—'}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '0.85rem', fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                {resumenRun.scorecard.mi_04_limpios?.registros_originales ?? '?'} docs originales
                {' → '}
                <strong style={{ color: 'var(--ok)' }}>{resumenRun.scorecard.mi_04_limpios?.registros_finales ?? '?'} docs limpios</strong>
              </div>
            </div>
          )}

          {terminado && !fallido && !resumenRun?.scorecard && (
            <div style={{ textAlign: 'center', padding: '0.5rem', color: 'var(--text-faint)', fontSize: '0.75rem' }}>
              <span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5, display: 'inline-block', marginRight: '0.5rem' }} />
              Cargando resumen...
            </div>
          )}

          {/* Botón principal — bloqueado durante ejecución */}
          <div style={{ position: 'relative' }}>
            <AnimatedGlowButton
              variant="primary"
              fullWidth
              disabled={!terminado || fallido}
              onClick={() => terminado && !fallido
                ? navigate(`/dashboard?run=${nombre}`)
                : setDialogEjecucion(true)
              }
            >
              {!terminado ? '⏳ Ver resultados completos (esperando pipeline...)' : 'Ver resultados completos →'}
            </AnimatedGlowButton>
          </div>

          <AnimatedGlowButton
            variant="ghost"
            fullWidth
            disabled={!terminado || fallido}
            onClick={() => terminado && !fallido
              ? navigate(`/diff/${nombre}`)
              : setDialogEjecucion(true)
            }
          >
            {!terminado ? '⏳ Ver diff antes / después (esperando pipeline...)' : 'Ver diff antes / después →'}
          </AnimatedGlowButton>

          {fallido && (
            <AnimatedGlowButton variant="ghost" fullWidth onClick={() => navigate('/modo')}>
              ← Volver e intentar de nuevo
            </AnimatedGlowButton>
          )}
        </div>
      </div>

      {/* Dialog: intento de salir durante ejecución */}
      {dialogSalida && (
        <ConfirmDialog
          title="Pipeline en ejecución"
          body="Hay un pipeline activo. Si sales ahora, el análisis continuará en el servidor pero perderás el seguimiento en tiempo real. Para detenerlo usa el botón Cancelar."
          confirmLabel="Entendido, quedarse"
          cancelLabel={null}
          onConfirm={() => setDialogSalida(false)}
          onCancel={() => setDialogSalida(false)}
        />
      )}

      {/* Dialog: botón de acción pulsado antes de que termine */}
      {dialogEjecucion && (
        <ConfirmDialog
          title="Pipeline en ejecución"
          body="Los resultados aún no están disponibles. Espera a que todos los módulos completen su ejecución antes de ver el dashboard o el diff."
          confirmLabel="Entendido"
          cancelLabel={null}
          onConfirm={() => setDialogEjecucion(false)}
          onCancel={() => setDialogEjecucion(false)}
        />
      )}

      {/* Dialog: cancelar pipeline */}
      {dialogCancelar && (
        <ConfirmDialog
          title="¿Cancelar el análisis?"
          body="Se enviará una señal de parada al pipeline. Los módulos que ya terminaron quedarán guardados, pero el run quedará incompleto. No podrás reanudar este run."
          confirmLabel={cancelando ? 'Cancelando...' : 'Sí, cancelar análisis'}
          cancelLabel="Seguir esperando"
          danger
          onConfirm={async () => {
            setCancelando(true);
            setDialogCancelar(false);
            try { await cancelarPipeline(nombre); } catch { /* ignorar */ }
            detenerPolling();
            wsRef.current?.close();
            // Persistir cancelación en sessionStorage para que al volver no se reactive
            sessionStorage.setItem(CANCEL_KEY, '1');
            setFallido(true);
            setCancelando(false);
            navigate(rutaAtras);
          }}
          onCancel={() => setDialogCancelar(false)}
        />
      )}
    </div>
  );
}
