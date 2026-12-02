
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { Api } from './api';

import type {
  AccountContextResponse,
  AccountContextData,
  NavigationAccount,
} from '../models/navigation-account';

function validateAccountContext(
  data: AccountContextData
): void {
  const validId = (value: unknown): boolean =>
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0;

  if (!data || typeof data !== 'object') {
    throw new Error('Missing account context.');
  }

  const valid =
    validId(data.user_id) &&

    ['business_staff', 'ngo_staff', 'admin']
      .includes(data.role) &&

    ['active', 'suspended', 'disabled']
      .includes(data.account_status) &&

    typeof data.is_active === 'boolean' &&

    (
      data.organization_id === null ||
      validId(data.organization_id)
    ) &&

    (
      data.organization_type === null ||
      ['restaurant', 'bakery', 'ngo']
        .includes(data.organization_type)
    ) &&

    (
      data.membership_status === null ||
      ['invited', 'active', 'removed']
        .includes(data.membership_status)
    ) &&

    (
      data.membership_role === null ||
      ['owner', 'manager', 'staff', 'coordinator', 'collector']
        .includes(data.membership_role)
    ) &&

    typeof data.membership_active === 'boolean' &&

    (
      data.verification_status === null ||
      ['pending', 'approved', 'rejected', 'suspended']
        .includes(data.verification_status)
    ) &&

    (
      data.application_status === null ||
      [
        'draft',
        'pending_verification',
        'verified',
        'rejected',
        'suspended',
      ].includes(data.application_status)
    ) &&

    typeof data.can_access_organization_features === 'boolean';

  if (!valid) {
    throw new Error('Invalid account context received.');
  }
}

export function mapAccountContext(
  data: AccountContextData
): NavigationAccount {
  validateAccountContext(data);

  return {

    userId: data.user_id,
    role: data.role,
    isActive:
      data.is_active === true &&
      data.account_status === 'active',

    accountStatus: data.account_status,

    organizationId: data.organization_id ?? undefined,
    organizationType: data.organization_type ?? undefined,

    membershipStatus: data.membership_status ?? undefined,
    membershipRole: data.membership_role ?? undefined,
    membershipActive: data.membership_active === true,

    verificationStatus:
      data.application_status === 'draft'
        ? 'draft'
        : data.verification_status ?? undefined,

    applicationStatus:
      data.application_status ?? undefined,

    canAccessOrganizationFeatures:
      data.is_active === true &&
      data.account_status === 'active' &&
      data.can_access_organization_features === true,
  };
}

@Injectable({
  providedIn: 'root',
})
export class AccountContextApiService {
  private readonly api = inject(Api);

  getAccountContext(
    accessToken: string
  ): Observable<NavigationAccount> {
    return this.api
      .get<AccountContextResponse>(
        'auth/me',
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      )
      .pipe(
        map(({ data }) => mapAccountContext(data))
      );
  }
}
