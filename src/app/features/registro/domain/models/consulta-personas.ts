/** Listado institucional independiente del detalle de una cédula. */
export type TipoFiltroPersona = 'curp' | 'cuip';
export interface FiltrosPersonas { curp: string | null; cuip: string | null; }
export interface PersonaConsulta {
  curp: string; cuip: string; nombre: string; folio: string; estatus: string; ultimaActualizacion: string;
}
const object = (v: unknown): Record<string, unknown> | undefined => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
const text = (v: unknown): string => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
export const CUIP_PATTERN = /^[A-Z0-9]{20}$/; // Regla utilizada en SIAU.
export function filtrosPersonas(tipo: TipoFiltroPersona, entrada: string): FiltrosPersonas {
  const valor = entrada.trim().toUpperCase();
  if (!valor) return {curp: null, cuip: null};
  if (tipo === 'curp') {
    if (!/^[A-Z0-9]{18}$/.test(valor)) throw new Error('La CURP debe contener 18 caracteres alfanuméricos.');
    return {curp: valor, cuip: null};
  }
  if (!CUIP_PATTERN.test(valor)) throw new Error('El CUIP debe contener exactamente 20 caracteres alfanuméricos, sin espacios ni guiones.');
  return {curp: null, cuip: valor};
}
export function personasDesdeRespuesta(data: unknown, filtros: FiltrosPersonas): PersonaConsulta[] {
  if (data == null) return [];
  const root = object(data);
  const list = Array.isArray(data) ? data : ['personas','resultados','registros','items','data'].map(key => root?.[key]).find(Array.isArray);
  const rows: unknown[] = Array.isArray(list) ? list : root && (root['curp'] || root['cuip'] || root['persona']) ? [root] : (() => { throw new Error('El formato del listado de personas no es reconocido.'); })();
  return rows.map(raw => {
    const outer = object(raw);
    const row = object(outer?.['persona']) ?? outer;
    if (!row) throw new Error('El servidor devolvió un registro de persona inválido.');
    const curp = text(row['curp'] ?? outer?.['curp']).toUpperCase();
    const cuip = text(row['cuip'] ?? outer?.['cuip']).toUpperCase();
    if (!curp && !cuip) throw new Error('Se recibió una persona sin CURP ni CUIP.');
    if ((filtros.curp && curp !== filtros.curp) || (filtros.cuip && cuip !== filtros.cuip)) throw new Error('El resultado no corresponde al filtro solicitado.');
    const nombre = text(row['nombreCompleto']) || [text(row['nombre'] ?? row['nombres']),text(row['primerApellido'] ?? row['apellidoPaterno']),text(row['segundoApellido'] ?? row['apellidoMaterno'])].filter(Boolean).join(' ');
    const estado = row['estatus'] ?? outer?.['estatus'];
    return {curp, cuip, nombre, folio: text(row['folio'] ?? outer?.['folio']), estatus: text(object(estado)?.['descripcion'] ?? estado), ultimaActualizacion: text(row['ultimaActualizacion'] ?? row['fechaActualizacion'] ?? row['fechaModificacion'] ?? outer?.['ultimaActualizacion'])};
  });
}
