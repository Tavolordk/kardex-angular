import { AfterViewInit, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { SessionMonitorService } from '../../../infrastructure/session-monitor.service';

@Component({
  selector: 'app-session-warning', standalone: true,
  template: `
    <dialog #modal class="session-modal" aria-labelledby="session-title" aria-describedby="session-desc" (cancel)="$event.preventDefault()">
      <div class="symbol" aria-hidden="true">!</div>
      <h2 id="session-title">Tu sesión está por finalizar</h2>
      <p id="session-desc">{{ monitor.absoluteLimit() ? 'La vigencia máxima de tu sesión está por terminar. Deberás iniciar sesión nuevamente.' : 'Por seguridad, tu sesión se cerrará automáticamente si no confirmas que deseas continuar.' }}</p>
      <div class="countdown" role="timer" aria-label="Tiempo restante">{{ monitor.countdown() }}</div>
      <p class="hint">Los borradores guardados se conservarán. Guarda tus cambios antes de salir.</p>
      <div class="actions">
        <button type="button" class="secondary" (click)="monitor.end('cerrada')">Cerrar sesión</button>
        @if (!monitor.absoluteLimit()) { <button type="button" class="primary" autofocus (click)="monitor.continueSession()">Continuar sesión</button> }
      </div>
    </dialog>`,
  styles: [`
    .session-modal { width:min(440px,calc(100vw - 32px)); box-sizing:border-box; padding:30px; border:1px solid #d9e0e8; border-radius:20px; background:#fff; color:#253244; text-align:center; box-shadow:0 24px 80px #16222e55; font-family:var(--font-body,Inter,sans-serif); }
    .session-modal::backdrop { background:#18233199; backdrop-filter:blur(3px); }
    .symbol { display:grid; place-items:center; width:48px; height:48px; margin:0 auto 16px; border-radius:50%; background:#fff0d9; color:#9a5808; font-size:28px; font-weight:700; }
    h2 { margin:0 0 12px; font-size:21px; } p { font-size:14px; line-height:1.5; margin:0 0 16px; }
    .countdown { color:#9a5808; font-size:44px; font-weight:700; font-variant-numeric:tabular-nums; margin:12px 0; }
    .hint { color:#596777; font-size:12px; } .actions { display:flex; gap:12px; justify-content:center; flex-wrap:wrap; }
    button { border:1px solid #cad4df; border-radius:9px; padding:12px 16px; font-size:14px; font-weight:600; font-family:inherit; cursor:pointer; }
    .primary { background:#40536b; color:white; } .secondary { background:white; color:#9b2626; }
    button:focus-visible { outline:3px solid #7198bf; outline-offset:3px; }
  `]
})
export class SessionWarningComponent implements AfterViewInit {
  readonly monitor = inject(SessionMonitorService);
  @ViewChild('modal', {static:true}) private modal!: ElementRef<HTMLDialogElement>;
  ngAfterViewInit(): void { this.modal.nativeElement.showModal(); }
}
