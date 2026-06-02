/**
 * NavigationGuard.jsx — Contexto global para bloquear navegación.
 *
 * Uso:
 *   1. PipelineRun llama useNavigationGuard({ activo: true, onBlocked: fn })
 *      para registrar el bloqueo durante la ejecución.
 *   2. NavPill llama useNavigationGuardCheck() antes de navegar.
 *   3. Al terminar/cancelar, PipelineRun desactiva el guard.
 */
import { createContext, useCallback, useContext, useRef } from 'react';

const Ctx = createContext(null);

/** Proveedor — envuelve el router en App.jsx */
export function NavigationGuardProvider({ children }) {
  // guardRef: { activo: bool, onBlocked: fn } | null
  const guardRef = useRef(null);

  const registrar = useCallback((guard) => {
    guardRef.current = guard;
  }, []);

  const desregistrar = useCallback(() => {
    guardRef.current = null;
  }, []);

  /** Retorna true si la navegación fue bloqueada */
  const verificar = useCallback(() => {
    if (guardRef.current?.activo) {
      guardRef.current.onBlocked?.();
      return true; // bloqueado
    }
    return false;
  }, []);

  return (
    <Ctx.Provider value={{ registrar, desregistrar, verificar }}>
      {children}
    </Ctx.Provider>
  );
}

/** Hook para componentes que bloquean navegación (PipelineRun) */
export function useNavigationGuard({ activo, onBlocked }) {
  const ctx = useContext(Ctx);
  if (!ctx) return;

  if (activo) {
    ctx.registrar({ activo: true, onBlocked });
  } else {
    ctx.desregistrar();
  }
}

/** Hook para componentes que navegan (NavPill) */
export function useNavigationGuardCheck() {
  const ctx = useContext(Ctx);
  return ctx?.verificar ?? (() => false);
}
