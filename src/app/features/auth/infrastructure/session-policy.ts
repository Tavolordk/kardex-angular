export const SESSION_STORAGE_KEY = 'kardex.auth.session.v1';
export const ACTIVITY_STORAGE_KEY = 'kardex.auth.activity.v1';
export const IDLE_MS = 15 * 60_000;
export const WARNING_MS = 2 * 60_000;
export const REFRESH_MS = 2 * 60_000;
export type SessionEndReason = 'inactividad' | 'expirada' | 'cerrada';
export interface SessionTiming { expiresAt: string; sessionExpiresAt: string | null; }
export function deadline(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : Infinity;
}
export function sessionState(now: number, lastActivity: number, session: SessionTiming) {
  const idle = lastActivity + IDLE_MS;
  const hard = deadline(session.sessionExpiresAt);
  const access = Number.isFinite(Date.parse(session.expiresAt)) ? Date.parse(session.expiresAt) : -Infinity;
  const reason: SessionEndReason | null = now >= idle ? 'inactividad' : now >= Math.min(hard, access) ? 'expirada' : null;
  return { reason, remaining: Math.max(0, Math.ceil((Math.min(idle, hard) - now)/1000)), warning: !reason && Math.min(idle,hard)-now <= WARNING_MS };
}
export function loginSessionMessage(reason: string | null): string {
  switch(reason) {
    case 'inactividad': return 'Tu sesión se cerró por inactividad. Inicia sesión nuevamente para continuar.';
    case 'expirada': return 'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.';
    case 'cerrada': return 'Tu sesión se ha cerrado o ya no está autorizada. Inicia sesión nuevamente.';
    default: return '';
  }
}
