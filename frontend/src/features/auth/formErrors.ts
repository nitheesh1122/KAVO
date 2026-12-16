import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiError } from '../../lib/api';

/**
 * Maps an API failure onto the form: field-level validation messages go to
 * their inputs; anything else becomes the form-level message returned here.
 */
export function applyApiError<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (err instanceof ApiError) {
    if (err.code === 'VALIDATION_FAILED' && err.fields.length > 0) {
      let unmatched = false;
      for (const field of err.fields) {
        const name = fields.find((f) => f === field.path);
        if (name) setError(name, { type: 'server', message: field.message });
        else unmatched = true;
      }
      return unmatched ? err.message : null;
    }
    return err.message;
  }
  return 'Something went wrong — please try again';
}
