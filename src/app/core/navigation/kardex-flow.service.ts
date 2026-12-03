import { Injectable, inject } from '@angular/core';
import { activeDraft } from '../../features/registro/infrastructure/draft-workspace';

import { GetCurrentSessionUseCase } from '../../features/auth/application/get-current-session.use-case';

type FlowState = { validatedCurp?: string; selectedCurp?: string; captureId?: string };

/** Estado de navegación del cliente; no sustituye una validación institucional. */
@Injectable({ providedIn: 'root' })
export class KardexFlowService {
  private readonly sessionUseCase = inject(GetCurrentSessionUseCase);

  private get key(): string {
    const session = this.sessionUseCase.execute();
    return `kardex.flow.v1.${encodeURIComponent(session?.userId ?? 'anonymous')}.${encodeURIComponent(session?.sid ?? 'current')}`;
  }

  private read(): FlowState {
    if (typeof sessionStorage === 'undefined') return {};
    try {
      const saved = JSON.parse(sessionStorage.getItem(this.key) || '{}') as FlowState;
      return saved && typeof saved === 'object' ? saved : {};
    } catch { return {}; }
  }

  private write(state: FlowState): void {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(this.key, JSON.stringify(state));
  }

  /** Abre el menú de captura sin afirmar que exista un perfil validado. */
  beginCapture(): void { this.write({ captureId: activeDraft() }); }
  hasCapture(): boolean {
    const id = this.read().captureId;
    return !!id && id === activeDraft();
  }
  canOpenMenu(): boolean { return this.hasSelectedProfile() || this.hasCapture(); }

  isValidated(): boolean { return !!this.read().validatedCurp; }
  selectedCurp(): string | null { return this.read().selectedCurp || null; }
  hasSelectedProfile(): boolean { return !!this.read().selectedCurp; }
  isProfileValidated(curp: string): boolean { return this.read().validatedCurp === curp.trim().toUpperCase(); }

  confirmInitialReview(curp: string): void {
    this.write({ captureId: this.read().captureId, validatedCurp: curp.trim().toUpperCase() });
  }

  selectProfile(curp: string): boolean {
    const normalized = curp.trim().toUpperCase();
    if (!this.isProfileValidated(normalized)) return false;
    this.write({ captureId: this.read().captureId, validatedCurp: normalized, selectedCurp: normalized });
    return true;
  }

  invalidateReview(): void { this.write({ captureId: this.read().captureId }); }
  clear(): void {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(this.key);
  }
}
