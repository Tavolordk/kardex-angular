import { ConfirmationService } from '../../../../../shared/ui/confirmation-dialog/confirmation.service';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ASSETS } from '../../../../../core/constants/assets';
import { GetCurrentSessionUseCase } from '../../../../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../../../../auth/application/sign-out.use-case';
import { KardexFlowService } from '../../../../../core/navigation/kardex-flow.service';
import { InstitutionalHeaderComponent } from '../../../../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../../../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../../../../shared/ui/section-header/section-header.component';
import { RegistroDraft } from '../../../../registro/domain/models/registro.model';
import { HttpRegistroRepository } from '../../../../registro/infrastructure/http-registro.repository';
import { MODULOS, ModuloKey } from '../../../../expediente/domain/modulos.config';
import { KardexSaveApiService } from '../../../../registro/infrastructure/kardex-save-api.service';

import { buildKardexFinal } from '../../../../registro/infrastructure/kardex-final.mapper';
import { LocalStorageRegistroRepository } from '../../../../registro/infrastructure/local-storage-registro.repository';
import { CatalogosService } from '../../../../catalogos/infrastructure/catalogos.service';

import { validarKardexDefinitivo, incidenciasDeMensaje, TITULOS_CORRECCION, IncidenciaKardex } from '../../../../registro/infrastructure/kardex-final-validation';

type RegistrationSection = 'datos' | 'reclutamiento' | 'condiciones-laborales' | 'control-confianza' | 'certificacion-individual' | ModuloKey;

interface MenuCard {
  title: string;
  description: string;
  section?: RegistrationSection;
  action: 'Actualizar' | 'Consultar';
  readonly newModule?: boolean;
}

const DRAFT_KEY = 'kardex.registro.draft.v2';
const REQUIRED: readonly (readonly (keyof RegistroDraft)[])[] = [
  ['curp', 'numeroNomina', 'nombres', 'primerApellido', 'fechaNacimiento', 'sexo', 'nacionalidad', 'entidadNacimiento', 'municipioNacimiento', 'estadoCivil'],
  ['entidadResidencia', 'municipioResidencia', 'calle', 'codigoPostal'],
  ['contactos'],
  ['photoDataUrl']
];

/** Figma: KARDEX-compartido, nodo 731:658 (Menú navegación). */
@Component({
  selector: 'app-menu-page',
  standalone: true,
  imports: [InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent, RouterLink],
  templateUrl: './menu-page.component.html',
  styleUrl: './menu-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MenuPageComponent implements OnInit {
  private readonly confirmation = inject(ConfirmationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly sessionUseCase = inject(GetCurrentSessionUseCase);
  private readonly signOutUseCase = inject(SignOutUseCase);
  private readonly flow = inject(KardexFlowService);
  private readonly borradorRepository = inject(HttpRegistroRepository);
  private readonly borradorApi = inject(KardexSaveApiService);

  readonly assets = ASSETS;
  readonly session = this.sessionUseCase.execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly percentages = signal<Partial<Record<RegistrationSection, number>>>({});
  readonly completedMessage = signal('');
  readonly borradorId = signal<number | null>(null);
  readonly selectedCurp = this.flow.selectedCurp();
  readonly draftError = signal('');
  readonly rejectedSections = signal<RegistrationSection[]>([]);
  readonly incidencias = signal<IncidenciaKardex[]>([]);
  readonly titulosCorreccion = TITULOS_CORRECCION;
  private mostrarIncidencias(items: IncidenciaKardex[]): void {
    this.incidencias.set(items);
    this.rejectedSections.set([...new Set(items.map(x=>x.seccion))]);
  }
  async corregir(item: IncidenciaKardex): Promise<void> {
    const card = this.menuCards.find(c=>c.section===item.seccion);
    const related = this.incidencias().filter(x=>x.seccion===item.seccion && x.grupo===item.grupo);
    const mensaje = (related.length?related:[item]).map(x=>x.campo+': '+x.mensaje).join(' · ');
    await this.router.navigate(card?.newModule?['/modulo',item.seccion]:['/registro'], {queryParams: card?.newModule?{grupo:item.grupo}:{seccion:item.seccion,grupo:item.grupo},state:{kardexValidacion:mensaje}});
  }
  readonly draftLoading = signal(true);
  readonly deletingDraft = signal(false);
  readonly menuCards: readonly MenuCard[] = [
    { title: 'Datos Personales', description: 'Captura inicial de información de la persona servidora pública', section: 'datos', action: 'Actualizar' },
    { title: 'Reclutamiento y selección', description: 'Historial, estatus y resolución del trámite de incorporación institucional.', section: 'reclutamiento', action: 'Actualizar' },
    { title: 'Condiciones laborales y prestaciones', description: 'Ubicación operativa, relación laboral, percepciones y beneficios institucionales.', section: 'condiciones-laborales', action: 'Actualizar' },
    { title: 'Control de confianza', description: 'Resultado y vigencia de las evaluaciones de control de confianza de la persona', section: 'control-confianza', action: 'Consultar' },
    { title: 'Certificación individual', description: 'Certificado individual y estándares de competencia acreditados por la persona', section: 'certificacion-individual', action: 'Consultar' },
    { title: 'Formación académica', description: 'Historial académico, grados, cédulas e idiomas del personal.', section: 'formacion-academica', action: 'Actualizar', newModule: true },
    { title: 'Profesionalización', description: 'Formación inicial, continua y sus comprobantes.', section: 'profesionalizacion', action: 'Actualizar', newModule: true },
    { title: 'Estímulos/reconocimientos', description: 'Registro de bonificaciones, distinciones otorgadas.', section: 'estimulos', action: 'Actualizar', newModule: true },
    { title: 'Separación del cargo', description: 'Registro de la conclusión de la relación administrativa.', section: 'separacion', action: 'Actualizar', newModule: true },
    { title: 'Régimen disciplinario', description: 'Medidas preventivas, resoluciones y sanciones del personal.', section: 'regimen-disciplinario', action: 'Actualizar', newModule: true },
    { title: 'Salud y bienestar', description: 'Datos físicos, incapacidades y perfil psicosocial.', section: 'salud', action: 'Actualizar', newModule: true }
  ];

  async ngOnInit(): Promise<void> {
    this.readProgress();
    try {
      await this.borradorRepository.loadDraft();
      this.borradorId.set(this.borradorApi.idBorrador);
      this.readProgress();
    } catch (error) {
      this.draftError.set(error instanceof Error ? error.message : 'No fue posible recuperar el borrador del servidor.');
    } finally { this.draftLoading.set(false); }
    const key = this.route.snapshot.queryParamMap.get('completada');
    const card = this.menuCards.find(item => item.section === key);
    if (card && card.section && this.percent(card.section) === 100) {
      this.completedMessage.set(`${card.title}: información guardada correctamente.`);
    }
  }

  private readonly catalogos = inject(CatalogosService);
  private readonly local = inject(LocalStorageRegistroRepository);
  readonly savingFinal = signal(false);
  readonly finalStage = signal('');
  readonly finalSaved = signal(false);
  async guardarKardex(): Promise<void> {
    if (this.draftLoading() || this.deletingDraft() || this.savingFinal() || this.finalSaved()) return;
    this.savingFinal.set(true);
    this.finalStage.set('Recuperando captura local…');
    this.rejectedSections.set([]);
    this.incidencias.set([]);
    this.draftError.set('');
    this.completedMessage.set('');
    try {
      const draft = await this.local.loadDraft();
      if (!draft || !this.session) throw new Error('Primero guarda los datos personales del expediente.');
      if (this.selectedCurp && this.selectedCurp !== draft.curp.trim().toUpperCase()) throw new Error('La CURP seleccionada difiere de la del borrador.');
      const pendientes: string[] = [];
      const avisosAdaptacion: string[] = [];
      const erroresPreparacion: string[] = [];
      this.finalStage.set('Preparando JSON y validando catálogos…');
      const body = await buildKardexFinal(draft, this.session.userId, this.catalogos, pendientes, { borrador: this.borradorApi.cedulaAnterior, avisos: avisosAdaptacion, erroresPreparacion });
      const faltantes = [...erroresPreparacion.flatMap(incidenciasDeMensaje), ...validarKardexDefinitivo(body)];
      if (faltantes.length || erroresPreparacion.length) {
        this.mostrarIncidencias(faltantes);
        this.draftError.set(['Corrige las incidencias antes de guardar. No se ha enviado ninguna sección al servidor.', ...erroresPreparacion.filter(e=>!incidenciasDeMensaje(e).length)].join(' · '));
        const destinos = new Set(faltantes.map(x=>x.seccion+'/'+x.grupo));
        if (destinos.size===1 && !erroresPreparacion.some(e=>!incidenciasDeMensaje(e).length)) await this.corregir(faltantes[0]);
        return;
      }
      const aviso = pendientes.length ? 'Archivos pendientes de carga: ' + pendientes.join(', ') + '.' : '';
      const confirmaciones = [
        aviso ? aviso + '\nNo se enviarán los adjuntos pendientes al guardado definitivo. Se conservarán en el borrador local. Úsalo solo para pruebas o cuando se autorice guardar sin el adjunto.' : '',
        ...new Set(avisosAdaptacion)
      ].filter(Boolean);
      // Una única confirmación evita cerrar y reutilizar el mismo diálogo
      // dentro del mismo ciclo de renderizado de Angular.
      if (confirmaciones.length) {
        this.finalStage.set('Esperando confirmación para guardar…');
        if (!(await this.confirmation.ask('Confirmar guardado definitivo', confirmaciones.join('\n\n'), 'Confirmar y guardar'))) return;
      }
      this.finalStage.set('Enviando Kardex al backend…');
      const result = await this.borradorApi.guardarDefinitivo(body);
      this.finalSaved.set(true);
      const folio = result.folio || result.idCedula;
      const confirmacion = folio ? 'Kardex guardado. Identificador: '+folio : 'Kardex guardado.';
      this.completedMessage.set([confirmacion,aviso].filter(Boolean).join(' '));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No fue posible guardar el Kardex.';
      this.draftError.set(message);
      const items = incidenciasDeMensaje(message);
      this.mostrarIncidencias(items);
      // Una falla del servidor puede implicar persistencia parcial: conservar el aviso en menú,
      // sin reintentos automáticos ni ocultar el mensaje original.
      if (!/HTTP|fall[oó] la (?:parte|secci[oó]n)|partes guardadas/i.test(message) && items.length && new Set(items.map(x=>x.seccion+'/'+x.grupo)).size===1) await this.corregir(items[0]);
    } finally { this.savingFinal.set(false); this.finalStage.set(''); }
  }

  async discardDraft(): Promise<void> {
    if (this.deletingDraft() || !this.borradorId()) return;
    if (!(await this.confirmation.ask('Confirmar eliminación', '¿Eliminar definitivamente el borrador del servidor y los datos locales capturados? Esta acción no se puede deshacer.', 'Eliminar'))) return;
    this.deletingDraft.set(true);
    this.draftError.set('');
    try {
      await this.borradorRepository.clearDraft();
      localStorage.removeItem('kardex.demo.reclutamiento.v2');
      const scope = 'kardex.modulos.v1.' + encodeURIComponent(this.session?.userId || 'invitado') + '.';
      for (const key of Object.keys(localStorage)) if (key.startsWith('kardex.demo.laboral.') || key.startsWith(scope)) localStorage.removeItem(key);
      for (const key of Object.keys(sessionStorage)) if (key.startsWith(scope)) sessionStorage.removeItem(key);
      this.borradorId.set(null);
      this.rejectedSections.set([]);
      this.incidencias.set([]);
      this.flow.clear();
      this.completedMessage.set('Borrador eliminado correctamente.');
      this.readProgress();
    } catch (error) {
      this.draftError.set(error instanceof Error ? error.message : 'No se pudo eliminar el borrador.');
    } finally { this.deletingDraft.set(false); }
  }

  private readJSON(key: string): unknown {
    if (typeof window === 'undefined') return null;
    try { return JSON.parse(window.localStorage.getItem(key) ?? 'null') as unknown; }
    catch { return null; }
  }

  private filled(value: unknown): boolean {
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && String(value).trim().length > 0;
  }

  private readProgress(): void {
    const draft = this.readJSON(DRAFT_KEY) as Partial<RegistroDraft> | null;
    const data = draft ?? {};
    const personal = REQUIRED.map(fields => {
      const complete = fields.filter(key => this.filled(data[key])).length;
      return Math.round(100 * complete / fields.length);
    });
    const processes = this.readJSON('kardex.demo.reclutamiento.v2');
    const laboral = (key: string) => this.readJSON('kardex.demo.laboral.' + key);
    const adscripciones = laboral('adscripciones');
    const laboralRequired = [
      Array.isArray(adscripciones) && adscripciones.length > 0 && adscripciones.every(a => !!a?.fechaInicioAdscripcion),
      this.filled(laboral('regimen')),
      this.filled(laboral('situacion')),
      this.filled(laboral('fechaCargo')),
      laboral('ingresoRegistrado') === true,
      this.filled(laboral('jornadas'))
    ];
    const standards = this.readJSON('kardex.demo.estandares.v2');
    const moduleProgress = (key: ModuloKey): number => {
      const storage = key === 'salud' ? (typeof window !== 'undefined' ? window.sessionStorage : null) : (typeof window !== 'undefined' ? window.localStorage : null);
      let data: { forms?: Record<string,Record<string,string>>; records?: Record<string,unknown[]>; completed?: Record<string,boolean> } = {};
      try { data = JSON.parse(storage?.getItem('kardex.modulos.v1.' + encodeURIComponent(this.session?.userId || 'invitado') + '.' + key) || '{}') || {}; } catch { return 0; }
      const groups = MODULOS[key].groups;
      if (!groups.length) return 0;
      return Math.round(groups.reduce((sum,group) => {
        if ((data.records?.[group.key]?.length || 0) > 0 || data.completed?.[group.key]) return sum + 100;
        const fields = group.fields.filter(field => field.required && (!field.dependsOn || data.forms?.[group.key]?.[field.dependsOn.key] === field.dependsOn.equals));
        if (!fields.length) return sum;
        const filled = fields.filter(field => !!data.forms?.[group.key]?.[field.key]?.trim()).length;
        return sum + Math.min(95, Math.round(100*filled/fields.length));
      }, 0) / groups.length);
    };
    this.percentages.set({
      datos: Math.round(personal.reduce((a, b) => a + b, 0) / personal.length),
      reclutamiento: this.filled(processes) ? 100 : 0,
      'condiciones-laborales': Math.round(100 * laboralRequired.filter(Boolean).length / laboralRequired.length),
      'control-confianza': 0, // Solo se obtiene desde ECCC; no inventar datos.
      'certificacion-individual': this.filled(standards) ? 100 : 0,
      'formacion-academica': moduleProgress('formacion-academica'),
      profesionalizacion: moduleProgress('profesionalizacion'),
      estimulos: moduleProgress('estimulos'),
      separacion: moduleProgress('separacion'),
      'regimen-disciplinario': moduleProgress('regimen-disciplinario'),
      salud: moduleProgress('salud')
    });
  }

  isRejected(key: RegistrationSection | undefined): boolean { return !!key && this.rejectedSections().includes(key); }

  percent(key: RegistrationSection | undefined): number { return key ? this.percentages()[key] ?? 0 : 0; }

  toggleSidebar(): void { this.sidebarOpen.update(open => !open); }

  closeMobileSidebar(): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false);
  }

  async logout(): Promise<void> {
    try { if (typeof window !== 'undefined') window.sessionStorage.removeItem('kardex.modulos.v1.' + encodeURIComponent(this.session?.userId || 'invitado') + '.salud'); this.flow.clear(); await this.signOutUseCase.execute(); }
    finally { await this.router.navigate(['/login']); }
  }
}
