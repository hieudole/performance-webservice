export const RESULT_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;

export type ResultStatus = (typeof RESULT_STATUSES)[number];

export function isActiveResultStatus(status: ResultStatus): boolean {
  return status === 'queued' || status === 'running';
}
