import type { CedulaPayload } from './cedula-borrador.mapper';
import { catalogoLocal } from '../../catalogos/domain/models/catalogos-locales';

// Parseo independiente del formato de presentación anterior.
function jornadaCapturada(raw: string) {
  const [turno = '', horas = '', descanso = '', vigencia = ''] = raw.split(' · ');
  const [entrada = '', salida = ''] = horas.split(/[–-]/);
  const dias = descanso.replace(/^Descanso:\s*/, '').split(',').map(x => x.trim()).filter(Boolean);
  return { jornadaTurno: {descripcion: turno}, horaEntrada: entrada || undefined, horaSalida: salida || undefined, diasDescanso: dias.map(descripcion=>({descripcion})), fechaVigencia: vigencia.replace(/^Vigencia:\s*/, '') || undefined };
}

export interface AdaptacionFinal {
  borrador?: CedulaPayload | null;
  avisos?: string[];
  /** Borrador incompleto: no derivar fechas sin confirmación. */
  temporal?: boolean;
  /** Solo para prevalidación: el llamador debe bloquear el POST si hay errores. */
  erroresPreparacion?: string[];
}
export function fechaIso(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
  const m = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(v);
  if (!m) return null;
  const date = new Date(m[1] + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === m[1] ? m[1] : null;
}
export function claveCatalogo(value: unknown): string {
  if (value && typeof value === 'object') {
    const ref = value as { id?: unknown; descripcion?: unknown };
    return String(ref.descripcion || ref.id || '').trim();
  }
  return String(value ?? '').trim();
}
export function jornadaCompatible(raw: unknown) {
  if (typeof raw === 'string') return jornadaCapturada(raw);
  const j = (raw ?? {}) as Record<string, unknown>;
  return { jornadaTurno: { descripcion: claveCatalogo(j['jornadaTurno']) },
    horaEntrada: String(j['horaEntrada'] ?? ''), horaSalida: String(j['horaSalida'] ?? ''),
    diasDescanso: (Array.isArray(j['diasDescanso']) ? j['diasDescanso'] : []).map(v => ({descripcion: claveCatalogo(v)})),
    fechaVigencia: fechaIso(j['fechaVigencia']) ?? undefined };
}
const norm = (s: unknown) => claveCatalogo(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const hora = (s: unknown) => String(s ?? '').trim().slice(0,5);
export function claveJornada(raw: unknown): string {
  const j = jornadaCompatible(raw);
  const abrev: Record<string,string> = {LUN:'LUNES',MAR:'MARTES',MIE:'MIERCOLES',JUE:'JUEVES',VIE:'VIERNES',SAB:'SABADO',DOM:'DOMINGO'};
  const label = (key: string, v: unknown) => norm(catalogoLocal(key).find(r=>String(r.id)===claveCatalogo(v))?.descripcion ?? v);
  return [label('jornadaTurno',j.jornadaTurno),hora(j.horaEntrada),hora(j.horaSalida),j.diasDescanso.map(v=>{const d=label('diasDescanso',v);return abrev[d] || d;}).sort().join(',')].join('|');
}
export function jornadasRemotas(borrador?: CedulaPayload | null): unknown[] {
  const l = borrador?.secciones?.['condicionesLaborales'] as { jornadas?: unknown[]; situacionCondicionLaboral?: { jornadas?: unknown[] } } | undefined;
  const rows = l?.jornadas ?? l?.situacionCondicionLaboral?.jornadas;
  return Array.isArray(rows) ? rows : [];
}
export function vigenciaJornada(raw: unknown, anteriores: unknown[], fechaGeneral: unknown, fechaCargo: unknown, fechaAdscripcion: unknown, avisos: string[]): string | null {
  const explicita = fechaIso(jornadaCompatible(raw).fechaVigencia);
  if (explicita) return explicita;
  const fechas = [...new Set(anteriores.filter(v=>claveJornada(v)===claveJornada(raw)).map(v=>fechaIso(jornadaCompatible(v).fechaVigencia)).filter((v): v is string=>!!v))];
  if (fechas.length === 1) return fechas[0];
  const general = fechaIso(fechaGeneral);
  if (general) return general;
  if (fechas.length > 1) return null;
  const candidata = fechaIso(fechaCargo) ?? fechaIso(fechaAdscripcion);
  if (candidata) avisos.push('Jornada ' + claveCatalogo(jornadaCompatible(raw).jornadaTurno) + ': se propone ' + candidata + ' como fecha de vigencia, tomada de la fecha de inicio del ' + (fechaIso(fechaCargo) ? 'cargo' : 'periodo de adscripción') + '. Confirma que corresponde a esta jornada.');
  return candidata;
}

/** Normaliza fechas de todas las secciones sin modificar las capturas originales. */
export function normalizarFechasFinal(value: unknown, errores: Set<string>, path = 'secciones'): unknown {
  if (Array.isArray(value)) return value.map((v,i)=>normalizarFechasFinal(v,errores,`${path}[${i+1}]`));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k,v])=>{
    if (/^fecha[A-Z]/.test(k) || k==='vigencia') {
      const date = fechaIso(v);
      if (v !== undefined && v !== null && v !== '' && !date) errores.add('Fecha inválida: '+path+'.'+k);
      return [k, v === undefined ? undefined : date];
    }
    return [k,normalizarFechasFinal(v,errores,path+'.'+k)];
  }));
}
