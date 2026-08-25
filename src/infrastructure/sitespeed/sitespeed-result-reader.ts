import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { assertPublicUrl, isHttpUrl } from '../security/ssrf-validator.js';

export interface SitespeedResultDocument {
  filePath: string;
  value: unknown;
  type?: string;
  iteration?: number;
}

export interface SitespeedResultReaderOptions {
  dnsTimeoutMs: number;
}

export class SitespeedResultReader {
  constructor(private readonly options: SitespeedResultReaderOptions) {}

  async read(outputDirectory: string): Promise<SitespeedResultDocument[]> {
    const files = await this.findJsonFiles(outputDirectory);
    const documents: SitespeedResultDocument[] = [];
    for (const filePath of files) {
      try {
        const value = JSON.parse(await readFile(filePath, 'utf8')) as unknown;
        await this.validateNavigationUrls(value);
        const fileName = path.basename(filePath);
        const iterationMatch = fileName.match(/-(\d+)\.json$/i);
        documents.push({
          filePath,
          value,
          type: fileName.replace(/-\d+(?=\.json$)/i, '').replace(/\.json$/i, ''),
          ...(iterationMatch ? { iteration: Number(iterationMatch[1]) } : {})
        });
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
    }
    return documents;
  }

  private async findJsonFiles(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    const files: string[] = [];
    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        files.push(...await this.findJsonFiles(filePath));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        files.push(filePath);
      }
    }
    return files;
  }

  private async validateNavigationUrls(value: unknown): Promise<void> {
    const urls = new Set<string>();
    const visit = (current: unknown, key?: string): void => {
      if (typeof current === 'string' && key && /(?:^|_)(?:url|uri|location|redirects?|final(?:url)?)(?:url|uri)?$/i.test(key) && isHttpUrl(current)) {
        urls.add(current);
        return;
      }
      if (Array.isArray(current)) {
        for (const item of current) visit(item, key);
        return;
      }
      if (current && typeof current === 'object') {
        for (const [childKey, childValue] of Object.entries(current)) visit(childValue, childKey);
      }
    };
    visit(value);
    for (const url of urls) await assertPublicUrl(url, this.options.dnsTimeoutMs);
  }
}
