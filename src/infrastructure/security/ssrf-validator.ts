import dns from 'node:dns/promises';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { invalidRequest } from '../../api/errors/app-error.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'instance-data.ec2.internal'
]);

function isPrivateOrReservedAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return true;
  const parsed = ipaddr.parse(address);
  const range = parsed.range();
  return !['unicast', 'global'].includes(range);
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  return (
    BLOCKED_HOSTNAMES.has(normalized) ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  );
}

async function resolveWithTimeout(hostname: string, timeoutMs: number): Promise<string[]> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      dns.lookup(hostname, { all: true, verbatim: true }).then((addresses) => addresses.map((item) => item.address)),
      new Promise<string[]>((_, reject) => {
        timer = setTimeout(() => reject(new Error('DNS lookup timed out')), timeoutMs);
      })
    ]);
  } catch {
    throw invalidRequest('URL_NOT_ALLOWED', 'The target URL could not be resolved safely.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function parseHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalidRequest('INVALID_URL', 'url must be a valid absolute URL.');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw invalidRequest('URL_NOT_ALLOWED', 'Only http and https URLs are allowed.');
  }
  if (url.username || url.password) {
    throw invalidRequest('URL_NOT_ALLOWED', 'URLs with embedded credentials are not allowed.');
  }
  return url;
}

export async function assertPublicUrl(value: string, dnsTimeoutMs = 3000): Promise<URL> {
  const url = parseHttpUrl(value);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  if (isBlockedHostname(hostname)) {
    throw invalidRequest('URL_NOT_ALLOWED', 'The target URL points to a private or reserved host.');
  }

  const addresses = net.isIP(hostname) ? [hostname] : await resolveWithTimeout(hostname, dnsTimeoutMs);
  if (addresses.length === 0 || addresses.some(isPrivateOrReservedAddress)) {
    throw invalidRequest('URL_NOT_ALLOWED', 'The target URL points to a private or reserved network address.');
  }

  return url;
}

export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}
