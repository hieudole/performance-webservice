import pino from 'pino';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './configuration/configuration.js';
import { connectMongo } from './infrastructure/mongodb/mongo-client.js';
import { ResultRepository } from './infrastructure/mongodb/result.repository.js';
import { ResultWorker } from './worker/worker.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = pino({ level: config.logLevel });
  const mongo = await connectMongo(config);
  const repository = new ResultRepository(mongo.db.collection('results'));
  const worker = new ResultWorker({ repository, config, logger });
  const workerRun = worker.start();
  let closeMongoPromise: Promise<void> | undefined;

  const closeMongo = (): Promise<void> => {
    closeMongoPromise ??= mongo.client.close();
    return closeMongoPromise;
  };

  const shutdown = async (exitCode = 0) => {
    worker.stop();
    try {
      await workerRun;
    } catch (error) {
      logger.error(error, 'Result worker stopped with an error');
      exitCode = 1;
    }
    await closeMongo();
    process.exit(exitCode);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  try {
    await workerRun;
  } finally {
    await closeMongo();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
