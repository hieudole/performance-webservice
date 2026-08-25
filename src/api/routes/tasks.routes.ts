import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TaskService } from '../../application/tasks/task-service.js';
import type { ResultService } from '../../application/results/result-service.js';
import {
  CreateTaskBodySchema,
  ListTasksQuerySchema,
  TaskParamsSchema,
  UpdateTaskBodySchema,
  type CreateTaskBody,
  type ListTasksQuery,
  type TaskParams,
  type UpdateTaskBody
} from '../schemas/task.schemas.js';
import { serializeTask } from '../serializers.js';

export interface TaskRouteDependencies {
  tasks: TaskService;
  results: ResultService;
}

export async function registerTaskRoutes(app: FastifyInstance, dependencies: TaskRouteDependencies): Promise<void> {
  app.get('/api/tasks', {
    schema: { querystring: ListTasksQuerySchema }
  }, async (request: FastifyRequest<{ Querystring: ListTasksQuery }>) => {
    const page = await dependencies.tasks.list({ limit: request.query.limit ?? 20, ...request.query });
    return {
      items: page.items.map(serializeTask),
      nextCursor: page.nextCursor
    };
  });

  app.post('/api/tasks', {
    schema: { body: CreateTaskBodySchema }
  }, async (request: FastifyRequest<{ Body: CreateTaskBody }>, reply) => {
    const task = await dependencies.tasks.create(request.body);
    await dependencies.results.execute(task._id.toHexString());
    return reply.code(201).send({ id: task._id.toHexString() });
  });

  app.get('/api/tasks/:taskId', {
    schema: { params: TaskParamsSchema }
  }, async (request: FastifyRequest<{ Params: TaskParams }>) => {
    return serializeTask(await dependencies.tasks.get(request.params.taskId));
  });

  app.patch('/api/tasks/:taskId', {
    schema: { params: TaskParamsSchema, body: UpdateTaskBodySchema }
  }, async (request: FastifyRequest<{ Params: TaskParams; Body: UpdateTaskBody }>) => {
    const task = await dependencies.tasks.update(request.params.taskId, request.body);
    await dependencies.results.execute(task._id.toHexString());
    return serializeTask(task);
  });

  app.delete('/api/tasks/:taskId', {
    schema: { params: TaskParamsSchema }
  }, async (request: FastifyRequest<{ Params: TaskParams }>, reply) => {
    await dependencies.tasks.delete(request.params.taskId);
    return reply.code(204).send();
  });

}
