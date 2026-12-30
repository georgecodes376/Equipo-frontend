import type { AlertDTO, Reading, SensorDescriptor, SeriesPoint, StripTest } from '../services/api/contracts';
import type { LoadResult } from './bioload';
import { PARAMS, SENSOR_PARAM, STRIP_PARAMS, type ParamId, type RangeTable } from './parameters';
import { classify } from './status';
import { DAY, MIN, isNum } from '../lib/util';

export interface RuleContext {
  now: number;
  ranges: RangeTable;
  sudden: Partial<Record<ParamId, number>>;
  stripIntervalDays: number;
  sensors: SensorDescriptor[];
  latest: Record<string, Reading>;
  live: Record<string, SeriesPoint[]>;
  strips: StripTest[];
  nh3?: number;
  load?: LoadResult;
  connection: 'connecting' | 'online' | 'degraded' | 'offline';
}

const fmtV = (p: ParamId, v: number) => `${v.toLocaleString('es-MX', { maximumFractionDigits: PARAMS[p].decimals })}${PARAMS[p].unit ? ' ' + PARAMS[p].unit : ''}`;

export function effectiveState(s: SensorDescriptor, latest: Reading | undefined, now: number): SensorDescriptor['state'] {
  if (!s.installed) return 'not_installed';
  if (s.state === 'calibrating' || s.state === 'error' || s.state === 'offline') return s.state;
  const last = latest?.v !== null && latest?.v !== undefined ? latest.t : s.lastSeen;
  const interval = Math.max(s.sampleIntervalS, 1) * 1000;
  if (!last) return 'offline';
  if (now - last > interval * 12 && now - last > 60_000) return 'offline';
  if (now - last > interval * 3 && now - last > 15_000) return 'stale';
  return s.state;
}

export function evaluateRules(c: RuleContext): AlertDTO[] {
  const out: AlertDTO[] = [];
  const add = (a: Omit<AlertDTO, 'source' | 'raisedAt'> & { raisedAt?: number }) => out.push({ raisedAt: c.now, source: 'frontend-rules', ...a });

  if (c.connection === 'offline') {
    add({ id: 'sys:connection', severity: 'critical', category: 'system', title: 'Sin conexión con el servicio de datos', detail: 'La interfaz muestra los últimos valores conocidos y reintenta la conexión automáticamente.' });
  }

  for (const s of c.sensors) {
    if (!s.installed) continue;
    const st = effectiveState(s, c.latest[s.id], c.now);
    const param = SENSOR_PARAM[s.kind];
    if (st === 'offline' || st === 'error') {
      add({ id: `sensor:${s.id}:offline`, severity: 'critical', category: 'sensor', sensorId: s.id, title: `${s.label}: sensor desconectado`, detail: s.error ?? 'No llegan lecturas. El resto del sistema sigue funcionando.' });
      continue;
    }
    if (st === 'stale') {
      add({ id: `sensor:${s.id}:stale`, severity: 'warning', category: 'sensor', sensorId: s.id, title: `${s.label}: lecturas retrasadas`, detail: 'La última lectura es más antigua de lo esperado.' });
      continue;
    }
    if (st === 'calibrating') continue;
    const r = c.latest[s.id];
    if (r && isNum(r.v)) {
      const lvl = classify(r.v, c.ranges[param]);
      if (lvl === 'warn' || lvl === 'crit') {
        add({ id: `range:${param}`, severity: lvl === 'crit' ? 'critical' : 'warning', category: 'out_of_range', param, sensorId: s.id, title: `${PARAMS[param].label} fuera de rango`, detail: `Lectura actual ${fmtV(param, r.v)}.` });
      }
    }
    const thr = c.sudden[param];
    const buf = c.live[s.id];
    if (thr && buf && buf.length > 3) {
      const nowV = buf[buf.length - 1];
      const past = buf.find((p) => p.t >= nowV.t - 30 * MIN && isNum(p.v));
      if (past && isNum(past.v) && isNum(nowV.v) && nowV.t - past.t > 10 * MIN && Math.abs(nowV.v - past.v) >= thr) {
        const d = nowV.v - past.v;
        add({ id: `sudden:${param}`, severity: 'warning', category: 'sudden_change', param, sensorId: s.id, title: `Cambio brusco de ${PARAMS[param].label.toLowerCase()}`, detail: `${d > 0 ? 'Subió' : 'Bajó'} ${fmtV(param, Math.abs(d))} en ${Math.round((nowV.t - past.t) / MIN)} min.` });
      }
    }
    if (s.calibration?.dueAt && s.calibration.dueAt - c.now < 7 * DAY) {
      const days = Math.ceil((s.calibration.dueAt - c.now) / DAY);
      add({ id: `cal:${s.id}`, severity: days < 0 ? 'warning' : 'info', category: 'pending', sensorId: s.id, raisedAt: Math.min(c.now, s.calibration.dueAt - 7 * DAY), title: `Calibración ${days < 0 ? 'vencida' : 'próxima'}: ${s.label}`, detail: days < 0 ? `Venció hace ${-days} días.` : `Vence en ${days} días.` });
    }
  }

  const last = c.strips[0];
  if (!last) {
    add({ id: 'pending:strip', severity: 'warning', category: 'pending', title: 'No hay pruebas de tiras registradas', detail: 'Registra una prueba para evaluar nitrógeno y dureza.' });
  } else {
    const age = (c.now - last.takenAt) / DAY;
    if (age > c.stripIntervalDays) {
      add({ id: 'pending:strip', severity: 'warning', category: 'pending', raisedAt: last.takenAt + c.stripIntervalDays * DAY, title: 'Prueba de tiras pendiente', detail: `La última fue hace ${Math.floor(age)} días (intervalo configurado: ${c.stripIntervalDays}).` });
    }
    for (const p of STRIP_PARAMS) {
      const v = last.values[p];
      if (!isNum(v) || p === 'ph') continue;
      const lvl = classify(v, c.ranges[p]);
      if (lvl === 'warn' || lvl === 'crit') {
        add({ id: `strip:${p}`, severity: lvl === 'crit' ? 'critical' : 'warning', category: 'out_of_range', param: p, raisedAt: last.takenAt, title: `${PARAMS[p].label} fuera de rango (tira)`, detail: `${fmtV(p, v)} en la prueba más reciente.` });
      }
    }
  }
  if (isNum(c.nh3)) {
    const lvl = classify(c.nh3, c.ranges.nh3_free);
    if (lvl === 'warn' || lvl === 'crit') add({ id: 'est:nh3', severity: lvl === 'crit' ? 'critical' : 'warning', category: 'out_of_range', param: 'nh3_free', title: 'Amoníaco libre estimado elevado', detail: `${fmtV('nh3_free', c.nh3)} (estimado con tira + pH + temperatura).` });
  }
  if (c.load && (c.load.level === 'warn' || c.load.level === 'crit')) {
    add({ id: 'eco:load', severity: c.load.level === 'crit' ? 'critical' : 'warning', category: 'ecosystem', title: `Carga biológica en ${c.load.level === 'crit' ? 'rojo' : 'amarillo'}`, detail: c.load.reasons[0] });
  }
  return out;
}
