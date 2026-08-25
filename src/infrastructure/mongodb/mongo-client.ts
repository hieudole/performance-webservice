import { MongoClient, type Db } from 'mongodb';
import type { AppConfig } from '../../configuration/configuration.js';

export interface MongoContext {
  client: MongoClient;
  db: Db;
}

export async function connectMongo(config: AppConfig): Promise<MongoContext> {
  const client = new MongoClient(config.mongoUri);
  await client.connect();
  const db = client.db(config.mongoDatabase);
  await ensureIndexes(db);
  return { client, db };
}

export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('tasks').createIndexes([
      { key: { url: 1 }, name: 'tasks_url' },
      { key: { createdAt: -1, _id: -1 }, name: 'tasks_created_at' },
      { key: { deletedAt: 1 }, name: 'tasks_deleted_at' }
    ]),
    db.collection('results').createIndexes([
      { key: { taskId: 1, createdAt: -1, _id: -1 }, name: 'results_task_created_at' },
      { key: { status: 1, createdAt: -1 }, name: 'results_status_created_at' },
      { key: { status: 1, heartbeatAt: 1 }, name: 'results_status_heartbeat' },
      { key: { status: 1, scheduledAt: 1, createdAt: 1 }, name: 'results_status_scheduled_at' },
      { key: { taskId: 1, status: 1, completedAt: -1, createdAt: -1 }, name: 'results_task_latest_completed' }
    ])
  ]);
}
