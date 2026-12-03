import type { RegistroDraft, RegistroStepKey } from './registro.model';
export type FieldIssue = { key: keyof RegistroDraft; label: string };
export const normalizeCurp = (value: string): string => value.trim().toUpperCase();
const alphabet = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const pattern = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9]\d$/;
export function curpBirth(value: string): string {
  const c = normalizeCurp(value);
  if (!pattern.test(c)) return '';
  const year = (/\d/.test(c[16]) ? '19' : '20') + c.slice(4,6);
  const date = `${year}-${c.slice(6,8)}-${c.slice(8,10)}`;
  const parsed = new Date(date+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date ? date : '';
}
export function validCurp(value: string): boolean {
  const c = normalizeCurp(value);
  if (!pattern.test(c) || !curpBirth(c)) return false;
  const sum = [...c.slice(0,17)].reduce((s,ch,i)=>s+alphabet.indexOf(ch)*(18-i),0);
  return (10-sum%10)%10 === Number(c[17]);
}
export function adultBirth(value: string): boolean {
  const d = new Date(value+'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==value) return false;
  const now = new Date(); const max = `${now.getFullYear()-18}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  return value <= max;
}
const filled = (v: unknown): boolean => Array.isArray(v) ? v.length>0 : String(v ?? '').trim().length>0;
const email = (v:string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const phone = (v:string) => /^\d{10}$/.test(v);
export function personalChecks(d: Partial<RegistroDraft>, step: RegistroStepKey): {total:number; issues:FieldIssue[]} {
  let total=0; const issues:FieldIssue[]=[];
  const check=(key:keyof RegistroDraft,label:string,valid:boolean=filled(d[key]))=>{total++;if(!valid)issues.push({key,label});};
  if(step==='identificacion') {
    const curp=normalizeCurp(d.curp??'');
    check('curp','CURP válida (estructura y dígito verificador)',validCurp(curp));
    check('numeroNomina','Número de nómina'); check('nombres','Nombre(s)'); check('primerApellido','Primer apellido');
    check('fechaNacimiento','Fecha de nacimiento congruente y edad mínima de 18 años',adultBirth(d.fechaNacimiento??'') && curpBirth(curp)===d.fechaNacimiento);
    check('sexo','Sexo'); check('nacionalidad','País de nacimiento'); check('estadoCivil','Estado civil');
    const mx=/M[EÉ]XICO|^MEX$/i.test(d.nacionalidad??'');
    if (curp.length===18) check('nacionalidad','País congruente con la CURP',curp.slice(11,13)==='NE' ? !!d.nacionalidad&&!mx : mx);
    if(mx){check('entidadNacimiento','Entidad de nacimiento');check('municipioNacimiento','Municipio de nacimiento');}
    if(d.licenciaConducir==='si') {check('numeroLicencia','Número de licencia');check('documentoLicenciaDataUrl','Documento de licencia',!!d.rutaLicencia || /^data:(application\/pdf|image\/jpeg);base64,/.test(d.documentoLicenciaDataUrl??''));if(d.inicioLicencia&&d.finLicencia)check('finLicencia','Vigencia de licencia',d.finLicencia>=d.inicioLicencia);}
    if(filled(d.dependientes))check('dependientes','Dependientes: entero no negativo',/^\d+$/.test(String(d.dependientes)));
  } else if(step==='origen') {
    check('entidadResidencia','Entidad de residencia');check('municipioResidencia','Municipio de residencia');check('calle','Calle');check('codigoPostal','Código postal de cinco dígitos',/^\d{5}$/.test(d.codigoPostal??''));
    if(filled(d.numeroExterior))check('numeroExterior','Número exterior o S/N',! /^(N\/?A|NO APLICA|NINGUNO|SIN NUMERO|-)$/i.test(d.numeroExterior??''));
  } else if(step==='contacto') {
    check('contactos','Al menos un teléfono de 10 dígitos y correo válido',!!d.contactos?.length && d.contactos.every(c=>phone(c.telefono)&&email(c.correo)));
    check('contactosEmergencia','Uno o dos contactos de emergencia completos',!!d.contactosEmergencia?.length && d.contactosEmergencia.length<=2 && d.contactosEmergencia.every(c=>filled(c.nombre)&&phone(c.telefono)&&filled(c.parentesco)));
  } else {
    check('photoDataUrl','Fotografía JPG o PNG',!!d.rutaFoto || /^data:image\/(jpeg|png);base64,/.test(d.photoDataUrl??''));
  }
  return {total,issues};
}
export const personalSteps: RegistroStepKey[]=['identificacion','origen','contacto','fotografia'];
export function personalPercent(d:Partial<RegistroDraft>,step:RegistroStepKey):number {const {total,issues}=personalChecks(d,step);return issues.length ? Math.min(99,Math.round(100*(total-issues.length)/total)) : 100;}
