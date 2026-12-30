export function LogoMark({ size = 28, live = true }: { size?: number; live?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="12.5" fill="none" stroke="var(--accent)" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--accent)" strokeOpacity="0.28" strokeWidth="1" />
      <path d="M5.5 17.4c2.6-2.4 5.3-2.4 7.9 0s5.3 2.4 7.9 0 3.2-1.6 5.2-1" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="21.5" cy="10.5" r="2.1" fill={live ? 'var(--lime)' : 'var(--ink-3)'} />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="wordmark" aria-label="AQUA OS">
      <LogoMark size={compact ? 30 : 28} />
      {!compact && (
        <span className="wordmark-text">
          <b>AQUA</b>
          <i>OS</i>
        </span>
      )}
    </span>
  );
}
