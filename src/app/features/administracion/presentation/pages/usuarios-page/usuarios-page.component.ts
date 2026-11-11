import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { GetCurrentSessionUseCase } from '../../../../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../../../../auth/application/sign-out.use-case';
import { InstitutionalHeaderComponent } from '../../../../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../../../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../../../../shared/ui/section-header/section-header.component';
import { UsuariosIconsComponent } from './usuarios-icons.component';

export type RolUsuarioKardex = 'Capturista' | 'Supervisor';
export interface UsuarioKardex {
  id: number;
  inicialesFigma?: string;
  nombre: string;
  primerApellido: string;
  segundoApellido: string;
  numeroEmpleado: string;
  correo: string;
  celular: string;
  rol: RolUsuarioKardex;
  perfil: 'Kárdex';
  activo: boolean;
}

// Registros de referencia del diseño Figma. No representan respuestas de un servicio.
const USUARIOS_EJEMPLO: readonly UsuarioKardex[] = [
  { id: 1, inicialesFigma: 'WP', nombre: 'Wendy Paola', primerApellido: 'Soriano', segundoApellido: 'Cruz', numeroEmpleado: '001247', correo: 'wendy.soriano@sspc.gob.mx', celular: '5551907371', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 2, nombre: 'Cristopher', primerApellido: 'Abundiz', segundoApellido: 'Rodríguez', numeroEmpleado: '001248', correo: 'cristopher.abundiz@sspc.gob.mx', celular: '5511867853', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 3, nombre: 'María Fernanda', primerApellido: 'López', segundoApellido: 'García', numeroEmpleado: '001249', correo: 'maria.lopez@sspc.gob.mx', celular: '5552104386', rol: 'Capturista', perfil: 'Kárdex', activo: true },
  { id: 4, nombre: 'José Luis', primerApellido: 'Hernández', segundoApellido: 'Pérez', numeroEmpleado: '001250', correo: 'jose.hernandez@sspc.gob.mx', celular: '5557281094', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 5, nombre: 'Ana Sofía', primerApellido: 'Martínez', segundoApellido: 'Ruiz', numeroEmpleado: '001251', correo: 'ana.martinez@sspc.gob.mx', celular: '5524608791', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 6, nombre: 'Ricardo', primerApellido: 'Sánchez', segundoApellido: 'Torres', numeroEmpleado: '001252', correo: 'ricardo.sanchez@sspc.gob.mx', celular: '5543159026', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 7, nombre: 'Daniela', primerApellido: 'Ramírez', segundoApellido: 'Flores', numeroEmpleado: '001253', correo: 'daniela.ramirez@sspc.gob.mx', celular: '5530981742', rol: 'Capturista', perfil: 'Kárdex', activo: true },
  { id: 8, nombre: 'Miguel Ángel', primerApellido: 'González', segundoApellido: 'Díaz', numeroEmpleado: '001254', correo: 'miguel.gonzalez@sspc.gob.mx', celular: '5567093284', rol: 'Supervisor', perfil: 'Kárdex', activo: true },
  { id: 9, nombre: 'Laura Patricia', primerApellido: 'Mendoza', segundoApellido: 'Reyes', numeroEmpleado: '001255', correo: 'laura.mendoza@sspc.gob.mx', celular: '5581476053', rol: 'Supervisor', perfil: 'Kárdex', activo: true }
];

const DEMO_STORAGE_KEY = 'kardex.demo.gestion-usuarios.figma.v1';
function obtenerUsuariosDemostracion(): UsuarioKardex[] {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(DEMO_STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((item): item is UsuarioKardex =>
            !!item && typeof item === 'object' && typeof item.id === 'number' && typeof item.nombre === 'string' &&
            typeof item.correo === 'string' && (item.rol === 'Capturista' || item.rol === 'Supervisor'));
        }
      }
    } catch { /* Sin almacenamiento de sesión: usar referencia de Figma. */ }
  }
  return USUARIOS_EJEMPLO.map(user => ({ ...user }));
}

/** Diseño Figma: 1218:792, 1218:1038 y 1218:1347. Sin endpoints de usuarios proporcionados. */
@Component({
  selector: 'app-usuarios-page',
  standalone: true,
  imports: [InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent, UsuariosIconsComponent, ReactiveFormsModule],
  templateUrl: './usuarios-page.component.html',
  styleUrl: './usuarios-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UsuariosPageComponent {
  private readonly router = inject(Router);
  private readonly signOut = inject(SignOutUseCase);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly session = inject(GetCurrentSessionUseCase).execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly usuarios = signal<UsuarioKardex[]>(obtenerUsuariosDemostracion());
  readonly busqueda = signal('');
  readonly filtroPerfil = signal<'Kárdex' | 'Todos'>('Kárdex');
  readonly filtroRol = signal<'Todos' | RolUsuarioKardex>('Todos');
  readonly modal = signal<'formulario' | 'eliminar' | null>(null);
  readonly editando = signal<UsuarioKardex | null>(null);
  readonly porEliminar = signal<UsuarioKardex | null>(null);
  readonly enviado = signal(false);
  readonly errorFormulario = signal('');
  readonly aviso = signal('');

  readonly formulario = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    primerApellido: ['', [Validators.required, Validators.maxLength(100)]],
    segundoApellido: ['', [Validators.maxLength(100)]],
    numeroEmpleado: ['', [Validators.maxLength(30)]],
    correo: ['', [Validators.email, Validators.maxLength(254)]],
    celular: ['', [Validators.pattern(/^\d{10}$/)]],
    rol: ['', [Validators.required]]
  });

  readonly activos = computed(() => this.usuarios().filter(u => u.activo).length);
  readonly capturistas = computed(() => this.usuarios().filter(u => u.activo && u.rol === 'Capturista').length);
  readonly supervisores = computed(() => this.usuarios().filter(u => u.activo && u.rol === 'Supervisor').length);
  readonly filtrados = computed(() => {
    const texto = this.normalizar(this.busqueda().trim());
    return this.usuarios().filter(u => {
      if (this.filtroPerfil() !== 'Todos' && u.perfil !== this.filtroPerfil()) return false;
      if (this.filtroRol() !== 'Todos' && u.rol !== this.filtroRol()) return false;
      return !texto || this.normalizar([
        u.nombre, u.primerApellido, u.segundoApellido, u.numeroEmpleado, u.correo, u.celular, u.rol
      ].join(' ')).includes(texto);
    });
  });

  getNombreCompleto(usuario: UsuarioKardex): string {
    return [usuario.nombre, usuario.primerApellido, usuario.segundoApellido].filter(Boolean).join(' ');
  }

  getIniciales(usuario: UsuarioKardex): string {
    return usuario.inicialesFigma || ((usuario.nombre.trim()[0] ?? '') + (usuario.primerApellido.trim()[0] ?? '')).toLocaleUpperCase('es-MX');
  }

  cambiarBusqueda(event: Event): void { this.busqueda.set((event.target as HTMLInputElement).value); }
  cambiarPerfil(event: Event): void { this.filtroPerfil.set((event.target as HTMLSelectElement).value as 'Kárdex' | 'Todos'); }
  cambiarRol(event: Event): void { this.filtroRol.set((event.target as HTMLSelectElement).value as 'Todos' | RolUsuarioKardex); }

  abrirRegistro(): void {
    this.editando.set(null);
    this.formulario.reset({ nombre: '', primerApellido: '', segundoApellido: '', numeroEmpleado: '', correo: '', celular: '', rol: '' });
    this.prepararFormulario();
    this.modal.set('formulario');
  }

  abrirEdicion(usuario: UsuarioKardex): void {
    this.editando.set(usuario);
    this.formulario.reset({ nombre: usuario.nombre, primerApellido: usuario.primerApellido, segundoApellido: usuario.segundoApellido,
      numeroEmpleado: usuario.numeroEmpleado, correo: usuario.correo, celular: usuario.celular, rol: usuario.rol });
    this.prepararFormulario();
    this.modal.set('formulario');
  }

  abrirEliminacion(usuario: UsuarioKardex): void {
    this.porEliminar.set(usuario);
    this.modal.set('eliminar');
  }

  cerrarModal(): void {
    this.modal.set(null);
    this.porEliminar.set(null);
    this.editando.set(null);
    this.errorFormulario.set('');
  }

  @HostListener('document:keydown.escape')
  cerrarConEscape(): void { if (this.modal()) this.cerrarModal(); }

  registrarUsuario(): void {
    this.enviado.set(true);
    this.errorFormulario.set('');
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.errorFormulario.set('Revisa los campos obligatorios y el formato del correo o celular.');
      return;
    }
    const entrada = this.formulario.getRawValue();
    const actual = this.editando();
    const numeroEmpleado = entrada.numeroEmpleado.trim();
    const correo = entrada.correo.trim().toLocaleLowerCase('es-MX');
    const repetido = this.usuarios().find(u => u.id !== actual?.id &&
      (numeroEmpleado && u.numeroEmpleado === numeroEmpleado || correo && u.correo.toLocaleLowerCase('es-MX') === correo));
    if (repetido) {
      this.errorFormulario.set('Ya existe un usuario con ese número de empleado o correo electrónico.');
      return;
    }
    const user: UsuarioKardex = {
      id: actual?.id ?? Math.max(0, ...this.usuarios().map(u => u.id)) + 1,
      inicialesFigma: actual?.nombre === entrada.nombre.trim() && actual?.primerApellido === entrada.primerApellido.trim() ? actual.inicialesFigma : undefined,
      nombre: entrada.nombre.trim(), primerApellido: entrada.primerApellido.trim(),
      segundoApellido: entrada.segundoApellido.trim(), numeroEmpleado,
      correo, celular: entrada.celular.trim(), rol: entrada.rol as RolUsuarioKardex,
      perfil: 'Kárdex', activo: actual?.activo ?? true
    };
    this.actualizarUsuarios(actual ? this.usuarios().map(u => u.id === actual.id ? user : u) : [...this.usuarios(), user]);
    this.cerrarModal();
    this.aviso.set(actual ? 'Usuario actualizado en esta demostración.' : 'Usuario agregado en esta demostración.');
  }

  eliminarUsuario(): void {
    const user = this.porEliminar();
    if (!user) return;
    this.actualizarUsuarios(this.usuarios().filter(u => u.id !== user.id));
    this.cerrarModal();
    this.aviso.set('Usuario eliminado de esta demostración.');
  }

  toggleSidebar(): void { this.sidebarOpen.update(value => !value); }
  closeMobileSidebar(): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false);
  }

  async logout(): Promise<void> {
    try { await this.signOut.execute(); }
    finally { await this.router.navigateByUrl('/login'); }
  }

  private prepararFormulario(): void {
    this.enviado.set(false);
    this.errorFormulario.set('');
    this.formulario.markAsPristine();
    this.formulario.markAsUntouched();
    this.aviso.set('');
  }

  private actualizarUsuarios(usuarios: UsuarioKardex[]): void {
    this.usuarios.set(usuarios);
    if (typeof sessionStorage !== 'undefined') {
      try { sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(usuarios)); } catch { /* El demo sigue disponible en memoria. */ }
    }
  }

  private normalizar(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX');
  }
}
