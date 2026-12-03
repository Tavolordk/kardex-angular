import { cargoLaboralOpciones, valorCargoLaboral } from '../domain/models/cargo-laboral-provisional';
import { catalogoLocal, opcionProvisionalUnica } from '../domain/models/catalogos-locales';
import { CatalogoSinServicio, sinServicio } from '../domain/models/catalogo-predeterminado';
import { Injectable, inject, signal } from '@angular/core';
import { KardexSaveApiService } from '../../registro/infrastructure/kardex-save-api.service';
import { KardexFlowService } from '../../../core/navigation/kardex-flow.service';
import { CatalogosService } from './catalogos.service';

export type CatalogoCaptura = CatalogoSinServicio | 'cargoLaboral' | 'jerarquia';
interface Opcion { id:number; descripcion:string }
@Injectable({providedIn:'root'})
export class CatalogosCapturaService {
  private readonly borradores = inject(KardexSaveApiService);
  private readonly flujo = inject(KardexFlowService);
  private readonly api = inject(CatalogosService);
  private readonly listas = signal<Partial<Record<CatalogoCaptura,Opcion[]>>>({});

  private jerarquias?: Promise<void>;

  cargar(clave:CatalogoCaptura):Promise<void> {
    if (clave === 'cargoLaboral') return Promise.resolve();
    if (clave === 'jerarquia') {
      return this.jerarquias ??= this.api.jerarquiasRnpsp().then(rows => {
        this.listas.update(prev => ({...prev, jerarquia:rows.map(row=>({id:Number(row.id),descripcion:row.label})).filter(row=>Number.isSafeInteger(row.id)&&(row.id>0 || row.id===-1))}));
      }).catch(()=>{this.jerarquias=undefined});
    }
    return Promise.resolve();
  }
  valor(clave:CatalogoCaptura, valor:string | undefined, requerido:boolean):string {
    if (clave === 'cargoLaboral') return valorCargoLaboral(this.opciones(clave), valor, requerido);
    if (sinServicio(clave)) {
      const rows = catalogoLocal(clave);
      const found = rows.find(r => String(r.id) === valor || r.descripcion === valor);
      if (found) return String(found.id);
      const provisional = opcionProvisionalUnica(clave);
      if (provisional && (requerido || valor?.trim())) return String(provisional.id);
      return '';
    }
    const found = this.opciones(clave).find(r => String(r.id) === String(valor) || r.descripcion === valor);
    return found ? String(found.id) : '';
  }
  opciones(clave:CatalogoCaptura): Opcion[] {
    if (sinServicio(clave)) return catalogoLocal(clave);
    if (clave !== 'cargoLaboral') return this.listas()[clave] ?? [];
    const cedula = this.borradores.cedulaAnterior;
    const laborales = cedula?.curp && this.flujo.selectedCurp() === cedula.curp
      ? cedula.secciones['condicionesLaborales'] as { adscripcionLaboral?: { cargo?: {idCargo?:number;numeroPlaca?:string} } } | undefined
      : undefined;
    return cargoLaboralOpciones(laborales?.adscripcionLaboral?.cargo);
  }
  etiqueta(clave:CatalogoCaptura,valor:string) {
    if (!valor) return this.opciones(clave).length ? '—' : 'SIN DATOS (pendiente)';
    return this.opciones(clave).find(row=>String(row.id)===String(valor) || row.descripcion===valor)?.descripcion
      ?? 'Fuera del catálogo vigente';
  }
}
