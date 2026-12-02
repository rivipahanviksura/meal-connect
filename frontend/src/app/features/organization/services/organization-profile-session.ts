
import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class OrganizationProfileSession {

  private readonly token = signal<string | null>(null);

  readonly accessToken = this.token.asReadonly();

  setAccessToken(accessToken: string): void {
    this.token.set(accessToken);
  }

  clearSession(): void {
    this.token.set(null);
  }

  isAuthenticated(): boolean {
    return this.token() !== null;
  }
}
