import type { Level } from '../domain/status';

const LAMPS: Array<{ level: Exclude<Level, 'unknown'>; name: string }> = [
  { level: 'crit', name: 'Rojo' },
  { level: 'warn', name: 'Amarillo' },
  { level: 'ok', name: 'Verde' },
];

export const LOAD_WORD: Record<Level, string> = { ok: 'Verde', warn: 'Amarillo', crit: 'Rojo', unknown: 'Sin datos' };
export const LOAD_MEANING: Record<Level, string> = {
  ok: 'Condiciones adecuadas',
  warn: 'Requiere atención',
  crit: 'Condiciones críticas',
  unknown: 'Datos insuficientes para clasificar',
};

export function TrafficLight({ level, orientation = 'vertical', size = 'lg', hypothetical = false }: { level: Level; orientation?: 'vertical' | 'horizontal'; size?: 'sm' | 'lg'; hypothetical?: boolean }) {
  const lamps = orientation === 'horizontal' ? [...LAMPS].reverse() : LAMPS;
  return (
    <div className={`tl tl--${orientation} tl--${size}${hypothetical ? ' tl--hyp' : ''}`} role="img" aria-label={`Semáforo de carga biológica: ${LOAD_WORD[level]}${hypothetical ? ' (hipotético)' : ''}`}>
      {lamps.map((l) => (
        <span key={l.level} className={`tl-lamp tl-lamp--${l.level}`} data-on={l.level === level || undefined} />
      ))}
    </div>
  );
}
