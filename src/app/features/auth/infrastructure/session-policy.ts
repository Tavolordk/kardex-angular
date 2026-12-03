export const SESSION_STORAGE_KEY = 'kardex.auth.session.v1';
export const ACTIVITY_STORAGE_KEY = 'kardex.auth.activity.v1';
export const IDLE_MS = 15 * 60_000;
export const WARNING_MS = 5 * 60_000;
export const REFRESH_MS = 2 * 60_000;
export type SessionEndReason = 'inactividad' | 'expirada' | 'cerrada';
export interface SessionTiming { expiresAt: string; sessionExpiresAt: string | null; }
export function deadline(value: string | null | undefined): number {
  // Los campos *Utc de .NET también pueden llegar sin sufijo de zona.
  const utc = value?.replace(/^(\d{4}-\d{2}-\d{2}T[\d:.]+)$/i, '$1Z');
  const parsed = utc ? Date.parse(utc) : NaN;
  return Number.isFinite(parsed) ? parsed : Infinity;
}
export function sessionState(now: number, lastActivity: number, session: SessionTiming) {
  const idle = lastActivity + IDLE_MS;
  const hard = deadline(session.sessionExpiresAt);
  const reason: SessionEndReason | null = now >= idle ? 'inactividad' : now >= hard ? 'expirada' : null;
  const remaining = Math.max(0, Math.ceil((Math.min(idle, hard) - now) / 1000));
  const absoluteLimit = hard <= idle && hard - now <= WARNING_MS;
  return { reason, remaining, absoluteLimit, warning: !reason && Math.min(idle, hard) - now <= WARNING_MS };
}
export function loginSessionMessage(reason: string | null): string {
  switch(reason) {
    case 'inactividad': return 'Tu sesión se cerró por inactividad. Inicia sesión nuevamente para continuar.';
    case 'expirada': return 'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.';
    case 'cerrada': return 'Tu sesión se ha cerrado o ya no está autorizada. Inicia sesión nuevamente.';
    default: return '';
  }
}
