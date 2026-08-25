import type { ResultDocument, ResultSummary } from '../domain/result.js';
import { mergeTaskConfiguration } from '../domain/task.js';
import type { TaskDocument } from '../infrastructure/mongodb/task.repository.js';

export function serializeTask(task: TaskDocument) {
  const configuration = mergeTaskConfiguration(undefined, task.configuration);
  return {
    id: task._id.toHexString(),
    name: task.name,
    url: task.url,
    wait: task.wait ?? 0,
    configuration,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

export function serializeSitespeedTask(task: TaskDocument) {
  const configuration = mergeTaskConfiguration(undefined, task.configuration);
  return {
    id: task._id.toHexString(),
    name: task.name,
    url: task.url,
    configuration,
    wait: task.wait ?? 0,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    deletedAt: task.deletedAt
  };
}

export function serializeResultSummary(result: ResultDocument, includeRuns = false): {
  id: string;
  taskId: string;
  status: ResultDocument['status'];
  createdAt: Date;
  queuedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  summary?: ResultSummary;
  error?: ResultDocument['error'];
  resultState?: ResultDocument['resultState'];
  runSummary?: ResultDocument['runSummary'];
  runs?: ResultDocument['runs'];
} {
  const item: ReturnType<typeof serializeResultSummary> = {
    id: result._id.toHexString(),
    taskId: result.taskId.toHexString(),
    status: result.status,
    createdAt: result.createdAt,
    queuedAt: result.queuedAt,
    startedAt: result.startedAt,
    completedAt: result.completedAt
  };
  if (result.summary) item.summary = result.summary;
  if (result.error) item.error = result.error;
  if (result.resultState !== null && result.resultState !== undefined) item.resultState = result.resultState;
  if (result.runSummary) item.runSummary = result.runSummary;
  if (includeRuns) item.runs = result.runs;
  return item;
}

export function serializeResult(result: ResultDocument, includeRuns = false) {
  return {
    id: result._id.toHexString(),
    taskId: result.taskId.toHexString(),
    task: result.taskId.toHexString(),
    date: result.completedAt ?? result.createdAt,
    status: result.status,
    url: result.url,
    configuration: result.configuration,
    sitespeedVersion: result.sitespeedVersion,
    queuedAt: result.queuedAt,
    scheduledAt: result.scheduledAt,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
    heartbeatAt: result.heartbeatAt,
    duration: result.duration,
    summary: result.summary,
    statistics: result.statistics,
    ...(includeRuns ? { runs: result.runs } : {}),
    runSummary: result.runSummary,
    resultState: result.resultState,
    environment: result.environment,
    artifacts: result.artifacts,
    error: result.error,
    createdAt: result.createdAt
  };
}

export function serializeSitespeedResult(
  result: ResultDocument,
  options: { full?: boolean; runs?: boolean } | boolean = {}
) {
  const full = typeof options === 'boolean' ? options : options.full ?? false;
  const includeRuns = typeof options === 'boolean' ? false : options.runs ?? false;
  const output = {
    id: result._id.toHexString(),
    taskId: result.taskId.toHexString(),
    status: result.status,
    createdAt: result.createdAt,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
    summary: result.summary,
    error: result.error,
    resultState: result.resultState,
    runSummary: result.runSummary,
    ...(includeRuns ? { runs: result.runs } : {})
  };

  if (!full) return output;

  return {
    ...output,
    url: result.url,
    configuration: result.configuration,
    environment: result.environment,
    sitespeedVersion: result.sitespeedVersion,
    queuedAt: result.queuedAt,
    scheduledAt: result.scheduledAt,
    heartbeatAt: result.heartbeatAt,
    duration: result.duration,
    statistics: result.statistics,
    artifacts: result.artifacts
  };
}
