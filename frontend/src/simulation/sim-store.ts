import type { AquariumConfig } from '../services/api/contracts';
import { createStore, useStore } from '../state/store';
import { loadRaw, saveJSON, removeKey, uid, isNum, DAY } from '../lib/util';
import type { InitialSources, Scenario, Slot } from './engine';
import { populationStats } from './engine';
import type { ModelParams } from './model';
import type { AppState } from '../state/app-store';

const KEY = 'aquaos.sim.v1';

export interface SimState {
  draft: Scenario | null;
  saved: Scenario[];
  compareParam: 'nh3' | 'no2' | 'no3' | 'dO' | 'ph';
  horizonDays: number;
}

export const simStore = createStore<SimState>({
  draft: null,
  saved: [],
  compareParam: 'no3',
  horizonDays: 30,
  ...(loadRaw<Partial<SimState>>(KEY) ?? {}),
});
simStore.subscribe(() => saveJSON(KEY, simStore.get()));
export const useSim = <S,>(sel: (s: SimState) => S) => useStore(simStore, sel);

export const SLOTS: Slot[] = ['B', 'C', 'D'];
export const SLOT_COLOR: Record<Slot, string> = { A: 'var(--sc-a)', B: 'var(--sc-b)', C: 'var(--sc-c)', D: 'var(--sc-d)' };

export function nextSlot(saved: Scenario[]): Slot | null {
  return SLOTS.find((s) => !saved.some((x) => x.slot === s)) ?? null;
}

export function baselineScenario(aq: AquariumConfig, st: Pick<AppState, 'sensors' | 'latest' | 'strips' | 'connection'>, m: ModelParams, horizonDays: number): { scenario: Scenario; sources: InitialSources } {
  const sources: InitialSources = {};
  const now = Date.now();
  const sensorVal = (kind: string) => {
    const s = st.sensors.find((x) => x.kind === kind && x.installed);
    const r = s ? st.latest[s.id] : undefined;
    return r && isNum(r.v) && now - r.t < 10 * 60_000 ? r.v : undefined;
  };
  const strip = st.strips[0];
  const stripAge = strip ? Math.floor((now - strip.takenAt) / DAY) : 0;
  const stripTag = strip ? `tira de hace ${stripAge} días${strip.demo ? ' (DEMO)' : ''}` : '';
  const demo = st.connection.source === 'demo' ? ' (DEMO)' : '';

  const temp = sensorVal('temperature');
  sources.temperature = isNum(temp) ? `sensor${demo}` : 'supuesto (25 °C)';
  const phS = sensorVal('ph');
  const ph = phS ?? strip?.values.ph ?? 7;
  sources.ph = isNum(phS) ? `sensor${demo}` : isNum(strip?.values.ph) ? stripTag : 'supuesto (pH 7)';
  const pick = (k: 'kh' | 'nitrate' | 'nitrite' | 'ammonia', fallback: number, label: string, src: keyof InitialSources) => {
    const v = strip?.values[k];
    sources[src] = isNum(v) ? stripTag : `supuesto (${label})`;
    return isNum(v) ? v : fallback;
  };
  const kh = pick('kh', 4, '4 °dKH', 'kh');
  const no3 = pick('nitrate', 10, '10 mg/L', 'no3');
  const no2 = pick('nitrite', 0, '0 mg/L', 'no2');
  const nh = pick('ammonia', 0, '0 mg/L', 'ammonia');
  sources.dims = aq.lengthCm && aq.widthCm && aq.heightCm ? 'configurado' : 'estimado del volumen';
  const doS = sensorVal('dissolved_oxygen');
  sources.dissolvedO2 = isNum(doS) ? 'sensor' : 'modelo (sin sensor)';

  const req = populationStats(aq.population, m.feedRatePct).feedRequired;
  const factor = isNum(aq.feedGPerDay) && req > 0 ? aq.feedGPerDay / req : 1;
  return {
    sources,
    scenario: {
      id: 'baseline',
      slot: 'A',
      name: 'Acuario actual',
      population: aq.population.map((p) => ({ ...p })),
      feed: { mode: 'auto', factor, gPerDay: aq.feedGPerDay ?? req },
      filter: { operationPct: 100, outageHours: 0 },
      temperatureC: temp ?? 25,
      lightHours: aq.lightHours,
      water: { ph, kh, no3, no2, ammonia: nh, changePct: aq.waterChange.pct, changeEveryDays: aq.waterChange.everyDays },
      organicLoadG: 0,
      horizonDays,
    },
  };
}

export function newDraftFrom(base: Scenario, saved: Scenario[]): Scenario {
  const slot = nextSlot(saved) ?? 'D';
  return { ...structuredClone(base), id: uid(), slot, name: `Escenario ${slot}` };
}

export function setDraft(patch: Partial<Scenario> | ((d: Scenario) => Scenario)) {
  const d = simStore.get().draft;
  if (!d) return;
  simStore.set({ draft: typeof patch === 'function' ? patch(d) : { ...d, ...patch } });
}

export function saveDraft(name: string) {
  const { draft, saved } = simStore.get();
  if (!draft) return null;
  const slot = nextSlot(saved);
  if (!slot) return null;
  const sc: Scenario = { ...structuredClone(draft), id: uid(), slot, name: name || `Escenario ${slot}` };
  const nextSaved = [...saved, sc].sort((a, b) => a.slot.localeCompare(b.slot));
  const nxt = nextSlot(nextSaved);
  simStore.set({ saved: nextSaved, draft: { ...draft, id: uid(), slot: nxt ?? 'D', name: `Escenario ${nxt ?? 'D'}` } });
  return sc;
}

export function removeSaved(id: string) {
  simStore.set((s) => ({ saved: s.saved.filter((x) => x.id !== id) }));
}

export function resetSimulation() {
  removeKey(KEY);
  simStore.set({ draft: null, saved: [] });
}
