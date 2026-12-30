import type { SVGProps } from 'react';

const P: Record<string, string> = {
  overview: 'M4 14a8 8 0 0 1 16 0 M12 14l4.2-4.2 M4 18h16 M12 6v1.5 M6.3 8.3l1 1 M17.7 8.3l-1 1',
  water: 'M9 2.5h6v19H9z M9 7h6 M9 11h6 M9 15h6',
  bioload: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z M12 7.5h.01 M12 12h.01 M12 16.5h.01',
  sensors: 'M12 3v7 M9.5 10h5v8.5a2.5 2.5 0 0 1-5 0z M5.5 7a8 8 0 0 0 0 10 M18.5 7a8 8 0 0 1 0 10',
  alerts: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2.2 2.2 0 0 0 4 0',
  simulator: 'M9.5 2.5h5 M10.5 2.5v6.2L5 18.3A2 2 0 0 0 6.8 21.5h10.4a2 2 0 0 0 1.8-3.2l-5.5-9.6V2.5 M7.5 14.5h9',
  settings: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  'status-ok': 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M8 12.3l2.8 2.8L16.2 9.6',
  'status-warn': 'M12 3.5l9.5 16.5h-19z M12 10v4.5 M12 17.5h.01',
  'status-crit': 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z M9.3 9.3l5.4 5.4 M14.7 9.3l-5.4 5.4',
  'status-unknown': 'M12 3a9 9 0 0 1 0 18 M12 21a9 9 0 0 1 0-18 M9.5 9.5a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6 M12 17h.01',
  info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 11v5.5 M12 7.8h.01',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12 M18 6L6 18',
  'chev-right': 'M9 5l7 7-7 7',
  'chev-left': 'M15 5l-7 7 7 7',
  'chev-down': 'M5 9l7 7 7-7',
  refresh: 'M20 11a8 8 0 0 0-14.6-4.5L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.6 4.5L20 16 M20 20v-4h-4',
  link: 'M10 14l4-4 M8.5 11.5l-2 2a3.5 3.5 0 0 0 5 5l2-2 M15.5 12.5l2-2a3.5 3.5 0 0 0-5-5l-2 2',
  unlink: 'M8.5 11.5l-2 2a3.5 3.5 0 0 0 5 5l2-2 M15.5 12.5l2-2a3.5 3.5 0 0 0-5-5l-2 2 M4 4l16 16',
  camera: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4z M12 10.5a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4z',
  fish: 'M3 12c3.5-5 10-6.5 15 0-5 6.5-11.5 5-15 0z M18 12l3-3v6z M7.5 11h.01',
  power: 'M12 3v8 M7 6.3a7 7 0 1 0 10 0',
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 7.5V12l3 2',
  server: 'M4 4h16v6H4z M4 14h16v6H4z M7.5 7h.01 M7.5 17h.01',
  expand: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  table: 'M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5 M4 4v4.5h4.5',
  save: 'M5 4h11l3 3v13H5z M8 4v5h7V4 M8 20v-6h8v6',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  drop: 'M12 3.5c3.5 4.2 6 7.3 6 10.5a6 6 0 0 1-12 0c0-3.2 2.5-6.3 6-10.5z',
  thermo: 'M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z',
  compare: 'M8 4v16 M16 4v16 M4 8h4 M16 12h4 M4 16h4',
  trash: 'M5 7h14 M10 7V4.5h4V7 M7 7l1 13h8l1-13',
  edit: 'M5 19l1-4 10-10 3 3-10 10z M14 7l3 3',
};

export type IconName = keyof typeof P | string;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  const d = P[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={d} />
    </svg>
  );
}
