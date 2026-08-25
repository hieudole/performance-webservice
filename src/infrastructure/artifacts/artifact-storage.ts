import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { ArtifactMetadata, ArtifactType } from '../../domain/result.js';

export interface ArtifactStorage {
  store(taskId: string, resultId: string, outputDirectory: string): Promise<ArtifactMetadata[]>;
}

export class ArtifactStorageError extends Error {
  public readonly code = 'ARTIFACT_STORAGE_FAILED';

  constructor(message: string) {
    super(message);
    this.name = 'ArtifactStorageError';
  }
}

export class LocalArtifactStorage implements ArtifactStorage {
  constructor(private readonly rootDirectory: string) {}

  async store(taskId: string, resultId: string, outputDirectory: string): Promise<ArtifactMetadata[]> {
    const files = await this.findFiles(outputDirectory);
    const artifacts: ArtifactMetadata[] = [];
    for (const filePath of files) {
      const type = this.getArtifactType(filePath, outputDirectory);
      if (!type) continue;

      const relativePath = path.relative(outputDirectory, filePath);
      if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        throw new ArtifactStorageError('The artifact path is outside the result output directory.');
      }
      const storageKey = path.posix.join(
        'tasks',
        this.safeSegment(taskId),
        'results',
        this.safeSegment(resultId),
        relativePath.split(path.sep).join('/')
      );
      const destination = path.resolve(this.rootDirectory, ...storageKey.split('/'));
      const resolvedRoot = path.resolve(this.rootDirectory);
      if (destination !== resolvedRoot && !destination.startsWith(`${resolvedRoot}${path.sep}`)) {
        throw new ArtifactStorageError('The artifact destination is outside the storage directory.');
      }

      try {
        await mkdir(path.dirname(destination), { recursive: true });
        await copyFile(filePath, destination);
        const details = await stat(filePath);
        artifacts.push({
          type,
          contentType: contentTypeFor(filePath, type),
          size: details.size,
          storageKey,
          ...this.getIteration(filePath)
        });
      } catch (error) {
        throw new ArtifactStorageError(error instanceof Error ? error.message : 'Could not store artifact.');
      }
    }
    return artifacts;
  }

  private async findFiles(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    const files: string[] = [];
    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) files.push(...await this.findFiles(filePath));
      else if (entry.isFile()) files.push(filePath);
    }
    return files;
  }

  private getArtifactType(filePath: string, outputDirectory: string): ArtifactType | undefined {
    const normalizedPath = path.relative(outputDirectory, filePath).replaceAll('\\', '/').toLowerCase();
    const fileName = path.basename(normalizedPath);
    if (fileName.endsWith('.har') || fileName.endsWith('.har.gz') || fileName === 'browsertime.har') return 'har';
    if (normalizedPath.includes('/screenshots/') || normalizedPath.includes('/screenshot/') || /(?:screenshot|screen|afterpagecompletecheck)/i.test(fileName)) {
      if (/\.(?:png|jpe?g|webp)$/i.test(fileName)) return 'screenshot';
    }
    if (/^(?:browsertime|pagexray|thirdparty)\..+\.json$/i.test(fileName) || /^(?:browsertime|pagexray|thirdparty)\.json$/i.test(fileName)) {
      return 'raw';
    }
    return undefined;
  }

  private getIteration(filePath: string): { iteration?: number } {
    const normalizedPath = filePath.replaceAll('\\', '/');
    const match = normalizedPath.match(/(?:^|\/)(?:screenshots?|iteration|runs?)\/(\d+)(?:\/|$)/i);
    return match ? { iteration: Number(match[1]) } : {};
  }

  private safeSegment(value: string): string {
    return value.replace(/[^a-zA-Z0-9._-]/g, '_');
  }
}

function contentTypeFor(filePath: string, type: ArtifactType): string {
  const fileName = path.basename(filePath).toLowerCase();
  if (type === 'har') return fileName.endsWith('.gz') ? 'application/gzip' : 'application/json';
  if (type === 'raw') return 'application/json';
  if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) return 'image/jpeg';
  if (fileName.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}
