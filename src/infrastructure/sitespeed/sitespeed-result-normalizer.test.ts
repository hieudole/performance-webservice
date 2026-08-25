import { describe, expect, it } from 'vitest';
import { normalizeSitespeedResults } from './sitespeed-result-normalizer.js';

describe('Sitespeed result normalizer', () => {
  it('extracts the allowlisted metrics from JSON documents', () => {
    const normalized = normalizeSitespeedResults([
      {
        filePath: 'browsertime.pageSummary.json',
        value: {
          statistics: {
            ttfb: 180,
            firstContentfulPaint: 920,
            largestContentfulPaint: 1280,
            cumulativeLayoutShift: 0.02,
            totalBlockingTime: 80,
            speedIndex: 1100
          },
          pageXray: { requests: 62, transferSize: 1482000 }
        }
      }
    ]);

    expect(normalized.runs[0]?.metrics.performance).toEqual({
      ttfb: 180,
      fcp: 920,
      lcp: 1280,
      cls: 0.02,
      tbt: 80,
      speedIndex: 1100
    });
    expect(normalized.runs[0]?.metrics.page).toEqual({ requests: 62, transferSize: 1482000 });
    expect(normalized.summary.lcp).toBe(1280);
  });

  it('reads Sitespeed statistical summaries from analysisstorer output', () => {
    const normalized = normalizeSitespeedResults([
      {
        filePath: 'browsertime.pageSummary.json',
        value: {
          statistics: {
            timings: {
              largestContentfulPaint: { renderTime: { median: 1280 } },
              ttfb: { median: 180 }
            },
            pageinfo: { cumulativeLayoutShift: { median: 0.02 } },
            cpu: { longTasks: { totalBlockingTime: { median: 80 } } },
            paintTiming: { 'first-contentful-paint': { median: 920 } }
          }
        }
      },
      {
        filePath: 'pagexray.pageSummary.json',
        value: { statistics: { requests: { median: 62 }, transferSize: { median: 1482000 } } }
      }
    ]);

    expect(normalized.summary).toMatchObject({
      lcp: 1280,
      cls: 0.02,
      fcp: 920,
      ttfb: 180,
      tbt: 80,
      requests: 62,
      transferSize: 1482000
    });
  });

  it('keeps per-iteration runs and calculates aggregate statistics', () => {
    const normalized = normalizeSitespeedResults([
      {
        filePath: 'browsertime.run-1.json',
        iteration: 1,
        value: {
          fullyLoaded: 120,
          timings: { ttfb: 30, largestContentfulPaint: { renderTime: 100 } }
        }
      },
      {
        filePath: 'pagexray.run-1.json',
        iteration: 1,
        value: { requests: 10, transferSize: 1000 }
      },
      {
        filePath: 'browsertime.run-2.json',
        iteration: 2,
        value: {
          fullyLoaded: 160,
          timings: { ttfb: 50, largestContentfulPaint: { renderTime: 140 } }
        }
      },
      {
        filePath: 'pagexray.run-2.json',
        iteration: 2,
        value: { requests: 14, transferSize: 1400 }
      }
    ]);

    expect(normalized.runs).toHaveLength(2);
    expect(normalized.summary).toMatchObject({ lcp: 120, ttfb: 40, fullyLoaded: 140, requests: 12, transferSize: 1200 });
    expect(normalized.statistics.lcp).toMatchObject({ median: 120, mean: 120, min: 100, max: 140 });
    expect(normalized.statistics.transferSize).toMatchObject({ median: 1200, min: 1000, max: 1400 });
  });

});
