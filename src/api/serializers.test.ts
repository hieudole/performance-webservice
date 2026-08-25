import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import type { ResultDocument } from '../domain/result.js';
import { serializeResult, serializeResultSummary, serializeSitespeedResult } from './serializers.js';

const result = {
  _id: new ObjectId(),
  taskId: new ObjectId(),
  status: 'completed',
  url: 'https://example.com',
  configuration: { browser: 'chrome', iterations: 1, profile: 'desktop', visualMetrics: false, har: true, screenshot: true },
  environment: {},
  scheduledAt: new Date(),
  sitespeedVersion: '42.0.0',
  queuedAt: new Date(),
  startedAt: new Date(),
  completedAt: new Date(),
  heartbeatAt: new Date(),
  workerId: null,
  duration: 1000,
  summary: { lcp: 1200 },
  statistics: { lcp: { median: 1200, mean: 1200, min: 1200, max: 1200 } },
  runs: [{ iteration: 1, status: 'completed', summary: { lcp: 1200 }, metrics: { performance: {}, page: {}, core: {}, extended: {}, additional: {} } }],
  runSummary: { requested: 1, successful: 1, failed: 0 },
  resultState: 'complete',
  artifacts: [],
  error: null,
  createdAt: new Date()
} as ResultDocument;

describe('result serializers', () => {
  it('omits runs by default and includes them when requested', () => {
    expect(serializeSitespeedResult(result)).not.toHaveProperty('runs');
    expect(serializeSitespeedResult(result, { full: true })).not.toHaveProperty('runs');
    expect(serializeSitespeedResult(result, { runs: true })).toHaveProperty('runs', result.runs);
    expect(serializeSitespeedResult(result, { full: true, runs: true })).toHaveProperty('runs', result.runs);
  });

  it('applies the runs option to compatibility serializers', () => {
    expect(serializeResult(result)).not.toHaveProperty('runs');
    expect(serializeResult(result, true)).toHaveProperty('runs', result.runs);
    expect(serializeResultSummary(result)).not.toHaveProperty('runs');
    expect(serializeResultSummary(result, true)).toHaveProperty('runs', result.runs);
  });
});
