import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useApp } from '../../state/app-store';
import { useSettings } from '../../state/settings';
import './boot.css';

export function BootScreen({ onDone }: { onDone: () => void }) {
  const steps = useApp((s) => s.bootSteps);
  const booted = useApp((s) => s.booted);
  const s = useSettings();
  const [minElapsed, setMinElapsed] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), 2200);
    return () => window.clearTimeout(t);
  }, []);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (booted && minElapsed) setLeaving(true);
  }, [booted, minElapsed]);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => doneRef.current(), 520);
    return () => window.clearTimeout(t);
  }, [leaving]);
  useEffect(() => {
    const skip = (e: KeyboardEvent) => e.key === 'Escape' && booted && onDone();
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, [booted, onDone]);

  const done = steps.filter((x) => x.status !== 'pending' && x.status !== 'running').length;
  return (
    <div className={`boot${leaving ? ' boot--leave' : ''}`} role="status" aria-live="polite" aria-label="Arranque de AQUA OS">
      <div className="boot-inner">
        <svg className="boot-mark" viewBox="0 0 32 32" width="88" height="88" aria-hidden="true">
          <circle cx="16" cy="16" r="12.5" fill="none" stroke="var(--turq)" strokeWidth="1.1" className="boot-ring" />
          <path d="M5.5 17.4c2.6-2.4 5.3-2.4 7.9 0s5.3 2.4 7.9 0 3.2-1.6 5.2-1" fill="none" stroke="var(--turq)" strokeWidth="1.2" strokeLinecap="round" className="boot-wave" />
          <circle cx="21.5" cy="10.5" r="1.7" fill="var(--lime)" className="boot-dot" />
        </svg>
        <h1 className="boot-title">AQUA<span>OS</span></h1>
        <p className="boot-sub">Monitoreo y simulación de ecosistemas acuáticos</p>
        <p className="boot-device">{s.deviceLabel}</p>
        <ol className="boot-steps">
          {steps.map((st) => (
            <li key={st.id} data-status={st.status}>
              <span className="boot-glyph" aria-hidden="true">
                {st.status === 'ok' && <Icon name="check" size={14} />}
                {st.status === 'warn' && <Icon name="status-warn" size={14} />}
                {st.status === 'fail' && <Icon name="close" size={14} />}
                {(st.status === 'running' || st.status === 'pending') && <i />}
              </span>
              <span className="boot-label">{st.label}</span>
              <span className="boot-detail">{st.detail ?? (st.status === 'running' ? 'comprobando…' : '')}</span>
            </li>
          ))}
        </ol>
        <div className="boot-bar" aria-hidden="true"><i style={{ transform: `scaleX(${steps.length ? done / steps.length : 0})` }} /></div>
        {booted && <button className="btn btn--ghost btn--sm boot-skip" onClick={onDone}>Entrar ahora</button>}
      </div>
    </div>
  );
}
