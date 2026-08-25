import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ResultService } from '../../application/results/result-service.js';
import {
  ListResultsQuerySchema,
  ResultDetailsQuerySchema,
  ResultParamsSchema,
  TaskParamsSchema,
  type ListResultsQuery,
  type ResultDetailsQuery,
  type ResultParams,
  type TaskParams
} from '../schemas/task.schemas.js';
import { serializeResult, serializeResultSummary } from '../serializers.js';

export interface TaskResultRouteDependencies {
  results: ResultService;
}

export async function registerTaskResultRoutes(
  app: FastifyInstance,
  dependencies: TaskResultRouteDependencies
): Promise<void> {
  app.get('/api/tasks/:taskId/result', {
    schema: { params: TaskParamsSchema, querystring: ResultDetailsQuerySchema }
  }, async (request: FastifyRequest<{ Params: TaskParams; Querystring: ResultDetailsQuery }>) => {
    return serializeResult(
      await dependencies.results.latest(request.params.taskId),
      Boolean(request.query.runs)
    );
  });

  app.get('/api/tasks/:taskId/results', {
    schema: { params: TaskParamsSchema, querystring: ListResultsQuerySchema }
  }, async (request: FastifyRequest<{ Params: TaskParams; Querystring: ListResultsQuery }>) => {
    const page = await dependencies.results.list(request.params.taskId, {
      limit: request.query.limit ?? 20,
      status: request.query.status,
      cursor: request.query.cursor,
      from: request.query.from,
      to: request.query.to
    });
    return {
      items: page.items.map((result) => serializeResultSummary(result, Boolean(request.query.runs))),
      nextCursor: page.nextCursor
    };
  });

  app.get('/api/tasks/:taskId/results/:resultId', {
    schema: { params: ResultParamsSchema, querystring: ResultDetailsQuerySchema }
  }, async (request: FastifyRequest<{ Params: ResultParams; Querystring: ResultDetailsQuery }>) => {
    return serializeResult(
      await dependencies.results.get(request.params.taskId, request.params.resultId),
      Boolean(request.query.runs)
    );
  });
}
