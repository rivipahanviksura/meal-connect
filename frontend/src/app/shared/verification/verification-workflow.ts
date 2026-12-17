function responseData(
  response: unknown
): Record<string, unknown> | null {
  if (
    typeof response !== 'object' ||
    response === null ||
    !('data' in response)
  ) {
    return null;
  }

  const data = response.data;

  return typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data)
    ? data as Record<string, unknown>
    : null;
}

export function isConfirmedDocumentUpload(
  response: unknown,
  documentType: string,
  file: File
): boolean {
  const data = responseData(response);

  if (!data) {
    return false;
  }

  const documentId = data['document_id'];

  return typeof documentId === 'number' &&
    Number.isSafeInteger(documentId) &&
    documentId > 0 &&
    data['document_type'] === documentType &&
    data['content_type'] === file.type &&
    data['file_size_bytes'] === file.size;
}

export function isConfirmedApplicationSubmission(
  response: unknown,
  applicationId: number,
  organizationId: number
): boolean {
  const data = responseData(response);

  return data !== null &&
    data['application_id'] === applicationId &&
    data['organization_id'] === organizationId &&
    data['status'] === 'pending_verification';
}

const allowedExtensions: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png']
};

export type VerificationFileError =
  | 'size'
  | 'type'
  | 'extension';

export function validateVerificationFile(
  file: File
): VerificationFileError | null {
  if (
    file.size === 0 ||
    file.size > 5 * 1024 * 1024
  ) {
    return 'size';
  }

  if (!Object.prototype.hasOwnProperty.call(
    allowedExtensions,
    file.type
  )) {
    return 'type';
  }

  if (!allowedExtensions[file.type].some(
    extension => file.name.toLowerCase().endsWith(extension)
  )) {
    return 'extension';
  }

  return null;
}

export function confirmVerificationResubmission(): boolean {
  return window.confirm(
    'Submit your corrected application for verification?'
  );
}
