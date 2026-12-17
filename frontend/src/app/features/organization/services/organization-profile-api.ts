
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import {
  RegistrationApi,
  CreateApplicationRequest,
  CreateApplicationResponse,
  RejectedApplicationResponse
} from '../../auth/services/registration-api';

import {
  MyApplicationsResponse
} from '../models/organization-profile';

@Injectable({
  providedIn: 'root'
})
export class OrganizationProfileApi {
  private readonly registrationApi = inject(RegistrationApi);

  // Get the authenticated user's organization application.
  getMyProfile(
    accessToken: string
  ): Observable<MyApplicationsResponse> {
    return this.registrationApi.getMyApplications(
      accessToken
    ) as Observable<MyApplicationsResponse>;
  }

  // Upload a verification or correction document.
  uploadDocument(
    applicationId: number,
    accessToken: string,
    documentType: string,
    file: File
  ): Observable<unknown> {
    return this.registrationApi.uploadVerificationDocument(
      applicationId,
      accessToken,
      documentType,
      file
    );
  }

  // Update the authenticated applicant's draft.
  updateDraft(
    applicationId: number,
    accessToken: string,
    request: CreateApplicationRequest
  ): Observable<CreateApplicationResponse> {
    return this.registrationApi.updateApplicationDraft(
      applicationId,
      request,
      accessToken
    );
  }

  updateRejected(
    applicationId: number,
    accessToken: string,
    request: CreateApplicationRequest
  ): Observable<RejectedApplicationResponse> {
    return this.registrationApi.updateRejectedApplication(
      applicationId,
      request,
      accessToken
    );
  }

  // Submit a completed draft application.
  submitApplication(
    applicationId: number,
    accessToken: string
  ) {
    return this.registrationApi.submitApplication(
      applicationId,
      accessToken
    );
  }

  // Resubmit a rejected application after corrections.
  resubmitApplication(
    applicationId: number,
    accessToken: string
  ) {
    return this.registrationApi.resubmitApplication(
      applicationId,
      accessToken
    );
  }
}
