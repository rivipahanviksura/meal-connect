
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
  private readonly generation = signal(0);

  private expirationTimer: ReturnType<typeof setTimeout> | null = null;
  private expiresAt: number | null = null;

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
    expiresIn: number
  ): void {
    this.resetSessionLifetime();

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
    this.resetSessionLifetime();
    this.token.set(null);
    this.state.set({ status: 'anonymous' });
  }

  setLoading(): void {
    this.resetSessionLifetime();
    this.token.set(null);
    this.state.set({ status: 'loading' });
  }

  setError(): void {
    this.resetSessionLifetime();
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
    const generation = this.sessionGeneration();

    if (!accessToken || !currentAccount) {
      return of(false);
    }

    return this.accountContextApi
      .getAccountContext(accessToken)
      .pipe(
        map(account => {
          // Ignore responses from an older session.
          if (this.sessionGeneration() !== generation || this.accessToken() !== accessToken) {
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
          if (this.sessionGeneration() === generation && this.accessToken() === accessToken) {
            this.setError();
          }

          return of(false);
        })
      );
  }

}
