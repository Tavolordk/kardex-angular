import { draftStorage } from './draft-workspace';
import type { CatalogoEndpoint } from '../../catalogos/domain/models/catalogo.model';
export type Row = Record<string, string>;
export type Resolve = (
  endpoint: CatalogoEndpoint,
  value: string,
) => Promise<number | null>;
export interface KardexFinal {
  idUsuario: number;
  curp: string;
  secciones: Record<string, unknown>;
}
export function readValue<T>(storage: Storage, key: string, fallback: T): T {
  const raw = draftStorage(storage).getItem(key);
  return raw === null ? fallback : (JSON.parse(raw) as T);
}
export function numericId(value: unknown, label: string): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(n) || n < 1)
    throw new Error('Revisa la selección de ' + label + ' en el catálogo.');
  return n;
}
export const ref = (id: number | null) => (id === null ? null : { id });
export const yes = (value: unknown): boolean | null => {
  if (typeof value === 'boolean') return value;
  const s = String(value ?? '').trim().toLowerCase();
  return s === 'si' || s === 'sí' ? true : s === 'no' ? false : null;
};
