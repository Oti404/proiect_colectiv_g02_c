import { ApiError } from '../../core/api/api.types';

export function eventError(err: unknown): string {
  const error = ApiError.from(err);
  switch (error.code) {
    case 'NOT_FOUND':
      return 'This event, dog or owner is unavailable, or you do not have access.';
    case 'FORBIDDEN':
      return 'You do not have permission to perform this action.';
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
    case 'TOKEN_EXPIRED':
      return 'Your session has expired. Please sign in again.';
    case 'NETWORK_ERROR':
      return 'The server cannot be reached. Check your connection and try again.';
    case 'VALIDATION_ERROR':
      return (
        error.fieldErrors.map((field) => `${field.path}: ${field.message}`).join(' ') ||
        'Please check the form fields.'
      );
    case 'CONFLICT':
    case 'BAD_REQUEST':
      return error.message;
    default:
      return 'Could not complete this request. Please try again.';
  }
}
