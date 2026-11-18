import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild, signal } from '@angular/core';
import { KARDEX_TERMS_VERSION } from '../../../infrastructure/terms-acceptance.service';

@Component({
  selector: 'app-terms-modal',
  standalone: true,
  templateUrl: './terms-modal.component.html',
  styleUrl: './terms-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TermsModalComponent implements AfterViewInit {
  @Input() alreadyAccepted = false;
  @Output() readonly accepted = new EventEmitter<void>();
  @Output() readonly closed = new EventEmitter<void>();
  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;

  readonly version = KARDEX_TERMS_VERSION;
  readonly acknowledged = signal(false);

  ngAfterViewInit(): void {
    this.dialog?.nativeElement.focus();
  }

  updateAcknowledgement(event: Event): void {
    this.acknowledged.set((event.target as HTMLInputElement).checked);
  }

  accept(): void {
    if (!this.acknowledged()) return;
    this.accepted.emit();
  }

  close(): void {
    this.closed.emit();
  }

  onKeydown(event: KeyboardEvent): void {
    // Se puede cerrar el documento sin aceptarlo, pero no se permite el acceso.
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key !== 'Tab') return;

    const dialog = this.dialog?.nativeElement;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(element => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const activeElement = document.activeElement;
    if (event.shiftKey && (activeElement === first || activeElement === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (activeElement === last || activeElement === dialog)) {
      event.preventDefault();
      first.focus();
    }
  }
}
