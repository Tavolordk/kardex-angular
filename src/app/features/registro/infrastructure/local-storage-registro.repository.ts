import { draftStorage } from './draft-workspace';
import { Injectable } from '@angular/core';
import { EMPTY_REGISTRO_DRAFT, RegistroDraft } from '../domain/models/registro.model';
import { RegistroRepository } from '../domain/repositories/registro.repository';

@Injectable({ providedIn: 'root' })
export class LocalStorageRegistroRepository extends RegistroRepository {
  private readonly key = 'kardex.registro.draft.v2';

  async loadDraft(): Promise<RegistroDraft | null> {
    const raw = draftStorage(localStorage).getItem(this.key);
    if (!raw) return null;

    try {
      const stored = JSON.parse(raw) as Partial<RegistroDraft>;
      return { ...EMPTY_REGISTRO_DRAFT, ...stored };
    } catch {
      return null;
    }
  }

  async saveDraft(draft: RegistroDraft): Promise<void> {
    draftStorage(localStorage).setItem(this.key, JSON.stringify(draft));
  }

  async clearDraft(): Promise<void> {
    draftStorage(localStorage).removeItem(this.key);
  }
}
