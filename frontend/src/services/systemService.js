/**
 * systemService.js — Información del sistema del usuario.
 */

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

/** Obtener info de hardware: RAM disponible, CPU cores */
export async function obtenerInfoSistema() {
  const res = await fetch(`${BASE}/api/system/info`);
  if (!res.ok) return { ram_disponible_gb: null, cpu_cores: null };
  return res.json();
}

/** Obtener estado de salud del backend */
export async function healthCheck() {
  const res = await fetch(`${BASE}/health`).catch(() => null);
  if (!res?.ok) return { status: 'offline' };
  return res.json();
}
