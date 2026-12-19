import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Mail, Phone, Globe, CreditCard, KeyRound,
  Copy, AlertTriangle, CheckCircle, XCircle,
  ChevronDown, ChevronRight,
} from 'lucide-react';
import BackButton from '../components/BackButton';
import AnimatedGlowButton from '../components/AnimatedGlowButton';
import GlassRadioGroup from '../components/GlassRadioGroup';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

// ─── Diff de palabras (LCS) ───────────────────────────────────────────────────
function buildLCS(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp;
}

function diffWords(a = '', b = '') {
  const wa = a.split(/(\s+)/).filter(Boolean);
  const wb = b.split(/(\s+)/).filter(Boolean);
  if (wa.length === 0 && wb.length === 0) return [];
  if (wa.length === 0) return wb.map(t => ({ text: t, type: 'ins' }));
  if (wb.length === 0) return wa.map(t => ({ text: t, type: 'del' }));

  // Limit to avoid O(n²) on very long texts
  const maxTokens = 300;
  const safeA = wa.slice(0, maxTokens);
  const safeB = wb.slice(0, maxTokens);
  const dp = buildLCS(safeA, safeB);

  const result = [];
  let i = safeA.length, j = safeB.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && safeA[i - 1] === safeB[j - 1]) {
      result.unshift({ text: safeA[i - 1], type: 'same' });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.unshift({ text: safeB[j - 1], type: 'ins' });
      j--;
    } else {
      result.unshift({ text: safeA[i - 1], type: 'del' });
      i--;
    }
  }
  return result;
}

// ─── Componente diff inline ───────────────────────────────────────────────────
function DiffInline({ original, limpio }) {
  const tokens = diffWords(original, limpio);
  const hasDiff = tokens.some(t => t.type !== 'same');

  if (!hasDiff) {
    return (
      <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem', lineHeight: 1.7 }}>
        {original}
      </span>
    );
  }

  return (
    <span style={{ fontSize: '0.8rem', lineHeight: 1.7 }}>
      {tokens.map((tok, i) => {
        if (tok.type === 'same') return <span key={i} style={{ color: 'var(--text-dim)' }}>{tok.text}</span>;
        if (tok.type === 'del')  return <span key={i} style={{ background: 'rgba(239,68,68,0.22)', color: 'rgba(239,68,68,0.9)', textDecoration: 'line-through', borderRadius: 2, padding: '0 1px' }}>{tok.text}</span>;
        return                          <span key={i} style={{ background: 'rgba(34,197,94,0.18)', color: 'rgba(34,197,94,0.9)', borderRadius: 2, padding: '0 1px' }}>{tok.text}</span>;
      })}
    </span>
  );
}

// ─── Badge de razón ───────────────────────────────────────────────────────────
const RAZON_META = {
  heuristica: { label: 'Filtro heurístico', color: 'var(--danger)', bg: 'rgba(239,68,68,0.12)' },
  pii:        { label: 'PII detectada',     color: 'rgba(234,179,8,0.9)', bg: 'rgba(234,179,8,0.10)' },
  toxicidad:  { label: 'Sobre la referencia',            color: 'rgba(234,179,8,0.9)', bg: 'rgba(234,179,8,0.10)' },
  duplicado:  { label: 'Duplicado',         color: 'rgba(139,92,246,0.9)', bg: 'rgba(139,92,246,0.10)' },
};

function RazonBadge({ razon }) {
  const meta = RAZON_META[razon] ?? { label: razon, color: 'var(--text-dim)', bg: 'transparent' };
  return (
    <span style={{
      fontSize: '0.60rem', letterSpacing: '0.10em', textTransform: 'uppercase',
      padding: '0.18rem 0.55rem', borderRadius: 999,
      color: meta.color, background: meta.bg,
      border: `0.5px solid ${meta.color}`, fontWeight: 400,
    }}>
      {meta.label}
    </span>
  );
}

// ─── Íconos PII ───────────────────────────────────────────────────────────────
const PII_ICONS = { email: Mail, telefono: Phone, ipv4: Globe, cedula: CreditCard, credenciales: KeyRound };

function PiiFlagsRow({ flags }) {
  const activos = Object.entries(flags).filter(([, v]) => v);
  if (!activos.length) return null;
  return (
    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
      {activos.map(([key]) => {
        const Icon = PII_ICONS[key];
        return (
          <span key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.68rem', color: 'rgba(234,179,8,0.85)' }}>
            {Icon && <Icon size={11} strokeWidth={1.5} />}
            {key}
          </span>
        );
      })}
    </div>
  );
}

// ─── Tarjeta de documento ────────────────────────────────────────────────────
function DocCard({ doc }) {
  const [open, setOpen] = useState(false);

  const isRemoved  = doc.estado === 'removido';
  const isFlagged  = !isRemoved && doc.razones.length > 0;

  const accentColor = isRemoved ? 'var(--danger)' : isFlagged ? 'rgba(234,179,8,0.85)' : 'var(--ok)';
  const StatusIcon  = isRemoved ? XCircle : isFlagged ? AlertTriangle : CheckCircle;
  const diffLabel   = isRemoved ? '−' : '+';
  const diffLabelColor = isRemoved ? 'var(--danger)' : 'var(--ok)';

  return (
    <div style={{
      background: 'rgba(12,12,18,0.78)',
      border: `0.5px solid ${accentColor}`,
      borderRadius: 10,
      marginBottom: '0.65rem',
      overflow: 'hidden',
      transition: 'border-color 0.2s',
    }}>
      {/* Header */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: '0.75rem',
          padding: '0.75rem 1rem', background: 'none', border: 'none', cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        {/* Gutter diff-label */}
        <span style={{
          fontFamily: 'monospace', fontSize: '0.9rem', fontWeight: 700,
          color: diffLabelColor, minWidth: 14, flexShrink: 0,
        }}>
          {diffLabel}
        </span>

        {/* Status icon */}
        <StatusIcon size={15} strokeWidth={1.5} style={{ color: accentColor, flexShrink: 0 }} />

        {/* Index */}
        <span style={{ fontFamily: 'monospace', fontSize: '0.70rem', color: 'var(--text-faint)', minWidth: 32 }}>
          #{String(doc.idx).padStart(3, '0')}
        </span>

        {/* URL */}
        <span style={{ flex: 1, fontSize: '0.75rem', color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {doc.url}
        </span>

        {/* Razones */}
        <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
          {doc.razones.map(r => <RazonBadge key={r} razon={r} />)}
          {doc.duplicado_de.length > 0 && (
            <span style={{ fontSize: '0.60rem', color: 'rgba(139,92,246,0.7)' }}>
              <Copy size={10} strokeWidth={1.5} style={{ verticalAlign: 'middle' }} />
              {` de #${doc.duplicado_de.join(', #')}`}
            </span>
          )}
        </div>

        {/* Chevron */}
        <span style={{ color: 'var(--text-faint)', flexShrink: 0 }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>

      {/* Cuerpo expandido */}
      {open && (
        <div style={{ borderTop: `0.5px solid rgba(255,255,255,0.07)` }}>
          {isRemoved ? (
            // Doc eliminado — panel rojo con texto original (puede tener HTML residual)
            <div style={{ padding: '1rem 1rem 1rem 2rem' }}>
              <div style={{ fontSize: '0.60rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--danger)', marginBottom: '0.6rem' }}>
                Texto original (eliminado del dataset limpio)
              </div>
              <div style={{
                fontFamily: 'monospace', fontSize: '0.78rem', lineHeight: 1.7,
                color: 'rgba(239,68,68,0.75)', background: 'rgba(239,68,68,0.06)',
                padding: '0.75rem', borderRadius: 6, borderLeft: '2px solid rgba(239,68,68,0.4)',
              }}>
                {doc.texto_original || <em style={{ opacity: 0.5 }}>sin texto</em>}
              </div>
              {doc.texto_limpio && doc.texto_limpio !== doc.texto_original && (
                <div style={{ marginTop: '0.75rem' }}>
                  <div style={{ fontSize: '0.60rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(34,197,94,0.6)', marginBottom: '0.5rem' }}>
                    Texto tras limpieza HTML
                  </div>
                  <div style={{
                    fontFamily: 'monospace', background: 'rgba(34,197,94,0.04)',
                    padding: '0.75rem', borderRadius: 6, borderLeft: '2px solid rgba(34,197,94,0.2)',
                  }}>
                    <DiffInline original={doc.texto_original} limpio={doc.texto_limpio} />
                  </div>
                </div>
              )}
            </div>
          ) : (
            // Doc conservado
            (() => {
              const textosCambiaron = doc.texto_limpio && doc.texto_limpio !== doc.texto_original;
              return textosCambiaron ? (
                // Textos diferentes — split real (HTML stripping)
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                  <div style={{ padding: '1rem 0.75rem 1rem 2rem', borderRight: '0.5px solid rgba(255,255,255,0.07)' }}>
                    <div style={{ fontSize: '0.60rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(239,68,68,0.7)', marginBottom: '0.6rem' }}>
                      − Antes (con HTML residual)
                    </div>
                    <div style={{
                      fontFamily: 'monospace', background: 'rgba(239,68,68,0.04)',
                      padding: '0.75rem', borderRadius: 6, borderLeft: '2px solid rgba(239,68,68,0.25)',
                      fontSize: '0.78rem', lineHeight: 1.7, color: 'var(--text-dim)',
                    }}>
                      {doc.texto_original || <em style={{ opacity: 0.5 }}>vacío</em>}
                    </div>
                    <PiiFlagsRow flags={doc.pii_flags} />
                  </div>
                  <div style={{ padding: '1rem 1rem 1rem 0.75rem' }}>
                    <div style={{ fontSize: '0.60rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(34,197,94,0.7)', marginBottom: '0.6rem' }}>
                      + Después (HTML eliminado)
                    </div>
                    <div style={{
                      fontFamily: 'monospace', background: 'rgba(34,197,94,0.04)',
                      padding: '0.75rem', borderRadius: 6, borderLeft: '2px solid rgba(34,197,94,0.25)',
                    }}>
                      <DiffInline original={doc.texto_original} limpio={doc.texto_limpio} />
                    </div>
                    {doc.score_toxicidad > 0 && (
                      <div style={{ marginTop: '0.5rem', fontSize: '0.68rem', color: 'rgba(234,179,8,0.7)' }}>
                        Score toxicidad: {doc.score_toxicidad.toFixed(6)}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // Textos idénticos — panel neutro informativo
                <div style={{ padding: '1rem 1.25rem 1.25rem 2rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '0.60rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(34,197,94,0.7)' }}>
                      Documento conservado
                    </div>
                    <span style={{
                      fontSize: '0.58rem', letterSpacing: '0.08em', textTransform: 'uppercase',
                      color: 'var(--text-faint)', background: 'rgba(255,255,255,0.05)',
                      border: '0.5px solid rgba(255,255,255,0.10)', borderRadius: 999,
                      padding: '0.12rem 0.5rem',
                    }}>
                      Sin cambios en texto
                    </span>
                    {doc.razones.length > 0 && (
                      <span style={{ fontSize: '0.70rem', color: 'var(--text-faint)' }}>
                        — el pipeline detectó {doc.razones.join(', ')} pero no redacta el contenido
                      </span>
                    )}
                  </div>
                  <div style={{
                    fontFamily: 'monospace', background: 'rgba(255,255,255,0.03)',
                    padding: '0.75rem', borderRadius: 6, borderLeft: '2px solid rgba(255,255,255,0.10)',
                    fontSize: '0.78rem', lineHeight: 1.7, color: 'var(--text-dim)',
                  }}>
                    {doc.texto_original || <em style={{ opacity: 0.5 }}>sin texto</em>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                    <PiiFlagsRow flags={doc.pii_flags} />
                    {doc.score_toxicidad > 0 && (
                      <span style={{ fontSize: '0.68rem', color: 'rgba(234,179,8,0.7)' }}>
                        Score toxicidad: {doc.score_toxicidad.toFixed(6)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}

// ─── Filtros ──────────────────────────────────────────────────────────────────
const FILTROS = [
  { key: 'todos',       label: 'Todos',       count: d => d.total_originales },
  { key: 'conservados', label: 'Conservados', count: d => d.total_conservados },
  { key: 'eliminados',  label: 'Eliminados',  count: d => d.total_removidos },
  { key: 'pii',         label: 'Con PII',     count: d => d.total_pii },
  { key: 'duplicados',  label: 'Duplicados',  count: d => d.total_duplicados },
];

// ─── Página principal ─────────────────────────────────────────────────────────
const VALID_FILTROS = new Set(['todos', 'conservados', 'eliminados', 'pii', 'duplicados', 'toxicidad']);

export default function DiffView() {
  const { nombre }   = useParams();
  const [params]     = useSearchParams();

  const filtroInicial = VALID_FILTROS.has(params.get('filtro')) ? params.get('filtro') : 'todos';
  const [filtro, setFiltro]   = useState(filtroInicial);
  const [page, setPage]       = useState(1);
  const [resultado, setResultado] = useState(null);
  const consulta = new URLSearchParams({ filtro, page, per_page: 30 });
  const url = `${BASE}/api/metrics/diff/${nombre}?${consulta}`;
  const loading = resultado?.url !== url;
  const data = loading ? null : resultado.data;
  const error = loading ? null : resultado.error;

  useEffect(() => {
    const controller = new AbortController();
    async function cargar() {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!controller.signal.aborted) setResultado({ url, data });
      } catch (e) {
        if (!controller.signal.aborted) setResultado({ url, error: e.message });
      }
    }
    cargar();
    return () => controller.abort();
  }, [url]);

  function cambiarFiltro(f) { setFiltro(f); setPage(1); }

  const summary = data && !data.error ? data : null;

  return (
    <div style={{ minHeight: '100vh', padding: '8rem 2rem 4rem' }}>
      <div style={{ maxWidth: 1060, margin: '0 auto' }}>

        <BackButton to={`/dashboard?run=${nombre}`} label="Dashboard" />

        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <div className="eyebrow anim-fadeup-1" style={{ marginBottom: '0.75rem' }}>
            Diff de limpieza
          </div>
          <h1 className="section-title anim-fadeup-2" style={{ fontSize: '1.7rem', marginBottom: '0.5rem' }}>
            <em>{nombre}</em>
          </h1>

          {/* Stats chips */}
          {summary && (
            <div className="anim-fadeup-3" style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
              {[
                { label: `${summary.total_originales} originales`, color: 'var(--text-dim)' },
                { label: `→`, color: 'var(--text-faint)' },
                { label: `${summary.total_conservados} conservados`, color: 'var(--ok)' },
                { label: `${summary.total_removidos} eliminados`, color: 'var(--danger)' },
                { label: `${summary.total_pii} con PII`, color: 'rgba(234,179,8,0.85)' },
                { label: `${summary.total_duplicados} en pares dup.`, color: 'rgba(139,92,246,0.85)' },
              ].map(({ label, color }, i) => (
                <span key={i} style={{ fontSize: '0.72rem', color, fontFamily: i % 2 === 0 ? 'var(--font-display)' : undefined }}>
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Barra de filtros */}
        <div style={{ marginBottom: '1.25rem' }}>
          <GlassRadioGroup
            name="diff-filtro"
            items={FILTROS.map(({ key, label, count }) => ({
              id: key,
              label,
              count: summary ? count(summary) : null,
            }))}
            value={filtro}
            onChange={cambiarFiltro}
          />
        </div>

        {/* Leyenda compacta */}
        <div style={{ display: 'flex', gap: '1.25rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          {[
            { symbol: '−', color: 'var(--danger)', label: 'Eliminado' },
            { symbol: '+', color: 'var(--ok)',     label: 'Conservado' },
            { symbol: '!', color: 'rgba(234,179,8,0.85)', label: 'Flaggeado (PII / tóxico / dup)' },
          ].map(({ symbol, color, label }) => (
            <span key={label} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.68rem', color: 'var(--text-faint)' }}>
              <span style={{ fontFamily: 'monospace', fontWeight: 700, color, fontSize: '0.85rem' }}>{symbol}</span>
              {label}
            </span>
          ))}
        </div>

        {/* Contenido */}
        {loading && (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-faint)' }}>
            <div className="spinner" style={{ margin: '0 auto 1rem' }} />
            Cargando diff...
          </div>
        )}

        {error && (
          <div className="card" style={{ borderColor: 'rgba(239,68,68,0.3)', background: 'var(--danger-bg)', marginBottom: '1rem' }}>
            <p style={{ fontSize: '0.82rem', color: 'var(--danger)' }}>
              Error al cargar: {error}. ¿El backend está corriendo?
            </p>
          </div>
        )}

        {!loading && !error && data?.docs?.length === 0 && (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)', fontSize: '0.82rem' }}>
            No hay documentos para este filtro.
          </div>
        )}

        {!loading && !error && (
          <div>
            {(data?.docs ?? []).map(doc => <DocCard key={doc.idx} doc={doc} />)}
          </div>
        )}

        {/* Paginación */}
        {!loading && data && data.total_pages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginTop: '2rem', flexWrap: 'wrap' }}>
            <AnimatedGlowButton
              variant="ghost"
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
            >
              ← Anterior
            </AnimatedGlowButton>
            <span style={{ display: 'flex', alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-dim)', padding: '0 0.75rem' }}>
              {page} / {data.total_pages}
            </span>
            <AnimatedGlowButton
              variant="ghost"
              disabled={page >= data.total_pages}
              onClick={() => setPage(p => p + 1)}
            >
              Siguiente →
            </AnimatedGlowButton>
          </div>
        )}
      </div>
    </div>
  );
}
