import { curpWorkspaceConsulta } from '../../../../registro/infrastructure/draft-workspace';
import { seccionesConsulta } from '../../../../registro/infrastructure/consulta-workspace';
import { mensajeConfirmacionGuardado } from './confirmacion-guardado';
import { aplicarRecuperacion } from '../../../../registro/infrastructure/kardex-recovery';
import { entornoLocal, esRutaEscritorioPruebas } from '../../../../registro/infrastructure/kardex-ruta-archivo';
import { personalPercent, personalSteps, personalChecks } from '../../../../registro/domain/models/registro-validation';
import { moduleProgress as calculateModuleProgress } from '../../../../expediente/domain/module-progress';
import { draftStorage, clearDraftWorkspace } from '../../../../registro/infrastructure/draft-workspace';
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
  readonly institutional = this.route.snapshot.data['consulta'] === true;
  readonly editMode = this.route.snapshot.data['edicion'] === true;
  readonly readOnly = this.institutional && !this.editMode;
  readonly rutaExpediente = this.editMode ? '/consulta/expediente/editar' : '/consulta/expediente';
  readonly selectedCurp = this.institutional ? curpWorkspaceConsulta() : this.flow.selectedCurp();
  readonly profileReady = this.institutional || this.flow.hasSelectedProfile();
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
    if (this.institutional) { this.draftLoading.set(false); return; }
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
    if (this.institutional || !this.profileReady || this.draftLoading() || this.deletingDraft() || this.savingFinal() || this.finalSaved()) return;
    this.savingFinal.set(true);
    this.finalStage.set('Recuperando captura local…');
    this.rejectedSections.set([]);
    this.incidencias.set([]);
    this.draftError.set('');
    this.completedMessage.set('');
    try {
      const draft = await this.local.loadDraft();
      if (!draft || !this.session) throw new Error('Primero guarda los datos personales del expediente.');
      const personalIssues = personalSteps.flatMap(step=>personalChecks(draft,step).issues);
      if (personalIssues.length) throw new Error('Datos personales: '+personalIssues.map(i=>i.label).join(' · '));
      if (this.selectedCurp && this.selectedCurp !== draft.curp.trim().toUpperCase()) throw new Error('La CURP seleccionada difiere de la del borrador.');
      const pendientes: string[] = [];
      const avisosAdaptacion: string[] = [];
      const erroresPreparacion: string[] = [];
      this.finalStage.set('Preparando JSON y validando catálogos…');
      const body = await buildKardexFinal(draft, this.session.userId, this.catalogos, pendientes, { borrador: this.borradorApi.cedulaAnterior, avisos: avisosAdaptacion, erroresPreparacion });
      let documentosSinCarga = false;
      if (entornoLocal()) {
        const tieneRutaDummy = (v: unknown): boolean => {
          if (Array.isArray(v)) return v.some(tieneRutaDummy);
          if (v && typeof v === 'object') return Object.entries(v).some(([k, item]) => k === 'ruta' ? esRutaEscritorioPruebas(item) : tieneRutaDummy(item));
          return false;
        };
        if (['formacionAcademica', 'profesionalizacion', 'estimulosReconocimientos'].some(k => tieneRutaDummy(body.secciones[k]))) {
          documentosSinCarga = true;
        }
      }
      const recovery = aplicarRecuperacion(body, '');
      avisosAdaptacion.push(...recovery.avisos);
      const faltantes = [...recovery.issues, ...erroresPreparacion.flatMap(incidenciasDeMensaje), ...validarKardexDefinitivo(body)];
      if (faltantes.length || erroresPreparacion.length) {
        this.mostrarIncidencias(faltantes);
        this.draftError.set(['Corrige las incidencias antes de guardar. No se ha enviado ninguna sección al servidor.', ...erroresPreparacion.filter(e=>!incidenciasDeMensaje(e).length)].join(' · '));
        const destinos = new Set(faltantes.map(x=>x.seccion+'/'+x.grupo));
        if (!recovery.issues.length && destinos.size===1 && !erroresPreparacion.some(e=>!incidenciasDeMensaje(e).length)) await this.corregir(faltantes[0]);
        return;
      }
      const aviso = pendientes.length ? 'Archivos pendientes de carga: ' + pendientes.join(', ') + '.' : '';
      this.finalStage.set('Esperando confirmación para guardar…');
      const mensaje = mensajeConfirmacionGuardado(pendientes.length > 0 || documentosSinCarga, avisosAdaptacion);
      if (!(await this.confirmation.ask('Confirmar guardado', mensaje, 'Guardar expediente'))) return;
      this.finalStage.set('Enviando Kardex al backend…');
      const capture = draftStorage(localStorage);
      const result = await this.borradorApi.guardarDefinitivo(body);
      this.finalSaved.set(true);
      capture.setItem('confirmacion', String(result.folio || result.idCedula || ''));
      this.flow.clear();
      const folio = result.folio || result.idCedula;
      const confirmacion = folio ? 'Kardex guardado. Identificador: '+folio : 'Kardex guardado.';
      await this.router.navigate(['/consulta'], { state: { confirmacion: [confirmacion,aviso].filter(Boolean).join(' ') } });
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
      clearDraftWorkspace();
      this.borradorId.set(null);
      this.rejectedSections.set([]);
      this.incidencias.set([]);
      this.flow.clear();
      await this.router.navigate(['/borradores'], { state: { confirmacion: 'Borrador eliminado correctamente.' } });
    } catch (error) {
      this.draftError.set(error instanceof Error ? error.message : 'No se pudo eliminar el borrador.');
    } finally { this.deletingDraft.set(false); }
  }

  private readJSON(key: string): unknown {
    if (typeof window === 'undefined') return null;
    try { return JSON.parse(draftStorage(localStorage).getItem(key) ?? 'null') as unknown; }
    catch { return null; }
  }

  private filled(value: unknown): boolean {
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && String(value).trim().length > 0;
  }

  private readProgress(): void {
    const draft = this.readJSON(DRAFT_KEY) as Partial<RegistroDraft> | null;
    const data = draft ?? {};
    const personal = personalSteps.map(step=>personalPercent(data,step));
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
      try { data = JSON.parse((storage && draftStorage(storage))?.getItem('kardex.modulos.v1.' + encodeURIComponent(this.session?.userId || 'invitado') + '.' + key) || '{}') || {}; } catch { return 0; }
      return calculateModuleProgress(key,MODULOS[key].groups,data);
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

  tieneDatos(key: RegistrationSection | undefined): boolean {
    const keys: Record<RegistrationSection,string> = {datos:'datosPersonales',reclutamiento:'reclutamientoSeleccion','condiciones-laborales':'condicionesLaborales','control-confianza':'controlConfianza','certificacion-individual':'certificacionIndividual','formacion-academica':'formacionAcademica',profesionalizacion:'profesionalizacion',estimulos:'estimulosReconocimientos',separacion:'separacionCargo','regimen-disciplinario':'regimenDisciplinario',salud:'salud'};
    const v = key ? seccionesConsulta()[keys[key]] : null;
    return Array.isArray(v) ? v.length > 0 : !!v && typeof v === 'object' && Object.keys(v).length > 0;
  }
  isRejected(key: RegistrationSection | undefined): boolean { return !!key && this.rejectedSections().includes(key); }

  percent(key: RegistrationSection | undefined): number { return key ? this.percentages()[key] ?? 0 : 0; }

  toggleSidebar(): void { this.sidebarOpen.update(open => !open); }

  closeMobileSidebar(): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false);
  }

  async logout(): Promise<void> {
    try { if (typeof window !== 'undefined') draftStorage(sessionStorage).removeItem('kardex.modulos.v1.' + encodeURIComponent(this.session?.userId || 'invitado') + '.salud'); this.flow.clear(); await this.signOutUseCase.execute(); }
    finally { await this.router.navigate(['/login']); }
  }
}
