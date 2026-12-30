import type { RangeSpec } from './parameters';
import { isNum } from '../lib/util';

export type Level = 'ok' | 'warn' | 'crit' | 'unknown';

export const LEVEL_RANK: Record<Level, number> = { unknown: 0, ok: 1, warn: 2, crit: 3 };
export const LEVEL_LABEL: Record<Level, string> = {
  ok: 'Normal',
  warn: 'Atención',
  crit: 'Crítico',
  unknown: 'Sin datos',
};

export function classify(v: number | null | undefined, r: RangeSpec | undefined): Level {
  if (!isNum(v) || !r) return 'unknown';
  const { okMin, okMax, warnMin, warnMax } = r;
  const inOk = (okMin === undefined || v >= okMin) && (okMax === undefined || v <= okMax);
  if (inOk) return 'ok';
  const inWarn = (warnMin === undefined || v >= warnMin) && (warnMax === undefined || v <= warnMax);
  return inWarn ? 'warn' : 'crit';
}

export function worst(levels: Level[]): Level {
  return levels.reduce<Level>((acc, l) => (LEVEL_RANK[l] > LEVEL_RANK[acc] ? l : acc), 'unknown');
}

export function rangeText(r: RangeSpec | undefined, unit: string, decimals = 1): string {
  if (!r) return '—';
  const f = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: decimals });
  const u = unit ? ` ${unit}` : '';
  if (r.okMin !== undefined && r.okMax !== undefined) return `${f(r.okMin)}–${f(r.okMax)}${u}`;
  if (r.okMax !== undefined) return `≤ ${f(r.okMax)}${u}`;
  if (r.okMin !== undefined) return `≥ ${f(r.okMin)}${u}`;
  return '—';
}
