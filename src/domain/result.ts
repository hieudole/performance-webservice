import type { ObjectId } from 'mongodb';
import type { TaskConfiguration, Viewport } from './task.js';
import type { ResultStatus } from './result-status.js';

export interface ResultError {
  code: string;
  message: string;
}

export type NumericMetrics = Record<string, number | undefined>;

export interface PerformanceMetrics {
  /** Measurements retained for an individual SiteSpeed/Browsertime run. */
  performance: NumericMetrics;
  /** Page measurements retained for an individual run. */
  page: NumericMetrics;
  /** Stable, extensible metric groups retained for an individual run. */
  core: NumericMetrics;
  extended: NumericMetrics;
  additional: Record<string, unknown>;
}

export interface ResultSummary {
  lcp?: number;
  cls?: number;
  inp?: number;
  fcp?: number;
  ttfb?: number;
  tbt?: number;
  speedIndex?: number;
  pageLoadTime?: number;
  fullyLoaded?: number;
  firstPaint?: number;
  domInteractive?: number;
  domContentLoaded?: number;
  backEndTime?: number;
  serverResponseTime?: number;
  redirectTime?: number;
  dnsTime?: number;
  connectTime?: number;
  sslTime?: number;
  responseTime?: number;
  firstVisualChange?: number;
  lastVisualChange?: number;
  visualComplete?: number;
  visualComplete85?: number;
  visualComplete90?: number;
  visualComplete95?: number;
  visualComplete99?: number;
  visualReadiness?: number;
  perceptualSpeedIndex?: number;
  longTaskCount?: number;
  longTaskTotalDuration?: number;
  maxPotentialFID?: number;
  domElementCount?: number;
  domDepth?: number;
  iframeCount?: number;
  scriptCount?: number;
  stylesheetCount?: number;
  imageCount?: number;
  fontCount?: number;
  requests?: number;
  transferSize?: number;
  contentSize?: number;
  thirdPartyRequestCount?: number;
  thirdPartyTransferSize?: number;
  [key: string]: number | undefined;
}

export interface MetricStatistics {
  median: number;
  mean: number;
  min: number;
  max: number;
  standardDeviation?: number;
  p50?: number;
  p75?: number;
  p90?: number;
  p95?: number;
  p99?: number;
}

export type ResultStatistics = Record<string, MetricStatistics>;

export type RunStatus = 'completed' | 'failed';

export interface ResultRun {
  iteration: number;
  status: RunStatus;
  summary: ResultSummary;
  metrics: PerformanceMetrics;
  error?: ResultError;
}

export interface RunSummary {
  requested: number;
  successful: number;
  failed: number;
}

export type ResultState = 'complete' | 'partial' | 'failed';

export interface ExecutionEnvironment {
  serviceVersion?: string;
  sitespeedVersion?: string;
  browsertimeVersion?: string;
  browserName?: string;
  browserVersion?: string;
  operatingSystem?: string;
  viewport?: Viewport;
  networkProfile?: string;
}

export type ArtifactType = 'har' | 'screenshot' | 'raw';

export interface ArtifactMetadata {
  type: ArtifactType;
  contentType: string;
  size: number;
  storageKey: string;
  iteration?: number;
}

export interface ResultDocument {
  _id: ObjectId;
  taskId: ObjectId;
  status: ResultStatus;
  url: string;
  configuration: TaskConfiguration;
  environment: ExecutionEnvironment;
  scheduledAt: Date;
  sitespeedVersion: string;
  queuedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  heartbeatAt: Date | null;
  workerId: string | null;
  duration: number | null;
  summary: ResultSummary | null;
  statistics: ResultStatistics | null;
  runs: ResultRun[];
  runSummary: RunSummary;
  resultState: ResultState | null;
  artifacts: ArtifactMetadata[];
  error: ResultError | null;
  createdAt: Date;
}
