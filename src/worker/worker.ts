import type { Logger } from 'pino';
import type { AppConfig } from '../configuration/configuration.js';
import type { ResultRepository } from '../infrastructure/mongodb/result.repository.js';
import { ResultProcessor } from './result-processor.js';

export interface WorkerOptions {
  repository: ResultRepository;
  config: AppConfig;
  logger: Pick<Logger, 'info' | 'error'>;
}

export class ResultWorker {
  private stopping = false;
  private readonly processors: ResultProcessor[];

  constructor(private readonly options: WorkerOptions) {
    this.processors = Array.from({ length: options.config.workerConcurrency }, (_, index) => new ResultProcessor(
      options.repository,
      options.config,
      `${options.config.workerId}-${index + 1}`
    ));
  }

  stop(): void {
    this.stopping = true;
  }

  async start(): Promise<void> {
    const recovered = await this.options.repository.recoverStale(
      new Date(Date.now() - this.options.config.workerStaleThresholdMs),
      this.options.config.workerRecoveryMode,
      new Date()
    );
    if (recovered > 0) this.options.logger.info({ recovered }, 'Recovered stale Sitespeed results');

    const loops = this.processors.map((processor) => this.loop(processor));
    await Promise.all(loops);
  }

  private async loop(processor: ResultProcessor): Promise<void> {
    while (!this.stopping) {
      try {
        const processed = await processor.processNext();
        if (!processed) await this.delay(this.options.config.workerPollIntervalMs);
      } catch (error) {
        this.options.logger.error(error, 'Result worker iteration failed');
        await this.delay(this.options.config.workerPollIntervalMs);
      }
    }
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}
