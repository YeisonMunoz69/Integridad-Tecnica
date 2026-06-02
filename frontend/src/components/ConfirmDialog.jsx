import AnimatedGlowButton from './AnimatedGlowButton';

/** Dialog de confirmación con estilo cinematic + botones glassmorphism.
 *  Si cancelLabel es null/false, se omite el botón cancelar (dialog informativo). */
export default function ConfirmDialog({
  title,
  body,
  confirmLabel = 'Confirmar',
  cancelLabel  = 'Cancelar',   // null → sin botón cancelar
  onConfirm,
  onCancel,
  danger = false,
}) {
  return (
    <div className="dialog-overlay" onClick={cancelLabel ? onCancel : undefined}>
      <div className="dialog" onClick={e => e.stopPropagation()}>
        <h2 className="dialog-title">{title}</h2>
        <p className="dialog-body">{body}</p>
        <div className="dialog-actions">
          {cancelLabel && (
            <AnimatedGlowButton variant="ghost" onClick={onCancel}>
              {cancelLabel}
            </AnimatedGlowButton>
          )}
          <AnimatedGlowButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </AnimatedGlowButton>
        </div>
      </div>
    </div>
  );
}
