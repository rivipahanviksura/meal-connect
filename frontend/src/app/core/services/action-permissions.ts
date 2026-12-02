
import { Injectable, computed, inject } from '@angular/core';

import { NavigationSessionService } from './navigation-session';

import {
  canAccessRestaurantFeatures,
  canAccessNgoFeatures,
  canAccessAdminFeatures,
  canViewApplication,
  canEditApplication,
  canStartApplication,
} from '../permissions/navigation-permissions';

@Injectable({
  providedIn: 'root',
})
export class ActionPermissionsService {
  private readonly session = inject(NavigationSessionService);

  // Restaurant permissions
  readonly canManageDonations = computed(() =>
    canAccessRestaurantFeatures(this.session.account())
  );

  readonly canCreateDonation = this.canManageDonations;
  readonly canEditDonation = this.canManageDonations;
  readonly canPublishDonation = this.canManageDonations;
  readonly canCancelDonation = this.canManageDonations;
  readonly canManageDonationRequests = this.canManageDonations;
  readonly canVerifyPickup = this.canManageDonations;

  // NGO permissions
  readonly canBrowseDonations = computed(() =>
    canAccessNgoFeatures(this.session.account())
  );

  readonly canViewDonationDetails = computed(() =>
    this.canManageDonations() || this.canBrowseDonations()
  );

  readonly canRequestDonation = this.canBrowseDonations;
  readonly canCancelDonationRequest = this.canBrowseDonations;
  readonly canViewApprovedRequests = this.canBrowseDonations;
  readonly canManageDistribution = this.canBrowseDonations;

  // Admin permissions
  readonly canReviewApplications = computed(() =>
    canAccessAdminFeatures(this.session.account())
  );

  readonly canReviewDocuments = this.canReviewApplications;
  readonly canApproveApplication = this.canReviewApplications;
  readonly canRejectApplication = this.canReviewApplications;
  readonly canViewVerificationHistory = this.canReviewApplications;

  // Organization application permissions
  readonly canViewOwnApplication = computed(() =>
    canViewApplication(this.session.account())
  );

  readonly canStartNewApplication = computed(() =>
    canStartApplication(this.session.account())
  );

  readonly canUploadApplicationDocuments = computed(() =>
    canEditApplication(this.session.account())
  );

  readonly canSubmitApplication = computed(() =>
    canEditApplication(this.session.account()) &&
    this.session.account()?.applicationStatus === 'draft'
  );

  readonly canResubmitApplication = computed(() =>
    canEditApplication(this.session.account()) &&
    this.session.account()?.applicationStatus === 'rejected'
  );
}
