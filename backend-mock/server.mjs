#!/usr/bin/env node
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]?.startsWith('--') || arr[i + 1] === undefined ? 'true' : arr[i + 1]]] : acc), []),
);
const PORT = Number(args.port ?? process.env.AQUA_PORT ?? 8080);
const HOST = args.host ?? process.env.AQUA_HOST ?? '127.0.0.1';
const here = path.dirname(fileURLToPath(import.meta.url));
const STATIC = args.static ? path.resolve(args.static) : null;
const DATA = path.resolve(args.data ?? path.join(here, 'data'));
const START = Date.now();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

fs.mkdirSync(DATA, { recursive: true });
const file = (n) => path.join(DATA, `${n}.json`);
const load = (n, fallback) => {
  try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return fallback; }
};
const save = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v, null, 2));

const noise = (t, seed) => Math.sin(t / 97_000 + seed) * 0.5 + Math.sin(t / 23_000 + seed * 3) * 0.3 + Math.sin(t / 7_100 + seed * 7) * 0.2;
const hour = (t) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };
const light = (h) => (h >= 10 && h <= 18 ? 1 : 0);
const sinceChange = (t) => ((t - (START - 3 * DAY)) % (7 * DAY) + 7 * DAY) % (7 * DAY);
const SIGNALS = {
  temperature: (t) => 25 + 0.3 * light(hour(t) - 1) + 0.05 * noise(t, 1),
  ph: (t) => 7.1 + 0.08 * light(hour(t)) - 0.018 * (sinceChange(t) / DAY) + 0.01 * noise(t, 2),
  tds: (t) => 215 + 4.3 * (sinceChange(t) / DAY) + 1.5 * noise(t, 3),
  turbidity: (t) => Math.max(0.2, 0.9 + 0.15 * noise(t, 4) + 2.4 * Math.exp(-Math.max(0, (hour(t) - 9) * 60) / 45) * (hour(t) >= 9 ? 1 : 0)),
};

const SENSORS = [
  { id: 'temp-1', kind: 'temperature', label: 'Temperatura del agua', unit: '°C', installed: true, sampleIntervalS: 5, model: 'mock', bus: 'mock', address: 'mock:0' },
  { id: 'ph-1', kind: 'ph', label: 'pH', unit: 'pH', installed: true, sampleIntervalS: 5, model: 'mock', bus: 'mock', address: 'mock:1' },
  { id: 'tds-1', kind: 'tds', label: 'Sólidos disueltos (TDS)', unit: 'ppm', installed: true, sampleIntervalS: 5, model: 'mock', bus: 'mock', address: 'mock:2' },
  { id: 'turb-1', kind: 'turbidity', label: 'Turbidez', unit: 'NTU', installed: true, sampleIntervalS: 5, model: 'mock', bus: 'mock', address: 'mock:3' },
  { id: 'do-1', kind: 'dissolved_oxygen', label: 'Oxígeno disuelto', unit: 'mg/L', installed: false, sampleIntervalS: 0 },
];
const disconnected = new Map();

const value = (s, t) => {
  if (!s.installed) return null;
  const cut = disconnected.get(s.id);
  if (cut !== undefined && t >= cut) return null;
  return +SIGNALS[s.kind](t).toFixed(s.kind === 'ph' ? 3 : 2);
};
const reading = (s, t = Date.now()) => { const v = value(s, t); return { sensorId: s.id, t, v, q: v === null ? 'missing' : 'ok' }; };
const sensorDescriptor = (s) => {
  if (!s.installed) return { ...s, state: 'not_installed' };
  const cut = disconnected.get(s.id);
  const now = Date.now();
  return {
    ...s,
    state: cut === undefined ? 'online' : now - cut > 60_000 ? 'offline' : 'stale',
    lastSeen: cut ?? now,
    latencyMs: cut === undefined ? 4 : undefined,
    error: cut === undefined ? undefined : 'Sin respuesta (desconexión simulada en el mock)',
    lastReading: reading(s, cut ?? now),
  };
};

let strips = load('strip-tests', [
  { id: 'mock-1', takenAt: START - 9 * DAY, createdAt: START - 9 * DAY, method: 'manual', stripBrand: 'Tiras 7 en 1', values: { nitrate: 25, nitrite: 0, ammonia: 0.25, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }, demo: true },
  { id: 'mock-2', takenAt: START - 2 * DAY, createdAt: START - 2 * DAY, method: 'manual', stripBrand: 'Tiras 7 en 1', values: { nitrate: 25, nitrite: 0, ammonia: 0, ph: 7.2, gh: 7, kh: 6, chlorine: 0 }, demo: true },
]);
let events = load('events', [{ id: 'mock-wc', kind: 'water_change', at: START - 3 * DAY, amount: 25, detail: 'Cambio de agua (mock)', demo: true }]);
let alerts = load('alerts', []);
let aquarium = load('aquarium', {
  name: 'Acuario comunitario 120 L', volumeL: 120, lengthCm: 80, widthCm: 40, heightCm: 45,
  filter: { flowLph: 600, mediaL: 1.2, type: 'Filtro externo' }, plants: 'few', lightHours: 8, feedGPerDay: 0.75,
  waterChange: { pct: 25, everyDays: 7 },
  population: [{ speciesId: 'neon', count: 12 }, { speciesId: 'corydoras', count: 6 }, { speciesId: 'platy', count: 4 }, { speciesId: 'dwarf-gourami', count: 1 }],
});

const CORS = {
  'Access-Control-Allow-Origin': process.env.AQUA_CORS_ORIGIN ?? '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
};
const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve, reject) => {
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
  req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(e); } });
});
const uid = () => Math.random().toString(36).slice(2, 10);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

const clients = new Set();

async function api(req, res, url) {
  const p = url.pathname.replace(/^\/api\/v1/, '') || '/';
  const m = req.method;
  if (m === 'OPTIONS') return json(res, 204);

  if (m === 'GET' && p === '/health') return json(res, 200, { status: 'ok', version: 'mock-1.0', time: Date.now() });
  if (m === 'GET' && p === '/system') {
    const mem = { usedMb: Math.round((os.totalmem() - os.freemem()) / 1e6), totalMb: Math.round(os.totalmem() / 1e6) };
    return json(res, 200, {
      hostname: os.hostname(),
      os: { name: `${os.type()} (backend MOCK)`, version: os.release(), kernel: os.release() },
      appVersion: '0.9.0', apiVersion: 'v1',
      bootTime: Date.now() - os.uptime() * 1000,
      serviceStartTime: START,
      readingsSinceBoot: Math.floor((Date.now() - START) / 5000) * 4,
      memory: mem, network: { online: true }, demo: true,
    });
  }
  if (m === 'GET' && p === '/sensors') return json(res, 200, SENSORS.map(sensorDescriptor));
  if (m === 'GET' && p === '/readings/latest') return json(res, 200, SENSORS.filter((s) => s.installed).map((s) => reading(s)));
  if (m === 'GET' && p === '/readings') {
    const s = SENSORS.find((x) => x.id === url.searchParams.get('sensor'));
    if (!s) return json(res, 404, { error: 'sensor desconocido' });
    const to = Number(url.searchParams.get('to') ?? Date.now());
    const from = Number(url.searchParams.get('from') ?? to - DAY);
    const stepS = Math.max(5, Number(url.searchParams.get('step') ?? 60));
    if (!(to > from) || (to - from) / (stepS * 1000) > 20_000) return json(res, 400, { error: 'rango o paso inválido (máx. 20 000 puntos)' });
    const points = [];
    for (let t = Math.ceil(from / (stepS * 1000)) * stepS * 1000; t <= to; t += stepS * 1000) {
      const v = value(s, t);
      points.push({ t, v, q: v === null ? 'missing' : 'ok' });
    }
    return json(res, 200, { sensorId: s.id, unit: s.unit, from, to, stepS, points });
  }
  if (m === 'GET' && p === '/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...CORS });
    res.write('retry: 3000\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (p === '/strip-tests' && m === 'GET') return json(res, 200, [...strips].sort((a, b) => b.takenAt - a.takenAt).slice(0, Number(url.searchParams.get('limit') ?? 100)));
  if (p === '/strip-tests' && m === 'POST') {
    const body = await readBody(req);
    if (typeof body.takenAt !== 'number' || typeof body.values !== 'object') return json(res, 422, { error: 'takenAt (número) y values (objeto) son obligatorios' });
    const t = { ...body, id: uid(), createdAt: Date.now() };
    strips = [t, ...strips];
    save('strip-tests', strips);
    return json(res, 201, t);
  }
  if (p === '/strip-tests/scan' && m === 'POST') return json(res, 501, { error: 'La lectura de tiras por cámara (OCR) no está implementada' });
  if (p === '/alerts' && m === 'GET') return json(res, 200, alerts);
  const ack = p.match(/^\/alerts\/([^/]+)\/ack$/);
  if (ack && m === 'POST') {
    const a = alerts.find((x) => x.id === decodeURIComponent(ack[1]));
    if (!a) return json(res, 404, { error: 'alerta no encontrada (las reglas locales del frontend se reconocen en el propio frontend)' });
    a.ackAt = Date.now();
    save('alerts', alerts);
    return json(res, 200, a);
  }
  if (p === '/events' && m === 'GET') return json(res, 200, events);
  if (p === '/events' && m === 'POST') {
    const body = await readBody(req);
    const e = { ...body, id: uid() };
    events = [e, ...events];
    save('events', events);
    return json(res, 201, e);
  }
  if (p === '/config/aquarium' && m === 'GET') return json(res, 200, aquarium);
  if (p === '/config/aquarium' && m === 'PUT') {
    aquarium = await readBody(req);
    save('aquarium', aquarium);
    return json(res, 200, aquarium);
  }
  const dc = p.match(/^\/_mock\/(disconnect|reconnect)\/([^/]+)$/);
  if (dc && m === 'POST') {
    if (dc[1] === 'disconnect') disconnected.set(dc[2], Date.now()); else disconnected.delete(dc[2]);
    broadcast('sensor_state', { sensorId: dc[2], state: dc[1] === 'disconnect' ? 'stale' : 'online', at: Date.now() });
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: `ruta no encontrada: ${m} ${url.pathname}` });
}

function serveStatic(req, res, url) {
  if (!STATIC) return json(res, 404, { error: 'sin --static configurado' });
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const full = path.normalize(path.join(STATIC, rel));
  if (!full.startsWith(STATIC)) return json(res, 403, { error: 'ruta no permitida' });
  fs.readFile(full, (err, buf) => {
    if (err) return json(res, 404, { error: 'archivo no encontrado' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] ?? 'application/octet-stream', 'Cache-Control': rel.includes('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' });
    res.end(buf);
  });
}

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
}
setInterval(() => { for (const s of SENSORS) if (s.installed) broadcast('reading', reading(s)); }, 5000);
setInterval(() => broadcast('heartbeat', { t: Date.now() }), 15_000);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const t0 = Date.now();
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(`[error] ${req.method} ${url.pathname}: ${e.message}`);
    if (!res.headersSent) json(res, 500, { error: 'error interno del mock' });
  }
  if (url.pathname !== '/api/v1/stream' && !url.pathname.startsWith('/assets/')) console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - t0}ms`);
});
server.listen(PORT, HOST, () => {
  console.log(`AQUA OS mock API en http://${HOST}:${PORT}/api/v1  (datos SIMULADOS)`);
  if (STATIC) console.log(`Sirviendo la interfaz desde ${STATIC}`);
  console.log(`Datos persistentes en ${DATA}`);
});
const stop = () => { console.log('Deteniendo mock…'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
