import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChartPoint } from '../components/charts/TimeChart';
import { fetchHistory } from './runtime';
import { useApp } from './app-store';
import { isNum } from '../lib/util';

export function useSensorHistory(sensorIds: string[], rangeMs: number, stepS: number) {
  const live = useApp((s) => s.live);
  const lastUpdate = useApp((s) => s.lastUpdate);
  const connKey = useApp((s) => `${s.connection.source}|${s.connection.label}|${s.booted}`);
  const [hist, setHist] = useState<Record<string, ChartPoint[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const key = sensorIds.join(',');
  const reqRef = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), Math.max(60_000, stepS * 1000));
    return () => window.clearInterval(id);
  }, [stepS]);

  useEffect(() => {
    if (!sensorIds.length) { setLoading(false); return; }
    const req = ++reqRef.current;
    const to = Date.now();
    setLoading(true);
    Promise.all(sensorIds.map((id) => fetchHistory(id, to - rangeMs, to, stepS).then((r) => [id, r.points] as const)))
      .then((pairs) => {
        if (req !== reqRef.current) return;
        setHist(Object.fromEntries(pairs));
        setError(null);
      })
      .catch((e: Error) => req === reqRef.current && setError(e.message))
      .finally(() => req === reqRef.current && setLoading(false));
  }, [key, rangeMs, stepS, tick, connKey]);

  const data = useMemo(() => {
    const out: Record<string, ChartPoint[]> = {};
    for (const id of sensorIds) {
      const h = hist[id] ?? [];
      const lastT = h.length ? h[h.length - 1].t : 0;
      const tail: ChartPoint[] = [];
      let lastAdded = lastT;
      for (const p of live[id] ?? []) {
        if (p.t > lastAdded + stepS * 1000 * 0.9 || (p === live[id][live[id].length - 1] && p.t > lastT)) {
          tail.push({ t: p.t, v: isNum(p.v) ? p.v : null });
          lastAdded = p.t;
        }
      }
      out[id] = [...h, ...tail];
    }
    return out;
  }, [hist, live, key, stepS]);

  const to = lastUpdate ?? Date.now();
  return { data, loading, error, x: [to - rangeMs, to] as [number, number] };
}

export type Route = 'overview' | 'water' | 'bioload' | 'sensors' | 'alerts' | 'simulator' | 'config';
const ROUTES: Route[] = ['overview', 'water', 'bioload', 'sensors', 'alerts', 'simulator', 'config'];
const parse = (): Route => {
  const r = window.location.hash.replace(/^#\/?/, '').split('?')[0] as Route;
  if ((r as string) === 'settings') return 'config';
  return ROUTES.includes(r) ? r : 'overview';
};
export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (r: Route) => { window.location.hash = r; }];
}
export const navigate = (r: Route) => { window.location.hash = r; };
export { ROUTES };
