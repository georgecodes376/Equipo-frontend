import type { RangeTable } from './parameters';
import { classify, worst, type Level } from './status';
import { clamp, isNum } from '../lib/util';

export type Provenance = 'medido' | 'estimado' | 'hipotetico' | 'configurado' | 'demo';

export interface Val {
  v: number;
  prov: Provenance;
  from?: string;
  at?: number;
}

export interface LoadInputs {
  nh3?: Val;
  ammonia?: Val;
  no2?: Val;
  no3?: Val;
  dissolvedO2?: Val;
  turbidity?: Val;
  tdsTrend?: Val;
  utilization?: Val;
  space?: Val;
}

export type FactorId = keyof LoadInputs;

export interface Factor {
  id: FactorId;
  label: string;
  value?: Val;
  display: string;
  level: Level;
  pressure: number;
  weight: number;
  reason?: string;
  thresholds: string;
}

export interface LoadResult {
  level: Level;
  index: number;
  confidence: 'alta' | 'media' | 'baja' | 'hipotética';
  factors: Factor[];
  reasons: string[];
  missing: string[];
}

interface Rule {
  id: FactorId;
  label: string;
  weight: number;
  unit: string;
  decimals: number;
  level: (v: number, r: RangeTable) => Level;
  pressure: (v: number, r: RangeTable) => number;
  thresholds: (r: RangeTable) => string;
  reason: (v: number, l: Level) => string;
  missing: string;
}

const upper = (warnMax: number | undefined, v: number) => (warnMax ? clamp(v / warnMax, 0, 1.6) : 0);
const n = (v: number, d: number) => v.toLocaleString('es-MX', { maximumFractionDigits: d, minimumFractionDigits: d });

const RULES: Rule[] = [
  {
    id: 'nh3', label: 'Amoníaco libre (NH₃)', weight: 3, unit: 'mg/L', decimals: 3,
    level: (v, r) => classify(v, r.nh3_free),
    pressure: (v, r) => upper(r.nh3_free.warnMax, v),
    thresholds: (r) => `normal ≤ ${r.nh3_free.okMax}; crítico > ${r.nh3_free.warnMax} mg/L`,
    reason: (v, l) => l === 'ok' ? 'Amoníaco libre en nivel seguro' : `Amoníaco libre de ${n(v, 3)} mg/L: tóxico para los peces`,
    missing: 'Amonio total (tira) y pH/temperatura para estimar NH₃',
  },
  {
    id: 'no2', label: 'Nitrito', weight: 3, unit: 'mg/L', decimals: 1,
    level: (v, r) => classify(v, r.nitrite),
    pressure: (v, r) => upper(r.nitrite.warnMax, v),
    thresholds: (r) => `normal ≤ ${r.nitrite.okMax}; crítico > ${r.nitrite.warnMax} mg/L`,
    reason: (v, l) => l === 'ok' ? 'Sin nitrito detectable' : `Nitrito de ${n(v, 1)} mg/L: el filtro biológico no procesa toda la carga`,
    missing: 'Nitrito (tira reactiva)',
  },
  {
    id: 'utilization', label: 'Uso del filtro biológico', weight: 2, unit: '%', decimals: 0,
    level: (v) => (v < 0.6 ? 'ok' : v < 0.9 ? 'warn' : 'crit'),
    pressure: (v) => clamp(v / 0.9, 0, 1.6),
    thresholds: () => 'normal < 60 %; crítico ≥ 90 % de la capacidad estimada',
    reason: (v, l) => l === 'ok' ? `El filtro trabaja al ${Math.round(v * 100)} % de su capacidad estimada` : `El amonio producido ocupa el ${Math.round(v * 100)} % de la capacidad estimada del filtro`,
    missing: 'Datos del filtro y de la población',
  },
  {
    id: 'dissolvedO2', label: 'Oxígeno disuelto', weight: 2, unit: 'mg/L', decimals: 1,
    level: (v, r) => classify(v, r.dissolved_oxygen),
    pressure: (v, r) => {
      const okMin = r.dissolved_oxygen.okMin ?? 6;
      const warnMin = r.dissolved_oxygen.warnMin ?? 4.5;
      return clamp((okMin + 2 - v) / (okMin + 2 - warnMin), 0, 1.6);
    },
    thresholds: (r) => `normal ≥ ${r.dissolved_oxygen.okMin}; crítico < ${r.dissolved_oxygen.warnMin} mg/L`,
    reason: (v, l) => l === 'ok' ? 'Oxígeno suficiente' : `Oxígeno de ${n(v, 1)} mg/L: insuficiente para la población`,
    missing: 'Oxígeno disuelto (sensor o modelo)',
  },
  {
    id: 'no3', label: 'Nitrato', weight: 1.5, unit: 'mg/L', decimals: 0,
    level: (v, r) => classify(v, r.nitrate),
    pressure: (v, r) => upper(r.nitrate.warnMax, v),
    thresholds: (r) => `normal ≤ ${r.nitrate.okMax}; crítico > ${r.nitrate.warnMax} mg/L`,
    reason: (v, l) => l === 'ok' ? 'Nitrato bajo control' : `Nitrato acumulado de ${n(v, 0)} mg/L: faltan cambios de agua`,
    missing: 'Nitrato (tira reactiva)',
  },
  {
    id: 'space', label: 'Ocupación espacial', weight: 1, unit: '%', decimals: 0,
    level: (v) => (v < 0.75 ? 'ok' : v < 1 ? 'warn' : 'crit'),
    pressure: (v) => clamp(v, 0, 1.6),
    thresholds: () => 'normal < 75 %; crítico ≥ 100 % (índice heurístico)',
    reason: (v, l) => l === 'ok' ? `Ocupación espacial del ${Math.round(v * 100)} %` : `Ocupación espacial del ${Math.round(v * 100)} %: los peces adultos no tendrán espacio de nado suficiente`,
    missing: 'Dimensiones del acuario y población',
  },
  {
    id: 'turbidity', label: 'Turbidez', weight: 1, unit: 'NTU', decimals: 1,
    level: (v, r) => classify(v, r.turbidity),
    pressure: (v, r) => upper(r.turbidity.warnMax, v),
    thresholds: (r) => `normal ≤ ${r.turbidity.okMax}; crítico > ${r.turbidity.warnMax} NTU`,
    reason: (v, l) => l === 'ok' ? 'Agua clara' : `Turbidez de ${n(v, 1)} NTU: posible exceso de materia orgánica o floración bacteriana`,
    missing: 'Turbidez (sensor)',
  },
  {
    id: 'tdsTrend', label: 'Acumulación de sólidos', weight: 0.5, unit: 'ppm/día', decimals: 1,
    level: (v) => (v < 6 ? 'ok' : v < 12 ? 'warn' : 'crit'),
    pressure: (v) => clamp(v / 12, 0, 1.6),
    thresholds: () => 'normal < 6; crítico ≥ 12 ppm/día',
    reason: (v, l) => l === 'ok' ? `TDS estable (${n(v, 1)} ppm/día)` : `El TDS sube ${n(v, 1)} ppm por día`,
    missing: 'Historial de TDS (sensor, 48 h)',
  },
];

export function evaluateLoad(inputs: LoadInputs, ranges: RangeTable, opts: { stripAgeDays?: number; hypothetical?: boolean } = {}): LoadResult {
  const factors: Factor[] = [];
  const missing: string[] = [];
  for (const rule of RULES) {
    const val = inputs[rule.id];
    if (!val || !isNum(val.v)) {
      missing.push(rule.missing);
      factors.push({ id: rule.id, label: rule.label, display: 'sin datos', level: 'unknown', pressure: 0, weight: rule.weight, thresholds: rule.thresholds(ranges) });
      continue;
    }
    const level = rule.level(val.v, ranges);
    const display = rule.unit === '%' ? `${Math.round(val.v * 100)} %` : `${n(val.v, rule.decimals)} ${rule.unit}`;
    factors.push({
      id: rule.id, label: rule.label, value: val, display, level,
      pressure: rule.pressure(val.v, ranges), weight: rule.weight,
      reason: rule.reason(val.v, level), thresholds: rule.thresholds(ranges),
    });
  }
  const known = factors.filter((f) => f.level !== 'unknown');
  const WATER: FactorId[] = ['nh3', 'no2', 'no3', 'turbidity', 'tdsTrend'];
  const hasWaterData = opts.hypothetical || known.some((f) => WATER.includes(f.id) || (f.id === 'dissolvedO2' && f.value?.prov !== 'estimado'));
  const level = known.length && hasWaterData ? worst(known.map((f) => f.level)) : 'unknown';
  const maxP = known.reduce((m, f) => Math.max(m, f.pressure), 0);
  const wSum = known.reduce((s, f) => s + f.weight, 0) || 1;
  const mean = known.reduce((s, f) => s + f.pressure * f.weight, 0) / wSum;
  const index = Math.round(100 * clamp(0.6 * maxP + 0.4 * mean, 0, 1.6));

  const reasons = known
    .filter((f) => f.level === 'crit' || f.level === 'warn')
    .sort((a, b) => b.pressure * b.weight - a.pressure * a.weight)
    .map((f) => f.reason!)
    .filter(Boolean);
  if (!hasWaterData) reasons.unshift('No hay mediciones del agua (tiras ni sensores) para clasificar la carga');
  else if (!reasons.length && known.length) reasons.push('Todos los factores evaluados están dentro de su rango normal');

  let confidence: LoadResult['confidence'] = 'alta';
  if (opts.hypothetical) confidence = 'hipotética';
  else {
    const core = ['nh3', 'no2'].every((id) => factors.find((f) => f.id === id)?.level !== 'unknown');
    const age = opts.stripAgeDays;
    if (!core || !hasWaterData || age === undefined || age > 14) confidence = 'baja';
    else if (age > 7 || known.length < factors.length - 1) confidence = 'media';
  }
  return { level, index, confidence, factors, reasons, missing };
}
