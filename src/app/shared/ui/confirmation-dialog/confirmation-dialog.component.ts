import { AfterViewInit, Component, ElementRef, inject, OnDestroy, viewChild } from '@angular/core';
import { ConfirmationService } from './confirmation.service';

@Component({
  selector: 'app-confirmation-dialog',
  standalone: true,
  template: `
    <dialog #dialog aria-labelledby="confirmation-title" aria-describedby="confirmation-message"
            (cancel)="$event.preventDefault(); finish(false)">
      @if (service.current(); as request) {
        <h2 id="confirmation-title">{{ request.title }}</h2>
        <p id="confirmation-message">{{ request.message }}</p>
        <footer>
          <button type="button" autofocus (click)="finish(false)">Cancelar</button>
          <button type="button" class="primary" (click)="finish(true)">{{ request.action }}</button>
        </footer>
      }
    </dialog>
  `,
  styleUrl: './confirmation-dialog.component.scss'
})
export class ConfirmationDialogComponent implements AfterViewInit, OnDestroy {
  readonly service = inject(ConfirmationService);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  ngAfterViewInit(): void { this.dialog()?.nativeElement.showModal(); }
  ngOnDestroy(): void { this.dialog()?.nativeElement.close(); }
  finish(accepted: boolean): void {
    this.dialog()?.nativeElement.close();
    this.service.finish(accepted);
  }
}
