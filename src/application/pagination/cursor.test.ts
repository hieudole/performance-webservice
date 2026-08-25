import { describe, expect, it } from 'vitest';
import { ObjectId } from 'mongodb';
import { decodeCursor, encodeCursor } from './cursor.js';

describe('pagination cursor', () => {
  it('round-trips the sort key', () => {
    const value = { createdAt: new Date('2026-01-01T00:00:00.000Z'), id: new ObjectId() };
    const decoded = decodeCursor(encodeCursor(value));
    expect(decoded?.createdAt.toISOString()).toBe(value.createdAt.toISOString());
    expect(decoded?.id.toHexString()).toBe(value.id.toHexString());
  });

  it('rejects malformed cursors', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow('cursor must be a valid pagination cursor');
  });
});
