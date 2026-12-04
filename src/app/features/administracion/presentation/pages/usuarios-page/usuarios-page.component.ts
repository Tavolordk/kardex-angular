import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, HostListener, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { GetCurrentSessionUseCase } from '../../../../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../../../../auth/application/sign-out.use-case';
import { InstitutionalHeaderComponent } from '../../../../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../../../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../../../../shared/ui/section-header/section-header.component';
import { UsuariosIconsComponent } from './usuarios-icons.component';

import { esCuentaActual, errorCambioUsuario, idUsuarioValido } from '../../../domain/proteccion-cuenta';
import { UsuariosApiService, UsuarioListado } from '../../../infrastructure/usuarios-api.service';

interface OpcionUsuario { id: number; descripcion: string; }

const ROLES_ASIGNABLES: readonly OpcionUsuario[] = [
  { id: 1, descripcion: 'ADMIN' },
];

const ENTIDADES: readonly OpcionUsuario[] = [
  { id: 1, descripcion: 'AGUASCALIENTES' },
  { id: 2, descripcion: 'BAJA CALIFORNIA' },
  { id: 3, descripcion: 'BAJA CALIFORNIA SUR' },
  { id: 4, descripcion: 'CAMPECHE' },
  { id: 5, descripcion: 'COAHUILA DE ZARAGOZA' },
  { id: 6, descripcion: 'COLIMA' },
  { id: 7, descripcion: 'CHIAPAS' },
  { id: 8, descripcion: 'CHIHUAHUA' },
  { id: 9, descripcion: 'CIUDAD DE MÉXICO' },
  { id: 10, descripcion: 'DURANGO' },
  { id: 11, descripcion: 'GUANAJUATO' },
  { id: 12, descripcion: 'GUERRERO' },
  { id: 13, descripcion: 'HIDALGO' },
  { id: 14, descripcion: 'JALISCO' },
  { id: 15, descripcion: 'MÉXICO' },
  { id: 16, descripcion: 'MICHOACÁN DE OCAMPO' },
  { id: 17, descripcion: 'MORELOS' },
  { id: 18, descripcion: 'NAYARIT' },
  { id: 19, descripcion: 'NUEVO LEÓN' },
  { id: 20, descripcion: 'OAXACA' },
  { id: 21, descripcion: 'PUEBLA' },
  { id: 22, descripcion: 'QUERÉTARO' },
  { id: 23, descripcion: 'QUINTANA ROO' },
  { id: 24, descripcion: 'SAN LUIS POTOSÍ' },
  { id: 25, descripcion: 'SINALOA' },
  { id: 26, descripcion: 'SONORA' },
  { id: 27, descripcion: 'TABASCO' },
  { id: 28, descripcion: 'TAMAULIPAS' },
  { id: 29, descripcion: 'TLAXCALA' },
  { id: 30, descripcion: 'VERACRUZ DE IGNACIO DE LA LLAVE' },
  { id: 31, descripcion: 'YUCATÁN' },
  { id: 32, descripcion: 'ZACATECAS' },
];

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

  private readonly api = inject(UsuariosApiService);
  private readonly obtenerSesion = inject(GetCurrentSessionUseCase);
  readonly session = this.obtenerSesion.execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly usuarios = signal<UsuarioListado[]>([]);
  readonly busqueda = signal('');
  readonly filtroRol = signal('Todos');
  readonly modal = signal<'formulario' | 'eliminar' | 'guardado' | null>(null);
  readonly editando = signal<UsuarioListado | null>(null);
  readonly porEliminar = signal<UsuarioListado | null>(null);
  readonly enviado = signal(false);
  readonly errorFormulario = signal('');
  readonly mensajeGuardado = signal('');
  readonly aviso = signal('');

  readonly rolesAsignables = ROLES_ASIGNABLES;
  readonly entidades = ENTIDADES;
  readonly formulario = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    primerApellido: ['', [Validators.required, Validators.maxLength(100)]],
    segundoApellido: ['', [Validators.maxLength(100)]],
    numeroEmpleado: ['', [Validators.maxLength(30)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    celular: ['', [Validators.pattern(/^\d{10}$/)]],
    rol: ['', [Validators.required, Validators.pattern(/^[1-9]\d*$/), Validators.max(2147483647)]],
    entidad: ['', [Validators.pattern(/^[1-9]\d*$/), Validators.max(2147483647)]]
  });

  readonly pagina = signal(1);
  readonly totalPaginas = signal(0);
  readonly total = signal(0);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly errorLista = signal('');
  readonly roles = computed(() => [...new Set(this.usuarios().map(u => u.rolUsuario).filter((r): r is string => !!r))]);
  readonly capturistas = computed(() => this.usuarios().filter(u => this.normalizar(u.rolUsuario ?? '') === 'capturista').length);
  readonly supervisores = computed(() => this.usuarios().filter(u => this.normalizar(u.rolUsuario ?? '') === 'supervisor').length);
  readonly filtrados = computed(() => {
    const texto = this.normalizar(this.busqueda().trim());
    return this.usuarios().filter(u => {
      if (this.filtroRol() !== 'Todos' && u.rolUsuario !== this.filtroRol()) return false;
      return !texto || this.normalizar([
        u.nombre, u.primerApellido, u.segundoApellido, u.numeroEmpleado, u.correoElectronico, u.celular, u.rolUsuario
      ].join(' ')).includes(texto);
    });
  });

  esMiCuenta(usuario: UsuarioListado): boolean {
    return esCuentaActual(this.obtenerSesion.execute()?.userId, usuario.idUsuario);
  }

  sesionIdentificada(): boolean {
    const actual = this.obtenerSesion.execute();
    return !!actual?.accessToken && esCuentaActual(actual.userId, this.session?.userId);
  }

  puedeAdministrar(usuario: UsuarioListado): boolean {
    return this.sesionIdentificada() && idUsuarioValido(usuario.idUsuario) !== null && !this.esMiCuenta(usuario);
  }

  private validarCambio(objetivo: unknown, permiteAlta = false): string | null {
    if (!this.sesionIdentificada()) return 'No se pudo identificar la sesión actual. Vuelve a iniciar sesión.';
    return errorCambioUsuario(this.obtenerSesion.execute()?.userId, objetivo, permiteAlta);
  }

  private permitirAbrir(objetivo: unknown, permiteAlta = false): boolean {
    const error = this.validarCambio(objetivo, permiteAlta);
    if (error) { this.aviso.set(error); return false; }
    return true;
  }

  getNombreCompleto(usuario: UsuarioListado): string {
    return [usuario.nombre, usuario.primerApellido, usuario.segundoApellido].filter(Boolean).join(' ');
  }

  getIniciales(usuario: UsuarioListado): string {
    return (((usuario.nombre ?? '').trim()[0] ?? '') + ((usuario.primerApellido ?? '').trim()[0] ?? '')).toLocaleUpperCase('es-MX');
  }

  cambiarBusqueda(event: Event): void { this.busqueda.set((event.target as HTMLInputElement).value); }
  cambiarRol(event: Event): void { this.filtroRol.set((event.target as HTMLSelectElement).value); }

  abrirRegistro(): void {
    if (!this.permitirAbrir(null, true)) return;
    this.editando.set(null);
    this.formulario.enable();
    this.formulario.reset();
    this.prepararFormulario();
    this.modal.set('formulario');
  }

  abrirEdicion(usuario: UsuarioListado): void {
    if (!this.permitirAbrir(usuario.idUsuario)) return;
    this.editando.set(usuario);
    this.formulario.enable();
    this.formulario.reset();
    const campos = {
      nombre: usuario.nombre, primerApellido: usuario.primerApellido,
      segundoApellido: usuario.segundoApellido, numeroEmpleado: usuario.numeroEmpleado,
      correo: usuario.correoElectronico, celular: usuario.celular,
      rol: this.idCatalogo(usuario.rolUsuario, ROLES_ASIGNABLES),
      entidad: this.idCatalogo(usuario.entidad, ENTIDADES)
    };
    for (const campo of Object.keys(campos) as (keyof typeof campos)[]) {
      const control = this.formulario.controls[campo];
      const valor = campos[campo];
      if (valor == null || !String(valor).trim()) control.disable();
      else control.setValue(String(valor));
    }
    this.prepararFormulario();
    this.modal.set('formulario');
  }

  abrirEliminacion(usuario: UsuarioListado): void {
    if (!this.permitirAbrir(usuario.idUsuario)) return;
    this.errorFormulario.set('');
    this.porEliminar.set(usuario);
    this.modal.set('eliminar');
  }

  private dialogoActivo?: HTMLDialogElement;

  @ViewChild('dialogoUsuarios')
  set dialogoUsuarios(ref: ElementRef<HTMLDialogElement> | undefined) {
    this.dialogoActivo = ref?.nativeElement;
    if (this.dialogoActivo && !this.dialogoActivo.open) this.dialogoActivo.showModal();
  }

  cerrarDesdeFondo(event: MouseEvent): void {
    if (event.target === this.dialogoActivo) this.cerrarModal();
  }

  cerrarModal(): void {
    if (this.guardando()) return;
    this.dialogoActivo?.close();
    this.modal.set(null);
    this.porEliminar.set(null);
    this.editando.set(null);
    this.errorFormulario.set('');
  }

  @HostListener('document:keydown.escape')
  cerrarConEscape(): void { if (this.modal()) this.cerrarModal(); }

  ngOnInit(): void { void this.cargar(1); }

  async cargar(pagina: number): Promise<void> {
    if (this.cargando()) return;
    this.cargando.set(true);
    this.errorLista.set('');
    try {
      let datos = await this.api.listar(pagina, 20);
      if (pagina > Math.max(1, datos.totalPaginas)) {
        pagina = Math.max(1, datos.totalPaginas);
        datos = await this.api.listar(pagina, 20);
      }
      this.pagina.set(datos.numPagina || pagina);
      this.usuarios.set(datos.usuarios ?? []);
      this.total.set(datos.totalUsuarios);
      this.totalPaginas.set(datos.totalPaginas);
    } catch (error) {
      this.errorLista.set(error instanceof Error ? error.message : 'No se pudo consultar el directorio.');
    } finally { this.cargando.set(false); }
  }

  async registrarUsuario(): Promise<void> {
    if (this.guardando()) return;
    this.enviado.set(true);
    const f = this.formulario.value;
    const actual = this.editando();
    const error = this.validarCambio(actual ? actual.idUsuario : null, actual === null);
    if (error) { this.errorFormulario.set(error); return; }
    if (this.formulario.disabled) {
      this.errorFormulario.set('Este usuario no tiene campos disponibles para editar.');
      return;
    }
    if (this.formulario.invalid || (f.nombre !== undefined && !f.nombre.trim()) || (f.primerApellido !== undefined && !f.primerApellido.trim())
      || (f.rol !== undefined && !ROLES_ASIGNABLES.some(r => String(r.id) === f.rol))
      || (f.entidad && !ENTIDADES.some(e => String(e.id) === f.entidad))) {
      this.formulario.markAllAsTouched();
      this.errorFormulario.set('Revisa el nombre, los apellidos, el contacto y las selecciones de rol y entidad.');
      return;
    }
    await this.ejecutarCambio(async () => {
      await this.api.guardar({
        idUsuario: actual?.idUsuario ?? null,
        ...(f.nombre !== undefined && { nombre: f.nombre.trim() }),
        ...(f.primerApellido !== undefined && { primerApellido: f.primerApellido.trim() }),
        ...(f.segundoApellido !== undefined && { segundoApellido: f.segundoApellido.trim() || null }),
        ...(f.numeroEmpleado !== undefined && { numeroEmpleado: f.numeroEmpleado.trim() || null }),
        ...(f.correo !== undefined && { correoElectronico: f.correo.trim() || null }),
        ...(f.celular !== undefined && { celular: f.celular.trim() || null }),
        ...(f.rol !== undefined && { rolUsuario: Number(f.rol) }),
        ...(f.entidad !== undefined && { entidad: f.entidad ? Number(f.entidad) : null })
      });
    }, actual ? 'Usuario actualizado.' : 'Usuario registrado.');
  }

  async eliminarUsuario(): Promise<void> {
    const usuario = this.porEliminar();
    if (!usuario || this.guardando()) return;
    const error = this.validarCambio(usuario.idUsuario);
    if (error) { this.errorFormulario.set(error); return; }
    await this.ejecutarCambio(async () => {
      const resultado = await this.api.revocar(usuario.idUsuario);
      if (!resultado.bajaRealizada && resultado.activo !== false) {
        throw new Error('El servidor no confirmó la baja del usuario.');
      }
    }, 'Acceso revocado.');
  }

  private async ejecutarCambio(operacion: () => Promise<void>, mensaje: string): Promise<void> {
    this.guardando.set(true);
    this.errorFormulario.set('');
    try {
      await operacion();
    } catch (error) {
      this.errorFormulario.set(error instanceof Error ? error.message : 'No se pudo completar la operación.');
      return;
    } finally { this.guardando.set(false); }
    const esGuardado = this.modal() === 'formulario';
    this.cerrarModal();
    if (esGuardado) {
      this.mensajeGuardado.set(mensaje);
      this.modal.set('guardado');
    } else {
      this.aviso.set(mensaje);
    }
    await this.cargar(this.pagina());
  }

  private idCatalogo(valor: string | null, opciones: readonly OpcionUsuario[]): string {
    const texto = this.normalizar(String(valor ?? '').trim());
    if (!texto) return '';
    const opcion = opciones.find(o => this.normalizar(o.descripcion) === texto ||
      (/^\d+$/.test(texto) && o.id === Number(texto)));
    return opcion ? String(opcion.id) : '';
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

  private normalizar(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX');
  }
}
