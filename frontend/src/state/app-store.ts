import type { AlertDTO, AquariumConfig, EcosystemEvent, Reading, SensorDescriptor, SeriesPoint, StripTest, SystemInfo } from '../services/api/contracts';
import type { LoadInputs, LoadResult } from '../domain/bioload';
import { DEFAULT_MODEL, type ModelParams } from '../simulation/model';
import { loadJSON, saveJSON } from '../lib/util';
import { createStore, useStore } from './store';

export type ConnStatus = 'connecting' | 'online' | 'degraded' | 'offline';

export interface BootStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'ok' | 'warn' | 'fail';
  detail?: string;
}

export interface AppState {
  bootSteps: BootStep[];
  booted: boolean;
  connection: {
    status: ConnStatus;
    source: 'demo' | 'api';
    label: string;
    latencyMs?: number;
    lastOkAt?: number;
    error?: string;
    stream: 'open' | 'closed';
    nextRetryAt?: number;
  };
  system?: SystemInfo;
  sensors: SensorDescriptor[];
  latest: Record<string, Reading>;
  live: Record<string, SeriesPoint[]>;
  lastUpdate?: number;
  strips: StripTest[];
  events: EcosystemEvent[];
  alerts: AlertDTO[];
  acks: Record<string, number>;
  aquarium: AquariumConfig | null;
  aquariumSource: 'api' | 'local' | 'demo';
  load?: LoadResult;
  loadInputs?: LoadInputs;
  estimates?: { utilization: number; space: number; doEstimate: number; feed: number; tanProd: number; capacity: number; turnover: number };
  tdsTrend?: number;
  demoDisconnected: string[];
}

export const appStore = createStore<AppState>({
  bootSteps: [],
  booted: false,
  connection: { status: 'connecting', source: 'demo', label: '', stream: 'closed' },
  sensors: [],
  latest: {},
  live: {},
  strips: [],
  events: [],
  alerts: [],
  acks: loadJSON<Record<string, number>>('aquaos.acks.v1', {}),
  aquarium: null,
  aquariumSource: 'demo',
  demoDisconnected: [],
});

export const useApp = <S,>(sel: (s: AppState) => S) => useStore(appStore, sel);

const MODEL_KEY = 'aquaos.model.v1';
export const modelStore = createStore<{ params: ModelParams }>({ params: loadJSON(MODEL_KEY, DEFAULT_MODEL) });
export const useModel = () => useStore(modelStore, (s) => s.params);
export function setModel(params: ModelParams) {
  modelStore.set({ params });
  saveJSON(MODEL_KEY, params);
}

export const useIsDemo = () => useStore(appStore, (s) => s.connection.source === 'demo' || s.system?.demo === true);
