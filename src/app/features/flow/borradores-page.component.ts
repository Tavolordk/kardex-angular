import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { KardexFlowService } from '../../core/navigation/kardex-flow.service';
import { GetCurrentSessionUseCase } from '../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../auth/application/sign-out.use-case';
import { activeDraft, listDrafts, newDraft, selectDraft, clearDraftWorkspace, type DraftRow } from '../registro/infrastructure/draft-workspace';
import { HttpRegistroRepository } from '../registro/infrastructure/http-registro.repository';
import { KardexSaveApiService } from '../registro/infrastructure/kardex-save-api.service';
import { ConfirmationService } from '../../shared/ui/confirmation-dialog/confirmation.service';
import { InstitutionalHeaderComponent } from '../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../shared/ui/section-header/section-header.component';

@Component({
  selector: 'app-borradores-page', standalone: true,
  imports: [InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent, RouterLink],
  templateUrl: './borradores-page.component.html', styleUrl: './flow-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BorradoresPageComponent implements OnInit {
  private readonly repository = inject(HttpRegistroRepository);
  private readonly api = inject(KardexSaveApiService);
  private readonly confirmation = inject(ConfirmationService);
  readonly deleting = signal<string | null>(null);
  readonly flow = inject(KardexFlowService);
  private readonly router = inject(Router);
  private readonly signOutUseCase = inject(SignOutUseCase);
  readonly session = inject(GetCurrentSessionUseCase).execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly rows = signal<DraftRow[]>([]);
  readonly notice = signal('');
  readonly drafts = computed(() => this.rows().filter(row => !row.saved));

  async ngOnInit(): Promise<void> {
    this.notice.set(history.state?.confirmacion || '');
    try {
      await this.repository.loadDraft();
    } catch {
      this.error.set('No se pudo recuperar el borrador activo del servidor. Se muestran las capturas de este navegador.');
    } finally {
      try { this.rows.set(listDrafts()); }
      catch { this.error.set('No se pudo leer la lista de capturas del navegador.'); }
      this.loading.set(false);
    }
  }


  async open(row?: DraftRow, review = false): Promise<void> {
    if (this.loading() || this.deleting() || row?.saved) return;
    this.loading.set(true);
    try {
      await this.repository.waitForSaves();
      if (!row || row.id !== activeDraft()) this.flow.clear();
      if (row) selectDraft(row.id); else {
        newDraft(); this.flow.beginCapture();
        await this.router.navigateByUrl('/menu');
        return;
      }
      const curp = row?.person.curp;
      const route = review && curp ? (this.flow.selectProfile(curp) ? '/menu' : '/validacion-inicial') : '/menu';
      if (route === '/menu' && !this.flow.hasSelectedProfile()) this.flow.beginCapture();
      if (route === '/validacion-inicial') this.flow.beginCapture();
      await this.router.navigateByUrl(route);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo abrir el borrador.');
    } finally { this.loading.set(false); }
  }
  async deleteDraft(row: DraftRow): Promise<void> {
    if (this.loading() || this.deleting() || row.saved) return;
    this.deleting.set(row.id);
    this.error.set('');
    this.notice.set('');
    try {
      if (!(await this.confirmation.ask('Eliminar borrador',
        '¿Está seguro de eliminar este borrador? Esta acción no se puede deshacer.', 'Eliminar borrador'))) return;
      await this.repository.waitForSaves();
      const current = listDrafts().find(item => item.id === row.id);
      if (!current || current.saved) throw new Error('El borrador ya no está disponible para eliminar.');
      await this.api.delete(row.id);
      const isActive = activeDraft() === row.id;
      clearDraftWorkspace(row.id);
      if (isActive) { this.flow.clear(); newDraft(false); }
      this.rows.set(listDrafts());
      this.notice.set('Borrador eliminado correctamente.');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo eliminar el borrador.');
    } finally { this.deleting.set(null); }
  }
  toggleSidebar(): void { this.sidebarOpen.update(open => !open); }
  closeMobileSidebar(): void { if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false); }
  async logout(): Promise<void> {
    this.flow.clear();
    try { await this.signOutUseCase.execute(); } finally { await this.router.navigateByUrl('/login'); }
  }
}
