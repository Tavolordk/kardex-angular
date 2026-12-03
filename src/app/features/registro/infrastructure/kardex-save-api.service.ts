import { activeDraft, draftStorage, curpWorkspaceConsulta } from './draft-workspace';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { GetCurrentSessionUseCase } from '../../auth/application/get-current-session.use-case';
import type { KardexFinal } from './kardex-final-values';
import { CedulaPayload } from './cedula-borrador.mapper';

interface ApiResponse<T> { success: boolean; message?: string | null; data?: T | null; errors?: string[] | null; }
interface BorradorResponse { idBorrador: number | null; seccion?: string | null; fechaGuardadoUtc?: string | null; expiraEnUtc?: string | null; }
interface BorradorRecuperado extends BorradorResponse { cedula?: CedulaPayload | null; }

@Injectable({ providedIn: 'root' })
export class KardexSaveApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(GetCurrentSessionUseCase);
  private readonly url = '/api/save/Save/cedula-temporal';
  private lastCedula: CedulaPayload | null = null;
  private knownRemoteState = false;
  private loadedScope = '';
  private scope(): string { return this.key() + '/' + activeDraft(); }

  get cedulaAnterior(): CedulaPayload | null { return this.loadedScope === this.scope() ? this.lastCedula : null; }

  private key(): string {
    const userId = this.session.execute()?.userId;
    if (!userId) throw new Error('La sesión terminó. Inicia sesión nuevamente para guardar el borrador.');
    return `kardex.save.idBorrador.v1:${userId}`;
  }
  get idBorrador(): number | null {
    if (typeof localStorage === 'undefined') return null;
    const raw = draftStorage(localStorage).getItem(this.key());
    const id = Number(raw);
    return raw && Number.isInteger(id) && id > 0 ? id : null;
  }
  private headers(): HttpHeaders {
    const token = this.session.execute()?.accessToken;
    if (!token) throw new Error('No hay un token de sesión válido. Inicia sesión nuevamente.');
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }
  private unwrap<T>(result: ApiResponse<T>, fallback: string): T {
    if (!result?.success || !result.data) throw new Error([result?.message,...(result?.errors ?? [])].filter(Boolean).join(' · ') || fallback);
    return result.data;
  }
  async save(seccion: string, cedula: CedulaPayload): Promise<BorradorResponse> {
    if (curpWorkspaceConsulta()) throw new Error('Expediente en modo consulta.');
    if (this.idBorrador && (!this.knownRemoteState || this.loadedScope !== this.scope())) {
      throw new Error('No se ha podido recuperar la versión vigente del borrador. Vuelve al menú y reintenta la carga antes de guardar, para evitar sobrescribir información.');
    }
    const scope = this.scope();
    try {
      const result = await firstValueFrom(this.http.post<ApiResponse<BorradorResponse>>(this.url, {
        idBorrador: this.idBorrador, seccion, cedula
      }, { headers: this.headers() }));
      if (scope !== this.scope()) throw new Error('Cambió el borrador activo.');
      const data = this.unwrap(result, 'El servicio no confirmó el guardado del borrador.');
      const id = Number(data.idBorrador ?? this.idBorrador);
      if (!Number.isInteger(id) || id <= 0) throw new Error('El servicio no devolvió un idBorrador válido.');
      draftStorage(localStorage).setItem(this.key(), String(id));
      this.lastCedula = cedula;
      this.loadedScope = this.scope(); this.knownRemoteState = true;
      return data;
    } catch (error) { throw this.message(error, 'No fue posible guardar el borrador en el servidor.'); }
  }
  async guardarDefinitivo(cedula: KardexFinal) {
    if (curpWorkspaceConsulta()) throw new Error('Expediente en modo consulta.');
    const id = this.idBorrador;
    if (id && (!this.knownRemoteState || this.loadedScope !== this.scope())) throw new Error('Recupera el borrador antes de guardar.');
    if (Number(this.session.execute()?.userId) !== cedula.idUsuario) throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
    try {
      const result = await firstValueFrom(this.http.post<ApiResponse<{ idCedula?: number; folio?: string }>>(
        '/api/save/End/cedula-completa', cedula, { headers: this.headers() }
      ));
      return this.unwrap(result, 'El servicio no confirmó el guardado de la cédula.');
    } catch (error) { throw this.message(error, 'No fue posible guardar el Kardex.'); }
  }

  async get(): Promise<BorradorRecuperado | null> {
    const id = this.idBorrador;
    if (!id) { this.lastCedula = null; this.loadedScope = this.scope(); this.knownRemoteState = true; return null; }
    const scope = this.scope();
    try {
      const result = await firstValueFrom(this.http.get<ApiResponse<BorradorRecuperado>>(`${this.url}/${id}`, { headers: this.headers() }));
      if (scope !== this.scope()) throw new Error('Cambió el borrador activo.');
      const data = this.unwrap(result, 'No se pudo recuperar el borrador.');
      if (!data.cedula || typeof data.cedula !== 'object') throw new Error('El borrador recuperado no contiene una cédula válida.');
      this.lastCedula = data.cedula;
      this.loadedScope = this.scope(); this.knownRemoteState = true;
      return data;
    } catch (error) {
      if (scope === this.scope() && error instanceof HttpErrorResponse && error.status === 404) {
        draftStorage(localStorage).removeItem(this.key());
        this.lastCedula = null;
        this.loadedScope = this.scope(); this.knownRemoteState = true;
        return null;
      }
      this.knownRemoteState = false;
      throw this.message(error, 'No fue posible recuperar el borrador del servidor.');
    }
  }
  async delete(draftId = activeDraft()): Promise<void> {
    if (curpWorkspaceConsulta()) throw new Error('Expediente en modo consulta.');
    const key = this.key();
    const storage = draftStorage(localStorage, draftId);
    const raw = storage.getItem(key);
    if (!raw) return;
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) throw new Error('El identificador del borrador no es válido.');
    const scope = key + '/' + draftId;
    try {
      const result = await firstValueFrom(this.http.delete<ApiResponse<BorradorResponse>>(`${this.url}/${id}`, { headers: this.headers() }));
      if (key !== this.key()) throw new Error('Cambió la sesión activa.');
      if (!result?.success) throw new Error(result?.message || result?.errors?.join(' · ') || 'El servidor no confirmó la eliminación.');
      storage.removeItem(key);
      if (this.loadedScope === scope) {
        this.lastCedula = null;
        this.knownRemoteState = true;
      }
    } catch (error) { throw this.message(error, 'No se pudo eliminar el borrador del servidor.'); }
  }
  private message(error: unknown, fallback: string): Error {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return new Error('Tu sesión no está autorizada. Inicia sesión de nuevo.');
      if (error.status === 0) return new Error('No hay conexión con KardexSaveApi. El avance permanece guardado localmente.');
      const body = error.error;
      const details: string[] = [];
      const append = (value: unknown, field = '') => {
        if (typeof value === 'string' && value.trim() && !value.trimStart().startsWith('<')) {
          details.push(field ? field + ': ' + value.trim() : value.trim());
        }
      };
      if (typeof body === 'string') append(body);
      if (body && typeof body === 'object') {
        append(body.message);
        append(body.detail);
        if (Array.isArray(body.errors)) body.errors.forEach((item: unknown) => append(item));
        else if (body.errors && typeof body.errors === 'object') {
          for (const [field, messages] of Object.entries(body.errors)) {
            for (const message of Array.isArray(messages) ? messages : [messages]) append(message, field);
          }
        }
        if (!details.length) append(body.title);
      }
      const trace = body?.traceId || error.headers.get('x-correlation-id') || error.headers.get('x-request-id');
      const detail = details.join(' · ') || 'El servidor no proporcionó detalles del error.';
      return new Error(fallback + ' HTTP ' + error.status + '. ' + detail + (trace ? ' Referencia: ' + trace : ''));
    }
    return error instanceof Error ? error : new Error(fallback);
  }
}
