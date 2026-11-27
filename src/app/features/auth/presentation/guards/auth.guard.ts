import { HttpAuthRepository } from '../../infrastructure/http-auth.repository';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GetCurrentSessionUseCase } from '../../application/get-current-session.use-case';
import { KardexFlowService } from '../../../../core/navigation/kardex-flow.service';
import { TermsAcceptanceService } from '../../infrastructure/terms-acceptance.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(GetCurrentSessionUseCase).execute();
  if (session && inject(TermsAcceptanceService).isAccepted()) return true;

  return inject(Router).createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url, ...(inject(HttpAuthRepository).getStoredSession() && !session ? { sesion: 'expirada' } : {}) }
  });
};

export const guestGuard: CanActivateFn = () => {
  const session = inject(GetCurrentSessionUseCase).execute();
  const terms = inject(TermsAcceptanceService);
  if (session && terms.isAccepted()) return inject(Router).createUrlTree(['/consulta']);
  if (!session) terms.clear(); // Se requiere nueva aceptación en cada inicio de sesión.
  return true;
};

/** El expediente solo puede abrirse tras seleccionar un perfil validado. */
export const selectedProfileGuard: CanActivateFn = () => {
  const flow = inject(KardexFlowService);
  return flow.hasSelectedProfile()
    ? true
    : inject(Router).createUrlTree(['/consulta']);
};
