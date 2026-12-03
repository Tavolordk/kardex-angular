import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, of, switchMap, throwError } from 'rxjs';
import { HttpAuthRepository } from './http-auth.repository';
import { SessionMonitorService } from './session-monitor.service';
import { deadline } from './session-policy';

export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !request.url.startsWith('/api/') || request.url.startsWith('/api/login/')) return next(request);

  const monitor = inject(SessionMonitorService);
  const repo = inject(HttpAuthRepository);
  const session = repo.getSession();
  if (!session || session.accessToken !== token) return throwError(() => new Error('La sesión cambió.'));

  const access = deadline(session.expiresAt) > Date.now() + 10_000 ? of(token) : from(monitor.renewForRequest(token));
  return access.pipe(switchMap(bearer => next(request.clone({
    setHeaders: { Authorization: `Bearer ${bearer}` }
  })).pipe(catchError((error: unknown) => {
    // Recuperar la sesión para la siguiente operación sin duplicar un guardado.
    if (error instanceof HttpErrorResponse && error.status === 401 && repo.getSession()?.accessToken === bearer) {
      void monitor.renewForRequest(bearer).catch(() => {});
    }
    return throwError(() => error);
  }))));
};
