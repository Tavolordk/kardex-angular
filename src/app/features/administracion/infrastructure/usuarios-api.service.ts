import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { idUsuarioValido, errorCambioUsuario } from '../domain/proteccion-cuenta';
import { GetCurrentSessionUseCase } from '../../auth/application/get-current-session.use-case';

export interface UsuarioListado {
  idUsuario: number;
  nombre: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
  numeroEmpleado: string | null;
  correoElectronico: string | null;
  celular: string | null;
  rolUsuario: string | null;
  entidad: string | null;
}

interface PaginaUsuarios {
  usuarios: UsuarioListado[] | null;
  numPagina: number;
  totalUsuarios: number;
  totalPaginas: number;
}

type GuardarUsuario = Partial<Omit<UsuarioListado, 'idUsuario' | 'rolUsuario' | 'entidad'>> & {
  idUsuario: number | null;
  rolUsuario?: number;
  entidad?: number | null;
};

interface Respuesta<T> {
  success: boolean;
  data: T | null;
  errors?: string[];
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class UsuariosApiService {
  private readonly http = inject(HttpClient);
  private readonly sesion = inject(GetCurrentSessionUseCase);
  private readonly base = '/api/users/Users';

  listar(numPagina: number, tamanoPagina: number) {
    return this.post<PaginaUsuarios>('users', { numPagina, tamanoPagina });
  }

  guardar(usuario: GuardarUsuario) {
    return this.post<{ idUsuario: number }>('new-user', usuario, { id: usuario.idUsuario, permiteAlta: true });
  }

  revocar(idUsuario: number) {
    return this.post<{ bajaRealizada: boolean; activo: boolean }>('revoke-user', { idUsuario }, { id: idUsuario });
  }

  private async post<T>(ruta: string, campos: object, objetivo?: { id: unknown; permiteAlta?: boolean }): Promise<T> {
    const sesion = this.sesion.execute();
    const idUsuarioEjecutor = idUsuarioValido(sesion?.userId);
    if (!sesion?.accessToken || idUsuarioEjecutor === null) {
      throw new Error('La sesión no contiene un identificador de usuario válido.');
    }
    if (objetivo) {
      const error = errorCambioUsuario(idUsuarioEjecutor, objetivo.id, objetivo.permiteAlta);
      if (error) throw new Error(error);
    }
    const headers = { Authorization: `Bearer ${sesion.accessToken}` };
    try {
      const respuesta = await firstValueFrom(this.http.post<Respuesta<T>>(
        `${this.base}/${ruta}`, { ...campos, idUsuarioEjecutor }, { headers }
      ));
      if (!respuesta?.success || respuesta.data == null) {
        throw new Error(this.mensaje(respuesta) || 'El servidor no confirmó la operación.');
      }
      return respuesta.data;
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        throw new Error(this.mensaje(error.error) || 'No se pudo completar la solicitud de usuarios.');
      }
      throw error;
    }
  }

  private mensaje(respuesta?: Partial<Respuesta<unknown>> | null): string {
    return [respuesta?.message, ...(Array.isArray(respuesta?.errors) ? respuesta.errors : [])].filter(Boolean).join(' ');
  }
}
