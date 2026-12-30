import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { TimeChart } from '../../components/charts/TimeChart';
import { Empty, Prov, Seg, StatusMark, convertValue, displayValue, unitOf, useNow } from '../../components/ui';
import { PARAMS } from '../../domain/parameters';
import type { SensorState } from '../../services/api/contracts';
import { useApp, useIsDemo } from '../../state/app-store';
import { useSensorHistory } from '../../state/hooks';
import { setDemoDisconnect } from '../../state/runtime';
import { useChannels, type Channel } from '../../state/selectors';
import { useSettings } from '../../state/settings';
import { DAY, HOUR, ago, fmt, fmtDate, isNum } from '../../lib/util';
import './sensors.css';

const STATE_TEXT: Record<SensorState | 'unknown', { t: string; lvl: 'ok' | 'warn' | 'crit' | 'unknown' }> = {
  online: { t: 'En línea', lvl: 'ok' },
  stale: { t: 'Lecturas retrasadas', lvl: 'warn' },
  offline: { t: 'Sin comunicación', lvl: 'crit' },
  calibrating: { t: 'En calibración', lvl: 'warn' },
  error: { t: 'Error del controlador', lvl: 'crit' },
  not_installed: { t: 'No instalado', lvl: 'unknown' },
  unknown: { t: 'No reportado', lvl: 'unknown' },
};

const RANGES = [
  { v: 1, label: '1 h', ms: HOUR, step: 15 },
  { v: 6, label: '6 h', ms: 6 * HOUR, step: 60 },
  { v: 24, label: '24 h', ms: DAY, step: 300 },
  { v: 168, label: '7 días', ms: 7 * DAY, step: 1800 },
];

export function Sensors() {
  const now = useNow(2000);
  const channels = useChannels(now);
  const [r, setR] = useState(6);
  const cfg = RANGES.find((x) => x.v === r)!;
  const installed = channels.filter((c) => c.sensor?.installed);
  const { data, x, loading } = useSensorHistory(installed.map((c) => c.sensor!.id), cfg.ms, cfg.step);

  return (
    <div className="sn">
      <header className="page-head">
        <div>
          <h1>Sensores</h1>
          <p>Estado de comunicación, lecturas e historial de cada canal. Si un sensor se desconecta, el resto del sistema sigue funcionando.</p>
        </div>
      </header>
      <Topology channels={channels} />
      <div className="sn-filter">
        <Seg label="Rango del historial" value={r} onChange={setR} options={RANGES.map((x) => ({ value: x.v, label: x.label }))} />
        <span className="small muted">El rango se aplica a todas las gráficas de esta sección.</span>
      </div>
      <div className="grid-2">
        {channels.map((c) => (
          <SensorPanel key={c.kind} c={c} points={c.sensor ? data[c.sensor.id] ?? [] : []} x={x} dim={loading} rangeLabel={cfg.label} />
        ))}
      </div>
    </div>
  );
}

function Topology({ channels }: { channels: Channel[] }) {
  const conn = useApp((s) => s.connection);
  const system = useApp((s) => s.system);
  const linkLvl = conn.status === 'online' ? 'ok' : conn.status === 'offline' ? 'crit' : 'warn';
  return (
    <section className="panel sn-topo" aria-label="Ruta de comunicación de los sensores">
      <div className="topo-node">
        <Icon name="server" size={18} />
        <div><b>{system?.hostname ?? 'Equipo'}</b><span>{system?.os.name ?? 'sistema sin reportar'}</span></div>
      </div>
      <div className={`topo-link topo-link--${linkLvl}`}><span>{conn.source === 'demo' ? 'en el navegador' : 'HTTP + SSE'}</span></div>
      <div className="topo-node">
        <Icon name={conn.status === 'offline' ? 'unlink' : 'link'} size={18} />
        <div><b>Servicio de datos</b><span>{conn.source === 'demo' ? 'Generador DEMO' : conn.label.replace('API local ', '')}{isNum(conn.latencyMs) && conn.source !== 'demo' ? `, ${conn.latencyMs} ms` : ''}</span></div>
      </div>
      <div className="topo-link topo-link--bus"><span>canales</span></div>
      <ul className="topo-bus">
        {channels.map((c) => {
          const st = STATE_TEXT[c.sensor ? c.state : 'not_installed'];
          return (
            <li key={c.kind} className={`topo-ch topo-ch--${st.lvl}`} title={`${PARAMS[c.param].label}: ${st.t}`}>
              <span className={`dot dot--${st.lvl}`} />
              <b>{c.code}</b>
              <span>{st.t}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SensorPanel({ c, points, x, dim, rangeLabel }: { c: Channel; points: Array<{ t: number; v: number | null }>; x: [number, number]; dim: boolean; rangeLabel: string }) {
  const s = useSettings();
  const alerts = useApp((st) => st.alerts);
  const src = useApp((st) => st.connection.source);
  const demo = useIsDemo();
  const demoOff = useApp((st) => st.demoDisconnected);
  const p = PARAMS[c.param];
  const sen = c.sensor;

  if (!sen || !sen.installed) {
    return (
      <section className="panel sn-panel sn-panel--absent" aria-label={`${p.label}: no instalado`}>
        <div className="sn-head">
          <div><h2>{p.label}</h2><span className="chip">{c.code}</span></div>
          <StatusMark level="unknown" label="No instalado" size={15} />
        </div>
        <Empty title="Canal previsto, sin hardware">
          Cuando el backend reporte este sensor en <code>GET /api/v1/sensors</code> con <code>installed: true</code>, aparecerán aquí sus lecturas, historial y estado.
          {c.kind === 'dissolved_oxygen' && ' Mientras tanto, la carga biológica usa una estimación del modelo, marcada como estimada.'}
        </Empty>
      </section>
    );
  }

  const st = STATE_TEXT[c.state];
  const dv = displayValue(c.param, c.value, s);
  const conv = points.map((pt) => ({ t: pt.t, v: isNum(pt.v) ? convertValue(c.param, pt.v, s) : null }));
  const vals = conv.filter((q) => isNum(q.v)).map((q) => q.v as number);
  const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN;
  const sd = vals.length > 2 ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1)) : NaN;
  const gaps = points.filter((q) => q.v === null).length;
  const range = s.ranges[c.param];
  const mine = alerts.filter((a) => a.sensorId === sen.id && !a.resolvedAt);
  const isOff = demoOff.includes(sen.id);
  const offline = c.state === 'offline' || c.state === 'error';

  return (
    <section className={`panel sn-panel sn-panel--${st.lvl}`} aria-label={`${p.label}: ${st.t}`}>
      <div className="sn-head">
        <div><h2>{p.label}</h2><span className="chip">{c.code}</span></div>
        <StatusMark level={st.lvl} label={st.t} size={15} />
      </div>
      <div className="sn-val">
        <b>{offline ? '—' : dv.text}</b><span>{dv.unit}</span>
        {!offline && <Prov p={demo ? 'demo' : 'medido'} />}
        {offline && <span className="small muted">Último dato {ago(sen.lastSeen)}</span>}
      </div>
      {points.length ? (
        <TimeChart
          rows={[{
            id: c.kind, label: `Historial ${rangeLabel}`, unit: unitOf(c.param, s), decimals: p.decimals, fit: 'data',
            band: { lo: isNum(range.okMin) ? convertValue(c.param, range.okMin, s) : undefined, hi: isNum(range.okMax) ? convertValue(c.param, range.okMax, s) : undefined },
            series: [{ id: c.kind, label: p.label, color: 'var(--series)', points: conv }],
          }]}
          x={x}
          rowHeight={120}
          ariaLabel={`Historial de ${p.label} en ${rangeLabel}`}
          dim={dim}
        />
      ) : (
        <p className="muted small">Cargando historial…</p>
      )}
      <dl className="kv sn-kv">
        <dt>Estabilidad en {rangeLabel}</dt><dd>{vals.length ? `${fmt(Math.min(...vals), p.decimals)}–${fmt(Math.max(...vals), p.decimals)}, σ ${fmt(sd, p.decimals + 1)}` : '—'}</dd>
        <dt>Huecos sin lectura</dt><dd>{gaps ? `${gaps} muestras` : 'ninguno'}</dd>
        <dt>Muestreo</dt><dd>cada {sen.sampleIntervalS} s</dd>
        <dt>Última comunicación</dt><dd>{ago(sen.lastSeen)}{isNum(sen.latencyMs) ? `, ${sen.latencyMs} ms` : ''}</dd>
        <dt>Conexión</dt><dd>{[sen.bus, sen.address].filter(Boolean).join(', ') || 'no reportada'}</dd>
        <dt>Modelo</dt><dd>{sen.model ?? 'no reportado'}</dd>
        <dt>Calibración</dt><dd>{sen.calibration?.lastAt ? `${fmtDate(sen.calibration.lastAt)}${sen.calibration.dueAt ? `, vence ${fmtDate(sen.calibration.dueAt)}` : ''}` : 'sin registro'}</dd>
      </dl>
      {sen.calibration?.note && <p className="xsmall faint">{sen.calibration.note}</p>}
      {sen.error && <p className="sn-error small"><Icon name="status-crit" size={14} /> {sen.error}</p>}
      {mine.length > 0 && (
        <ul className="sn-alerts">
          {mine.map((a) => <li key={a.id}><StatusMark level={a.severity === 'critical' ? 'crit' : a.severity === 'warning' ? 'warn' : 'unknown'} label={a.title} size={14} /></li>)}
        </ul>
      )}
      {src === 'demo' && (
        <div className="sn-demo">
          <button className="btn btn--sm" onClick={() => setDemoDisconnect(sen.id, !isOff)}>
            <Icon name={isOff ? 'link' : 'unlink'} size={14} />{isOff ? 'Reconectar canal' : 'Simular desconexión'}
          </button>
          <span className="xsmall faint">Solo en DEMO: prueba cómo responde la interfaz.</span>
        </div>
      )}
    </section>
  );
}
