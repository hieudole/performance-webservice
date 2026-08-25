import { describe, expect, it } from 'vitest';
import { assertPublicUrl, parseHttpUrl } from './ssrf-validator.js';

describe('SSRF URL validation', () => {
  it('accepts only http and https schemes', () => {
    expect(parseHttpUrl('https://example.com/path').protocol).toBe('https:');
    expect(() => parseHttpUrl('file:///etc/passwd')).toThrow('Only http and https URLs are allowed');
  });

  it('rejects loopback and private literal addresses without DNS', async () => {
    await expect(assertPublicUrl('http://127.0.0.1')).rejects.toThrow('private or reserved');
    await expect(assertPublicUrl('http://10.0.0.1')).rejects.toThrow('private or reserved');
    await expect(assertPublicUrl('http://[::1]')).rejects.toThrow('private or reserved');
  });

  it('rejects localhost hostnames', async () => {
    await expect(assertPublicUrl('http://localhost')).rejects.toThrow('private or reserved');
  });
});
