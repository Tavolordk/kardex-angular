import { curpBirth, normalizeCurp } from './registro-validation';

export type RenapoResultado = 'encontrada' | 'no-encontrada';
interface RenapoRespuesta {
  success: boolean;
  message?: string | null;
  errors?: string[] | null;
  data?: {
    curp?: string | null; nombre?: string | null; primerApellido?: string | null;
    segundoApellido?: string | null; fechaNacimiento?: string | null;
    nombreCompleto?: string | null; mensajeRenapo?: string | null;
    statusOperacion?: string | null; codigoError?: string | null; tipoError?: string | null;
  } | null;
}

/** RENAPO es informativo: no devuelve datos que deban escribirse en el formulario. */
export function interpretarRenapo(response: RenapoRespuesta, curp: string): RenapoResultado {
  const data = response.data;
  if (data?.curp && normalizeCurp(data.curp) !== curp) throw new Error('RENAPO devolvió una CURP distinta.');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const message = normalize([response.message, data?.mensajeRenapo, ...(response.errors ?? [])].filter(Boolean).join(' '));
  const absent = /\b(?:CURP|PERSONA|REGISTRO)\s+(?:NO\s+(?:EXISTE|ENCONTRAD[AO]|LOCALIZAD[AO]|REGISTRAD[AO])|INEXISTENTE)\b|\bNO\s+SE\s+(?:ENCONTRO|LOCALIZO)\s+(?:LA\s+|EL\s+)?(?:CURP|PERSONA|REGISTRO)\b/.test(message);
  const hasIdentity = !![data?.nombre, data?.primerApellido, data?.segundoApellido, data?.nombreCompleto, data?.fechaNacimiento].some(value => value?.trim());
  if (absent && !hasIdentity) return 'no-encontrada';
  if (response.success !== true || data?.codigoError?.trim() || data?.tipoError?.trim()) throw new Error('RENAPO no confirmó la consulta.');
  const status = normalize(data?.statusOperacion?.trim() ?? '');
  if (status && status !== 'EXITOSO' && status !== 'EXITOSA') throw new Error('RENAPO no confirmó la consulta.');
  if (hasIdentity && !absent) return 'encontrada';
  if (!data) return 'no-encontrada';
  // Una respuesta vacía o ambigua no equivale a una inexistencia confirmada.
  throw new Error('RENAPO no confirmó si la CURP existe.');
}

type CamposPersona = Partial<Record<'nombres' | 'primerApellido' | 'segundoApellido' | 'fechaNacimiento', string>>;
type PersonaKardex = { nombre?: string | null; primerApellido?: string | null; segundoApellido?: string | null; fechaNacimiento?: string | null };
export function datosPersonaKardex(persona: PersonaKardex, curp: string): CamposPersona {
  const fields: CamposPersona = {};
  if (persona.nombre?.trim()) fields.nombres = persona.nombre.trim();
  if (persona.primerApellido?.trim()) fields.primerApellido = persona.primerApellido.trim();
  if (persona.segundoApellido?.trim()) fields.segundoApellido = persona.segundoApellido.trim();
  const date = persona.fechaNacimiento?.trim() ?? '';
  let birth = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date) ? date.slice(0,10) : '';
  const parts = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(date);
  if (parts) birth = `${parts[3]}-${parts[2]}-${parts[1]}`;
  if (birth && birth === curpBirth(curp)) fields.fechaNacimiento = birth;
  return fields;
}
