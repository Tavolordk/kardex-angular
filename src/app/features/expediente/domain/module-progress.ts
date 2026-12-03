import { erroresRegimenGrupo } from './regimen-required';
import { rutaDocumentoKardex } from '../../registro/infrastructure/kardex-ruta-archivo';
import type { GroupConfig, ModuloKey } from './modulos.config';
export interface ProgressState { forms?: Record<string,Record<string,string>>; records?: Record<string,unknown[]>; completed?: Record<string,boolean>; }
const filled=(v:unknown)=>String(v??'').trim().length>0;
export function groupProgress(group:GroupConfig,state:ProgressState):number {
  const records=state.records?.[group.key]??[];
  if(group.repeatable && records.length) {
    if (['medidas','resolucion'].includes(group.key)) {
      const normalizar = (v: unknown) => String(v ?? '').trim().toUpperCase();
      const folios = (state.records?.['identificacion'] ?? []).map(r => normalizar((r as {values?: Record<string,string>})?.values?.['folio']));
      const asociados = records.map(r => normalizar((r as {values?: Record<string,string>})?.values?.['folioProceso']) || (folios.length === 1 ? folios[0] : ''));
      if (asociados.some(f => !f || folios.filter(v => v === f).length !== 1) || new Set(asociados).size !== asociados.length || folios.some(f => !asociados.includes(f))) return 80;
      if (records.some(r => {
        const v = (r as {values?: Record<string,string>})?.values ?? {};
        return erroresRegimenGrupo(group.key,v).length > 0 || group.fields.some(f => f.required && (!f.dependsOn || v[f.dependsOn.key] === f.dependsOn.equals) && !filled(v[f.key]));
      })) return 80;
    }
    if (group.documents) {
      const pending = records.some(record => {
        const entry = record as { values?: Record<string,string>; documentNames?: string[] } | null;
        const v = entry?.values ?? {};
        if (['inicial','continua'].includes(group.key) && v['formacion'] !== 'si') return false;
        const needed = group.key === 'inicial' && v['formacion'] === 'si' && !!v['egreso'];
        return (needed || !!v['nombreDocumento'] || !!entry?.documentNames?.length || !!v['rutaDocumento']) && !rutaDocumentoKardex(v['rutaDocumento']);
      });
      if (pending) return 80;
    }
    return 100;
  }
  const values=state.forms?.[group.key]??{};
  const fields=[...group.fields,...(group.key==='condicion'&&values['incapacidades']!=='si'?[]:group.sections?.flatMap(s=>s.fields)??[])];
  const required=fields.filter(f=>f.required&&values['__catalogoPendiente_'+f.key]!=='si'&&(!f.dependsOn||values[f.dependsOn.key]===f.dependsOn.equals));
  if(!required.length) return state.completed?.[group.key]?100:0;
  const count=required.filter(f=>filled(values[f.key])).length;
  const pct=Math.round(100*count/required.length);
  // Los grupos sin registros repetibles se consideran capturados según sus campos.
  // No limitar a 95 % por falta de una marca de navegación/confirmación local.
  // Los grupos repetibles siguen requiriendo agregar el registro explícitamente.
  return group.repeatable ? Math.min(80,Math.round(pct*.8)) : pct;
}
const optional:Partial<Record<ModuloKey,string[]>>={'formacion-academica':['cedulas','idiomas'],profesionalizacion:['documentos','promocion'],salud:['senas']};
export function moduleProgress(key:ModuloKey,groups:readonly GroupConfig[],state:ProgressState):number {
  const applicable=groups.filter(g=>!optional[key]?.includes(g.key) || (state.records?.[g.key]?.length??0)>0 || state.completed?.[g.key] || Object.values(state.forms?.[g.key]??{}).some(filled));
  return applicable.length?Math.round(applicable.reduce((sum,g)=>sum+groupProgress(g,state),0)/applicable.length):0;
}
