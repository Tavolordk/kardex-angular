import { SESSION_STORAGE_KEY } from '../../auth/infrastructure/session-policy';
import type { RegistroDraft } from '../domain/models/registro.model';

const personKey = 'kardex.registro.draft.v2';
const remoteKey = 'kardex.save.idBorrador.v1:';

function owner(): string {
  const session = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || 'null');
  if (!session?.userId) throw new Error('Inicia sesión para acceder a tus borradores.');
  return String(session.userId);
}

function root(): string { return 'kardex.captura.v1:' + encodeURIComponent(owner()) + ':'; }
export function activeDraft(): string {
  const id = sessionStorage.getItem(root() + 'seleccion') || 'anterior';
  if (localStorage.getItem(prefix(id) + 'confirmacion') === null) return id;
  newDraft(false);
  return sessionStorage.getItem(root() + 'seleccion')!;
}
function prefix(id: string): string { return root() + id + '/'; }

let initialized = '';
function ensureWorkspace(): void {
  const user = owner();
  if (initialized === user) return;
  const remoteIds = Object.keys(localStorage).filter(k => k.startsWith(remoteKey));
  const legacyOwner = localStorage.getItem('kardex.captura.legacyOwner');
  const ownsShared = legacyOwner === user || (!legacyOwner && (remoteIds.length === 0 ||
    (remoteIds.length === 1 && remoteIds[0] === remoteKey + user)));
  for (const store of [localStorage, sessionStorage]) {
    for (const key of Object.keys(store)) {
      const shared = key === personKey || key === 'kardex.demo.estandares.v2'
        || key === 'kardex.demo.reclutamiento.v2' || key.startsWith('kardex.demo.laboral.');
      const personal = key === remoteKey + user || key.startsWith('kardex.modulos.v1.' + encodeURIComponent(user) + '.');
      if (!(shared && ownsShared) && !personal) continue;
      if (shared && !legacyOwner) localStorage.setItem('kardex.captura.legacyOwner', user);
      const target = prefix('anterior') + key;
      if (store.getItem(target) === null) store.setItem(target, store.getItem(key)!);
      store.removeItem(key);
    }
  }
  initialized = user;
}

// Consulta institucional: los datos nunca se copian a un borrador ni al almacenamiento del navegador.
function consultaOwner(): string { const session = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || 'null'); return owner() + '/' + String(session?.sid ?? ''); }
let consulta: { owner: string; curp: string; values: Map<string,string>; original?: Map<string,string> } | null = null;
export function iniciarWorkspaceConsulta(curp: string): void { consulta = { owner: consultaOwner(), curp, values: new Map() }; }
export function cerrarWorkspaceConsulta(): void { consulta = null; }
export function iniciarEdicionConsulta(): boolean {
  if (!curpWorkspaceConsulta() || !consulta) return false;
  consulta.original ??= new Map(consulta.values);
  return true;
}
export function esEdicionConsulta(): boolean { return !!curpWorkspaceConsulta() && !!consulta?.original; }
export function cancelarEdicionConsulta(): void {
  if (!consulta?.original || !curpWorkspaceConsulta()) return;
  consulta.values = new Map(consulta.original);
  delete consulta.original;
}
export function curpWorkspaceConsulta(): string | null {
  try { return consulta?.owner === consultaOwner() ? consulta.curp : null; } catch { return null; }
}
export function draftStorage(store: Storage, id?: string) {
  if (id === undefined && curpWorkspaceConsulta() && consulta) {
    const values = consulta.values;
    return { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); } };
  }
  ensureWorkspace();
  const base = prefix(id ?? activeDraft());
  return {
    getItem: (key: string) => store.getItem(base + key),
    setItem: (key: string, value: string) => store.setItem(base + key, value),
    removeItem: (key: string) => store.removeItem(base + key)
  };
}

export interface DraftRow {
  id: string;
  person: Partial<Pick<RegistroDraft, 'curp' | 'cuip' | 'numeroNomina' | 'nombres' | 'primerApellido' | 'segundoApellido'>>;
  createdAt: string | null;
  saved: boolean;
  folio: string;
}

export function listDrafts(): DraftRow[] {
  ensureWorkspace();
  const base = root();
  const ids = new Set(Object.keys(localStorage).filter(k => k.startsWith(base) && k.includes('/'))
    .map(k => k.slice(base.length).split('/')[0]));
  return Array.from(ids, id => {
    const storage = draftStorage(localStorage, id);
    const receipt = storage.getItem('confirmacion');
    const {curp, cuip, numeroNomina, nombres, primerApellido, segundoApellido} = JSON.parse(storage.getItem(personKey) || '{}');
    return { id, person: {curp, cuip, numeroNomina, nombres, primerApellido, segundoApellido},
      createdAt: storage.getItem('creado'), saved: receipt !== null, folio: receipt || '' };
  });
}

export function selectDraft(id: string): void {
  ensureWorkspace();
  sessionStorage.setItem(root() + 'seleccion', id);
}

export function newDraft(register = true): void {
  const bytes = crypto.getRandomValues(new Uint32Array(4));
  selectDraft(Array.from(bytes, n => n.toString(16).padStart(8, '0')).join(''));
  if (register) draftStorage(localStorage).setItem('creado', new Date().toISOString());
}

export function clearDraftWorkspace(id = activeDraft()): void {
  const base = prefix(id);
  for (const store of [localStorage, sessionStorage])
    for (const key of Object.keys(store)) if (key.startsWith(base)) store.removeItem(key);
}
