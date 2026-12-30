export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
export function loadRaw<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}
export function saveJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}
export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const nfCache = new Map<string, Intl.NumberFormat>();
export function fmt(v: number | null | undefined, decimals = 1): string {
  if (!isNum(v)) return '—';
  const key = String(decimals);
  let nf = nfCache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat('es-MX', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    nfCache.set(key, nf);
  }
  return nf.format(v);
}
export function fmtSigned(v: number, decimals = 1): string {
  if (!isNum(v)) return '—';
  const s = fmt(Math.abs(v), decimals);
  if (Math.abs(v) < Math.pow(10, -decimals) / 2) return `±${s}`;
  return v > 0 ? `+${s}` : `−${s}`;
}
export const pct = (v: number, decimals = 0) => `${fmt(v * 100, decimals)} %`;

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export function ago(ts: number | null | undefined, now = Date.now()): string {
  if (!isNum(ts)) return 'sin datos';
  const d = Math.max(0, now - ts);
  if (d < 10_000) return 'ahora';
  if (d < MIN) return `hace ${Math.round(d / 1000)} s`;
  if (d < HOUR) return `hace ${Math.round(d / MIN)} min`;
  if (d < DAY) return `hace ${Math.floor(d / HOUR)} h ${Math.round((d % HOUR) / MIN)} min`;
  const days = Math.floor(d / DAY);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}
export function duration(ms: number): string {
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.floor((ms % HOUR) / MIN);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}
const dtf = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const df = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
const tf = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
const tfs = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
export const fmtDateTime = (ts: number) => dtf.format(ts);
export const fmtDate = (ts: number) => df.format(ts);
export const fmtTime = (ts: number) => tf.format(ts);
export const fmtClock = (ts: number) => tfs.format(ts);

export function toLocalInput(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash01(n: number, seed = 0): number {
  let h = (Math.floor(n) * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function valueNoise(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash01(i, seed) * 2 - 1;
  const b = hash01(i + 1, seed) * 2 - 1;
  const t = (1 - Math.cos(f * Math.PI)) / 2;
  return a + (b - a) * t;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
