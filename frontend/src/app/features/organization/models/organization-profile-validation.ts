import {
  APPLICATION_STATUS_LABELS,
  VERIFICATION_DOCUMENT_TYPES,
  ALLOWED_VERIFICATION_DOCUMENT_TYPES,
  MAX_VERIFICATION_DOCUMENT_BYTES
} from './organization-profile';

import type {
  MyApplicationsResponse
} from './organization-profile';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

function isId(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' &&
    value.trim().length > 0;
}

function isOptionalText(value: unknown): boolean {
  return value === undefined ||
    value === null ||
    typeof value === 'string';
}

function isDocument(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return isId(value['document_id']) &&
    VERIFICATION_DOCUMENT_TYPES.some(
      type => type.value === value['document_type']
    ) &&
    isText(value['original_filename']) &&
    typeof value['content_type'] === 'string' &&
    ALLOWED_VERIFICATION_DOCUMENT_TYPES.includes(
      value['content_type']
    ) &&
    isId(value['file_size_bytes']) &&
    value['file_size_bytes'] <= MAX_VERIFICATION_DOCUMENT_BYTES;
}

function isOrganizationDetails(
  value: unknown,
  readOnly = false
): boolean {
  if (!isRecord(value)) {
    return false;
  }

  const required = [
    'name',
    'contact_email',
    'address_line',
    'city'
  ];

  const optional = [
    'registration_number',
    'contact_phone',
    'district',
    'representative_designation'
  ];

  if (
    !required.every(field => isText(value[field])) ||
    !(
      isText(value['representative_name']) ||
      (readOnly && value['representative_name'] === null)
    ) ||
    !optional.every(field => isOptionalText(value[field]))
  ) {
    return false;
  }

  if (value['organization_type'] === 'business') {
    return (
      value['business_subtype'] === 'restaurant' ||
      value['business_subtype'] === 'bakery'
    ) && isOptionalText(value['pickup_location']);
  }

  if (value['organization_type'] !== 'ngo') {
    return false;
  }

  if (
    !isOptionalText(value['registration_authority']) ||
    !isOptionalText(value['registration_date'])
  ) {
    return false;
  }

  const operational = value['operational_details'];

  return operational === undefined ||
    operational === null ||
    (
      isRecord(operational) &&
      [
        'operating_area',
        'distribution_area',
        'operational_capability'
      ].every(field => isOptionalText(operational[field]))
    );
}

function isApplication(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  const status = value['status'];

  if (
    typeof status !== 'string' ||
    !Object.prototype.hasOwnProperty.call(
      APPLICATION_STATUS_LABELS,
      status
    ) ||
    !isId(value['application_id']) ||
    !isId(value['organization_id']) ||
    !isText(value['name']) ||
    !(
      value['review_note'] === null ||
      typeof value['review_note'] === 'string'
    ) ||
    !Array.isArray(value['documents']) ||
    !value['documents'].every(isDocument)
  ) {
    return false;
  }

  const profileDetails = value['organization_details'];

  if (
    profileDetails !== undefined &&
    profileDetails !== null &&
    (
      !isOrganizationDetails(profileDetails, true) ||
      !isRecord(profileDetails) ||
      profileDetails['name'] !== value['name']
    )
  ) {
    return false;
  }

  const details = value['draft_details'];

  if (details === null) {
    return status !== 'draft';
  }

  return isOrganizationDetails(details) &&
    isRecord(details) &&
    details['name'] === value['name'];
}

export function isOrganizationProfileResponse(
  response: unknown
): response is MyApplicationsResponse {
  if (!isRecord(response)) {
    return false;
  }

  const data = response['data'];
  const pagination = response['pagination'];

  if (
    !Array.isArray(data) ||
    data.length > 1 ||
    !data.every(isApplication) ||
    !isRecord(pagination)
  ) {
    return false;
  }

  return pagination['page'] === 1 &&
    pagination['page_size'] === 20 &&
    pagination['total_items'] === data.length &&
    pagination['total_pages'] === data.length;
}
