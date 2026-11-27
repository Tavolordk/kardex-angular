/** Catálogos de captura para los que aún no hay un servicio publicado. */
export const catalogosSinServicio = [
  'academia',
  'atencionPsicologica',
  'convocatoria',
  'dependenciaAdscripcion',
  'estandarCompetencia',
  'estatusAdscripcion',
  'formacionContinua',
  'formacionInicial',
  'idiomaExtranjero',
  'institucionAcademica',
  'institucionAdscripcion',
  'lenguaNacional',
  'nivelAcademico',
  'perfilIngreso',
  'programaConcluido',
  'programaCursando',
  'regimen',
  'tipoPromocion',
] as const;
export type CatalogoSinServicio = typeof catalogosSinServicio[number];

export const opcionPredeterminada = { id: 1, descripcion: 'Valor predeterminado' };
export function sinServicio(clave: string): boolean {
  return catalogosSinServicio.some(catalogo => catalogo === clave);
}

