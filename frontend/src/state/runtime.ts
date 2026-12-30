import type { AlertDTO, AquariumConfig, EcosystemEvent, Reading, SensorDescriptor, StreamEvent, StripTestInput } from '../services/api/contracts';
import type { DataSource } from '../services/datasource';
import { DemoSource } from '../services/demo/demo-source';
import { DEMO_AQUARIUM } from '../services/demo/generator';
import { HttpSource } from '../services/api/http-source';
import { evaluateRules, effectiveState } from '../domain/alerts';
import { evaluateLoad, type LoadInputs } from '../domain/bioload';
import { NH4_TO_N, N_TO_NH3, nh3Fraction } from '../domain/chemistry';
import { currentEstimates } from '../simulation/engine';
import { DAY, HOUR, MIN, isNum, loadRaw, saveJSON, fmtDate } from '../lib/util';
import { appStore, modelStore, type BootStep } from './app-store';
import { settingsStore, type Settings } from './settings';

const LIVE_WINDOW = 2 * HOUR;
const LOG_KEY = 'aquaos.alertlog.v1';
const LOCAL_AQ_KEY = 'aquaos.aquarium.local.v1';

let source: DataSource | null = null;
let unsub: (() => void) | null = null;
let timers: number[] = [];
let pending: Reading[] = [];
let flushScheduled = false;
let derivedTimer: number | undefined;
let retry = 0;
let generation = 0;
let ruleFirstSeen: Record<string, number> = {};
let alertLog: AlertDTO[] = loadRaw<AlertDTO[]>(LOG_KEY) ?? [];
let backendAlerts: AlertDTO[] = [];

const S = () => settingsStore.get().s;

export function getSource() {
  return source;
}

function makeSource(s: Settings): DataSource {
  return s.dataSource === 'api' ? new HttpSource(s.apiBaseUrl, s.streamPath) : new DemoSource();
}

function setStep(id: string, patch: Partial<BootStep>) {
  appStore.set((st) => ({ bootSteps: st.bootSteps.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
}

export async function startRuntime() {
  stopRuntime();
  const gen = ++generation;
  const s = S();
  source = makeSource(s);
  const src = source;
  appStore.set({
    booted: false,
    sensors: [], latest: {}, live: {}, strips: [], events: [], alerts: [], load: undefined,
    connection: { status: 'connecting', source: src.kind, label: src.label, stream: 'closed' },
    bootSteps: [
      { id: 'config', label: 'Configuración local', status: 'ok', detail: s.dataSource === 'demo' ? 'Fuente: DEMO' : `Fuente: ${s.apiBaseUrl}` },
      { id: 'api', label: 'Servicio de datos', status: 'running' },
      { id: 'sensors', label: 'Detección de sensores', status: 'pending' },
      { id: 'lab', label: 'Historial de pruebas', status: 'pending' },
      { id: 'eco', label: 'Evaluación del ecosistema', status: 'pending' },
    ],
  });

  const h = await src.health();
  if (gen !== generation) return;
  if (!h.ok) {
    setStep('api', { status: 'fail', detail: `Sin respuesta (${h.error ?? 'error'}). Se reintentará.` });
    appStore.set((st) => ({ connection: { ...st.connection, status: 'offline', error: h.error } }));
    ['sensors', 'lab', 'eco'].forEach((id) => setStep(id, { status: 'warn', detail: 'En espera de conexión' }));
    loadLocalAquarium();
    recomputeDerived();
    appStore.set({ booted: true });
    scheduleReconnect(gen);
    return;
  }
  setStep('api', { status: 'ok', detail: src.kind === 'demo' ? 'DEMO sin backend' : `En línea, ${h.latencyMs} ms` });
  appStore.set((st) => ({ connection: { ...st.connection, status: 'online', latencyMs: h.latencyMs, lastOkAt: Date.now(), error: undefined } }));
  retry = 0;

  setStep('sensors', { status: 'running' });
  try {
    const [system, sensors] = await Promise.all([src.system().catch(() => undefined), src.sensors()]);
    if (gen !== generation) return;
    appStore.set({ system, sensors });
    await preloadLive(src, sensors);
    if (gen !== generation) return;
    const installed = sensors.filter((x) => x.installed);
    const missing = sensors.length - installed.length;
    setStep('sensors', { status: 'ok', detail: `${installed.length} canales activos${missing ? `, ${missing} no instalado${missing > 1 ? 's' : ''}` : ''}` });
  } catch (e) {
    setStep('sensors', { status: 'warn', detail: (e as Error).message });
  }

  setStep('lab', { status: 'running' });
  await Promise.all([refreshStrips(src), refreshEvents(src), refreshBackendAlerts(src), refreshAquarium(src)]);
  if (gen !== generation) return;
  const strips = appStore.get().strips;
  setStep('lab', {
    status: strips.length ? 'ok' : 'warn',
    detail: strips.length ? `${strips.length} pruebas; la última del ${fmtDate(strips[0].takenAt)}` : 'Sin pruebas registradas',
  });

  await refreshTdsTrend(src);
  recomputeDerived();
  const load = appStore.get().load;
  setStep('eco', {
    status: load?.level === 'crit' ? 'fail' : load?.level === 'warn' ? 'warn' : 'ok',
    detail: load ? `Carga biológica: ${load.level === 'ok' ? 'verde' : load.level === 'warn' ? 'amarillo' : load.level === 'crit' ? 'rojo' : 'sin datos'} (confianza ${load.confidence})` : 'Sin datos suficientes',
  });

  connectStream(src, gen);
  timers.push(window.setInterval(() => healthLoop(src, gen), 10_000));
  timers.push(window.setInterval(() => src.sensors().then((sensors) => { if (gen === generation) { appStore.set({ sensors }); scheduleDerived(); } }).catch(() => undefined), 15_000));
  timers.push(window.setInterval(() => refreshTdsTrend(src).then(scheduleDerived), 30 * MIN));
  timers.push(window.setInterval(() => refreshBackendAlerts(src).then(scheduleDerived), 60_000));
  timers.push(window.setInterval(scheduleDerived, 30_000));
  appStore.set({ booted: true });
}

export function stopRuntime() {
  unsub?.();
  unsub = null;
  timers.forEach((t) => window.clearInterval(t));
  timers = [];
  source?.dispose();
}

function connectStream(src: DataSource, gen: number) {
  unsub?.();
  let pollTimer: number | undefined;
  const startPolling = () => {
    if (pollTimer) return;
    pollTimer = window.setInterval(async () => {
      try {
        const readings = await src.latest();
        if (gen !== generation) return;
        readings.forEach(queueReading);
      } catch {
      }
    }, Math.max(2000, S().pollIntervalMs));
    timers.push(pollTimer);
  };
  const stopPolling = () => {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = undefined;
  };
  unsub = src.subscribe(
    (e: StreamEvent) => {
      if (gen !== generation) return;
      if (e.type === 'reading') queueReading(e.data);
      else if (e.type === 'sensor_state') {
        appStore.set((st) => ({ sensors: st.sensors.map((x) => (x.id === e.data.sensorId ? { ...x, state: e.data.state } : x)) }));
        scheduleDerived();
      } else if (e.type === 'alert') {
        backendAlerts = [e.data, ...backendAlerts.filter((a) => a.id !== e.data.id)];
        scheduleDerived();
      }
    },
    (status) => {
      if (gen !== generation) return;
      appStore.set((st) => ({ connection: { ...st.connection, stream: status, status: st.connection.status === 'offline' ? 'offline' : status === 'open' ? 'online' : 'degraded' } }));
      if (status === 'closed') startPolling();
      else stopPolling();
    },
  );
}

async function healthLoop(src: DataSource, gen: number) {
  const h = await src.health();
  if (gen !== generation) return;
  appStore.set((st) => ({
    connection: {
      ...st.connection,
      status: h.ok ? (st.connection.stream === 'open' ? 'online' : 'degraded') : 'offline',
      latencyMs: h.ok ? h.latencyMs : st.connection.latencyMs,
      lastOkAt: h.ok ? Date.now() : st.connection.lastOkAt,
      error: h.ok ? undefined : h.error,
    },
  }));
  scheduleDerived();
}

function scheduleReconnect(gen: number) {
  const delay = Math.min(30_000, 2000 * Math.pow(2, retry++));
  appStore.set((st) => ({ connection: { ...st.connection, nextRetryAt: Date.now() + delay } }));
  const t = window.setTimeout(async () => {
    if (gen !== generation || !source) return;
    const h = await source.health();
    if (gen !== generation) return;
    if (h.ok) startRuntime();
    else scheduleReconnect(gen);
  }, delay);
  timers.push(t);
}

export function retryNow() {
  retry = 0;
  startRuntime();
}

async function preloadLive(src: DataSource, sensors: SensorDescriptor[]) {
  const now = Date.now();
  const live: Record<string, { t: number; v: number | null }[]> = {};
  const latest: Record<string, Reading> = {};
  await Promise.all(
    sensors.filter((s) => s.installed).map(async (s) => {
      try {
        const r = await src.history(s.id, now - LIVE_WINDOW, now, 60);
        live[s.id] = r.points;
      } catch {
        live[s.id] = [];
      }
      if (s.lastReading) latest[s.id] = s.lastReading;
    }),
  );
  appStore.set({ live, latest, lastUpdate: now });
}

function queueReading(r: Reading) {
  pending.push(r);
  if (flushScheduled) return;
  flushScheduled = true;
  window.setTimeout(flush, 50);
}

function flush() {
  flushScheduled = false;
  if (!pending.length) return;
  const batch = pending;
  pending = [];
  appStore.set((st) => {
    const latest = { ...st.latest };
    const live = { ...st.live };
    let lastUpdate = st.lastUpdate ?? 0;
    for (const r of batch) {
      if (r.v !== null) latest[r.sensorId] = r;
      const buf = (live[r.sensorId] ?? []).filter((p) => p.t > r.t - LIVE_WINDOW);
      buf.push({ t: r.t, v: r.v });
      live[r.sensorId] = buf;
      if (r.v !== null) lastUpdate = Math.max(lastUpdate, r.t);
    }
    return { latest, live, lastUpdate };
  });
  scheduleDerived();
}

async function refreshTdsTrend(src: DataSource) {
  const tds = appStore.get().sensors.find((s) => s.kind === 'tds' && s.installed);
  if (!tds) return;
  try {
    const now = Date.now();
    const r = await src.history(tds.id, now - DAY, now, 900);
    const pts = r.points.filter((p) => isNum(p.v)) as { t: number; v: number }[];
    if (pts.length < 20) return;
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p.t, 0) / n;
    const my = pts.reduce((s, p) => s + p.v, 0) / n;
    const num = pts.reduce((s, p) => s + (p.t - mx) * (p.v - my), 0);
    const den = pts.reduce((s, p) => s + (p.t - mx) ** 2, 0);
    appStore.set({ tdsTrend: den ? (num / den) * DAY : undefined });
  } catch {
  }
}

async function refreshStrips(src: DataSource) {
  try {
    appStore.set({ strips: (await src.stripTests()).sort((a, b) => b.takenAt - a.takenAt) });
  } catch {
  }
}
async function refreshEvents(src: DataSource) {
  try {
    appStore.set({ events: (await src.events()).sort((a, b) => b.at - a.at) });
  } catch {
  }
}
async function refreshBackendAlerts(src: DataSource) {
  try {
    backendAlerts = await src.alerts();
  } catch {
  }
}
function loadLocalAquarium() {
  const local = loadRaw<AquariumConfig>(LOCAL_AQ_KEY);
  appStore.set({ aquarium: local ?? structuredClone(DEMO_AQUARIUM), aquariumSource: local ? 'local' : 'demo' });
}
async function refreshAquarium(src: DataSource) {
  try {
    const a = await src.aquarium();
    if (a) {
      appStore.set({ aquarium: a, aquariumSource: src.kind === 'demo' ? (loadRaw('aquaos.demo.aquarium.v1') ? 'local' : 'demo') : 'api' });
      return;
    }
  } catch {
  }
  loadLocalAquarium();
}

export async function addStripTest(input: StripTestInput) {
  if (!source) throw new Error('Sin fuente de datos');
  await source.addStripTest(input);
  await refreshStrips(source);
  recomputeDerived();
}
export async function addEvent(e: Omit<EcosystemEvent, 'id'>) {
  if (!source) throw new Error('Sin fuente de datos');
  await source.addEvent(e);
  await refreshEvents(source);
}
export async function saveAquarium(a: AquariumConfig) {
  if (source && appStore.get().aquariumSource !== 'local' && source.kind === 'api') {
    try {
      await source.saveAquarium(a);
      appStore.set({ aquarium: a, aquariumSource: 'api' });
      recomputeDerived();
      return 'api' as const;
    } catch {
    }
  }
  if (source?.kind === 'demo') await source.saveAquarium(a);
  else saveJSON(LOCAL_AQ_KEY, a);
  appStore.set({ aquarium: a, aquariumSource: 'local' });
  recomputeDerived();
  return 'local' as const;
}
export async function ackAlert(id: string) {
  const a = appStore.get().alerts.find((x) => x.id === id);
  if (a && (a.source === 'backend' || a.source === 'demo') && source) {
    try {
      await source.ackAlert(id);
    } catch {
    }
  }
  const acks = { ...appStore.get().acks, [id]: Date.now() };
  appStore.set({ acks });
  saveJSON('aquaos.acks.v1', acks);
  recomputeDerived();
}
export function setDemoDisconnect(sensorId: string, off: boolean) {
  if (source instanceof DemoSource) {
    source.setDisconnected(sensorId, off);
    appStore.set({ demoDisconnected: [...source.disconnected()] });
    source.sensors().then((sensors) => {
      appStore.set({ sensors });
      scheduleDerived();
    });
  }
}
export function fetchHistory(sensorId: string, from: number, to: number, stepS: number) {
  if (!source) return Promise.reject(new Error('Sin fuente de datos'));
  return source.history(sensorId, from, to, stepS);
}

export function scheduleDerived() {
  if (derivedTimer) return;
  derivedTimer = window.setTimeout(() => {
    derivedTimer = undefined;
    recomputeDerived();
  }, 400);
}

export function recomputeDerived() {
  const st = appStore.get();
  const s = S();
  const now = Date.now();
  const bySensorKind = (k: string) => st.sensors.find((x) => x.kind === k && x.installed);
  const valOf = (k: string) => {
    const sen = bySensorKind(k);
    if (!sen) return undefined;
    const state = effectiveState(sen, st.latest[sen.id], now);
    const r = st.latest[sen.id];
    return state === 'online' || state === 'stale' ? (r && isNum(r.v) ? r : undefined) : undefined;
  };
  const prov = st.connection.source === 'demo' || st.system?.demo ? 'demo' : 'medido';
  const strip = st.strips[0];
  const stripAgeDays = strip ? (now - strip.takenAt) / DAY : undefined;
  const stripFrom = strip ? `tira del ${fmtDate(strip.takenAt)}` : undefined;
  const stripProv = strip?.demo ? 'demo' : 'medido';
  const temp = valOf('temperature');
  const ph = valOf('ph');
  const turb = valOf('turbidity');
  const dO = valOf('dissolved_oxygen');

  const inputs: LoadInputs = {};
  const tempC = temp?.v ?? 25;
  const phV = ph?.v ?? strip?.values.ph;
  if (strip && isNum(strip.values.ammonia) && isNum(phV)) {
    const nh3 = strip.values.ammonia * NH4_TO_N * N_TO_NH3 * nh3Fraction(phV, tempC);
    inputs.nh3 = { v: nh3, prov: 'estimado', from: `${stripFrom} + pH ${ph ? 'del sensor' : 'de la tira'} + temperatura`, at: strip.takenAt };
    inputs.ammonia = { v: strip.values.ammonia, prov: stripProv, from: stripFrom, at: strip.takenAt };
  }
  if (strip && isNum(strip.values.nitrite)) inputs.no2 = { v: strip.values.nitrite, prov: stripProv, from: stripFrom, at: strip.takenAt };
  if (strip && isNum(strip.values.nitrate)) inputs.no3 = { v: strip.values.nitrate, prov: stripProv, from: stripFrom, at: strip.takenAt };
  if (turb) inputs.turbidity = { v: turb.v as number, prov, from: 'sensor de turbidez', at: turb.t };
  if (isNum(st.tdsTrend)) inputs.tdsTrend = { v: Math.max(0, st.tdsTrend), prov: 'estimado', from: 'tendencia de 24 h del sensor TDS' };

  let estimates = st.estimates;
  if (st.aquarium) {
    const e = currentEstimates(st.aquarium, modelStore.get().params, tempC);
    estimates = { utilization: e.utilization, space: e.space, doEstimate: e.doEstimate, feed: e.feed, tanProd: e.tanProd, capacity: e.capacity, turnover: e.turnover };
    inputs.utilization = { v: e.utilization, prov: 'estimado', from: 'modelo con la población y el filtro configurados' };
    inputs.space = { v: e.space, prov: 'estimado', from: 'población configurada y dimensiones del acuario' };
    if (!dO) inputs.dissolvedO2 = { v: e.doEstimate, prov: 'estimado', from: 'modelo (no hay sensor de oxígeno)' };
  }
  if (dO) inputs.dissolvedO2 = { v: dO.v as number, prov, from: 'sensor de oxígeno', at: dO.t };

  const load = evaluateLoad(inputs, s.ranges, { stripAgeDays });

  const active = evaluateRules({
    now, ranges: s.ranges, sudden: s.sudden, stripIntervalDays: s.stripIntervalDays,
    sensors: st.sensors, latest: st.latest, live: st.live, strips: st.strips,
    nh3: inputs.nh3?.v, load, connection: st.connection.status,
  });
  const activeIds = new Set(active.map((a) => a.id));
  for (const a of active) {
    if (!ruleFirstSeen[a.id]) ruleFirstSeen[a.id] = a.raisedAt ?? now;
    a.raisedAt = Math.min(a.raisedAt, ruleFirstSeen[a.id]);
  }
  let logChanged = false;
  for (const id of Object.keys(ruleFirstSeen)) {
    if (!activeIds.has(id)) {
      const prev = st.alerts.find((x) => x.id === id && !x.resolvedAt);
      if (prev) {
        alertLog = [{ ...prev, id: `${id}@${ruleFirstSeen[id]}`, resolvedAt: now }, ...alertLog].slice(0, 60);
        logChanged = true;
      }
      delete ruleFirstSeen[id];
    }
  }
  if (logChanged) saveJSON(LOG_KEY, alertLog);
  const withAck = (a: AlertDTO) => (st.acks[a.id] && !a.ackAt ? { ...a, ackAt: st.acks[a.id] } : a);
  const alerts = [...active, ...backendAlerts, ...alertLog].map(withAck).sort((a, b) => b.raisedAt - a.raisedAt);

  appStore.set({ load, loadInputs: inputs, estimates, alerts });
}

let lastSourceKey = '';
settingsStore.subscribe(() => {
  const s = S();
  const key = `${s.dataSource}|${s.apiBaseUrl}|${s.streamPath}`;
  if (lastSourceKey && key !== lastSourceKey) startRuntime();
  else scheduleDerived();
  lastSourceKey = key;
});
modelStore.subscribe(() => scheduleDerived());

