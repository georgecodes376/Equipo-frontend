import type { RangeTable } from '../../domain/parameters';
import { classify, type Level } from '../../domain/status';
import type { Scenario, SimResult } from '../../simulation/engine';
import { SPECIES_BY_ID } from '../../simulation/species';
import { fmt } from '../../lib/util';

export interface MetricDef {
  id: string;
  label: string;
  unit: string;
  decimals: number;
  pct?: boolean;
  get: (r: SimResult) => number;
  level?: (v: number, ranges: RangeTable) => Level;
  ref?: (ranges: RangeTable) => { v: number; label: string } | undefined;
  higherIsBetter?: boolean;
}

export const METRICS: MetricDef[] = [
  { id: 'index', label: 'Índice de carga (heurístico)', unit: '', decimals: 0, get: (r) => r.load.index, level: (v) => (v < 60 ? 'ok' : v < 100 ? 'warn' : 'crit'), ref: () => ({ v: 100, label: 'crítico' }) },
  { id: 'utilization', label: 'Uso del filtro biológico', unit: '%', decimals: 0, pct: true, get: (r) => Math.min(r.metrics.utilization, 9.99), level: (v) => (v < 0.6 ? 'ok' : v < 0.9 ? 'warn' : 'crit'), ref: () => ({ v: 0.9, label: '90 %' }) },
  { id: 'peakNH3', label: 'Amoníaco libre, pico', unit: 'mg/L', decimals: 3, get: (r) => r.metrics.peakNH3, level: (v, R) => classify(v, R.nh3_free), ref: (R) => (R.nh3_free.warnMax ? { v: R.nh3_free.warnMax, label: 'crítico' } : undefined) },
  { id: 'peakNO2', label: 'Nitrito, pico', unit: 'mg/L', decimals: 2, get: (r) => r.metrics.peakNO2, level: (v, R) => classify(v, R.nitrite), ref: (R) => (R.nitrite.warnMax ? { v: R.nitrite.warnMax, label: 'crítico' } : undefined) },
  { id: 'no3Peak', label: 'Nitrato, máximo', unit: 'mg/L', decimals: 0, get: (r) => r.metrics.no3Peak, level: (v, R) => classify(v, R.nitrate), ref: (R) => (R.nitrate.okMax ? { v: R.nitrate.okMax, label: 'normal' } : undefined) },
  { id: 'minDO', label: 'Oxígeno, mínimo', unit: 'mg/L', decimals: 1, get: (r) => r.metrics.minDO, level: (v, R) => classify(v, R.dissolved_oxygen), ref: (R) => (R.dissolved_oxygen.okMin ? { v: R.dissolved_oxygen.okMin, label: 'normal' } : undefined), higherIsBetter: true },
  { id: 'phEnd', label: 'pH al final', unit: '', decimals: 2, get: (r) => r.metrics.phEnd, level: (v, R) => classify(v, R.ph) },
  { id: 'space', label: 'Ocupación espacial', unit: '%', decimals: 0, pct: true, get: (r) => r.metrics.spaceIndex, level: (v) => (v < 0.75 ? 'ok' : v < 1 ? 'warn' : 'crit'), ref: () => ({ v: 1, label: '100 %' }) },
  { id: 'feed', label: 'Alimento diario', unit: 'g/día', decimals: 2, get: (r) => r.metrics.feedG },
  { id: 'turnover', label: 'Recambio del filtro', unit: 'vol/h', decimals: 1, get: (r) => r.metrics.turnover, higherIsBetter: true },
];

export const fmtMetric = (m: MetricDef, v: number) => (m.pct ? `${fmt(v * 100, 0)} %` : `${fmt(v, m.decimals)}${m.unit ? ` ${m.unit}` : ''}`);

export function describeChanges(sc: Scenario, base: Scenario): string[] {
  const out: string[] = [];
  const ids = new Set([...sc.population, ...base.population].map((p) => p.speciesId));
  for (const id of ids) {
    const a = base.population.find((p) => p.speciesId === id)?.count ?? 0;
    const b = sc.population.find((p) => p.speciesId === id)?.count ?? 0;
    const name = SPECIES_BY_ID[id]?.common ?? id;
    if (b > a) out.push(`+${b - a} ${name}`);
    if (b < a) out.push(`−${a - b} ${name}`);
  }
  if (sc.feed.mode !== base.feed.mode || Math.abs(sc.feed.factor - base.feed.factor) > 0.01 || (sc.feed.mode === 'fixed' && Math.abs(sc.feed.gPerDay - base.feed.gPerDay) > 0.005))
    out.push(sc.feed.mode === 'fixed' ? `Alimento fijo ${fmt(sc.feed.gPerDay, 2)} g/día` : `Ración ×${fmt(sc.feed.factor / (base.feed.factor || 1), 2)}`);
  if (sc.filter.operationPct !== base.filter.operationPct) out.push(sc.filter.operationPct === 0 ? 'Filtro apagado' : `Filtro al ${sc.filter.operationPct} %`);
  if (sc.filter.outageHours > 0) out.push(`Corte de ${sc.filter.outageHours} h`);
  if (Math.abs(sc.temperatureC - base.temperatureC) > 0.05) out.push(`${fmt(sc.temperatureC, 1)} °C`);
  if (sc.lightHours !== base.lightHours) out.push(`Luz ${sc.lightHours} h/día`);
  if (sc.water.changePct !== base.water.changePct || sc.water.changeEveryDays !== base.water.changeEveryDays)
    out.push(sc.water.changePct === 0 ? 'Sin cambios de agua' : `Cambio ${sc.water.changePct} % cada ${sc.water.changeEveryDays} d`);
  const w = sc.water, bw = base.water;
  if (w.ph !== bw.ph || w.kh !== bw.kh || w.no3 !== bw.no3 || w.no2 !== bw.no2 || w.ammonia !== bw.ammonia) out.push('Condiciones iniciales del agua modificadas');
  if (sc.organicLoadG > 0) out.push(`${fmt(sc.organicLoadG, 1)} g de materia orgánica`);
  return out;
}
