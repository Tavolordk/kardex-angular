import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { SessionMonitorService } from './session-monitor.service';

// No reintentar escrituras: el backend puede guardar parcialmente una cédula.
export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !request.url.startsWith('/api/') || request.url.startsWith('/api/login/')) return next(request);
  const monitor = inject(SessionMonitorService);
  return next(request).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && error.status === 401) monitor.rejectToken(token);
    return throwError(() => error);
  }));
};
