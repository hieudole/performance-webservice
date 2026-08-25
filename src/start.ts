import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const childEntryPoints = [
  { name: 'api', file: fileURLToPath(new URL('./api.js', import.meta.url)) },
  { name: 'worker', file: fileURLToPath(new URL('./worker.js', import.meta.url)) }
];

const children: Array<{ name: string; process: ChildProcess }> = [];
let shuttingDown = false;

function stopChild(child: ChildProcess, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (!child.killed) child.kill(signal);
}

function shutdown(exitCode: number): void {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) stopChild(child.process);

  const forceExit = setTimeout(() => process.exit(exitCode), 120000);
  forceExit.unref();
  const exitWhenChildrenStop = () => {
    if (!children.every(({ process: child }) => child.exitCode !== null)) return;
    clearTimeout(forceExit);
    process.exit(exitCode);
  };
  for (const { process: child } of children) {
    if (child.exitCode === null) child.once('exit', exitWhenChildrenStop);
  }
  exitWhenChildrenStop();
}

for (const entryPoint of childEntryPoints) {
  const child = spawn(process.execPath, [entryPoint.file], {
    stdio: 'inherit',
    env: process.env,
    windowsHide: true
  });
  children.push({ name: entryPoint.name, process: child });
  child.once('error', (error) => {
    console.error(`[${entryPoint.name}] failed to start: ${error.message}`);
    shutdown(1);
  });
  child.once('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`[${entryPoint.name}] stopped${signal ? ` by ${signal}` : ` with code ${code ?? 1}`}`);
    shutdown(code && code > 0 ? code : 1);
  });
}

process.once('SIGINT', () => shutdown(0));
process.once('SIGTERM', () => shutdown(0));
