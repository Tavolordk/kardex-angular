import type { CatalogoOption } from './catalogo.model';
import { opcionPredeterminada } from './catalogo-predeterminado';

function normalizar(valor: string): string {
  return valor.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

export function claveOpcion(opcion: CatalogoOption): string {
  const id = Number(opcion.id);
  return Number.isSafeInteger(id) && (id > 0 || id === -1) ? String(id) : opcion.label;
}

export function opcionSeleccionada(opciones: CatalogoOption[], valor: string): CatalogoOption | undefined {
  const clave = normalizar(valor);
  if (!clave) return undefined;
  const porId = opciones.find(opcion => String(opcion.id) === clave);
  if (porId) return porId;
  const coincidencias = opciones.filter(opcion => normalizar(opcion.label) === clave);
  return coincidencias.length === 1 ? coincidencias[0] : undefined;
}

/** Descripción para consulta; una clave sin coincidencia no identifica una opción. */
export function descripcionCatalogo(opciones: CatalogoOption[], valor: unknown): string {
  const texto = String(valor ?? '').trim();
  if (!texto) return 'Sin datos';
  return opcionSeleccionada(opciones, texto)?.label ??
    (/^-?\d+$/.test(texto) ? 'Descripción no disponible' : texto);
}

/** Valor de un selector basado en etiquetas; no conserva opciones inexistentes. */
export function valorCatalogoVigente(opciones: CatalogoOption[], valor: string | null | undefined): string {
  return opcionSeleccionada(opciones, String(valor ?? ''))?.value ?? '';
}

export function idCatalogoFinal(opciones: CatalogoOption[], valor: string): number | null {
  if (!valor?.trim()) return null;
  const id = Number(opcionSeleccionada(opciones, valor)?.id);
  return Number.isSafeInteger(id) && id > 0 ? id : opcionPredeterminada.id;
}
