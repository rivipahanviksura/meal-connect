import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Sidebar } from './sidebar';
import type { NavigationAccount } from '../../../core/models/navigation-account';

describe('Sidebar – MEAL-71', () => {
  let fixture: ComponentFixture<Sidebar>;

  const restaurant: NavigationAccount = {
    userId: 1,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 10,
    organizationType: 'restaurant',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  const ngo: NavigationAccount = {
    userId: 2,
    role: 'ngo_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 20,
    organizationType: 'ngo',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Sidebar);
  });

  function setAccount(account: NavigationAccount | null): HTMLElement {
    fixture.componentRef.setInput('account', account);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function navText(element: HTMLElement): string {
    return element.querySelector('nav')?.textContent ?? '';
  }

  it('creates the component', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('hides the sidebar for anonymous users', () => {
    const element = setAccount(null);
    expect(element.querySelector('aside')).toBeNull();
  });

  it('hides navigation for inactive accounts', () => {
    const element = setAccount({
      ...restaurant,
      isActive: false,
    });

    expect(element.querySelector('aside')).toBeNull();
  });

  it('shows verified Restaurant navigation', () => {
    const text = navText(setAccount(restaurant));

    expect(text).toContain('Restaurant Dashboard');
    expect(text).toContain('Create Donation');
    expect(text).toContain('Pickup Verification / Handover');
    expect(text).not.toContain('NGO Dashboard');
    expect(text).not.toContain('Admin Dashboard');
  });

  it('shows verified NGO navigation', () => {
    const text = navText(setAccount(ngo));

    expect(text).toContain('NGO Dashboard');
    expect(text).toContain('Browse Donations');
    expect(text).toContain('Approved Requests / Pickup PINs');
    expect(text).toContain('Distribution Records');
    expect(text).not.toContain('Create Donation');
    expect(text).not.toContain('Admin Dashboard');
  });

  it('shows Admin navigation without an organization membership', () => {
    const text = navText(
      setAccount({
        userId: 3,
        role: 'admin',
        isActive: true,
      }),
    );

    expect(text).toContain('Admin Dashboard');
    expect(text).toContain('Organizations');
    expect(text).toContain('User Accounts');
    expect(text).toContain('Donations');
    expect(text).toContain('Donation Requests');
    expect(text).not.toContain('Pending Organization Applications');
    expect(text).not.toContain('Verification Document Review');
    expect(text).not.toContain('Create Donation');
  });

  it('renders distinct Admin dashboard links with the correct query parameters', () => {
    const element = setAccount({ userId: 3, role: 'admin', isActive: true });
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/dashboard',
      '/admin/dashboard?tab=organizations',
      '/admin/dashboard?tab=accounts',
      '/admin/dashboard?tab=donations',
      '/admin/dashboard?tab=requests',
    ]);
  });

  it('does not grant Admin navigation to inactive admins', () => {
    const element = setAccount({
      userId: 3,
      role: 'admin',
      isActive: false,
    });

    expect(element.querySelector('aside')).toBeNull();
  });

  it.each(['draft', 'rejected'] as const)(
    'shows editable applicant navigation for %s',
    (status) => {
      const text = navText(
        setAccount({
          ...restaurant,
          membershipStatus: 'invited',
          membershipActive: false,
          verificationStatus: status,
          applicationStatus: status,
          canAccessOrganizationFeatures: false,
        }),
      );

      expect(text).toContain('Organization Profile');
      expect(text).toContain('Verification Status');
      expect(text).toContain('Documents / Resubmission');
      expect(text).not.toContain('Create Donation');
    },
  );

  it('shows restricted navigation for pending applicants', () => {
    const text = navText(
      setAccount({
        ...ngo,
        membershipStatus: 'invited',
        membershipActive: false,
        verificationStatus: 'pending',
        applicationStatus: 'pending_verification',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Organization Profile');
    expect(text).toContain('Verification Status');
    expect(text).not.toContain('Browse Donations');
    expect(text).not.toContain('Documents / Resubmission');
  });

  it('shows read-only applicant navigation for suspended organization owners', () => {
    const text = navText(
      setAccount({
        ...restaurant,
        verificationStatus: 'suspended',
        applicationStatus: 'suspended',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Organization Profile');
    expect(text).toContain('Verification Status');
    expect(text).not.toContain('Create Donation');
    expect(text).not.toContain('Restaurant Dashboard');
    expect(text).not.toContain('Documents / Resubmission');
  });

  it('does not show protected links without active membership', () => {
    const text = navText(
      setAccount({
        ...restaurant,
        membershipActive: false,
      }),
    );

    expect(text).not.toContain('Create Donation');
    expect(text).not.toContain('Pickup Verification / Handover');
  });

  it('does not show protected links without an organization ID', () => {
    const text = navText(
      setAccount({
        ...ngo,
        organizationId: undefined,
      }),
    );

    expect(text).not.toContain('Browse Donations');
    expect(text).not.toContain('Distribution Records');
  });

  it('fails closed when verification and application statuses are missing', () => {
    const element = setAccount({
      ...restaurant,
      verificationStatus: undefined,
      applicationStatus: undefined,
      canAccessOrganizationFeatures: false,
    });

    expect(element.querySelector('aside')).toBeNull();
  });

  it('updates navigation when verification becomes approved', () => {
    let text = navText(
      setAccount({
        ...ngo,
        membershipStatus: 'invited',
        membershipActive: false,
        verificationStatus: 'pending',
        applicationStatus: 'pending_verification',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Verification Status');
    expect(text).not.toContain('Browse Donations');

    text = navText(setAccount(ngo));

    expect(text).toContain('Browse Donations');
  });

  it('removes protected navigation after membership is deactivated', () => {
    let text = navText(setAccount(restaurant));
    expect(text).toContain('Create Donation');

    text = navText(
      setAccount({
        ...restaurant,
        membershipActive: false,
      }),
    );

    expect(text).not.toContain('Create Donation');
  });

  it('renders accessible navigation links', () => {
    const element = setAccount(restaurant);

    expect(element.querySelector('nav[aria-label="Account navigation"]')).not.toBeNull();

    const links = element.querySelectorAll<HTMLAnchorElement>('nav a');

    expect(links.length).toBeGreaterThan(0);

    links.forEach((link) => {
      expect(link.getAttribute('href')).toBeTruthy();
    });
  });

  it('hides protected links when backend permission is false', () => {
    const text = navText(
      setAccount({
        ...restaurant,
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).not.toContain('Restaurant Dashboard');
    expect(text).not.toContain('Create Donation');
  });

  it('hides protected links when backend permission is missing', () => {
    const text = navText(
      setAccount({
        ...ngo,
        canAccessOrganizationFeatures: undefined,
      }),
    );

    expect(text).not.toContain('NGO Dashboard');
    expect(text).not.toContain('Browse Donations');
  });

  it('hides application management links from non-owner members', () => {
    const text = navText(
      setAccount({
        ...restaurant,
        membershipRole: 'staff',
      }),
    );

    expect(text).toContain('Restaurant Dashboard');
    expect(text).not.toContain('Organization Profile');
    expect(text).not.toContain('Verification Status');
    expect(text).not.toContain('Documents / Resubmission');
  });

  it('hides navigation for removed memberships', () => {
    const element = setAccount({
      ...restaurant,
      membershipStatus: 'removed',
      membershipActive: false,
      canAccessOrganizationFeatures: false,
    });

    expect(element.querySelector('aside')).toBeNull();
  });

  it('shows start application navigation for eligible new applicants', () => {
    const text = navText(
      setAccount({
        userId: 4,
        role: 'business_staff',
        isActive: true,
        accountStatus: 'active',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Start Organization Application');
    expect(text).not.toContain('Create Donation');
  });

  it('removes editable application links after submission', () => {
    let text = navText(
      setAccount({
        ...restaurant,
        membershipStatus: 'invited',
        membershipActive: false,
        verificationStatus: 'draft',
        applicationStatus: 'draft',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Documents / Resubmission');

    text = navText(
      setAccount({
        ...restaurant,
        membershipStatus: 'invited',
        membershipActive: false,
        verificationStatus: 'pending',
        applicationStatus: 'pending_verification',
        canAccessOrganizationFeatures: false,
      }),
    );

    expect(text).toContain('Verification Status');
    expect(text).not.toContain('Documents / Resubmission');
    expect(text).not.toContain('Create Donation');
  });
});
