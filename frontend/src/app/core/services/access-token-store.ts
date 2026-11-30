import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'meal-connect.access-token';

function readStoredToken(): string | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Holds the bearer access token for authenticated API calls.
 *
 * The login integration sets the token after a successful login and
 * clears it on logout. Protected feature pages read `token()` to decide
 * whether a request can be sent and to attach the `Authorization` header.
 */
@Injectable({ providedIn: 'root' })
export class AccessTokenStore {
  private readonly state = signal<string | null>(readStoredToken());

  readonly token = this.state.asReadonly();

  set(token: string): void {
    const value = token.trim();

    if (!value) {
      this.clear();
      return;
    }

    this.state.set(value);

    try {
      sessionStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Storage can be unavailable (private mode, quota). The in-memory
      // token still works for the current session.
    }
  }

  clear(): void {
    this.state.set(null);

    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures; the in-memory token is already cleared.
    }
  }
}
