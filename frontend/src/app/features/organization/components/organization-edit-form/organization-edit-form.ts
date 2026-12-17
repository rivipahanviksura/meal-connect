import {
  Component,
  OnInit,
  input,
  output
} from '@angular/core';

import {
  FormControl,
  FormRecord,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import type {
  OrganizationDetails
} from '../../models/organization-profile';

import type {
  CreateApplicationRequest
} from '../../../auth/services/registration-api';

interface EditField {
  key: string;
  label: string;
  maxLength: number;
  required?: boolean;
  type?: string;
}

@Component({
  selector: 'app-organization-edit-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './organization-edit-form.html',
  styleUrl: './organization-edit-form.scss'
})
export class OrganizationEditForm implements OnInit {
  readonly details = input.required<OrganizationDetails>();
  readonly saving = input(false);

  readonly save = output<CreateApplicationRequest>();
  readonly cancel = output<void>();

  readonly form = new FormRecord<FormControl<string>>({});

  fields: EditField[] = [];

  ngOnInit(): void {
    const details = this.details();

    this.fields = [
      { key: 'name', label: 'Organization name', maxLength: 180, required: true },
      { key: 'registration_number', label: 'Registration number', maxLength: 100 },
      { key: 'contact_email', label: 'Contact email', maxLength: 255, required: true, type: 'email' },
      { key: 'contact_phone', label: 'Contact phone', maxLength: 25, type: 'tel' },
      { key: 'address_line', label: 'Address', maxLength: 255, required: true },
      { key: 'city', label: 'City', maxLength: 120, required: true },
      { key: 'district', label: 'District', maxLength: 120 },
      { key: 'representative_name', label: 'Representative name', maxLength: 180, required: true },
      { key: 'representative_designation', label: 'Representative designation', maxLength: 100 }
    ];

    if (details.organization_type === 'business') {
      this.fields.push({
        key: 'pickup_location',
        label: 'Pickup location',
        maxLength: 255
      });
    } else {
      this.fields.push(
        { key: 'registration_authority', label: 'Registration authority', maxLength: 180 },
        { key: 'registration_date', label: 'Registration date', maxLength: 10, type: 'date' },
        { key: 'operating_area', label: 'Operating area', maxLength: 255 },
        { key: 'distribution_area', label: 'Distribution area', maxLength: 255 },
        { key: 'operational_capability', label: 'Operational capability', maxLength: 255 }
      );
    }

    const values: Record<string, unknown> = {
      ...details,
      ...details.operational_details
    };

    for (const field of this.fields) {
      const validators = [Validators.maxLength(field.maxLength)];

      if (field.required) {
        validators.push(
          Validators.required,
          Validators.pattern(/\S/)
        );
      }

      if (field.type === 'email') {
        validators.push(Validators.email);
      }

      const value = values[field.key];

      this.form.addControl(
        field.key,
        new FormControl(
          typeof value === 'string' ? value : '',
          { nonNullable: true, validators }
        )
      );
    }
  }

  submit(): void {
    if (this.saving()) {
      return;
    }

    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    const values = this.form.getRawValue();

    const read = (key: string): string =>
      (values[key] ?? '').trim();

    const optional = (key: string): string | undefined =>
      read(key) || undefined;

    const common = {
      name: read('name'),
      registration_number: optional('registration_number'),
      contact_email: read('contact_email'),
      contact_phone: optional('contact_phone'),
      address_line: read('address_line'),
      city: read('city'),
      district: optional('district'),
      representative_name: read('representative_name'),
      representative_designation: optional('representative_designation')
    };

    const details = this.details();

    if (details.organization_type === 'business') {
      if (
        details.business_subtype !== 'restaurant' &&
        details.business_subtype !== 'bakery'
      ) {
        return;
      }

      this.save.emit({
        ...common,
        organization_type: 'business',
        business_subtype: details.business_subtype,
        pickup_location: optional('pickup_location')
      });

      return;
    }

    this.save.emit({
      ...common,
      organization_type: 'ngo',
      registration_authority: optional('registration_authority'),
      registration_date: optional('registration_date'),
      operational_details: {
        operating_area: optional('operating_area'),
        distribution_area: optional('distribution_area'),
        operational_capability: optional('operational_capability')
      }
    });
  }
}
