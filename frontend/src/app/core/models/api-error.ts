/**
 * Canonical DEC-02 API error structure.
 *
 * Every API error uses `error.code`, `error.message` and
 * `error.fields` (an array of `{ field, message, code }`).
 */
export interface ApiFieldError {
  field: string;
  message: string;
  code: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    fields: ApiFieldError[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseApiError(body: unknown): ApiErrorResponse | null {
  if (!isRecord(body) || !isRecord(body['error'])) {
    return null;
  }

  const error = body['error'];
  const code = error['code'];
  const message = error['message'];
  const fields = error['fields'];

  if (typeof code !== 'string' || typeof message !== 'string' || !Array.isArray(fields)) {
    return null;
  }

  const validFields: ApiFieldError[] = fields.filter(
    (field: unknown): field is ApiFieldError =>
      isRecord(field) &&
      typeof field['field'] === 'string' &&
      typeof field['message'] === 'string' &&
      typeof field['code'] === 'string',
  );

  return {
    error: {
      code,
      message,
      fields: validFields,
    },
  };
}

/**
 * Extracts a safe, displayable message from an HTTP error body.
 * Falls back to `fallback` when the body is not a DEC-02 error.
 */
export function apiErrorMessage(body: unknown, fallback: string): string {
  if (!isRecord(body)) {
    return fallback;
  }

  const message = parseApiError(body)?.error.message.trim();

  return message ? message : fallback;
}

export function httpStatus(response: unknown): number | null {
  const status = isRecord(response) ? response['status'] : undefined;

  return typeof status === 'number' ? status : null;
}
