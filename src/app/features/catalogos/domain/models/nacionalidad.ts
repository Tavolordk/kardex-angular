import type { CatalogoOption } from './catalogo.model';
import { opcionPredeterminada } from './catalogo-predeterminado';

function normalizar(valor: string): string {
  return valor.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

export function claveNacionalidad(opcion: CatalogoOption): string {
  const id = Number(opcion.id);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : opcion.label;
}

export function nacionalidadSeleccionada(opciones: CatalogoOption[], valor: string): CatalogoOption | undefined {
  const clave = normalizar(valor);
  if (!clave) return undefined;
  const porId = opciones.find(opcion => String(opcion.id) === clave);
  if (porId) return porId;
  const coincidencias = opciones.filter(opcion => normalizar(opcion.label) === clave);
  return coincidencias.length === 1 ? coincidencias[0] : undefined;
}

export function idNacionalidadFinal(opciones: CatalogoOption[], valor: string): number | null {
  if (!valor?.trim()) return null;
  const id = Number(nacionalidadSeleccionada(opciones, valor)?.id);
  return Number.isSafeInteger(id) && id > 0 ? id : opcionPredeterminada.id;
}
