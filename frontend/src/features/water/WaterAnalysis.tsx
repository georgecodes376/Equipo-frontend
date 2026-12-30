import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Empty, Prov, StatusMark, toast, useNow } from '../../components/ui';
import { PARAMS, STRIP_PARAMS, type ParamId, type StripSwatch } from '../../domain/parameters';
import { classify, rangeText, type Level } from '../../domain/status';
import type { StripParam, StripTest } from '../../services/api/contracts';
import { NotImplementedError } from '../../services/datasource';
import { useApp } from '../../state/app-store';
import { addStripTest, getSource } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { DAY, ago, clamp, fmt, fmtDate, fmtDateTime, isNum, toLocalInput } from '../../lib/util';
import './water.css';

const swatchFor = (p: ParamId, v: number | undefined): StripSwatch | undefined => {
  const sc = PARAMS[p].strip;
  if (!sc || !isNum(v)) return undefined;
  return sc.reduce((best, s) => (Math.abs(s.value - v) < Math.abs(best.value - v) ? s : best), sc[0]);
};

export function WaterAnalysis() {
  const strips = useApp((s) => s.strips);
  const s = useSettings();
  const now = useNow(60_000);
  const [sel, setSel] = useState<string[]>([]);
  const latest = strips[0];
  const compare = useMemo(() => {
    const ids = sel.length === 2 ? sel : strips.slice(0, 2).map((x) => x.id);
    const pair = ids.map((id) => strips.find((x) => x.id === id)).filter(Boolean) as StripTest[];
    return pair.sort((a, b) => a.takenAt - b.takenAt);
  }, [sel, strips]);
  const due = latest ? latest.takenAt + s.stripIntervalDays * DAY : now;

  const toggle = (id: string) =>
    setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-2)));

  return (
    <div className="wa">
      <header className="page-head">
        <div>
          <h1>Análisis del agua</h1>
          <p>Resultados de tiras reactivas: registro manual hoy, lectura por cámara cuando el backend la ofrezca.</p>
        </div>
        {latest && (
          <span className={`chip${due < now ? ' chip--warn' : ''}`}>
            {due < now ? `Prueba pendiente desde ${fmtDate(due)}` : `Próxima prueba recomendada: ${fmtDate(due)}`}
          </span>
        )}
      </header>

      {latest ? (
        <section className="panel wa-latest" aria-labelledby="wa-last">
          <div className="panel-head">
            <div>
              <h2 id="wa-last">Última prueba</h2>
              <p className="sub">{fmtDateTime(latest.takenAt)}, {ago(latest.takenAt, now)}. {latest.stripBrand ?? 'Tira genérica'}, registro {latest.method === 'camera' ? 'por cámara' : 'manual'}.</p>
            </div>
            <Prov p={latest.demo ? 'demo' : 'medido'} title={latest.demo ? 'Prueba de demostración' : 'Registrada por el usuario'} />
          </div>
          <DigitalStrip test={latest} />
        </section>
      ) : (
        <Empty title="Aún no hay pruebas registradas">Registra la primera prueba de tiras con el formulario de abajo para evaluar nitrógeno, dureza y cloro.</Empty>
      )}

      <div className="wa-cols">
        <EntryForm />
        <div className="stack">
          <History strips={strips} sel={sel} toggle={toggle} />
          {compare.length === 2 && <Compare a={compare[0]} b={compare[1]} manual={sel.length === 2} />}
        </div>
      </div>

      <section className="panel" aria-labelledby="wa-trend">
        <div className="panel-head">
          <div>
            <h2 id="wa-trend">Evolución por parámetro</h2>
            <p className="sub">Cada punto es una prueba. Banda: rango normal. Valores discretos según la escala de la tira.</p>
          </div>
        </div>
        <div className="wa-multiples">
          {STRIP_PARAMS.map((p) => <DotTrend key={p} param={p} strips={strips} />)}
        </div>
      </section>
    </div>
  );
}

function DigitalStrip({ test }: { test: StripTest }) {
  const s = useSettings();
  return (
    <div className="dstrip">
      <div className="dstrip-handle" aria-hidden="true" />
      {STRIP_PARAMS.map((p) => {
        const v = test.values[p];
        const sw = swatchFor(p, v);
        const lvl: Level = p === 'ph' ? classify(v, s.ranges.ph) : classify(v, s.ranges[p]);
        return (
          <div className="dpad" key={p}>
            <span className="dpad-color" style={{ background: sw?.color ?? 'transparent' }} data-empty={!sw || undefined} />
            <span className="dpad-code">{PARAMS[p].short}</span>
            <b className="dpad-val">{isNum(v) ? fmt(v, v % 1 ? (p === 'ammonia' ? 2 : 1) : 0) : '—'}<small>{isNum(v) ? PARAMS[p].unit : 'no medido'}</small></b>
            {isNum(v) && <StatusMark level={lvl} size={14} />}
          </div>
        );
      })}
    </div>
  );
}

function EntryForm() {
  const [values, setValues] = useState<Partial<Record<StripParam, number>>>({});
  const [when, setWhen] = useState(() => toLocalInput(Date.now()));
  const [brand, setBrand] = useState('Tiras 7 en 1');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const count = Object.keys(values).length;

  const save = async () => {
    setBusy(true);
    try {
      await addStripTest({ takenAt: new Date(when).getTime(), values, stripBrand: brand || undefined, method: 'manual', note: note || undefined });
      toast(`Prueba registrada con ${count} parámetros`);
      setValues({});
      setNote('');
      setWhen(toLocalInput(Date.now()));
    } catch (e) {
      toast(`No se pudo registrar la prueba: ${(e as Error).message}`, 'crit');
    } finally {
      setBusy(false);
    }
  };
  const tryCamera = async () => {
    try {
      await getSource()?.scanStrip(new Blob());
    } catch (e) {
      toast(e instanceof NotImplementedError ? 'El backend todavía no ofrece lectura de tiras por cámara.' : `Error del lector: ${(e as Error).message}`, 'info');
    }
  };

  return (
    <section className="panel wa-form" aria-labelledby="wa-new">
      <div className="panel-head">
        <div>
          <h2 id="wa-new">Registrar prueba</h2>
          <p className="sub">Toca el color que más se parezca a cada cuadro de tu tira. Deja sin marcar lo que no midas.</p>
        </div>
      </div>
      <div className="wa-pads">
        {STRIP_PARAMS.map((p) => {
          const def = PARAMS[p];
          const v = values[p];
          return (
            <fieldset key={p} className="wa-pad">
              <legend>
                <span>{def.label}</span>
                <span className="faint xsmall">{isNum(v) ? `${fmt(v, def.decimals)} ${def.unit}` : 'sin marcar'}</span>
              </legend>
              <div className="wa-swatches" role="radiogroup" aria-label={def.label}>
                {def.strip!.map((sw) => (
                  <button
                    key={sw.value}
                    type="button"
                    role="radio"
                    aria-checked={v === sw.value}
                    className="wa-sw"
                    onClick={() => setValues((cur) => (cur[p] === sw.value ? omit(cur, p) : { ...cur, [p]: sw.value }))}
                    title={`${sw.value} ${def.unit}`}
                  >
                    <i style={{ background: sw.color }} />
                    <span>{sw.value}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
      <p className="xsmall faint wa-note">Colores aproximados. Compara siempre con la carta impresa de tu marca de tiras.</p>
      <div className="wa-meta">
        <label className="field"><span>Fecha y hora de la prueba</span><input className="input" type="datetime-local" value={when} max={toLocalInput(Date.now())} onChange={(e) => setWhen(e.target.value)} /></label>
        <label className="field"><span>Marca de tiras</span><input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} /></label>
        <label className="field wa-meta-wide"><span>Nota</span><input className="input" value={note} placeholder="Por ejemplo: antes del cambio de agua" onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="wa-actions">
        <button className="btn btn--primary" disabled={!count || busy} onClick={save}><Icon name="save" size={16} />Registrar prueba</button>
        <span className="small muted">{count ? `${count} de ${STRIP_PARAMS.length} parámetros marcados` : 'Marca al menos un parámetro'}</span>
      </div>
      <div className="wa-ocr">
        <Icon name="camera" size={20} />
        <div>
          <b>Lectura automática con cámara</b>
          <p className="small muted">Aún no implementada. La interfaz ya está preparada: cuando el backend exponga <code>POST /api/v1/strip-tests/scan</code>, la foto se enviará ahí y los valores detectados aparecerán marcados aquí para que los confirmes antes de guardar.</p>
        </div>
        <button className="btn btn--sm" onClick={tryCamera}>Comprobar disponibilidad</button>
      </div>
    </section>
  );
}
function omit<T extends object, K extends keyof T>(o: T, k: K): T {
  const c = { ...o };
  delete c[k];
  return c;
}

function History({ strips, sel, toggle }: { strips: StripTest[]; sel: string[]; toggle: (id: string) => void }) {
  const s = useSettings();
  if (!strips.length) return <Empty title="Sin historial">Las pruebas registradas aparecerán aquí con su fecha y hora.</Empty>;
  return (
    <section className="panel" aria-labelledby="wa-hist">
      <div className="panel-head">
        <div>
          <h2 id="wa-hist">Historial de mediciones</h2>
          <p className="sub">Marca dos pruebas para compararlas.</p>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th><span className="sr-only">Comparar</span></th>
              <th>Fecha</th>
              {STRIP_PARAMS.map((p) => <th key={p} title={PARAMS[p].label}>{PARAMS[p].short}</th>)}
            </tr>
          </thead>
          <tbody>
            {strips.map((t) => (
              <tr key={t.id}>
                <td><input type="checkbox" aria-label={`Comparar prueba del ${fmtDateTime(t.takenAt)}`} checked={sel.includes(t.id)} onChange={() => toggle(t.id)} /></td>
                <td className="wa-date">{fmtDateTime(t.takenAt)}{t.demo && <span className="faint xsmall"> demo</span>}</td>
                {STRIP_PARAMS.map((p) => {
                  const v = t.values[p];
                  const lvl = classify(v, s.ranges[p]);
                  return (
                    <td key={p}>
                      {isNum(v) ? <span className="wa-cell"><span className={`dot dot--${lvl}`} aria-label={lvl} />{fmt(v, v % 1 ? 2 : 0)}</span> : <span className="faint">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Compare({ a, b, manual }: { a: StripTest; b: StripTest; manual: boolean }) {
  const s = useSettings();
  return (
    <section className="panel" aria-labelledby="wa-cmp">
      <div className="panel-head">
        <div>
          <h2 id="wa-cmp">Comparación</h2>
          <p className="sub">{manual ? 'Pruebas seleccionadas' : 'Las dos pruebas más recientes'}: {fmtDate(a.takenAt)} frente a {fmtDate(b.takenAt)}.</p>
        </div>
      </div>
      <table className="table">
        <thead><tr><th>Parámetro</th><th>{fmtDate(a.takenAt)}</th><th>{fmtDate(b.takenAt)}</th><th>Cambio</th><th>Rango normal</th></tr></thead>
        <tbody>
          {STRIP_PARAMS.map((p) => {
            const va = a.values[p], vb = b.values[p];
            const la = classify(va, s.ranges[p]), lb = classify(vb, s.ranges[p]);
            const d = isNum(va) && isNum(vb) ? vb - va : null;
            return (
              <tr key={p}>
                <td>{PARAMS[p].label}</td>
                <td>{isNum(va) ? <span className="wa-cell"><span className={`dot dot--${la}`} />{fmt(va, va % 1 ? 2 : 0)}</span> : '—'}</td>
                <td>{isNum(vb) ? <span className="wa-cell"><span className={`dot dot--${lb}`} />{fmt(vb, vb % 1 ? 2 : 0)}</span> : '—'}</td>
                <td className={d && Math.abs(d) > 1e-9 ? (worse(la, lb) ? 'wa-worse' : better(la, lb) ? 'wa-better' : '') : 'faint'}>
                  {d === null ? '—' : Math.abs(d) < 1e-9 ? 'igual' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d), Math.abs(d) % 1 ? 2 : 0)}`}
                  {worse(la, lb) && ' (empeora)'}{better(la, lb) && ' (mejora)'}
                </td>
                <td className="faint">{rangeText(s.ranges[p], PARAMS[p].unit, 2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
const rank = (l: Level) => ({ unknown: 0, ok: 1, warn: 2, crit: 3 })[l];
const worse = (a: Level, b: Level) => a !== 'unknown' && b !== 'unknown' && rank(b) > rank(a);
const better = (a: Level, b: Level) => a !== 'unknown' && b !== 'unknown' && rank(b) < rank(a);

function DotTrend({ param, strips }: { param: StripParam; strips: StripTest[] }) {
  const s = useSettings();
  const def = PARAMS[param];
  const pts = strips.filter((t) => isNum(t.values[param])).map((t) => ({ t: t.takenAt, v: t.values[param] as number })).sort((a, b) => a.t - b.t);
  const W = 280, H = 96, l = 34, r = 40, top = 10, bottom = 18;
  const range = s.ranges[param];
  const scaleVals = def.strip!.map((x) => x.value);
  const vmax = Math.max(...pts.map((p) => p.v), range.okMax ?? 0, scaleVals[Math.min(scaleVals.length - 1, 3)]);
  const lo = param === 'ph' ? Math.min(6.2, ...pts.map((p) => p.v)) - 0.1 : 0;
  const hi = param === 'ph' ? Math.max(7.8, vmax) + 0.1 : vmax * 1.1 || 1;
  const t0 = pts[0]?.t ?? 0, t1 = pts[pts.length - 1]?.t ?? 1;
  const X = (t: number) => l + ((t - t0) / Math.max(1, t1 - t0)) * (W - l - r);
  const Y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const last = pts[pts.length - 1];
  const bandHi = clamp(range.okMax ?? hi, lo, hi), bandLo = clamp(range.okMin ?? lo, lo, hi);
  return (
    <figure className="dt">
      <figcaption><b>{def.label}</b> <span className="faint">{def.unit}</span></figcaption>
      {pts.length < 2 ? (
        <p className="xsmall faint">Se necesitan al menos dos pruebas.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${def.label}: ${pts.length} pruebas, último valor ${last.v} ${def.unit}`}>
          <rect x={l} width={W - l - r} y={Y(bandHi)} height={Math.max(0, Y(bandLo) - Y(bandHi))} fill="rgba(47,224,194,.07)" />
          <line x1={l} x2={W - r} y1={H - bottom} y2={H - bottom} stroke="var(--axis)" />
          <text x={l - 6} y={Y(hi * 0.98) + 4} className="tchart-tick" textAnchor="end">{fmt(hi, param === 'ph' ? 1 : 0)}</text>
          <text x={l - 6} y={Y(lo) + 4} className="tchart-tick" textAnchor="end">{fmt(lo, param === 'ph' ? 1 : 0)}</text>
          <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t)} ${Y(p.v)}`).join('')} fill="none" stroke="var(--series)" strokeOpacity=".5" strokeWidth="1.5" />
          {pts.map((p) => {
            const lvl = classify(p.v, range);
            return (
              <circle key={p.t} cx={X(p.t)} cy={Y(p.v)} r="4" fill={lvl === 'ok' ? 'var(--series)' : lvl === 'warn' ? 'var(--warn)' : 'var(--crit)'} stroke="var(--trench)" strokeWidth="2">
                <title>{`${fmtDate(p.t)}: ${p.v} ${def.unit}`}</title>
              </circle>
            );
          })}
          <text x={X(last.t) + 8} y={Y(last.v) + 4} className="tchart-end">{fmt(last.v, last.v % 1 ? 2 : 0)}</text>
          <text x={l} y={H - 4} className="tchart-tick">{fmtDate(t0)}</text>
          <text x={W - r} y={H - 4} className="tchart-tick" textAnchor="end">{fmtDate(t1)}</text>
        </svg>
      )}
    </figure>
  );
}
