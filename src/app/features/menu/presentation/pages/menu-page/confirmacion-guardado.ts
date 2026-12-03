/** Presenta consecuencias relevantes sin exponer detalles técnicos del mapper. */
export function mensajeConfirmacionGuardado(documentosPendientes: boolean, avisos: readonly string[]): string {
  const lineas = ['¿Está seguro de guardar definitivamente el expediente?'];
  if (documentosPendientes) lineas.push('Algunos documentos aún no están disponibles en el servidor.');
  if (avisos.some(a => /^Jornada /i.test(a))) lineas.push('Verifique que la fecha de vigencia de la jornada corresponda a la fecha de inicio laboral.');
  if (avisos.some(a => /se reutilizarán las fechas cautelares/i.test(a))) lineas.push('Verifique que las fechas de protección coincidan con las de la medida cautelar.');
  if (avisos.some(a => /idCargoLaboral = 100/i.test(a))) lineas.push('Se asociará el cargo laboral existente. Un nuevo intento puede generar registros adicionales; verifique que corresponda al expediente.');
  if (avisos.some(a => /usará SIN DATOS/i.test(a))) lineas.push('Los campos sin información se registrarán como SIN DATOS.');
  return lineas.join('\n\n');
}
