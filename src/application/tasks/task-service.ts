import { notFound, invalidRequest } from '../../api/errors/app-error.js';
import type { AppConfig } from '../../configuration/configuration.js';
import {
  DEFAULT_TASK_CONFIGURATION,
  mergeTaskConfiguration,
  type TaskConfiguration,
  type TaskConfigurationPatch
} from '../../domain/task.js';
import type { TaskDocument, TaskRepository } from '../../infrastructure/mongodb/task.repository.js';
import { parseObjectId } from '../../infrastructure/mongodb/object-id.js';
import { assertPublicUrl } from '../../infrastructure/security/ssrf-validator.js';
import { decodeCursor, encodeCursor } from '../pagination/cursor.js';

export interface CreateTaskInput {
  name: string;
  url: string;
  configuration?: TaskConfigurationPatch;
  wait?: number;
}

export interface UpdateTaskInput {
  name?: string;
  url?: string;
  configuration?: TaskConfigurationPatch;
  wait?: number;
}

export class TaskService {
  constructor(
    private readonly repository: TaskRepository,
    private readonly config: Pick<AppConfig, 'ssrfDnsTimeoutMs'>
  ) {}

  async create(input: CreateTaskInput): Promise<TaskDocument> {
    const name = this.validateName(input.name);
    const url = await assertPublicUrl(input.url, this.config.ssrfDnsTimeoutMs);
    const configuration = this.validateConfiguration(input.configuration);
    const wait = this.validateWait(input.wait);
    const now = new Date();
    return this.repository.create({
      name,
      url: url.toString(),
      configuration,
      wait,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    });
  }

  async list(options: { limit: number; search?: string; cursor?: string }): Promise<{ items: TaskDocument[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(options.limit || 20, 1), 100);
    const cursor = decodeCursor(options.cursor);
    const items = await this.repository.list({ limit: limit + 1, search: options.search?.trim() || undefined, cursor });
    const hasNext = items.length > limit;
    const page = hasNext ? items.slice(0, limit) : items;
    const last = page.at(-1);
    return {
      items: page,
      nextCursor: hasNext && last ? encodeCursor({ createdAt: last.createdAt, id: last._id }) : null
    };
  }

  async listAll(options: { search?: string } = {}): Promise<TaskDocument[]> {
    return this.repository.list({
      limit: 0,
      search: options.search?.trim() || undefined
    });
  }

  async get(id: string): Promise<TaskDocument> {
    const task = await this.repository.findById(parseObjectId(id, 'taskId'));
    if (!task) throw notFound('TASK_NOT_FOUND', 'Task was not found.');
    return task;
  }

  async update(id: string, input: UpdateTaskInput): Promise<TaskDocument> {
    if (Object.keys(input).length === 0) throw invalidRequest('EMPTY_UPDATE', 'At least one task field is required.');
    const taskId = parseObjectId(id, 'taskId');
    const current = await this.repository.findById(taskId);
    if (!current) throw notFound('TASK_NOT_FOUND', 'Task was not found.');

    const update: Partial<Pick<TaskDocument, 'name' | 'url' | 'configuration' | 'wait'>> & { updatedAt: Date } = {
      updatedAt: new Date()
    };
    if (input.name !== undefined) update.name = this.validateName(input.name);
    if (input.url !== undefined) {
      const url = await assertPublicUrl(input.url, this.config.ssrfDnsTimeoutMs);
      update.url = url.toString();
    }
    if (input.configuration !== undefined) {
      update.configuration = this.validateConfiguration(input.configuration, current.configuration);
    }
    if (input.wait !== undefined) update.wait = this.validateWait(input.wait);

    const updated = await this.repository.update(taskId, update);
    if (!updated) throw notFound('TASK_NOT_FOUND', 'Task was not found.');
    return updated;
  }

  async delete(id: string): Promise<TaskDocument> {
    const deleted = await this.repository.softDelete(parseObjectId(id, 'taskId'), new Date());
    if (!deleted) throw notFound('TASK_NOT_FOUND', 'Task was not found.');
    return deleted;
  }

  private validateName(value: string): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 200) {
      throw invalidRequest('INVALID_NAME', 'name must contain between 1 and 200 characters.');
    }
    return value.trim();
  }

  private validateConfiguration(
    patch: TaskConfigurationPatch | undefined,
    current: TaskConfiguration = DEFAULT_TASK_CONFIGURATION
  ): TaskConfiguration {
    try {
      return mergeTaskConfiguration(patch, current);
    } catch (error) {
      throw invalidRequest('INVALID_CONFIGURATION', error instanceof Error ? error.message : 'Invalid task configuration.');
    }
  }

  private validateWait(value: number | undefined): number {
    if (value === undefined) return 0;
    if (!Number.isInteger(value) || value < 0 || value > 86_400_000) {
      throw invalidRequest('INVALID_WAIT', 'wait must be an integer between 0 and 86400000 milliseconds.');
    }
    return value;
  }
}
