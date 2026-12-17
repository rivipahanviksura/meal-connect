
import { Component, effect, inject } from '@angular/core';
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

  constructor() {
    let deniedRoute: ActivatedRouteSnapshot | undefined;

    effect(() => {
      const session = this.navigationSession.session();

      if (session.status === 'authenticated') {
        // Wait for in-flight navigation to settle before checking its final route.
        if (this.router.currentNavigation()) {
          return;
        }

        const root = this.router.routerState.snapshot.root;
        if (canAccessActiveRoute(root, session.account)) {
          deniedRoute = undefined;
        } else if (deniedRoute !== root) {
          // A cancelled redirect must not repeatedly navigate from the same snapshot.
          deniedRoute = root;
          void this.router.navigateByUrl('/unauthorized', { replaceUrl: true });
        }
        return;
      }

      deniedRoute = undefined;
      if (
        session.status !== 'anonymous' &&
        session.status !== 'error'
      ) {
        return;
      }

      this.applicationResume.context.set(null);

      const currentPath = this.router.url.split(/[?#]/)[0];

      const protectedRoute =
        /^\/(restaurant|ngo|admin|organization)(\/|$)/.test(
          currentPath
        );

      if (protectedRoute) {
        void this.router.navigateByUrl('/login', {
          replaceUrl: true,
        });
      }
    });
  }

  protected logout(): void {
    this.navigationSession.clear();
    this.applicationResume.context.set(null);

    void this.router.navigateByUrl('/login', {
      replaceUrl: true,
    });
  }
}
