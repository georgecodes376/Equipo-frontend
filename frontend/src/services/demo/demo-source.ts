import type {
  AlertDTO, AquariumConfig, EcosystemEvent, Reading, SensorDescriptor, SeriesResponse, StreamEvent, StripTest, StripTestInput, SystemInfo,
} from '../api/contracts';
import { NotImplementedError, type DataSource, type Health } from '../datasource';
import { DAY, HOUR, MIN, loadRaw, saveJSON, uid } from '../../lib/util';
import { DEMO_AQUARIUM, DEMO_BOOT, demoEvents, demoSensors, demoSignals, demoStripTests } from './generator';

const K_STRIPS = 'aquaos.demo.strips.v1';
const K_EVENTS = 'aquaos.demo.events.v1';
const K_AQUARIUM = 'aquaos.demo.aquarium.v1';
const K_ACKS = 'aquaos.demo.acks.v1';

type SignalKey = keyof typeof demoSignals;
const KIND_TO_SIGNAL: Record<string, SignalKey | undefined> = { temperature: 'temperature', ph: 'ph', tds: 'tds', turbidity: 'turbidity' };

export class DemoSource implements DataSource {
  readonly kind = 'demo' as const;
  readonly label = 'DEMO en el navegador';
  private sensorsList = demoSensors();
  private timer: number | undefined;
  private cut = new Map<string, number>();

  setDisconnected(sensorId: string, off: boolean) {
    if (off) this.cut.set(sensorId, Date.now());
    else this.cut.delete(sensorId);
  }
  disconnected() {
    return new Set(this.cut.keys());
  }

  private value(sensorId: string, t: number): number | null {
    const s = this.sensorsList.find((x) => x.id === sensorId);
    const key = s ? KIND_TO_SIGNAL[s.kind] : undefined;
    if (!s || !key || !s.installed) return null;
    const cutAt = this.cut.get(sensorId);
    if (cutAt !== undefined && t >= cutAt) return null;
    return demoSignals[key](t);
  }

  async health(): Promise<Health> {
    return { ok: true, latencyMs: 0, version: 'demo' };
  }

  async system(): Promise<SystemInfo> {
    const now = Date.now();
    return {
      hostname: 'aquaos-demo',
      os: { name: 'Linux (entorno DEMO)', kernel: '—' },
      appVersion: '0.9.0',
      apiVersion: 'v1',
      bootTime: DEMO_BOOT,
      readingsSinceBoot: Math.floor((now - DEMO_BOOT) / 5000) * 4,
      network: { online: true },
      demo: true,
    };
  }

  async sensors(): Promise<SensorDescriptor[]> {
    const now = Date.now();
    return this.sensorsList.map((s) => {
      if (!s.installed) return { ...s };
      const cutAt = this.cut.get(s.id);
      const offline = cutAt !== undefined;
      const lastSeen = offline ? cutAt : now - 1200;
      const v = this.value(s.id, lastSeen ?? now);
      return {
        ...s,
        state: offline ? (now - (cutAt ?? now) > 30_000 ? 'offline' : 'stale') : 'online',
        lastSeen,
        latencyMs: offline ? undefined : 18 + Math.round(Math.random() * 12),
        error: offline ? 'Sin respuesta del canal (desconexión simulada)' : undefined,
        lastReading: { sensorId: s.id, t: lastSeen ?? now, v, q: v === null ? 'missing' : 'ok' },
      };
    });
  }

  async latest(): Promise<Reading[]> {
    const now = Date.now();
    return this.sensorsList.filter((s) => s.installed).map((s) => {
      const v = this.value(s.id, now);
      return { sensorId: s.id, t: now, v, q: v === null ? 'missing' : 'ok' };
    });
  }

  async history(sensorId: string, from: number, to: number, stepS: number): Promise<SeriesResponse> {
    const s = this.sensorsList.find((x) => x.id === sensorId);
    const step = Math.max(5, stepS) * 1000;
    const points = [];
    const start = Math.ceil(from / step) * step;
    for (let t = start; t <= to; t += step) {
      const gap = sensorId === 'turb-1' && t > to - 2 * DAY - 40 * MIN && t < to - 2 * DAY - 12 * MIN;
      const v = gap ? null : this.value(sensorId, t);
      points.push({ t, v, q: v === null ? ('missing' as const) : ('ok' as const) });
    }
    return { sensorId, unit: s?.unit ?? '', from, to, stepS: step / 1000, points };
  }

  async stripTests(): Promise<StripTest[]> {
    const local = loadRaw<StripTest[]>(K_STRIPS) ?? [];
    return [...local, ...demoStripTests()].sort((a, b) => b.takenAt - a.takenAt);
  }

  async addStripTest(input: StripTestInput): Promise<StripTest> {
    const test: StripTest = { ...input, id: uid(), createdAt: Date.now() };
    const local = loadRaw<StripTest[]>(K_STRIPS) ?? [];
    saveJSON(K_STRIPS, [test, ...local]);
    return test;
  }

  async scanStrip(): Promise<StripTestInput> {
    throw new NotImplementedError('La lectura de tiras por cámara (OCR)');
  }

  async alerts(): Promise<AlertDTO[]> {
    const now = Date.now();
    const acks = loadRaw<Record<string, number>>(K_ACKS) ?? {};
    const list: AlertDTO[] = [
      { id: 'demo-hist-ph', severity: 'warning', category: 'sudden_change', title: 'Cambio brusco de pH', detail: 'Bajó 0.3 en 1 h después de un cambio de agua grande.', param: 'ph', raisedAt: now - 24 * DAY, resolvedAt: now - 24 * DAY + 3 * HOUR, source: 'demo' },
      { id: 'demo-hist-no3', severity: 'warning', category: 'out_of_range', title: 'Nitrato elevado en la tira', detail: '50 mg/L; se hizo un cambio de agua del 40 %.', param: 'nitrate', raisedAt: now - 31 * DAY, resolvedAt: now - 24 * DAY, source: 'demo' },
      { id: 'demo-hist-turb', severity: 'info', category: 'sensor', title: 'Turbidez sin datos durante 28 min', detail: 'El canal dejó de responder y se recuperó solo.', sensorId: 'turb-1', raisedAt: now - 2 * DAY - 40 * MIN, resolvedAt: now - 2 * DAY - 12 * MIN, source: 'demo' },
      { id: 'demo-hist-no2', severity: 'critical', category: 'out_of_range', title: 'Nitrito detectado', detail: '0.5 mg/L tras agregar 4 peces. Se redujo la alimentación.', param: 'nitrite', raisedAt: now - 38 * DAY, resolvedAt: now - 31 * DAY, source: 'demo' },
    ];
    return list.map((a) => (acks[a.id] ? { ...a, ackAt: acks[a.id] } : a));
  }

  async ackAlert(id: string): Promise<void> {
    const acks = loadRaw<Record<string, number>>(K_ACKS) ?? {};
    acks[id] = Date.now();
    saveJSON(K_ACKS, acks);
  }

  async events(): Promise<EcosystemEvent[]> {
    const local = loadRaw<EcosystemEvent[]>(K_EVENTS) ?? [];
    return [...local, ...demoEvents()].sort((a, b) => b.at - a.at);
  }

  async addEvent(e: Omit<EcosystemEvent, 'id'>): Promise<EcosystemEvent> {
    const ev = { ...e, id: uid() };
    const local = loadRaw<EcosystemEvent[]>(K_EVENTS) ?? [];
    saveJSON(K_EVENTS, [ev, ...local]);
    return ev;
  }

  async aquarium(): Promise<AquariumConfig> {
    return loadRaw<AquariumConfig>(K_AQUARIUM) ?? structuredClone(DEMO_AQUARIUM);
  }

  async saveAquarium(a: AquariumConfig): Promise<AquariumConfig> {
    saveJSON(K_AQUARIUM, a);
    return a;
  }

  subscribe(onEvent: (e: StreamEvent) => void, onStatus: (s: 'open' | 'closed') => void): () => void {
    onStatus('open');
    const tick = () => {
      const now = Date.now();
      for (const s of this.sensorsList) {
        if (!s.installed) continue;
        const v = this.value(s.id, now);
        onEvent({ type: 'reading', data: { sensorId: s.id, t: now, v, q: v === null ? 'missing' : 'ok' } });
      }
      onEvent({ type: 'heartbeat', data: { t: now } });
    };
    tick();
    this.timer = window.setInterval(tick, 5000);
    return () => {
      window.clearInterval(this.timer);
      onStatus('closed');
    };
  }

  dispose() {
    window.clearInterval(this.timer);
  }
}

export function resetDemoStorage() {
  for (const k of [K_STRIPS, K_EVENTS, K_AQUARIUM, K_ACKS]) {
    try {
      window.localStorage.removeItem(k);
    } catch {
    }
  }
}
