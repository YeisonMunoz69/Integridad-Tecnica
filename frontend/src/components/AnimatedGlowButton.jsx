/**
 * AnimatedGlowButton.jsx — Botón glassmorphism con borde animado SVG.
 *
 * Estrategia de conversión de color (vanilla CSS sin Tailwind/SASS):
 * Los 4 variants mapean el color sólido original a su equivalente con ~12%
 * de opacidad para que el backdrop-filter blur sea visible. El gradiente SVG
 * anima un "destello" de 70px recorriendo el perímetro del botón en loop.
 *
 * Props:
 *  - variant: 'cta' | 'primary' | 'ghost' | 'danger'  (default: 'cta')
 *  - children, onClick, type, disabled, style, className, fullWidth
 */
import { useId } from 'react';

/* ─── Tabla de variantes ─────────────────────────────────────────────────────
   bg         → color de fondo con opacidad baja (~12%) para el cristal
   color      → color del texto
   glowColor  → color del destello SVG (versión más brillante del bg)
   borderBase → borde base visible en reposo
   hover*     → valores al hacer hover (aplicados via JS + state)
   ─────────────────────────────────────────────────────────────────────────── */
const VARIANTS = {
  cta: {
    bg:          'rgba(255,255,255,0.09)',
    color:       'rgba(255,255,255,0.85)',
    borderBase:  'rgba(255,255,255,0.22)',
    glowColor:   'rgba(255,255,255,0.90)',
    glowAlpha:   0,
    padding:     '0.62rem 1.7rem',
    fontSize:    '0.68rem',
    letterSpacing:'0.10em',
    fontWeight:  400,
  },
  primary: {
    bg:          'rgba(255,255,255,0.13)',
    color:       '#fff',
    borderBase:  'rgba(255,255,255,0.35)',
    glowColor:   'rgba(255,255,255,0.95)',
    glowAlpha:   0,
    padding:     '0.70rem 1.8rem',
    fontSize:    '0.72rem',
    letterSpacing:'0.08em',
    fontWeight:  500,
  },
  ghost: {
    bg:          'rgba(255,255,255,0.03)',
    color:       'rgba(255,255,255,0.55)',
    borderBase:  'rgba(255,255,255,0.10)',
    glowColor:   'rgba(255,255,255,0.60)',
    glowAlpha:   0,
    padding:     '0.60rem 1.4rem',
    fontSize:    '0.68rem',
    letterSpacing:'0.08em',
    fontWeight:  400,
  },
  danger: {
    bg:          'rgba(239,68,68,0.12)',
    color:       'rgba(239,68,68,0.95)',
    borderBase:  'rgba(239,68,68,0.30)',
    glowColor:   'rgba(239,68,68,0.90)',
    glowAlpha:   0,
    padding:     '0.62rem 1.7rem',
    fontSize:    '0.68rem',
    letterSpacing:'0.08em',
    fontWeight:  400,
  },
};

export default function AnimatedGlowButton({
  children,
  variant   = 'cta',
  onClick,
  type      = 'button',
  disabled  = false,
  style     = {},
  className = '',
  fullWidth = false,
}) {
  const uid = useId();           // ID único React 18 — evita conflictos entre instancias
  const gradId   = `glow-grad-${uid}`.replace(/:/g, '_');
  const v        = VARIANTS[variant] ?? VARIANTS.cta;

  /* Estilos del botón principal (glassmorphism) */
  const btnStyle = {
    position:        'relative',
    display:         'inline-flex',
    alignItems:      'center',
    justifyContent:  'center',
    gap:             '0.5rem',
    padding:         v.padding,
    width:           fullWidth ? '100%' : undefined,
    background:      v.bg,
    border:          `0.5px solid ${v.borderBase}`,
    borderRadius:    '50px',               /* glassmorphism pill */
    backdropFilter:  'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    fontFamily:      "'DM Sans', sans-serif",
    fontSize:        v.fontSize,
    letterSpacing:   v.letterSpacing,
    fontWeight:      v.fontWeight,
    textTransform:   'uppercase',
    color:           v.color,
    cursor:          disabled ? 'not-allowed' : 'pointer',
    opacity:         disabled ? 0.38 : 1,
    transition:      'background 0.22s ease, border-color 0.22s ease, color 0.22s ease, transform 0.15s',
    whiteSpace:      'nowrap',
    outline:         'none',
    ...style,
  };

  return (
    /* Wrapper con position:relative para superponer el SVG */
    <span
      style={{
        position: 'relative',
        display:  fullWidth ? 'block' : 'inline-flex',
      }}
    >
      <button
        type={type}
        onClick={onClick}
        disabled={disabled}
        style={btnStyle}
        className={className}
        onMouseEnter={e => {
          if (disabled) return;
          e.currentTarget.style.transform = 'translateY(-1px)';
          e.currentTarget.style.borderColor = v.glowColor.replace('0.90', '0.38');
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = 'translateY(0)';
          e.currentTarget.style.borderColor = v.borderBase;
        }}
      >
        {children}
      </button>

      {/* ── SVG borde animado ──────────────────────────────────────────────── */}
      <svg
        aria-hidden="true"
        style={{
          position:      'absolute',
          top:           0,
          left:          0,
          width:         '100%',
          height:        '100%',
          pointerEvents: 'none',
          overflow:      'visible',
          borderRadius:  '50px',
        }}
      >
        <defs>
          {/* Gradiente lineal: blanco brillante → transparente */}
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor={v.glowColor} stopOpacity="0" />
            <stop offset="40%"  stopColor={v.glowColor} stopOpacity="0.9" />
            <stop offset="60%"  stopColor={v.glowColor} stopOpacity="0.9" />
            <stop offset="100%" stopColor={v.glowColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/*
          rx="23" — sigue el border-radius del botón
          stroke-dasharray="70 800" → destello de 70px + hueco de 800px
          La animación en index.css mueve el dashoffset -870 en loop → el destello
          recorre el perímetro indefinidamente a ~2.8s por vuelta.
        */}
        <rect
          x="0.5"
          y="0.5"
          width="calc(100% - 1px)"
          height="calc(100% - 1px)"
          rx="23"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="1.2"
          strokeDasharray="70 800"
          strokeLinecap="round"
          style={{
            animation: disabled ? 'none' : 'glowTrace 2.8s linear infinite',
          }}
        />
      </svg>
    </span>
  );
}
