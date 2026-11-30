import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';

import { NgoOrganizationForm } from './ngo-organization-form';

describe('NgoOrganizationForm', () => {
  let fixture: ComponentFixture<NgoOrganizationForm>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NgoOrganizationForm],
    }).compileComponents();

    fixture = TestBed.createComponent(NgoOrganizationForm);
    fixture.componentRef.setInput('form', new FormGroup({
      ngoName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      registrationNumber: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      registrationAuthority: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      registrationDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      registeredAddress: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      city: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      operatingArea: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      contactEmail: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
      contactPhone: new FormControl('', { nonNullable: true }),
      representativeDesignation: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      distributionArea: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      operationalCapability: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    }));
    fixture.componentRef.setInput('resumeRepresentativeName', new FormControl('', { nonNullable: true }));
    fixture.detectChanges();
  });

  it('asks the parent to validate and shows the required NGO name error', () => {
    const validate = vi.fn();
    fixture.componentInstance.validateRequested.subscribe(validate);

    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('button.primary-action')?.click();
    expect(validate).toHaveBeenCalledOnce();

    fixture.componentInstance.form().controls.ngoName.markAsTouched();
    fixture.detectChanges();

    expect(page.querySelector('#ngo-name-error')?.textContent?.trim())
      .toBe('Enter a registered NGO name (up to 180 characters).');
    expect(page.querySelector('#ngoName')?.getAttribute('aria-invalid')).toBe('true');
  });
});
