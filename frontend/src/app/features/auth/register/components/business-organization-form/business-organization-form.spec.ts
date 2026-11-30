import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';

import { BusinessOrganizationForm } from './business-organization-form';

describe('BusinessOrganizationForm', () => {
  let fixture: ComponentFixture<BusinessOrganizationForm>;

  function createForm(): FormGroup {
    return new FormGroup({
      businessName: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(180)],
      }),
      registrationNumber: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(100)],
      }),
      businessType: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      registeredAddress: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      city: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(120)],
      }),
      pickupLocation: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      contactEmail: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email],
      }),
      contactPhone: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.maxLength(25),
          Validators.pattern(/^(?=(?:\D*\d){7,15}\D*$)\+?[0-9\s().-]{7,25}$/),
        ],
      }),
      representativeDesignation: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(100)],
      }),
    });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BusinessOrganizationForm],
    }).compileComponents();

    fixture = TestBed.createComponent(BusinessOrganizationForm);
    fixture.componentRef.setInput('form', createForm());
    fixture.componentRef.setInput('resumeRepresentativeName', new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }));
    fixture.detectChanges();
  });

  it('emits back and validate requests to the parent', () => {
    const back = vi.fn();
    const validate = vi.fn();
    fixture.componentInstance.backRequested.subscribe(back);
    fixture.componentInstance.validateRequested.subscribe(validate);

    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('button.secondary-action')?.click();
    page.querySelector<HTMLButtonElement>('button.primary-action')?.click();

    expect(back).toHaveBeenCalledOnce();
    expect(validate).toHaveBeenCalledOnce();
  });

  it('shows an accessible phone error and hides Back while resuming', () => {
    const phone = fixture.componentInstance.form().controls.contactPhone;
    phone.setValue('abc');
    phone.markAsTouched();
    fixture.componentRef.setInput('showResumeRepresentativeName', true);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const input = page.querySelector('#businessContactPhone');

    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(input?.getAttribute('aria-describedby')).toBe('business-contact-phone-error');
    expect(page.querySelector('#business-contact-phone-error')?.textContent)
      .toContain('7–15 digits');
    expect(page.querySelector('#resumeRepresentativeName')).toBeTruthy();
    expect(page.querySelector('button.secondary-action')).toBeNull();
  });
});
