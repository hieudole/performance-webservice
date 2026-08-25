import { invalidRequest } from '../../api/errors/app-error.js';
import { ObjectId } from 'mongodb';

export interface CursorValue {
  createdAt: Date;
  id: ObjectId;
}

export function encodeCursor(value: CursorValue): string {
  return Buffer.from(JSON.stringify({ createdAt: value.createdAt.toISOString(), id: value.id.toHexString() }), 'utf8')
    .toString('base64url');
}

export function decodeCursor(value: string | undefined): CursorValue | undefined {
  if (!value) return undefined;
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as { createdAt?: string; id?: string };
    if (!decoded.createdAt || !decoded.id || !ObjectId.isValid(decoded.id)) throw new Error('invalid cursor');
    const createdAt = new Date(decoded.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error('invalid cursor');
    return { createdAt, id: new ObjectId(decoded.id) };
  } catch {
    throw invalidRequest('INVALID_CURSOR', 'cursor must be a valid pagination cursor.');
  }
}
