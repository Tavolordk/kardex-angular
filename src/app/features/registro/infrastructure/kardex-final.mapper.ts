import { referenciaLocal, opcionProvisionalUnica, catalogoLocal } from '../../catalogos/domain/models/catalogos-locales';
import { claveCatalogo, fechaIso, jornadaCompatible, jornadasRemotas, vigenciaJornada, normalizarFechasFinal } from './kardex-final-compat';
import type { AdaptacionFinal } from './kardex-final-compat';
import { opcionSeleccionada } from '../../catalogos/domain/models/seleccion-catalogo';
import type { RegistroDraft } from '../domain/models/registro.model';
import type { CatalogosService } from '../../catalogos/infrastructure/catalogos.service';
import type {
  CatalogoOption,
  CatalogoEndpoint,
} from '../../catalogos/domain/models/catalogo.model';
import { moduleSections } from './kardex-final-modulos.mapper';

import { rutaArchivoServidor } from './kardex-ruta-archivo';
import { readValue, numericId, yes } from './kardex-final-values';
import type { Row, Resolve, KardexFinal } from './kardex-final-values';
const normalized = (s: string) =>
  s
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
function match(options: CatalogoOption[], label: string, field: string) {
  const hit = opcionSeleccionada(options, claveCatalogo(label));
  if (hit?.id == null) throw new Error('Verifica la selección del catálogo ' + field + '.');
  return numericId(hit.id, field);
}

function fotografiaFinal(draft: RegistroDraft, pendientes: string[]) {
  const biometrico = { cuentaConRegistroBiometrico: draft.biometrico === 'si' };
  const nombre = draft.photoName?.trim();
  const ruta = rutaArchivoServidor(draft.rutaFoto);
  if (nombre && ruta) {
    return { ...biometrico, fotografia: { nombre, ruta, esFotografiaActualizada: true } };
  }
  // La fotografía permanece en el borrador. El SP acepta la ausencia del objeto,
  // pero no una ruta vacía ni el contenido Base64 dentro de VARCHAR(300).
  if (nombre || draft.photoDataUrl || draft.rutaFoto) {
    pendientes.push('Fotografía' + (nombre ? ': ' + nombre : ''));
  }
  return biometrico;
}

export async function buildKardexFinal(
  f: RegistroDraft,
  user: string,
  api: CatalogosService,
  archivosPendientes: string[] = [],
  adaptacion: AdaptacionFinal = {},
): Promise<KardexFinal> {
  const idUsuario = numericId(user, 'usuario');
  if (!idUsuario || !f.curp.trim())
    throw new Error('Se requieren la sesión y la CURP para guardar.');
  // Snapshot antes del primer await: todos los módulos se construyen con la misma captura.
  const snapshot = new Map<string, unknown>();
  const keys = ['adscripciones','armas','jornadas','reingresos','regimen','situacion','fechaCargo','fechaFinCargo','fechaVigenciaJornadaAnterior','ingreso','mecanismoFinanciamiento','vacaciones','primaVacacional','otrasPrestaciones','institucionSocial','institucionVivienda','tipoVivienda','seguroVida','polizaSeguroVida','riesgosTrabajo','fondoRetiro','apoyosFamiliares','tipoApoyoFamiliares','becaPersonal','tipoBecaPersonal','becaHijos','tipoBecaHijos','guarderia','valesDespensa'].map(k=>'kardex.demo.laboral.'+k);
  keys.push('kardex.demo.reclutamiento.v2','kardex.demo.estandares.v2');
  for (const key of keys) snapshot.set(key, readValue(localStorage,key,undefined));
  for (const key of ['formacion-academica','profesionalizacion','estimulos','separacion','regimen-disciplinario','salud']) {
    const k='kardex.modulos.v1.'+encodeURIComponent(user)+'.'+key;
    snapshot.set(k,readValue(key==='salud'?sessionStorage:localStorage,k,undefined));
  }
  const local = <T>(k: string, d: T): T => (snapshot.get(k) as T | null | undefined) ?? d;
  const avisos = adaptacion.avisos ?? [];
  const errores = new Set<string>();
  const iso = (value: unknown) => {
    const date = fechaIso(value);
    if (value !== null && value !== undefined && value !== '' && !date) errores.add('Revisa una fecha inválida en el borrador.');
    return date;
  };
  const pendiente = (error: unknown) => { errores.add(error instanceof Error ? error.message : String(error)); return null; };
  const refLocal = (clave: string, valor: unknown, requerido = false) => {
    const seleccion = claveCatalogo(valor);
    // Un catálogo todavía no publicado puede quedar vacío en el JSON temporal.
    if (adaptacion.temporal && !seleccion && !catalogoLocal(clave).length) return null;
    try { return referenciaLocal(clave, seleccion, requerido); } catch(e) { return pendiente(e); }
  };
  const localId = (clave: string, valor: unknown, requerido = false) => refLocal(clave,valor,requerido)?.id ?? null;
  const cache = new Map<CatalogoEndpoint, Promise<CatalogoOption[]>>();
  const id: Resolve = async (endpoint, value) => {
    value = claveCatalogo(value);
    if (!value) return null;
    const request = cache.get(endpoint) ?? api.obtener(endpoint);
    cache.set(endpoint, request);
    let options: CatalogoOption[];
    try { options = await request; } catch (error) { return pendiente(new Error('No fue posible consultar el catálogo ' + endpoint + '.' + (error instanceof Error ? ' ' + error.message : ''))); }
    const provisional = opcionProvisionalUnica(endpoint);
    const selected = opcionSeleccionada(options, value) ??
      (provisional && options.length === 1 && Number(options[0].id) === provisional.id &&
        normalized(options[0].label) === normalized(provisional.descripcion) ? options[0] : undefined);
    if (!selected?.id) return pendiente(new Error('Verifica la selección del catálogo ' + endpoint + ': ' + value + '.'));
    return numericId(selected.id,endpoint);
  };
  async function catalogRef(endpoint: CatalogoEndpoint, value: string) {
    const selectedId = await id(endpoint, value);
    if (selectedId === null) return null;
    const options = await cache.get(endpoint)!;
    return { id: selectedId, descripcion: options.find(o => Number(o.id) === selectedId)!.label };
  }
  let jerarquias: Promise<CatalogoOption[]> | undefined;
  async function idJerarquia(valor: string, apartado = 'promoción'): Promise<number | null> {
    valor = claveCatalogo(valor);
    if (!valor) return null;
    jerarquias ??= api.jerarquiasRnpsp();
    const opciones = await jerarquias;
    if (!opciones.length) return pendiente(new Error('No hay catálogo de jerarquías disponible.'));
    const id = Number(opcionSeleccionada(opciones, valor)?.id);
    if (Number.isSafeInteger(id) && (id > 0 || id === -1)) return id;
    return pendiente(new Error('La jerarquía del borrador ya no coincide con el catálogo. Vuelve a seleccionar la jerarquía en el registro de ' + apartado + '.'));
  }
  async function geo(state: string, city: string) {
    state = claveCatalogo(state); city = claveCatalogo(city);
    if (!state) return { estado: null, municipio: null };
    const { opciones, fuente } = await api.entidadesGeograficas(state);
    let estado: number | null;
    try { estado = match(opciones, state, 'entidad'); } catch(e) { pendiente(e); return { estado:null, municipio:null }; }
    const municipios =
      estado && city
        ? await (fuente === 'carto'
            ? api.municipiosCarto(estado)
            : api.municipiosRnpsp(estado))
        : [];
    return {
      estado: { id: estado, descripcion: opcionSeleccionada(opciones,state)?.label ?? state },
      municipio: city ? (()=>{try {return {id:match(municipios,city,'municipio'),descripcion:opcionSeleccionada(municipios,city)?.label ?? city};} catch(e) {return pendiente(e);}})() : null,
    };
  }
  const birth = await geo(f.entidadNacimiento, f.municipioNacimiento),
    home = await geo(f.entidadResidencia, f.municipioResidencia);
  const tipos =
    f.contactos.length || f.contactosEmergencia.length
      ? await api.tiposContacto()
      : [];
  function medio(valor: string, tipo: string, esPrincipal: boolean) {
    const hits = tipos.filter((o) => normalized(o.label).includes(tipo));
    if (hits.length !== 1 || hits[0].id == null)
      return pendiente(new Error('Verifica el tipo de contacto ' + tipo + '.'));
    return { idVContacto: numericId(hits[0].id, tipo), valor, esPrincipal };
  }
  function archivo(nombre: string, ruta: string | undefined) {
    if (!nombre) { errores.add('Datos personales: la licencia de conducir requiere el nombre del archivo.'); return undefined; }
    const rutaServidor = rutaArchivoServidor(ruta);
    if (!rutaServidor) {
      errores.add('Datos personales: la licencia de conducir requiere una ruta de archivo válida en el servidor.');
      return undefined;
    }
    return { nombre, ruta: rutaServidor };
  }
  const secciones: Record<string, unknown> = {
    datosPersonales: {
      identificacionBasica: {
        nombre: f.nombres,
        primerApellido: f.primerApellido,
        segundoApellido: f.segundoApellido,
        fechaNacimiento: iso(f.fechaNacimiento),
        sexo: await catalogRef('sexo', f.sexo),
        identidadGenero: await catalogRef('identidad-genero', f.identidadGenero),
        nacionalidad: claveCatalogo(f.nacionalidadRnpsp)
          ? await catalogRef('nacionalidad', f.nacionalidadRnpsp)
          : null,
        paisNacimiento: await catalogRef('pais', f.nacionalidad),
        entidadNacimiento: birth.estado,
        municipioNacimiento: birth.municipio,
        cuip: f.cuip,
        estadoCivil: await catalogRef('estado-civil', f.estadoCivil),
        numeroNomina: f.numeroNomina,
        numeroDependientesEconomicos: f.dependientes
          ? Number(f.dependientes)
          : null,
        licenciaConducir:
          f.licenciaConducir === 'si'
            ? {
                numero: f.numeroLicencia,
                fechaInicioVigencia: f.inicioLicencia || null,
                vigencia: f.finLicencia || null,
                archivo: archivo(f.documentoLicenciaNombre, f.rutaLicencia),
              }
            : null,
        vulnerabilidades: await Promise.all(
          f.gruposVulnerables.map(async (v) => ({
            tipoVulnerabilidad: await catalogRef('tipo-vulnerabilidad', v),
          })),
        ),
      },
      fotografiaBiometricos: fotografiaFinal(f, archivosPendientes),
      residencia: {
        entidadFederativa: home.estado,
        municipio: home.municipio,
        calle: f.calle,
        numeroExterior: f.numeroExterior,
        numeroInterior: f.numeroInterior,
        colonia: f.colonia,
        codigoPostal: f.codigoPostal,
      },
      contacto: {
        contactos: f.contactos.flatMap((c, i) => [
          ...(c.telefono?.trim() ? [medio(c.telefono, 'CELULAR', i === 0)] : []),
          ...(c.correo?.trim() ? [medio(c.correo, 'CORREO', i === 0)] : []),
        ].filter(Boolean)),
        contactosEmergencia: await Promise.all(
          f.contactosEmergencia.map(async (c) => ({
            nombre: c.nombre,
            apPaterno: c.apPaterno || null,
            apMaterno: c.apMaterno || null,
            idParentesco: await id('parentesco', c.parentesco),
            mediosContacto: [medio(c.telefono, 'CELULAR', true)],
          })),
        ),
      },
    },
  };
  const rec = local<Row[]>('kardex.demo.reclutamiento.v2', []);
  if (rec.length)
    secciones['reclutamientoSeleccion'] = {
      procesos: await Promise.all(
        rec.map(async (r) => ({
          folioProceso: r['folio'],
          convocatoriaId: localId('convocatoria', r['convocatoria'], true),
          perfilIngresoId: localId('perfilIngreso', r['perfilIngreso'], true),
          estrategiaReclutamientoId: await id(
            'estrategia-reclutamiento',
            r['estrategiaCodigo'],
          ),
          especificacionEstrategia: r['estrategiaDetalle'],
          fechaRegistro: iso(r['fecha']),
          estatusReclutamientoId: await id(
            'estatus-reclutamiento',
            r['estatus'],
          ),
          resultadoSeleccionId: await id('resultado-seleccion', r['resultado']),
          causaNoIngresoId: await id('causa-no-ingreso', r['causaNoIngreso']),
          fechaResolucion: iso(r['fechaResolucion']),
        })),
      ),
    };
  const lab = <T>(k: string, d: T) => local('kardex.demo.laboral.' + k, d);
  const laboral: Record<string, unknown> = {};
  const bool = (key: string): boolean | null => {
    const value = lab<string>(key, '');
    return yes(value);
  };
  const ads = lab<Row[]>('adscripciones', []);
  if (ads.length > 1)
    throw new Error(
      'Hay varias adscripciones y el contrato admite una. Se requiere identificar la adscripción vigente.',
    );
  if (ads.length) {
    const a = ads[0],
      sitio = await geo(a['entidad'], a['municipio']);
    laboral['adscripcionLaboral'] = {
      fechaInicioAdscripcion: a['fechaInicioAdscripcion'] || null,
      idAdscripcion: null,
      fechaFinAdscripcion: a['fechaFinAdscripcion'] || null,
      institucionAdscripcion: refLocal('institucionAdscripcion', a['institucion'], true),
      dependenciaAdscripcion: refLocal('dependenciaAdscripcion', a['dependencia'], true),
      estatusAdscripcion: refLocal('estatusAdscripcion', a['estatus'], true),
      entidadAdscripcion: sitio.estado,
      municipioAdscripcion: sitio.municipio,
      cargo: {
        idCargo: null,
        situacionLaboral: await catalogRef('situacion-laboral', lab('situacion', '')),
        regimenLaboral: refLocal('regimen', lab('regimen', ''), true),
        jerarquia: refLocal('jerarquia', a['jerarquia'], true),
        numeroPlaca: a['placa'],
        fechaInicioCargo: lab('fechaCargo', '') || null,
        fechaFinCargo: lab('fechaFinCargo', '') || null,
      },
    };
  }
  const anteriores = adaptacion.borrador?.curp?.trim().toUpperCase() === f.curp.trim().toUpperCase() ? jornadasRemotas(adaptacion.borrador) : [];
  const jornadas = lab<unknown[]>('jornadas', anteriores);
  if (jornadas.length) laboral['jornadas'] = jornadas.map(raw => {
    const j = jornadaCompatible(raw);
    const fecha = vigenciaJornada(raw, anteriores, lab('fechaVigenciaJornadaAnterior', ''), adaptacion.temporal ? null : lab('fechaCargo', ''), adaptacion.temporal ? null : ads[0]?.['fechaInicioAdscripcion'], avisos);
    if (!fecha && !adaptacion.temporal) pendiente(new Error('Condiciones laborales: falta una fecha de vigencia de jornada válida.'));
    if (!fechaIso(j.fechaVigencia) && !adaptacion.avisos && avisos.length) pendiente(new Error('Condiciones laborales: confirma la fecha de vigencia propuesta para las jornadas anteriores.'));
    const abrev: Record<string, string> = { LUN: 'LUNES', MAR: 'MARTES', MIE: 'MIERCOLES', JUE: 'JUEVES', VIE: 'VIERNES', SAB: 'SABADO', DOM: 'DOMINGO' };
    const dias = j.diasDescanso.map(v => claveCatalogo(v)).filter(Boolean);
    return { jornadaTurno: refLocal('jornadaTurno', j.jornadaTurno, true), especificacionJornada: null,
      horaEntrada: j.horaEntrada, horaSalida: j.horaSalida,
      diasDescanso: dias.map(v => refLocal('diasDescanso', abrev[normalized(v)] || v, true)), fechaVigencia: fecha };
  });
  if (lab('ingreso', ''))
    laboral['ingresoInstitucion'] = {
      fechaIngresoInicial: lab('ingreso', ''),
      reingresos: lab<string[]>('reingresos', []).map((fechaReingreso) => ({
        idIngreso: null,
        fechaReingreso,
      })),
    };
  const armas = lab<Row[]>('armas', []);
  laboral['licenciasPortacionArma'] = [];
  if (armas.length) {
    const opciones = await api.tiposArmaRnpsp();
    laboral['licenciasPortacionArma'] = armas.map((r) => ({
      idLicencia: null,
      tipoArma: { id: match(opciones, r['tipo'], 'tipo de arma'), descripcion: r['tipo'] },
      numeroLicencia: r['licencia'],
      fechaLicencia: r['fecha'],
      fechaVigencia: r['vigencia'],
    }));
  }
  laboral['percepcionesVacacionesNomina'] = { percepciones: [], recibosNomina: [] };
  if (lab('mecanismoFinanciamiento', '') || lab('vacaciones', ''))
    laboral['percepcionesVacacionesNomina'] = {
      percepciones: [
        {
          idPercepcion: null,
          mecanismoFinanciamiento: await catalogRef(
            'mecanismo-financiamiento',
            lab('mecanismoFinanciamiento', ''),
          ),
          porcentajePrimaVacacional: lab('primaVacacional', '') ? Number(lab('primaVacacional', '')) : null,
          otrasPrestacionesEconomicas: lab('otrasPrestaciones', '') || null,
          diasVacacionesAnuales: lab('vacaciones', '')
            ? Number(lab('vacaciones', ''))
            : null,
        },
      ],
      recibosNomina: [],
    };
  if (
    lab('institucionSocial', '') ||
    lab('institucionVivienda', '') ||
    lab('tipoVivienda', '') ||
    ['seguroVida','riesgosTrabajo','fondoRetiro','apoyosFamiliares','becaPersonal','becaHijos','guarderia','valesDespensa'].some(k => bool(k) !== null)
  )
    laboral['seguridadSocialPrestaciones'] = {
      saludSeguroVida: {
        cuentaConServicioMedico: !!lab('institucionSocial', ''),
        cuentaConSeguroVida: bool('seguroVida'),
        numeroPolizaSeguroVida: lab('polizaSeguroVida', '') || null,
        cuentaConCoberturaRiesgosTrabajo: bool('riesgosTrabajo'),
        institucionSeguridadSocial: await catalogRef(
          'institucion-seguro-social',
          lab('institucionSocial', ''),
        ),
      },
      viviendaRetiro: {
        cuentaConFondoVivienda: !!lab('institucionVivienda', ''),
        cuentaConFondoRetiro: bool('fondoRetiro'),
        institucionVivienda: await catalogRef(
          'institucion-seguro-social-vivienda',
          lab('institucionVivienda', ''),
        ),
        tipoVivienda: await catalogRef('tipo-vivienda', lab('tipoVivienda', '')),
      },
      apoyosSocialesFamiliaresEducativos: {
        cuentaConApoyosFamiliares: bool('apoyosFamiliares'),
        tipoApoyoFamiliares: bool('apoyosFamiliares') ? refLocal('tipoApoyoFamiliares', lab('tipoApoyoFamiliares', ''), true) : null,
        cuentaConBecasPersonal: bool('becaPersonal'),
        tipoBecaPersonal: bool('becaPersonal') ? refLocal('tipoBeca', lab('tipoBecaPersonal', ''), true) : null,
        cuentaConBecasHijasHijos: bool('becaHijos'),
        tipoBecaHijasHijos: bool('becaHijos') ? refLocal('tipoBeca', lab('tipoBecaHijos', ''), true) : null,
        cuentaConPrestacionGuarderia: bool('guarderia'), cuentaConValesDespensa: bool('valesDespensa'),
      },
    };
  if (ads.length || jornadas.length || armas.length || laboral['ingresoInstitucion'] || laboral['seguridadSocialPrestaciones'] || lab('mecanismoFinanciamiento', '') || lab('vacaciones', '')) {
    agregarIdsLaborales(laboral);
    secciones['condicionesLaborales'] = laboral;
  }
  const standards = local<Row[]>('kardex.demo.estandares.v2', []);
  if (standards.length)
    secciones['certificacionIndividual'] = {
      estandaresCompetencia: standards.map((r) => ({
        idCertificacionEstandar: null,
        estandarCompetenciaId: localId('estandarCompetencia', r['standard'], true),
        fechaAcreditacion: r['accreditationDate'],
      })),
    };
  const esSinDatos = async (endpoint: CatalogoEndpoint, valor: string): Promise<boolean> => {
    // No asumir que el ID 1 es SIN DATOS: verificar la descripción del catálogo vigente.
    const request = cache.get(endpoint) ?? api.obtener(endpoint);
    cache.set(endpoint, request);
    const options = await request;
    const selected = opcionSeleccionada(options, claveCatalogo(valor));
    return !!selected && normalized(selected.label) === 'SIN DATOS';
  };
  Object.assign(secciones, await moduleSections(user, id, idJerarquia, local, refLocal, archivosPendientes, esSinDatos, avisos));
  const finales = normalizarFechasFinal(secciones, errores) as Record<string, unknown>;
  if (errores.size) {
    if (!adaptacion.erroresPreparacion) throw new Error([...errores].join(' · '));
    adaptacion.erroresPreparacion.push(...errores);
  }
  return { idUsuario, curp: f.curp.trim().toUpperCase(), secciones: finales };
}

// El ejemplo Postman usa objetos; el SP V1.3.0 extrae identificadores planos.
// Conservar ambos para compatibilidad, sin sustituir los valores seleccionados.
type JsonObject = Record<string, unknown>;
function objeto(v: unknown): JsonObject | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? v as JsonObject : undefined;
}
function aliasIds(o: JsonObject | undefined, pares: Record<string, string>): void {
  if (!o) return;
  for (const [ref, id] of Object.entries(pares)) {
    const v = objeto(o[ref])?.['id'];
    if (v !== undefined && v !== null) o[id] = numericId(v, id);
    else if (!(id in o)) o[id] = null;
  }
}
export function agregarIdsLaborales(l: JsonObject): void {
  const a = objeto(l['adscripcionLaboral']);
  aliasIds(a, { institucionAdscripcion: 'idInstitucionAdscripcion', dependenciaAdscripcion: 'idDependenciaAdscripcion', estatusAdscripcion: 'idEstatusAdscripcion' });
  aliasIds(objeto(a?.['cargo']), { situacionLaboral: 'idSituacionLaboral', regimenLaboral: 'idRegimenLaboral', jerarquia: 'idJerarquia' });
  const armas = l['licenciasPortacionArma'];
  if (Array.isArray(armas)) for (const r of armas) aliasIds(objeto(r), { tipoArma: 'idTipoArma' });
  const percepciones = objeto(l['percepcionesVacacionesNomina'])?.['percepciones'];
  if (Array.isArray(percepciones)) for (const r of percepciones) aliasIds(objeto(r), { mecanismoFinanciamiento: 'idMecanismoFinanciamiento' });
  const ss = objeto(l['seguridadSocialPrestaciones']);
  aliasIds(objeto(ss?.['saludSeguroVida']), { institucionSeguridadSocial: 'idInstitucionSeguridadSocial' });
  aliasIds(objeto(ss?.['viviendaRetiro']), { institucionVivienda: 'idInstitucionVivienda', tipoVivienda: 'idTipoVivienda' });
  aliasIds(objeto(ss?.['apoyosSocialesFamiliaresEducativos']), { tipoApoyoFamiliares: 'idTipoApoyoFamiliares', tipoBecaPersonal: 'idTipoBecaPersonal', tipoBecaHijasHijos: 'idTipoBecaHijasHijos' });
}

/** Validaciones explícitas del SP antes de iniciar un guardado por secciones. */
export function validarLaboralDefinitivo(value: unknown): string[] {
  const l = objeto(value);
  if (!l) return []; // el menú ya valida que exista la adscripción
  const errors: string[] = [];
  const prefix = 'Condiciones laborales: ';
  const a = objeto(l['adscripcionLaboral']);
  const c = objeto(a?.['cargo']);
  const fa = fechaIso(a?.['fechaInicioAdscripcion']);
  const fc = fechaIso(c?.['fechaInicioCargo']);
  if (!fc) errors.push(prefix + 'registra la fecha de inicio del cargo.');
  else if (fa && fc < fa) errors.push(prefix + 'la fecha de inicio del cargo (' + fc + ') no puede ser anterior a la de adscripción (' + fa + '). Corrige la fecha real correspondiente.');
  if (!fechaIso(objeto(l['ingresoInstitucion'])?.['fechaIngresoInicial'])) errors.push(prefix + 'registra la fecha de ingreso inicial.');
  const ss = objeto(l['seguridadSocialPrestaciones']);
  const campos: [string, string, string][] = [
    ['saludSeguroVida','cuentaConSeguroVida','seguro de vida'],
    ['saludSeguroVida','cuentaConCoberturaRiesgosTrabajo','cobertura de riesgos de trabajo'],
    ['viviendaRetiro','cuentaConFondoVivienda','fondo de vivienda'],
    ['viviendaRetiro','cuentaConFondoRetiro','fondo de retiro'],
    ['apoyosSocialesFamiliaresEducativos','cuentaConBecasPersonal','becas para el personal'],
    ['apoyosSocialesFamiliaresEducativos','cuentaConBecasHijasHijos','becas para hijos'],
    ['apoyosSocialesFamiliaresEducativos','cuentaConPrestacionGuarderia','guardería'],
    ['apoyosSocialesFamiliaresEducativos','cuentaConValesDespensa','vales de despensa'],
  ];
  const pendientes = campos.filter(([grupo, clave]) => typeof objeto(ss?.[grupo])?.[clave] !== 'boolean').map(([, , nombre]) => nombre);
  if (pendientes.length) errors.push(prefix + 'en Seguridad social y prestaciones completa las respuestas obligatorias: ' + pendientes.join(', ') + '.');
  return errors;
}
