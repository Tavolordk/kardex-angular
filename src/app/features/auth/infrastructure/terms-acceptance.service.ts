import { Injectable } from '@angular/core';

/** Cambiar esta versión obliga a aceptar nuevamente el texto actualizado. */
export const KARDEX_TERMS_VERSION = '2026-11-18.1';

/**
 * Bloqueo de navegación del frontend; no reemplaza la constancia/auditoría
 * de aceptación que, en su caso, deba implementar el backend institucional.
 */
@Injectable({ providedIn: 'root' })
export class TermsAcceptanceService {
  private readonly storageKey = 'kardex.auth.terms.v1';
  private acceptedInMemory = false;

  isAccepted(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(this.storageKey) === KARDEX_TERMS_VERSION;
    } catch {
      return this.acceptedInMemory;
    }
  }

  accept(): void {
    this.acceptedInMemory = true;
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(this.storageKey, KARDEX_TERMS_VERSION);
    } catch {
      // El bloqueo sigue funcionando durante la vida de esta instancia.
    }
  }

  clear(): void {
    this.acceptedInMemory = false;
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(this.storageKey);
    } catch {
      // El estado en memoria ya fue invalidado.
    }
  }
}
