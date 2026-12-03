import { draftStorage } from '../../../infrastructure/draft-workspace';
import { catalogoLocal } from '../../../../catalogos/domain/models/catalogos-locales';
import { ConfirmationService } from '../../../../../shared/ui/confirmation-dialog/confirmation.service';
import { claveOpcion, opcionSeleccionada, valorCatalogoVigente } from '../../../../catalogos/domain/models/seleccion-catalogo';
import { CatalogosCapturaService } from '../../../../catalogos/infrastructure/catalogos-captura.service';
import { ChangeDetectionStrategy, Component, inject, signal, output } from '@angular/core';
import { CatalogoOption, entidadRnpspId } from '../../../../catalogos/domain/models/catalogo.model';
import { CatalogosService } from '../../../../catalogos/infrastructure/catalogos.service';
import { fechaIso } from '../../../infrastructure/kardex-final-compat';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { InputCaseDirective } from '../../../../../shared/directives/input-case.directive';

type Section = 'adscripcion' | 'situacion' | 'armas' | 'percepciones' | 'prestaciones';
interface Adscripcion { fechaInicioAdscripcion: string; fechaFinAdscripcion?: string; placa: string; institucion: string; dependencia: string; entidad: string; municipio: string; jerarquia: string; estatus: string; }
interface Arma { tipo: string; licencia: string; fecha: string; vigencia: string; }
@Component({
 selector: 'app-condiciones-laborales', standalone: true,
 imports: [FormsModule, InputCaseDirective],
 templateUrl: './condiciones-laborales.component.html',
 styleUrl: './condiciones-laborales.component.scss',
 changeDetection: ChangeDetectionStrategy.OnPush
})
export class CondicionesLaboralesComponent {
  readonly editMode = inject(ActivatedRoute).snapshot.data['edicion'] === true;
  readonly readOnly = inject(ActivatedRoute).snapshot.data['consulta'] === true && !this.editMode;
  private readonly confirmation = inject(ConfirmationService);
  readonly captura = inject(CatalogosCapturaService);
 private readonly catalogos = inject(CatalogosService);
 readonly catalogError = signal('');
 readonly saveRequested = output<void>();
 readonly entidades = signal<CatalogoOption[]>([]);
 readonly municipiosAdscripcion = signal<CatalogoOption[]>([]);
 readonly claveOpcion = claveOpcion;
 jerarquiaSeleccionada(valor: string): string {
   const opcion = opcionSeleccionada(this.jerarquias(),valor);
   return opcion ? claveOpcion(opcion) : '';
 }
 descripcionJerarquia(valor: string): string {
   return opcionSeleccionada(this.jerarquias(),valor)?.label ?? 'Fuera del catálogo vigente';
 }
 readonly jerarquias = signal<CatalogoOption[]>([]);
 readonly tiposArma = signal<CatalogoOption[]>([]);
 readonly situacionesLaborales = signal<CatalogoOption[]>([]);
 readonly institucionesSociales = signal<CatalogoOption[]>([]);
 readonly institucionesVivienda = signal<CatalogoOption[]>([]);
 readonly mecanismosFinanciamiento = signal<CatalogoOption[]>([]);
 readonly tiposVivienda = signal<CatalogoOption[]>([]);
 private municipioRequest = 0;
 private fuenteGeografica: 'carto' | 'rnpsp' = 'rnpsp';

 private async loadCatalogos(): Promise<void> {
   const settled = await Promise.allSettled([
     this.catalogos.entidadesGeograficas(this.adscripcion.entidad),
     this.catalogos.jerarquiasRnpsp(),
     this.catalogos.tiposArmaRnpsp(),
     this.catalogos.situacionLaboral(),
     this.catalogos.institucionSeguroSocial(),
     this.catalogos.institucionSeguroSocialVivienda(),
     this.catalogos.mecanismoFinanciamiento(),
     this.catalogos.tipoVivienda()
   ]);
   const options = [this.entidades, this.jerarquias, this.tiposArma,
     this.situacionesLaborales, this.institucionesSociales, this.institucionesVivienda,
     this.mecanismosFinanciamiento, this.tiposVivienda];
   settled.forEach((item, i) => {
     if (item.status !== 'fulfilled') return;
     if (i === 0) {
       const geo = item.value as Awaited<ReturnType<CatalogosService['entidadesGeograficas']>>;
       this.entidades.set(geo.opciones);
       this.fuenteGeografica = geo.fuente;
     } else {
       options[i].set(item.value as CatalogoOption[]);
     }
   });
   if (settled.some(item => item.status === 'rejected'))
     this.catalogError.set('No fue posible cargar uno o más catálogos laborales.');
   await this.loadMunicipiosAdscripcion();
 }

 async onEntidadAdscripcionChange(): Promise<void> {
   this.adscripcion.municipio = '';
   await this.loadMunicipiosAdscripcion();
 }

 private async loadMunicipiosAdscripcion(): Promise<void> {
   const request = ++this.municipioRequest;
   this.municipiosAdscripcion.set([]);
   const id = entidadRnpspId(this.entidades(), this.adscripcion.entidad);
   if (id === null) {
     if (this.adscripcion.entidad && this.entidades().length)
       this.catalogError.set('La entidad seleccionada no contiene un identificador válido.');
     return;
   }
   try {
     const result = this.fuenteGeografica === 'carto'
       ? await this.catalogos.municipiosCarto(id)
       : await this.catalogos.municipiosRnpsp(id);
     if (request === this.municipioRequest) {
       this.municipiosAdscripcion.set(result);
       this.adscripcion.municipio=valorCatalogoVigente(result,this.adscripcion.municipio);
     }
   } catch {
     if (request !== this.municipioRequest) return;
     if (this.fuenteGeografica === 'carto') {
       try {
         const anteriores = await this.catalogos.entidadesRnpsp();
         const idAnterior = entidadRnpspId(anteriores, this.adscripcion.entidad);
         if (idAnterior !== null) {
           const municipios = await this.catalogos.municipiosRnpsp(idAnterior);
           if (request !== this.municipioRequest) return;
           this.fuenteGeografica = 'rnpsp';
           this.entidades.set(anteriores);
           this.municipiosAdscripcion.set(municipios);
           this.adscripcion.municipio=valorCatalogoVigente(municipios,this.adscripcion.municipio);
           return;
         }
       } catch { /* No intercambiar identificadores entre catálogos. */ }
     }
     this.catalogError.set('No se pudieron obtener los municipios de adscripción.');
   }
 }

 readonly tabs: {id: Section; label: string}[] = [
  {id:'adscripcion',label:'Adscripción'}, {id:'situacion',label:'Situación y condición laboral'},
  {id:'armas',label:'Portación laboral'}, {id:'percepciones',label:'Percepciones, vacaciones y nómina'},
  {id:'prestaciones',label:'Seguridad social y prestaciones'}
 ];
 readonly active = signal<Section>('adscripcion');
 readonly modal = signal<'adscripcion'|'armas'|null>(null);
 readonly adscripciones = signal<Adscripcion[]>(this.restore<Adscripcion[]>("adscripciones", []));
 readonly armas = signal<Arma[]>(this.restore<Arma[]>("armas", []));
 readonly jornadas = signal<string[]>(this.restore<string[]>("jornadas", []));
 readonly reingresos = signal<string[]>(this.restore<string[]>("reingresos", []));
 readonly feedback = signal('');
 readonly savedAt = signal(this.restore<string>('savedAt', ''));
 readonly editing = signal<number | null>(null);
 private restore<T>(key: string, fallback: T): T {
   try { return JSON.parse(draftStorage(localStorage).getItem('kardex.demo.laboral.' + key) || 'null') ?? fallback; }
   catch { return fallback; }
 }
 /** Incluye campos ngModel editados aunque el usuario no haya pulsado un guardar local. */
 captureDraft(): void { this.persist(); }
 private persist(): void {
   if (this.readOnly) return;
   try {
     const data: Record<string, unknown> = {adscripciones: this.adscripciones(), armas: this.armas(), jornadas: this.jornadas(), fechaVigenciaJornadaAnterior: this.fechaVigenciaJornadaAnterior, primaVacacional: this.primaVacacional, apoyosFamiliares: this.apoyosFamiliares, tipoApoyoFamiliares: this.tipoApoyoFamiliares, becaPersonal: this.becaPersonal, tipoBecaPersonal: this.tipoBecaPersonal, becaHijos: this.becaHijos, tipoBecaHijos: this.tipoBecaHijos, guarderia: this.guarderia, valesDespensa: this.valesDespensa, otrasPrestaciones: this.otrasPrestaciones, seguroVida: this.seguroVida, polizaSeguroVida: this.polizaSeguroVida, riesgosTrabajo: this.riesgosTrabajo, fondoRetiro: this.fondoRetiro, reingresos: this.reingresos(), ingreso: this.ingreso, ingresoRegistrado: this.ingresoRegistrado(), regimen: this.regimen, situacion: this.situacion, fechaCargo: this.fechaCargo, fechaFinCargo: this.fechaFinCargo, sueldo: this.sueldo, vacaciones: this.vacaciones, numeroNomina: this.numeroNomina, institucionSocial: this.institucionSocial, institucionVivienda: this.institucionVivienda, mecanismoFinanciamiento: this.mecanismoFinanciamiento, tipoVivienda: this.tipoVivienda, numeroSeguridadSocial: this.numeroSeguridadSocial, tipoPrestacion: this.tipoPrestacion, savedAt: this.savedAt()};
     for (const [key,value] of Object.entries(data)) draftStorage(localStorage).setItem('kardex.demo.laboral.' + key, JSON.stringify(value));
   } catch { /* Quota or storage unavailable */ }
 }
 editAdscripcion(index: number): void {
   this.editing.set(index);
   this.adscripcion = {...this.adscripciones()[index]};
   this.adscripcion.institucion=this.captura.valor('institucionAdscripcion',this.adscripcion.institucion,true);
   this.adscripcion.dependencia=this.captura.valor('dependenciaAdscripcion',this.adscripcion.dependencia,true);
   this.adscripcion.estatus=this.captura.valor('estatusAdscripcion',this.adscripcion.estatus,true);
   this.adscripcion.jerarquia=this.jerarquiaSeleccionada(this.adscripcion.jerarquia);
   this.adscripcion.entidad=valorCatalogoVigente(this.entidades(),this.adscripcion.entidad);
   if (!this.adscripcion.entidad) this.adscripcion.municipio='';
   this.modal.set('adscripcion');
   void this.loadMunicipiosAdscripcion();
 }
 editArma(index: number): void { this.editing.set(index); this.arma = {...this.armas()[index]}; this.arma.tipo=valorCatalogoVigente(this.tiposArma(),this.arma.tipo); this.modal.set('armas'); }
 async deleteItem(which: 'adscripcion' | 'armas' | 'jornadas' | 'reingresos', index: number): Promise<void> {
   if (!(await this.confirmation.ask('Confirmar eliminación', '¿Eliminar este registro de demostración?', 'Eliminar'))) return;
   if (which === 'adscripcion') this.adscripciones.update(v => v.filter((_, i) => i !== index));
   if (which === 'armas') this.armas.update(v => v.filter((_, i) => i !== index));
   if (which === 'jornadas') this.jornadas.update(v => v.filter((_, i) => i !== index));
   if (which === 'reingresos') this.reingresos.update(v => v.filter((_, i) => i !== index));
   this.persist(); this.feedback.set('Registro eliminado.');
 }
 validateForAdvance(): boolean {
   if (!this.canAdvance()) {
     this.feedback.set('Para continuar registre una adscripción con fecha de inicio, régimen, situación, fecha de inicio en el cargo, fecha de ingreso inicial y una jornada con días de descanso.');
     return false;
   }
   this.persist(); this.feedback.set('Datos obligatorios completos.'); return true;
 }
 canAdvance(): boolean { return this.adscripciones().length > 0 && this.adscripciones().every(a => !!a.fechaInicioAdscripcion) && !!this.regimen && !!this.situacion && !!this.fechaCargo && this.ingresoRegistrado() && this.jornadas().length > 0; }

 readonly jornadaAbierta = signal(false);
 readonly diasDescanso = signal<string[]>([]);
 fechaVigenciaJornada = '';
 fechaVigenciaJornadaAnterior = this.restore('fechaVigenciaJornadaAnterior', '');
 readonly opcionesApoyo = catalogoLocal('tipoApoyoFamiliares');
 readonly opcionesBeca = catalogoLocal('tipoBeca');
 apoyosFamiliares = this.restore('apoyosFamiliares', ''); tipoApoyoFamiliares = this.restore('tipoApoyoFamiliares', '');
 becaPersonal = this.restore('becaPersonal', ''); tipoBecaPersonal = this.restore('tipoBecaPersonal', '');
 becaHijos = this.restore('becaHijos', ''); tipoBecaHijos = this.restore('tipoBecaHijos', '');
 guarderia = this.restore('guarderia', ''); valesDespensa = this.restore('valesDespensa', '');
 primaVacacional = this.restore('primaVacacional', ''); otrasPrestaciones = this.restore('otrasPrestaciones', '');
 seguroVida = this.restore('seguroVida', ''); polizaSeguroVida = this.restore('polizaSeguroVida', ''); riesgosTrabajo = this.restore('riesgosTrabajo', ''); fondoRetiro = this.restore('fondoRetiro', '');
 readonly dias = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
 toggleDia(dia: string): void { this.diasDescanso.update(items => items.includes(dia) ? items.filter(d => d !== dia) : [...items, dia]); }
 abrirJornada(): void { this.jornadaAbierta.set(true); this.feedback.set(''); }
 cancelarJornada(): void { this.jornadaAbierta.set(false); }

 adscripcion: Adscripcion = this.emptyAdscripcion();
 arma: Arma = this.emptyArma();
 regimen = ''; situacion = ''; fechaCargo = ''; fechaFinCargo = ''; jornada = ''; entrada = ''; salida = ''; descanso = ''; ingreso = ''; reingreso = '';
 sueldo = ''; vacaciones = ''; numeroNomina = ''; institucionSocial = ''; numeroSeguridadSocial = ''; tipoPrestacion = '';
 institucionVivienda = ''; mecanismoFinanciamiento = ''; tipoVivienda = '';
 constructor() { const grupo = inject(ActivatedRoute).snapshot.queryParamMap.get('grupo'); const tab = this.tabs.find(t=>t.id===grupo); if(tab) this.active.set(tab.id); void this.captura.cargar('regimen'); void this.loadCatalogos(); this.ingreso = this.restore('ingreso', ''); this.ingresoRegistrado.set(this.restore('ingresoRegistrado', false)); for (const key of ['regimen','situacion','fechaCargo','fechaFinCargo','sueldo','vacaciones','numeroNomina','institucionSocial','institucionVivienda','mecanismoFinanciamiento','tipoVivienda','numeroSeguridadSocial','tipoPrestacion'] as const) this[key] = this.restore(key, ''); if (!this.readOnly) this.regimen = this.captura.valor('regimen',this.regimen,true); }
 changeTab(id: Section): void {this.active.set(id); this.feedback.set('');}
 open(which:'adscripcion'|'armas'):void {this.editing.set(null);this.modal.set(which);this.adscripcion=this.emptyAdscripcion();this.arma=this.emptyArma();this.municipiosAdscripcion.set([]);}
 close():void {this.modal.set(null);}
 saveAdscripcion():void {
  this.adscripcion.jerarquia=this.jerarquiaSeleccionada(this.adscripcion.jerarquia);
  this.adscripcion.entidad=valorCatalogoVigente(this.entidades(),this.adscripcion.entidad);
  this.adscripcion.municipio=valorCatalogoVigente(this.municipiosAdscripcion(),this.adscripcion.municipio);
  if (!fechaIso(this.adscripcion.fechaInicioAdscripcion)) { this.feedback.set('Indique la fecha de inicio de la adscripción.'); return; }
  if (this.adscripcion.fechaFinAdscripcion && (!fechaIso(this.adscripcion.fechaFinAdscripcion) || this.adscripcion.fechaFinAdscripcion < this.adscripcion.fechaInicioAdscripcion)) {this.feedback.set('La fecha de fin no puede preceder al inicio de adscripción.');return;}
  if (this.adscripcion.placa.length>30) {this.feedback.set('Número de placa: máximo 30 caracteres.');return;}
  if (!this.adscripcion.placa.trim() || !this.adscripcion.institucion.trim() || !this.adscripcion.dependencia.trim() || !this.adscripcion.entidad.trim() || !this.adscripcion.municipio.trim() || !this.adscripcion.jerarquia.trim()) {this.feedback.set('Complete placa, institución, dependencia, entidad, municipio y jerarquía.');return;}
  const edit=this.editing();this.adscripciones.update(items=>edit===null ? [{...this.adscripcion},...items] : items.map((x,i)=>i===edit ? {...this.adscripcion} : x));this.persist();this.close();this.feedback.set('Adscripción agregada al historial local.');
 }
 saveArma():void {
  this.arma.tipo=valorCatalogoVigente(this.tiposArma(),this.arma.tipo);
  if (!this.arma.tipo.trim() || !this.arma.licencia.trim() || !this.arma.fecha || !this.arma.vigencia || this.arma.vigencia < this.arma.fecha) {this.feedback.set('Complete los datos de la licencia y verifique que la vigencia no sea anterior a la fecha de expedición.');return;}
  const edit=this.editing();this.armas.update(items=>edit===null ? [{...this.arma},...items] : items.map((x,i)=>i===edit ? {...this.arma} : x));this.persist();this.close();this.feedback.set('Registro de portación agregado al historial local.');
 }
 saveJornada():void {if (!this.jornada.trim() || !this.entrada || !this.salida || !this.diasDescanso().length || !this.fechaVigenciaJornada) {this.feedback.set('Indique la jornada, las horas de entrada y salida, días de descanso y fecha de vigencia.');return;}this.jornadas.update(items=>[`${this.jornada} · ${this.entrada}–${this.salida} · Descanso: ${this.diasDescanso().join(', ') || 'Sin especificar'} · Vigencia: ${this.fechaVigenciaJornada}`,...items]);this.persist();this.jornadaAbierta.set(false);this.fechaVigenciaJornada='';this.feedback.set('Nueva jornada registrada localmente.');}
 saveReingreso():void {if(!this.ingreso){this.feedback.set('Registre primero la fecha original de ingreso.');return;}if(!this.reingreso)return;if(this.reingreso<=this.ingreso){this.feedback.set('El reingreso debe ser posterior a la fecha de ingreso original.');return;}this.reingresos.update(items=>[this.reingreso,...items]);this.reingreso='';this.persist();this.feedback.set('Reingreso registrado localmente.');}
 saveIngreso():void {if(!this.ingreso){this.feedback.set('Indique la fecha de ingreso original.');return;}this.ingresoRegistrado.set(true);this.persist();this.feedback.set('La fecha de ingreso original quedó bloqueada para edición.');}
 editarIngreso():void {this.ingresoRegistrado.set(false); this.feedback.set('Corrige la fecha de ingreso y confirma de nuevo.');}
 readonly ingresoRegistrado = signal(false);
 saveLocal():void {
  if (this.active() === 'situacion' && (!this.regimen || !this.situacion || !this.fechaCargo)) {
    this.feedback.set('Complete régimen laboral, situación y fecha de inicio en el cargo.'); return;
  }
  if (this.active() === 'situacion') {
    const a=this.adscripciones()[0];
    if ((a && this.fechaCargo<a.fechaInicioAdscripcion) || (this.fechaFinCargo && this.fechaFinCargo<this.fechaCargo) || (a?.fechaFinAdscripcion && (!this.fechaFinCargo || this.fechaFinCargo>a.fechaFinAdscripcion))) {this.feedback.set('Corrige las fechas: el cargo debe quedar dentro de la adscripción.');return;}
  }
  if (this.active() === 'percepciones' && this.primaVacacional!=='' && (!Number.isFinite(Number(this.primaVacacional)) || Number(this.primaVacacional)<0 || Number(this.primaVacacional)>100)) {this.feedback.set('Prima vacacional: indica un porcentaje entre 0 y 100.');return;}
  if (this.active() === 'percepciones' && (!this.numeroNomina.trim() || this.sueldo === '' || this.vacaciones === '' || Number(this.sueldo) < 0 || Number(this.vacaciones) < 0)) {
    this.feedback.set('Complete nómina, percepción y vacaciones con cantidades válidas.'); return;
  }
  if (this.active() === 'prestaciones' && (!this.institucionSocial.trim() || !this.numeroSeguridadSocial.trim() || !this.tipoPrestacion.trim())) {
    this.feedback.set('Complete institución, número de seguridad social y prestaciones.'); return;
  }
  const now = new Date().toLocaleString('es-MX'); this.savedAt.set(now); this.persist(); this.feedback.set(this.editMode ? 'Validado. Conservando cambios en esta sesión...' : 'Validado. Enviando borrador al servidor...'); this.saveRequested.emit();
}
 private emptyAdscripcion():Adscripcion {return {fechaInicioAdscripcion:'',placa:'',institucion:this.captura.valor('institucionAdscripcion','',true),dependencia:this.captura.valor('dependenciaAdscripcion','',true),entidad:'',municipio:'',jerarquia:'',estatus:this.captura.valor('estatusAdscripcion','',true)};}
 private emptyArma():Arma {return {tipo:'',licencia:'',fecha:'',vigencia:''};}
}
