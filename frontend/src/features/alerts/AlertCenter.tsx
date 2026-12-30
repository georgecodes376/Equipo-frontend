import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Empty, Seg, useNow } from '../../components/ui';
import type { AlertCategory, AlertDTO } from '../../services/api/contracts';
import { useApp } from '../../state/app-store';
import { ackAlert } from '../../state/runtime';
import { DAY, ago, duration, fmtDate, fmtTime } from '../../lib/util';
import './alerts.css';

const CAT: Record<AlertCategory, string> = {
  out_of_range: 'Fuera de rango',
  sensor: 'Sensor',
  sudden_change: 'Cambio brusco',
  pending: 'Medición pendiente',
  ecosystem: 'Ecosistema',
  system: 'Sistema',
};
const SRC: Record<AlertDTO['source'], string> = { backend: 'Backend', 'frontend-rules': 'Regla local', demo: 'Historial DEMO' };
const SEV_ICON = { critical: 'status-crit', warning: 'status-warn', info: 'info' } as const;
const SEV_TEXT = { critical: 'Crítica', warning: 'Advertencia', info: 'Información' } as const;

type StatusFilter = 'active' | 'acked' | 'resolved' | 'all';

export function AlertCenter() {
  const alerts = useApp((s) => s.alerts);
  const now = useNow(30_000);
  const [sev, setSev] = useState<'all' | AlertDTO['severity']>('all');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [cat, setCat] = useState<'all' | AlertCategory>('all');

  const stateOf = (a: AlertDTO): Exclude<StatusFilter, 'all'> => (a.resolvedAt ? 'resolved' : a.ackAt ? 'acked' : 'active');
  const counts = useMemo(() => {
    const c = { critical: 0, warning: 0, info: 0, active: 0, acked: 0, resolved: 0 };
    for (const a of alerts) {
      c[stateOf(a)]++;
      if (!a.resolvedAt) c[a.severity]++;
    }
    return c;
  }, [alerts]);

  const list = alerts.filter((a) => (sev === 'all' || a.severity === sev) && (status === 'all' || stateOf(a) === status) && (cat === 'all' || a.category === cat));
  const groups = useMemo(() => {
    const g = new Map<string, AlertDTO[]>();
    const today = new Date(now).setHours(0, 0, 0, 0);
    for (const a of list) {
      const d = new Date(a.raisedAt).setHours(0, 0, 0, 0);
      const key = d === today ? 'Hoy' : d === today - DAY ? 'Ayer' : fmtDate(d);
      g.set(key, [...(g.get(key) ?? []), a]);
    }
    return [...g.entries()];
  }, [list, now]);

  const pendingAck = alerts.filter((a) => !a.resolvedAt && !a.ackAt);

  return (
    <div className="al">
      <header className="page-head">
        <div>
          <h1>Centro de alertas</h1>
          <p>Parámetros fuera de rango, sensores desconectados, cambios bruscos, mediciones pendientes y eventos del ecosistema.</p>
        </div>
        <button className="btn" disabled={!pendingAck.length} onClick={() => pendingAck.forEach((a) => ackAlert(a.id))}>
          <Icon name="check" size={16} />Reconocer {pendingAck.length ? `las ${pendingAck.length} activas` : 'todas'}
        </button>
      </header>

      <div className="al-summary" role="group" aria-label="Resumen de alertas abiertas">
        <SumTile n={counts.critical} label="Críticas abiertas" tone="crit" icon="status-crit" />
        <SumTile n={counts.warning} label="Advertencias abiertas" tone="warn" icon="status-warn" />
        <SumTile n={counts.info} label="Avisos informativos" tone="info" icon="info" />
        <SumTile n={counts.resolved} label="Resueltas en el historial" tone="muted" icon="check" />
      </div>

      <div className="al-filters">
        <Seg label="Estado" value={status} onChange={setStatus} options={[
          { value: 'active', label: `Activas (${counts.active})` },
          { value: 'acked', label: `Reconocidas (${counts.acked})` },
          { value: 'resolved', label: 'Resueltas' },
          { value: 'all', label: 'Todas' },
        ]} />
        <Seg label="Severidad" value={sev} onChange={setSev} options={[
          { value: 'all', label: 'Cualquier severidad' },
          { value: 'critical', label: 'Críticas' },
          { value: 'warning', label: 'Advertencias' },
          { value: 'info', label: 'Información' },
        ]} />
        <label className="al-cat">
          <span className="sr-only">Categoría</span>
          <select className="select" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>
            <option value="all">Todas las categorías</option>
            {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>

      {groups.length === 0 ? (
        <Empty title={status === 'active' ? 'No hay alertas activas' : 'Nada en este filtro'}>
          {status === 'active' ? 'Todo está dentro de lo esperado. Las nuevas alertas aparecerán aquí al instante.' : 'Prueba otro estado o categoría.'}
        </Empty>
      ) : (
        <div className="al-timeline">
          {groups.map(([day, items]) => (
            <section key={day} className="al-day" aria-label={day}>
              <h2 className="al-day-label">{day}</h2>
              <ol>
                {items.map((a) => {
                  const st = stateOf(a);
                  return (
                    <li key={a.id} className={`al-item al-item--${a.severity} al-item--${st}`}>
                      <span className="al-mark" aria-label={SEV_TEXT[a.severity]}><Icon name={SEV_ICON[a.severity]} size={16} /></span>
                      <div className="al-body">
                        <div className="al-title">
                          <b>{a.title}</b>
                          <time className="faint small num">{fmtTime(a.raisedAt)}</time>
                        </div>
                        {a.detail && <p className="small muted">{a.detail}</p>}
                        <div className="al-meta">
                          <span className="chip">{CAT[a.category]}</span>
                          <span className="chip">{SRC[a.source]}</span>
                          <span className="xsmall faint">
                            {st === 'active' && `Apareció ${ago(a.raisedAt, now)}`}
                            {st === 'acked' && `Reconocida ${ago(a.ackAt, now)}, sigue activa`}
                            {st === 'resolved' && `Resuelta tras ${duration((a.resolvedAt ?? now) - a.raisedAt)}`}
                          </span>
                        </div>
                      </div>
                      {st === 'active' && <button className="btn btn--sm" onClick={() => ackAlert(a.id)}>Reconocer</button>}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function SumTile({ n, label, tone, icon }: { n: number; label: string; tone: string; icon: string }) {
  return (
    <div className={`al-sum al-sum--${tone}`}>
      <Icon name={icon} size={18} />
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
}
