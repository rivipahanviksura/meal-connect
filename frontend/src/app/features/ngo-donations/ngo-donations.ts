import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { NavigationSessionService } from '../../core/services/navigation-session';
import { NgoDonationsApi, type NgoDonationPage } from './ngo-donations-api';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'loaded'; result: NgoDonationPage }
  | { kind: 'retry'; page: number }
  | { kind: 'sign-in' }
  | { kind: 'forbidden' };

@Component({
  selector: 'app-ngo-donations',
  imports: [DatePipe, RouterLink],
  templateUrl: './ngo-donations.html',
})
export class NgoDonations {
  private readonly api = inject(NgoDonationsApi);
  private readonly session = inject(NavigationSessionService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly state = signal<LoadState>({ kind: 'loading' });

  constructor() {
    this.requestPage(1);
  }

  protected loadPage(page: number): void {
    if (this.state().kind !== 'loading') {
      this.requestPage(page);
    }
  }

  private requestPage(page: number): void {
    const token = this.session.accessToken();
    if (!token) {
      this.state.set({ kind: 'sign-in' });
      return;
    }

    this.state.set({ kind: 'loading' });
    this.api.list(token, page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        const lastPage = Math.max(1, result.pagination.total_pages);

        if (page > lastPage) {
          // Listings can expire between page requests.
          this.requestPage(lastPage);
          return;
        }

        this.state.set({ kind: 'loaded', result });
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.session.clear();
          this.state.set({ kind: 'sign-in' });
          return;
        }

        if (error instanceof HttpErrorResponse && error.status === 403) {
          this.state.set({ kind: 'forbidden' });
          return;
        }

        this.state.set({ kind: 'retry', page });
      },
    });
  }
}
