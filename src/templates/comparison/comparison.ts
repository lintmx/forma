import { diffLines as calculateLineDiff } from 'diff';

type MetricTrend = 'up' | 'down' | 'neutral';

interface ParsedMetric {
  number: number;
  prefix: string;
  suffix: string;
  decimals: number;
}

interface MetricDelta {
  label: string | null;
  trend: MetricTrend;
}

const metricPattern = /^([^\d+-]*)([+-]?\d[\d,]*(?:\.\d+)?)(.*)$/u;

function parseMetric(value: unknown): ParsedMetric | null {
  const text = String(value ?? '').trim();
  const match = text.match(metricPattern);
  if (!match) {
    return null;
  }

  const numberText = match[2]!.replaceAll(',', '');
  const number = Number(numberText);
  if (!Number.isFinite(number)) {
    return null;
  }

  const decimalPart = numberText.split('.')[1];
  return {
    number,
    prefix: match[1]!,
    suffix: match[3]!,
    decimals: decimalPart?.length ?? 0,
  };
}

function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString('en-US', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  });
}

export function calculateMetricDelta(before: unknown, after: unknown): MetricDelta {
  const beforeMetric = parseMetric(before);
  const afterMetric = parseMetric(after);
  if (!beforeMetric || !afterMetric) {
    return { label: null, trend: 'neutral' };
  }

  const difference = afterMetric.number - beforeMetric.number;
  const normalizedDifference = Object.is(difference, -0) ? 0 : difference;
  const trend: MetricTrend = normalizedDifference > 0 ? 'up' : normalizedDifference < 0 ? 'down' : 'neutral';
  const sign = normalizedDifference > 0 ? '+' : normalizedDifference < 0 ? '-' : '';
  const prefix = beforeMetric.prefix === afterMetric.prefix ? afterMetric.prefix : '';
  const suffix = beforeMetric.suffix === afterMetric.suffix ? afterMetric.suffix : '';
  const decimals = Math.max(beforeMetric.decimals, afterMetric.decimals);
  const label = `${sign}${prefix}${formatNumber(Math.abs(normalizedDifference), decimals)}${suffix}`;

  return { label, trend };
}

export interface DiffLine {
  kind: 'del' | 'add' | 'same';
  text: string;
  counterpart?: string;
}

type DiffRow = DiffLine | { kind: 'folded'; count: number };

function splitDiffChunk(value: string): string[] {
  const lines = value.split('\n');
  if (lines.at(-1) === '') {
    lines.pop();
  }
  return lines;
}

export function diffLines(before: string, after: string): DiffRow[] {
  const contextLines = 2;
  const changes = calculateLineDiff(before.replace(/\r\n?/gu, '\n'), after.replace(/\r\n?/gu, '\n'));
  const rows: DiffRow[] = [];
  let deleted: DiffLine[] = [];
  for (const [index, change] of changes.entries()) {
    if (change.removed) {
      deleted = splitDiffChunk(change.value).map(text => ({ kind: 'del', text }));
      rows.push(...deleted);
    } else if (change.added) {
      for (const [index, text] of splitDiffChunk(change.value).entries()) {
        const counterpart = deleted[index];
        if (counterpart) counterpart.counterpart = text;
        rows.push({ kind: 'add', text, counterpart: counterpart?.text });
      }
    } else {
      const lines = splitDiffChunk(change.value);
      const foldStart = index > 0 ? Math.min(contextLines, lines.length) : 0;
      const foldEnd = index < changes.length - 1 ? Math.max(foldStart, lines.length - contextLines) : lines.length;
      for (const text of lines.slice(0, foldStart)) rows.push({ kind: 'same', text });
      if (foldEnd > foldStart) rows.push({ kind: 'folded', count: foldEnd - foldStart });
      for (const text of lines.slice(foldEnd)) rows.push({ kind: 'same', text });
      deleted = [];
    }
  }
  return rows;
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return String(value);
}
