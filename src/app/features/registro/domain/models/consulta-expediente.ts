/** Adaptador de consulta institucional. No escribe en el workspace de captura. */
export interface FiltrosExpediente { curp: string; cuip: string; }
type JsonRecord = Record<string, unknown>;
export interface CampoConsulta { etiqueta: string; valor: string; }
export interface ApartadoConsulta { clave: string; titulo: string; campos: CampoConsulta[]; }
export interface ExpedienteConsulta { curp: string; cuip: string; nombre: string; apartados: ApartadoConsulta[]; secciones: Record<string, unknown>; }
const object = (v: unknown): JsonRecord | undefined => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as JsonRecord : undefined;
const str = (v: unknown): string => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const titles: Record<string, string> = {
  datosPersonales: 'Datos personales', reclutamientoSeleccion: 'Reclutamiento y selección', condicionesLaborales: 'Condiciones laborales y prestaciones', controlConfianza: 'Control de confianza', certificacionIndividual: 'Certificación individual', formacionAcademica: 'Formación académica', profesionalizacion: 'Profesionalización', estimulosReconocimientos: 'Estímulos y reconocimientos', separacionCargo: 'Separación del cargo', regimenDisciplinario: 'Régimen disciplinario', salud: 'Salud y bienestar'
};
const label = (key: string): string => {
  const name = key.replace(/([a-záéíóú0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
};
export function prepararFiltrosConsulta(f: FiltrosExpediente): { curp: string | null; cuip: string | null } {
  const curp = f.curp.trim().toUpperCase(), cuip = f.cuip.trim().toUpperCase();
  if (!curp && !cuip) throw new Error('Ingresa la CURP o el CUIP para consultar.');
  if (curp && !/^[A-Z0-9]{18}$/.test(curp)) throw new Error('La CURP debe contener 18 caracteres alfanuméricos.');
  if (cuip && cuip.length > 25) throw new Error('Verifica la longitud del CUIP.');
  return {curp: curp || null, cuip: cuip || null};
}
function campos(value: unknown, path = '', depth = 0): CampoConsulta[] {
  if (depth > 16) return [{etiqueta:path, valor:'Información anidada no disponible en esta vista.'}];
  if (value === null || value === undefined || value === '') return [{etiqueta:path, valor:'Sin datos'}];
  if (Array.isArray(value)) return value.length ? value.flatMap((v, i) => campos(v, `${path}${path ? ' / ' : ''}Registro ${i + 1}`, depth + 1)) : [{etiqueta:path, valor:'Sin registros'}];
  const obj = object(value);
  if (obj) {
    if (typeof obj['descripcion'] === 'string' && Object.keys(obj).every(k => ['id','descripcion','activo'].includes(k))) return [{etiqueta:path, valor:obj['descripcion']}];
    const entries = Object.entries(obj).filter(([key]) => !/^(base64|photoDataUrl|accessToken|refreshToken|token|password|contrasena)$/i.test(key));
    return entries.length ? entries.flatMap(([k,v]) => campos(v, path ? `${path} / ${label(k)}` : label(k), depth + 1)) : [{etiqueta:path, valor:'Sin datos visibles'}];
  }
  const text = typeof value === 'boolean' ? (value ? 'Sí' : 'No') : str(value);
  return [{etiqueta:path || 'Información', valor: /^data:/i.test(text) || text.length > 4000 ? 'Contenido no disponible para vista de texto.' : text || 'Sin datos'}];
}
/** Acepta una cédula, un arreglo de cédulas o un objeto resultados. Las formas deben confirmarse con Swagger. */
export function expedientesDesdeRespuesta(data: unknown, filtros: ReturnType<typeof prepararFiltrosConsulta>): ExpedienteConsulta[] {
  if (data === null) return [];
  const root = object(data);
  const rows = Array.isArray(data) ? data : Array.isArray(root?.['resultados']) ? root!['resultados'] as unknown[] : [data];
  return rows.map(raw => {
    const outer = object(raw);
    const row = object(outer?.['cedula']) ?? outer;
    if (!row) throw new Error('El servidor devolvió un formato de expediente no reconocido.');
    const secciones = object(row['secciones']);
    // Algunos contratos devuelven los apartados directamente en el objeto raíz.
    const sections = secciones ?? Object.fromEntries(Object.keys(titles).filter(k => k in row).map(k => [k,row[k]]));
    const personal = object(sections['datosPersonales']);
    const identidad = object(personal?.['identificacionBasica']) ?? personal ?? {};
    const curp = (str(row['curp']) || str(outer?.['curp']) || str(identidad['curp'])).toUpperCase();
    const cuip = (str(row['cuip']) || str(outer?.['cuip']) || str(identidad['cuip'])).toUpperCase();
    if (!curp || (filtros.curp && curp !== filtros.curp) || (filtros.cuip && cuip && cuip !== filtros.cuip)) throw new Error('No se pudo verificar la identidad del expediente recibido.');
    const nombre = str(row['nombreCompleto']) || str(outer?.['nombreCompleto']) || [str(identidad['nombre'] ?? identidad['nombres'] ?? row['nombre']), str(identidad['primerApellido'] ?? row['primerApellido']), str(identidad['segundoApellido'] ?? row['segundoApellido'])].filter(Boolean).join(' ') || 'Expediente';
    const apartados = Object.entries(sections).map(([clave, val]) => ({clave, titulo: titles[clave] ?? label(clave), campos: campos(val)}));
    return {curp, cuip, nombre, apartados, secciones: sections};
  });
}
