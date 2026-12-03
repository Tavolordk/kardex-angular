import { personasDesdeRespuesta, type FiltrosPersonas, type PersonaConsulta } from '../domain/models/consulta-personas';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { interpretarRenapo, type RenapoResultado } from '../domain/models/consulta-identidad';
import { prepararFiltrosConsulta, expedientesDesdeRespuesta, type FiltrosExpediente, type ExpedienteConsulta } from '../domain/models/consulta-expediente';
import { GetCurrentSessionUseCase } from '../../auth/application/get-current-session.use-case';

interface ApiResponse<T> { success: boolean; message?: string | null; data?: T | null; errors?: string[] | null; }
export interface Conteos { totalRegistros?: number | null; totalRegistrosMesActual?: number | null; }
export interface SearchPerson { existe: boolean; curp?: string | null; origen?: string | null; nombreCompleto?: string | null; nombre?: string | null; primerApellido?: string | null; segundoApellido?: string | null; fechaNacimiento?: string | null; }
export interface RenapoPerson { curp?: string | null; nombreCompleto?: string | null; nombre?: string | null; primerApellido?: string | null; segundoApellido?: string | null; sexo?: string | null; fechaNacimiento?: string | null; nacionalidad?: string | null; mensajeRenapo?: string | null; statusOperacion?: string | null; tipoError?: string | null; codigoError?: string | null; }
@Injectable({providedIn:'root'})
export class KardexConsultaApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(GetCurrentSessionUseCase);
  private headers(): HttpHeaders {
    const token = this.session.execute()?.accessToken;
    if (!token) throw new Error('Sesión no disponible. Inicie sesión nuevamente.');
    return new HttpHeaders({Authorization: `Bearer ${token}`});
  }
  private unwrap<T>(response: ApiResponse<T>): T | null {
    if (response?.success !== true) throw new Error(response?.message || 'La consulta no fue confirmada por el servidor.');
    return response.data ?? null;
  }
  async consultaPersonas(filtros: FiltrosPersonas): Promise<PersonaConsulta[]> {
    const response = await firstValueFrom(this.http.post<ApiResponse<unknown>>('/api/consulta/Consulta/consulta-personas', filtros, {headers:this.headers()}).pipe(timeout(30000)));
    return personasDesdeRespuesta(this.unwrap(response), filtros);
  }
  // Contrato provisional: confirmar método y filtros con el Swagger de Consulta.
  async consultaCompleta(filtros: FiltrosExpediente): Promise<ExpedienteConsulta[]> {
    const body = prepararFiltrosConsulta(filtros);
    const response = await firstValueFrom(this.http.post<ApiResponse<unknown>>('/api/consulta/Consulta/consulta-completa', body, {headers:this.headers()}).pipe(timeout(30000)));
    return expedientesDesdeRespuesta(this.unwrap(response), body);
  }
  async conteos(): Promise<Conteos> {
    const response = await firstValueFrom(this.http.get<ApiResponse<Conteos>>('/api/consulta/Consulta/conteos', {headers:this.headers()}).pipe(timeout(15000)));
    const data = this.unwrap(response);
    if (!data) throw new Error('No se recibieron los conteos.');
    return data;
  }
  async searchPerson(curp: string): Promise<SearchPerson> {
    const response = await firstValueFrom(this.http.post<ApiResponse<SearchPerson>>('/api/consulta/Consulta/search-person', {curp}, {headers:this.headers()}).pipe(timeout(15000)));
    const data = this.unwrap(response);
    if (typeof data?.existe !== 'boolean') throw new Error('No se confirmó si la CURP existe.');
    if (data.curp && data.curp.trim().toUpperCase() !== curp) throw new Error('La respuesta no corresponde a la CURP consultada.');
    return data;
  }
  async renapo(curp: string): Promise<RenapoResultado> {
    const response = await firstValueFrom(this.http.post<ApiResponse<RenapoPerson>>('/api/consulta/Renapo/curp', {curp}, {headers:this.headers()}).pipe(timeout(20000)));
    return interpretarRenapo(response, curp);
  }
}
