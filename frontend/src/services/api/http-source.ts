import type {
  AlertDTO, AquariumConfig, EcosystemEvent, Reading, SensorDescriptor, SeriesResponse, StreamEvent, StripTest, StripTestInput, SystemInfo,
} from './contracts';
import { API_ROUTES } from './contracts';
import { NotImplementedError, type DataSource, type Health } from '../datasource';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export class HttpSource implements DataSource {
  readonly kind = 'api' as const;
  readonly label: string;
  private es: EventSource | undefined;

  constructor(private base: string, private streamPath: string = API_ROUTES.stream, private timeoutMs = 6000) {
    this.base = base.replace(/\/$/, '');
    this.label = `API local ${this.base}`;
  }

  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.base + path, {
        ...init,
        signal: ctrl.signal,
        headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
      });
      if (res.status === 501) throw new NotImplementedError(path);
      if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText} en ${path}`);
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw new ApiError(0, `Tiempo de espera agotado en ${path}`);
      throw e;
    } finally {
      window.clearTimeout(timer);
    }
  }

  async health(): Promise<Health> {
    const t0 = performance.now();
    try {
      const r = await this.req<{ status: string; version?: string }>(API_ROUTES.health);
      return { ok: r.status === 'ok' || r.status === 'degraded', latencyMs: Math.round(performance.now() - t0), version: r.version };
    } catch (e) {
      return { ok: false, latencyMs: Math.round(performance.now() - t0), error: (e as Error).message };
    }
  }
  system() { return this.req<SystemInfo>(API_ROUTES.system); }
  sensors() { return this.req<SensorDescriptor[]>(API_ROUTES.sensors); }
  latest() { return this.req<Reading[]>(API_ROUTES.latest); }
  history(sensorId: string, from: number, to: number, stepS: number) {
    const q = new URLSearchParams({ sensor: sensorId, from: String(Math.round(from)), to: String(Math.round(to)), step: String(Math.round(stepS)) });
    return this.req<SeriesResponse>(`${API_ROUTES.readings}?${q}`);
  }
  stripTests() { return this.req<StripTest[]>(`${API_ROUTES.strips}?limit=100`); }
  addStripTest(input: StripTestInput) { return this.req<StripTest>(API_ROUTES.strips, { method: 'POST', body: JSON.stringify(input) }); }
  async scanStrip(image: Blob): Promise<StripTestInput> {
    const res = await fetch(this.base + API_ROUTES.stripScan, { method: 'POST', body: image, headers: { 'Content-Type': image.type || 'image/jpeg' } });
    if (res.status === 501 || res.status === 404) throw new NotImplementedError('La lectura de tiras por cámara (OCR)');
    if (!res.ok) throw new ApiError(res.status, 'No se pudo analizar la imagen');
    return res.json();
  }
  alerts() { return this.req<AlertDTO[]>(`${API_ROUTES.alerts}?status=all`); }
  async ackAlert(id: string) { await this.req(API_ROUTES.alertAck.replace(':id', encodeURIComponent(id)), { method: 'POST' }); }
  events() { return this.req<EcosystemEvent[]>(API_ROUTES.events); }
  addEvent(e: Omit<EcosystemEvent, 'id'>) { return this.req<EcosystemEvent>(API_ROUTES.events, { method: 'POST', body: JSON.stringify(e) }); }
  async aquarium(): Promise<AquariumConfig | null> {
    try {
      return await this.req<AquariumConfig>(API_ROUTES.aquarium);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  saveAquarium(a: AquariumConfig) { return this.req<AquariumConfig>(API_ROUTES.aquarium, { method: 'PUT', body: JSON.stringify(a) }); }

  subscribe(onEvent: (e: StreamEvent) => void, onStatus: (s: 'open' | 'closed') => void): () => void {
    if (typeof EventSource === 'undefined') {
      onStatus('closed');
      return () => undefined;
    }
    const es = new EventSource(this.base + this.streamPath);
    this.es = es;
    const handle = (type: StreamEvent['type']) => (msg: MessageEvent) => {
      try {
        onEvent({ type, data: JSON.parse(msg.data) } as StreamEvent);
      } catch {
      }
    };
    es.addEventListener('reading', handle('reading'));
    es.addEventListener('sensor_state', handle('sensor_state'));
    es.addEventListener('alert', handle('alert'));
    es.addEventListener('heartbeat', handle('heartbeat'));
    es.onopen = () => onStatus('open');
    es.onerror = () => onStatus('closed');
    return () => {
      es.close();
      onStatus('closed');
    };
  }

  dispose() {
    this.es?.close();
  }
}
