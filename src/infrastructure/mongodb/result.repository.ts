import { Collection, ObjectId, type Filter, type UpdateFilter } from 'mongodb';
import type {
  ArtifactMetadata,
  ExecutionEnvironment,
  ResultDocument,
  ResultError,
  ResultRun,
  ResultStatistics,
  ResultSummary,
  ResultState,
  RunSummary
} from '../../domain/result.js';
import type { ResultStatus } from '../../domain/result-status.js';

export interface ResultListCursor {
  createdAt: Date;
  id: ObjectId;
}

export interface ListResultsOptions {
  taskId?: ObjectId;
  limit: number;
  status?: ResultStatus;
  cursor?: ResultListCursor;
  from?: Date;
  to?: Date;
}

export class ResultRepository {
  constructor(private readonly collection: Collection<ResultDocument>) {}

  async create(input: Omit<ResultDocument, '_id'>): Promise<ResultDocument> {
    const document: ResultDocument = { _id: new ObjectId(), ...input };
    await this.collection.insertOne(document);
    return document;
  }

  async findById(taskId: ObjectId, resultId: ObjectId): Promise<ResultDocument | null> {
    return this.collection.findOne({ _id: resultId, taskId });
  }

  async findActiveByTask(taskId: ObjectId): Promise<ResultDocument | null> {
    return this.collection.findOne(
      { taskId, status: { $in: ['queued', 'running'] } },
      { sort: { createdAt: -1, _id: -1 } }
    );
  }

  async findLatestCompleted(taskId: ObjectId): Promise<ResultDocument | null> {
    return this.collection.findOne(
      { taskId, status: 'completed' },
      { sort: { completedAt: -1, createdAt: -1, _id: -1 } }
    );
  }

  async findLatest(taskId: ObjectId): Promise<ResultDocument | null> {
    return this.collection.findOne(
      { taskId },
      { sort: { createdAt: -1, _id: -1 } }
    );
  }

  async list(options: ListResultsOptions): Promise<ResultDocument[]> {
    const filter: Filter<ResultDocument> = {};
    if (options.taskId) filter.taskId = options.taskId;
    if (options.status) filter.status = options.status;
    if (options.from || options.to) {
      filter.createdAt = {
        ...(options.from ? { $gte: options.from } : {}),
        ...(options.to ? { $lte: options.to } : {})
      };
    }
    if (options.cursor) {
      filter.$or = [
        { createdAt: { $lt: options.cursor.createdAt } },
        { createdAt: options.cursor.createdAt, _id: { $lt: options.cursor.id } }
      ];
    }
    return this.collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(options.limit)
      .toArray();
  }

  async claimNext(workerId: string, now: Date): Promise<ResultDocument | null> {
    return this.collection.findOneAndUpdate(
      {
        status: 'queued',
        $or: [
          { scheduledAt: { $lte: now } },
          { scheduledAt: { $exists: false } }
        ]
      },
      {
        $set: {
          status: 'running',
          workerId,
          startedAt: now,
          heartbeatAt: now
        }
      },
      { sort: { createdAt: 1, _id: 1 }, returnDocument: 'after' }
    );
  }

  async heartbeat(id: ObjectId, workerId: string, heartbeatAt: Date): Promise<boolean> {
    const result = await this.collection.updateOne(
      { _id: id, status: 'running', workerId },
      { $set: { heartbeatAt } }
    );
    return result.modifiedCount === 1;
  }

  async markCompleted(
    id: ObjectId,
    workerId: string,
    completedAt: Date,
    completion: {
      duration: number;
      summary: ResultSummary;
      statistics: ResultStatistics;
      runs: ResultRun[];
      runSummary: RunSummary;
      resultState: ResultState;
      environment: ExecutionEnvironment;
      artifacts: ArtifactMetadata[];
    }
  ): Promise<boolean> {
    const result = await this.collection.updateOne(
      { _id: id, status: 'running', workerId },
      {
        $set: {
          status: 'completed',
          completedAt,
          duration: completion.duration,
          summary: completion.summary,
          statistics: completion.statistics,
          runs: completion.runs,
          runSummary: completion.runSummary,
          resultState: completion.resultState,
          environment: completion.environment,
          artifacts: completion.artifacts,
          heartbeatAt: completedAt,
          error: null,
          workerId: null
        },
        $unset: { metrics: '' }
      }
    );
    return result.modifiedCount === 1;
  }

  async markFailed(
    id: ObjectId,
    workerId: string,
    failedAt: Date,
    error: ResultError,
    completion?: {
      duration?: number;
      summary?: ResultSummary;
      statistics?: ResultStatistics;
      runs?: ResultRun[];
      runSummary?: RunSummary;
      environment?: ExecutionEnvironment;
      artifacts?: ArtifactMetadata[];
    }
  ): Promise<boolean> {
    const result = await this.collection.updateOne(
      { _id: id, status: 'running', workerId },
      {
        $set: {
          status: 'failed',
          completedAt: failedAt,
          heartbeatAt: failedAt,
          resultState: 'failed',
          error,
          workerId: null,
          ...(completion ?? {})
        },
        $unset: { metrics: '' }
      }
    );
    return result.modifiedCount === 1;
  }

  async recoverStale(staleBefore: Date, mode: 'requeue' | 'fail', now: Date): Promise<number> {
    const filter = { status: 'running' as const, heartbeatAt: { $lt: staleBefore } };
    const update: UpdateFilter<ResultDocument> = mode === 'requeue'
      ? {
          $set: { status: 'queued', heartbeatAt: null, startedAt: null, workerId: null },
          $unset: { error: '' }
        }
      : {
          $set: {
            status: 'failed',
            completedAt: now,
            heartbeatAt: now,
            workerId: null,
            error: { code: 'WORKER_STALE', message: 'The worker stopped heartbeating before the result completed.' }
          }
        };
    const result = await this.collection.updateMany(filter, update);
    return result.modifiedCount;
  }
}
