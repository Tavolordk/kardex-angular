import { Injectable, signal } from '@angular/core';

export interface Confirmation {
  title: string;
  message: string;
  action: string;
}

@Injectable({ providedIn: 'root' })
export class ConfirmationService {
  readonly current = signal<Confirmation | null>(null);
  private resolve?: (accepted: boolean) => void;

  ask(title: string, message: string, action: string): Promise<boolean> {
    if (this.resolve) return Promise.resolve(false);
    return new Promise(resolve => {
      this.resolve = resolve;
      this.current.set({ title, message, action });
    });
  }

  finish(accepted: boolean): void {
    this.current.set(null);
    this.resolve?.(accepted);
    this.resolve = undefined;
  }
}
