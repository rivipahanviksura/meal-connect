import {
  Component,
  ElementRef,
  ChangeDetectionStrategy,
  input,
  output,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'app-cancel-donation-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      class="cancel-dialog"
      aria-labelledby="cancel-dialog-title"
      aria-describedby="cancel-dialog-description"
      (cancel)="onEscape($event)"
    >
      <h2 id="cancel-dialog-title">
        Cancel donation?
      </h2>

      <p id="cancel-dialog-description">
        Are you sure you want to cancel
        <strong>{{ donationTitle() }}</strong>?
        This donation will no longer be available
        for new requests.
      </p>

      <p class="warning">
        This action cannot be undone.
      </p>

      <div class="dialog-actions">
        <button
          type="button"
          class="keep-button"
          autofocus
          (click)="dismiss()"
        >
          Keep Donation
        </button>

        <button
          type="button"
          class="confirm-button"
          (click)="confirm()"
        >
          Confirm Cancellation
        </button>
      </div>
    </dialog>
  `,
  styles: [`
    .cancel-dialog {
      width: min(480px, calc(100% - 32px));
      max-width: 480px;
      box-sizing: border-box;
      padding: 24px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      background: #ffffff;
      color: #1e293b;
      box-shadow: 0 20px 40px rgb(0 0 0 / 18%);
    }

    .cancel-dialog::backdrop {
      background: rgb(15 23 42 / 55%);
    }

    h2 {
      margin: 0 0 16px;
      font-size: 1.25rem;
      font-weight: 700;
    }

    p {
      margin: 0 0 16px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .warning {
      color: #b91c1c;
      font-weight: 600;
    }

    .dialog-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 24px;
    }

    button {
      min-height: 44px;
      padding: 10px 16px;
      border-radius: 8px;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }

    .keep-button {
      background: #ffffff;
      color: #334155;
      border: 1px solid #cbd5e1;
    }

    .keep-button:hover {
      background: #f1f5f9;
    }

    .confirm-button {
      background: #b91c1c;
      color: #ffffff;
      border: 1px solid #b91c1c;
    }

    .confirm-button:hover {
      background: #991b1b;
    }

    button:focus-visible {
      outline: 3px solid #2563eb;
      outline-offset: 3px;
    }

    @media (max-width: 480px) {
      .dialog-actions {
        flex-direction: column;
      }

      button {
        width: 100%;
      }
    }
  `],
})
export class CancelDonationDialogComponent {
  readonly donationTitle = input.required<string>();

  readonly confirmed = output<void>();
  readonly dismissed = output<void>();

  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>(
      'dialog',
    );

  open(): void {
    const element = this.dialog().nativeElement;

    if (!element.open) {
      element.showModal();
    }
  }

  dismiss(): void {
    const element = this.dialog().nativeElement;

    if (!element.open) {
      return;
    }

    element.close();
    this.dismissed.emit();
  }

  confirm(): void {
    const element = this.dialog().nativeElement;

    if (!element.open) {
      return;
    }

    element.close();
    this.confirmed.emit();
  }

  onEscape(event: Event): void {
    event.preventDefault();
    this.dismiss();
  }
}
