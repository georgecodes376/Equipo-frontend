import { useEffect, useLayoutEffect, useRef } from 'react';
import type { PopulationEntry, SensorState } from '../services/api/contracts';
import { SPECIES_BY_ID, type Species } from '../simulation/species';
import { clamp, mulberry32 } from '../lib/util';

export interface ProbeSpec {
  id: string;
  code: string;
  state: SensorState | 'unknown';
}
export interface ProbeAnchor { id: string; x: number; y: number; topY: number }

interface Props {
  population: PopulationEntry[];
  ghostPopulation?: PopulationEntry[];
  turbidity: number | null;
  plants: 'none' | 'few' | 'many';
  lengthCm: number;
  heightCm: number;
  probes?: ProbeSpec[];
  animate: boolean;
  variant?: 'live' | 'sim';
  height?: number;
  onProbes?: (anchors: ProbeAnchor[]) => void;
  label: string;
}

interface Fish {
  s: Species;
  ghost: boolean;
  x: number;
  y: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  band: [number, number];
  len: number;
}
interface Particle { x: number; y: number; r: number; vx: number; vy: number; a: number }

const PROBE_X = [0.6, 0.69, 0.78, 0.87, 0.95];
const PROBE_D = [0.32, 0.46, 0.38, 0.58, 0.5];
const MAX_FISH = 70;

export function TankCanvas({ population, ghostPopulation = [], turbidity, plants, lengthCm, probes = [], animate, variant = 'live', height = 360, onProbes, label }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef<{ fish: Fish[]; parts: Particle[]; w: number; h: number; key: string }>({ fish: [], parts: [], w: 0, h: 0, key: '' });
  const propsRef = useRef({ turbidity, plants, probes, variant, onProbes });
  propsRef.current = { turbidity, plants, probes, variant, onProbes };

  const geom = (w: number, h: number) => {
    const top = 44, bottom = h - 14, left = 14, right = w - 14;
    const water = top + 12;
    const sand = bottom - Math.max(18, (bottom - top) * 0.1);
    return { top, bottom, left, right, water, sand, W: right - left };
  };

  const rebuild = (w: number, h: number) => {
    const g = geom(w, h);
    const pxPerCm = g.W / Math.max(30, lengthCm);
    const rnd = mulberry32(7);
    const fish: Fish[] = [];
    const add = (list: PopulationEntry[], ghost: boolean) => {
      for (const p of list) {
        const s = SPECIES_BY_ID[p.speciesId];
        if (!s) continue;
        for (let i = 0; i < p.count && fish.length < MAX_FISH; i++) {
          const span = g.sand - g.water;
          const band: [number, number] =
            s.level === 'superficie' ? [g.water + span * 0.06, g.water + span * 0.35]
            : s.level === 'fondo' ? [g.sand - span * 0.2, g.sand - span * 0.04]
            : s.level === 'medio' ? [g.water + span * 0.3, g.water + span * 0.7]
            : [g.water + span * 0.15, g.water + span * 0.85];
          const len = clamp(s.adultCm * pxPerCm, 9, g.W * 0.45);
          fish.push({
            s, ghost, len, band,
            x: g.left + len + rnd() * (g.W - 2 * len),
            y: band[0] + rnd() * (band[1] - band[0]),
            dir: rnd() > 0.5 ? 1 : -1,
            speed: (12 + len * 0.6) * (0.7 + 0.6 * rnd()) * s.activity,
            phase: rnd() * Math.PI * 2,
          });
        }
      }
    };
    add(population, false);
    add(ghostPopulation, true);
    state.current = { ...state.current, fish, w, h };
    syncParticles(w, h);
  };

  const syncParticles = (w: number, h: number) => {
    const g = geom(w, h);
    const n = Math.round(clamp(16 + (propsRef.current.turbidity ?? 1) * 24, 12, 320));
    const parts = state.current.parts.slice(0, n);
    while (parts.length < n) {
      parts.push({
        x: g.left + Math.random() * g.W,
        y: g.water + Math.random() * (g.sand - g.water),
        r: 0.5 + Math.random() * 1.3,
        vx: (Math.random() - 0.5) * 3,
        vy: 0.8 + Math.random() * 2.2,
        a: 0.18 + Math.random() * 0.4,
      });
    }
    state.current.parts = parts;
  };

  const popKey = JSON.stringify([population, ghostPopulation, lengthCm]);
  const turbKey = Math.round((turbidity ?? 1) * 2);
  useEffect(() => {
    if (state.current.w) syncParticles(state.current.w, state.current.h);
  }, [turbKey]);

  useLayoutEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    const resize = () => {
      const w = Math.max(280, el.clientWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(height * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${height}px`;
      const ctx = cv.getContext('2d');
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuild(w, height);
      draw(0);
      emitProbes();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    return () => ro.disconnect();
  }, [height, popKey]);

  const emitProbes = () => {
    const { w, h } = state.current;
    const g = geom(w, h);
    const out = propsRef.current.probes.map((p, i) => ({ id: p.id, x: g.left + g.W * PROBE_X[i % 5], y: g.water + (g.sand - g.water) * PROBE_D[i % 5], topY: g.top - 6 }));
    propsRef.current.onProbes?.(out);
  };
  useEffect(emitProbes, [probes.length]);

  const draw = (dt: number, time = performance.now()) => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const { w, h, fish, parts } = state.current;
    const g = geom(w, h);
    const { turbidity: turb, plants: pl, probes: pr, variant: v } = propsRef.current;
    const sim = v === 'sim';
    ctx.clearRect(0, 0, w, h);

    const tint = clamp((turb ?? 0) / 14, 0, 0.6);
    const grad = ctx.createLinearGradient(0, g.water, 0, g.sand);
    grad.addColorStop(0, sim ? 'rgba(70,80,70,0.22)' : 'rgba(30,120,118,0.30)');
    grad.addColorStop(1, sim ? 'rgba(20,30,30,0.40)' : 'rgba(5,42,48,0.55)');
    ctx.fillStyle = grad;
    roundRect(ctx, g.left, g.water, g.W, g.bottom - g.water, [0, 0, 12, 12]);
    ctx.fill();
    if (tint > 0.01) {
      ctx.fillStyle = `rgba(122,128,86,${tint})`;
      ctx.fillRect(g.left, g.water, g.W, g.sand - g.water);
    }

    ctx.strokeStyle = 'rgba(143,232,214,0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = g.water + ((g.sand - g.water) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(g.left + 4, y);
      ctx.lineTo(g.left + 12, y);
      ctx.stroke();
    }

    ctx.fillStyle = sim ? 'rgba(230,220,192,0.06)' : 'rgba(20,52,50,0.9)';
    roundRect(ctx, g.left, g.sand, g.W, g.bottom - g.sand, [0, 0, 12, 12]);
    ctx.fill();
    const rs = mulberry32(3);
    ctx.fillStyle = 'rgba(143,232,214,0.16)';
    for (let i = 0; i < g.W / 3; i++) ctx.fillRect(g.left + rs() * g.W, g.sand + 3 + rs() * (g.bottom - g.sand - 6), 1.4, 1.4);

    const nPlants = pl === 'many' ? 8 : pl === 'few' ? 3 : 0;
    const rp = mulberry32(11);
    for (let i = 0; i < nPlants; i++) {
      const px = g.left + g.W * (0.06 + rp() * 0.5);
      const ph = (g.sand - g.water) * (0.35 + rp() * 0.4);
      drawPlant(ctx, px, g.sand + 2, ph, time / 1000 + i, sim);
    }

    for (const p of parts) {
      if (dt) {
        p.y += p.vy * dt * 1.4;
        p.x += p.vx * dt + Math.sin(time / 2400 + p.y * 0.05) * 0.15;
        if (p.y > g.sand - 2) { p.y = g.water + 2; p.x = g.left + Math.random() * g.W; }
        if (p.x < g.left) p.x = g.right - 1;
        if (p.x > g.right) p.x = g.left + 1;
      }
      ctx.globalAlpha = p.a;
      ctx.fillStyle = sim ? '#e6dcc0' : '#cfe9d9';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const f of fish) {
      if (dt) {
        f.x += f.dir * f.speed * dt;
        if (f.x > g.right - f.len * 0.7) f.dir = -1;
        else if (f.x < g.left + f.len * 0.7) f.dir = 1;
        else if (Math.random() < dt * 0.06) f.dir = f.dir === 1 ? -1 : 1;
        f.phase += dt * (0.4 + f.s.activity * 0.5);
        const mid = (f.band[0] + f.band[1]) / 2;
        const amp = (f.band[1] - f.band[0]) / 2;
        f.y = mid + Math.sin(f.phase * 0.37 + f.len) * amp * 0.85;
      }
      drawFish(ctx, f, sim);
    }

    ctx.strokeStyle = sim ? 'rgba(230,220,192,0.7)' : 'rgba(47,224,194,0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let x = g.left; x <= g.right; x += 6) {
      const y = g.water + Math.sin(x / 28 + time / 1400) * 1.4;
      if (x === g.left) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = sim ? 'rgba(230,220,192,0.45)' : 'rgba(143,232,214,0.35)';
    ctx.setLineDash(sim ? [6, 5] : []);
    ctx.lineWidth = 1.2;
    roundRect(ctx, g.left, g.top, g.W, g.bottom - g.top, [4, 4, 12, 12]);
    ctx.stroke();
    ctx.setLineDash([]);

    pr.forEach((p, i) => {
      const x = g.left + g.W * PROBE_X[i % 5];
      const y = g.water + (g.sand - g.water) * PROBE_D[i % 5];
      const col =
        p.state === 'online' ? '#2fe0c2'
        : p.state === 'stale' || p.state === 'calibrating' ? '#fbb315'
        : p.state === 'offline' || p.state === 'error' ? '#e5484d'
        : 'rgba(143,179,172,0.55)';
      const ghost = p.state === 'not_installed' || p.state === 'unknown';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.setLineDash(ghost || p.state === 'offline' ? [3, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x, g.top - 6);
      ctx.lineTo(x, y - 12);
      ctx.stroke();
      ctx.setLineDash(ghost ? [2, 3] : []);
      roundRect(ctx, x - 5, y - 12, 10, 24, 5);
      if (!ghost && p.state !== 'offline') {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.9;
        ctx.fill();
        ctx.globalAlpha = 1;
      } else ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ghost ? 'rgba(143,179,172,0.7)' : '#e3f4ef';
      ctx.font = '600 11px "Archivo Variable", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(p.code, x + 9, y + 4);
    });
  };

  useEffect(() => {
    if (!animate) {
      draw(0);
      return;
    }
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      acc += dt;
      if (document.hidden) return;
      draw(acc, t);
      acc = 0;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [animate, popKey]);

  useEffect(() => { if (!animate) draw(0); });

  return (
    <div ref={wrap} className="tank-canvas" style={{ height }}>
      <canvas ref={canvas} role="img" aria-label={label} />
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawFish(ctx: CanvasRenderingContext2D, f: Fish, sim: boolean) {
  const L = f.len;
  const deep = f.s.id === 'angelfish';
  const H = deep ? L * 0.95 : L * clamp(0.18 + f.s.k * 12, 0.22, 0.52);
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.dir, 1);
  const wag = Math.sin(f.phase * 16) * 0.14;
  ctx.beginPath();
  if (deep) {
    ctx.moveTo(L * 0.45, 0);
    ctx.quadraticCurveTo(L * 0.1, -H * 0.62, -L * 0.25, -H * 0.5);
    ctx.lineTo(-L * 0.12, 0);
    ctx.lineTo(-L * 0.25, H * 0.5);
    ctx.quadraticCurveTo(L * 0.1, H * 0.62, L * 0.45, 0);
  } else {
    ctx.ellipse(L * 0.05, 0, L * 0.42, H / 2, 0, 0, Math.PI * 2);
  }
  const tailX = -L * 0.35;
  ctx.moveTo(tailX, 0);
  ctx.lineTo(tailX - L * 0.22, -H * (0.42 + wag));
  ctx.lineTo(tailX - L * 0.22, H * (0.42 - wag));
  ctx.closePath();
  if (f.ghost) {
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#e6dcc0';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = sim ? 'rgba(230,220,192,0.55)' : 'rgba(227,244,239,0.62)';
    ctx.fill();
    if (f.s.id === 'neon') {
      ctx.fillStyle = 'rgba(53,184,223,0.95)';
      ctx.fillRect(-L * 0.2, -H * 0.12, L * 0.5, H * 0.2);
    }
  }
  ctx.restore();
}

function drawPlant(ctx: CanvasRenderingContext2D, x: number, base: number, h: number, t: number, sim: boolean) {
  ctx.strokeStyle = sim ? 'rgba(230,220,192,0.35)' : 'rgba(127,177,37,0.45)';
  ctx.fillStyle = sim ? 'rgba(230,220,192,0.12)' : 'rgba(127,177,37,0.22)';
  ctx.lineWidth = 1.3;
  for (let s = -1; s <= 1; s += 2) {
    const sway = Math.sin(t * 0.6 + s) * 6;
    ctx.beginPath();
    ctx.moveTo(x + s * 3, base);
    ctx.quadraticCurveTo(x + s * 8 + sway * 0.4, base - h * 0.5, x + s * 4 + sway, base - h * (s > 0 ? 1 : 0.8));
    ctx.stroke();
    for (let k = 1; k < 5; k++) {
      const ly = base - (h * k) / 5.4;
      const lx = x + s * 3 + (sway * k) / 6;
      ctx.beginPath();
      ctx.ellipse(lx + s * 6, ly, 7, 2.4, s * -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
