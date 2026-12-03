import { entornoLocal, rutaDocumentoKardex } from './kardex-ruta-archivo';
import { catalogoLocal, referenciaLocal } from '../../catalogos/domain/models/catalogos-locales';
import { numericId, readValue, ref, yes } from './kardex-final-values';
import type { Row, Resolve } from './kardex-final-values';
import type { CatalogoEndpoint } from '../../catalogos/domain/models/catalogo.model';
interface Entry {
  values: Row;
  documentNames?: string[];
}
interface State {
  forms: Record<string, Row>;
  records: Record<string, Entry[]>;
}
export async function moduleSections(user: string, id: Resolve, idJerarquia: (valor: string) => Promise<number | null>,
  snapshot?: <T>(key: string, fallback: T) => T,
  resolverLocal: typeof referenciaLocal = referenciaLocal, _archivosPendientes: string[] = [],
  esSinDatos: (endpoint: CatalogoEndpoint, valor: string) => Promise<boolean> = async (_endpoint, valor) => /^SIN DATOS$/i.test(valor.trim()), _avisos: string[] = []) {
  const out: Record<string, unknown> = {};
  const idLocal = (clave: string, valor: string | undefined, requerido = false) => resolverLocal(clave,valor,requerido)?.id ?? null;
  function state(key: string) {
    if (snapshot) return snapshot<State>('kardex.modulos.v1.' + encodeURIComponent(user) + '.' + key, { forms: {}, records: {} });
    return readValue<State>(
      key === 'salud' ? sessionStorage : localStorage,
      'kardex.modulos.v1.' + encodeURIComponent(user) + '.' + key,
      { forms: {}, records: {} },
    );
  }
  function documento(entry: Entry, modulo: string) {
    const v = entry.values,
      nombres = entry.documentNames || [];
    if (nombres.length > 1)
      throw new Error(
        modulo + ': Se necesita la ruta de servidor de cada documento en el registro.',
      );
    const nombreOriginal = v['nombreDocumento'] || nombres[0];
    if (!nombreOriginal && !v['rutaDocumento']) return null;
    const ruta = rutaDocumentoKardex(v['rutaDocumento']);
    if (!nombreOriginal || !ruta)
      throw new Error(
        modulo + ': Documento pendiente de carga al servidor. Seleccione el archivo y espere la confirmación de la API de documentos.',
      );
    return {
      nombreOriginal,
      ruta,
      tamanoBytes: v['tamanoDocumento']
        ? Number(v['tamanoDocumento'])
        : undefined,
    };
  }
  const academic = state('formacion-academica'),
    estudios = academic.records['estudios'] ?? [],
    cedulas = academic.records['cedulas'] ?? [],
    idiomas = academic.records['idiomas'] ?? [],
    curso = academic.forms['encurso'] ?? {};
  if (estudios.length || cedulas.length || idiomas.length || curso['cursa']) {
    if (
      (cedulas.length || curso['cursa'] === 'si') &&
      (estudios.length !== 1 || cedulas.length > 1)
    )
      throw new Error(
        'Se requiere asociar cada cédula y programa en curso a una formación académica.',
      );
    out['formacionAcademica'] = {
      formaciones: await Promise.all(
        estudios.map(async ({ values: r }, i) => ({
          idFormacion: i + 1,
          nivelAcademicoId: idLocal('nivelAcademico', r['nivel'], true),
          programaCarreraConcluidaId: idLocal('programaConcluido', r['programa'], true),
          programaCarreraCursandoId:
            curso['cursa'] === 'si'
              ? idLocal('programaCursando', curso['programaCurso'], true)
              : null,
          estatusEstudiosId: await id('estatus-estudio', r['estatus']),
          institucionFormacionAcademicaId: idLocal('institucionAcademica', r['institucion'], true),
          paisEstudiosId: await id('pais', r['pais']),
          modalidadEstudiosId: await id('modalidad-estudios', r['modalidad']),
          actualmenteCursandoEstudios: yes(curso['cursa']),
          fechaInicioEstudios: r['inicio'],
          fechaTerminoEstudios: r['termino'] || null,
          comprobacionAcreditacion: cedulas.length
            ? {
                cedulaProfesional: cedulas[0].values['cedula'],
                documentos: cedulas.flatMap((entry) => {
                  const c = entry.values;
                  const nombre = c['nombreDocumento'] || entry.documentNames?.[0];
                  const ruta = rutaDocumentoKardex(c['rutaDocumento']);
                  if (!nombre && !c['rutaDocumento']) return [];
                  if (!nombre || !ruta) throw new Error('Formación académica: Documento probatorio pendiente de carga al servidor.');
                  return [{ idNivelAcademico: idLocal('nivelAcademico', c['nivel'], true),
                    institucionId: idLocal('institucionAcademica', c['institucion'], true),
                    fechaOtorgamiento: c['otorgamiento'], archivo: { nombre, ruta } }];
                }),
              }
            : null,
        })),
      ),
      competenciasAdicionales: idiomas.map(({ values: r }) => ({
        idCompetencia: null,
        idiomaExtranjeroId: idLocal('idiomaExtranjero', r['idioma']),
        lenguaNacionalId: idLocal('lenguaNacional', r['lengua']),
      })),
    };
  }
  const pro = state('profesionalizacion').records;
  if (Object.values(pro).some((rows) => rows.length)) {
    const training = (key: string, tipo: string) =>
      (pro[key] ?? [])
        .filter(({ values: r }) => r['formacion'] === 'si')
        .map((entry, i) => {
          const r = entry.values;
          const archivo = documento(entry, key === 'inicial' ? 'Profesionalización formación inicial' : 'Profesionalización formación continua');
          if (key === 'inicial' && r['egreso'] && !archivo) throw new Error('Profesionalización formación inicial: Falta el documento probatorio de egreso.');
          return {
          orden: i + 1,
          [tipo]: idLocal(key === 'inicial' ? 'formacionInicial' : 'formacionContinua', r['tipo'], true),
          horasFormacion: Number(r['horas']),
          idAcademiaInstanciaProfesionalizacion: idLocal('academia', r['instancia'], true),
          fechaIngreso: r['ingreso'],
          fechaEgreso: r['egreso'],
          documentos: archivo ? [{ orden: 1, ...archivo }] : [],
        }; });
    const inicial = training('inicial', 'idTipoFormacionInicial'),
      continua = training('continua', 'idTipoFormacionContinua');
    const procesos = await Promise.all((pro['promocion'] ?? [])
      .filter(({ values: r }) => r['participacion'] === 'si')
      .map(async ({ values: r }, i) => ({
        orden: i + 1,
        idTipoPromocion: idLocal('tipoPromocion', r['tipo'], true),
        fechaInicioProceso: r['fechaInicio'],
        idJerarquiaObtenida: await idJerarquia(r['grado']),
        fechaNombramiento: r['nombramiento'],
      })));
    out['profesionalizacion'] = {
      formacionInicial: inicial,
      formacionContinua: continua,
      cuentaConFormacionInicial: !!inicial.length,
      cuentaConFormacionContinua: !!continua.length,
      promocion: {
        haParticipadoEnProcesosPromocion: !!procesos.length,
        procesos,
      },
    };
  }
  const premios = state('estimulos').records['reconocimientos'] ?? [];
  if (premios.length)
    out['estimulosReconocimientos'] = {
      documentosProbatorios: await Promise.all(
        premios
          .filter((e) => documento(e, 'Estímulos y reconocimientos'))
          .map(async (e, i) => ({
            orden: i + 1,
            idCategoriaReconocimiento: await id(
              'categoria-reconocimiento',
              e.values['categoria'],
            ),
            idAutoridadAreaOtorgante: await id(
              'autoridad-otorgante',
              e.values['autoridad'],
            ),
            fechaOtorgamiento: e.values['fecha'],
            archivo: documento(e, 'Estímulos y reconocimientos'),
          })),
      ),
      reconocimientos: await Promise.all(
        premios.map(async ({ values: r }, i) => ({
          orden: i + 1,
          idCategoriaReconocimiento: await id(
            'categoria-reconocimiento',
            r['categoria'],
          ),
          idTipoReconocimiento: await id('tipo-reconocimiento', r['tipo']),
          idAutoridadAreaOtorgante: await id(
            'autoridad-otorgante',
            r['autoridad'],
          ),
          fechaOtorgamiento: r['fecha'],
          bonoQuinquenio: yes(r['quinquenio']),
          otrosBonosEconomicos: yes(r['otrosBonos']),
        })),
      ),
    };
  const bajas = state('separacion').records['bajas'] ?? [];
  if (bajas.length)
    out['separacionCargo'] = await Promise.all(
      bajas.map(async ({ values: r }) => ({
        idCargoLaboral: numericId(r['idCargoLaboral'], 'cargo laboral'),
        datosSeparacion: {
          idEstatusServicioProfesionalCarrera: await id(
            'estatus-servicio-profesional-carrera',
            r['estatus'],
          ),
          idUltimoGradoJerarquia: await id(
            'ultimo-grado-jerarquia',
            r['grado'],
          ),
          fechaSeparacionServicio: r['fechaSeparacion'],
          idMotivoSeparacion: await id('motivo-separacion', r['motivo']),
          fechaBajaRegistroNacional: r['fechaBaja'],
          cuentaConPensionInvalidez: yes(r['pension']),
        },
        devolucionBienes: {
          idEstatusDevolucionArmamentoEquipo: await id(
            'estatus-devolucion',
            r['armamento'],
          ),
          fechaEntregaArmamentoEquipo: r['fechaArmamento'] || null,
          fechaEntregaIdentificacionPlaca: r['fechaPlaca'] || null,
        },
        restriccionesReingreso: {
          restriccionReingresoPersonal: yes(r['restriccion']),
          idTipoRestriccionReingreso:
            r['restriccion'] === 'si'
              ? await id('tipo-restriccion-reingreso', r['tipoRestriccion'])
              : null,
        },
      })),
    );
  const disc = state('regimen-disciplinario').records,
    casos = disc['identificacion'] ?? [];
  const normalizarFolio = (valor: string | undefined) => (valor ?? '').trim().toUpperCase();
  const asociado = (r: Row, folio: string) =>
    !!normalizarFolio(folio) && (normalizarFolio(r['folioProceso']) === normalizarFolio(folio) || (!normalizarFolio(r['folioProceso']) && casos.length === 1));
  // Equivalencias exactas de los catálogos activos del dump 02/12/2026.
  const provisional = async (endpoint: CatalogoEndpoint, valor: string | undefined) => {
    const v = (valor ?? '').trim();
    if (!v) return false;
    const local = catalogoLocal(endpoint).find(x => String(x.id) === v || x.descripcion.trim().toUpperCase() === v.toUpperCase());
    if (local && /^SIN DATOS(?: - QA)?$/i.test(local.descripcion)) return true;
    return esSinDatos(endpoint, v);
  };
  const idDisc = async (endpoint: CatalogoEndpoint, valor: string | undefined, _required = false) => {
    const v = (valor ?? '').trim();
    if (entornoLocal()) {
      const opciones = catalogoLocal(endpoint);
      const hit = opciones.find(x => String(x.id) === v || x.descripcion.trim().toUpperCase() === v.toUpperCase());
      if (hit && /^SIN DATOS(?: - QA)?$/i.test(hit.descripcion)) return hit.id;
    }
    return id(endpoint, v);
  };
  const opcionReal = async (endpoint: CatalogoEndpoint, valor: string | undefined) =>
    !!valor?.trim() && !(await provisional(endpoint, valor));
  for (const e of [...(disc['medidas'] ?? []), ...(disc['resolucion'] ?? [])]) {
    if (casos.filter((c) => asociado(e.values, c.values['folio'])).length !== 1)
      throw new Error(
        'Indica el folio del procedimiento en cada medida y resolución.',
      );
  }
  if (casos.length)
    out['regimenDisciplinario'] = await Promise.all(
      casos.map(async ({ values: r }) => {
        const medidas = (disc['medidas'] ?? []).filter((e) =>
            asociado(e.values, r['folio']),
          ),
          resoluciones = (disc['resolucion'] ?? []).filter((e) =>
            asociado(e.values, r['folio']),
          );
        if (medidas.length > 1 || resoluciones.length > 1)
          throw new Error(
            'El folio ' +
              r['folio'] +
              ' tiene más de un apartado de medidas o resolución.',
          );
        const m = medidas[0]?.values,
          s = resoluciones[0]?.values;
        const tieneOrden = yes(m?.['cuentaProteccion']) === true;
        const tipoOrden = tieneOrden ? await idDisc('tipo-orden-proteccion', m?.['tipoProteccion'], true) : null;
        const inicioOrden = m?.['inicioProteccion'] || null;
        const finOrden = m?.['finProteccion'] || null;
        const riesgo = await opcionReal('riesgo-integridad', m?.['riesgos']) ? await idDisc('riesgo-integridad', m?.['riesgos']) : null;
        const institucional = await opcionReal('medida-institucional', m?.['institucionales']) ? await idDisc('medida-institucional', m?.['institucionales']) : null;
        const faltaPrevia = await opcionReal('falta-disciplinaria', s?.['faltasPrevias']) ? await idDisc('falta-disciplinaria', s?.['faltasPrevias']) : null;
        const numeroPrevios = Number(s?.['numeroPrevios'] || 0);
        return {
          idProcedimientoDisciplinario: null,
          identificacionDatosGenerales: {
            numeroFolioCarpetaProceso: r['folio'],
            idNaturalezaProcedimiento: await idDisc(
              'naturaleza-procedi',
              r['naturaleza'],
            ),
            idTipoProcedimientoDisciplinario: await idDisc(
              'tipo-procedimiento-disciplinario',
              r['tipoProcedimiento'], true,
            ),
            idAutoridadCompetente: await idDisc(
              'autoridad-competente',
              r['autoridad'], true,
            ),
            fechaInicioProcedimiento: r['fechaInicio'],
            idFaltaDisciplinaria: await idDisc('falta-disciplinaria', r['falta'], true),
            idDelito: await idDisc('delito', r['delito']),
            cuentaConProcedimientoDisciplinarioVigente: yes(r['cuentaProceso']),
          },
          medidasPreventivasProteccion: m
            ? {
                cuentaConMedidasCautelares: yes(m['cuentaCautelares']),
                cuentaConMedidasOrdenesProteccion: yes(m['cuentaProteccion']),
                medidasCautelares: yes(m['cuentaCautelares']) === true
                  ? [
                      {
                        fechaInicio: m['inicioCautelar'] || null,
                        fechaTermino: m['finCautelar'] || null,
                        idMedidaCautelar: null,
                        idTipoMedidaCautelar: await idDisc(
                          'tipo-medida-cautelar',
                          m['tipoCautelares'], true,
                        ),
                      },
                    ]
                  : [],
                ordenesProteccion: tieneOrden ? [{ idOrdenProteccion: null, idTipoOrdenProteccion: tipoOrden, fechaInicio: inicioOrden, fechaTermino: finOrden }] : [],
                riesgosIntegridad: riesgo === null ? [] : [{ idProcedimientoRiesgo: null, idRiesgoIntegridad: riesgo }],
                medidasInstitucionales: institucional === null ? [] : [{ idRegistroMedidaInstitucional: null, idMedidaInstitucional: institucional, fechaInicio: m['inicioInstitucional'] || null, fechaTermino: m['finInstitucional'] || null }],
              }
            : undefined,
          resolucionEstatusSanciones: s
            ? {
                idEstatusProcedimientoDisciplinario: await idDisc(
                  'estatus-procedimiento',
                  s['estatus'], true,
                ),
                fechaConclusionProcedimiento: s['fechaConclusion'],
                idResolucionProcedimientoDisciplinario: await idDisc(
                  'resolucion-procedimiento',
                  s['resolucion'], true,
                ),
                idEstatusProcedimientoPenal: await idDisc(
                  'estatus-proceso-penal',
                  s['estatusPenal'],
                ),
                fechaResolucionProcedimientoPenal: s['fechaResolucion'] || null,
                cuentaConMedidasCorrectivas: yes(s['correctivas']),
                cuentaConSanciones: yes(s['sanciones']),
                antecedentesHistorialPrevio: { numeroProcesosPrevios: numeroPrevios,
                  faltasDisciplinariasProcesosPrevios: faltaPrevia === null ? [] : [{ idProcedimientoFaltaPrevia: null, idFaltaDisciplinaria: faltaPrevia }] },
                medidasCorrectivas: yes(s['correctivas']) === true
                  ? [
                      {
                        fechaInicio: s['inicioCorrectiva'] || null,
                        fechaTermino: s['finCorrectiva'] || null,
                        idMedidaCorrectiva: null,
                        idTipoMedidaCorrectiva: await idDisc(
                          'tipo-medida-correctiva',
                          s['tipoCorrectivas'], true,
                        ),
                      },
                    ]
                  : [],
                sanciones: yes(s['sanciones']) === true
                  ? [
                      {
                        fechaInicio: s['inicioSancion'] || null,
                        fechaTermino: s['finSancion'] || null,
                        idSancion: null,
                        idTipoSancion: await idDisc(
                          'tipo-sancion',
                          s['tipoSancion'], true,
                        ),
                      },
                    ]
                  : [],
              }
            : undefined,
        };
      }),
    );
  const salud = state('salud'),
    fisico = salud.forms['fisico'],
    clinico = salud.forms['clinico'],
    incap = salud.forms['condicion'],
    senas = salud.records['senas'] ?? [];
  if (fisico || clinico || incap || senas.length)
    out['salud'] = {
      perfilFisico: {
        idTipoSangre: await id('tipo-sangre', fisico?.['sangre'] ?? ''),
        medicion: fisico
          ? {
              estaturaCm: fisico['estatura']
                ? Number(fisico['estatura'])
                : null,
              pesoKg: fisico['peso'] ? Number(fisico['peso']) : null,
              fechaRegistro: fisico['fechaRegistro'],
            }
          : undefined,
        senasParticulares: await Promise.all(
          senas.map(async ({ values: r }) => ({
            idTipoSena: await id('tipo-sena', r['tipo']),
            idUbicacionCorporal: await id('ubicacion-corporal', r['ubicacion']),
            descripcion: r['descripcion'],
            fechaRegistro: r['fecha'],
          })),
        ),
      },
      historialClinico: clinico
        ? [
            {
              idTipoDiscapacidad:
                clinico['discapacidad'] === 'si'
                  ? await id('tipo-discapacidad', clinico['tipoDiscapacidad'])
                  : null,
              enfermedadesCronicas: clinico['enfermedades']
                ? [
                    ref(
                      await id(
                        'tipo-enfermedad-cronica',
                        clinico['enfermedades'],
                      ),
                    ),
                  ]
                : [],
              riesgosPsicosociales:
                clinico['riesgos'] === 'si'
                  ? [
                      ref(
                        await id(
                          'tipo-riesgo-psicosocial',
                          clinico['tipoRiesgos'],
                        ),
                      ),
                    ]
                  : [],
              fechaRegistro: clinico['fechaRegistro'],
              discapacidadPermanente: yes(clinico['discapacidad']),
              recibeAtencionPsicologicaPsiquiatrica: resolverLocal('atencionPsicologica', clinico['atencion'], true),
              identificacionRiesgosPsicosociales: yes(clinico['riesgos']),
            },
          ]
        : [],
      // No generar una fila de incapacidad si la respuesta es «No».
      condicionLaboral: incap?.['incapacidades'] === 'si'
        ? [
            {
              cuentaConIncapacidadesRegistradas: true,
              idTipoIncapacidad: await id('tipo-incapacidad', incap['tipo']),
              fechaInicioIncapacidad: incap['inicio'],
              fechaTerminoIncapacidad: incap['fin'],
              idMotivoIncapacidad: await id('motivo-incapacidad', incap['motivo']),
            },
          ]
        : [],
    };
  return out;
}
