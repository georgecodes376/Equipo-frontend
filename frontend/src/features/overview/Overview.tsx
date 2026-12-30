import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { TankCanvas, type ProbeAnchor } from '../../components/TankCanvas';
import { TrafficLight, LOAD_WORD, LOAD_MEANING } from '../../components/TrafficLight';
import { TimeChart, type ChartRow } from '../../components/charts/TimeChart';
import { Prov, RangeMeter, Seg, Sparkline, StatusMark, convertValue, displayValue, unitOf, useNow } from '../../components/ui';
import { PARAMS } from '../../domain/parameters';
import { rangeText, type Level } from '../../domain/status';
import { useApp, useIsDemo } from '../../state/app-store';
import { useSensorHistory, navigate } from '../../state/hooks';
import { ecosystemLevel, useChannels, type Channel } from '../../state/selectors';
import { useSettings } from '../../state/settings';
import { tankGeometry } from '../../simulation/engine';
import { DAY, HOUR, ago, duration, fmt, fmtSigned, isNum } from '../../lib/util';
import './overview.css';

const HEADLINE: Record<Level, string> = {
  ok: 'El ecosistema está estable',
  warn: 'El ecosistema requiere atención',
  crit: 'Condición crítica en el acuario',
  unknown: 'Esperando datos suficientes',
};

export function Overview({ motionOk }: { motionOk: boolean }) {
  const now = useNow(1000);
  const channels = useChannels(now);
  const load = useApp((s) => s.load);
  const strips = useApp((s) => s.strips);
  const alerts = useApp((s) => s.alerts);
  const conn = useApp((s) => s.connection);
  const settings = useSettings();

  const installed = channels.filter((c) => c.sensor?.installed);
  const online = installed.filter((c) => c.state === 'online' || c.state === 'stale');
  const offlineN = installed.filter((c) => c.state === 'offline' || c.state === 'error').length;
  const eco = ecosystemLevel(channels, load?.level);
  const level: Level = eco === 'ok' && offlineN ? 'warn' : eco;
  const disconnected = conn.status === 'offline';
  const headline = disconnected
    ? 'Sin conexión con el servicio de datos'
    : eco === 'ok' && offlineN ? `Sin anomalías en los sensores activos; ${offlineN === 1 ? 'un sensor no responde' : `${offlineN} sensores no responden`}` : HEADLINE[level];
  const pending = alerts.filter((a) => !a.resolvedAt && !a.ackAt);
  const outOfRange = channels.filter((c) => c.level === 'warn' || c.level === 'crit');

  return (
    <div className="ov">
      <section className={`ov-statement ov-statement--${level}`} aria-labelledby="ov-h">
        <div className="ov-state">
          <StatusMark level={disconnected ? 'crit' : level} label="" size={30} />
          <div>
            <h1 id="ov-h">{headline}</h1>
            <p className="ov-sentence">
              {disconnected && 'Se muestran los últimos valores conocidos y la conexión se reintenta sola. '}
              {installed.length ? `${online.length} de ${installed.length} sensores en línea. ` : disconnected ? '' : 'El servicio no ha reportado sensores. '}
              {outOfRange.length ? `${outOfRange.map((c) => PARAMS[c.param].label).join(', ')} fuera del rango normal. ` : installed.length ? 'Todas las lecturas dentro del rango normal. ' : ''}
              {strips[0] ? `Última prueba de tiras ${ago(strips[0].takenAt, now)}.` : 'Aún no hay pruebas de tiras.'}
            </p>
          </div>
        </div>
        <button className="ov-load" onClick={() => navigate('bioload')} aria-label="Ver detalle de carga biológica">
          <TrafficLight level={load?.level ?? 'unknown'} orientation="horizontal" size="sm" />
          <span className="ov-load-text">
            <span className="ov-load-k">Carga biológica</span>
            <b>{LOAD_WORD[load?.level ?? 'unknown']}</b>
            <span className="ov-load-m">{LOAD_MEANING[load?.level ?? 'unknown']}{load ? `, confianza ${load.confidence}` : ''}</span>
          </span>
          <Icon name="chev-right" size={18} />
        </button>
      </section>

      <TankSection channels={channels} motionOk={motionOk && settings.appearance.tankAnimation} />

      <div className="ov-lower">
        <Evolution channels={channels} />
        <aside className="ov-aside">
          <section className="panel">
            <div className="panel-head">
              <h2>Pendientes</h2>
              <a className="small" href="#alerts">Centro de alertas</a>
            </div>
            {pending.length === 0 ? (
              <p className="muted small">Nada pendiente. Las alertas nuevas aparecerán aquí.</p>
            ) : (
              <ul className="ov-pending">
                {[...pending].sort((a, b) => sev(b.severity) - sev(a.severity) || b.raisedAt - a.raisedAt).slice(0, 4).map((a) => (
                  <li key={a.id}>
                    <StatusMark level={a.severity === 'critical' ? 'crit' : a.severity === 'warning' ? 'warn' : 'unknown'} label="" size={16} />
                    <div>
                      <b>{a.title}</b>
                      {a.detail && <span>{a.detail}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <SystemSince connLabel={conn.source === 'demo' ? 'Generador DEMO del navegador' : conn.label} />
        </aside>
      </div>
    </div>
  );
}
const sev = (s: string) => (s === 'critical' ? 3 : s === 'warning' ? 2 : 1);

function TankSection({ channels, motionOk }: { channels: Channel[]; motionOk: boolean }) {
  const aquarium = useApp((s) => s.aquarium);
  const aqSource = useApp((s) => s.aquariumSource);
  const box = useRef<HTMLDivElement>(null);
  const tankBox = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [anchors, setAnchors] = useState<ProbeAnchor[]>([]);
  const [lines, setLines] = useState<Array<{ id: string; d: string; color: string; dashed: boolean }>>([]);
  const turb = channels.find((c) => c.kind === 'turbidity')?.value ?? null;
  const geo = aquarium ? tankGeometry(aquarium) : null;
  const [short, setShort] = useState(() => window.innerHeight < 760);
  useEffect(() => {
    const on = () => setShort(window.innerHeight < 760);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const probes = useMemo(() => channels.map((c) => ({ id: c.kind, code: c.code, state: c.sensor ? c.state : ('not_installed' as const) })), [channels]);

  const measure = useCallback(() => {
    const b = box.current?.getBoundingClientRect();
    const t = tankBox.current?.querySelector('canvas')?.getBoundingClientRect();
    if (!b || !t || window.innerWidth < 1100) return setLines([]);
    const n = anchors.length;
    const out = anchors.map((a, i) => {
      const row = rowRefs.current[a.id]?.getBoundingClientRect();
      const ch = channels.find((c) => c.kind === a.id);
      if (!row || !ch) return null;
      const ox = t.left - b.left;
      const oy = t.top - b.top;
      const hx = ox + a.x;
      const trayY = oy + 6 + i * 7;
      const gx = t.right - b.left + 8 + (n - 1 - i) * 8;
      const ry = row.top - b.top + 26;
      const rx = row.left - b.left - 6;
      const color = ch.state === 'online' ? 'rgba(47,224,194,.55)' : ch.state === 'offline' || ch.state === 'error' ? 'rgba(229,72,77,.6)' : ch.state === 'stale' ? 'rgba(251,179,21,.6)' : 'rgba(143,179,172,.35)';
      return { id: a.id, d: `M${hx} ${oy + a.topY} V${trayY} H${gx} V${ry} H${rx}`, color, dashed: !ch.sensor?.installed || ch.state === 'offline' };
    });
    setLines(out.filter(Boolean) as typeof lines);
  }, [anchors, channels]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <section className="ov-tank panel panel--flush" ref={box} aria-label="Estado del agua por sensor">
      <div className="ov-tank-visual" ref={tankBox}>
        <div className="ov-tank-cap">
          <h2>{aquarium?.name ?? 'Acuario'}</h2>
          <span className="muted small">
            {aquarium ? `${aquarium.volumeL} L netos, ${aquarium.population.reduce((s, p) => s + p.count, 0)} peces` : 'Sin configuración'}
          </span>
          {aqSource !== 'api' && <Prov p={aqSource === 'demo' ? 'demo' : 'configurado'} title="Población y dimensiones capturadas en Ajustes, no medidas" />}
        </div>
        {aquarium && geo ? (
          <TankCanvas
            population={aquarium.population}
            turbidity={turb}
            plants={aquarium.plants}
            lengthCm={geo.lengthCm}
            heightCm={geo.heightCm}
            probes={probes}
            animate={motionOk}
            onProbes={setAnchors}
            height={short ? 260 : 340}
            label={`Corte del acuario: ${aquarium.population.reduce((s, p) => s + p.count, 0)} peces a escala, turbidez ${turb === null ? 'sin dato' : fmt(turb, 1) + ' NTU'}`}
          />
        ) : null}
        <p className="ov-tank-legend xsmall faint">
          Peces a escala con su tamaño adulto. Tono y partículas del agua según la turbidez medida. Sondas coloreadas por estado de comunicación.
        </p>
      </div>
      <div className="ov-readouts">
        {channels.map((c) => (
          <Readout key={c.kind} c={c} rowRef={(el) => (rowRefs.current[c.kind] = el)} />
        ))}
      </div>
      <svg className="ov-leaders" aria-hidden="true">
        {lines.map((l) => (
          <path key={l.id} d={l.d} stroke={l.color} strokeDasharray={l.dashed ? '3 4' : undefined} />
        ))}
      </svg>
    </section>
  );
}

function Readout({ c, rowRef }: { c: Channel; rowRef: (el: HTMLDivElement | null) => void }) {
  const s = useSettings();
  const estimates = useApp((st) => st.estimates);
  const demo = useIsDemo();
  const p = PARAMS[c.param];
  const range = s.ranges[c.param];
  const scale = p.scale;
  const conn = useApp((st) => st.connection.status);
  if (!c.sensor) {
    return (
      <div className="ro ro--absent" ref={rowRef}>
        <div className="ro-top">
          <span className="ro-name">{p.label}</span>
          <span className="chip">{conn === 'offline' ? 'Esperando conexión' : 'No reportado'}</span>
        </div>
        <p className="xsmall faint">{conn === 'offline' ? 'El canal aparecerá cuando el servicio de datos responda.' : 'El backend no incluye este canal en su lista de sensores.'}</p>
      </div>
    );
  }
  const notInstalled = !c.sensor.installed;
  const dv = displayValue(c.param, c.value, s);

  if (notInstalled) {
    const est = c.kind === 'dissolved_oxygen' ? estimates?.doEstimate : undefined;
    return (
      <div className="ro ro--absent" ref={rowRef}>
        <div className="ro-top">
          <span className="ro-name">{p.label}</span>
          <span className="chip">Sensor no instalado</span>
        </div>
        {isNum(est) ? (
          <>
            <div className="ro-val ro-val--est">
              <b>≈ {fmt(est, 1)}</b><span>{p.unit}</span>
              <Prov p="estimado" title="Estimado por el modelo a partir de la población, el filtro y la temperatura" />
            </div>
            <p className="xsmall faint">Estimación del modelo mientras no exista sensor. No es una medición.</p>
          </>
        ) : (
          <p className="xsmall faint">Canal previsto. Al conectar el sensor aparecerá aquí automáticamente.</p>
        )}
      </div>
    );
  }
  const offline = c.state === 'offline' || c.state === 'error';
  return (
    <div className={`ro ro--${c.level}${offline ? ' ro--off' : ''}`} ref={rowRef}>
      <div className="ro-top">
        <span className="ro-name">{p.label}</span>
        {offline ? <StatusMark level="crit" label="Sin comunicación" size={14} /> : c.level === 'warn' || c.level === 'crit' ? <StatusMark level={c.level} size={14} /> : <Prov p={demo ? 'demo' : 'medido'} />}
      </div>
      <div className="ro-val">
        <b>{offline ? '—' : dv.text}</b>
        <span>{dv.unit}</span>
        {!offline && isNum(c.delta1h) && (
          <em className="ro-delta">{fmtSigned(convertValue(c.param, (c.value ?? 0), s) - convertValue(c.param, (c.value ?? 0) - c.delta1h, s), p.decimals)} en 1 h</em>
        )}
        <Sparkline points={c.live.map((x) => ({ t: x.t, v: isNum(x.v) ? convertValue(c.param, x.v, s) : null }))} width={86} height={26} />
      </div>
      {offline ? (
        <p className="xsmall faint">Último valor {c.reading && isNum(c.reading.v) ? `${fmt(convertValue(c.param, c.reading.v, s), p.decimals)} ${dv.unit} ` : ''}{ago(c.sensor?.lastSeen)}. El sistema sigue funcionando con el resto de sensores.</p>
      ) : (
        <div className="ro-range">
          <RangeMeter value={c.value} range={range} scale={scale} />
          <span className="xsmall faint">normal {rangeText(range, p.unit, p.decimals)}</span>
        </div>
      )}
    </div>
  );
}

const RANGES = [
  { value: 6, label: '6 h', ms: 6 * HOUR, step: 60 },
  { value: 24, label: '24 h', ms: DAY, step: 300 },
  { value: 168, label: '7 días', ms: 7 * DAY, step: 1800 },
];

function Evolution({ channels }: { channels: Channel[] }) {
  const s = useSettings();
  const [r, setR] = useState(24);
  const cfg = RANGES.find((x) => x.value === r)!;
  const live = channels.filter((c) => c.sensor?.installed);
  const ids = live.map((c) => c.sensor!.id);
  const { data, loading, x } = useSensorHistory(ids, cfg.ms, cfg.step);
  const rows: ChartRow[] = live.map((c) => {
    const p = PARAMS[c.param];
    const range = s.ranges[c.param];
    const conv = (v: number | undefined) => (isNum(v) ? convertValue(c.param, v, s) : undefined);
    return {
      id: c.kind,
      label: p.label,
      unit: unitOf(c.param, s),
      decimals: p.decimals,
      band: { lo: conv(range.okMin), hi: conv(range.okMax) },
      floor: c.param === 'turbidity' || c.param === 'tds' ? 0 : undefined,
      series: [{ id: c.kind, label: p.label, color: 'var(--series)', points: (data[c.sensor!.id] ?? []).map((pt) => ({ t: pt.t, v: isNum(pt.v) ? convertValue(c.param, pt.v, s) : null })) }],
    };
  });
  return (
    <section className="panel ov-evo" aria-labelledby="evo-h">
      <div className="panel-head">
        <div>
          <h2 id="evo-h">Evolución de parámetros</h2>
          <p className="sub">Banda sombreada: rango normal configurado. Los huecos son periodos sin lectura.</p>
        </div>
        <Seg label="Rango de tiempo" value={r} onChange={setR} options={RANGES.map((x) => ({ value: x.value, label: x.label }))} />
      </div>
      {rows.length ? <TimeChart rows={rows} x={x} rowHeight={64} ariaLabel={`Evolución de ${rows.map((x) => x.label).join(', ')} en ${cfg.label}`} dim={loading && !Object.keys(data).length} /> : <p className="muted">Sin sensores con historial.</p>}
    </section>
  );
}

function SystemSince({ connLabel }: { connLabel: string }) {
  const system = useApp((s) => s.system);
  const now = useNow(10_000);
  return (
    <section className="panel">
      <div className="panel-head"><h2>Desde el arranque</h2>{system?.demo && <Prov p="demo" />}</div>
      {system ? (
        <dl className="kv">
          <dt>Sistema activo</dt><dd>{duration(now - system.bootTime)}</dd>
          {isNum(system.readingsSinceBoot) && (<><dt>Lecturas registradas</dt><dd>{system.readingsSinceBoot.toLocaleString('es-MX')}</dd></>)}
          <dt>Equipo</dt><dd>{system.hostname}</dd>
          <dt>Sistema operativo</dt><dd>{system.os.name}</dd>
          <dt>Fuente de datos</dt><dd>{connLabel}</dd>
          <dt>Versión</dt><dd>AQUA OS {system.appVersion}, API {system.apiVersion}</dd>
        </dl>
      ) : (
        <p className="muted small">El servicio de datos no ha reportado información del sistema.</p>
      )}
    </section>
  );
}
