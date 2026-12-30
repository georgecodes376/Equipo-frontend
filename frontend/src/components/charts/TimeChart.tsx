import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fmt, fmtDateTime, fmtTime, isNum, HOUR, DAY } from '../../lib/util';

export interface ChartPoint { t: number; v: number | null }
export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: ChartPoint[];
  style?: 'solid' | 'dashed' | 'dotted';
}
export interface ChartRow {
  id: string;
  label: string;
  unit: string;
  decimals: number;
  series: ChartSeries[];
  band?: { lo?: number; hi?: number };
  refs?: Array<{ v: number; label: string }>;
  fit?: 'band' | 'data';
  floor?: number;
}

interface Props {
  rows: ChartRow[];
  x: [number, number];
  xMode?: 'time' | 'days';
  rowHeight?: number;
  ariaLabel: string;
  showTable?: boolean;
  dim?: boolean;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setW(Math.max(240, Math.floor(e[0].contentRect.width))));
    ro.observe(el);
    setW(Math.max(240, Math.floor(el.getBoundingClientRect().width)));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTicks(lo: number, hi: number, count: number) {
  const span = hi - lo || 1;
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return { ticks: out, step };
}

function timeTicks(a: number, b: number, width: number) {
  const target = Math.max(3, Math.floor(width / 110));
  const steps = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880].map((m) => m * 60_000);
  const span = b - a;
  const step = steps.find((s) => span / s <= target) ?? 2 * DAY;
  const tz = new Date().getTimezoneOffset() * 60_000;
  const out: number[] = [];
  for (let t = Math.ceil((a - tz) / step) * step + tz; t <= b; t += step) out.push(t);
  return { ticks: out, step };
}

const lowerBound = (pts: ChartPoint[], t: number) => {
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};
function nearest(pts: ChartPoint[], t: number, maxGap: number) {
  if (!pts.length) return undefined;
  const i = lowerBound(pts, t);
  const cands = [pts[i - 1], pts[i]].filter(Boolean) as ChartPoint[];
  const best = cands.sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t))[0];
  return best && Math.abs(best.t - t) <= maxGap ? best : undefined;
}

function endLabels(paths: Array<{ s: ChartSeries; last?: ChartPoint }>, Y: (v: number) => number) {
  if (paths.length > 4) return [];
  const items = paths.filter((p) => p.last && isNum(p.last.v)).map((p) => ({ id: p.s.id, v: p.last!.v as number, y: Y(p.last!.v as number) })).sort((a, b) => a.y - b.y);
  const out: typeof items = [];
  for (const it of items) if (!out.length || it.y - out[out.length - 1].y >= 13) out.push(it);
  return out;
}

const M = { l: 52, r: 66, top: 24, gap: 30, bottom: 26 };

export function TimeChart({ rows, x, xMode = 'time', rowHeight = 92, ariaLabel, showTable = false, dim = false }: Props) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hoverT, setHoverT] = useState<number | null>(null);
  const [table, setTable] = useState(showTable);
  const uid = useId();
  const [x0, x1] = x;
  const plotW = width - M.l - M.r;
  const height = M.top + rows.length * rowHeight + (rows.length - 1) * M.gap + M.bottom;
  const X = useCallback((t: number) => M.l + ((t - x0) / Math.max(1e-9, x1 - x0)) * plotW, [x0, x1, plotW]);
  const T = useCallback((px: number) => x0 + ((px - M.l) / plotW) * (x1 - x0), [x0, x1, plotW]);

  const geo = useMemo(
    () =>
      rows.map((row, i) => {
        const top = M.top + i * (rowHeight + M.gap);
        const vals: number[] = [];
        for (const s of row.series) for (const p of s.points) if (isNum(p.v) && p.t >= x0 && p.t <= x1) vals.push(p.v);
        let lo = vals.length ? Math.min(...vals) : 0;
        let hi = vals.length ? Math.max(...vals) : 1;
        if (row.fit !== 'data' && row.band) {
          if (isNum(row.band.lo)) lo = Math.min(lo, row.band.lo);
          if (isNum(row.band.hi)) hi = Math.max(hi, row.band.hi);
        }
        for (const r of row.refs ?? []) { lo = Math.min(lo, r.v); hi = Math.max(hi, r.v); }
        if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
        const pad = (hi - lo) * 0.12;
        lo -= pad; hi += pad;
        if (isNum(row.floor)) lo = Math.max(row.floor, lo);
        const { ticks } = niceTicks(lo, hi, rowHeight > 120 ? 4 : 2);
        const Y = (v: number) => top + rowHeight - ((v - lo) / (hi - lo)) * rowHeight;
        const paths = row.series.map((s) => {
          let d = '';
          let pen = false;
          for (const p of s.points) {
            if (!isNum(p.v) || p.t < x0 - 1 || p.t > x1 + 1) { pen = false; continue; }
            d += `${pen ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`;
            pen = true;
          }
          const last = [...s.points].reverse().find((p) => isNum(p.v) && p.t <= x1);
          return { s, d, last };
        });
        return { row, top, Y, lo, hi, ticks: ticks.filter((t) => t >= lo && t <= hi), paths };
      }),
    [rows, x0, x1, rowHeight, X],
  );

  const xt = useMemo(() => {
    if (xMode === 'days') {
      const { ticks } = niceTicks(x0, x1, Math.max(3, Math.floor(plotW / 90)));
      return { ticks, fmtTick: (t: number) => `día ${fmt(t, 0)}` };
    }
    const { ticks, step } = timeTicks(x0, x1, plotW);
    const fmtTick = (t: number) => {
      if (step >= DAY) return new Date(t).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
      const d = new Date(t);
      return d.getHours() === 0 && d.getMinutes() === 0 && step >= HOUR ? d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }) : fmtTime(t);
    };
    return { ticks, fmtTick };
  }, [x0, x1, plotW, xMode]);

  const maxGap = (x1 - x0) / 40;
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < M.l || px > width - M.r) return setHoverT(null);
    setHoverT(T(px));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = (x1 - x0) / 60;
    if (e.key === 'ArrowRight') { setHoverT((h) => Math.min(x1, (h ?? x1 - step) + step)); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { setHoverT((h) => Math.max(x0, (h ?? x1) - step)); e.preventDefault(); }
    else if (e.key === 'Escape') setHoverT(null);
  };

  const hover = hoverT !== null
    ? geo.map((g) => ({ g, vals: g.paths.map((p) => ({ s: p.s, pt: nearest(p.s.points, hoverT, maxGap) })) }))
    : null;
  const hx = hoverT !== null ? X(hoverT) : 0;
  const tipLeft = hx > width - 230 ? hx - 200 : hx + 14;
  const fmtX = (t: number) => (xMode === 'days' ? `Día ${fmt(t, 1)}` : fmtDateTime(t));

  return (
    <div className="tchart" ref={wrapRef} style={{ opacity: dim ? 0.55 : 1 }}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHoverT(null)}
        onKeyDown={onKey}
        onBlur={() => setHoverT(null)}
        className="tchart-svg"
      >
        <defs>
          {geo.map((g, i) => (
            <clipPath key={i} id={`${uid}-c${i}`}>
              <rect x={M.l} y={g.top - 4} width={plotW} height={rowHeight + 8} />
            </clipPath>
          ))}
        </defs>
        {xt.ticks.map((t) => (
          <line key={t} x1={X(t)} x2={X(t)} y1={M.top - 6} y2={height - M.bottom} stroke="var(--grid)" strokeWidth="1" />
        ))}
        {geo.map((g, i) => (
          <g key={g.row.id}>
            <text x={M.l} y={g.top - 8} className="tchart-rowlabel">
              {g.row.label}
              {g.row.unit && <tspan className="tchart-unit"> {g.row.unit}</tspan>}
            </text>
            {g.ticks.map((v) => (
              <g key={v}>
                <line x1={M.l} x2={width - M.r} y1={g.Y(v)} y2={g.Y(v)} stroke="var(--grid)" />
                <text x={M.l - 8} y={g.Y(v) + 4} textAnchor="end" className="tchart-tick">{fmt(v, Math.max(0, Math.min(3, -Math.floor(Math.log10(Math.abs(g.ticks[1] - g.ticks[0] || 1))))))}</text>
              </g>
            ))}
            {g.row.band && (
              <g clipPath={`url(#${uid}-c${i})`}>
                <rect
                  x={M.l}
                  width={plotW}
                  y={g.Y(Math.min(g.hi, g.row.band.hi ?? g.hi))}
                  height={Math.max(0, g.Y(Math.max(g.lo, g.row.band.lo ?? g.lo)) - g.Y(Math.min(g.hi, g.row.band.hi ?? g.hi)))}
                  fill="var(--band-fill, rgba(47,224,194,.06))"
                />
                {isNum(g.row.band.hi) && <line x1={M.l} x2={width - M.r} y1={g.Y(g.row.band.hi)} y2={g.Y(g.row.band.hi)} stroke="var(--ref)" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="6 4" />}
                {isNum(g.row.band.lo) && <line x1={M.l} x2={width - M.r} y1={g.Y(g.row.band.lo)} y2={g.Y(g.row.band.lo)} stroke="var(--ref)" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="6 4" />}
              </g>
            )}
            {(g.row.refs ?? []).map((r) => (
              <g key={r.label}>
                <line x1={M.l} x2={width - M.r} y1={g.Y(r.v)} y2={g.Y(r.v)} stroke="var(--ref)" strokeOpacity=".7" strokeWidth="1.5" strokeDasharray="6 4" />
                <text x={width - M.r + 6} y={g.Y(r.v) + 4} className="tchart-ref">{r.label}</text>
              </g>
            ))}
            <line x1={M.l} x2={width - M.r} y1={g.top + rowHeight} y2={g.top + rowHeight} stroke="var(--axis)" />
            <g clipPath={`url(#${uid}-c${i})`}>
              {g.paths.map(({ s, d }) => (
                <path key={s.id} d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                  strokeDasharray={s.style === 'dashed' ? '7 5' : s.style === 'dotted' ? '1.5 4' : undefined} />
              ))}
            </g>
            {g.paths.map(({ s, last }) =>
              last && isNum(last.v) ? <circle key={s.id + 'end'} cx={X(last.t)} cy={g.Y(last.v)} r="4" fill={s.color} stroke="var(--trench)" strokeWidth="2" /> : null,
            )}
            {endLabels(g.paths, g.Y).map((l) => (
              <text key={l.id + 'lbl'} x={width - M.r + 8} y={l.y + 4} className="tchart-end">{fmt(l.v, g.row.decimals)}</text>
            ))}
          </g>
        ))}
        {xt.ticks.map((t) => (
          <text key={t} x={X(t)} y={height - 8} textAnchor="middle" className="tchart-tick">{xt.fmtTick(t)}</text>
        ))}
        {hover && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={M.top - 6} y2={height - M.bottom} stroke="var(--ink-2)" strokeWidth="1" />
            {hover.map(({ g, vals }) =>
              vals.map(({ s, pt }) =>
                pt && isNum(pt.v) ? <circle key={g.row.id + s.id} cx={X(pt.t)} cy={g.Y(pt.v)} r="4.5" fill={s.color} stroke="var(--trench)" strokeWidth="2" /> : null,
              ),
            )}
          </g>
        )}
      </svg>
      {hover && hoverT !== null && (
        <div className="tip glass" style={{ left: tipLeft, top: 8 }}>
          <div className="tip-time">{fmtX(hoverT)}</div>
          {hover.map(({ g, vals }) =>
            vals.map(({ s, pt }) => (
              <div className="tip-row" key={g.row.id + s.id}>
                <i className="tip-key" style={{ background: s.color }} />
                <span>{rows.length > 1 && g.row.series.length === 1 ? g.row.label : s.label}</span>
                <strong>{pt && isNum(pt.v) ? `${fmt(pt.v, g.row.decimals)} ${g.row.unit}` : 'sin dato'}</strong>
              </div>
            )),
          )}
        </div>
      )}
      <div className="tchart-foot">
        <button type="button" className="linkish" onClick={() => setTable((t) => !t)} aria-expanded={table}>
          {table ? 'Ocultar tabla' : 'Ver como tabla'}
        </button>
      </div>
      {table && <ChartTable rows={rows} x={x} xMode={xMode} />}
    </div>
  );
}

export function ChartTable({ rows, x, xMode = 'time' }: { rows: ChartRow[]; x: [number, number]; xMode?: 'time' | 'days' }) {
  const all = rows.flatMap((r) => r.series.map((s) => ({ r, s })));
  const n = 24;
  const times = Array.from({ length: n + 1 }, (_, i) => x[0] + ((x[1] - x[0]) * i) / n);
  const maxGap = (x[1] - x[0]) / n;
  return (
    <div className="table-wrap" style={{ marginTop: 10 }}>
      <table className="table">
        <thead>
          <tr>
            <th>{xMode === 'days' ? 'Día' : 'Hora'}</th>
            {all.map(({ r, s }) => (
              <th key={r.id + s.id}>{all.length > rows.length ? `${r.label}: ${s.label}` : r.label} {r.unit && `(${r.unit})`}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {times.map((t) => (
            <tr key={t}>
              <td>{xMode === 'days' ? fmt(t, 1) : fmtDateTime(t)}</td>
              {all.map(({ r, s }) => {
                const p = nearest(s.points, t, maxGap);
                return <td key={r.id + s.id}>{p && isNum(p.v) ? fmt(p.v, r.decimals) : '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
