import 'dotenv/config';
import os from 'node:os';

export type RecoveryMode = 'requeue' | 'fail';

export interface AppConfig {
  nodeEnv: string;
  serviceVersion: string;
  host: string;
  port: number;
  logLevel: string;
  mongoUri: string;
  mongoDatabase: string;
  workerId: string;
  workerConcurrency: number;
  workerPollIntervalMs: number;
  workerHeartbeatIntervalMs: number;
  workerStaleThresholdMs: number;
  workerRecoveryMode: RecoveryMode;
  allowConcurrentResultsPerTask: boolean;
  resultStoragePath: string;
  sitespeedBin: string;
  sitespeedVersion: string;
  sitespeedXvfb: boolean;
  ssrfDnsTimeoutMs: number;
}

function getString(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value.trim() === '' ? fallback : value.trim();
}

function getPositiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

function getBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (['true', '1', 'yes'].includes(raw.toLowerCase())) return true;
  if (['false', '0', 'no'].includes(raw.toLowerCase())) return false;
  throw new Error(`${name} must be true or false`);
}

export function loadConfig(): AppConfig {
  const recoveryMode = getString('WORKER_RECOVERY_MODE', 'requeue');
  if (recoveryMode !== 'requeue' && recoveryMode !== 'fail') {
    throw new Error('WORKER_RECOVERY_MODE must be requeue or fail');
  }

  return {
    nodeEnv: getString('NODE_ENV', 'development'),
    serviceVersion: getString('SERVICE_VERSION', '1.0.0'),
    host: getString('HOST', '0.0.0.0'),
    port: getPositiveInteger('PORT', 6000),
    logLevel: getString('LOG_LEVEL', 'info'),
    mongoUri: getString('MONGODB_URI', 'mongodb://localhost:27017'),
    mongoDatabase: getString('MONGODB_DATABASE', 'sitespeed'),
    workerId: getString('WORKER_ID', `${os.hostname()}-${process.pid}`),
    workerConcurrency: getPositiveInteger('WORKER_CONCURRENCY', 1),
    workerPollIntervalMs: getPositiveInteger('WORKER_POLL_INTERVAL_MS', 1000),
    workerHeartbeatIntervalMs: getPositiveInteger('WORKER_HEARTBEAT_INTERVAL_MS', 15000),
    workerStaleThresholdMs: getPositiveInteger('WORKER_STALE_THRESHOLD_MS', 120000),
    workerRecoveryMode: recoveryMode,
    allowConcurrentResultsPerTask: getBoolean('ALLOW_CONCURRENT_RESULTS_PER_TASK', false),
    resultStoragePath: getString('RESULT_STORAGE_PATH', './result-storage'),
    sitespeedBin: getString('SITESPEED_BIN', 'sitespeed.io'),
    sitespeedVersion: getString('SITESPEED_VERSION', '42.x'),
    sitespeedXvfb: getBoolean('SITESPEED_XVFB', process.platform === 'linux'),
    ssrfDnsTimeoutMs: getPositiveInteger('SSRF_DNS_TIMEOUT_MS', 3000)
  };
}
