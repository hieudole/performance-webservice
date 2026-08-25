import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ResultService } from '../../application/results/result-service.js';
import type { TaskService } from '../../application/tasks/task-service.js';
import { AppError } from '../errors/app-error.js';
import {
  CreateTaskBodySchema,
  ListTasksQuerySchema,
  SitespeedResultsQuerySchema,
  SitespeedTaskParamsSchema,
  SitespeedTaskQuerySchema,
  UpdateTaskBodySchema,
  type CreateTaskBody,
  type ListTasksQuery,
  type SitespeedResultsQuery,
  type SitespeedTaskQuery,
  type UpdateTaskBody
} from '../schemas/task.schemas.js';
import { serializeSitespeedResult, serializeSitespeedTask } from '../serializers.js';

export interface SitespeedRouteDependencies {
  tasks: TaskService;
  results: ResultService;
}

export async function registerSitespeedRoutes(
  app: FastifyInstance,
  dependencies: SitespeedRouteDependencies
): Promise<void> {
  app.get('/tasks', {
    schema: { querystring: ListTasksQuerySchema }
  }, async (request: FastifyRequest<{ Querystring: ListTasksQuery }>) => {
    const page = request.query.limit === undefined && request.query.cursor === undefined
      ? { items: await dependencies.tasks.listAll({ search: request.query.search }), nextCursor: null }
      : await dependencies.tasks.list({
          limit: request.query.limit ?? 100,
          search: request.query.search,
          cursor: request.query.cursor
        });

    if (!request.query.lastres) return page.items.map(serializeSitespeedTask);

    return Promise.all(page.items.map(async (task) => ({
      ...serializeSitespeedTask(task),
      lastResult: await getLastResult(
        dependencies.results,
        task._id.toHexString(),
        Boolean(request.query.runs)
      )
    })));
  });

  app.post('/tasks', {
    schema: { body: CreateTaskBodySchema }
  }, async (request: FastifyRequest<{ Body: CreateTaskBody }>, reply) => {
    const task = await dependencies.tasks.create(request.body);
    await dependencies.results.execute(task._id.toHexString());
    const taskId = task._id.toHexString();
    return reply
      .code(201)
      .header('Location', `${request.protocol}://${request.headers.host ?? 'localhost'}/tasks/${taskId}`)
      .send(serializeSitespeedTask(task));
  });

  app.get('/tasks/results', {
    schema: { querystring: SitespeedResultsQuerySchema }
  }, async (request: FastifyRequest<{ Querystring: SitespeedResultsQuery }>) => {
    const results = await dependencies.results.listAll(request.query);
    return results.map((result) => serializeSitespeedResult(result, {
      full: Boolean(request.query.full),
      runs: Boolean(request.query.runs)
    }));
  });

  app.get('/tasks/:taskId', {
    schema: { params: SitespeedTaskParamsSchema, querystring: SitespeedTaskQuerySchema }
  }, async (request: FastifyRequest<{ Params: { taskId: string }; Querystring: SitespeedTaskQuery }>) => {
    const task = await dependencies.tasks.get(request.params.taskId);
    const output = serializeSitespeedTask(task);
    if (!request.query.lastres) return output;
    return {
      ...output,
      lastResult: await getLastResult(
        dependencies.results,
        request.params.taskId,
        Boolean(request.query.runs)
      )
    };
  });

  app.patch('/tasks/:taskId', {
    schema: { params: SitespeedTaskParamsSchema, body: UpdateTaskBodySchema }
  }, async (request: FastifyRequest<{ Params: { taskId: string }; Body: UpdateTaskBody }>) => {
    const task = await dependencies.tasks.update(request.params.taskId, request.body);
    await dependencies.results.execute(task._id.toHexString());
    return serializeSitespeedTask(task);
  });

  app.delete('/tasks/:taskId', {
    schema: { params: SitespeedTaskParamsSchema }
  }, async (request: FastifyRequest<{ Params: { taskId: string } }>, reply) => {
    await dependencies.tasks.delete(request.params.taskId);
    return reply.code(204).send();
  });

  app.get('/tasks/:taskId/results', {
    schema: { params: SitespeedTaskParamsSchema, querystring: SitespeedResultsQuerySchema }
  }, async (request: FastifyRequest<{ Params: { taskId: string }; Querystring: SitespeedResultsQuery }>) => {
    const results = await dependencies.results.listAllForTask(request.params.taskId, request.query);
    return results.map((result) => serializeSitespeedResult(result, {
      full: Boolean(request.query.full),
      runs: Boolean(request.query.runs)
    }));
  });

  app.get('/tasks/:taskId/results/:resultId', {
    schema: {
      params: {
        type: 'object',
        required: ['taskId', 'resultId'],
        properties: {
          taskId: { type: 'string', minLength: 1 },
          resultId: { type: 'string', minLength: 1 }
        }
      },
      querystring: SitespeedResultsQuerySchema
    }
  }, async (request: FastifyRequest<{
    Params: { taskId: string; resultId: string };
    Querystring: SitespeedResultsQuery;
  }>) => {
    const result = await dependencies.results.get(request.params.taskId, request.params.resultId);
    return serializeSitespeedResult(result, {
      full: Boolean(request.query.full),
      runs: Boolean(request.query.runs)
    });
  });
}

async function getLastResult(results: ResultService, taskId: string, includeRuns = false) {
  try {
    return serializeSitespeedResult(await results.latestAny(taskId), { runs: includeRuns });
  } catch (error) {
    if (error instanceof AppError && error.code === 'RESULT_NOT_FOUND') return null;
    throw error;
  }
}
