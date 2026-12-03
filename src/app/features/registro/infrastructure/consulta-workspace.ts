import { cerrarWorkspaceConsulta, curpWorkspaceConsulta, draftStorage, iniciarWorkspaceConsulta } from './draft-workspace';
import { restoreOtherSections, restorePerson } from './cedula-borrador.mapper';
import { restaurarModulosFinales } from './kardex-draft-restore';
import { EMPTY_REGISTRO_DRAFT } from '../domain/models/registro.model';
import type { ExpedienteConsulta } from '../domain/models/consulta-expediente';
export function abrirConsulta(row: ExpedienteConsulta, user: string): void {
  if (!user || !row.curp || !Object.keys(row.secciones).length) throw new Error('El servidor no devolvió las secciones del expediente.');
  iniciarWorkspaceConsulta(row.curp);
  try {
    const secciones = normalizarSeccionesConsulta(row.secciones);
    const cedula = {curp: row.curp, secciones};
    const person = {...EMPTY_REGISTRO_DRAFT, ...restorePerson(cedula), curp:row.curp};
    // Las respuestas ausentes no se convierten en hechos afirmativos.
    const dp = record(row.secciones['datosPersonales']);
    const foto = record(dp['fotografiaBiometricos']);
    if (typeof foto['cuentaConRegistroBiometrico'] !== 'boolean') Object.assign(person,{biometrico:'',vigenciaFotografia:'',origenCaptura:''});
    if (!dp['identificacionBasica'] || !record(dp['identificacionBasica'])['licenciaConducir']) Object.assign(person,{licenciaConducir:''});
    draftStorage(localStorage).setItem('kardex.registro.draft.v2', JSON.stringify(person));
    restoreOtherSections(cedula,false,false);
    restaurarModulosFinales(cedula,user,false);
    draftStorage(sessionStorage).setItem('consulta.secciones',JSON.stringify(secciones));
  } catch (e) { cerrarWorkspaceConsulta(); throw e; }
}
export function seccionesConsulta(): Record<string,unknown> {
  if (!curpWorkspaceConsulta()) return {};
  try { return JSON.parse(draftStorage(sessionStorage).getItem('consulta.secciones') ?? '{}'); } catch { return {}; }
}
function record(v: unknown): Record<string,unknown> { return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string,unknown> : {}; }
export function certificadoConsulta() {
  const sec = record(seccionesConsulta()['certificacionIndividual']);
  const c = record(sec['certificadoIndividual'] ?? sec['certificado'] ?? sec);
  const value = c['cuentaConCertificacionIndividual'] ?? c['cuentaConCertificadoIndividual'] ?? c['hasCertificate'];
  return typeof value === 'boolean' ? {hasCertificate:value,issueDate: String(c['fechaEmision'] ?? c['fechaExpedicion'] ?? c['issueDate'] ?? '')} : null;
}

export function normalizarSeccionesConsulta(secciones: Record<string,unknown>): Record<string,unknown> {
  const out = {...secciones};
  if (Array.isArray(out['regimenDisciplinario'])) out['regimenDisciplinario'] = out['regimenDisciplinario'].map(raw => {
    const x=record(raw);
    if (x['identificacionDatosGenerales']) return x;
    const pick=(keys:string[])=>Object.fromEntries(keys.filter(k=>k in x).map(k=>[k,x[k]]));
    return {...x, identificacionDatosGenerales:pick(['numeroFolioCarpetaProceso','idNaturalezaProcedimiento','idTipoProcedimientoDisciplinario','idAutoridadCompetente','fechaInicioProcedimiento','idFaltaDisciplinaria','idDelito','cuentaConProcedimientoDisciplinarioVigente']),
      medidasPreventivasProteccion:pick(['medidasCautelares','ordenesProteccion','riesgosIntegridad','medidasInstitucionales','cuentaConMedidasCautelares','cuentaConMedidasOrdenesProteccion']),
      resolucionEstatusSanciones:{...pick(['idEstatusProcedimientoDisciplinario','idEstatusProcedimientoPenal','fechaConclusionProcedimiento','fechaResolucionProcedimientoPenal','idResolucionProcedimientoDisciplinario','cuentaConMedidasCorrectivas','cuentaConSanciones','medidasCorrectivas','sanciones']),antecedentesHistorialPrevio:pick(['numeroProcesosPrevios','faltasDisciplinariasProcesosPrevios'])}};
  });
  return out;
}
export function evaluacionesConsulta() {
  const raw=seccionesConsulta()['controlConfianza'];
  const sec=record(raw); const items=Array.isArray(raw) ? raw : Array.isArray(sec['evaluaciones']) ? sec['evaluaciones'] : [];
  const texto=(v:unknown)=>typeof v==='string'?v:typeof record(v)['descripcion']==='string'?String(record(v)['descripcion']):'';
  return items.map(item=>{const x=record(item); return {status:texto(x['estatus']??x['status']),result:texto(x['resultado']??x['result']),evaluationDate:texto(x['fechaEvaluacion']??x['evaluationDate']),expirationDate:texto(x['fechaVencimiento']??x['fechaVigencia']??x['expirationDate']),institution:texto(x['institucion']??x['institution'])};});
}
