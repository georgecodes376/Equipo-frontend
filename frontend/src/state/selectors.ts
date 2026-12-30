import { useMemo } from 'react';
import type { Reading, SensorDescriptor, SensorKind, SeriesPoint } from '../services/api/contracts';
import { effectiveState } from '../domain/alerts';
import { SENSOR_ORDER, SENSOR_PARAM, type ParamId } from '../domain/parameters';
import { classify, worst, type Level } from '../domain/status';
import { useApp } from './app-store';
import { useSettings } from './settings';
import { HOUR, isNum } from '../lib/util';

export interface Channel {
  kind: SensorKind;
  param: ParamId;
  code: string;
  sensor?: SensorDescriptor;
  state: SensorDescriptor['state'] | 'unknown';
  reading?: Reading;
  value: number | null;
  level: Level;
  live: SeriesPoint[];
  delta1h: number | null;
}

export const CODES: Record<SensorKind, string> = { temperature: 'T', ph: 'pH', tds: 'TDS', conductivity: 'CE', turbidity: 'NTU', dissolved_oxygen: 'OD' };

export function useChannels(now: number): Channel[] {
  const sensors = useApp((s) => s.sensors);
  const latest = useApp((s) => s.latest);
  const live = useApp((s) => s.live);
  const settings = useSettings();
  const bucket = Math.floor(now / 5000);
  return useMemo(() => {
    return SENSOR_ORDER.map((kind) => {
      const sensor = sensors.find((s) => s.kind === kind) ?? (kind === 'tds' ? sensors.find((s) => s.kind === 'conductivity') : undefined);
      const param = SENSOR_PARAM[kind];
      const state = sensor ? effectiveState(sensor, latest[sensor.id], now) : 'unknown';
      const reading = sensor ? latest[sensor.id] : undefined;
      const usable = state === 'online' || state === 'stale';
      const value = usable && reading && isNum(reading.v) ? reading.v : null;
      const buf = sensor ? live[sensor.id] ?? [] : [];
      let delta1h: number | null = null;
      if (value !== null && buf.length > 2) {
        const past = buf.find((p) => p.t >= now - HOUR && isNum(p.v));
        if (past && isNum(past.v) && now - past.t > 20 * 60_000) delta1h = value - past.v;
      }
      return {
        kind, param, code: CODES[kind], sensor, state, reading, value,
        level: value === null ? 'unknown' : classify(value, settings.ranges[param]),
        live: buf, delta1h,
      } as Channel;
    });
  }, [sensors, latest, live, settings.ranges, bucket]);
}

export function ecosystemLevel(channels: Channel[], loadLevel: Level | undefined): Level {
  return worst([...channels.map((c) => c.level), loadLevel ?? 'unknown']);
}
