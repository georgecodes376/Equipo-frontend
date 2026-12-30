export type SensorKind = 'temperature' | 'ph' | 'tds' | 'conductivity' | 'turbidity' | 'dissolved_oxygen';

export type SensorState =
  | 'online'
  | 'stale'
  | 'offline'
  | 'calibrating'
  | 'error'
  | 'not_installed';

export type Quality = 'ok' | 'suspect' | 'missing';

export interface Reading {
  sensorId: string;
  t: number;
  v: number | null;
  q: Quality;
}

export interface SensorDescriptor {
  id: string;
  kind: SensorKind;
  label: string;
  unit: string;
  installed: boolean;
  state: SensorState;
  model?: string;
  bus?: string;
  address?: string;
  sampleIntervalS: number;
  lastSeen?: number;
  latencyMs?: number;
  error?: string;
  calibration?: { lastAt?: number; dueAt?: number; note?: string };
  lastReading?: Reading;
}

export interface SeriesPoint {
  t: number;
  v: number | null;
  q?: Quality;
}
export interface SeriesResponse {
  sensorId: string;
  unit: string;
  from: number;
  to: number;
  stepS: number;
  points: SeriesPoint[];
}

export interface SystemInfo {
  hostname: string;
  os: { name: string; version?: string; kernel?: string };
  appVersion: string;
  apiVersion: string;
  bootTime: number;
  serviceStartTime?: number;
  readingsSinceBoot?: number;
  cpuTempC?: number;
  memory?: { usedMb: number; totalMb: number };
  disk?: { usedGb: number; totalGb: number };
  network?: { ip?: string; online: boolean };
  kiosk?: boolean;
  demo?: boolean;
}

export type StripParam = 'nitrate' | 'nitrite' | 'ammonia' | 'ph' | 'gh' | 'kh' | 'chlorine';

export interface StripTestInput {
  takenAt: number;
  values: Partial<Record<StripParam, number>>;
  stripBrand?: string;
  method: 'manual' | 'camera';
  note?: string;
}
export interface StripTest extends StripTestInput {
  id: string;
  createdAt: number;
  demo?: boolean;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';
export type AlertCategory = 'out_of_range' | 'sensor' | 'sudden_change' | 'pending' | 'ecosystem' | 'system';

export interface AlertDTO {
  id: string;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  detail?: string;
  param?: string;
  sensorId?: string;
  raisedAt: number;
  resolvedAt?: number;
  ackAt?: number;
  source: 'backend' | 'frontend-rules' | 'demo';
}

export type EventKind = 'water_change' | 'feeding' | 'filter_maintenance' | 'fish_added' | 'fish_removed' | 'treatment' | 'note';
export interface EcosystemEvent {
  id: string;
  kind: EventKind;
  at: number;
  detail?: string;
  amount?: number;
  demo?: boolean;
}

export interface PopulationEntry {
  speciesId: string;
  count: number;
}
export interface AquariumConfig {
  name: string;
  volumeL: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  filter: { flowLph: number; mediaL: number; type?: string };
  plants: 'none' | 'few' | 'many';
  lightHours: number;
  feedGPerDay?: number;
  waterChange: { pct: number; everyDays: number };
  population: PopulationEntry[];
}

export type StreamEvent =
  | { type: 'reading'; data: Reading }
  | { type: 'sensor_state'; data: { sensorId: string; state: SensorState; at: number } }
  | { type: 'alert'; data: AlertDTO }
  | { type: 'heartbeat'; data: { t: number } };

export const API_ROUTES = {
  health: '/health',
  system: '/system',
  sensors: '/sensors',
  latest: '/readings/latest',
  readings: '/readings',
  stream: '/stream',
  strips: '/strip-tests',
  stripScan: '/strip-tests/scan',
  alerts: '/alerts',
  alertAck: '/alerts/:id/ack',
  events: '/events',
  aquarium: '/config/aquarium',
} as const;
