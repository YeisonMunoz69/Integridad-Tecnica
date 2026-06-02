import { useState } from 'react';

/** Botón "?" con tooltip flotante que explica un módulo del pipeline */
export default function ModuleTooltip({ text }) {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        className="tooltip-btn"
        onClick={() => setOpen(o => !o)}
        onBlur={() => setOpen(false)}
        aria-label="Más información"
      >
        ?
      </button>
      {open && (
        <div className="tooltip-box" role="tooltip">
          {text}
        </div>
      )}
    </span>
  );
}
