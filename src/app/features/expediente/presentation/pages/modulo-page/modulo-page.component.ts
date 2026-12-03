import { erroresRegimenGrupo } from '../../../domain/regimen-required';
import { rutaDocumentoKardex, rutaEscritorioPruebas, esRutaEscritorioPruebas } from '../../../../registro/infrastructure/kardex-ruta-archivo';
import { groupProgress as calculateGroupProgress, moduleProgress as calculateModuleProgress } from '../../../domain/module-progress';
import { draftStorage } from '../../../../registro/infrastructure/draft-workspace';
import { HttpRegistroRepository } from '../../../../registro/infrastructure/http-registro.repository';
import { LocalStorageRegistroRepository } from '../../../../registro/infrastructure/local-storage-registro.repository';
import { ConfirmationService } from '../../../../../shared/ui/confirmation-dialog/confirmation.service';
import { CatalogosCapturaService } from '../../../../catalogos/infrastructure/catalogos-captura.service';
import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputCaseDirective } from '../../../../../shared/directives/input-case.directive';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { GetCurrentSessionUseCase } from '../../../../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../../../../auth/application/sign-out.use-case';
import { KardexFlowService } from '../../../../../core/navigation/kardex-flow.service';
import { InstitutionalHeaderComponent } from '../../../../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../../../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../../../../shared/ui/section-header/section-header.component';
import { CatalogosService } from '../../../../catalogos/infrastructure/catalogos.service';
import { CatalogoOption, CatalogoEndpoint } from '../../../../catalogos/domain/models/catalogo.model';
import { FieldConfig, GroupConfig, isModuloKey, MODULOS, ModuloConfig, ModuloKey } from '../../../domain/modulos.config';

interface RecordEntry { id: string; values: Record<string, string>; documentNames?: string[]; }
interface LocalModuleState {
  forms: Record<string, Record<string, string>>;
  records: Record<string, RecordEntry[]>;
  completed: Record<string, boolean>;
  // Archivos no se incluyen en el almacenamiento permanente: faltan endpoints de carga.
}
const createState = (): LocalModuleState => ({ forms: {}, records: {}, completed: {} });
const STORAGE_PREFIX = 'kardex.modulos.v1.';
const MIN_YEAR = '1900-01-01';

@Component({
  selector: 'app-modulo-page',
  standalone: true,
  imports: [FormsModule, InputCaseDirective, InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent],
  templateUrl: './modulo-page.component.html',
  styleUrl: './modulo-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ModuloPageComponent implements OnDestroy {
  private readonly confirmation = inject(ConfirmationService);
  private readonly borradorRepository = inject(HttpRegistroRepository);
  private readonly localRegistro = inject(LocalStorageRegistroRepository);
  readonly sincronizando = signal(false);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly captura = inject(CatalogosCapturaService);
  private readonly catalogos = inject(CatalogosService);
  private readonly signOutUseCase = inject(SignOutUseCase);
  private readonly flow = inject(KardexFlowService);
  private readonly sessionUseCase = inject(GetCurrentSessionUseCase);
  private readonly routeSubscription: Subscription;
  private readonly volatileFiles = new Map<string, File>();

  readonly editMode = this.route.snapshot.data['edicion'] === true;
  readonly readOnly = this.route.snapshot.data['consulta'] === true && !this.editMode;
  readonly session = this.sessionUseCase.execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly modulo = signal<ModuloConfig>(MODULOS['formacion-academica']);
  readonly activeTab = signal('estudios');
  readonly state = signal<LocalModuleState>(createState());
  readonly modalGroup = signal<string | null>(null);
  readonly editId = signal<string | null>(null);
  readonly modalValue = signal<Record<string, string>>({});
  readonly notice = signal('');
  readonly error = signal('');
  readonly invalidFields = signal<string[]>([]);
  readonly showHelp = signal(false);
  readonly recentSave = signal(false);
  readonly catalogOptions = signal<Partial<Record<CatalogoEndpoint, CatalogoOption[]>>>({});
  readonly catalogLoading = signal<CatalogoEndpoint[]>([]);
  catalogValues(field: FieldConfig): CatalogoOption[] { return field.catalogo ? this.catalogOptions()[field.catalogo] ?? [] : []; }
  private async loadCatalogs(key: ModuloKey): Promise<void> {
    const fields = MODULOS[key].groups.flatMap(group => [...group.fields,...(group.sections?.flatMap(section => [...section.fields]) ?? [])]);
    for (const field of fields) if (field.catalogoCaptura) void this.captura.cargar(field.catalogoCaptura);
    const endpoints = [...new Set(fields.map(field => field.catalogo).filter((endpoint): endpoint is CatalogoEndpoint => !!endpoint))];
    this.catalogLoading.set(endpoints);
    const results = await Promise.allSettled(endpoints.map(endpoint => this.catalogos.obtener(endpoint)));
    if (this.modulo().key !== key) return;
    const options: Partial<Record<CatalogoEndpoint, CatalogoOption[]>> = {};
    endpoints.forEach((endpoint, i) => { const result = results[i]; if(result.status === 'fulfilled' && result.value.length) options[endpoint] = result.value.filter(item => Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0); });
    this.catalogOptions.set(options);
    this.catalogLoading.set([]);
  }
  readonly visibleGroups = computed(() => {
    const key = this.modulo().key;
    const groups = this.modulo().groups;
    // Figma: académico = página continua; formación profesional y salud = pestañas.
    return groups.filter(group => {
      if (key === 'salud' && (this.activeTab() === 'fisico' || this.activeTab() === 'senas')) return group.key === 'fisico' || group.key === 'senas';
      return group.key === this.activeTab();
    });
  });
  readonly selectedGroup = computed(() => this.modulo().groups.find(g => g.key === this.modalGroup()) ?? null);
  readonly currentGroup = computed(() => this.modulo().groups.find(group => group.key === this.activeTab()) ?? null);
  readonly totalProgress = computed(() => {
    const groups = this.modulo().groups;
    return calculateModuleProgress(this.modulo().key,groups,this.state());
  });
  readonly storedInSession = computed(() => this.modulo().key === 'salud');
  readonly navigationGroups = computed(() => this.modulo().groups.filter(group =>
    this.modulo().key !== 'salud' || group.key !== 'senas'));
  readonly activeIndex = computed(() => this.navigationGroups().findIndex(group => group.key === this.activeTab()));
  readonly hasTabs = computed(() => this.navigationGroups().length > 1);
  readonly nextGroup = computed(() => this.navigationGroups()[this.activeIndex() + 1]);
  readonly trainingGroups = computed(() => this.modulo().groups.filter(g => g.key === 'inicial' || g.key === 'continua'));

  constructor() {
    this.routeSubscription = this.route.paramMap.subscribe(params => {
      const key = params.get('modulo') ?? '';
      if (!isModuloKey(key)) { void this.router.navigate(['/menu']); return; }
      this.configure(key);
    });
  }

  ngOnDestroy(): void { this.routeSubscription.unsubscribe(); if (typeof document !== 'undefined') document.body.style.overflow = ''; }

  private configure(key: ModuloKey): void {
    this.modulo.set(MODULOS[key]);
    const grupo = this.route.snapshot.queryParamMap.get('grupo');
    this.activeTab.set(MODULOS[key].groups.find(g=>g.key===grupo)?.key ?? MODULOS[key].groups[0].key);
    this.modalGroup.set(null);
    this.editId.set(null);
    this.modalValue.set({});
    const avisoCorreccion = typeof history !== 'undefined' ? history.state?.kardexValidacion : null;
    this.error.set(typeof avisoCorreccion === 'string' ? avisoCorreccion : '');
    this.notice.set('');
    this.invalidFields.set([]);
    this.volatileFiles.clear();
    this.state.set(this.restore(key));
    this.catalogOptions.set({});
    void this.loadCatalogs(key);
  }

  private moduleStorageKey(key: ModuloKey): string {
    return STORAGE_PREFIX + encodeURIComponent(this.session?.userId || 'invitado') + '.' + key;
  }

  private get storage(): Storage | null {
    if (typeof window === 'undefined') return null;
    // La información clínica es sensible: nunca persistirla en localStorage.
    return this.modulo().key === 'salud' ? window.sessionStorage : window.localStorage;
  }

  private restore(key: ModuloKey): LocalModuleState {
    if (typeof window === 'undefined') return createState();
    try {
      const storage = key === 'salud' ? window.sessionStorage : window.localStorage;
      const raw = JSON.parse(draftStorage(storage).getItem(this.moduleStorageKey(key)) || 'null') as Partial<LocalModuleState> | null;
      if (!raw || typeof raw !== 'object') return createState();
      return { forms: raw.forms || {}, records: raw.records || {}, completed: raw.completed || {} };
    } catch { return createState(); }
  }

  private persist(next: LocalModuleState, announce = false): void {
    if (this.readOnly) return;
    this.state.set(next);
    try {
      this.storage && draftStorage(this.storage).setItem(this.moduleStorageKey(this.modulo().key), JSON.stringify(next));
      if (announce) { this.recentSave.set(true); this.notice.set(this.storedInSession() ? 'Avance guardado en esta sesión del navegador. No se ha enviado al servidor.' : 'Avance guardado localmente en este dispositivo. No se ha enviado al servidor.'); }
    } catch {
      this.error.set('No se pudo guardar en el navegador. Libere espacio o habilite el almacenamiento antes de salir.');
    }
  }

  tabClick(group: GroupConfig): void {
    this.activeTab.set(group.key);
    requestAnimationFrame(() => document.getElementById('exp-heading')?.focus());
    this.notice.set(''); this.error.set(''); this.invalidFields.set([]);
  }
  groupProgress(group: GroupConfig): number {
    const state = this.state();
    if (group.documents && !group.fields.length) {
      const rows = this.trainingGroups().flatMap(g => this.entries(g)).filter(r => r.values['formacion'] === 'si');
      const ready = rows.filter(r => !!rutaDocumentoKardex(r.values['rutaDocumento'])).length;
      return rows.length ? Math.round(100 * ready / rows.length) : 0;
    }
    return calculateGroupProgress(group,state);
  }
  catalogPending(field: FieldConfig): boolean {
    if (field.catalogoCaptura) return !this.captura.opciones(field.catalogoCaptura).length;
    if (field.catalogo) return !this.catalogLoading().includes(field.catalogo) && !this.catalogValues(field).length;
    return false;
  }
  fieldRequired(field: FieldConfig): boolean { return !!field.required && (this.modulo().key === 'regimen-disciplinario' || !this.catalogPending(field)); }
  requiredFields(fields: readonly FieldConfig[], values: Record<string, string>): FieldConfig[] {
    return fields.filter(field => this.fieldRequired(field) && this.fieldVisible(field, values));
  }
  hasValue(value: string | undefined): boolean { return !!value?.toString().trim(); }
  fieldVisible(field: FieldConfig, values: Record<string, string>): boolean { return !field.dependsOn || values[field.dependsOn.key] === field.dependsOn.equals || (this.readOnly && !!values[field.key]); }
  fieldInvalid(group: string, field: FieldConfig): boolean { return this.invalidFields().includes(group + '.' + field.key); }
  inlineFieldValue(group: string, field: string): string { return this.state().forms[group]?.[field] ?? ''; }
  onInlineField(group: GroupConfig, field: FieldConfig, value: string): void {
    const current = this.state();
    const form = { ...(current.forms[group.key] ?? {}), [field.key]: value };
    if (this.modulo().key === 'salud' && group.key === 'fisico' && (field.key === 'estatura' || field.key === 'peso')) {
      const height = Number(form['estatura']) / 100, weight = Number(form['peso']);
      form['imc'] = height > 0 && weight > 0 ? (weight / (height * height)).toFixed(1) : '';
    }
    this.invalidFields.update(keys => keys.filter(key => key !== group.key + '.' + field.key));
    this.persist({ ...current, forms: { ...current.forms, [group.key]: form }, completed: { ...current.completed, [group.key]: false } });
  }

  private conPredeterminados(group: GroupConfig, values: Record<string,string>): Record<string,string> {
    const result = {...values};
    for (const field of [...group.fields, ...(group.sections?.flatMap(section => section.fields) ?? [])]) {
      const marker = '__catalogoPendiente_' + field.key;
      delete result[marker];
      if (!this.fieldVisible(field,values)) continue;
      if (this.catalogPending(field)) {
        // El borrador admite ausencia de catálogo. No fabricar un ID ni borrar una selección previa.
        result[marker] = 'si';
        continue;
      }
      if (field.catalogoCaptura) {
        result[field.key] = this.captura.valor(field.catalogoCaptura,values[field.key],!!field.required);
      }
    }
    return result;
  }

  private validationErrors(group: GroupConfig, values: Record<string, string>): string[] {
    const allFields = [...group.fields, ...((group.key !== 'condicion' || values['incapacidades'] === 'si') ? (group.sections?.flatMap(section => section.fields) || []) : [])];
    const errors = this.requiredFields(allFields, values).filter(field => !this.hasValue(values[field.key])).map(field => group.key + '.' + field.key);
    for (const field of allFields) {
      if (!this.fieldVisible(field, values) || this.catalogPending(field) || !this.hasValue(values[field.key])) continue;
      const val = values[field.key];
      if (this.esFolioProcedimiento(field) && !this.foliosProcedimiento().some(f => f.toUpperCase() === val.trim().toUpperCase())) errors.push(group.key + '.' + field.key);
      if (field.catalogo && !this.selectedId(field,val)) errors.push(group.key + '.' + field.key);
      if (field.catalogoCaptura && !this.captura.opciones(field.catalogoCaptura).some(item => String(item.id) === val || item.descripcion === val)) errors.push(group.key + '.' + field.key);
      if (field.type === 'number') {
        const n = Number(val);
        if (!Number.isFinite(n) || (field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) errors.push(group.key + '.' + field.key);
      }
      if (group.key === 'fisico' && ['peso','estatura'].includes(field.key) && !/^\d+(?:\.\d)?$/.test(val)) errors.push(group.key + '.' + field.key);
      if (field.type === 'date' && (val < MIN_YEAR || (group.key === 'fisico' && val > new Date().toISOString().slice(0,10)))) errors.push(group.key + '.' + field.key);
    }
    if (this.modulo().key === 'regimen-disciplinario') {
      errors.push(...erroresRegimenGrupo(group.key, values).map(key => group.key + '.' + key));
      if (group.key === 'resolucion') {
        const folio = (values['folioProceso'] ?? '').trim().toUpperCase();
        const inicio = (this.state().records['identificacion'] ?? []).find(r => (r.values['folio'] ?? '').trim().toUpperCase() === folio)?.values['fechaInicio'];
        if (inicio && values['fechaConclusion'] && values['fechaConclusion'] < inicio) errors.push(group.key + '.fechaConclusion');
      }
    }
    const pairs = [['inicio','termino'],['ingreso','egreso'],['fechaInicio','nombramiento'],['inicio','fin']];
    for (const [flag,start,end] of [['cuentaCautelares','inicioCautelar','finCautelar'],['correctivas','inicioCorrectiva','finCorrectiva'],['sanciones','inicioSancion','finSancion']]) if (values[flag] === 'si') pairs.push([start,end]);
    for (const [start,end] of pairs) if (values[start] && values[end] && values[end] < values[start]) errors.push(group.key + '.' + end);
    return [...new Set(errors)];
  }

  saveCurrentGroup(group: GroupConfig): void {
    const values = this.conPredeterminados(group,this.state().forms[group.key] || {});
    if (group.repeatable) { this.addRecord(group, values, null); return; }
    const errors = this.validationErrors(group, values);
    this.invalidFields.set(errors);
    if (errors.length) { this.error.set('Complete los campos obligatorios o corrija las fechas antes de finalizar el apartado.'); return; }
    const current = this.state();
    this.persist({ ...current, forms:{...current.forms,[group.key]:values}, completed: { ...current.completed, [group.key]: true } }, true);
    this.error.set('');
    if (Object.keys(values).some(k => k.startsWith('__catalogoPendiente_'))) this.notice.set('Apartado guardado provisionalmente. Hay catálogos pendientes de disponibilidad.');
  }

  foliosProcedimiento(): string[] {
    return [...new Set((this.state().records['identificacion'] ?? [])
      .map(record => (record.values['folio'] ?? '').trim()).filter(Boolean))];
  }
  esFolioProcedimiento(field: FieldConfig): boolean {
    return this.modulo().key === 'regimen-disciplinario' && field.key === 'folioProceso';
  }
  openModal(group: GroupConfig, row?: RecordEntry): void {
    if (this.readOnly && !row) return;
    this.modalGroup.set(group.key);
    this.editId.set(row?.id ?? null);
    const values = { ...(row?.values || {}) };
    // Compatibilidad con borradores anteriores que conservaban solamente el nombre.
    if (!values['nombreDocumento'] && row?.documentNames?.length) values['nombreDocumento'] = row.documentNames[0];
    if (this.modulo().key === 'regimen-disciplinario' && ['medidas','resolucion'].includes(group.key)) {
      const folios = this.foliosProcedimiento();
      const previo = (values['folioProceso'] ?? '').trim().toUpperCase();
      const encontrado = folios.find(f => f.toUpperCase() === previo);
      if (encontrado) values['folioProceso'] = encontrado;
      else if (!previo && folios.length === 1) values['folioProceso'] = folios[0];
    }
    this.modalValue.set(values);
    this.invalidFields.set([]);this.error.set('');this.notice.set('');
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
  }
  closeModal(): void {
    this.modalGroup.set(null);this.editId.set(null);this.modalValue.set({});this.invalidFields.set([]);
    this.releaseUnusedFiles();
    if (typeof document !== 'undefined') document.body.style.overflow = '';
  }
  onModalField(key: string,value: string): void { this.modalValue.update(prev => ({...prev,[key]:value}));this.invalidFields.set(this.invalidFields().filter(item => item !== this.modalGroup() + '.' + key)); }
  submitModal(): void {
    if (this.readOnly) return;
    const group = this.selectedGroup();
    if (!group) return;
    const values = this.modalValue();
    this.addRecord(group,values,this.editId());
  }
  private addRecord(group: GroupConfig,values: Record<string,string>, id: string|null): void {
    values = this.conPredeterminados(group,values);
    if (!this.documentVisible(group, values)) values = this.withoutDocument(values);
    if (this.documentRequired(group, values) && !this.documentName(values)) {
      this.error.set('Adjunte el documento probatorio de formación inicial antes de agregar el registro.'); return;
    }
    const errors = this.validationErrors(group,values);
    this.invalidFields.set(errors);
    if (errors.length) {
      const faltanMedidas = this.modulo().key === 'regimen-disciplinario' && erroresRegimenGrupo(group.key, values).some(k => ['cuentaCautelares','correctivas','sanciones'].includes(k));
      this.error.set(faltanMedidas ? 'El guardado definitivo requiere una medida cautelar, una medida correctiva y una sanción por procedimiento. Registre únicamente los datos que correspondan; si no existen, conserve el borrador.' : 'Complete los campos obligatorios y verifique los valores resaltados.'); return;
    }
    if (group.key === 'idiomas' && !this.hasValue(values['lengua']) && !this.hasValue(values['idioma'])) {
      this.error.set('Indique por lo menos una lengua nacional o un idioma extranjero.');return;
    }
    const current = this.state();
    const existing = current.records[group.key] || [];
    const entry: RecordEntry = { id: id ?? this.newId(), values: { ...values }, documentNames: values['nombreDocumento'] ? [values['nombreDocumento']] : [] };
    const records = id ? existing.map(record => record.id === id ? entry : record) : [ ...existing, entry ];
    this.persist({ ...current, records: { ...current.records, [group.key]: records }, forms: { ...current.forms, [group.key]: {} }, completed: { ...current.completed, [group.key]: true } }, true);
    this.error.set('');
    if (this.modalGroup()) this.closeModal();
    this.releaseUnusedFiles();
    if (Object.keys(values).some(k => k.startsWith('__catalogoPendiente_'))) this.notice.set('Registro guardado provisionalmente. Hay catálogos pendientes de disponibilidad.');
    if (this.documentName(values) && !rutaDocumentoKardex(values['rutaDocumento'])) this.notice.set('Registro conservado localmente. Documento pendiente de carga al servidor.');
  }
  async deleteRecord(group: GroupConfig,record: RecordEntry): Promise<void> {
    if (!(await this.confirmation.ask('Confirmar eliminación', '¿Eliminar este registro de ' + group.label + '?', 'Eliminar'))) return;
    const current = this.state();
    const records = (current.records[group.key] || []).filter(row => row.id !== record.id);
    this.persist({ ...current, records: { ...current.records, [group.key]: records }, completed: { ...current.completed, [group.key]: records.length > 0 } }, true);
    this.releaseUnusedFiles();
  }
  entries(group: GroupConfig): readonly RecordEntry[] { return this.state().records[group.key] || []; }
  valueLabel(value: string | undefined): string {
    if (!value) return '—';
    if (value === 'si') return 'Sí'; if(value === 'no') return 'No';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { const [year,month,day] = value.split('-'); return `${day}/${month}/${year}`; }
    return value;
  }
  consultaValor(field: FieldConfig, value: string): string {
    if (!value) return 'Sin datos';
    if (field.catalogoCaptura) return this.captura.opciones(field.catalogoCaptura).find(o=>String(o.id)===value || o.descripcion===value)?.descripcion ?? value;
    if (field.catalogo) return this.catalogValues(field).find(o=>String(o.id)===value || o.label===value)?.label ?? value;
    return this.valueLabel(value);
  }
  tableLabel(group:GroupConfig,key:string,value:string):string {
    const field=group.fields.find(f=>f.key===key);
    if (this.readOnly && field) return this.consultaValor(field,value);
    if (field?.catalogoCaptura) return this.captura.etiqueta(field.catalogoCaptura,value);
    if (field?.catalogo) return !value && this.catalogPending(field) ? 'SIN DATOS (pendiente)' : this.catalogValues(field).find(o=>String(o.id)===value || o.label===value)?.label ?? 'Fuera del catálogo vigente';
    return this.valueLabel(value);
  }
  selectedId(field:FieldConfig,value:string):string {
    const hit=this.catalogValues(field).find(o=>String(o.id)===value || o.label===value);
    return hit?.id == null ? '' : String(hit.id);
  }
  nameFor(group: GroupConfig,key: string): string { return group.fields.find(field => field.key === key)?.label || key; }
  showInitialInline(group: GroupConfig): boolean {
    return !this.readOnly && group.repeatable === true && this.entries(group).length === 0 && ((this.modulo().key === 'formacion-academica' && group.key !== 'idiomas') || this.modulo().key === 'estimulos' || this.modulo().key === 'separacion' || this.modulo().key === 'regimen-disciplinario');
  }
  onEscape(): void { if (this.modalGroup()) this.closeModal(); }
  toggleSidebar(): void { this.sidebarOpen.update(v => !v); }
  closeMobileSidebar(): void { if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false); }
  toggleHelp(): void { this.showHelp.update(v => !v); }
  goToMenu(): void { void this.router.navigateByUrl(this.editMode ? '/consulta/expediente/editar' : this.readOnly ? '/consulta/expediente' : '/menu'); }
  async saveDraft(): Promise<void> {
    if (this.readOnly) return;
    if(this.sincronizando()) return;
    this.persist(this.state(),true); this.error.set('');
    if (this.editMode) { this.notice.set('Cambios conservados en esta sesión. No se han enviado al servidor.'); return; }
    const state = this.state();
    const pending = [...Object.values(state.forms), ...Object.values(state.records).flatMap(rows => rows.map(row => row.values))].some(v => !!this.documentName(v) && !rutaDocumentoKardex(v['rutaDocumento']));
    if (pending) { this.notice.set('Borrador conservado localmente. Los comprobantes siguen pendientes de carga al servidor.'); return; }
    this.sincronizando.set(true);
    try {
      const draft=await this.localRegistro.loadDraft();
      if(!draft) throw new Error('Guarda primero los datos personales.');
      const secciones:Record<ModuloKey,string>={'formacion-academica':'formacionAcademica',profesionalizacion:'profesionalizacion',estimulos:'estimulosReconocimientos',separacion:'separacionCargo','regimen-disciplinario':'regimenDisciplinario',salud:'salud'};
      await this.borradorRepository.saveDraft(draft,secciones[this.modulo().key]);
      const capturas = [...Object.values(state.forms), ...Object.values(state.records).flatMap(rows => rows.map(row => row.values))];
      const avisos = ['Borrador sincronizado con el servidor.'];
      if (capturas.some(v => esRutaEscritorioPruebas(v['rutaDocumento']))) avisos.push('Rutas de escritorio de prueba; archivos no transferidos.');
      if (capturas.some(v => Object.keys(v).some(k => k.startsWith('__catalogoPendiente_')))) avisos.push('Catálogos pendientes: se requiere completar las referencias antes del guardado definitivo cuando sean obligatorias.');
      this.notice.set(avisos.join(' '));
    } catch(e) { this.error.set(e instanceof Error?e.message:'No se pudo sincronizar el borrador.'); }
    finally { this.sincronizando.set(false); }
  }
  async clearLocalCapture(): Promise<void> {
    if (this.readOnly || this.editMode) return;
    if (!(await this.confirmation.ask('Confirmar eliminación', '¿Borrar la captura local de este módulo? Esta acción no se puede deshacer.', 'Eliminar'))) return;
    try { this.storage && draftStorage(this.storage).removeItem(this.moduleStorageKey(this.modulo().key)); } catch { /* almacenamiento restringido */ }
    this.state.set(createState()); this.volatileFiles.clear();
    this.invalidFields.set([]); this.error.set(''); this.notice.set('Captura local borrada.');
  }
  async logout(): Promise<void> { try { if (typeof window !== 'undefined') draftStorage(sessionStorage).removeItem(this.moduleStorageKey('salud')); this.flow.clear(); await this.signOutUseCase.execute(); } finally { void this.router.navigate(['/login']); } }

  documentVisible(group: GroupConfig, values: Record<string,string>): boolean {
    return !!group.documents && group.fields.length > 0 &&
      (!['inicial','continua'].includes(group.key) || values['formacion'] === 'si');
  }
  documentRequired(group: GroupConfig, values: Record<string,string>): boolean {
    return group.key === 'inicial' && values['formacion'] === 'si' && !!values['egreso'];
  }
  documentName(values: Record<string,string>): string { return values['nombreDocumento'] || ''; }
  documentStatus(values: Record<string,string>): string {
    if (esRutaEscritorioPruebas(values['rutaDocumento'])) return 'Ruta de escritorio de prueba · archivo no cargado al servidor';
    if (rutaDocumentoKardex(values['rutaDocumento'])) return 'Ruta de servidor registrada';
    if (this.canPreviewDocument(values)) return 'Seleccionado · pendiente de carga al servidor';
    return 'Pendiente de carga · vuelva a seleccionar el archivo';
  }
  canPreviewDocument(values: Record<string,string>): boolean { return this.volatileFiles.has(values['documentoLocalId']); }
  private withoutDocument(values: Record<string,string>): Record<string,string> {
    const next = {...values};
    for (const key of ['rutaDocumento','nombreDocumento','tamanoDocumento','tipoDocumento','documentoLocalId']) delete next[key];
    return next;
  }
  private releaseUnusedFiles(): void {
    const current = this.state();
    const values = [...Object.values(current.forms), ...Object.values(current.records).flatMap(rows => rows.map(row => row.values)), this.modalValue()];
    const retained = new Set(values.map(v => v['documentoLocalId']).filter(Boolean));
    for (const id of this.volatileFiles.keys()) if (!retained.has(id)) this.volatileFiles.delete(id);
  }
  private updateDocument(group: GroupConfig, values: Record<string,string>, modal: boolean): void {
    if (modal) this.modalValue.set(values);
    else {
      const current = this.state();
      this.persist({...current, forms:{...current.forms,[group.key]:values}, completed:{...current.completed,[group.key]:false}});
    }
    this.releaseUnusedFiles();
  }
  onFileInput(event: Event, group: GroupConfig, modal = false): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const current = modal ? this.modalValue() : this.state().forms[group.key] || {};
    if (!this.documentVisible(group,current)) return;
    const extensionOk = /\.(pdf|jpe?g)$/i.test(file.name);
    const mimeOk = file.type === 'application/pdf' && /\.pdf$/i.test(file.name) || file.type === 'image/jpeg' && /\.jpe?g$/i.test(file.name);
    if (!extensionOk || !mimeOk || file.size <= 0 || file.size > 5 * 1024 * 1024) {
      this.error.set('Sólo se permiten archivos PDF o JPG no vacíos, de hasta 5 MB.'); return;
    }
    const id = this.newId();
    this.volatileFiles.set(id,file);
    // Ruta provisional solicitada para pruebas locales. No implica transferencia del archivo.
    this.updateDocument(group,{...this.withoutDocument(current),rutaDocumento:rutaEscritorioPruebas(file.name) ?? '',nombreDocumento:file.name,tamanoDocumento:String(file.size),tipoDocumento:file.type,documentoLocalId:id},modal);
    this.error.set('');
    this.notice.set(rutaEscritorioPruebas(file.name) ? 'Documento seleccionado. Se enviará una ruta de escritorio de prueba, sin cargar el archivo.' : 'Documento seleccionado. Pendiente de integrar el servicio de carga al servidor.');
  }
  removeDocument(group: GroupConfig, modal = false): void {
    const current = modal ? this.modalValue() : this.state().forms[group.key] || {};
    this.updateDocument(group,this.withoutDocument(current),modal);
  }
  previewDocument(values: Record<string,string>): void {
    const file = this.volatileFiles.get(values['documentoLocalId']);
    if (!file) { this.error.set('Vuelva a seleccionar el archivo para visualizarlo.'); return; }
    const url = URL.createObjectURL(file);
    window.open(url,'_blank','noopener,noreferrer');
    window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  documentSize(values: Record<string,string>):string { return this.formatFileSize(values['tamanoDocumento']); }
  formatFileSize(value:string):string {
    const size=Number(value);
    if (!value || !Number.isFinite(size) || size<0) return '';
    return size<1024 ? size+' B' : size<1024*1024 ? (size/1024).toFixed(1)+' KB' : (size/(1024*1024)).toFixed(2)+' MB';
  }
  previousTab(): void {
    const previous = this.navigationGroups()[this.activeIndex()-1];
    if (previous) this.tabClick(previous);
  }
  nextTab(): void {
    if (this.readOnly) { const next = this.nextGroup(); if (next) this.tabClick(next); else this.goToMenu(); return; }
    const next = this.nextGroup();
    if (next) this.tabClick(next);
    else this.goToMenu();
  }
  private newId():string { return `${Date.now()}-${Math.random().toString(36).slice(2,9)}`; }
}
