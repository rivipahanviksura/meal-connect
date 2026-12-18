
import { Component, effect, inject, signal } from '@angular/core';
import { type ActivatedRouteSnapshot, Router, RouterOutlet } from '@angular/router';

import { canAccessActiveRoute } from './core/guards/navigation-access.guard';

import { Header } from './shared/layout/header/header';
import { Footer } from './shared/layout/footer/footer';
import { Sidebar } from './shared/layout/sidebar/sidebar';

import {
  NavigationSessionService,
} from './core/services/navigation-session';

import {
  ApplicationResume,
} from './features/auth/services/application-resume';

type RedirectAttempt = { root: ActivatedRouteSnapshot; target: string };

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Header, Footer, Sidebar],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  private readonly applicationResume = inject(ApplicationResume);

  protected readonly navigationSession = inject(
    NavigationSessionService
  );

  protected readonly account = this.navigationSession.account;

  protected readonly accessBlocked = signal(false);
  private denied?: RedirectAttempt;

  constructor() {
    effect(() => {
      const session = this.navigationSession.session();
      const navigating = this.router.currentNavigation();
      const root = this.router.routerState.snapshot.root;

      if (session.status === 'anonymous' || session.status === 'error') {
        this.applicationResume.context.set(null);
      }

      const target = session.status === 'authenticated'
        ? (canAccessActiveRoute(root, session.account) ? null : '/unauthorized')
        : (/^\/(restaurant|ngo|admin|organization)(\/|$)/.test(this.router.url.split(/[?#]/)[0])
          ? '/login' : null);

      // Remove protected content immediately, even when another guard is pending.
      // Only restore the outlet once the final route is known to be accessible.
      if (target) {
        this.accessBlocked.set(true);
      }
      if (navigating) {
        return;
      }
      if (!target) {
        this.denied = undefined;
        this.accessBlocked.set(false);
        return;
      }
      if (session.status === 'loading' ||
          (this.denied?.root === root && this.denied.target === target)) {
        return;
      }

      const attempt = { root, target };
      this.denied = attempt;
      void this.redirect(attempt);
    });
  }

  private async redirect(attempt: RedirectAttempt): Promise<void> {
    const moved = await this.replaceRoute(attempt.target);
    // Respect a newer navigation, login, or restored permission. Never retry in a loop.
    if (!moved && this.denied === attempt && !this.router.currentNavigation() &&
        this.router.routerState.snapshot.root === attempt.root) {
      await this.replaceRoute('/');
    }
  }

  private async replaceRoute(url: string): Promise<boolean> {
    try {
      return await this.router.navigateByUrl(url, { replaceUrl: true });
    } catch {
      // A rejected navigation has the same recovery path as a cancelled one.
      return false;
    }
  }

  protected logout(): void {
    this.navigationSession.clear();
    this.applicationResume.context.set(null);

    void this.replaceRoute('/login');
  }
}
