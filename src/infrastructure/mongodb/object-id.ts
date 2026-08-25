import { ObjectId } from 'mongodb';
import { invalidRequest } from '../../api/errors/app-error.js';

export function parseObjectId(value: string, fieldName: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw invalidRequest('INVALID_ID', `${fieldName} must be a valid MongoDB ObjectId.`);
  }
  return new ObjectId(value);
}
