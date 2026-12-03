import { curpWorkspaceConsulta, esEdicionConsulta } from './draft-workspace';
import { Injectable, inject } from '@angular/core';
import { RegistroDraft, EMPTY_REGISTRO_DRAFT } from '../domain/models/registro.model';
import { RegistroRepository } from '../domain/repositories/registro.repository';
import { LocalStorageRegistroRepository } from './local-storage-registro.repository';
import { KardexSaveApiService } from './kardex-save-api.service';
import { restoreOtherSections, restorePerson } from './cedula-borrador.mapper';
import { buildKardexFinal } from './kardex-final.mapper';
import { CatalogosService } from '../../catalogos/infrastructure/catalogos.service';
import { GetCurrentSessionUseCase } from '../../auth/application/get-current-session.use-case';
import { KardexFlowService } from '../../../core/navigation/kardex-flow.service';
import { restaurarModulosFinales } from './kardex-draft-restore';

@Injectable({ providedIn: 'root' })
export class HttpRegistroRepository extends RegistroRepository {
  private readonly local = inject(LocalStorageRegistroRepository);
  private readonly api = inject(KardexSaveApiService);
  private readonly catalogos = inject(CatalogosService);
  private readonly session = inject(GetCurrentSessionUseCase);
  private readonly flow = inject(KardexFlowService);
  private pending: Promise<void> = Promise.resolve();

  waitForSaves(): Promise<void> { return this.pending; }

  async loadDraft(): Promise<RegistroDraft | null> {
    const local = await this.local.loadDraft();
    if (curpWorkspaceConsulta()) return local;
    try {
      const remote = await this.api.get();
      if (!remote?.cedula) return local;
      const selected = this.flow.selectedCurp();
      if (selected && remote.cedula.curp?.trim().toUpperCase() !== selected) throw new Error('El borrador remoto corresponde a otro expediente.');
      const same = !!local?.curp && local.curp.trim().toUpperCase() === remote.cedula.curp?.trim().toUpperCase();
      if (local?.curp && !same) throw new Error('El borrador local y el remoto corresponden a distintos expedientes. No se mezclaron los datos.');
      restoreOtherSections(remote.cedula, same, same);
      restaurarModulosFinales(remote.cedula, this.session.execute()?.userId ?? '', same);
      const merged = { ...EMPTY_REGISTRO_DRAFT, ...restorePerson(remote.cedula), ...(same ? local : {}) };
      if (local?.curp !== merged.curp || local?.photoName !== merged.photoName) {
        merged.photoDataUrl = '';
        merged.rutaFoto = restorePerson(remote.cedula).rutaFoto ?? '';
      }
      await this.local.saveDraft(merged);
      return merged;
    } catch (error) {
      // No se descarta el avance existente por un problema de red, pero se avisa a la pantalla.
      throw new DraftRestoreError(error instanceof Error ? error.message : 'No se pudo recuperar el borrador.', local);
    }
  }

  async saveDraft(draft: RegistroDraft, section = 'datosPersonales'): Promise<void> {
    const consulta = curpWorkspaceConsulta();
    if (consulta) {
      if (!esEdicionConsulta() || consulta !== draft.curp.trim().toUpperCase()) throw new Error('No se puede cambiar la identidad del expediente consultado.');
      await this.local.saveDraft(draft);
      return; // Edición aislada en memoria; no se invoca ninguna API de borradores.
    }
    const selected = this.flow.selectedCurp();
    if (selected && selected !== draft.curp.trim().toUpperCase()) throw new Error('El borrador corresponde a otro expediente.');
    try {
      await this.local.saveDraft(draft);
    } catch {
      throw new Error(draft.photoDataUrl ? 'No se pudo conservar la fotografía en el navegador. Selecciona una imagen de menor tamaño y vuelve a guardar el borrador.' : 'No se pudo guardar la captura en el navegador.');
    }
    if (!draft.curp.trim()) throw new DraftLocalOnlyError('Captura conservada localmente: falta la CURP para sincronizar.');
    const user = this.session.execute()?.userId;
    if (!user) throw new Error('Sesión no disponible. El avance permanece local.');
    const job = this.pending.then(async () => {
      const previo = this.api.cedulaAnterior;
      if (previo?.curp && previo.curp.trim().toUpperCase() !== draft.curp.trim().toUpperCase()) throw new Error('El borrador remoto corresponde a otro expediente.');
      const errores: string[] = [];
      const body = await buildKardexFinal(draft, user, this.catalogos, [], {borrador: previo, temporal:true, avisos:[], erroresPreparacion:errores});
      // No exigir completitud del SP al guardar temporalmente. Una selección
      // incompatible se mantiene local; no sobrescribir el respaldo remoto con null.
      if (errores.length) throw new Error('Avance conservado localmente. No se sincronizó el borrador: '+errores.join(' · '));
      await this.api.save(section, body);
    });
    this.pending = job.catch(() => {});
    try { await job; } catch(e) { throw new DraftLocalOnlyError(e instanceof Error ? e.message : 'No se pudo sincronizar el borrador.'); }
  }

  async clearDraft(): Promise<void> {
    if (curpWorkspaceConsulta()) throw new Error('Expediente en modo consulta.');
    await this.pending;
    await this.api.delete(); // Si falla el DELETE se conserva el respaldo local.
    await this.local.clearDraft();
  }
}

export class DraftRestoreError extends Error {
  constructor(message: string, readonly localDraft: RegistroDraft | null) { super(message); }
}

export class DraftLocalOnlyError extends Error {}
