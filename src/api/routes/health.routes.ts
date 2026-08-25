import type { FastifyInstance } from 'fastify';

export interface HealthDependencies {
  checkReady: () => Promise<void>;
}

export async function registerHealthRoutes(app: FastifyInstance, dependencies: HealthDependencies): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_request, reply) => {
    try {
      await dependencies.checkReady();
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'not_ready' });
    }
  });
}
