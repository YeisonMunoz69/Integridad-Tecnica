import { Check, AlertTriangle, XCircle } from 'lucide-react';

/** Tarjeta de métrica MI-01 a MI-04 */
export default function MetricCard({ label, value, unit, status, detail }) {
  return (
    <div className={`metric-card${status ? ` ${status}` : ''}`}>
      <span className="metric-label">{label}</span>
      <span className="metric-value">
        {value != null ? `${typeof value === 'number' ? value.toFixed(2) : value}${unit ?? ''}` : '—'}
      </span>
      {detail && (
        <span className="metric-status" style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>
          {detail}
        </span>
      )}
      {status && (
        <span className={`metric-status ${status}`} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          {status === 'ok'
            ? <><Check size={11} strokeWidth={2} /> Dentro del umbral</>
            : status === 'warn'
            ? <><AlertTriangle size={11} strokeWidth={2} /> Revisar</>
            : <><XCircle size={11} strokeWidth={2} /> Alerta — acción requerida</>}
        </span>
      )}
    </div>
  );
}
