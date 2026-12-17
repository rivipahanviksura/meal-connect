import {
  ComponentFixture,
  TestBed
} from '@angular/core/testing';

import { vi } from 'vitest';

import { OrganizationEditForm } from './organization-edit-form';

import type {
  OrganizationDetails
} from '../../models/organization-profile';

describe('MEAL-86 OrganizationEditForm', () => {
  let fixture: ComponentFixture<OrganizationEditForm>;
  let component: OrganizationEditForm;

  const business: OrganizationDetails = {
    organization_type: 'business',
    business_subtype: 'restaurant',
    name: 'Demo Restaurant',
    contact_email: 'demo@example.com',
    address_line: 'Main Street',
    city: 'Colombo',
    representative_name: 'Demo Representative',
    pickup_location: 'Main entrance'
  };

  const ngo: OrganizationDetails = {
    organization_type: 'ngo',
    name: 'Demo NGO',
    contact_email: 'ngo@example.com',
    address_line: 'Main Street',
    city: 'Colombo',
    representative_name: 'NGO Representative',
    operational_details: {
      operating_area: 'Colombo',
      distribution_area: 'Western Province',
      operational_capability: 'Community distribution'
    }
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrganizationEditForm]
    }).compileComponents();
  });

  function render(details = business): void {
    fixture = TestBed.createComponent(OrganizationEditForm);
    fixture.componentRef.setInput('details', details);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('prefills existing organization details', () => {
    render();

    expect(component.form.controls['name'].value)
      .toBe(business.name);

    expect(component.form.controls['contact_email'].value)
      .toBe(business.contact_email);

    expect(component.form.controls['pickup_location'].value)
      .toBe(business.pickup_location);
  });

  it('requires a nonblank organization name', () => {
    render();

    component.form.controls['name'].setValue('   ');

    expect(component.form.invalid).toBe(true);
  });

  it('rejects an invalid contact email', () => {
    render();

    component.form.controls['contact_email'].setValue('invalid');

    expect(component.form.invalid).toBe(true);
  });

  it('enforces the maximum organization name length', () => {
    render();

    component.form.controls['name'].setValue('A'.repeat(181));

    expect(component.form.invalid).toBe(true);
  });

  it('does not emit invalid form data', () => {
    render();

    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.controls['city'].setValue('');
    component.submit();

    expect(saved).not.toHaveBeenCalled();
  });

  it('emits trimmed business details with the original subtype', () => {
    render();

    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.controls['name'].setValue(' Updated Restaurant ');
    component.submit();

    expect(saved).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        name: 'Updated Restaurant',
        organization_type: 'business',
        business_subtype: 'restaurant',
        pickup_location: 'Main entrance'
      })
    );

    expect(saved.mock.calls[0][0])
      .not.toHaveProperty('operational_details');
  });

  it('prefills NGO operational details', () => {
    render(ngo);

    expect(component.form.controls['operating_area'].value)
      .toBe('Colombo');

    expect(component.form.controls['distribution_area'].value)
      .toBe('Western Province');

    expect(component.form.controls['pickup_location'])
      .toBeUndefined();
  });

  it('emits the NGO-specific payload without business fields', () => {
    render(ngo);

    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.controls['operating_area'].setValue('Gampaha');
    component.submit();

    expect(saved).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        organization_type: 'ngo',
        operational_details: {
          operating_area: 'Gampaha',
          distribution_area: 'Western Province',
          operational_capability: 'Community distribution'
        }
      })
    );

    expect(saved.mock.calls[0][0])
      .not.toHaveProperty('business_subtype');
  });


  it.each([
    ['9999-12-31', 'futureDate'],
    ['2025-02-30', 'invalidDate']
  ])('blocks invalid NGO registration date %s', (date, error) => {
    render(ngo);

    const saved = vi.fn();
    component.save.subscribe(saved);

    const control = component.form.controls['registration_date'];

    control.setValue(date);
    component.submit();

    expect(control.hasError(error)).toBe(true);
    expect(saved).not.toHaveBeenCalled();
  });

  it('accepts the current registration date', () => {
    render(ngo);

    const control = component.form.controls['registration_date'];

    control.setValue(component.today);

    expect(control.valid).toBe(true);
  });

  it('blocks another save while saving', () => {
    render();

    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();

    const saved = vi.fn();
    component.save.subscribe(saved);

    component.submit();

    expect(saved).not.toHaveBeenCalled();
  });

  it('emits cancel without emitting save', () => {
    render();

    const cancelled = vi.fn();
    const saved = vi.fn();

    component.cancel.subscribe(cancelled);
    component.save.subscribe(saved);

    const button = fixture.nativeElement.querySelector(
      'button.secondary'
    ) as HTMLButtonElement;

    button.click();

    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(saved).not.toHaveBeenCalled();
  });
});
