import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GetCurrentSessionUseCase } from '../../application/get-current-session.use-case';
import { KardexFlowService } from '../../../../core/navigation/kardex-flow.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(GetCurrentSessionUseCase).execute();
  if (session) return true;

  return inject(Router).createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url }
  });
};

export const guestGuard: CanActivateFn = () => {
  const session = inject(GetCurrentSessionUseCase).execute();
  return session ? inject(Router).createUrlTree(['/consulta']) : true;
};

/** El expediente solo puede abrirse tras seleccionar un perfil validado. */
export const selectedProfileGuard: CanActivateFn = () => {
  const flow = inject(KardexFlowService);
  return flow.hasSelectedProfile()
    ? true
    : inject(Router).createUrlTree(['/consulta']);
};
