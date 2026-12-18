
import { Injectable, computed, signal, inject } from '@angular/core';

import type {
  NavigationAccount,
  NavigationSession,
} from '../models/navigation-account';

import {
  HttpErrorResponse,
} from '@angular/common/http';

import {
  catchError,
  defer,
  map,
  Observable,
  of,
} from 'rxjs';
import { AccountContextApiService } from './account-context-api';
import {
  hasActiveAccount,
  canAccessOrganizationFeatures,
  canAccessAdminFeatures,
} from '../permissions/navigation-permissions';


export function calculateSessionExpiresAt(
  accessToken: string,
  expiresIn: number,
  loginStartedAt: number,
): number | null {
  const lifetimeMs = expiresIn * 1000;
  const deadline = loginStartedAt + lifetimeMs;

  if (
    !accessToken.trim() ||
    !Number.isFinite(lifetimeMs) ||
    lifetimeMs <= 0 ||
    !Number.isFinite(deadline) ||
    loginStartedAt > Date.now()
  ) {
    return null;
  }

  const parts = accessToken.split('.');

  if (parts.length === 1) {
    return deadline;
  }

  if (parts.length !== 3 || parts.some(part => !part)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      atob(
        parts[1]
          .replace(/-/g, '+')
          .replace(/_/g, '/'),
      ),
    );

    const jwtDeadline = payload?.exp * 1000;

    if (
      typeof payload?.exp !== 'number' ||
      !Number.isFinite(jwtDeadline) ||
      jwtDeadline <= 0
    ) {
      return null;
    }

    // Never extend the session beyond JWT expiration.
    return Math.min(deadline, jwtDeadline);
  } catch {
    return null;
  }
}

@Injectable({
  providedIn: 'root',
})
export class NavigationSessionService {
  private readonly state = signal<NavigationSession>({
    status: 'anonymous',
  });

  private readonly token = signal<string | null>(null);
  private readonly generation = signal(0);

  private expirationTimer: ReturnType<typeof setTimeout> | null = null;
  private expiresAt: number | null = null;

  // Tracks account context changes and refresh requests.
  private contextVersion = 0;

  readonly session = this.state.asReadonly();

  readonly accessToken = this.token.asReadonly();
  readonly sessionGeneration = this.generation.asReadonly();

  readonly account = computed<NavigationAccount | null>(() => {
    const current = this.state();

    return current.status === 'authenticated'
      ? current.account
      : null;
  });

  readonly isAuthenticated = computed(() =>
    hasActiveAccount(this.account())
  );

  readonly canAccessOrganizationFeatures = computed(() =>
    canAccessOrganizationFeatures(this.account())
  );

  readonly isAdmin = computed(() =>
    canAccessAdminFeatures(this.account())
  );

  private resetSessionLifetime(): void {
    this.generation.update((generation) => generation + 1);
    if (this.expirationTimer !== null) {
      clearTimeout(this.expirationTimer);
      this.expirationTimer = null;
    }

    this.expiresAt = null;
  }


  private readonly accountContextApi = inject(
    AccountContextApiService
  );

  setAuthenticatedAccount(
    account: NavigationAccount
  ): void {
    this.contextVersion++;

    // Account information must be resolved from the backend.
    if (!account.isActive) {
      this.setError();
      return;
    }

    const previous = this.account();
    if (previous && (previous.userId !== account.userId || previous.role !== account.role)) {
      this.generation.update((generation) => generation + 1);
    }

    this.state.set({
      status: 'authenticated',
      account,
    });
  }


  establishSession(
    account: NavigationAccount,
    accessToken: string,
    expiresIn: number,
    loginStartedAt: number = Date.now(),
  ): void {
    this.resetSessionLifetime();

    const expiresAt = calculateSessionExpiresAt(
      accessToken,
      expiresIn,
      loginStartedAt,
    );

    if (
      !account.isActive ||
      expiresAt === null ||
      expiresAt <= Date.now()
    ) {
      this.setError();
      return;
    }

    this.expiresAt = expiresAt;

    this.token.set(accessToken);
    this.setAuthenticatedAccount(account);
    this.scheduleExpiration();
  }


  private scheduleExpiration(): void {
    if (this.expiresAt === null) {
      return;
    }

    const remaining = this.expiresAt - Date.now();

    if (remaining <= 0) {
      this.clear();
      return;
    }

    this.expirationTimer = setTimeout(() => {
      this.expirationTimer = null;
      this.scheduleExpiration();
    }, Math.min(remaining, 2147483647));
  }

  expireSessionIfNeeded(): boolean {
    if (
      this.expiresAt !== null &&
      Date.now() >= this.expiresAt
    ) {
      this.clear();
      return true;
    }

    return false;
  }


  setAnonymous(): void {
    this.contextVersion++;
    this.resetSessionLifetime();
    this.token.set(null);
    this.state.set({ status: 'anonymous' });
  }

  setLoading(): void {
    this.contextVersion++;
    this.resetSessionLifetime();
    this.token.set(null);
    this.state.set({ status: 'loading' });
  }

  setError(): void {
    this.contextVersion++;
    this.resetSessionLifetime();
    this.token.set(null);
    this.state.set({ status: 'error' });
  }


  clear(): void {
    this.setAnonymous();
  }

  refreshAccountContext(): Observable<boolean> {
    return defer(() => {
      if (this.expireSessionIfNeeded()) {
        return of(false);
      }

      const accessToken = this.accessToken();
      const currentAccount = this.account();

      if (!accessToken || !currentAccount) {
        return of(false);
      }

      const generation = this.sessionGeneration();
      const requestVersion = ++this.contextVersion;

      const isCurrentRequest = (): boolean =>
        this.contextVersion === requestVersion &&
        this.sessionGeneration() === generation &&
        this.accessToken() === accessToken &&
        !this.expireSessionIfNeeded();

      return this.accountContextApi
        .getAccountContext(accessToken)
        .pipe(
          map(account => {
            // Ignore stale responses and previous sessions.
            if (!isCurrentRequest()) {
              return false;
            }

            if (
              !account.isActive ||
              account.userId !== currentAccount.userId ||
              account.role !== currentAccount.role
            ) {
              this.setError();
              return false;
            }

            this.setAuthenticatedAccount(account);

            return true;
          }),

          catchError((error: unknown) => {
            if (!isCurrentRequest()) {
              return of(false);
            }

            // Temporary failures do not prove that
            // the authenticated account is invalid.
            if (!this.isTemporaryContextFailure(error)) {
              this.setError();
            }

            return of(false);
          }),
        );
    });
  }

  private isTemporaryContextFailure(
    error: unknown,
  ): boolean {
    return (
      error instanceof HttpErrorResponse &&
      (
        error.status === 0 ||
        error.status === 408 ||
        error.status === 429 ||
        (error.status >= 500 && error.status <= 599)
      )
    );
  }


}
