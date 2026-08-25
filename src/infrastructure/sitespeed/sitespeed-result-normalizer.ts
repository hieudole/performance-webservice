import type {
  PerformanceMetrics,
  ResultRun,
  ResultStatistics,
  ResultSummary
} from '../../domain/result.js';
import type { SitespeedResultDocument } from './sitespeed-result-reader.js';

const METRIC_ALIASES = {
  lcp: ['lcp', 'largestContentfulPaint'],
  cls: ['cls', 'cumulativeLayoutShift'],
  inp: ['inp', 'interactionToNextPaint'],
  fcp: ['fcp', 'firstContentfulPaint'],
  ttfb: ['ttfb', 'timeToFirstByte', 'responseTime'],
  tbt: ['tbt', 'totalBlockingTime'],
  speedIndex: ['speedIndex'],
  pageLoadTime: ['pageLoadTime'],
  fullyLoaded: ['fullyLoaded'],
  requests: ['requests', 'requestCount', 'numberOfRequests'],
  transferSize: ['transferSize', 'transferBytes', 'bytesIn'],
  contentSize: ['contentSize', 'decodedBodySize'],
  thirdPartyRequestCount: ['thirdPartyRequestCount', 'thirdParty'],
  thirdPartyTransferSize: ['thirdPartyTransferSize', 'thirdParty'],
  firstPaint: ['firstPaint'],
  domInteractive: ['domInteractive'],
  domContentLoaded: ['domContentLoaded', 'domContentLoadedEventEnd'],
  backEndTime: ['backEndTime'],
  serverResponseTime: ['serverResponseTime'],
  redirectTime: ['redirectTime', 'redirectionTime'],
  dnsTime: ['dnsTime', 'dns'],
  connectTime: ['connectTime', 'connect', 'serverConnectionTime'],
  sslTime: ['sslTime', 'ssl'],
  responseTime: ['responseTime', 'totalTime'],
  firstVisualChange: ['firstVisualChange'],
  lastVisualChange: ['lastVisualChange'],
  visualComplete: ['visualComplete'],
  visualComplete85: ['visualComplete85'],
  visualComplete90: ['visualComplete90'],
  visualComplete95: ['visualComplete95'],
  visualComplete99: ['visualComplete99'],
  visualReadiness: ['visualReadiness'],
  perceptualSpeedIndex: ['perceptualSpeedIndex'],
  longTaskCount: ['longTaskCount', 'tasks'],
  longTaskTotalDuration: ['longTaskTotalDuration', 'totalDuration'],
  maxPotentialFID: ['maxPotentialFID'],
  domElementCount: ['domElementCount', 'domElements'],
  domDepth: ['domDepth'],
  iframeCount: ['iframeCount', 'iframes'],
  scriptCount: ['scriptCount', 'scripts'],
  stylesheetCount: ['stylesheetCount', 'stylesheets'],
  imageCount: ['imageCount', 'images'],
  fontCount: ['fontCount', 'fonts']
} as const;

type NumericMetric = keyof typeof METRIC_ALIASES;

const CORE_METRICS: readonly NumericMetric[] = [
  'lcp',
  'cls',
  'inp',
  'tbt',
  'fcp',
  'ttfb',
  'speedIndex',
  'pageLoadTime',
  'fullyLoaded',
  'requests',
  'transferSize',
  'thirdPartyTransferSize'
];

const EXTENDED_METRICS: readonly NumericMetric[] = [
  'contentSize',
  'thirdPartyRequestCount',
  'firstPaint',
  'domInteractive',
  'domContentLoaded',
  'backEndTime',
  'serverResponseTime',
  'redirectTime',
  'dnsTime',
  'connectTime',
  'sslTime',
  'responseTime',
  'firstVisualChange',
  'lastVisualChange',
  'visualComplete',
  'visualComplete85',
  'visualComplete90',
  'visualComplete95',
  'visualComplete99',
  'visualReadiness',
  'perceptualSpeedIndex',
  'longTaskCount',
  'longTaskTotalDuration',
  'maxPotentialFID',
  'domElementCount',
  'domDepth',
  'iframeCount',
  'scriptCount',
  'stylesheetCount',
  'imageCount',
  'fontCount'
];

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function statisticValue(value: unknown): number | undefined {
  const direct = asNumber(value);
  if (direct !== undefined) return direct;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const statistic = value as Record<string, unknown>;
  for (const key of ['median', 'p50', 'value', 'mean']) {
    const number = asNumber(statistic[key]);
    if (number !== undefined) return number;
  }
  return undefined;
}

function metricValue(metric: NumericMetric, key: string, value: unknown): number | undefined {
  const normalizedKey = normalizeKey(key);
  if (metric === 'lcp' && normalizedKey === 'largestcontentfulpaint' && value && typeof value === 'object') {
    const renderTime = statisticValue((value as Record<string, unknown>).renderTime);
    if (renderTime !== undefined) return renderTime;
  }
  if (metric === 'thirdPartyTransferSize' && normalizedKey === 'thirdparty' && value && typeof value === 'object') {
    return statisticValue((value as Record<string, unknown>).transferSize);
  }
  if (metric === 'thirdPartyRequestCount' && normalizedKey === 'thirdparty' && value && typeof value === 'object') {
    return statisticValue((value as Record<string, unknown>).requests);
  }
  return statisticValue(value);
}

function collectValues(value: unknown, metric: NumericMetric, wantedKeys: Set<string>, output: number[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectValues(item, metric, wantedKeys, output);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (wantedKeys.has(normalizeKey(key))) {
      const number = metricValue(metric, key, child);
      if (number !== undefined) output.push(number);
    }
    collectValues(child, metric, wantedKeys, output);
  }
}

function firstMetric(documents: SitespeedResultDocument[], metric: NumericMetric): number | undefined {
  const values: number[] = [];
  const aliases = new Set(METRIC_ALIASES[metric].map(normalizeKey));
  for (const document of documents) {
    if (!document.value || typeof document.value !== 'object' || Array.isArray(document.value)) continue;
    for (const [key, child] of Object.entries(document.value)) {
      if (!aliases.has(normalizeKey(key))) continue;
      const number = metricValue(metric, key, child);
      if (number !== undefined) values.push(number);
    }
  }
  if (values.length > 0) return values[0];
  for (const document of documents) collectValues(document.value, metric, aliases, values);
  return values[0];
}

function pickDefined(values: Record<NumericMetric, number | undefined>, keys: readonly NumericMetric[]): Record<string, number> {
  const output: Record<string, number> = {};
  for (const key of keys) {
    if (values[key] !== undefined) output[key] = values[key];
  }
  return output;
}

function normalizeDocuments(documents: SitespeedResultDocument[]): {
  metrics: PerformanceMetrics;
  summary: ResultSummary;
} {
  const values = {} as Record<NumericMetric, number | undefined>;
  for (const metric of Object.keys(METRIC_ALIASES) as NumericMetric[]) {
    values[metric] = firstMetric(documents, metric);
  }

  const core = pickDefined(values, CORE_METRICS);
  const extended = pickDefined(values, EXTENDED_METRICS);
  const performance: Record<string, number> = {};
  const page: Record<string, number> = {};
  for (const key of [
    'lcp',
    'cls',
    'inp',
    'fcp',
    'ttfb',
    'tbt',
    'speedIndex',
    'pageLoadTime',
    'fullyLoaded',
    'firstPaint',
    'domInteractive',
    'domContentLoaded',
    'backEndTime',
    'serverResponseTime',
    'redirectTime',
    'dnsTime',
    'connectTime',
    'sslTime',
    'responseTime',
    'firstVisualChange',
    'lastVisualChange',
    'visualComplete',
    'visualComplete85',
    'visualComplete90',
    'visualComplete95',
    'visualComplete99',
    'visualReadiness',
    'perceptualSpeedIndex',
    'longTaskCount',
    'longTaskTotalDuration',
    'maxPotentialFID'
  ] as const) {
    if (values[key] !== undefined) performance[key] = values[key];
  }
  for (const key of [
    'requests',
    'transferSize',
    'contentSize',
    'thirdPartyRequestCount',
    'thirdPartyTransferSize',
    'domElementCount',
    'domDepth',
    'iframeCount',
    'scriptCount',
    'stylesheetCount',
    'imageCount',
    'fontCount'
  ] as const) {
    if (values[key] !== undefined) page[key] = values[key];
  }

  const summary: ResultSummary = { ...core, ...extended };
  return {
    metrics: {
      performance,
      page,
      core,
      extended,
      additional: collectAdditionalMetrics(documents)
    },
    summary
  };
}

function collectAdditionalMetrics(documents: SitespeedResultDocument[]): Record<string, unknown> {
  const customMetrics: Record<string, number> = {};
  const userTimings: Record<string, number> = {};

  const collectCustom = (value: unknown): void => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [key, child] of Object.entries(value)) {
      const number = asNumber(child);
      if (number !== undefined) customMetrics[key] = number;
    }
  };

  const collectUserTimings = (value: unknown): void => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const group of ['marks', 'measures']) {
      const entries = (value as Record<string, unknown>)[group];
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as Record<string, unknown>;
        if (typeof record.name !== 'string') continue;
        const number = asNumber(group === 'marks' ? record.startTime : record.duration);
        if (number !== undefined) userTimings[record.name] = number;
      }
    }
  };

  const visit = (value: unknown, key?: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
      return;
    }
    if (!value || typeof value !== 'object') return;
    if (key === 'custom') collectCustom(value);
    if (key === 'userTimings') collectUserTimings(value);
    for (const [childKey, child] of Object.entries(value)) {
      if (childKey === 'custom' || childKey === 'userTimings') {
        if (childKey === 'custom') collectCustom(child);
        else collectUserTimings(child);
        continue;
      }
      visit(child, childKey);
    }
  };

  for (const document of documents) visit(document.value);
  const network = collectNetworkBreakdown(documents);
  return {
    ...(Object.keys(customMetrics).length > 0 ? { customMetrics } : {}),
    ...(Object.keys(userTimings).length > 0 ? { userTimings } : {}),
    ...(network ? { network } : {})
  };
}

function collectNetworkBreakdown(documents: SitespeedResultDocument[]): Record<string, unknown> | undefined {
  const candidates = [...documents].sort((left, right) => (left.iteration ?? Number.MAX_SAFE_INTEGER) - (right.iteration ?? Number.MAX_SAFE_INTEGER));
  for (const document of candidates) {
    if (!document.value || typeof document.value !== 'object' || Array.isArray(document.value)) continue;
    const value = document.value as Record<string, unknown>;
    if (!value.contentTypes || typeof value.contentTypes !== 'object' || Array.isArray(value.contentTypes)) continue;
    if (typeof value.requests !== 'number' && typeof value.transferSize !== 'number' && typeof value.contentSize !== 'number') continue;

    const requests: Record<string, number> = {};
    const transferSize: Record<string, number> = {};
    const contentSize: Record<string, number> = {};
    for (const [category, categoryValue] of Object.entries(value.contentTypes)) {
      if (!categoryValue || typeof categoryValue !== 'object' || Array.isArray(categoryValue)) continue;
      const metrics = categoryValue as Record<string, unknown>;
      const requestCount = asNumber(metrics.requests);
      const transfer = asNumber(metrics.transferSize);
      const content = asNumber(metrics.contentSize);
      if (requestCount !== undefined) requests[category] = requestCount;
      if (transfer !== undefined) transferSize[category] = transfer;
      if (content !== undefined) contentSize[category] = content;
    }

    const firstParty = value.firstParty && typeof value.firstParty === 'object' && !Array.isArray(value.firstParty)
      ? value.firstParty as Record<string, unknown>
      : undefined;
    const thirdParty = value.thirdParty && typeof value.thirdParty === 'object' && !Array.isArray(value.thirdParty)
      ? value.thirdParty as Record<string, unknown>
      : undefined;
    const thirdPartyMetrics = {
      ...(asNumber(thirdParty?.requests) !== undefined ? { requests: asNumber(thirdParty?.requests) } : {}),
      ...(asNumber(thirdParty?.transferSize) !== undefined ? { transferSize: asNumber(thirdParty?.transferSize) } : {}),
      ...(asNumber(thirdParty?.contentSize) !== undefined ? { contentSize: asNumber(thirdParty?.contentSize) } : {})
    };
    return {
      requests: {
        ...(asNumber(value.requests) !== undefined ? { total: asNumber(value.requests) } : {}),
        ...requests
      },
      transferSize: {
        ...(asNumber(value.transferSize) !== undefined ? { total: asNumber(value.transferSize) } : {}),
        ...transferSize
      },
      contentSize: {
        ...(asNumber(value.contentSize) !== undefined ? { total: asNumber(value.contentSize) } : {}),
        ...contentSize
      },
      ...(firstParty ? { firstParty } : {}),
      ...(Object.keys(thirdPartyMetrics).length > 0 ? { thirdParty: thirdPartyMetrics } : {})
    };
  }
  return undefined;
}

function errorFromDocument(document: SitespeedResultDocument): { code: string; message: string } | undefined {
  const value = document.value;
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const errors = record.errors;
  if (!Array.isArray(errors) || errors.length === 0) return undefined;
  const first = errors.find((item) => typeof item === 'string' || (item && typeof item === 'object'));
  if (typeof first === 'string') return { code: 'NAVIGATION_FAILED', message: first };
  if (first && typeof first === 'object') {
    const candidate = first as Record<string, unknown>;
    return {
      code: typeof candidate.code === 'string' ? candidate.code : 'NAVIGATION_FAILED',
      message: typeof candidate.message === 'string' ? candidate.message : JSON.stringify(first)
    };
  }
  return { code: 'NAVIGATION_FAILED', message: 'The browser reported an iteration error.' };
}

function calculateStatistics(runs: ResultRun[], fallback: ResultSummary): ResultStatistics {
  const valuesByMetric = new Map<string, number[]>();
  const successfulRuns = runs.filter((run) => run.status === 'completed');
  for (const run of successfulRuns) {
    for (const [metric, value] of Object.entries(run.summary)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const values = valuesByMetric.get(metric) ?? [];
      values.push(value);
      valuesByMetric.set(metric, values);
    }
  }
  if (valuesByMetric.size === 0) {
    for (const [metric, value] of Object.entries(fallback)) {
      if (typeof value === 'number' && Number.isFinite(value)) valuesByMetric.set(metric, [value]);
    }
  }

  const statistics: ResultStatistics = {};
  for (const [metric, values] of valuesByMetric) {
    const sorted = [...values].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    statistics[metric] = {
      median,
      mean,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      standardDeviation: Math.sqrt(variance),
      p50: percentile(sorted, 0.5),
      p75: percentile(sorted, 0.75),
      p90: percentile(sorted, 0.9),
      p95: percentile(sorted, 0.95),
      p99: percentile(sorted, 0.99)
    };
  }
  return statistics;
}

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 1) return sorted[0];
  const index = (sorted.length - 1) * ratio;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function summaryFromStatistics(fallback: ResultSummary, statistics: ResultStatistics, hasSuccessfulRuns: boolean): ResultSummary {
  const summary: ResultSummary = hasSuccessfulRuns ? {} : { ...fallback };
  for (const [metric, values] of Object.entries(statistics)) summary[metric] = values.median;
  return summary;
}

export interface NormalizedSitespeedResult {
  summary: ResultSummary;
  statistics: ResultStatistics;
  runs: ResultRun[];
}

export function normalizeSitespeedResults(documents: SitespeedResultDocument[]): NormalizedSitespeedResult {
  const aggregate = normalizeDocuments(documents);
  const byIteration = new Map<number, SitespeedResultDocument[]>();
  for (const document of documents) {
    if (document.iteration === undefined) continue;
    const iterationDocuments = byIteration.get(document.iteration) ?? [];
    iterationDocuments.push(document);
    byIteration.set(document.iteration, iterationDocuments);
  }

  const runs: ResultRun[] = [...byIteration.entries()]
    .sort(([left], [right]) => left - right)
    .map(([iteration, iterationDocuments]) => {
      const normalized = normalizeDocuments(iterationDocuments);
      const errorDocument = iterationDocuments.map((document) => errorFromDocument(document)).find(Boolean);
      const hasMeasurements = Object.keys(normalized.summary).length > 0;
      const status = hasMeasurements || !errorDocument ? 'completed' : 'failed';
      return {
        iteration,
        status,
        summary: normalized.summary,
        metrics: normalized.metrics,
        ...(status === 'failed' && errorDocument ? { error: errorDocument } : {})
      };
    });

  if (runs.length === 0 && Object.keys(aggregate.summary).length > 0) {
    runs.push({
      iteration: 1,
      status: 'completed',
      summary: aggregate.summary,
      metrics: aggregate.metrics
    });
  }

  const statistics = calculateStatistics(runs, aggregate.summary);
  const summary = summaryFromStatistics(aggregate.summary, statistics, runs.some((run) => run.status === 'completed'));
  return { summary, statistics, runs };
}
