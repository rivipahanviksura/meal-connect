import {
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';

import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { NavigationSessionService } from '../services/navigation-session';

export const sessionAuthorizationInterceptor: HttpInterceptorFn = (
  request,
  next,
) => {
  const session = inject(NavigationSessionService);
  const accessToken = session.accessToken();
  const credentialVersion = session.credentialVersion();
  const authorization = request.headers.get('Authorization');
  const requestPath = request.url.split('?')[0];

  if (
    !accessToken ||
    authorization !== `Bearer ${accessToken}` ||
    !requestPath.startsWith('/api/v1/') ||
    requestPath === '/api/v1/auth/me'
  ) {
    return next(request);
  }

  return next(request).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        session.accessToken() !== accessToken ||
        session.credentialVersion() !== credentialVersion
      ) {
        return throwError(() => error);
      }

      if (error.status === 401) {
        session.setError();
        return throwError(() => error);
      }

      if (error.status === 403) {
        return session.refreshAccountContext().pipe(
          switchMap(() => throwError(() => error)),
        );
      }

      return throwError(() => error);
    }),
  );
};
