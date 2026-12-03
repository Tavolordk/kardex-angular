/** Cargo laboral es una referencia a un registro de la misma persona. */
export interface CargoLaboralOpcion { id: number; descripcion: string }
export function cargoLaboralOpciones(cargo: {idCargo?: number; numeroPlaca?: string} | undefined): CargoLaboralOpcion[] {
  const id = Number(cargo?.idCargo);
  if (Number.isSafeInteger(id) && id > 0) {
    return [{id, descripcion: cargo?.numeroPlaca ? 'Cargo con placa ' + cargo.numeroPlaca : 'Cargo laboral ' + id}];
  }
  return [];
}
export function valorCargoLaboral(rows: readonly CargoLaboralOpcion[], valor: string | undefined, requerido: boolean): string {
  const v = valor?.trim() || '';
  const found = rows.find(row => String(row.id) === v || row.descripcion === v);
  if (found) return String(found.id);
  if (!v && requerido && rows.length === 1) return String(rows[0].id);
  return '';
}
