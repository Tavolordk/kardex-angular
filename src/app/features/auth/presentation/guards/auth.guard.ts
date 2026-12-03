import { cerrarWorkspaceConsulta, curpWorkspaceConsulta, iniciarEdicionConsulta, cancelarEdicionConsulta, esEdicionConsulta } from '../../../registro/infrastructure/draft-workspace';
import { ConfirmationService } from '../../../../shared/ui/confirmation-dialog/confirmation.service';
import { HttpAuthRepository } from '../../infrastructure/http-auth.repository';
import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
import { GetCurrentSessionUseCase } from '../../application/get-current-session.use-case';
import { KardexFlowService } from '../../../../core/navigation/kardex-flow.service';
import { TermsAcceptanceService } from '../../infrastructure/terms-acceptance.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(GetCurrentSessionUseCase).execute();
  const consulta = /^\/consulta\/expediente(?:[/?]|$)/.test(state.url);
  if (session && inject(TermsAcceptanceService).isAccepted()) {
    if (consulta) return curpWorkspaceConsulta() ? true : inject(Router).createUrlTree(['/consulta']);
    cerrarWorkspaceConsulta();
    return true;
  }
  cerrarWorkspaceConsulta();

  return inject(Router).createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url, ...(inject(HttpAuthRepository).getStoredSession() && !session ? { sesion: 'expirada' } : {}) }
  });
};

/** El modo edición no escribe en el servidor mientras no exista contrato de actualización. */
export const edicionExpedienteGuard: CanActivateFn = () => iniciarEdicionConsulta() ? true : inject(Router).createUrlTree(['/consulta']);
export const salirEdicionExpedienteGuard: CanDeactivateFn<unknown> = async (_component, _current, _state, next) => {
  if (/^\/consulta\/expediente\/editar(?:[/?]|$)/.test(next.url) || !esEdicionConsulta()) return true;
  if (!await inject(ConfirmationService).ask('Salir de la edición', 'Los cambios no se han guardado en el servidor. ¿Desea descartarlos?', 'Descartar cambios')) return false;
  cancelarEdicionConsulta(); return true;
};

export const guestGuard: CanActivateFn = () => {
  const session = inject(GetCurrentSessionUseCase).execute();
  const terms = inject(TermsAcceptanceService);
  if (session && terms.isAccepted()) return inject(Router).createUrlTree(['/panel-registro']);
  if (!session) terms.clear(); // Se requiere nueva aceptación en cada inicio de sesión.
  return true;
};

/** El menú de captura puede abrirse antes de identificar a la persona. */
export const captureMenuGuard: CanActivateFn = () => {
  const flow = inject(KardexFlowService);
  return flow.canOpenMenu() ? true : inject(Router).createUrlTree(['/consulta']);
};

/** Los módulos requieren un perfil validado. */
export const selectedProfileGuard: CanActivateFn = () => {
  const flow = inject(KardexFlowService);
  return flow.hasSelectedProfile()
    ? true
    : inject(Router).createUrlTree(['/consulta']);
};
