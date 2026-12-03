import { DestroyRef, Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { HttpAuthRepository } from './http-auth.repository';
import { ACTIVITY_STORAGE_KEY, SESSION_STORAGE_KEY, REFRESH_MS, SessionEndReason, deadline, sessionState } from './session-policy';
import { TermsAcceptanceService } from './terms-acceptance.service';
import { AuthSession } from '../domain/models/auth.model';

@Injectable({ providedIn: 'root' })
export class SessionMonitorService {
  private readonly repo = inject(HttpAuthRepository);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly terms = inject(TermsAcceptanceService);
  private readonly destroy = inject(DestroyRef);
  private identity: string | null = null;
  private lastActivity = 0;
  private lastRefresh = 0;
  private refreshing = false;
  private ending = false;
  private started = false;
  readonly warning = signal(false);
  readonly seconds = signal(0);
  readonly absoluteLimit = signal(false);
  readonly countdown = computed(() => `${String(Math.floor(this.seconds()/60)).padStart(2,'0')}:${String(this.seconds()%60).padStart(2,'0')}`);
  private sessionKey(s: AuthSession) { return s.sid ?? s.userId; }
  private readActivity(s: AuthSession): number {
    try {
      const v = JSON.parse(localStorage.getItem(ACTIVITY_STORAGE_KEY) ?? 'null') as {sid:string;at:number} | null;
      return v?.sid === this.sessionKey(s) && Number.isFinite(v.at) ? Math.min(v.at, Date.now()) : 0;
    } catch { return 0; }
  }
  private setActivity(s: AuthSession, now: number) {
    this.lastActivity = now;
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify({sid:this.sessionKey(s),at:now}));
  }
  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.zone.runOutsideAngular(() => {
      const timer = window.setInterval(() => this.tick(), 1000);
      const activity = (event: Event) => { if (event.isTrusted) this.activity(); };
      const wake = () => this.tick();
      const storage = (event: StorageEvent) => {
        if (event.key === SESSION_STORAGE_KEY || event.key === ACTIVITY_STORAGE_KEY || event.key === null) this.tick();
      };
      const events = ['pointerdown','pointermove','keydown','input','wheel','touchstart'] as const;
      events.forEach(e => window.addEventListener(e, activity, {capture:true,passive:true}));
      window.addEventListener('storage',storage);
      window.addEventListener('focus',wake);
      document.addEventListener('visibilitychange',wake);
      this.destroy.onDestroy(() => {
        window.clearInterval(timer);
        events.forEach(e => window.removeEventListener(e,activity,true));
        window.removeEventListener('storage',storage);
        window.removeEventListener('focus',wake);
        document.removeEventListener('visibilitychange',wake);
      });
    });
    this.tick();
  }
  private isLogin(): boolean { return ['/', '/login'].includes(this.router.url.split(/[?#]/)[0]); }
  private sync(s: AuthSession, now: number): void {
    const identity = this.sessionKey(s);
    if (this.identity !== identity) {
      this.identity = identity;
      this.lastActivity = this.readActivity(s) || now;
      this.lastRefresh = deadline(s.expiresAt) <= now ? 0 : now;
      if (!this.readActivity(s)) this.setActivity(s,now);
    } else {
      this.lastActivity = Math.max(this.lastActivity,this.readActivity(s));
    }
  }
  private activity(): void {
    const s = this.repo.getStoredSession();
    if (!s || this.ending || this.isLogin()) return;
    const now = Date.now();
    this.sync(s,now);
    const state = sessionState(now,this.lastActivity,s);
    if (state.reason || state.warning) { this.tick(); return; }
    if (now-this.lastActivity >= 1000) this.setActivity(s,now);
  }
  tick(): void {
    if (this.ending) return;
    const s = this.repo.getStoredSession();
    if (!s) {
      const wasActive = this.identity !== null;
      this.identity = null;
      this.zone.run(() => this.warning.set(false));
      if (wasActive && !this.isLogin()) this.redirect('cerrada');
      return;
    }
    const now = Date.now();
    this.sync(s,now);
    const state = sessionState(now,this.lastActivity,s);
    if (state.reason) { this.end(state.reason); return; }
    if (this.isLogin() || !this.terms.isAccepted()) { this.zone.run(() => this.warning.set(false)); return; }
    this.zone.run(() => { this.warning.set(state.warning); this.absoluteLimit.set(state.absoluteLimit); if(state.warning) this.seconds.set(state.remaining); });
    if (!state.warning && !this.refreshing && (now-this.lastRefresh >= REFRESH_MS || (deadline(s.expiresAt)-now <= 60_000 && now-this.lastRefresh >= 10_000))) void this.refresh();
  }
  private async refresh(): Promise<void> {
    if (this.refreshing || this.ending) return;
    const s = this.repo.getStoredSession();
    if (!s) return;
    this.refreshing = true;
    this.lastRefresh = Date.now();
    try { await this.repo.refreshSession(); }
    catch (error) {
      const current = this.repo.getStoredSession();
      if (!this.ending && current?.refreshToken === s.refreshToken) {
        if (error instanceof HttpErrorResponse && [401,403].includes(error.status)) this.end('cerrada');
        // Un fallo temporal permite reintentar sin descartar la captura.
      }
    } finally { this.refreshing = false; }
  }
  continueSession(): void {
    const s = this.repo.getStoredSession();
    if (!s) { this.redirect('cerrada'); return; }
    const now = Date.now();
    this.sync(s,now);
    const state = sessionState(now,this.lastActivity,s);
    if (state.reason) { this.end(state.reason); return; }
    // Una expiración absoluta no puede prolongarse desde el navegador.
    if (state.absoluteLimit) return;
    this.setActivity(s,now);
    this.zone.run(() => this.warning.set(false));
    void this.refresh();
  }
  async renewForRequest(token: string): Promise<string> {
    const current = this.repo.getSession();
    if (!current || current.accessToken !== token || this.ending) throw new Error('La sesión cambió.');
    this.sync(current, Date.now());
    const state = sessionState(Date.now(), this.lastActivity, current);
    if (state.reason) {
      this.end(state.reason);
      throw new Error('La sesión terminó.');
    }
    try {
      const renewed = await this.repo.refreshSession();
      return renewed.accessToken;
    } catch (error) {
      if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)
          && this.repo.getStoredSession()?.refreshToken === current.refreshToken) this.end('cerrada');
      throw error;
    }
  }
  end(reason: SessionEndReason): void {
    if (this.ending) return;
    this.ending = true;
    this.identity = null;
    this.zone.run(() => this.warning.set(false));
    const motivo = reason === 'inactividad' ? 'Inactividad' : reason === 'expirada' ? 'Sesion expirada' : 'Cerrar sesion';
    void this.repo.signOut(motivo).catch(() => { /* El cierre local ya ocurrió; no bloquear el login. */ });
    this.redirect(reason);
  }
  private redirect(reason: SessionEndReason): void {
    this.terms.clear();
    this.zone.run(() => { void this.router.navigate(['/login'], {replaceUrl:true,queryParams:{sesion:reason}}).finally(() => { this.ending = false; }); });
  }
}
