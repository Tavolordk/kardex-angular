import { abrirConsulta } from '../registro/infrastructure/consulta-workspace';
import { cerrarWorkspaceConsulta } from '../registro/infrastructure/draft-workspace';
import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { KardexFlowService } from '../../core/navigation/kardex-flow.service';
import { GetCurrentSessionUseCase } from '../auth/application/get-current-session.use-case';
import { SignOutUseCase } from '../auth/application/sign-out.use-case';
import { HttpRegistroRepository } from '../registro/infrastructure/http-registro.repository';
import { KardexConsultaApiService } from '../registro/infrastructure/kardex-consulta-api.service';
import { filtrosPersonas, type TipoFiltroPersona, type PersonaConsulta } from '../registro/domain/models/consulta-personas';
import { InstitutionalHeaderComponent } from '../../shared/layout/institutional-header/institutional-header.component';
import { SidebarComponent } from '../../shared/layout/sidebar/sidebar.component';
import { SectionHeaderComponent } from '../../shared/ui/section-header/section-header.component';

@Component({
  selector: 'app-consulta-page', standalone: true,
  imports: [InstitutionalHeaderComponent, SidebarComponent, SectionHeaderComponent],
  templateUrl: './consulta-page.component.html', styleUrl: './flow-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConsultaPageComponent implements OnInit, OnDestroy {
  private readonly repository = inject(HttpRegistroRepository);
  private readonly consulta = inject(KardexConsultaApiService);
  private readonly router = inject(Router);
  private readonly flow = inject(KardexFlowService);
  private readonly signOutUseCase = inject(SignOutUseCase);
  readonly session = inject(GetCurrentSessionUseCase).execute();
  readonly sidebarOpen = signal(typeof window !== 'undefined' && window.innerWidth > 900);
  readonly tipo = signal<TipoFiltroPersona>('curp');
  readonly valor = signal('');
  readonly consultando = signal(false);
  readonly consultaError = signal('');
  readonly notice = signal('');
  readonly consultaRealizada = signal(false);
  readonly resultados = signal<PersonaConsulta[]>([]);
  readonly abriendo = signal<PersonaConsulta | null>(null);
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly pages = computed(() => Math.max(1, Math.ceil(this.resultados().length / this.pageSize)));
  readonly visibles = computed(() => this.resultados().slice((this.page()-1)*this.pageSize, this.page()*this.pageSize));
  private version = 0;
  private destroyed = false;

  ngOnInit(): void {
    const message: unknown = typeof history !== 'undefined' ? history.state?.confirmacion : null;
    if (typeof message === 'string') this.notice.set(message);
    void this.buscarExpedientes();
  }
  ngOnDestroy(): void { this.destroyed = true; this.version++; }
  cambiarTipo(event: Event): void {
    const tipo = (event.target as HTMLSelectElement).value;
    if (tipo !== 'curp' && tipo !== 'cuip') return;
    this.tipo.set(tipo); this.valor.set(''); this.invalidar();
  }
  cambiarValor(event: Event): void {
    const input = event.target as HTMLInputElement;
    const valor = input.value.toUpperCase(); input.value = valor;
    this.valor.set(valor); this.invalidar();
  }
  private invalidar(): void {
    this.version++; this.consultando.set(false); this.consultaError.set('');
    this.consultaRealizada.set(false); this.resultados.set([]); this.page.set(1);
  }
  limpiarConsulta(): void { this.valor.set(''); void this.buscarExpedientes(); }
  async buscarExpedientes(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.abriendo() || this.destroyed) return;
    this.invalidar();
    const version = this.version;
    this.consultando.set(true);
    try {
      const body = filtrosPersonas(this.tipo(), this.valor());
      const rows = await this.consulta.consultaPersonas(body);
      if (version !== this.version || this.destroyed) return;
      this.resultados.set(rows); this.consultaRealizada.set(true);
    } catch (error) {
      if (version !== this.version || this.destroyed) return;
      this.consultaError.set(error instanceof Error ? error.message : 'No se pudo consultar el listado de personas.');
    } finally { if (version === this.version && !this.destroyed) this.consultando.set(false); }
  }
  cambiarPagina(delta: number): void { this.page.update(n => Math.max(1, Math.min(this.pages(), n + delta))); }
  async verExpediente(row: PersonaConsulta, editar = false): Promise<void> {
    if (this.abriendo() || this.consultando() || this.destroyed) return;
    this.abriendo.set(row); this.consultaError.set('');
    try {
      await this.repository.waitForSaves();
      const rows = await this.consulta.consultaCompleta({curp:row.curp, cuip:row.curp ? '' : row.cuip});
      if (this.destroyed) return;
      const matches = rows.filter(item => (row.curp ? item.curp === row.curp : item.cuip === row.cuip) && Object.keys(item.secciones).length > 0);
      const match = matches[0];
      if (matches.length !== 1 || !match) throw new Error('No se pudo identificar un expediente completo y único para la persona seleccionada.');
      abrirConsulta(match, this.session?.userId ?? '');
      if (!await this.router.navigateByUrl(editar ? '/consulta/expediente/editar' : '/consulta/expediente')) cerrarWorkspaceConsulta();
    } catch (e) {
      if (this.destroyed) return;
      cerrarWorkspaceConsulta(); this.consultaError.set(e instanceof Error ? e.message : 'No se pudo abrir el expediente.');
    } finally { if (!this.destroyed) this.abriendo.set(null); }
  }
  toggleSidebar(): void { this.sidebarOpen.update(open => !open); }
  closeMobileSidebar(): void { if (typeof window !== 'undefined' && window.innerWidth <= 900) this.sidebarOpen.set(false); }
  async logout(): Promise<void> {
    this.destroyed = true; this.version++; this.flow.clear(); cerrarWorkspaceConsulta();
    try { await this.signOutUseCase.execute(); } finally { await this.router.navigateByUrl('/login'); }
  }
}
