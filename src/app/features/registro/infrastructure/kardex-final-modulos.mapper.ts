import { rutaArchivoServidor } from './kardex-ruta-archivo';
import { referenciaLocal } from '../../catalogos/domain/models/catalogos-locales';
import { numericId, readValue, ref, yes } from './kardex-final-values';
import type { Row, Resolve } from './kardex-final-values';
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
  resolverLocal: typeof referenciaLocal = referenciaLocal, archivosPendientes: string[] = []) {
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
    if (
      !nombreOriginal ||
      !v['rutaDocumento']?.trim() ||
      /^(data:|file:|blob:)/i.test(v['rutaDocumento'])
    )
      throw new Error(
        modulo + ': Falta el nombre original o la ruta del documento en el servidor.',
      );
    return {
      nombreOriginal,
      ruta: v['rutaDocumento'].trim(),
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
                  const ruta = rutaArchivoServidor(c['rutaDocumento']);
                  if (!nombre || !ruta) {
                    archivosPendientes.push('Documento de acreditación académica' + (nombre ? ': ' + nombre : ' (sin ruta de servidor)'));
                    return [];
                  }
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
        .map(({ values: r }, i) => ({
          orden: i + 1,
          [tipo]: idLocal(key === 'inicial' ? 'formacionInicial' : 'formacionContinua', r['tipo'], true),
          horasFormacion: Number(r['horas']),
          idAcademiaInstanciaProfesionalizacion: idLocal('academia', r['instancia'], true),
          fechaIngreso: r['ingreso'],
          fechaEgreso: r['egreso'],
          documentos:
            r['nombreDocumento'] || r['rutaDocumento']
              ? [{ orden: 1, ...documento({ values: r }, key==='inicial'?'Profesionalización formación inicial':'Profesionalización formación continua') }]
              : [],
        }));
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
  const asociado = (r: Row, folio: string) =>
    r['folioProceso'] === folio || (!r['folioProceso'] && casos.length === 1);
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
        if (
          m?.['tipoProteccion'] ||
          m?.['riesgos'] ||
          m?.['institucionales'] ||
          s?.['faltasPrevias'] ||
          Number(s?.['numeroPrevios']) > 0
        )
          throw new Error(
            'Régimen disciplinario: se necesita la estructura de órdenes de protección, riesgos, medidas institucionales o antecedentes para guardar este procedimiento.',
          );
        return {
          idProcedimientoDisciplinario: null,
          identificacionDatosGenerales: {
            numeroFolioCarpetaProceso: r['folio'],
            idNaturalezaProcedimiento: await id(
              'naturaleza-procedi',
              r['naturaleza'],
            ),
            idTipoProcedimientoDisciplinario: await id(
              'tipo-procedimiento-disciplinario',
              r['tipoProcedimiento'],
            ),
            idAutoridadCompetente: await id(
              'autoridad-competente',
              r['autoridad'],
            ),
            fechaInicioProcedimiento: r['fechaInicio'],
            idFaltaDisciplinaria: await id('falta-disciplinaria', r['falta']),
            idDelito: await id('delito', r['delito']),
            cuentaConProcedimientoDisciplinarioVigente: yes(r['cuentaProceso']),
          },
          medidasPreventivasProteccion: m
            ? {
                cuentaConMedidasCautelares: yes(m['cuentaCautelares']),
                cuentaConMedidasOrdenesProteccion: yes(m['cuentaProteccion']),
                medidasCautelares: m['tipoCautelares']
                  ? [
                      {
                        fechaInicio: m['inicioCautelar'] || null,
                        fechaTermino: m['finCautelar'] || null,
                        idMedidaCautelar: null,
                        idTipoMedidaCautelar: await id(
                          'tipo-medida-cautelar',
                          m['tipoCautelares'],
                        ),
                      },
                    ]
                  : [],
                ordenesProteccion: null,
                riesgosIntegridad: null,
                medidasInstitucionales: null,
              }
            : undefined,
          resolucionEstatusSanciones: s
            ? {
                idEstatusProcedimientoDisciplinario: await id(
                  'estatus-procedimiento',
                  s['estatus'],
                ),
                fechaConclusionProcedimiento: s['fechaConclusion'],
                idResolucionProcedimientoDisciplinario: await id(
                  'resolucion-procedimiento',
                  s['resolucion'],
                ),
                idEstatusProcedimientoPenal: await id(
                  'estatus-proceso-penal',
                  s['estatusPenal'],
                ),
                fechaResolucionProcedimientoPenal: s['fechaResolucion'] || null,
                cuentaConMedidasCorrectivas: yes(s['correctivas']),
                cuentaConSanciones: yes(s['sanciones']),
                antecedentesHistorialPrevio: null,
                medidasCorrectivas: s['tipoCorrectivas']
                  ? [
                      {
                        fechaInicio: s['inicioCorrectiva'] || null,
                        fechaTermino: s['finCorrectiva'] || null,
                        idMedidaCorrectiva: null,
                        idTipoMedidaCorrectiva: await id(
                          'tipo-medida-correctiva',
                          s['tipoCorrectivas'],
                        ),
                      },
                    ]
                  : [],
                sanciones: s['tipoSancion']
                  ? [
                      {
                        fechaInicio: s['inicioSancion'] || null,
                        fechaTermino: s['finSancion'] || null,
                        idSancion: null,
                        idTipoSancion: await id(
                          'tipo-sancion',
                          s['tipoSancion'],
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
