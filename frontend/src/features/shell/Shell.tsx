import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { LogoMark } from '../../components/Logo';
import { useNow } from '../../components/ui';
import { useApp, useIsDemo } from '../../state/app-store';
import { ROUTES, navigate, type Route } from '../../state/hooks';
import { retryNow } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { ago, duration, fmtClock } from '../../lib/util';
import './shell.css';

const NAV: Array<{ id: Route; label: string; icon: string; group: 'live' | 'sim' | 'sys' }> = [
  { id: 'overview', label: 'Vista general', icon: 'overview', group: 'live' },
  { id: 'water', label: 'Análisis del agua', icon: 'water', group: 'live' },
  { id: 'bioload', label: 'Carga biológica', icon: 'bioload', group: 'live' },
  { id: 'sensors', label: 'Sensores', icon: 'sensors', group: 'live' },
  { id: 'alerts', label: 'Alertas', icon: 'alerts', group: 'live' },
  { id: 'simulator', label: 'Simulador', icon: 'simulator', group: 'sim' },
  { id: 'config', label: 'Ajustes', icon: 'settings', group: 'sys' },
];

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const sim = route === 'simulator';
  const s = useSettings();

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= ROUTES.length) navigate(ROUTES[n - 1]);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kiosk = String(s.kiosk);
    if (!s.kiosk) { delete root.dataset.cursor; return; }
    let t: number | undefined;
    const wake = () => {
      delete root.dataset.cursor;
      window.clearTimeout(t);
      if (s.appearance.hideCursorInKiosk) t = window.setTimeout(() => (root.dataset.cursor = 'hidden'), 4000);
    };
    const noMenu = (e: Event) => e.preventDefault();
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('contextmenu', noMenu);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('contextmenu', noMenu);
    };
  }, [s.kiosk, s.appearance.hideCursorInKiosk]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.mode = sim ? 'simulation' : 'live';
    root.dataset.density = s.appearance.density;
    root.dataset.motion = s.appearance.motion;
  }, [sim, s.appearance.density, s.appearance.motion]);

  return (
    <div className="shell" data-sim={sim || undefined}>
      <Rail route={route} />
      <div className="shell-main">
        <StatusHeader sim={sim} />
        <main className="page" id="contenido" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

function Rail({ route }: { route: Route }) {
  const alerts = useApp((s) => s.alerts);
  const system = useApp((s) => s.system);
  const s = useSettings();
  const now = useNow(30_000);
  const active = alerts.filter((a) => !a.resolvedAt && !a.ackAt && a.severity !== 'info').length;
  const groups: Array<{ id: 'live' | 'sim' | 'sys'; label?: string }> = [
    { id: 'live', label: 'Monitoreo en vivo' },
    { id: 'sim', label: 'Escenarios hipotéticos' },
    { id: 'sys' },
  ];
  return (
    <nav className="rail" aria-label="Secciones">
      <a className="rail-brand" href="#overview" aria-label="AQUA OS, ir a la vista general">
        <LogoMark size={30} />
        <span className="rail-brand-text">
          <b>AQUA</b><i>OS</i>
          <small>{s.deviceLabel}</small>
        </span>
      </a>
      <div className="rail-groups">
        {groups.map((g) => (
          <div className={`rail-group rail-group--${g.id}`} key={g.id}>
            {g.label && <div className="rail-group-label">{g.label}</div>}
            {NAV.filter((n) => n.group === g.id).map((n) => {
              const idx = ROUTES.indexOf(n.id) + 1;
              return (
                <a key={n.id} href={`#${n.id}`} className="rail-item" aria-current={route === n.id ? 'page' : undefined} title={`${n.label} (tecla ${idx})`}>
                  <Icon name={n.icon} size={20} />
                  <span className="rail-label">{n.label}</span>
                  {n.id === 'alerts' && active > 0 && <span className="rail-badge" aria-label={`${active} alertas sin reconocer`}>{active}</span>}
                </a>
              );
            })}
          </div>
        ))}
      </div>
      <div className="rail-foot">
        <div className="rail-uptime" title="Tiempo desde el arranque del sistema operativo">
          <Icon name="power" size={16} />
          <span className="rail-label">
            {system ? <>Sistema activo <b>{duration(now - system.bootTime)}</b></> : 'Sistema sin datos'}
            <small>{system?.hostname ?? '—'}</small>
          </span>
        </div>
      </div>
    </nav>
  );
}

function StatusHeader({ sim }: { sim: boolean }) {
  const conn = useApp((s) => s.connection);
  const lastUpdate = useApp((s) => s.lastUpdate);
  const demo = useIsDemo();
  const now = useNow(1000);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const connText =
    conn.status === 'online' ? (conn.source === 'demo' ? 'Generador local activo' : `En línea, ${conn.latencyMs ?? '—'} ms`)
    : conn.status === 'degraded' ? 'En línea sin flujo en vivo (sondeo)'
    : conn.status === 'connecting' ? 'Conectando…'
    : conn.nextRetryAt ? `Sin conexión. Reintento en ${Math.max(0, Math.ceil((conn.nextRetryAt - now) / 1000))} s` : 'Sin conexión';
  const lvl = conn.status === 'online' ? 'ok' : conn.status === 'offline' ? 'crit' : 'warn';

  return (
    <header className={`hdr${sim ? ' hdr--sim' : ''}`}>
      <div className="hdr-mode" aria-live="polite">
        {sim ? (
          <>
            <span className="mode-pill mode-pill--sim"><Icon name="simulator" size={15} />Modo simulación</span>
            <span className="hdr-note">Valores hipotéticos. No modifican los datos reales del acuario.</span>
          </>
        ) : (
          <>
            <span className="mode-pill"><span className={`live-dot${conn.status === 'offline' ? ' live-dot--off' : ''}`} aria-hidden="true" />Monitoreo en vivo</span>
            {demo && (
              <span className="prov prov--demo" title={conn.source === 'demo' ? 'Los datos provienen del generador de demostración del navegador' : 'El backend declara que sus datos son de demostración (demo: true)'}>DEMO: datos simulados, no son mediciones</span>
            )}
          </>
        )}
      </div>
      <div className="hdr-right">
        {!sim && (
          <>
            <span className={`hdr-conn status status--${lvl}`}>
              <span className={`dot dot--${lvl}`} aria-hidden="true" />
              <span>{connText}</span>
              {conn.status === 'offline' && <button className="btn btn--sm" onClick={retryNow}><Icon name="refresh" size={14} />Reintentar</button>}
            </span>
            <span className="hdr-upd">Actualizado {ago(lastUpdate, now)}</span>
          </>
        )}
        <time className="hdr-clock num" dateTime={new Date(now).toISOString()}>{fmtClock(now)}</time>
        <button className="icon-btn" onClick={toggleFs} aria-label={fs ? 'Salir de pantalla completa' : 'Pantalla completa'} title={fs ? 'Salir de pantalla completa' : 'Pantalla completa'}>
          <Icon name="expand" size={18} />
        </button>
      </div>
    </header>
  );
}
