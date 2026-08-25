import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { AppConfig } from '../configuration/configuration.js';
import type {
  ExecutionEnvironment,
  PerformanceMetrics,
  ResultRun,
  RunSummary
} from '../domain/result.js';
import type { TaskConfiguration } from '../domain/task.js';
import type { ResultRepository } from '../infrastructure/mongodb/result.repository.js';
import { LocalArtifactStorage, type ArtifactStorage } from '../infrastructure/artifacts/artifact-storage.js';
import { DefaultSitespeedRunner, type SitespeedRunner } from '../infrastructure/sitespeed/sitespeed-runner.js';
import { SitespeedResultReader, type SitespeedResultDocument } from '../infrastructure/sitespeed/sitespeed-result-reader.js';
import { normalizeSitespeedResults } from '../infrastructure/sitespeed/sitespeed-result-normalizer.js';
import { assertPublicUrl } from '../infrastructure/security/ssrf-validator.js';

const require = createRequire(import.meta.url);

export class ResultProcessor {
  private readonly reader: SitespeedResultReader;

  constructor(
    private readonly repository: ResultRepository,
    private readonly config: Pick<AppConfig, 'resultStoragePath' | 'sitespeedBin' | 'serviceVersion' | 'sitespeedVersion' | 'ssrfDnsTimeoutMs' | 'workerHeartbeatIntervalMs'>,
    private readonly workerId: string,
    private readonly runner: SitespeedRunner = new DefaultSitespeedRunner({ executable: config.sitespeedBin }),
    private readonly artifactStorage: ArtifactStorage = new LocalArtifactStorage(path.resolve(config.resultStoragePath, 'artifacts'))
  ) {
    this.reader = new SitespeedResultReader({ dnsTimeoutMs: config.ssrfDnsTimeoutMs });
  }

  async processNext(): Promise<boolean> {
    const claimed = await this.repository.claimNext(this.workerId, new Date());
    if (!claimed) return false;

    const startedAt = claimed.startedAt?.getTime() ?? Date.now();
    const outputDirectory = path.resolve(this.config.resultStoragePath, claimed._id.toHexString());
    let heartbeatTimer: NodeJS.Timeout | undefined;
    try {
      await mkdir(outputDirectory, { recursive: true });
      heartbeatTimer = setInterval(() => {
        void this.repository.heartbeat(claimed._id, this.workerId, new Date());
      }, this.config.workerHeartbeatIntervalMs);
      await assertPublicUrl(claimed.url, this.config.ssrfDnsTimeoutMs);
      const output = await this.runner.run({
        resultId: claimed._id.toHexString(),
        url: claimed.url,
        configuration: claimed.configuration,
        outputDirectory
      });
      const documents = await this.reader.read(output.outputDirectory);
      if (documents.length === 0) {
        throw new ResultProcessingError('No parseable SiteSpeed result files were produced.');
      }

      const normalized = normalizeSitespeedResults(documents);
      const runs = completeRuns(normalized.runs, claimed.configuration.iterations);
      const runSummary = summarizeRuns(runs, claimed.configuration.iterations);
      const resultState = runSummary.successful === 0
        ? 'failed'
        : runSummary.successful === runSummary.requested ? 'complete' : 'partial';
      const artifacts = await this.artifactStorage.store(
        claimed.taskId.toHexString(),
        claimed._id.toHexString(),
        output.outputDirectory
      );
      const completedAt = new Date();
      const duration = Math.max(0, completedAt.getTime() - startedAt);
      const environment = this.buildEnvironment(claimed.environment, claimed.configuration, documents);
      if (resultState === 'failed') {
        await this.repository.markFailed(
          claimed._id,
          this.workerId,
          completedAt,
          { code: 'RESULT_PARSE_FAILED', message: 'All SiteSpeed iterations failed.' },
          {
            duration,
            summary: normalized.summary,
            statistics: normalized.statistics,
            runs,
            runSummary,
            environment,
            artifacts
          }
        );
      } else {
        await this.repository.markCompleted(
          claimed._id,
          this.workerId,
          completedAt,
          {
            duration,
            summary: normalized.summary,
            statistics: normalized.statistics,
            runs,
            runSummary,
            resultState,
            environment,
            artifacts
          }
        );
      }
    } catch (error) {
      const failedAt = new Date();
      await this.repository.markFailed(claimed._id, this.workerId, failedAt, {
        code: error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'RESULT_PROCESSING_FAILED',
        message: error instanceof Error ? error.message : 'The result could not be processed.'
      });
    } finally {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      await rm(outputDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
    return true;
  }

  private buildEnvironment(
    initial: ExecutionEnvironment,
    configuration: TaskConfiguration,
    documents: SitespeedResultDocument[]
  ): ExecutionEnvironment {
    const browser = findBrowserInfo(documents);
    const browsertimeVersion = installedVersion('browsertime');
    const networkProfile = typeof configuration.connectivity === 'string'
      ? configuration.connectivity
      : configuration.connectivity?.profile;
    return {
      ...initial,
      serviceVersion: this.config.serviceVersion,
      sitespeedVersion: this.config.sitespeedVersion,
      ...(browsertimeVersion ? { browsertimeVersion } : {}),
      browserName: browser?.name ?? configuration.browser,
      operatingSystem: `${os.platform()} ${os.release()}`,
      ...(browser?.version ? { browserVersion: browser.version } : {}),
      ...(configuration.viewport ? { viewport: configuration.viewport } : {}),
      ...(networkProfile ? { networkProfile } : {})
    };
  }
}

class ResultProcessingError extends Error {
  public readonly code: string;

  constructor(message: string, code = 'RESULT_PARSE_FAILED') {
    super(message);
    this.name = 'ResultProcessingError';
    this.code = code;
  }
}

function emptyMetrics(): PerformanceMetrics {
  return { performance: {}, page: {}, core: {}, extended: {}, additional: {} };
}

function completeRuns(
  observedRuns: ResultRun[],
  requested: number
): ResultRun[] {
  const byIteration = new Map(observedRuns.map((run) => [run.iteration, run]));
  for (let iteration = 1; iteration <= requested; iteration++) {
    if (byIteration.has(iteration)) continue;
    byIteration.set(iteration, {
      iteration,
      status: 'failed',
      summary: {},
      metrics: emptyMetrics(),
      error: {
        code: 'ITERATION_RESULT_MISSING',
        message: 'No normalized result was produced for this iteration.'
      }
    });
  }
  return [...byIteration.values()].sort((left, right) => left.iteration - right.iteration);
}

function summarizeRuns(runs: ResultRun[], requested: number): RunSummary {
  return {
    requested,
    successful: runs.filter((run) => run.status === 'completed').length,
    failed: runs.filter((run) => run.status === 'failed').length
  };
}

function installedVersion(packageName: string): string | undefined {
  try {
    const packageJson = require(`${packageName}/package.json`) as { version?: unknown };
    return typeof packageJson.version === 'string' ? packageJson.version : undefined;
  } catch {
    if (packageName !== 'browsertime') return undefined;
    try {
      const sitespeedEntry = require.resolve('sitespeed.io') as string;
      const packageJson = require(path.resolve(path.dirname(sitespeedEntry), '..', 'node_modules', 'browsertime', 'package.json')) as { version?: unknown };
      return typeof packageJson.version === 'string' ? packageJson.version : undefined;
    } catch {
      return undefined;
    }
  }
}

function findBrowserInfo(documents: SitespeedResultDocument[]): { name?: string; version?: string } | undefined {
  for (const document of documents) {
    const found = findBrowserObject(document.value);
    if (found) return found;
  }
  return undefined;
}

function findBrowserObject(value: unknown): { name?: string; version?: string } | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findBrowserObject(item);
      if (found) return found;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (record.browser && typeof record.browser === 'object') {
    const browser = record.browser as Record<string, unknown>;
    if (typeof browser.name === 'string' || typeof browser.version === 'string') {
      return {
        ...(typeof browser.name === 'string' ? { name: browser.name } : {}),
        ...(typeof browser.version === 'string' ? { version: browser.version } : {})
      };
    }
  }
  for (const child of Object.values(record)) {
    const found = findBrowserObject(child);
    if (found) return found;
  }
  return undefined;
}
