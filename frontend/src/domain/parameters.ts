import type { SensorKind, StripParam } from '../services/api/contracts';

export type ParamId =
  | 'temperature'
  | 'ph'
  | 'tds'
  | 'turbidity'
  | 'dissolved_oxygen'
  | 'nitrate'
  | 'nitrite'
  | 'ammonia'
  | 'nh3_free'
  | 'gh'
  | 'kh'
  | 'chlorine';

export interface RangeSpec {
  okMin?: number;
  okMax?: number;
  warnMin?: number;
  warnMax?: number;
}

export interface StripSwatch {
  value: number;
  color: string;
}

export interface ParamDef {
  id: ParamId;
  label: string;
  short: string;
  unit: string;
  decimals: number;
  sources: Array<'sensor' | 'strip' | 'estimated'>;
  range: RangeSpec;
  scale: [number, number];
  hint: string;
  strip?: StripSwatch[];
}

export const PARAMS: Record<ParamId, ParamDef> = {
  temperature: {
    id: 'temperature', label: 'Temperatura', short: 'Temp.', unit: '°C', decimals: 1,
    sources: ['sensor'], range: { okMin: 24, okMax: 27, warnMin: 22, warnMax: 29 }, scale: [18, 32],
    hint: 'Acuario tropical comunitario. Ajusta el rango a las especies que mantengas.',
  },
  ph: {
    id: 'ph', label: 'pH', short: 'pH', unit: '', decimals: 2,
    sources: ['sensor', 'strip'], range: { okMin: 6.6, okMax: 7.6, warnMin: 6.2, warnMax: 8.0 }, scale: [5.5, 8.8],
    hint: 'Los cambios bruscos importan más que el valor exacto.',
    strip: [
      { value: 6.4, color: '#e39a3b' }, { value: 6.8, color: '#dcae3c' }, { value: 7.2, color: '#c3b443' },
      { value: 7.6, color: '#98ad4a' }, { value: 8.0, color: '#6a9b57' }, { value: 8.4, color: '#477d63' },
    ],
  },
  tds: {
    id: 'tds', label: 'Sólidos disueltos', short: 'TDS', unit: 'ppm', decimals: 0,
    sources: ['sensor'], range: { okMin: 100, okMax: 300, warnMin: 60, warnMax: 400 }, scale: [0, 500],
    hint: 'Indicador indirecto de sales y nutrientes acumulados entre cambios de agua.',
  },
  turbidity: {
    id: 'turbidity', label: 'Turbidez', short: 'Turbidez', unit: 'NTU', decimals: 1,
    sources: ['sensor'], range: { okMax: 3, warnMax: 8 }, scale: [0, 12],
    hint: 'Partículas en suspensión: restos de alimento, bacterias o sustrato removido.',
  },
  dissolved_oxygen: {
    id: 'dissolved_oxygen', label: 'Oxígeno disuelto', short: 'OD', unit: 'mg/L', decimals: 1,
    sources: ['sensor', 'estimated'], range: { okMin: 6, warnMin: 4.5 }, scale: [0, 10],
    hint: 'Disminuye con la temperatura y con la carga biológica.',
  },
  nitrate: {
    id: 'nitrate', label: 'Nitrato', short: 'NO₃', unit: 'mg/L', decimals: 0,
    sources: ['strip'], range: { okMax: 40, warnMax: 80 }, scale: [0, 120],
    hint: 'Producto final del ciclo del nitrógeno; se retira con cambios de agua.',
    strip: [
      { value: 0, color: '#f6f0e2' }, { value: 10, color: '#f3d4d7' }, { value: 25, color: '#ebaec0' },
      { value: 50, color: '#de7fa3' }, { value: 100, color: '#c74d84' }, { value: 250, color: '#9d275f' },
    ],
  },
  nitrite: {
    id: 'nitrite', label: 'Nitrito', short: 'NO₂', unit: 'mg/L', decimals: 1,
    sources: ['strip'], range: { okMax: 0.2, warnMax: 0.75 }, scale: [0, 3],
    hint: 'Tóxico. Su presencia indica que el filtro biológico no alcanza a procesar la carga.',
    strip: [
      { value: 0, color: '#f7f2e6' }, { value: 0.5, color: '#f4e0e5' }, { value: 1, color: '#eec4d2' },
      { value: 3, color: '#e39bb9' }, { value: 5, color: '#d6769e' }, { value: 10, color: '#c15484' },
    ],
  },
  ammonia: {
    id: 'ammonia', label: 'Amonio total', short: 'NH₃/NH₄⁺', unit: 'mg/L', decimals: 2,
    sources: ['strip'], range: { okMax: 0.25, warnMax: 1 }, scale: [0, 3],
    hint: 'Suma de amonio y amoníaco. La fracción tóxica (NH₃) depende del pH y la temperatura.',
    strip: [
      { value: 0, color: '#f2e7a4' }, { value: 0.25, color: '#e3e299' }, { value: 0.5, color: '#cbdb94' },
      { value: 1, color: '#a6cc8d' }, { value: 3, color: '#7ab783' }, { value: 6, color: '#4d9a7a' },
    ],
  },
  nh3_free: {
    id: 'nh3_free', label: 'Amoníaco libre (NH₃)', short: 'NH₃', unit: 'mg/L', decimals: 3,
    sources: ['estimated'], range: { okMax: 0.02, warnMax: 0.05 }, scale: [0, 0.1],
    hint: 'Estimado a partir del amonio total de la tira, el pH y la temperatura.',
  },
  gh: {
    id: 'gh', label: 'Dureza general', short: 'GH', unit: '°dGH', decimals: 0,
    sources: ['strip'], range: { okMin: 4, okMax: 14, warnMin: 3, warnMax: 18 }, scale: [0, 25],
    hint: 'Calcio y magnesio disueltos.',
    strip: [
      { value: 0, color: '#2f6e8e' }, { value: 4, color: '#566e95' }, { value: 7, color: '#796597' },
      { value: 14, color: '#935a8e' }, { value: 21, color: '#a24f84' },
    ],
  },
  kh: {
    id: 'kh', label: 'Dureza de carbonatos', short: 'KH', unit: '°dKH', decimals: 0,
    sources: ['strip'], range: { okMin: 3, okMax: 10, warnMin: 2, warnMax: 15 }, scale: [0, 22],
    hint: 'Capacidad amortiguadora: con KH bajo el pH puede caer de golpe.',
    strip: [
      { value: 0, color: '#e8c15a' }, { value: 3, color: '#b6b15a' }, { value: 6, color: '#89a366' },
      { value: 10, color: '#5e8f71' }, { value: 15, color: '#3e7a77' }, { value: 20, color: '#2c6475' },
    ],
  },
  chlorine: {
    id: 'chlorine', label: 'Cloro', short: 'Cl₂', unit: 'mg/L', decimals: 1,
    sources: ['strip'], range: { okMax: 0.05, warnMax: 0.8 }, scale: [0, 3],
    hint: 'Debe ser cero. Indica agua del grifo sin acondicionar.',
    strip: [
      { value: 0, color: '#f6f1e7' }, { value: 0.8, color: '#e5dfee' }, { value: 1.5, color: '#cec3e2' }, { value: 3, color: '#b2a1d2' },
    ],
  },
};

export const SENSOR_PARAM: Record<SensorKind, ParamId> = {
  temperature: 'temperature',
  ph: 'ph',
  tds: 'tds',
  conductivity: 'tds',
  turbidity: 'turbidity',
  dissolved_oxygen: 'dissolved_oxygen',
};

export const STRIP_PARAMS: StripParam[] = ['nitrate', 'nitrite', 'ammonia', 'ph', 'gh', 'kh', 'chlorine'];

export const SENSOR_ORDER: SensorKind[] = ['temperature', 'ph', 'tds', 'turbidity', 'dissolved_oxygen'];

export type RangeTable = Record<ParamId, RangeSpec>;
export const DEFAULT_RANGES: RangeTable = Object.fromEntries(
  Object.values(PARAMS).map((p) => [p.id, { ...p.range }]),
) as RangeTable;
