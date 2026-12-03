import { KardexConsultaApiService } from '../registro/infrastructure/kardex-consulta-api.service';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { KardexFlowService } from '../../core/navigation/kardex-flow.service';
import { InstitutionalHeaderComponent } from '../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../shared/ui/section-header/section-header.component';
import { GetCurrentSessionUseCase } from '../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../auth/application/sign-out.use-case';
import { listDrafts, newDraft } from '../registro/infrastructure/draft-workspace';
import { HttpRegistroRepository } from '../registro/infrastructure/http-registro.repository';

@Component({
  selector: 'app-registro-panel', standalone: true,
  imports: [RouterLink, InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent],
  templateUrl: './registro-panel.component.html', styleUrl: './flow-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RegistroPanelComponent {
  private readonly router = inject(Router);
  private readonly repository = inject(HttpRegistroRepository);
  private readonly flow = inject(KardexFlowService);
  private readonly signOut = inject(SignOutUseCase);
  readonly session = inject(GetCurrentSessionUseCase).execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly consulta = inject(KardexConsultaApiService);
  readonly total = signal<number|string>('—');
  readonly currentMonth = signal<number|string>('—');
  readonly countError = signal('');
  readonly countLoading = signal(false);
  incomplete: number | string = '—';
  previousMonth: number | string = '—';

  constructor() {
    try {
      const rows = listDrafts();
      this.incomplete = rows.filter(row => !row.saved).length;
      const now = new Date();
      const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
      const month = monthIndex(now);
      const dated = rows.filter(row => row.createdAt).map(row => monthIndex(new Date(row.createdAt!)));
      this.previousMonth = dated.filter(value => value === month - 1).length;
    } catch { this.error.set('No se pudieron leer los indicadores de este navegador.'); }
    void this.loadCounts();
  }

  async loadCounts(): Promise<void> {
    if (this.countLoading()) return;
    this.countLoading.set(true); this.countError.set('');
    try { const data = await this.consulta.conteos(); this.total.set(data.totalRegistros ?? '—'); this.currentMonth.set(data.totalRegistrosMesActual ?? '—'); }
    catch { this.countError.set('No fue posible consultar los indicadores institucionales.'); }
    finally { this.countLoading.set(false); }
  }
  async start(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.repository.waitForSaves();
      newDraft();
      this.flow.beginCapture();
      await this.router.navigateByUrl('/menu');
    } catch { this.error.set('No se pudo iniciar el borrador. Revisa el almacenamiento del navegador.'); }
    finally { this.busy.set(false); }
  }

  toggleSidebar(): void { this.sidebarOpen.update(open => !open); }
  closeMobileSidebar(): void { if (window.innerWidth <= 900) this.sidebarOpen.set(false); }
  async logout(): Promise<void> {
    this.flow.clear();
    try { await this.signOut.execute(); } finally { await this.router.navigateByUrl('/login'); }
  }
}
