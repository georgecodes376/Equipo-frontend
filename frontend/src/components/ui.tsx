import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import type { Level } from '../domain/status';
import { LEVEL_LABEL } from '../domain/status';
import type { Provenance } from '../domain/bioload';
import type { RangeSpec, ParamId } from '../domain/parameters';
import { PARAMS } from '../domain/parameters';
import { cToF, tdsToEc } from '../domain/chemistry';
import type { Settings } from '../state/settings';
import { clamp, fmt, isNum } from '../lib/util';
import { createStore, useStore } from '../state/store';

export function StatusMark({ level, label, size = 16 }: { level: Level; label?: string; size?: number }) {
  return (
    <span className={`status status--${level}`}>
      <Icon name={`status-${level}`} size={size} />
      <span>{label ?? LEVEL_LABEL[level]}</span>
    </span>
  );
}

const PROV_LABEL: Record<Provenance, string> = {
  medido: 'Medido', estimado: 'Estimado', hipotetico: 'Hipotético', configurado: 'Configurado', demo: 'DEMO',
};
function ProvGlyph({ p }: { p: Provenance }) {
  const s = 9;
  if (p === 'medido') return <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="currentColor" /></svg>;
  if (p === 'estimado') return <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>;
  if (p === 'hipotetico') return <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true"><path d="M5 .8 9.2 5 5 9.2.8 5z" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>;
  if (p === 'configurado') return <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true"><rect x="1.2" y="1.2" width="7.6" height="7.6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;
  return null;
}
export function Prov({ p, title }: { p: Provenance; title?: string }) {
  return (
    <span className={`prov prov--${p}`} title={title}>
      <ProvGlyph p={p} />
      {PROV_LABEL[p]}
    </span>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 999, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Quitar uno: ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`Agregar uno: ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Disclaimer({ children }: { children: ReactNode }) {
  return (
    <div className="disclaimer" role="note">
      <Icon name="info" size={16} />
      <div>{children}</div>
    </div>
  );
}

export function RangeMeter({ value, range, scale, hypothetical = false }: { value: number | null | undefined; range: RangeSpec; scale: [number, number]; hypothetical?: boolean }) {
  const [lo, hi] = scale;
  const x = (v: number) => clamp(((v - lo) / (hi - lo)) * 100, 0, 100);
  const okA = x(range.okMin ?? lo), okB = x(range.okMax ?? hi);
  const wA = x(range.warnMin ?? lo), wB = x(range.warnMax ?? hi);
  const has = isNum(value);
  const vx = has ? x(value) : 0;
  return (
    <div className="rmeter" aria-hidden="true">
      <svg viewBox="0 0 100 18" preserveAspectRatio="none">
        <rect x="0" y="8" width="100" height="2" rx="1" fill="rgba(229,72,77,.35)" />
        <rect x={wA} y="8" width={Math.max(0, wB - wA)} height="2" fill="rgba(251,179,21,.45)" />
        <rect x={okA} y="7" width={Math.max(0, okB - okA)} height="4" rx="2" fill={hypothetical ? 'rgba(230,220,192,.55)' : 'rgba(47,224,194,.55)'} />
      </svg>
      {has && <span className="rmeter-mark" style={{ left: `${vx}%` }} data-hyp={hypothetical || undefined} />}
    </div>
  );
}

export function Sparkline({ points, width = 120, height = 28, color = 'var(--series)', band }: { points: Array<{ t: number; v: number | null }>; width?: number; height?: number; color?: string; band?: [number, number] }) {
  const vals = points.filter((p) => isNum(p.v)) as { t: number; v: number }[];
  if (vals.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const t0 = vals[0].t, t1 = vals[vals.length - 1].t;
  let mn = Math.min(...vals.map((p) => p.v)), mx = Math.max(...vals.map((p) => p.v));
  if (mx - mn < 1e-9) { mn -= 1; mx += 1; }
  const pad = (mx - mn) * 0.15;
  mn -= pad; mx += pad;
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * (width - 4) + 2;
  const Y = (v: number) => height - 2 - ((v - mn) / (mx - mn)) * (height - 4);
  let d = '';
  let pen = false;
  for (const p of points) {
    if (!isNum(p.v)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`;
    pen = true;
  }
  const last = vals[vals.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="spark">
      {band && <rect x="0" width={width} y={Y(Math.min(mx, band[1]))} height={Math.max(0, Y(Math.max(mn, band[0])) - Y(Math.min(mx, band[1])))} fill="rgba(47,224,194,.07)" />}
      <path d={d} fill="none" stroke={color} strokeOpacity="0.55" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={X(last.t)} cy={Y(last.v)} r="2.6" fill={color} stroke="var(--trench)" strokeWidth="1.5" />
    </svg>
  );
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function displayValue(param: ParamId, v: number | null | undefined, s: Settings): { text: string; unit: string; value: number | null } {
  if (!isNum(v)) return { text: '—', unit: unitOf(param, s), value: null };
  let value = v;
  let decimals = PARAMS[param].decimals;
  if (param === 'temperature' && s.units.temperature === 'F') value = cToF(v);
  if (param === 'tds' && s.units.tds === 'uScm') { value = tdsToEc(v, s.units.ecFactor); decimals = 0; }
  return { text: fmt(value, decimals), unit: unitOf(param, s), value };
}
export function convertValue(param: ParamId, v: number, s: Settings): number {
  if (param === 'temperature' && s.units.temperature === 'F') return cToF(v);
  if (param === 'tds' && s.units.tds === 'uScm') return tdsToEc(v, s.units.ecFactor);
  return v;
}
export function unitOf(param: ParamId, s: Settings) {
  if (param === 'temperature') return s.units.temperature === 'F' ? '°F' : '°C';
  if (param === 'tds') return s.units.tds === 'uScm' ? 'µS/cm' : 'ppm';
  return PARAMS[param].unit;
}

interface Toast { id: number; text: string; tone: 'ok' | 'warn' | 'crit' | 'info' }
const toastStore = createStore<{ items: Toast[] }>({ items: [] });
let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'ok') {
  const id = ++toastId;
  toastStore.set((s) => ({ items: [...s.items, { id, text, tone }] }));
  window.setTimeout(() => toastStore.set((s) => ({ items: s.items.filter((t) => t.id !== id) })), 4200);
}
export function Toasts() {
  const items = useStore(toastStore, (s) => s.items);
  const icon = { ok: 'status-ok', warn: 'status-warn', crit: 'status-crit', info: 'info' } as const;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast glass status--${t.tone === 'info' ? 'unknown' : t.tone}`}>
          <Icon name={icon[t.tone]} size={18} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
