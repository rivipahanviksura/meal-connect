import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DonationOwnerActionsComponent,
} from './donation-owner-actions.component';

import {
  CancelDonationDialogComponent,
} from '../cancel-donation-dialog/cancel-donation-dialog.component';

import {
  NavigationSessionService,
} from '../../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../../core/services/action-permissions';

import {
  DonationOwnerApiService,
} from '../../services/donation-owner-api.service';

import {
  DonationOwnerListing,
  DonationOwnerResponse,
} from '../../models/donation-owner-actions.model';

describe('DonationOwnerActionsComponent', () => {
  let fixture: ComponentFixture<DonationOwnerActionsComponent>;
  let component: DonationOwnerActionsComponent;
  let donation: DonationOwnerListing;

  const account = signal<{ organizationId: number } | null>({
    organizationId: 10,
  });

  const canManage = signal(true);

  const cancelDonation = vi.fn();

  beforeEach(async () => {
    account.set({ organizationId: 10 });
    canManage.set(true);

    donation = {
      donation_id: 1,
      organization_id: 10,
      title: 'Rice and Curry',
      status: 'available',
      allocated_quantity: '0',
      pickup_deadline: new Date(
        Date.now() + 7200000,
      ).toISOString(),
    };

    cancelDonation.mockReset();

    cancelDonation.mockReturnValue(
      of({
        data: {
          ...donation,
          status: 'cancelled',
        },
      }),
    );

    await TestBed.configureTestingModule({
      imports: [DonationOwnerActionsComponent],

      providers: [
        {
          provide: NavigationSessionService,
          useValue: {
            account,
            accessToken: signal('test-token'),
          },
        },
        {
          provide: ActionPermissionsService,
          useValue: {
            canManageDonations: canManage,
            canEditDonation: canManage,
            canPublishDonation: canManage,
            canCancelDonation: canManage,
          },
        },
        {
          provide: DonationOwnerApiService,
          useValue: {
            cancelDonation,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(
      DonationOwnerActionsComponent,
    );

    component = fixture.componentInstance;

    fixture.componentRef.setInput(
      'donation',
      donation,
    );

    fixture.componentRef.setInput(
      'availability',
      {
        can_edit: true,
        can_cancel: true,
      },
    );

    fixture.detectChanges();

    const dialog = fixture.debugElement.query(
      By.directive(CancelDonationDialogComponent),
    ).componentInstance as CancelDonationDialogComponent;

    vi.spyOn(dialog, 'open').mockImplementation(() => {});
  });

  function getButton(selector: string): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector(selector);
  }

  it('shows both actions for an eligible owner', () => {
    expect(getButton('.edit-button')).not.toBeNull();
    expect(getButton('.cancel-button')).not.toBeNull();
  });

  it('hides actions for another organization', () => {
    account.set({ organizationId: 20 });

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('hides actions without management permission', () => {
    canManage.set(false);

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('hides actions without an authenticated account', () => {
    account.set(null);

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('respects backend action permissions', () => {
    fixture.componentRef.setInput(
      'availability',
      {
        can_edit: true,
        can_cancel: false,
      },
    );

    fixture.detectChanges();

    expect(getButton('.edit-button')).not.toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('hides actions for a cancelled donation', () => {
    fixture.componentRef.setInput(
      'donation',
      {
        ...donation,
        status: 'cancelled',
      },
    );

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('prevents cancellation of an allocated donation', () => {
    fixture.componentRef.setInput(
      'donation',
      {
        ...donation,
        allocated_quantity: '5',
      },
    );

    fixture.detectChanges();

    expect(getButton('.cancel-button')).toBeNull();
  });

  it('emits the correct donation ID when editing', () => {
    const emit = vi.spyOn(
      component.editRequested,
      'emit',
    );

    getButton('.edit-button')!.click();

    expect(emit).toHaveBeenCalledWith(1);
  });

  it('does not cancel when the confirmation opens', () => {
    getButton('.cancel-button')!.click();

    expect(cancelDonation).not.toHaveBeenCalled();
  });

  it('does not cancel after dismissing confirmation', () => {
    component.openCancellation();
    component.dismissCancellation();
    component.confirmCancellation();

    expect(cancelDonation).not.toHaveBeenCalled();
  });

  it('rejects cancellation without opening confirmation', () => {
    component.confirmCancellation();

    expect(cancelDonation).not.toHaveBeenCalled();
  });

  it('calls the API after explicit confirmation', () => {
    component.openCancellation();
    component.confirmCancellation();

    expect(cancelDonation).toHaveBeenCalledTimes(1);
    expect(cancelDonation).toHaveBeenCalledWith(1);
  });

  it('hides actions after successful cancellation', () => {
    component.openCancellation();
    component.confirmCancellation();

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();

    expect(component.successMessage()).toBe(
      'Donation cancelled successfully.',
    );
  });

  it('prevents duplicate cancellation requests', () => {
    const pending = new Subject<DonationOwnerResponse>();

    cancelDonation.mockReturnValue(pending);

    component.openCancellation();
    component.confirmCancellation();

    component.openCancellation();
    component.confirmCancellation();

    expect(cancelDonation).toHaveBeenCalledTimes(1);

    pending.complete();
  });

  it('prevents cancellation if ownership changes', () => {
    component.openCancellation();

    account.set({ organizationId: 99 });

    component.confirmCancellation();

    expect(cancelDonation).not.toHaveBeenCalled();
  });

  it('prevents cancellation after the deadline', () => {
    fixture.componentRef.setInput(
      'donation',
      {
        ...donation,
        pickup_deadline: new Date(
          Date.now() - 60000,
        ).toISOString(),
      },
    );

    fixture.detectChanges();

    component.openCancellation();
    component.confirmCancellation();

    expect(cancelDonation).not.toHaveBeenCalled();
  });

  it('handles cancellation conflicts', () => {
    cancelDonation.mockReturnValue(
      throwError(() => ({ status: 409 })),
    );

    component.openCancellation();
    component.confirmCancellation();

    expect(component.errorMessage()).toContain(
      'can no longer be cancelled',
    );

    expect(component.isSubmitting()).toBe(false);
  });

  // MEAL-136: Automatic deadline expiry tests

  function setPickupDeadline(
    millisecondsFromNow: number,
    status = 'available',
  ): void {
    fixture.componentRef.setInput(
      'donation',
      {
        ...donation,
        status,
        pickup_deadline: new Date(
          Date.now() + millisecondsFromNow,
        ).toISOString(),
      },
    );

    fixture.detectChanges();
  }

  it('shows actions before the pickup deadline', () => {
    setPickupDeadline(60000);

    expect(getButton('.edit-button')).not.toBeNull();
    expect(getButton('.cancel-button')).not.toBeNull();
  });

  it('hides actions when the pickup deadline has already passed', () => {
    setPickupDeadline(-1000);

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('automatically hides actions when the pickup deadline expires', () => {
    vi.useFakeTimers();

    try {
      setPickupDeadline(5000);

      expect(getButton('.edit-button')).not.toBeNull();
      expect(getButton('.cancel-button')).not.toBeNull();

      vi.advanceTimersByTime(4999);
      fixture.detectChanges();

      expect(getButton('.edit-button')).not.toBeNull();
      expect(getButton('.cancel-button')).not.toBeNull();

      vi.advanceTimersByTime(1);
      fixture.detectChanges();

      expect(getButton('.edit-button')).toBeNull();
      expect(getButton('.cancel-button')).toBeNull();
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('hides actions when the pickup deadline is invalid', () => {
    fixture.componentRef.setInput(
      'donation',
      {
        ...donation,
        pickup_deadline: 'invalid-date',
      },
    );

    fixture.detectChanges();

    expect(getButton('.edit-button')).toBeNull();
    expect(getButton('.cancel-button')).toBeNull();
  });

  it('preserves draft permissions when the deadline has passed', () => {
    setPickupDeadline(-1000, 'draft');

    expect(getButton('.edit-button')).not.toBeNull();
    expect(getButton('.cancel-button')).not.toBeNull();
  });

  it('reschedules expiry monitoring when the deadline changes', () => {
    vi.useFakeTimers();

    try {
      setPickupDeadline(5000);

      vi.advanceTimersByTime(2000);

      setPickupDeadline(10000);

      vi.advanceTimersByTime(3000);
      fixture.detectChanges();

      expect(getButton('.edit-button')).not.toBeNull();
      expect(getButton('.cancel-button')).not.toBeNull();

      vi.advanceTimersByTime(7000);
      fixture.detectChanges();

      expect(getButton('.edit-button')).toBeNull();
      expect(getButton('.cancel-button')).toBeNull();
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('clears the deadline timer when the component is destroyed', () => {
    vi.useFakeTimers();

    const clearTimer = vi.spyOn(globalThis, 'clearTimeout');

    try {
      setPickupDeadline(60000);

      expect(vi.getTimerCount()).toBeGreaterThan(0);

      clearTimer.mockClear();

      fixture.destroy();

      expect(clearTimer).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      clearTimer.mockRestore();
      vi.useRealTimers();
    }
  });

  it('prevents cancellation when the deadline expires during confirmation', () => {
    vi.useFakeTimers();

    try {
      setPickupDeadline(5000);

      component.openCancellation();

      expect(cancelDonation).not.toHaveBeenCalled();

      vi.advanceTimersByTime(5000);
      fixture.detectChanges();

      component.confirmCancellation();

      expect(cancelDonation).not.toHaveBeenCalled();
      expect(getButton('.edit-button')).toBeNull();
      expect(getButton('.cancel-button')).toBeNull();
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });
});
