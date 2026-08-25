import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { TaskConfiguration } from '../../domain/task.js';

const require = createRequire(import.meta.url);

export interface SitespeedRunRequest {
  resultId: string;
  url: string;
  configuration: TaskConfiguration;
  outputDirectory: string;
}

export interface SitespeedRunOutput {
  outputDirectory: string;
  exitCode: number;
}

export interface SitespeedRunner {
  run(request: SitespeedRunRequest): Promise<SitespeedRunOutput>;
}

export class SitespeedExecutionError extends Error {
  public readonly code = 'SITESPEED_EXECUTION_FAILED';

  constructor(message: string) {
    super(message);
    this.name = 'SitespeedExecutionError';
  }
}

export interface DefaultSitespeedRunnerOptions {
  executable: string;
}

export class DefaultSitespeedRunner implements SitespeedRunner {
  constructor(private readonly options: DefaultSitespeedRunnerOptions) {}

  async run(request: SitespeedRunRequest): Promise<SitespeedRunOutput> {
    await mkdir(request.outputDirectory, { recursive: true });
    const args = [
      '--outputFolder', request.outputDirectory,
      '--browser', request.configuration.browser,
      '--browsertime.iterations', String(request.configuration.iterations),
      '--plugins.add', 'analysisstorer'
    ];
    if (request.configuration.visualMetrics) args.push('--visualMetrics');
    if (request.configuration.profile === 'mobile' || request.configuration.mobile) args.push('--mobile');
    if (request.configuration.viewport) {
      args.push(
        '--browsertime.viewPort',
        `${request.configuration.viewport.width}x${request.configuration.viewport.height}`
      );
    }
    if (request.configuration.screenshot === false) {
      args.push(
        '--browsertime.screenshot', 'false',
        '--browsertime.screenshotLCP', 'false',
        '--browsertime.screenshotLS', 'false'
      );
    }
    if (request.configuration.har === false) {
      args.push('--plugins.remove', 'harstorer');
    }
    if (request.configuration.connectivity) {
      const profile = typeof request.configuration.connectivity === 'string'
        ? request.configuration.connectivity
        : request.configuration.connectivity.profile;
      args.push('--connectivity', profile);
    }
    args.push(request.url);

    const exitCode = await this.spawnSitespeed(args);
    if (exitCode !== 0) {
      throw new SitespeedExecutionError(`Sitespeed.io exited with code ${exitCode}.`);
    }
    return { outputDirectory: request.outputDirectory, exitCode };
  }

  private spawnSitespeed(args: string[]): Promise<number> {
    return new Promise((resolve, reject) => {
      const command = this.resolveCommand();
      const child = spawn(command.executable, [...command.arguments, ...args], {
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true
      });
      let stderr = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < 4000) stderr += chunk.toString('utf8');
      });
      child.once('error', (error) => {
        reject(new SitespeedExecutionError(`Could not start Sitespeed.io: ${error.message}`));
      });
      child.once('close', (code, signal) => {
        if (code !== 0 && stderr.trim()) {
          reject(new SitespeedExecutionError(`Sitespeed.io failed${signal ? ` (${signal})` : ''}: ${stderr.trim()}`));
          return;
        }
        resolve(code ?? 1);
      });
    });
  }

  private resolveCommand(): { executable: string; arguments: string[] } {
    const configuredExecutable = this.options.executable.toLowerCase();
    const isDefaultSitespeed = configuredExecutable === 'sitespeed.io' || configuredExecutable === 'sitespeed.io.cmd';
    if (process.platform === 'win32' && isDefaultSitespeed) {
      // Windows cannot spawn npm's .cmd shim directly with shell=false. Run the
      // Sitespeed CLI JavaScript entrypoint with the current Node executable.
      const packageMain = require.resolve('sitespeed.io');
      const cliPath = path.resolve(path.dirname(packageMain), '..', 'bin', 'sitespeed.js');
      return { executable: process.execPath, arguments: [cliPath] };
    }
    return { executable: this.options.executable, arguments: [] };
  }
}
