import Fastify, { type FastifyInstance } from 'fastify';
import { pathToFileURL } from 'node:url';
import type { Db } from 'mongodb';
import { loadConfig, type AppConfig } from './configuration/configuration.js';
import { TaskRepository } from './infrastructure/mongodb/task.repository.js';
import { ResultRepository } from './infrastructure/mongodb/result.repository.js';
import { TaskService } from './application/tasks/task-service.js';
import { ResultService } from './application/results/result-service.js';
import { registerHealthRoutes } from './api/routes/health.routes.js';
import { registerTaskRoutes } from './api/routes/tasks.routes.js';
import { registerTaskResultRoutes } from './api/routes/task-results.routes.js';
import { registerSitespeedRoutes } from './api/routes/sitespeed.routes.js';
import { AppError } from './api/errors/app-error.js';

export interface AppDependencies {
  db: Db;
  config: AppConfig;
}

export function buildApp(dependencies: AppDependencies): FastifyInstance {
  const app = Fastify({ logger: { level: dependencies.config.logLevel } });
  const tasks = new TaskRepository(dependencies.db.collection('tasks'));
  const results = new ResultRepository(dependencies.db.collection('results'));
  const taskService = new TaskService(tasks, dependencies.config);
  const resultService = new ResultService(tasks, results, dependencies.config);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details })
        }
      });
    }
    if ((error as { validation?: unknown }).validation) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          details: (error as { validation: unknown }).validation
        }
      });
    }
    request.log.error(error);
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' }
    });
  });

  void registerHealthRoutes(app, {
    checkReady: async () => {
      await dependencies.db.command({ ping: 1 });
    }
  });
  void registerTaskRoutes(app, { tasks: taskService, results: resultService });
  void registerTaskResultRoutes(app, { results: resultService });
  void registerSitespeedRoutes(app, { tasks: taskService, results: resultService });
  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const { connectMongo } = await import('./infrastructure/mongodb/mongo-client.js');
  const mongo = await connectMongo(config);
  const app = buildApp({ db: mongo.db, config });

  const close = async () => {
    await app.close();
    await mongo.client.close();
  };
  process.once('SIGINT', () => void close().then(() => process.exit(0)));
  process.once('SIGTERM', () => void close().then(() => process.exit(0)));

  await app.listen({ host: config.host, port: config.port });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
