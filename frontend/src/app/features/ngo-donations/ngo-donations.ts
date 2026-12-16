import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { canAccessNgoFeatures } from '../../core/permissions/navigation-permissions';
import { NavigationSessionService } from '../../core/services/navigation-session';
import { NgoDonationsApi, type NgoDonationPage } from './ngo-donations-api';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'loaded'; result: NgoDonationPage }
  | { kind: 'retry'; page: number }
  | { kind: 'sign-in' }
  | { kind: 'forbidden' };

// Identify the eligible session that owns a request and its results.
type BrowseSession = {
  token: string;
  credentialVersion: number;
  userId: number;
  organizationId: number | null | undefined;
};

@Component({
  selector: 'app-ngo-donations',
  imports: [DatePipe, RouterLink],
  templateUrl: './ngo-donations.html',
})
export class NgoDonations {
  private readonly api = inject(NgoDonationsApi);
  private readonly session = inject(NavigationSessionService);
  private readonly destroyRef = inject(DestroyRef);

  // Keep the same request identity when an account refresh preserves access.
  private readonly browseSession = computed<BrowseSession | null>(
    () => {
      const token = this.session.accessToken();
      const account = this.session.account();

      if (!token || !account || !canAccessNgoFeatures(account)) {
        return null;
      }

      return {
        token,
        credentialVersion: this.session.credentialVersion(),
        userId: account.userId,
        organizationId: account.organizationId,
      };
    },
    {
      equal: (previous, current) =>
        previous?.token === current?.token &&
        previous?.credentialVersion === current?.credentialVersion &&
        previous?.userId === current?.userId &&
        previous?.organizationId === current?.organizationId,
    },
  );

  private readonly requestSession = signal<BrowseSession | null>(null);
  private readonly pageState = signal<LoadState>({ kind: 'loading' });

  // Show results only for the current eligible session.
  protected readonly state = computed<LoadState>(() => {
    if (!this.session.accessToken()) {
      return { kind: 'sign-in' };
    }

    const current = this.browseSession();
    if (!current) {
      return { kind: 'forbidden' };
    }

    return current === this.requestSession()
      ? this.pageState()
      : { kind: 'loading' };
  });

  constructor() {
    this.requestPage(1);

    // Clear old results on access loss and start new sessions on page one.
    effect(() => {
      const current = this.browseSession();

      untracked(() => {
        if (current === this.requestSession()) {
          return;
        }

        if (current) {
          this.requestPage(1);
          return;
        }

        this.requestSession.set(null);
        this.pageState.set({ kind: 'loading' });
      });
    });
  }

  protected loadPage(page: number): void {
    if (this.state().kind !== 'loading') {
      this.requestPage(page);
    }
  }

  // Check session identity and eligibility before applying responses.
  private requestPage(page: number): void {
    this.session.expireSessionIfNeeded();
    const requestSession = this.browseSession();

    if (!requestSession) {
      return;
    }

    this.requestSession.set(requestSession);
    this.pageState.set({ kind: 'loading' });

    this.api.list(requestSession.token, page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        // Ignore results from an expired or replaced session.
        this.session.expireSessionIfNeeded();
        if (this.browseSession() !== requestSession) {
          return;
        }

        const lastPage = Math.max(1, result.pagination.total_pages);

        if (page > lastPage) {
          // Listings can expire between page requests.
          this.requestPage(lastPage);
          return;
        }

        this.pageState.set({ kind: 'loaded', result });
      },
      error: (error: unknown) => {
        // Ignore errors from an expired or replaced session.
        this.session.expireSessionIfNeeded();
        if (this.browseSession() !== requestSession) {
          return;
        }

        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.session.clear();
          return;
        }

        if (error instanceof HttpErrorResponse && error.status === 403) {
          this.pageState.set({ kind: 'forbidden' });
          return;
        }

        this.pageState.set({ kind: 'retry', page });
      },
    });
  }
}
