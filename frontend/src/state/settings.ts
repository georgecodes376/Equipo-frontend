import { DEFAULT_RANGES, type ParamId, type RangeSpec, type RangeTable } from '../domain/parameters';
import { loadJSON, saveJSON } from '../lib/util';
import { createStore, useStore } from './store';

export interface RuntimeConfig {
  dataSource: 'demo' | 'api';
  apiBaseUrl: string;
  streamPath: string;
  pollIntervalMs: number;
  kiosk: boolean;
  bootScreen: boolean;
  deviceLabel: string;
}

export const DEFAULT_RUNTIME: RuntimeConfig = {
  dataSource: 'demo',
  apiBaseUrl: '/api/v1',
  streamPath: '/stream',
  pollIntervalMs: 5000,
  kiosk: false,
  bootScreen: true,
  deviceLabel: 'Acuario del laboratorio',
};

export interface Settings extends RuntimeConfig {
  units: { temperature: 'C' | 'F'; tds: 'ppm' | 'uScm'; ecFactor: number };
  ranges: RangeTable;
  appearance: { motion: 'system' | 'reduced' | 'full'; density: 'comfortable' | 'compact'; tankAnimation: boolean; hideCursorInKiosk: boolean };
  stripIntervalDays: number;
  sudden: Partial<Record<ParamId, number>>;
  hiddenSensors: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  ...DEFAULT_RUNTIME,
  units: { temperature: 'C', tds: 'ppm', ecFactor: 0.64 },
  ranges: DEFAULT_RANGES,
  appearance: { motion: 'system', density: 'comfortable', tankAnimation: true, hideCursorInKiosk: true },
  stripIntervalDays: 7,
  sudden: { temperature: 1.0, ph: 0.3, tds: 40, turbidity: 4, dissolved_oxygen: 1.5 },
  hiddenSensors: [],
};

const KEY = 'aquaos.settings.v1';

export const settingsStore = createStore<{ s: Settings; runtime: RuntimeConfig }>({ s: DEFAULT_SETTINGS, runtime: DEFAULT_RUNTIME });

export async function initSettings(): Promise<Settings> {
  let runtime = DEFAULT_RUNTIME;
  try {
    const res = await fetch('./config.json', { cache: 'no-store' });
    if (res.ok) runtime = { ...DEFAULT_RUNTIME, ...(await res.json()) };
  } catch {
  }
  const q = new URLSearchParams(window.location.search);
  if (q.get('kiosk') === '1') runtime = { ...runtime, kiosk: true };
  if (q.get('source') === 'api' || q.get('source') === 'demo') runtime = { ...runtime, dataSource: q.get('source') as 'api' | 'demo' };
  if (q.get('boot') === '0') runtime = { ...runtime, bootScreen: false };

  const saved = loadJSON<Partial<Settings>>(KEY, {});
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    ...runtime,
    ...saved,
    units: { ...DEFAULT_SETTINGS.units, ...saved.units },
    appearance: { ...DEFAULT_SETTINGS.appearance, ...saved.appearance },
    ranges: mergeRanges(saved.ranges),
    sudden: { ...DEFAULT_SETTINGS.sudden, ...saved.sudden },
  };
  if (q.get('kiosk') === '1') s.kiosk = true;
  if (q.get('source')) s.dataSource = runtime.dataSource;
  if (q.get('boot') === '0') s.bootScreen = false;
  settingsStore.set({ s, runtime });
  return s;
}

function mergeRanges(saved?: Partial<Record<ParamId, RangeSpec>>): RangeTable {
  const out = { ...DEFAULT_RANGES };
  if (saved) for (const k of Object.keys(saved) as ParamId[]) if (out[k]) out[k] = { ...out[k], ...saved[k] };
  return out;
}

export function updateSettings(patch: Partial<Settings>) {
  const s = { ...settingsStore.get().s, ...patch };
  settingsStore.set({ s });
  saveJSON(KEY, s);
}

export function resetSettings() {
  const { runtime } = settingsStore.get();
  const s = { ...DEFAULT_SETTINGS, ...runtime };
  settingsStore.set({ s });
  saveJSON(KEY, {});
}

export const useSettings = () => useStore(settingsStore, (x) => x.s);
export const useRuntime = () => useStore(settingsStore, (x) => x.runtime);
