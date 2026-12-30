import type { AquariumConfig, PopulationEntry } from '../services/api/contracts';
import { evaluateLoad, type LoadResult } from '../domain/bioload';
import type { RangeTable } from '../domain/parameters';
import { worst, type Level } from '../domain/status';
import { co2FromKhPh, doSaturation, DKH_TO_MG, N_TO_NH3, NH4_TO_N, NO2_TO_N, NO3_TO_N, nh3Fraction, phFromKhCo2 } from '../domain/chemistry';
import { clamp } from '../lib/util';
import { checkCompatibility, type CompatIssue } from './compat';
import type { ModelParams } from './model';
import { SPECIES_BY_ID, adultMass } from './species';

export type Slot = 'A' | 'B' | 'C' | 'D';

export interface Scenario {
  id: string;
  slot: Slot;
  name: string;
  population: PopulationEntry[];
  feed: { mode: 'auto' | 'fixed'; gPerDay: number; factor: number };
  filter: { operationPct: number; outageHours: number };
  temperatureC: number;
  lightHours: number;
  water: { ph: number; kh: number; no3: number; no2: number; ammonia: number; changePct: number; changeEveryDays: number };
  organicLoadG: number;
  horizonDays: number;
}

export type InitialSources = Partial<Record<'temperature' | 'ph' | 'kh' | 'no3' | 'no2' | 'ammonia' | 'dims' | 'dissolvedO2', string>>;

export interface SimPoint {
  day: number;
  tan: number;
  nh3: number;
  no2: number;
  no3: number;
  dO: number;
  ph: number;
  kh: number;
}

export interface SimMetrics {
  biomassG: number;
  fishCount: number;
  feedRequiredG: number;
  feedG: number;
  uneatenG: number;
  tanProdG: number;
  capacityG: number;
  utilization: number;
  turnover: number;
  recommendedTurnover: [number, number] | null;
  spaceIndex: number;
  peakNH3: number;
  peakNO2: number;
  no3Peak: number;
  no3End: number;
  minDO: number;
  phEnd: number;
  khEnd: number;
  daysToNH3Warn: number | null;
  daysToNH3Crit: number | null;
  algaeRisk: number;
  suggestedChangePct: number | null;
  extraMediaL: number | null;
}

export interface SimResult {
  scenario: Scenario;
  series: SimPoint[];
  metrics: SimMetrics;
  load: LoadResult;
  compat: CompatIssue[];
  level: Level;
  recommendations: string[];
  gaps: string[];
}

export interface TankGeometry {
  volumeL: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  estimated: boolean;
}

export function tankGeometry(a: Pick<AquariumConfig, 'volumeL' | 'lengthCm' | 'widthCm' | 'heightCm'>): TankGeometry {
  if (a.lengthCm && a.widthCm && a.heightCm) {
    return { volumeL: a.volumeL, lengthCm: a.lengthCm, widthCm: a.widthCm, heightCm: a.heightCm, estimated: false };
  }
  const L = Math.cbrt((a.volumeL * 1000) / 0.3);
  return { volumeL: a.volumeL, lengthCm: L, widthCm: L * 0.5, heightCm: L * 0.6, estimated: true };
}

export function populationStats(pop: PopulationEntry[], feedRatePct: number) {
  let biomass = 0;
  let metabMass = 0;
  let count = 0;
  let spaceDemand = 0;
  for (const p of pop) {
    const s = SPECIES_BY_ID[p.speciesId];
    if (!s || p.count <= 0) continue;
    const w = adultMass(s);
    biomass += w * p.count;
    metabMass += w * s.metab * p.count;
    count += p.count;
    spaceDemand += p.count * s.adultCm * s.adultCm * s.activity;
  }
  return { biomass, metabMass, count, spaceDemand, feedRequired: (metabMass * feedRatePct) / 100 };
}

export function simulate(sc: Scenario, aq: AquariumConfig, m: ModelParams, ranges: RangeTable, sources: InitialSources = {}): SimResult {
  const geo = tankGeometry(aq);
  const V = Math.max(aq.volumeL, 1);
  const T = sc.temperatureC;
  const stats = populationStats(sc.population, m.feedRatePct);

  const feedRequired = stats.feedRequired;
  const feedG = sc.feed.mode === 'auto' ? feedRequired * sc.feed.factor : sc.feed.gPerDay;
  const eaten = Math.min(feedG, feedRequired * m.overfeedTolerance);
  const uneaten = Math.max(0, feedG - eaten);
  const tanProd = eaten * m.proteinFraction * m.tanPerFeedProtein;

  const op = clamp(sc.filter.operationPct / 100, 0, 1);
  const area = (aq.filter.mediaL / 1000) * m.mediaSSA;
  const fT = Math.pow(m.q10, (T - 25) / 10);
  const capNominal = area * m.rateAOB * fT * m.maturity * op;
  const turnover = (aq.filter.flowLph * op) / V;
  const kLaOn = clamp(m.kLaBase + m.kLaPerTurnover * turnover, 0, m.kLaMax);
  const outageStart = 1;
  const outageEnd = outageStart + sc.filter.outageHours / 24;
  const colonyLoss = clamp(m.outageLossPerH * Math.max(0, sc.filter.outageHours - m.outageGraceH), 0, 0.8);

  const plantFactor = aq.plants === 'many' ? 1 : aq.plants === 'few' ? 0.35 : 0;
  const lightFactor = clamp(sc.lightHours / 8, 0, 1.25);
  const plantRate = m.plantUptake * plantFactor * lightFactor;

  let tan = sc.water.ammonia * NH4_TO_N;
  let no2 = sc.water.no2 * NO2_TO_N;
  let no3 = sc.water.no3 * NO3_TO_N;
  let kh = sc.water.kh;
  const co2 = co2FromKhPh(Math.max(kh, 0.1), sc.water.ph);
  let ph = sc.water.ph;
  const sat = doSaturation(T);
  let dO = sat * 0.92;
  let organic = sc.organicLoadG;

  const resp = (stats.metabMass * m.respRate * 24 * fT) / 1000;
  const stepsPerDay = 144;
  const dt = 1 / stepsPerDay;
  const totalSteps = Math.round(sc.horizonDays * stepsPerDay);
  const sampleEvery = 12;
  const series: SimPoint[] = [];
  let peakNH3 = 0, peakNO2 = 0, no3Peak = 0, minDO = Infinity;
  let daysToWarn: number | null = null, daysToCrit: number | null = null;
  const nh3Warn = ranges.nh3_free.okMax ?? 0.02;
  const nh3Crit = ranges.nh3_free.warnMax ?? 0.05;

  const push = (day: number) => {
    const fr = nh3Fraction(ph, T);
    const nh3 = tan * N_TO_NH3 * fr;
    series.push({ day, tan: tan / NH4_TO_N, nh3, no2: no2 / NO2_TO_N, no3: no3 / NO3_TO_N, dO, ph, kh });
  };
  push(0);

  for (let i = 1; i <= totalSteps; i++) {
    const day = i * dt;
    const inOutage = day > outageStart && day <= outageEnd;
    const afterOutage = day > outageEnd && sc.filter.outageHours > 0;
    const recovery = afterOutage ? clamp((day - outageEnd) / 14, 0, 1) : 1;
    const colony = afterOutage ? 1 - colonyLoss * (1 - recovery) : 1;
    const flow = inOutage ? 0 : 1;
    const fpH = clamp((ph - 5.8) / 1.0, 0.05, 1);
    const capA = area * m.rateAOB * fT * m.maturity * op * flow * colony * fpH;
    const capB = area * m.rateNOB * fT * m.maturity * op * flow * colony * fpH;

    const r1 = (capA * tan) / (m.ksAOB + tan);
    const r2 = (capB * no2) / (m.ksNOB + no2);
    const orgDecay = m.organicDecay * organic;
    const orgN = orgDecay * m.organicN;

    const upTan = Math.min(plantRate, (tan / (tan + 0.2)) * plantRate);
    const upNo3 = Math.max(0, plantRate - upTan) * (no3 / (no3 + 2));

    const prodC = ((tanProd + orgN) * 1000) / V;
    const r1C = (r1 * 1000) / V;
    const r2C = (r2 * 1000) / V;

    tan = Math.max(0, tan + (prodC - r1C - upTan) * dt);
    no2 = Math.max(0, no2 + (r1C - r2C) * dt);
    no3 = Math.max(0, no3 + (r2C - upNo3) * dt);
    organic = Math.max(0, organic + (uneaten - orgDecay) * dt);

    kh = Math.max(0.05, kh - ((m.alkPerN * r1C) / DKH_TO_MG) * dt);
    ph = clamp(phFromKhCo2(kh, co2), 4.5, 9);

    const kLa = (inOutage ? m.kLaBase : kLaOn * Math.max(colony, 0.999)) * 24;
    const demand = ((resp + r1 * m.nitrifO2 + orgDecay * m.organicBOD) * 1000) / V;
    dO = clamp(dO + (kLa * (sat - dO) - demand) * dt, 0, sat);

    if (sc.water.changePct > 0 && sc.water.changeEveryDays > 0 && i % Math.round(sc.water.changeEveryDays * stepsPerDay) === 0) {
      const p = sc.water.changePct / 100;
      tan *= 1 - p;
      no2 *= 1 - p;
      no3 = no3 * (1 - p) + m.tapNO3 * NO3_TO_N * p;
      kh = kh * (1 - p) + m.tapKH * p;
      ph = clamp(phFromKhCo2(kh, co2), 4.5, 9);
    }

    const nh3 = tan * N_TO_NH3 * nh3Fraction(ph, T);
    peakNH3 = Math.max(peakNH3, nh3);
    peakNO2 = Math.max(peakNO2, no2 / NO2_TO_N);
    no3Peak = Math.max(no3Peak, no3 / NO3_TO_N);
    minDO = Math.min(minDO, dO);
    if (daysToWarn === null && nh3 > nh3Warn) daysToWarn = day;
    if (daysToCrit === null && nh3 > nh3Crit) daysToCrit = day;
    if (i % sampleEvery === 0) push(day);
  }

  const last = series[series.length - 1];
  const utilization = capNominal > 0 ? tanProd / capNominal : tanProd > 0 ? 9.99 : 0;
  const spaceIndex = stats.spaceDemand / (geo.lengthCm * geo.widthCm * m.spaceCoef);

  let rec: [number, number] | null = null;
  for (const p of sc.population) {
    const s = SPECIES_BY_ID[p.speciesId];
    if (!s || p.count <= 0) continue;
    rec = rec ? [Math.max(rec[0], s.turnover[0]), Math.min(rec[1], s.turnover[1])] : [...s.turnover];
  }

  const target = ranges.nitrate.okMax ?? 40;
  const no3PerInterval = ((tanProd * 1000) / V / NO3_TO_N) * Math.max(1, sc.water.changeEveryDays);
  const needP = no3PerInterval / Math.max(1, target - m.tapNO3);
  const suggestedChangePct = no3Peak > target ? clamp(Math.ceil(needP * 20) * 5, 5, 60) : null;

  const capPerL = (m.mediaSSA / 1000) * m.rateAOB * fT * Math.max(m.maturity, 0.1) * Math.max(op, 0.1);
  const extraMediaL = utilization > 0.6 && capPerL > 0 ? Math.max(0, tanProd / 0.6 / capPerL - aq.filter.mediaL) : null;

  const algaeRisk = clamp(((sc.lightHours - 6) / 6) * clamp(last.no3 / 40, 0, 1.5) * (1 - 0.5 * plantFactor) + (sc.lightHours > 10 ? 0.15 : 0), 0, 1);

  const metrics: SimMetrics = {
    biomassG: stats.biomass, fishCount: stats.count, feedRequiredG: feedRequired, feedG, uneatenG: uneaten,
    tanProdG: tanProd, capacityG: capNominal, utilization, turnover, recommendedTurnover: rec, spaceIndex,
    peakNH3, peakNO2, no3Peak, no3End: last.no3, minDO, phEnd: last.ph, khEnd: last.kh,
    daysToNH3Warn: daysToWarn, daysToNH3Crit: daysToCrit, algaeRisk, suggestedChangePct, extraMediaL,
  };

  const load = evaluateLoad(
    {
      nh3: { v: peakNH3, prov: 'hipotetico', from: 'pico del escenario' },
      no2: { v: peakNO2, prov: 'hipotetico', from: 'pico del escenario' },
      no3: { v: no3Peak, prov: 'hipotetico', from: 'pico del escenario' },
      dissolvedO2: { v: minDO, prov: 'hipotetico', from: 'mínimo del escenario' },
      utilization: { v: utilization, prov: 'hipotetico', from: 'modelo' },
      space: { v: spaceIndex, prov: 'hipotetico', from: 'modelo' },
    },
    ranges,
    { hypothetical: true },
  );

  const compat = checkCompatibility(sc.population, { volumeL: V, lengthCm: geo.lengthCm, heightCm: geo.heightCm }, { tempC: T, ph: sc.water.ph });
  const compatLevel = worst(compat.map((c) => (c.level === 'info' ? 'ok' : c.level)));
  const level = worst([load.level, compatLevel === 'unknown' ? 'ok' : compatLevel]);

  const recommendations = recommend(sc, metrics, ranges, aq);
  const gaps: string[] = [];
  if (geo.estimated) gaps.push('Faltan las dimensiones del acuario: se estimaron con proporciones típicas a partir del volumen.');
  if (!sources.kh || sources.kh.startsWith('supuesto')) gaps.push('KH no medido recientemente: se supuso un valor para calcular la estabilidad del pH.');
  if (!sources.dissolvedO2 || sources.dissolvedO2.startsWith('modelo')) gaps.push('No hay sensor de oxígeno: el oxígeno inicial se supone al 92 % de saturación.');
  if (sources.no3?.includes('días') && /(\d+) días/.test(sources.no3) && Number(RegExp.$1) > 7) gaps.push(`Las condiciones iniciales de nitrógeno provienen de una tira de ${sources.no3}.`);
  if (!stats.count) gaps.push('La población del escenario está vacía.');

  return { scenario: sc, series, metrics, load, compat, level, recommendations, gaps };
}

function recommend(sc: Scenario, x: SimMetrics, ranges: RangeTable, aq: AquariumConfig): string[] {
  const r: string[] = [];
  const f = (v: number, d = 1) => v.toLocaleString('es-MX', { maximumFractionDigits: d });
  if (sc.filter.operationPct === 0) r.push('Con el filtro apagado no hay nitrificación: el amonio se acumula sin control. Restablece el filtro o aplica cambios de agua diarios.');
  else if (x.utilization >= 0.9) r.push(`La producción de amonio estimada (${f(x.tanProdG * 1000, 0)} mg N/día) supera el margen seguro del filtro. Reduce población o alimento${x.extraMediaL ? `, o añade ≈ ${f(x.extraMediaL)} L de material biológico` : ''}.`);
  else if (x.utilization >= 0.6 && x.extraMediaL) r.push(`El filtro trabaja cerca de su límite. Unos ${f(x.extraMediaL)} L más de material biológico darían margen.`);
  if (x.uneatenG > 0.01) r.push(`La ración (${f(x.feedG, 2)} g/día) supera lo que la población consume (≈ ${f(x.feedRequiredG, 2)} g/día). El sobrante se descompone y aporta amonio.`);
  if (sc.filter.outageHours > 0 && x.daysToNH3Crit !== null && x.daysToNH3Crit < 1 + sc.filter.outageHours / 24 + 2)
    r.push(`Durante el corte de ${sc.filter.outageHours} h el amoníaco libre supera el nivel crítico. Prevé aireación de respaldo y no alimentes durante el corte.`);
  if (x.suggestedChangePct) r.push(`Para mantener el nitrato bajo ${ranges.nitrate.okMax} mg/L, sube el cambio de agua a ≈ ${x.suggestedChangePct} % cada ${sc.water.changeEveryDays} días.`);
  if (x.minDO < (ranges.dissolved_oxygen.okMin ?? 6)) r.push(`El oxígeno baja a ${f(x.minDO)} mg/L. Aumenta la agitación superficial o reduce la temperatura y la población.`);
  if (x.recommendedTurnover) {
    const [lo, hi] = x.recommendedTurnover;
    if (lo > hi) r.push('Las especies elegidas prefieren corrientes muy distintas; ninguna configuración del filtro conviene a todas.');
    else if (x.turnover < lo && sc.filter.operationPct > 0) r.push(`El recambio (${f(x.turnover)} vol/h) es bajo para estas especies (≥ ${lo} vol/h). Considera un filtro de ${Math.round(lo * aq.volumeL)} L/h.`);
    else if (x.turnover > hi * 1.25) r.push(`La corriente (${f(x.turnover)} vol/h) puede ser excesiva para especies de aguas tranquilas (≤ ${hi} vol/h). Difumina la salida del filtro.`);
  }
  if (x.khEnd < 2) r.push(`El KH cae hasta ${f(x.khEnd)} °dKH: riesgo de caída brusca del pH. Aumenta los cambios de agua o usa un amortiguador.`);
  if (x.algaeRisk > 0.65) r.push('Mucha luz con nitrato alto: riesgo alto de proliferación de algas. Reduce el fotoperiodo a 6–8 h.');
  if (!r.length) r.push('El escenario se mantiene dentro de los rangos normales con los supuestos actuales.');
  return r;
}

export function currentEstimates(aq: AquariumConfig, m: ModelParams, tempC: number) {
  const geo = tankGeometry(aq);
  const V = Math.max(aq.volumeL, 1);
  const stats = populationStats(aq.population, m.feedRatePct);
  const feed = aq.feedGPerDay ?? stats.feedRequired;
  const eaten = Math.min(feed, stats.feedRequired * m.overfeedTolerance);
  const uneaten = Math.max(0, feed - eaten);
  const tanProd = eaten * m.proteinFraction * m.tanPerFeedProtein;
  const fT = Math.pow(m.q10, (tempC - 25) / 10);
  const capacity = (aq.filter.mediaL / 1000) * m.mediaSSA * m.rateAOB * fT * m.maturity;
  const utilization = capacity > 0 ? tanProd / capacity : 9.99;
  const space = stats.spaceDemand / (geo.lengthCm * geo.widthCm * m.spaceCoef);
  const turnover = aq.filter.flowLph / V;
  const kLa = clamp(m.kLaBase + m.kLaPerTurnover * turnover, 0, m.kLaMax);
  const demandMgH = stats.metabMass * m.respRate * fT + (tanProd * m.nitrifO2 * 1000) / 24 + (uneaten * m.organicDecay * m.organicBOD * 1000) / 24;
  const sat = doSaturation(tempC);
  const doEstimate = clamp(sat - demandMgH / (kLa * V), 0, sat);
  return { geo, stats, feed, tanProd, capacity, utilization, space, turnover, doEstimate, sat };
}
