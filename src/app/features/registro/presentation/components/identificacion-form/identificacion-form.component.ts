import { ActivatedRoute } from '@angular/router';
import { descripcionCatalogo, claveOpcion, opcionSeleccionada, valorCatalogoVigente } from '../../../../catalogos/domain/models/seleccion-catalogo';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, OnInit, signal } from '@angular/core';
import { FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { InputCaseDirective } from '../../../../../shared/directives/input-case.directive';
import { ASSETS } from '../../../../../core/constants/assets';
import { CatalogoOption, entidadRnpspId } from '../../../../catalogos/domain/models/catalogo.model';
import { CatalogosService } from '../../../../catalogos/infrastructure/catalogos.service';

@Component({
  selector: 'app-identificacion-form',
  standalone: true,
  imports: [ReactiveFormsModule, InputCaseDirective],
  templateUrl: './identificacion-form.component.html',
  styleUrls: ['../form-sections.scss', './identificacion-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class IdentificacionFormComponent implements OnInit {
  readonly editMode = inject(ActivatedRoute).snapshot.data['edicion'] === true;
  readonly readOnly = inject(ActivatedRoute).snapshot.data['consulta'] === true && !this.editMode;
  private readonly catalogos = inject(CatalogosService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = input.required<FormGroup>();
  readonly blocked = input(false);
  readonly saving = input(false);
  readonly message = input('');
  readonly identityState = input('idle');
  readonly kardexMessage = input('');
  readonly kardexError = input(false);
  retryIdentity(): void {
    this.retryCurp.emit();
  }
  readonly retryCurp = output<void>();
  readonly licenseError = signal('');
  readonly catalogError = signal('');
  readonly assets = ASSETS;

  readonly sexos = signal<CatalogoOption[]>([]);
  readonly identidadesGenero = signal<CatalogoOption[]>([]);
  readonly paises = signal<CatalogoOption[]>([]);
  readonly estadosCiviles = signal<CatalogoOption[]>([]);
  readonly vulnerabilidades = signal<CatalogoOption[]>([]);
  readonly descripcionCatalogo = descripcionCatalogo;
  readonly claveOpcion = claveOpcion;
  readonly nacionalidadesRnpsp = signal<CatalogoOption[]>([]);
  readonly tiposSangre = signal<CatalogoOption[]>([]);
  readonly factoresSangre = signal<CatalogoOption[]>([]);
  readonly entidades = signal<CatalogoOption[]>([]);
  readonly municipiosNacimiento = signal<CatalogoOption[]>([]);
  private municipioRequest = 0;
  private fuenteGeografica: 'carto' | 'rnpsp' = 'rnpsp';
  isMexico(): boolean {
    const selected = String(this.form().get('nacionalidad')?.value || '');
    const label = opcionSeleccionada(this.paises(), selected)?.label || selected;
    return /M[EÉ]XICO/i.test(label);
  }
  onCountryChange(): void {
    if (this.readOnly) return;
    const selected = String(this.form().get('nacionalidad')?.value || '');
    const mexico = !!selected && this.isMexico();
    for (const key of ['entidadNacimiento', 'municipioNacimiento']) {
      const control = this.form().get(key);
      if (!control) continue;
      control.setValidators(mexico ? [Validators.required] : []);
      if (!mexico) { control.setValue('',{emitEvent:false}); control.disable({emitEvent:false}); }
      else if (key !== 'municipioNacimiento' || this.form().get('entidadNacimiento')?.value) control.enable({emitEvent:false});
      else control.disable({emitEvent:false});
      control.updateValueAndValidity({emitEvent:false});
    }
  }
  ngOnInit(): void {
    if (this.readOnly) { void this.loadCatalogos(); return; }
    this.form().get('entidadNacimiento')?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const municipio = this.form().get('municipioNacimiento');
      municipio?.setValue('');
      if (this.isMexico() && this.form().get('entidadNacimiento')?.value) municipio?.enable({emitEvent:false}); else municipio?.disable({emitEvent:false});
      void this.loadMunicipiosNacimiento();
    });
    this.form().get('nacionalidad')?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onCountryChange());
    this.form().get('licenciaConducir')?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.applyLicense());
    this.applyLicense();
    void this.loadCatalogos();
  }

  private applyLicense(): void {
    const yes = this.form().get('licenciaConducir')?.value === 'si';
    for (const key of ['numeroLicencia','documentoLicenciaNombre','documentoLicenciaDataUrl','rutaLicencia','inicioLicencia','finLicencia']) {
      const control = this.form().get(key);
      if (yes) control?.enable({emitEvent:false});
      else { control?.setValue('',{emitEvent:false}); control?.disable({emitEvent:false}); }
    }
    this.form().updateValueAndValidity();
  }
  private async loadMunicipiosNacimiento(): Promise<void> {
    const request = ++this.municipioRequest;
    this.municipiosNacimiento.set([]);
    const idEntidad = entidadRnpspId(this.entidades(), String(this.form().get('entidadNacimiento')?.value || ''));
    if (!this.readOnly && !this.isMexico()) return;
    if (idEntidad === null) {
      if (this.form().get('entidadNacimiento')?.value && this.entidades().length)
        this.catalogError.set('La entidad seleccionada no tiene un identificador válido para consultar municipios.');
      return;
    }
    try {
      const municipios = this.fuenteGeografica === 'carto'
        ? await this.catalogos.municipiosCarto(idEntidad)
        : await this.catalogos.municipiosRnpsp(idEntidad);
      if (request === this.municipioRequest) this.municipiosNacimiento.set(municipios);
    } catch {
      if (request !== this.municipioRequest) return;
      if (this.fuenteGeografica === 'carto' && !/^-?\d+$/.test(String(this.form().get('municipioNacimiento')?.value ?? ''))) {
        try {
          const entidadesAnteriores = await this.catalogos.entidadesRnpsp();
          const actual = String(this.form().get('entidadNacimiento')?.value || '');
          const idAnterior = entidadRnpspId(entidadesAnteriores, opcionSeleccionada(this.entidades(), actual)?.label ?? actual);
          if (idAnterior !== null) {
            const municipios = await this.catalogos.municipiosRnpsp(idAnterior);
            if (request !== this.municipioRequest) return;
            this.fuenteGeografica = 'rnpsp';
            this.entidades.set(entidadesAnteriores);
            this.municipiosNacimiento.set(municipios);
            return;
          }
        } catch { /* IDs de fuentes distintas nunca se reutilizan directamente. */ }
      }
      this.catalogError.set('No se pudieron cargar los municipios de nacimiento.');
    }
  }

  private verificarSeleccion(key: string, options: CatalogoOption[]): void {
    const control = this.form().get(key);
    if (this.readOnly || !control || control.disabled) return;
    const valor = valorCatalogoVigente(options, control.value);
    if (control.value !== valor) control.setValue(valor, {emitEvent:false});
  }

  private async loadCatalogos(): Promise<void> {
    this.catalogError.set('');
    const results = await Promise.allSettled([
      this.catalogos.sexo(),
      this.catalogos.identidadGenero(),
      this.catalogos.pais(),
      this.catalogos.estadoCivil(),
      this.catalogos.tipoVulnerabilidad(),
      this.catalogos.nacionalidadesCaptura(),
      this.catalogos.preferirNuevo('tipo-sangre', 2),
      this.catalogos.factoresSangreRnpsp(),
      this.catalogos.entidadesGeograficas(String(this.form().get('entidadNacimiento')?.value || ''))
    ]);

    if (results[0].status === 'fulfilled') { this.sexos.set(results[0].value); this.verificarSeleccion('sexo', results[0].value); }
    if (results[1].status === 'fulfilled') { this.identidadesGenero.set(results[1].value); this.verificarSeleccion('identidadGenero', results[1].value); }
    if (results[2].status === 'fulfilled') { this.paises.set(results[2].value); this.verificarSeleccion('nacionalidad', results[2].value); }
    this.onCountryChange();
    if (results[3].status === 'fulfilled') { this.estadosCiviles.set(results[3].value); this.verificarSeleccion('estadoCivil', results[3].value); }
    if (results[4].status === 'fulfilled') this.vulnerabilidades.set(results[4].value);
    if (results[5].status === 'fulfilled') {
      const opciones = results[5].value;
      this.nacionalidadesRnpsp.set(opciones);
      const control = this.form().get('nacionalidadRnpsp');
      const seleccion = opcionSeleccionada(opciones, String(control?.value ?? ''));
      // Solo se conserva una selección que exista en el catálogo vigente.
      // Un valor obsoleto vuelve a «Seleccione...»; no se asigna otra nacionalidad automáticamente.
      const valorVigente = seleccion ? claveOpcion(seleccion) : '';
      if (control && !control.disabled && !this.readOnly && control.value !== valorVigente) {
        control.setValue(valorVigente);
      }
    }
    if (results[6].status === 'fulfilled') { this.tiposSangre.set(results[6].value); this.verificarSeleccion('tipoSangre', results[6].value); }
    if (results[7].status === 'fulfilled') { this.factoresSangre.set(results[7].value); this.verificarSeleccion('factorSangre', results[7].value); }
    if (results[8].status === 'fulfilled') {
      this.entidades.set(results[8].value.opciones);
      this.fuenteGeografica = results[8].value.fuente;
    }
    await this.loadMunicipiosNacimiento();
    this.form().updateValueAndValidity();

    if (results.some(result => result.status === 'rejected')) {
      this.catalogError.set('No fue posible cargar uno o más catálogos. Intenta nuevamente.');
    }
  }

  hasVulnerableGroup(group: string): boolean {
    const selected = this.form().get('gruposVulnerables')?.value as string[] | null;
    if (!this.readOnly) return selected?.includes(group) ?? false;
    return selected?.some(value => opcionSeleccionada(this.vulnerabilidades(), String(value))?.value === group) ?? false;
  }

  toggleVulnerableGroup(group: string, checked: boolean): void {
    const control = this.form().get('gruposVulnerables');
    const current = [...((control?.value as string[] | null) ?? [])];
    const next = checked ? [...new Set([...current, group])] : current.filter(item => item !== group);
    control?.setValue(next);
    control?.markAsDirty();
  }

  removeLicenseFile(): void {
    this.form().patchValue({documentoLicenciaNombre: '', documentoLicenciaDataUrl: ''});
    this.licenseError.set('');
  }
  viewLicenseFile(): void {
    const url = String(this.form().get('documentoLicenciaDataUrl')?.value || '');
    if (!url.startsWith('data:')) return;
    const viewer = window.open('', '_blank');
    if (!viewer) { this.licenseError.set('Permita ventanas emergentes para visualizar el documento.'); return; }
    if (url.startsWith('data:application/pdf')) viewer.location.href = url;
    else {
      const img = viewer.document.createElement('img');
      img.src = url; img.alt = 'Documento de licencia'; img.style.maxWidth = '100%';
      viewer.document.body.appendChild(img);
    }
  }

  onLicenseFile(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file || this.blocked() || this.form().get('licenciaConducir')?.value !== 'si') return;

    this.licenseError.set('');
    const accepted = ['application/pdf', 'image/jpeg'];
    if (!accepted.includes(file.type)) {
      this.licenseError.set('El documento debe ser PDF o JPG.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      this.licenseError.set('El documento debe pesar máximo 2 MB.');
      return;
    }

    const reader = new FileReader();
    const curp = this.form().get('curp')?.value;
    reader.onload = () => { if (curp !== this.form().get('curp')?.value || this.blocked() || this.form().get('licenciaConducir')?.value !== 'si') return; this.form().patchValue({
      rutaLicencia: '', documentoLicenciaNombre: file.name,
      documentoLicenciaDataUrl: String(reader.result ?? '')
    }); };
    reader.readAsDataURL(file);
  }
}
