import { catalogoLocal } from '../../catalogos/domain/models/catalogos-locales';
// Reglas de captura exigidas por SP_UpsertRegimenDisciplinario_JSON (27/11/2026).
export const regimenObligatorios = {
  medidas: [['cuentaCautelares','tipoCautelares','inicioCautelar','finCautelar']],
  resolucion: [['correctivas','tipoCorrectivas','inicioCorrectiva','finCorrectiva'], ['sanciones','tipoSancion','inicioSancion','finSancion']],
} as const;
const dateOk = (v: string | undefined): boolean => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '1900-01-01') return false;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v;
};
export function erroresRegimenGrupo(group: string, v: Record<string,string>): string[] {
  const errors: string[] = [];
  const checks = group === 'medidas' ? regimenObligatorios.medidas : group === 'resolucion' ? regimenObligatorios.resolucion : [];
  const check = (flag: string, tipo: string, inicio: string, fin: string) => {
    if (v[flag] !== 'si') errors.push(flag);
    if (!v[tipo]?.trim()) errors.push(tipo);
    if (!dateOk(v[inicio])) errors.push(inicio);
    if (v[fin] && (!dateOk(v[fin]) || (dateOk(v[inicio]) && v[fin] < v[inicio]))) errors.push(fin);
  };
  for (const [flag,tipo,inicio,fin] of checks) check(flag,tipo,inicio,fin);
  if (group === 'medidas' && v['cuentaProteccion'] === 'si') check('cuentaProteccion','tipoProteccion','inicioProteccion','finProteccion');
  if (group === 'medidas' && v['institucionales']?.trim()) {
    const value = v['institucionales'].trim().toUpperCase();
    const placeholder = catalogoLocal('medida-institucional').some(x => (String(x.id) === value || x.descripcion.toUpperCase() === value) && /^SIN DATOS(?: - QA)?$/i.test(x.descripcion));
    if (!placeholder) {
      if (!dateOk(v['inicioInstitucional'])) errors.push('inicioInstitucional');
      if (v['finInstitucional'] && (!dateOk(v['finInstitucional']) || (dateOk(v['inicioInstitucional']) && v['finInstitucional'] < v['inicioInstitucional']))) errors.push('finInstitucional');
    }
  }
  if (group === 'medidas' && !['si','no'].includes(v['cuentaProteccion'] ?? '')) errors.push('cuentaProteccion');
  if (group === 'identificacion' && Array.from(v['folio'] ?? '').length > 80) errors.push('folio');
  if (group === 'resolucion' && v['numeroPrevios'] && (!/^\d+$/.test(v['numeroPrevios']) || Number(v['numeroPrevios']) > 65535)) errors.push('numeroPrevios');
  return [...new Set(errors)];
}
