import type {
  AlertDTO, AquariumConfig, EcosystemEvent, Reading, SensorDescriptor, SeriesResponse, StreamEvent, StripTest, StripTestInput, SystemInfo,
} from './api/contracts';

export interface Health {
  ok: boolean;
  latencyMs: number;
  version?: string;
  error?: string;
}

export interface DataSource {
  readonly kind: 'demo' | 'api';
  readonly label: string;
  health(): Promise<Health>;
  system(): Promise<SystemInfo>;
  sensors(): Promise<SensorDescriptor[]>;
  latest(): Promise<Reading[]>;
  history(sensorId: string, from: number, to: number, stepS: number): Promise<SeriesResponse>;
  stripTests(): Promise<StripTest[]>;
  addStripTest(input: StripTestInput): Promise<StripTest>;
  scanStrip(image: Blob): Promise<StripTestInput>;
  alerts(): Promise<AlertDTO[]>;
  ackAlert(id: string): Promise<void>;
  events(): Promise<EcosystemEvent[]>;
  addEvent(e: Omit<EcosystemEvent, 'id'>): Promise<EcosystemEvent>;
  aquarium(): Promise<AquariumConfig | null>;
  saveAquarium(a: AquariumConfig): Promise<AquariumConfig>;
  subscribe(onEvent: (e: StreamEvent) => void, onStatus: (s: 'open' | 'closed') => void): () => void;
  dispose(): void;
}

export class NotImplementedError extends Error {
  constructor(what: string) {
    super(`${what} todavía no está implementado en el backend`);
    this.name = 'NotImplementedError';
  }
}
