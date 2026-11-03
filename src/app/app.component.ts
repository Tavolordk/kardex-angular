import { Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { APP_INFO } from './core/constants/app-info';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `
    <router-outlet />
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
  readonly appInfo = APP_INFO;
  readonly showInternalFooter = signal(this.isInternalPage(this.router.url));

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(event => this.showInternalFooter.set(this.isInternalPage(event.urlAfterRedirects)));
  }

  private isInternalPage(url: string): boolean {
    const pathname = url.split(/[?#]/, 1)[0];
    return pathname !== '/' && pathname !== '/login';
  }
}
