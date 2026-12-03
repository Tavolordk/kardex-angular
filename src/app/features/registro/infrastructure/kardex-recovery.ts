import type { KardexFinal } from './kardex-final-values';
import type { IncidenciaKardex } from './kardex-final-validation';
import { entornoLocal } from './kardex-ruta-archivo';

// ID provisional confirmado para este expediente de pruebas; no es un catálogo.
const CARGO_PRUEBA = 100;
const CURP_PRUEBA = 'OEPM040812MTLLRYA4';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null;
const id = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 4294967295 ? v : null;
const text = (v: unknown) => String(v ?? '').trim();
const date = (v: unknown) => {
  const s = text(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === s ? s : '';
};
const list = (v: unknown): Obj[] | null => Array.isArray(v) && v.every(x => obj(x) !== null) ? v as Obj[] : null;

/** La consulta SQL de solo lectura produce este manifiesto; el backend vuelve a validar propiedad. */
export function parseRecovery(raw: string, curp: string): Obj {
  let value: Obj | null;
  try { value = obj(JSON.parse(raw)); } catch { throw new Error('Pega el JSON completo de la consulta de recuperación.'); }
  if (!value || text(value['curp']).toUpperCase() !== curp.trim().toUpperCase()) throw new Error('La CURP del JSON no coincide con el expediente activo.');
  if (!id(value['idAdscripcion']) || !id(value['idCargoLaboral']) || !date(value['fechaInicioCargo']) || !date(value['fechaInicioAdscripcion'])) throw new Error('La consulta no devolvió una adscripción y cargo válidos con sus fechas.');
  const p = list(value['percepciones']);
  if (!p || p.some(x=>!id(x['idPercepcion']) || !id(x['idMecanismoFinanciamiento']) || x['diasVacacionesAnuales'] == null || !Number.isFinite(Number(x['diasVacacionesAnuales'])) || x['porcentajePrimaVacacional'] == null || !Number.isFinite(Number(x['porcentajePrimaVacacional']))) || new Set(p.map(x=>x['idPercepcion'])).size !== p.length) throw new Error('El JSON debe contener las percepciones existentes de la persona, aunque sea un arreglo vacío.');
  return value;
}

/** Solo sustituye IDs de entidades existentes; no altera fechas, otros datos ni catálogos. */
export function aplicarRecuperacion(body: KardexFinal, raw: string): { issues: IncidenciaKardex[]; avisos: string[] } {
  const issues: IncidenciaKardex[] = [], avisos: string[] = [];
  const labor = obj(body.secciones['condicionesLaborales']);
  const a = obj(labor?.['adscripcionLaboral']);
  const c = obj(a?.['cargo']);
  const bajas = list(body.secciones['separacionCargo']) ?? [];
  const problem = (campo: string, mensaje: string, grupo = 'adscripcion') => issues.push({seccion:'condiciones-laborales',grupo,campo,mensaje});
  const separacion = (campo: string, mensaje: string) => issues.push({seccion:'separacion',grupo:'bajas',campo,mensaje});
  if (raw.trim()) {
    let recovery: Obj;
    try { recovery = parseRecovery(raw, body.curp); }
    catch (e) { problem('Recuperación', e instanceof Error ? e.message : 'JSON inválido.'); return {issues,avisos}; }
    const aid = id(recovery['idAdscripcion'])!, cid = id(recovery['idCargoLaboral'])!;
    if (!a || !c) { problem('Recuperación','Falta la adscripción o cargo en la captura.'); return {issues,avisos}; }
    if (text(c['numeroPlaca']) !== text(recovery['numeroPlaca']) || date(c['fechaInicioCargo']) !== date(recovery['fechaInicioCargo']) || date(a['fechaInicioAdscripcion']) !== date(recovery['fechaInicioAdscripcion'])) {
      problem('Recuperación','La placa o las fechas de inicio no coinciden con el cargo consultado. Comprueba que sea el mismo cargo; no se asociarán IDs por aproximación.'); return {issues,avisos};
    }
    if ((a['idAdscripcion'] != null && a['idAdscripcion'] !== aid) || (c['idCargo'] != null && c['idCargo'] !== cid)) {
      problem('Recuperación','Los IDs de la captura y los de la consulta son distintos.'); return {issues,avisos};
    }
    a['idAdscripcion'] = aid; c['idCargo'] = cid;
    avisos.push(`Recuperación del expediente: se reutilizarán la adscripción ${aid} y el cargo ${cid}. No se eliminarán registros anteriores.`);
    if (bajas.length === 1 && bajas[0]['idCargoLaboral'] == null) bajas[0]['idCargoLaboral'] = cid;
    if (bajas.some(b => b['idCargoLaboral'] !== cid)) separacion('idCargoLaboral','La recuperación solo permite separar el cargo confirmado; comprueba los registros de separación existentes.');
    if (bajas.length > 1) separacion('idCargoLaboral','Hay varias separaciones para una sola adscripción recuperada. No se asociarán automáticamente al mismo cargo.');
    const capturadas = list(obj(labor?.['percepcionesVacacionesNomina'])?.['percepciones']) ?? [];
    const existentes = list(recovery['percepciones'])!;
    const used = new Set<number>();
    for (const p of capturadas) {
      const matches = existentes.filter(e=>e['idMecanismoFinanciamiento']===p['idMecanismoFinanciamiento'] && Number(e['diasVacacionesAnuales'])===p['diasVacacionesAnuales'] && Number(e['porcentajePrimaVacacional'])===p['porcentajePrimaVacacional'] && text(e['otrasPrestacionesEconomicas'])===text(p['otrasPrestacionesEconomicas']));
      if (!matches.length) {
        if (existentes.length) problem('idPercepcion','Las percepciones capturadas difieren de las persistidas. Confirma los valores existentes antes de reintentar.','percepciones');
        continue;
      }
      // Si ya hubo reintentos idénticos, se reutiliza el ID más reciente del grupo exacto;
      // no se eliminan ni modifican los duplicados restantes. El usuario confirma el ID en el aviso.
      const chosen = Math.max(...matches.map(e=>id(e['idPercepcion'])!));
      if (used.has(chosen) || (p['idPercepcion'] != null && p['idPercepcion'] !== chosen)) {problem('idPercepcion','No se pudo asociar la percepción de manera unívoca.','percepciones');continue;}
      used.add(chosen); p['idPercepcion'] = chosen;
      avisos.push(`Se reutilizará la percepción ${chosen}${matches.length>1 ? ' (ID mayor entre '+matches.length+' coincidencias exactas; no se depurarán los registros previos)' : ''}.`);
    }
  }
  // Sin manifiesto de recuperación, usar el cargo fijo únicamente para el
  // expediente de prueba confirmado, en localhost. Nunca para otras personas.
  if (!raw.trim() && entornoLocal() && body.curp.trim().toUpperCase() === CURP_PRUEBA && bajas.length) {
    if (bajas.length !== 1) {
      separacion('idCargoLaboral','No se permite asociar varias separaciones al cargo provisional 100.');
    } else {
      const baja = bajas[0]!;
      baja['idCargoLaboral'] = CARGO_PRUEBA;
      avisos.push('PRUEBA LOCAL: se enviará idCargoLaboral = 100 para este expediente. Confirma que es el cargo correcto. El backend valida su propiedad; Condiciones laborales puede generar registros adicionales si se envía sin IDs existentes.');
    }
  }
  for (const b of bajas) {
    const bid = id(b['idCargoLaboral']);
    if (!bid) {separacion('idCargoLaboral','Se requiere un cargo laboral existente de esta persona. El backend debe proporcionar el ID de cargo confirmado en BD.');continue;}
    if (c && bid === id(c['idCargo'])) {
      const inicio = date(c['fechaInicioCargo']); const iniAds = date(a?.['fechaInicioAdscripcion']);
      const fin = date(obj(b['datosSeparacion'])?.['fechaSeparacionServicio']);
      if (fin && ((inicio && fin<inicio) || (iniAds && fin<iniAds))) separacion('fechaSeparacionServicio',`La fecha de separación no puede preceder al inicio del cargo (${inicio}) ni de la adscripción (${iniAds}). Corrige la fecha real de la separación.`);
    }
  }
  return {issues,avisos};
}
