
import { Injectable, computed, signal, inject } from '@angular/core';

import type {
  NavigationAccount,
  NavigationSession,
} from '../models/navigation-account';

import { catchError, map, Observable, of } from 'rxjs';
import { AccountContextApiService } from './account-context-api';
import {
  hasActiveAccount,
  canAccessOrganizationFeatures,
  canAccessAdminFeatures,
} from '../permissions/navigation-permissions';

@Injectable({
  providedIn: 'root',
})
export class NavigationSessionService {
  private readonly state = signal<NavigationSession>({
    status: 'anonymous',
  });

  private readonly token = signal<string | null>(null);
  private readonly sessionVersion = signal(0);

  private expirationTimer: ReturnType<typeof setTimeout> | null = null;
  private expiresAt: number | null = null;

  readonly session = this.state.asReadonly();

  readonly accessToken = this.token.asReadonly();
  readonly credentialVersion = this.sessionVersion.asReadonly();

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

  private clearExpirationTimer(): void {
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
    // Account information must be resolved from the backend.
    if (!account.isActive) {
      this.setError();
      return;
    }

    this.state.set({
      status: 'authenticated',
      account,
    });
  }


  establishSession(
    account: NavigationAccount,
    accessToken: string,
    expiresIn: number
  ): void {
    this.clearExpirationTimer();

    const lifetimeMs = expiresIn * 1000;

    if (
      !account.isActive ||
      !accessToken.trim() ||
      !Number.isFinite(lifetimeMs) ||
      lifetimeMs <= 0
    ) {
      this.setError();
      return;
    }

    this.expiresAt = Date.now() + lifetimeMs;

    this.sessionVersion.update(version => version + 1);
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
    this.clearExpirationTimer();
    this.token.set(null);
    this.state.set({ status: 'anonymous' });
  }

  setLoading(): void {
    this.clearExpirationTimer();
    this.token.set(null);
    this.state.set({ status: 'loading' });
  }

  setError(): void {
    this.clearExpirationTimer();
    this.token.set(null);
    this.state.set({ status: 'error' });
  }


  clear(): void {
    this.setAnonymous();
  }

  refreshAccountContext(): Observable<boolean> {

    if (this.expireSessionIfNeeded()) {
      return of(false);
    }

    const accessToken = this.accessToken();
    const currentAccount = this.account();

    if (!accessToken || !currentAccount) {
      return of(false);
    }

    return this.accountContextApi
      .getAccountContext(accessToken)
      .pipe(
        map(account => {
          // Ignore responses from an older session.
          if (this.accessToken() !== accessToken) {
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
        catchError(() => {
          if (this.accessToken() === accessToken) {
            this.setError();
          }

          return of(false);
        })
      );
  }

}
