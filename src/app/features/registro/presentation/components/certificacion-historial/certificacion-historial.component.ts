import { ActivatedRoute } from '@angular/router';
import { draftStorage } from '../../../infrastructure/draft-workspace';
import { ConfirmationService } from '../../../../../shared/ui/confirmation-dialog/confirmation.service';
import { CatalogosCapturaService } from '../../../../catalogos/infrastructure/catalogos-captura.service';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';

/** Certificado sincronizado desde ECCC: nunca se modifica en el formulario. */
export interface CertificacionIndividualRecord {
  hasCertificate: boolean | null;
  issueDate?: string | null;
  institution?: string;
}
export interface EstandarCompetenciaRecord {
  id: number;
  standard: string;
  accreditationDate: string;
}

@Component({
  selector: 'app-certificacion-historial',
  standalone: true,
  templateUrl: './certificacion-historial.component.html',
  styleUrl: './certificacion-historial.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CertificacionHistorialComponent {
  readonly editMode = inject(ActivatedRoute).snapshot.data['edicion'] === true;
  readonly readOnly = inject(ActivatedRoute).snapshot.data['consulta'] === true && !this.editMode;
  private readonly confirmation = inject(ConfirmationService);
  readonly captura = inject(CatalogosCapturaService);
  constructor() { void this.captura.cargar('estandarCompetencia'); }
  readonly certificate = input<CertificacionIndividualRecord | null>(null);
  readonly standards = signal<EstandarCompetenciaRecord[]>(this.restoreStandards());
  readonly editingId = signal<number | null>(null);
  private restoreStandards(): EstandarCompetenciaRecord[] {
    try { return JSON.parse(draftStorage(localStorage).getItem('kardex.demo.estandares.v2') || '[]'); } catch { return []; }
  }
  private persist(): void {
    if (this.readOnly) return;
    try { draftStorage(localStorage).setItem('kardex.demo.estandares.v2', JSON.stringify(this.standards())); } catch { /* Storage optional */ }
  }
  editStandard(record: EstandarCompetenciaRecord): void {
    this.editingId.set(record.id);
    this.standardName.set(this.captura.valor('estandarCompetencia',record.standard,true));
    this.accreditationDate.set(record.accreditationDate);
    this.formError.set('');
    this.isModalOpen.set(true);
  }
  async deleteStandard(record: EstandarCompetenciaRecord): Promise<void> {
    if (!(await this.confirmation.ask('Confirmar eliminación', `¿Eliminar el estándar "${record.standard}"?`, 'Eliminar'))) return;
    this.standards.update(items => items.filter(x => x.id !== record.id));
    this.persist();
    this.selectedRecord.set(null);
  }
  readonly isModalOpen = signal(false);
  readonly standardName = signal('');
  readonly accreditationDate = signal('');
  readonly formError = signal('');
  readonly selectedRecord = signal<EstandarCompetenciaRecord | null>(null);

  openAdd(): void {
    this.editingId.set(null);
    this.standardName.set(this.captura.valor('estandarCompetencia','',true));
    this.accreditationDate.set('');
    this.formError.set('');
    this.isModalOpen.set(true);
  }
  closeAdd(): void { this.isModalOpen.set(false); }
  saveStandard(): void {
    const standard = this.standardName().trim();
    const date = this.accreditationDate();
    if (!standard || !date) {
      this.formError.set('El estándar y su fecha de acreditación son obligatorios.');
      return;
    }
    if (date > new Date().toISOString().slice(0, 10)) {
      this.formError.set('La fecha de acreditación no puede ser futura.');
      return;
    }
    const id = this.editingId();
    this.standards.update(items => id === null
      ? [...items, { id: Date.now(), standard, accreditationDate: date }]
      : items.map(item => item.id === id ? { ...item, standard, accreditationDate: date } : item));
    this.persist();
    this.closeAdd();
  }
  viewDetails(record: EstandarCompetenciaRecord): void { this.selectedRecord.set(record); }
  closeDetails(): void { this.selectedRecord.set(null); }
}
