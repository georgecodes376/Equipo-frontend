import type { AquariumConfig, EcosystemEvent, SensorDescriptor, SensorKind, StripTest } from '../api/contracts';
import { DAY, HOUR, MIN, valueNoise } from '../../lib/util';

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const NOW0 = Date.now();
export const DEMO_ANCHOR = startOfDay(NOW0) - 3 * DAY + 11 * HOUR;
export const DEMO_BOOT = NOW0 - (3 * DAY + 4 * HOUR + 12 * MIN);

const hourOfDay = (t: number) => {
  const d = new Date(t);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};
const sinceWaterChange = (t: number) => {
  const p = 7 * DAY;
  return (((t - DEMO_ANCHOR) % p) + p) % p;
};
function lightCurve(h: number) {
  const on = 10, off = 18, ramp = 0.75;
  if (h < on - ramp || h > off + ramp) return 0;
  if (h < on + ramp) return (h - (on - ramp)) / (2 * ramp);
  if (h > off - ramp) return ((off + ramp) - h) / (2 * ramp);
  return 1;
}
function dailySpike(t: number, h0: number, tauMin: number) {
  const day0 = startOfDay(t) + h0 * HOUR;
  let dt = t - day0;
  if (dt < 0) dt += DAY;
  return dt >= 0 ? Math.exp(-dt / (tauMin * MIN)) : 0;
}

export const demoSignals: Record<Exclude<SensorKind, 'conductivity' | 'dissolved_oxygen'>, (t: number) => number> = {
  temperature: (t) => {
    const h = hourOfDay(t);
    const lights = 0.35 * lightCurve(h - 1.5);
    const heaterPhase = ((t / (47 * MIN)) % 1 + 1) % 1;
    const heater = heaterPhase < 0.3 ? heaterPhase / 0.3 : 1 - (heaterPhase - 0.3) / 0.7;
    return 24.95 + lights + 0.14 * heater + 0.05 * valueNoise(t / (13 * MIN), 11);
  },
  ph: (t) => {
    const h = hourOfDay(t);
    const photo = 0.09 * lightCurve(h - 0.5);
    const drift = -0.018 * (sinceWaterChange(t) / DAY);
    return 7.12 + photo + drift + 0.012 * valueNoise(t / (9 * MIN), 23);
  },
  tds: (t) => {
    const since = sinceWaterChange(t) / DAY;
    return 214 + 4.3 * since + 1.6 * valueNoise(t / (21 * MIN), 37);
  },
  turbidity: (t) => {
    const feedAm = dailySpike(t, 9, 45) * 2.4;
    const feedPm = dailySpike(t, 19.5, 45) * 2.1;
    const wc = sinceWaterChange(t);
    const change = wc < 6 * HOUR ? 3.2 * Math.exp(-wc / (80 * MIN)) : 0;
    return Math.max(0.2, 0.85 + feedAm + feedPm + change + 0.12 * valueNoise(t / (7 * MIN), 41));
  },
};

export function demoSensors(): SensorDescriptor[] {
  const base = { installed: true, state: 'online' as const, model: 'Canal simulado', bus: 'demo', sampleIntervalS: 5 };
  return [
    { ...base, id: 'temp-1', kind: 'temperature', label: 'Temperatura del agua', unit: '°C', address: 'demo:0', calibration: { lastAt: NOW0 - 40 * DAY, dueAt: NOW0 + 140 * DAY } },
    { ...base, id: 'ph-1', kind: 'ph', label: 'pH', unit: 'pH', address: 'demo:1', calibration: { lastAt: NOW0 - 26 * DAY, dueAt: NOW0 + 4 * DAY, note: 'Calibración de 2 puntos (pH 4 y 7) recomendada cada 30 días' } },
    { ...base, id: 'tds-1', kind: 'tds', label: 'Sólidos disueltos (TDS)', unit: 'ppm', address: 'demo:2', calibration: { lastAt: NOW0 - 55 * DAY } },
    { ...base, id: 'turb-1', kind: 'turbidity', label: 'Turbidez', unit: 'NTU', address: 'demo:3', calibration: { lastAt: NOW0 - 55 * DAY } },
    { id: 'do-1', kind: 'dissolved_oxygen', label: 'Oxígeno disuelto', unit: 'mg/L', installed: false, state: 'not_installed', sampleIntervalS: 0 },
  ];
}

export const DEMO_AQUARIUM: AquariumConfig = {
  name: 'Acuario comunitario 120 L',
  volumeL: 120,
  lengthCm: 80,
  widthCm: 40,
  heightCm: 45,
  filter: { flowLph: 600, mediaL: 1.2, type: 'Filtro externo' },
  plants: 'few',
  lightHours: 8,
  feedGPerDay: 0.75,
  waterChange: { pct: 25, everyDays: 7 },
  population: [
    { speciesId: 'neon', count: 12 },
    { speciesId: 'corydoras', count: 6 },
    { speciesId: 'platy', count: 4 },
    { speciesId: 'dwarf-gourami', count: 1 },
  ],
};

export function demoStripTests(): StripTest[] {
  const rows: Array<[number, Record<string, number>]> = [
    [52, { nitrate: 10, nitrite: 0, ammonia: 0, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
    [45, { nitrate: 25, nitrite: 0, ammonia: 0.25, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
    [38, { nitrate: 25, nitrite: 0.5, ammonia: 0.5, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
    [31, { nitrate: 50, nitrite: 0, ammonia: 0.25, ph: 6.8, gh: 7, kh: 3, chlorine: 0 }],
    [24, { nitrate: 25, nitrite: 0, ammonia: 0, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
    [17, { nitrate: 25, nitrite: 0, ammonia: 0, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
    [8, { nitrate: 25, nitrite: 0, ammonia: 0.25, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }],
  ];
  return rows.map(([d, values], i) => {
    const at = startOfDay(NOW0) - d * DAY + 18 * HOUR + 20 * MIN;
    return { id: `demo-strip-${i}`, takenAt: at, createdAt: at, values, method: 'manual', stripBrand: 'Tiras 7 en 1', demo: true };
  });
}

export function demoEvents(): EcosystemEvent[] {
  const ev: EcosystemEvent[] = [];
  for (let k = 0; k < 8; k++) {
    ev.push({ id: `demo-wc-${k}`, kind: 'water_change', at: DEMO_ANCHOR - k * 7 * DAY, amount: k === 4 ? 40 : 25, detail: k === 4 ? 'Cambio mayor tras nitrato alto' : 'Cambio de agua rutinario', demo: true });
  }
  ev.push({ id: 'demo-fish', kind: 'fish_added', at: startOfDay(NOW0) - 39 * DAY + 17 * HOUR, amount: 4, detail: '4 platys', demo: true });
  ev.push({ id: 'demo-filter', kind: 'filter_maintenance', at: startOfDay(NOW0) - 20 * DAY + 12 * HOUR, detail: 'Enjuague del prefiltro con agua del acuario', demo: true });
  return ev.sort((a, b) => b.at - a.at);
}
