import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import type { TaskConfiguration } from '../../domain/task.js';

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
  xvfb?: boolean;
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
    if (this.options.xvfb ?? process.platform === 'linux') args.push('--xvfb');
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
    const configuredExecutable = this.options.executable.trim();
    if (!configuredExecutable) {
      throw new SitespeedExecutionError('SITESPEED_BIN must point to a Sitespeed.io CLI executable.');
    }

    if (process.platform === 'win32') {
      const cliScript = resolveWindowsSitespeedCli(configuredExecutable);
      if (cliScript) {
        // npm exposes global packages through .cmd/.ps1 shims on Windows. Run
        // the package's CLI entrypoint directly so no shell is required.
        return { executable: process.execPath, arguments: [cliScript] };
      }
    }

    return { executable: configuredExecutable, arguments: [] };
  }
}

function resolveWindowsSitespeedCli(configuredExecutable: string): string | undefined {
  const resolvedExecutable = findWindowsExecutable(configuredExecutable);
  const executableName = path.basename(resolvedExecutable ?? configuredExecutable).toLowerCase();

  if (executableName.endsWith('.js')) {
    const cliPath = path.resolve(resolvedExecutable ?? configuredExecutable);
    return existsSync(cliPath) ? cliPath : undefined;
  }

  if (!['sitespeed.io', 'sitespeed.io.cmd', 'sitespeed.io.ps1'].includes(executableName)) {
    return undefined;
  }

  const commandDirectory = path.dirname(resolvedExecutable ?? path.resolve(configuredExecutable));
  const candidates = [
    // Global npm installation: <npm-bin>/node_modules/sitespeed.io/bin/sitespeed.js
    path.resolve(commandDirectory, 'node_modules', 'sitespeed.io', 'bin', 'sitespeed.js'),
    // Local npm installation: <project>/node_modules/.bin/sitespeed.io.cmd
    path.resolve(commandDirectory, '..', 'sitespeed.io', 'bin', 'sitespeed.js')
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

function findWindowsExecutable(command: string): string | undefined {
  const hasDirectory = path.isAbsolute(command) || command.includes('\\') || command.includes('/');
  const candidates: string[] = [];
  const extensions = ['', '.cmd', '.exe', '.bat', '.ps1'];

  if (hasDirectory) {
    for (const extension of extensions) candidates.push(`${command}${extension}`);
  } else {
    for (const directory of (process.env.PATH ?? '').split(path.delimiter)) {
      if (!directory) continue;
      for (const extension of extensions) candidates.push(path.join(directory, `${command}${extension}`));
    }
  }

  return candidates.find((candidate) => existsSync(candidate));
}
