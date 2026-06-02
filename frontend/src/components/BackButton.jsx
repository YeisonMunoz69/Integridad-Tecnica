import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

/**
 * BackButton — chip de navegación hacia atrás consistente.
 * Props:
 *  - to:      ruta destino. Opcional si se pasa onClick.
 *  - label:   texto. Default: 'Volver'.
 *  - onClick: sobreescribe la navegación.
 *  - style:   estilos adicionales al wrapper.
 */
export default function BackButton({ to, label = 'Volver', onClick, style = {} }) {
  const navigate = useNavigate();
  const handleClick = onClick ?? (() => navigate(to));

  return (
    <div style={{ marginBottom: '2rem', ...style }}>
      <button
        onClick={handleClick}
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '0.5px solid rgba(255,255,255,0.10)',
          borderRadius: 100,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          color: 'var(--text-dim)',
          fontSize: '0.70rem',
          letterSpacing: '0.09em',
          textTransform: 'uppercase',
          padding: '0.40rem 0.85rem 0.40rem 0.65rem',
          transition: 'background 0.2s, border-color 0.2s, color 0.2s',
        }}
        onMouseEnter={e => {
          e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.22)';
          e.currentTarget.style.color = 'var(--text)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.10)';
          e.currentTarget.style.color = 'var(--text-dim)';
        }}
      >
        <ArrowLeft size={12} strokeWidth={2} />
        {label}
      </button>
    </div>
  );
}
