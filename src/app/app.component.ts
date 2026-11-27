import { SessionMonitorService } from './features/auth/infrastructure/session-monitor.service';
import { SessionWarningComponent } from './features/auth/presentation/components/session-warning/session-warning.component';
import { ConfirmationService } from './shared/ui/confirmation-dialog/confirmation.service';
import { ConfirmationDialogComponent } from './shared/ui/confirmation-dialog/confirmation-dialog.component';
import { Component, computed, inject, signal } from '@angular/core';
import { NavigationStart, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { APP_INFO } from './core/constants/app-info';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ConfirmationDialogComponent, SessionWarningComponent],
  template: `
    <router-outlet />
    @if (sessionMonitor.warning()) { <app-session-warning /> }
    @for (request of confirmationRequests(); track request) { <app-confirmation-dialog /> }
    @if (showInternalFooter()) {
      <footer class="kardex-system-footer" aria-label="Información de la aplicación">
        <span class="kardex-system-footer__developer">{{ appInfo.developer }}</span>
        <span class="kardex-system-footer__version">{{ appInfo.version }}</span>
      </footer>
    }
  `,
  styleUrl: './app.component.scss'
})
export class AppComponent {
  private readonly router = inject(Router);
  readonly sessionMonitor = inject(SessionMonitorService);
  readonly confirmation = inject(ConfirmationService);
  readonly confirmationRequests = computed(() => {
    const request = this.confirmation.current();
    return request ? [request] : [];
  });
  readonly appInfo = APP_INFO;
  readonly showInternalFooter = signal(this.isInternalPage(this.router.url));

  constructor() {
    this.sessionMonitor.start();
    this.router.events.pipe(filter(event => event instanceof NavigationStart), takeUntilDestroyed())
      .subscribe(() => this.confirmation.finish(false));
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(event => this.showInternalFooter.set(this.isInternalPage(event.urlAfterRedirects)));
  }

  private isInternalPage(url: string): boolean {
    const pathname = url.split(/[?#]/, 1)[0];
    return pathname !== '/' && pathname !== '/login';
  }
}
