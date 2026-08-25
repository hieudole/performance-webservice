import { Collection, ObjectId, type Filter, type UpdateFilter } from 'mongodb';
import type { TaskConfiguration } from '../../domain/task.js';

export interface TaskDocument {
  _id: ObjectId;
  name: string;
  url: string;
  configuration: TaskConfiguration;
  wait: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface TaskListCursor {
  createdAt: Date;
  id: ObjectId;
}

export interface ListTasksOptions {
  limit: number;
  search?: string;
  cursor?: TaskListCursor;
}

export class TaskRepository {
  constructor(private readonly collection: Collection<TaskDocument>) {}

  async create(input: Omit<TaskDocument, '_id'>): Promise<TaskDocument> {
    const document: TaskDocument = { _id: new ObjectId(), ...input };
    await this.collection.insertOne(document);
    return document;
  }

  async findById(id: ObjectId, includeDeleted = false): Promise<TaskDocument | null> {
    const filter: Filter<TaskDocument> = includeDeleted
      ? { _id: id }
      : { _id: id, deletedAt: null };
    return this.collection.findOne(filter);
  }

  async list(options: ListTasksOptions): Promise<TaskDocument[]> {
    const filter: Filter<TaskDocument> = { deletedAt: null };
    if (options.search) {
      const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { url: { $regex: escaped, $options: 'i' } }
      ];
    }
    if (options.cursor) {
      filter.$or = [
        ...(filter.$or ?? []),
        {
          createdAt: { $lt: options.cursor.createdAt }
        },
        {
          createdAt: options.cursor.createdAt,
          _id: { $lt: options.cursor.id }
        }
      ];
      if (options.search) {
        const searchFilter = filter.$or.slice(0, 2);
        filter.$and = [
          { $or: searchFilter },
          { $or: [filter.$or[2], filter.$or[3]] }
        ];
        delete filter.$or;
      }
    }
    return this.collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(options.limit)
      .toArray();
  }

  async update(id: ObjectId, update: Partial<Pick<TaskDocument, 'name' | 'url' | 'configuration' | 'wait'>> & { updatedAt: Date }): Promise<TaskDocument | null> {
    const set: UpdateFilter<TaskDocument>['$set'] = update;
    return this.collection.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { $set: set },
      { returnDocument: 'after' }
    );
  }

  async softDelete(id: ObjectId, deletedAt: Date): Promise<TaskDocument | null> {
    return this.collection.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { $set: { deletedAt, updatedAt: deletedAt } },
      { returnDocument: 'after' }
    );
  }
}
