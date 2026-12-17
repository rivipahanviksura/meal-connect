import type {
  RestaurantDashboardResponse,
  RestaurantDonationListResponse,
} from './restaurant-dashboard.model';

import {
  DONATION_STATUS_LABELS,
  type DonationStatusFilter,
} from './donation-status-filter';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

function count(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0;
}

function text(value: unknown): value is string {
  return typeof value === 'string' &&
    value.trim().length > 0;
}

function timestamp(value: unknown): boolean {
  return typeof value === 'string' &&
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) &&
    Number.isFinite(Date.parse(value));
}

function quantity(value: unknown): number {
  if (typeof value !== 'number' &&
      typeof value !== 'string') {
    return NaN;
  }

  if (typeof value === 'string' &&
      !/^\d+(\.\d+)?$/.test(value)) {
    return NaN;
  }

  return Number(value);
}

export function validDashboardResponse(
  value: unknown,
): value is RestaurantDashboardResponse {
  if (!record(value) || !record(value['data'])) {
    return false;
  }

  const data = value['data'];

  if (!count(data['total'])) {
    return false;
  }

  let sum = 0;

  for (const status of Object.keys(DONATION_STATUS_LABELS)) {
    const amount = data[status];

    if (!count(amount)) {
      return false;
    }

    sum += amount;
  }

  return Number.isSafeInteger(sum) && sum === data['total'];
}

export function validDonationListResponse(
  value: unknown,
  organizationId: number,
  page: number,
  pageSize: number,
  status: DonationStatusFilter,
): value is RestaurantDonationListResponse {
  if (
    !record(value) ||
    !Array.isArray(value['data']) ||
    !record(value['pagination'])
  ) {
    return false;
  }

  const pagination = value['pagination'];

  if (
    pagination['page'] !== page ||
    pagination['page_size'] !== pageSize ||
    !count(pagination['total_items']) ||
    !count(pagination['total_pages']) ||
    pagination['total_pages'] !==
      Math.ceil(pagination['total_items'] / pageSize) ||
    value['data'].length > pageSize ||
    value['data'].length > pagination['total_items']
  ) {
    return false;
  }

  const seen = new Set<number>();

  for (const item of value['data']) {
    if (!record(item)) {
      return false;
    }

    const id = item['donation_id'];
    const itemStatus = item['status'];
    const total = quantity(item['total_quantity']);
    const allocated = quantity(item['allocated_quantity']);

    if (
      !count(id) ||
      id === 0 ||
      seen.has(id) ||
      item['organization_id'] !== organizationId ||
      !text(item['title']) ||
      !text(item['category']) ||
      !text(item['quantity_unit']) ||
      typeof itemStatus !== 'string' ||
      !Object.prototype.hasOwnProperty.call(
        DONATION_STATUS_LABELS, itemStatus
      ) ||
      (status !== 'all' && itemStatus !== status) ||
      !Number.isFinite(total) ||
      !Number.isFinite(allocated) ||
      total <= 0 ||
      allocated < 0 ||
      allocated > total ||
      !timestamp(item['pickup_deadline']) ||
      !timestamp(item['created_at']) ||
      !timestamp(item['updated_at'])
    ) {
      return false;
    }

    seen.add(id);
  }

  return true;
}
