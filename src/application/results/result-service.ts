import { notFound, invalidRequest } from '../../api/errors/app-error.js';
import type { AppConfig } from '../../configuration/configuration.js';
import type { ExecutionEnvironment, ResultDocument } from '../../domain/result.js';
import { mergeTaskConfiguration, type TaskConfigurationPatch } from '../../domain/task.js';
import { parseObjectId } from '../../infrastructure/mongodb/object-id.js';
import type { ResultRepository } from '../../infrastructure/mongodb/result.repository.js';
import type { TaskRepository } from '../../infrastructure/mongodb/task.repository.js';
import { assertPublicUrl } from '../../infrastructure/security/ssrf-validator.js';
import { decodeCursor, encodeCursor } from '../pagination/cursor.js';

export interface RunTaskInput {
  configuration?: TaskConfigurationPatch;
}

export class ResultService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly results: ResultRepository,
    private readonly config: Pick<AppConfig, 'allowConcurrentResultsPerTask' | 'serviceVersion' | 'sitespeedVersion' | 'ssrfDnsTimeoutMs'>
  ) {}

  async execute(taskIdValue: string, input: RunTaskInput = {}): Promise<{ result: ResultDocument; reused: boolean }> {
    const taskId = parseObjectId(taskIdValue, 'taskId');
    const task = await this.tasks.findById(taskId);
    if (!task) throw notFound('TASK_NOT_FOUND', 'Task was not found.');

    const url = await assertPublicUrl(task.url, this.config.ssrfDnsTimeoutMs);
    const configuration = this.validateConfiguration(input.configuration, task.configuration);
    if (!this.config.allowConcurrentResultsPerTask) {
      const active = await this.results.findActiveByTask(taskId);
      if (active) return { result: active, reused: true };
    }

    const now = new Date();
    const result = await this.results.create({
      taskId,
      status: 'queued',
      url: url.toString(),
      configuration,
      environment: this.createEnvironment(configuration),
      scheduledAt: new Date(now.getTime() + (task.wait ?? 0)),
      sitespeedVersion: this.config.sitespeedVersion,
      queuedAt: now,
      startedAt: null,
      completedAt: null,
      heartbeatAt: null,
      workerId: null,
      duration: null,
      summary: null,
      statistics: null,
      runs: [],
      runSummary: { requested: configuration.iterations, successful: 0, failed: 0 },
      resultState: null,
      artifacts: [],
      error: null,
      createdAt: now
    });
    return { result, reused: false };
  }

  async list(
    taskIdValue: string,
    options: { limit: number; status?: string; cursor?: string; from?: string; to?: string }
  ): Promise<{ items: ResultDocument[]; nextCursor: string | null }> {
    const taskId = await this.requireTask(taskIdValue);
    const status = options.status;
    if (status && !['queued', 'running', 'completed', 'failed', 'cancelled'].includes(status)) {
      throw invalidRequest('INVALID_STATUS', 'status must be queued, running, completed, failed, or cancelled.');
    }
    const limit = Math.min(Math.max(options.limit || 20, 1), 100);
    const items = await this.results.list({
      taskId,
      limit: limit + 1,
      status: status as ResultDocument['status'] | undefined,
      cursor: decodeCursor(options.cursor),
      ...this.parseDateRange(options.from, options.to)
    });
    const hasNext = items.length > limit;
    const page = hasNext ? items.slice(0, limit) : items;
    const last = page.at(-1);
    return {
      items: page,
      nextCursor: hasNext && last ? encodeCursor({ createdAt: last.createdAt, id: last._id }) : null
    };
  }

  async listAll(options: { from?: string; to?: string }): Promise<ResultDocument[]> {
    return this.results.list({
      limit: 0,
      ...this.parseDateRange(options.from, options.to)
    });
  }

  async listAllForTask(taskIdValue: string, options: { from?: string; to?: string }): Promise<ResultDocument[]> {
    const taskId = await this.requireTask(taskIdValue);
    return this.results.list({
      taskId,
      limit: 0,
      ...this.parseDateRange(options.from, options.to)
    });
  }

  async get(taskIdValue: string, resultIdValue: string): Promise<ResultDocument> {
    const taskId = await this.requireTask(taskIdValue);
    const result = await this.results.findById(taskId, parseObjectId(resultIdValue, 'resultId'));
    if (!result) throw notFound('RESULT_NOT_FOUND', 'Result was not found.');
    return result;
  }

  async latest(taskIdValue: string): Promise<ResultDocument> {
    const taskId = await this.requireTask(taskIdValue);
    const result = await this.results.findLatestCompleted(taskId);
    if (!result) {
      throw notFound('RESULT_NOT_FOUND', 'The task does not have a completed result.');
    }
    return result;
  }

  async latestAny(taskIdValue: string): Promise<ResultDocument> {
    const taskId = await this.requireTask(taskIdValue);
    const result = await this.results.findLatest(taskId);
    if (!result) {
      throw notFound('RESULT_NOT_FOUND', 'The task does not have a result.');
    }
    return result;
  }

  private async requireTask(taskIdValue: string) {
    const taskId = parseObjectId(taskIdValue, 'taskId');
    const task = await this.tasks.findById(taskId);
    if (!task) throw notFound('TASK_NOT_FOUND', 'Task was not found.');
    return taskId;
  }

  private validateConfiguration(patch: TaskConfigurationPatch | undefined, current: ResultDocument['configuration']) {
    try {
      return mergeTaskConfiguration(patch, current);
    } catch (error) {
      throw invalidRequest('INVALID_CONFIGURATION', error instanceof Error ? error.message : 'Invalid task configuration.');
    }
  }

  private createEnvironment(configuration: ResultDocument['configuration']): ExecutionEnvironment {
    const networkProfile = typeof configuration.connectivity === 'string'
      ? configuration.connectivity
      : configuration.connectivity?.profile;
    return {
      serviceVersion: this.config.serviceVersion,
      sitespeedVersion: this.config.sitespeedVersion,
      browserName: configuration.browser,
      ...(configuration.viewport ? { viewport: configuration.viewport } : {}),
      ...(networkProfile ? { networkProfile } : {})
    };
  }

  private parseDateRange(fromValue?: string, toValue?: string, useDefaultRange = false): { from?: Date; to?: Date } {
    const now = new Date();
    const from = fromValue === undefined
      ? (useDefaultRange ? new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) : undefined)
      : this.parseDate(fromValue, 'from');
    const to = toValue === undefined
      ? (useDefaultRange ? now : undefined)
      : this.parseDate(toValue, 'to');

    if (from && to && from > to) {
      throw invalidRequest('INVALID_DATE_RANGE', 'from must not be later than to.');
    }
    return { from, to };
  }

  private parseDate(value: string, field: 'from' | 'to'): Date {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw invalidRequest('INVALID_DATE', `${field} must be a valid ISO date.`);
    }
    return date;
  }
}
