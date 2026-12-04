import { draftStorage } from './draft-workspace';
import { rutaArchivoServidor } from './kardex-ruta-archivo';
import { claveJornada, fechaIso, jornadaCompatible } from './kardex-final-compat';
import { RegistroDraft, EMPTY_REGISTRO_DRAFT } from '../domain/models/registro.model';

/** Representación mínima, tipada en la raíz, del contrato CedulaRequest de KardexSaveApi. */
export interface CedulaPayload {
  idUsuario?: number;
  curp?: string | null;
  secciones: Record<string, unknown>;
}

const read = <T>(key: string, fallback: T): T => {
  if (typeof localStorage === 'undefined') return fallback;
  try { return JSON.parse(draftStorage(localStorage).getItem(key) ?? 'null') as T ?? fallback; }
  catch { return fallback; }
};
const laboral = <T>(key: string, fallback: T): T => read(`kardex.demo.laboral.${key}`, fallback);
const text = (value: unknown): string => String(value ?? '').trim();
const cat = (value: unknown): { descripcion: string } | undefined => {
  const descripcion = text(value);
  // Los selects actuales guardan la descripción, no el id del catálogo.
  // No se inventan ids numéricos: CatalogoRef admite descripcion sin id.
  return descripcion ? { descripcion } : undefined;
};
const date = (value: unknown): string | undefined => {
  const input = text(value);
  if (!input) return undefined;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(input) ? input : input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)?.slice(1).reverse().join('-');
  return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : undefined;
};
const numberOrUndefined = (value: unknown): number | undefined => {
  const raw = text(value);
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};
const personFields = (form: RegistroDraft): Record<string, unknown> => ({
  identificacionBasica: {
    nombre: form.nombres || undefined,
    primerApellido: form.primerApellido || undefined,
    segundoApellido: form.segundoApellido || undefined,
    fechaNacimiento: date(form.fechaNacimiento),
    sexo: cat(form.sexo),
    identidadGenero: cat(form.identidadGenero),
    entidadNacimiento: cat(form.entidadNacimiento),
    municipioNacimiento: cat(form.municipioNacimiento),
    cuip: form.cuip || undefined,
    estadoCivil: cat(form.estadoCivil),
    numeroNomina: form.numeroNomina || undefined,
    numeroDependientesEconomicos: numberOrUndefined(form.dependientes),
    licenciaConducir: form.licenciaConducir === 'si'
      ? { numero: form.numeroLicencia || undefined,
          archivo: form.documentoLicenciaNombre ? { nombre: form.documentoLicenciaNombre } : undefined }
      : undefined,
    vulnerabilidades: form.gruposVulnerables.map(tipo => ({ tipoVulnerabilidad: cat(tipo) }))
  },
  residencia: {
    entidadFederativa: cat(form.entidadResidencia),
    municipio: cat(form.municipioResidencia),
    calle: form.calle || undefined, numeroExterior: form.numeroExterior || undefined,
    numeroInterior: form.numeroInterior || undefined, colonia: form.colonia || undefined,
    codigoPostal: form.codigoPostal || undefined
  },
  contacto: {
    contactos: form.contactos.map(item => ({ telefonoCelular: item.telefono || undefined, correoElectronico: item.correo || undefined })),
    contactosEmergencia: form.contactosEmergencia.map(item => ({ apPaterno:item.apPaterno, apMaterno:item.apMaterno, nombreCompleto: item.nombre || undefined, telefono: item.telefono || undefined, parentesco: cat(item.parentesco) }))
  },
  fotografiaBiometricos: {
    // La API solo define {nombre,ruta}; un data URL local NO es una ruta de archivo subida.
    fotografia: form.photoName ? { nombre: form.photoName, esFotografiaActualizada: true } : undefined,
    cuentaConRegistroBiometrico: form.biometrico === 'si'
  }
});

function recruitment(): Record<string, unknown> | undefined {
  interface Process { folio?: string; convocatoria?: string; perfilIngreso?: string; estrategiaCodigo?: string; estrategiaDetalle?: string; fecha?: string; estatus?: string; resultado?: string; causaNoIngreso?: string; fechaResolucion?: string; }
  const items = read<Process[]>('kardex.demo.reclutamiento.v2', []);
  if (!items.length) return undefined;
  return { procesos: items.map(p => ({
    folioProceso: p.folio || undefined, convocatoria: cat(p.convocatoria), perfilIngreso: cat(p.perfilIngreso),
    estrategiaReclutamiento: cat(p.estrategiaCodigo), especificacionEstrategia: p.estrategiaDetalle || undefined,
    fechaRegistro: date(p.fecha), estatusReclutamiento: cat(p.estatus),
    resultadoSeleccion: cat(p.resultado), causaNoIngreso: cat(p.causaNoIngreso), fechaResolucion: date(p.fechaResolucion)
  })) };
}

export function jornadaCapturada(raw: string) {
  const [turno = '', horas = '', descanso = '', vigencia = ''] = raw.split(' · ');
  const [entrada = '', salida = ''] = horas.split(/[–-]/);
  const dias = descanso.replace(/^Descanso:\s*/, '').split(',').map(x => x.trim()).filter(Boolean);
  return { jornadaTurno: cat(turno), horaEntrada: entrada || undefined, horaSalida: salida || undefined, diasDescanso: dias.map(cat).filter(Boolean), fechaVigencia: vigencia.replace(/^Vigencia: /, '') || undefined };
}

function conditions(): Record<string, unknown> | undefined {
  interface Adscripcion { fechaInicioAdscripcion?: string; placa: string; institucion: string; dependencia: string; entidad: string; municipio: string; jerarquia: string; estatus: string; }
  interface Arma { tipo: string; licencia: string; fecha: string; vigencia: string; }
  const adscripciones = laboral<Adscripcion[]>('adscripciones', []);
  const armas = laboral<Arma[]>('armas', []);
  const jornadas = laboral<string[]>('jornadas', []);
  const reingresos = laboral<string[]>('reingresos', []);
  const regimen = laboral('regimen', '');
  const situacion = laboral('situacion', '');
  const fechaCargo = laboral('fechaCargo', '');
  const ingreso = laboral('ingreso', '');
  const vacaciones = laboral('vacaciones', '');
  const mecanismo = laboral('mecanismoFinanciamiento', '');
  const seguridad = {
    institucionSocial: laboral('institucionSocial', ''),
    numeroSeguridadSocial: laboral('numeroSeguridadSocial', ''),
    tipoPrestacion: laboral('tipoPrestacion', ''),
    institucionVivienda: laboral('institucionVivienda', ''),
    tipoVivienda: laboral('tipoVivienda', '')
  };
  const hasSecurity = Object.values(seguridad).some(Boolean);
  if (!adscripciones.length && !armas.length && !jornadas.length && !reingresos.length &&
      !regimen && !situacion && !fechaCargo && !ingreso && !vacaciones && !mecanismo && !hasSecurity) return undefined;
  return {
    adscripciones: adscripciones.map(a => ({ fechaInicioAdscripcion: date(a.fechaInicioAdscripcion), numeroPlaca: a.placa, institucionAdscripcion: cat(a.institucion), dependenciaAdscripcion: cat(a.dependencia), entidadAdscripcion: cat(a.entidad), municipioAdscripcion: cat(a.municipio), jerarquia: cat(a.jerarquia), estatusAdscripcion: cat(a.estatus) })),
    situacionCondicionLaboral: {
      condicionesVigentes: { regimenLaboral: cat(regimen), situacionLaboral: cat(situacion), fechaInicioCargoActual: date(fechaCargo) },
      ingresoInstitucion: { fechaIngresoInicial: date(ingreso), reingresos: reingresos.map(value => ({ fechaReingreso: date(value) })) },
      jornadas: jornadas.map(raw => { const j = jornadaCapturada(raw); return { ...j, fechaVigencia: j.fechaVigencia || laboral('fechaVigenciaJornadaAnterior', '') || undefined }; })
    },
    licenciasPortacionArma: armas.map(a => ({ numeroLicencia: a.licencia, tipoArma: cat(a.tipo), fechaLicencia: date(a.fecha), fechaVigencia: date(a.vigencia) })),
    percepcionesVacacionesNomina: { percepciones: [{ mecanismoFinanciamiento: cat(mecanismo), diasVacacionesAnuales: numberOrUndefined(vacaciones) }] },
    seguridadSocialPrestaciones: hasSecurity ? seguridad : undefined
  };
}

/** @deprecated Compatibilidad de pruebas/legado. El repositorio HTTP usa buildKardexFinal. */
export function buildCedula(form: RegistroDraft, previous?: CedulaPayload | null, activeSection?: string): CedulaPayload {
  const secciones: Record<string, unknown> = { ...(previous?.secciones ?? {}), datosPersonales: personFields(form) };
  const reclutamiento = recruitment();
  const laborales = conditions();
  if (reclutamiento || activeSection === 'reclutamientoSeleccion') secciones['reclutamientoSeleccion'] = reclutamiento ?? { procesos: [] };
  if (laborales || activeSection === 'condicionesLaborales') secciones['condicionesLaborales'] = laborales ?? { adscripciones: [], licenciasPortacionArma: [], situacionCondicionLaboral: {} };
  return { curp: form.curp || previous?.curp || undefined, secciones };
}

/** Traduce los valores del backend que tienen equivalente en el formulario actual. */
export function restorePerson(cedula: CedulaPayload): Partial<RegistroDraft> {
  const sec = (cedula.secciones?.['datosPersonales'] ?? {}) as Record<string, Record<string, any> | undefined>;
  const id = sec['identificacionBasica'] ?? {};
  const res = sec['residencia'] ?? {};
  const con = sec['contacto'] ?? {};
  const foto = sec['fotografiaBiometricos'] ?? {};
  const get = (v: unknown): string => typeof v === 'string' ? v : '';
  const description = (v: unknown): string => { const ref = v as {id?:unknown;descripcion?:unknown} | null; return typeof v === 'string' || typeof v === 'number' ? String(v) : get(ref?.descripcion) || (ref?.id != null ? String(ref.id) : ''); };
  const fromDate = (v: unknown): string => get(v).slice(0, 10);
  const contacts = Array.isArray(con['contactos']) ? con['contactos'] : [];
  const emergencies = Array.isArray(con['contactosEmergencia']) ? con['contactosEmergencia'] : [];
  const out: Partial<RegistroDraft> = {
    curp: get(cedula.curp), cuip: get(id['cuip']), numeroNomina: get(id['numeroNomina']),
    nombres: get(id['nombre'] ?? id['nombres']), primerApellido: get(id['primerApellido']), segundoApellido: get(id['segundoApellido']),
    fechaNacimiento: fromDate(id['fechaNacimiento']), nacionalidad: description(id['paisNacimiento'] ?? id['idPaisNacimiento']), nacionalidadRnpsp: description(id['nacionalidad'] ?? id['idNacionalidad']), sexo: description(id['sexo'] ?? id['idSexo']), identidadGenero: description(id['identidadGenero'] ?? id['idIdentidadGenero']),
    entidadNacimiento: description(id['entidadNacimiento'] ?? id['idEntidadNacimiento']), municipioNacimiento: description(id['municipioNacimiento'] ?? id['idMunicipioNacimiento']),
    estadoCivil: description(id['estadoCivil'] ?? id['idEstadoCivil']), tipoSangre: description(id['tipoSangre'] ?? id['idTipoSangre']), factorSangre: description(id['factorRh'] ?? id['factorSangre'] ?? id['idFactorRh']), dependientes: id['numeroDependientesEconomicos'] == null ? '' : String(id['numeroDependientesEconomicos']),
    numeroLicencia: get(id['licenciaConducir']?.numero), licenciaConducir: id['licenciaConducir'] ? 'si' : 'no', inicioLicencia: fromDate(id['licenciaConducir']?.fechaInicioVigencia), finLicencia: fromDate(id['licenciaConducir']?.vigencia), documentoLicenciaNombre: get(id['licenciaConducir']?.archivo?.nombre), rutaLicencia: rutaArchivoServidor(id['licenciaConducir']?.archivo?.ruta) ?? '', gruposVulnerables: (Array.isArray(id['vulnerabilidades']) ? id['vulnerabilidades'] : []).map((v:any)=>description(v?.tipoVulnerabilidad ?? v?.idTipoVulnerabilidad ?? v)).filter(Boolean),
    entidadResidencia: description(res['entidadFederativa'] ?? res['idEntidadFederativa']), municipioResidencia: description(res['municipio'] ?? res['idMunicipio']),
    calle: get(res['calle']), numeroExterior: get(res['numeroExterior']), numeroInterior: get(res['numeroInterior']),
    colonia: get(res['colonia']), codigoPostal: get(res['codigoPostal']),
    contactos: contacts.some((x:any)=>x.idVContacto!=null) ? [true,false].flatMap(principal=>{const grupo=contacts.filter((x:any)=>!!x.esPrincipal===principal);const tels=grupo.filter((x:any)=>[1,2].includes(x.idVContacto));const emails=grupo.filter((x:any)=>x.idVContacto===3);return Array.from({length:Math.max(tels.length,emails.length)},(_,i)=>({id:`remote-contact-${principal}-${i}`,telefono:get(tels[i]?.valor),correo:get(emails[i]?.valor)}));}) : contacts.map((x: Record<string, unknown>, index: number) => ({ id: `remote-contact-${index}`, telefono: get(x['telefonoCelular']), correo: get(x['correoElectronico']) })),
    contactosEmergencia: emergencies.map((x: Record<string, unknown>, index: number) => ({ id: `remote-emergency-${index}`, apPaterno:get(x['apPaterno']), apMaterno:get(x['apMaterno']), nombre: get(x['nombreCompleto']) || get(x['nombre']), telefono: get(x['telefono']) || get((x['mediosContacto'] as any[])?.find(m=>[1,2].includes(m.idVContacto))?.valor), parentesco: description(x['parentesco']) || String(x['idParentesco'] ?? '') })),
    biometrico: foto['cuentaConRegistroBiometrico'] === false ? 'no' : 'si',
    photoName: get(foto['fotografia']?.nombre), fechaToma: fromDate(foto['fotografia']?.fechaToma ?? foto['fechaToma']),
    rutaFoto: rutaArchivoServidor(foto['fotografia']?.ruta) ?? ''
  };
  // No se sobrescriben valores locales que el contrato remoto no admite (data URLs, nacionalidad, etc.).
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value !== '' && (!Array.isArray(value) || value.length > 0))) as Partial<RegistroDraft>;
}

/** Al recuperar un borrador, restablece también los paneles independientes del formulario principal. */
export function restoreOtherSections(cedula: CedulaPayload, conservarVigenciasLocales = true, preferirLocal = false): void {
  if (typeof localStorage === 'undefined') return;
  const sec = cedula.secciones ?? {};
  const rec = sec['reclutamientoSeleccion'] as { procesos?: any[] } | undefined;
  if (Array.isArray(rec?.procesos) && (!preferirLocal || draftStorage(localStorage).getItem('kardex.demo.reclutamiento.v2')===null)) {
    const get = (v: unknown): string => typeof v === 'string' ? v : '';
    const d = (v: unknown): string => get(v).slice(0, 10);
    const desc = (v: any): string => get(v?.descripcion) || String(v?.id ?? v ?? '');
    draftStorage(localStorage).setItem('kardex.demo.reclutamiento.v2', JSON.stringify(rec.procesos.map(p => ({
      folio: get(p.folioProceso), convocatoria: desc(p.convocatoria ?? p.convocatoriaId), perfilIngreso: desc(p.perfilIngreso ?? p.perfilIngresoId),
      estrategia: desc(p.estrategiaReclutamiento ?? p.estrategiaReclutamientoId), estrategiaCodigo: desc(p.estrategiaReclutamiento ?? p.estrategiaReclutamientoId),
      estrategiaDetalle: get(p.especificacionEstrategia), fecha: d(p.fechaRegistro).split('-').reverse().join('/'),
      fechaResolucion: d(p.fechaResolucion), estatus: desc(p.estatusReclutamiento ?? p.estatusReclutamientoId), resultado: desc(p.resultadoSeleccion ?? p.resultadoSeleccionId), causaNoIngreso: desc(p.causaNoIngreso ?? p.causaNoIngresoId)
    }))));
  }
  const laboralSec = sec['condicionesLaborales'] as Record<string, any> | undefined;
  if (!laboralSec) return;
  const desc = (v: any): string => typeof v?.descripcion === 'string' ? v.descripcion : String(v?.id ?? (typeof v==='object'?'':v) ?? '');
  const val = (v: unknown): string => typeof v === 'string' ? v : '';
  const d = (v: unknown): string => val(v).slice(0, 10);
  const put = (key: string, value: unknown): void => { const k=`kardex.demo.laboral.${key}`; if (!preferirLocal || draftStorage(localStorage).getItem(k)===null) draftStorage(localStorage).setItem(k,JSON.stringify(value)); };
  const a= laboralSec['adscripcionLaboral'];
  if(a && typeof a==='object') { const c=a.cargo ?? {}; put('adscripciones',[{fechaInicioAdscripcion:d(a.fechaInicioAdscripcion),fechaFinAdscripcion:d(a.fechaFinAdscripcion),placa:val(c.numeroPlaca),institucion:desc(a.institucionAdscripcion ?? a.idInstitucionAdscripcion),dependencia:desc(a.dependenciaAdscripcion ?? a.idDependenciaAdscripcion),estatus:desc(a.estatusAdscripcion ?? a.idEstatusAdscripcion),entidad:desc(a.entidadAdscripcion),municipio:desc(a.municipioAdscripcion),jerarquia:desc(c.jerarquia ?? c.idJerarquia)}]); put('regimen',desc(c.regimenLaboral ?? c.idRegimenLaboral));put('situacion',desc(c.situacionLaboral ?? c.idSituacionLaboral));put('fechaCargo',d(c.fechaInicioCargo));put('fechaFinCargo',d(c.fechaFinCargo)); }
  if (Array.isArray(laboralSec['adscripciones'])) put('adscripciones', laboralSec['adscripciones'].map((a: any) => ({ fechaInicioAdscripcion: d(a.fechaInicioAdscripcion), placa: val(a.numeroPlaca), institucion: desc(a.institucionAdscripcion), dependencia: desc(a.dependenciaAdscripcion), entidad: desc(a.entidadAdscripcion), municipio: desc(a.municipioAdscripcion), jerarquia: desc(a.jerarquia), estatus: desc(a.estatusAdscripcion) })));
  if (Array.isArray(laboralSec['licenciasPortacionArma'])) put('armas', laboralSec['licenciasPortacionArma'].map((a: any) => ({ tipo: desc(a.tipoArma ?? a.idTipoArma), licencia: val(a.numeroLicencia), fecha: d(a.fechaLicencia), vigencia: d(a.fechaVigencia) })));
  const situacion = laboralSec['situacionCondicionLaboral'] ?? {};
  const vigentes = situacion['condicionesVigentes'] ?? {};
  if (vigentes['regimenLaboral']) put('regimen', desc(vigentes.regimenLaboral));
  if (vigentes['situacionLaboral']) put('situacion', desc(vigentes.situacionLaboral));
  if (vigentes['fechaInicioCargoActual']) put('fechaCargo', d(vigentes.fechaInicioCargoActual));
  const ingreso = laboralSec['ingresoInstitucion'] ?? situacion['ingresoInstitucion'] ?? {};
  if (ingreso['fechaIngresoInicial']) { put('ingreso', d(ingreso.fechaIngresoInicial)); put('ingresoRegistrado', true); }
  if (Array.isArray(ingreso['reingresos'])) put('reingresos', ingreso['reingresos'].map((r: any) => d(r.fechaReingreso)));
  // No perder la fecha capturada localmente si el DTO temporal antiguo no la devuelve.
  const jornadas = laboralSec['jornadas'] ?? situacion['jornadas'];
  if (Array.isArray(jornadas)) {
    const anteriores = conservarVigenciasLocales ? laboral<unknown[]>('jornadas', []) : [];
    put('jornadas', jornadas.map((raw: unknown) => {
      const j = jornadaCompatible(raw);
      const coincidencias = [...new Set(anteriores.filter(a=>claveJornada(a)===claveJornada(raw)).map(a=>fechaIso(jornadaCompatible(a).fechaVigencia)).filter(Boolean))];
      const fecha = fechaIso(j.fechaVigencia) ?? (coincidencias.length===1 ? coincidencias[0] : null);
      return `${j.jornadaTurno?.descripcion ?? ''} · ${j.horaEntrada ?? ''}–${j.horaSalida ?? ''} · Descanso: ${j.diasDescanso.map(v=>v?.descripcion ?? '').join(', ')}${fecha ? ' · Vigencia: '+fecha : ''}`;
    }));
  }
  const percepciones = laboralSec['percepcionesVacacionesNomina']?.percepciones?.[0];
  const nomina = laboralSec['percepcionesVacacionesNomina']?.recibosNomina?.[0];
  const persona = restorePerson(cedula);
  if (persona.numeroNomina) put('numeroNomina', persona.numeroNomina);
  if (nomina?.numeroNomina != null) put('numeroNomina', String(nomina.numeroNomina));
  if (percepciones?.percepcionMensual != null || percepciones?.sueldo != null) put('sueldo',String(percepciones.percepcionMensual ?? percepciones.sueldo));
  if (percepciones) { if (percepciones.diasVacacionesAnuales != null) put('vacaciones', String(percepciones.diasVacacionesAnuales)); if (percepciones.mecanismoFinanciamiento ?? percepciones.idMecanismoFinanciamiento) put('mecanismoFinanciamiento', desc(percepciones.mecanismoFinanciamiento ?? percepciones.idMecanismoFinanciamiento)); if(percepciones.porcentajePrimaVacacional!=null)put('primaVacacional',String(percepciones.porcentajePrimaVacacional)); if(percepciones.otrasPrestacionesEconomicas!=null)put('otrasPrestaciones',val(percepciones.otrasPrestacionesEconomicas)); }
  const seguridad = laboralSec['seguridadSocialPrestaciones'];
  if (seguridad && typeof seguridad === 'object') {
    const sv=seguridad.saludSeguroVida ?? {}, vr=seguridad.viviendaRetiro ?? {}, ap=seguridad.apoyosSocialesFamiliaresEducativos ?? {};
    for(const [key,value] of Object.entries({institucionSocial:desc(sv.institucionSeguridadSocial ?? sv.idInstitucionSeguridadSocial),institucionVivienda:desc(vr.institucionVivienda ?? vr.idInstitucionVivienda),tipoVivienda:desc(vr.tipoVivienda ?? vr.idTipoVivienda),polizaSeguroVida:val(sv.numeroPolizaSeguroVida),tipoApoyoFamiliares:desc(ap.tipoApoyoFamiliares ?? ap.idTipoApoyoFamiliares),tipoBecaPersonal:desc(ap.tipoBecaPersonal ?? ap.idTipoBecaPersonal),tipoBecaHijos:desc(ap.tipoBecaHijasHijos ?? ap.idTipoBecaHijasHijos)}))if(value)put(key,value);
    for(const [key,value] of Object.entries({seguroVida:sv.cuentaConSeguroVida,riesgosTrabajo:sv.cuentaConCoberturaRiesgosTrabajo,fondoRetiro:vr.cuentaConFondoRetiro,apoyosFamiliares:ap.cuentaConApoyosFamiliares,becaPersonal:ap.cuentaConBecasPersonal,becaHijos:ap.cuentaConBecasHijasHijos,guarderia:ap.cuentaConPrestacionGuarderia,valesDespensa:ap.cuentaConValesDespensa}))if(typeof value==='boolean')put(key,value?'si':'no');
  }
  if (seguridad && typeof seguridad === 'object') for (const key of ['institucionSocial', 'numeroSeguridadSocial', 'tipoPrestacion', 'institucionVivienda', 'tipoVivienda']) if (typeof seguridad[key] === 'string') put(key, seguridad[key]);
}
