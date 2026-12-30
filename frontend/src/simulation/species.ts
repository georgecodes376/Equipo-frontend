export type Temperament = 'pacifico' | 'semiagresivo' | 'agresivo';
export type SwimLevel = 'superficie' | 'medio' | 'fondo' | 'todos';

export interface Species {
  id: string;
  common: string;
  scientific: string;
  adultCm: number;
  k: number;
  metab: number;
  tempC: [number, number];
  ph: [number, number];
  minGroup: number;
  temperament: Temperament;
  level: SwimLevel;
  minTankL: number;
  minLengthCm: number;
  minHeightCm?: number;
  activity: number;
  turnover: [number, number];
  predator?: boolean;
  finNipper?: boolean;
  longFinned?: boolean;
  territorialMax?: number;
  invasiveMx?: boolean;
  notes: string;
}

export const SPECIES: Species[] = [
  {
    id: 'neon', common: 'Tetra neón', scientific: 'Paracheirodon innesi', adultCm: 3.5, k: 0.009, metab: 1.0,
    tempC: [20, 26], ph: [5.5, 7.5], minGroup: 6, temperament: 'pacifico', level: 'medio',
    minTankL: 54, minLengthCm: 60, activity: 1.0, turnover: [3, 6],
    notes: 'Gregario; en grupos pequeños se estresa. Presa fácil de peces de boca grande.',
  },
  {
    id: 'guppy', common: 'Guppy', scientific: 'Poecilia reticulata', adultCm: 5, k: 0.012, metab: 1.0,
    tempC: [22, 28], ph: [7.0, 8.2], minGroup: 3, temperament: 'pacifico', level: 'superficie',
    minTankL: 40, minLengthCm: 50, activity: 1.0, turnover: [3, 6], longFinned: true,
    notes: 'Vivíparo: la población crece sola si conviven machos y hembras.',
  },
  {
    id: 'platy', common: 'Platy', scientific: 'Xiphophorus maculatus', adultCm: 6, k: 0.016, metab: 1.0,
    tempC: [20, 26], ph: [7.0, 8.2], minGroup: 3, temperament: 'pacifico', level: 'medio',
    minTankL: 60, minLengthCm: 60, activity: 1.0, turnover: [3, 6],
    notes: 'Vivíparo, prefiere agua con algo de dureza.',
  },
  {
    id: 'corydoras', common: 'Corydora bronce', scientific: 'Corydoras aeneus', adultCm: 6.5, k: 0.018, metab: 0.9,
    tempC: [22, 26], ph: [6.0, 8.0], minGroup: 6, temperament: 'pacifico', level: 'fondo',
    minTankL: 60, minLengthCm: 60, activity: 0.8, turnover: [3, 6],
    notes: 'De fondo y gregario. Necesita sustrato fino sin bordes cortantes.',
  },
  {
    id: 'betta', common: 'Betta', scientific: 'Betta splendens', adultCm: 6.5, k: 0.012, metab: 0.8,
    tempC: [24, 28], ph: [6.0, 7.5], minGroup: 1, temperament: 'semiagresivo', level: 'superficie',
    minTankL: 20, minLengthCm: 40, activity: 0.6, turnover: [2, 4], longFinned: true, territorialMax: 1,
    notes: 'Los machos pelean entre sí: el conteo se asume de machos. Prefiere poca corriente.',
  },
  {
    id: 'danio', common: 'Pez cebra', scientific: 'Danio rerio', adultCm: 5, k: 0.010, metab: 1.1,
    tempC: [18, 26], ph: [6.5, 8.0], minGroup: 6, temperament: 'pacifico', level: 'superficie',
    minTankL: 54, minLengthCm: 60, activity: 1.4, turnover: [4, 8],
    notes: 'Muy activo; necesita longitud de nado más que volumen.',
  },
  {
    id: 'rasbora', common: 'Rasbora arlequín', scientific: 'Trigonostigma heteromorpha', adultCm: 4.5, k: 0.011, metab: 1.0,
    tempC: [23, 28], ph: [6.0, 7.5], minGroup: 8, temperament: 'pacifico', level: 'medio',
    minTankL: 54, minLengthCm: 60, activity: 1.0, turnover: [3, 6],
    notes: 'Cardumen tranquilo; buen compañero de comunitarios pequeños.',
  },
  {
    id: 'tiger-barb', common: 'Barbo tigre', scientific: 'Puntigrus tetrazona', adultCm: 7, k: 0.017, metab: 1.1,
    tempC: [22, 27], ph: [6.0, 8.0], minGroup: 6, temperament: 'semiagresivo', level: 'medio',
    minTankL: 80, minLengthCm: 80, activity: 1.3, turnover: [4, 8], finNipper: true,
    notes: 'Muerde aletas largas, sobre todo en grupos pequeños.',
  },
  {
    id: 'angelfish', common: 'Pez ángel (escalar)', scientific: 'Pterophyllum scalare', adultCm: 12, k: 0.020, metab: 1.0,
    tempC: [24, 30], ph: [6.0, 7.5], minGroup: 1, temperament: 'semiagresivo', level: 'medio',
    minTankL: 150, minLengthCm: 80, minHeightCm: 45, activity: 0.8, turnover: [3, 5], predator: true, longFinned: true,
    notes: 'Cuerpo alto: necesita acuario alto. De adulto come peces pequeños como neones.',
  },
  {
    id: 'goldfish', common: 'Pez dorado (de fantasía)', scientific: 'Carassius auratus', adultCm: 15, k: 0.025, metab: 1.5,
    tempC: [10, 24], ph: [7.0, 8.0], minGroup: 1, temperament: 'pacifico', level: 'todos',
    minTankL: 100, minLengthCm: 75, activity: 1.0, turnover: [6, 10],
    notes: 'De agua fría y con alta producción de desechos. No es compatible con tropicales.',
  },
  {
    id: 'molly', common: 'Molly', scientific: 'Poecilia sphenops', adultCm: 8, k: 0.016, metab: 1.1,
    tempC: [24, 28], ph: [7.5, 8.5], minGroup: 3, temperament: 'pacifico', level: 'superficie',
    minTankL: 80, minLengthCm: 80, activity: 1.0, turnover: [3, 6],
    notes: 'Prefiere agua dura y alcalina.',
  },
  {
    id: 'dwarf-gourami', common: 'Gurami enano', scientific: 'Trichogaster lalius', adultCm: 6, k: 0.016, metab: 0.9,
    tempC: [24, 28], ph: [6.0, 7.5], minGroup: 1, temperament: 'pacifico', level: 'superficie',
    minTankL: 40, minLengthCm: 60, activity: 0.7, turnover: [2, 5], territorialMax: 1,
    notes: 'Los machos son territoriales entre sí. Prefiere plantas y poca corriente.',
  },
  {
    id: 'otocinclus', common: 'Otocinclo', scientific: 'Otocinclus vittatus', adultCm: 4, k: 0.010, metab: 0.8,
    tempC: [21, 26], ph: [6.0, 7.5], minGroup: 5, temperament: 'pacifico', level: 'fondo',
    minTankL: 54, minLengthCm: 60, activity: 0.7, turnover: [3, 6],
    notes: 'Come biopelícula y algas: solo en acuarios maduros.',
  },
  {
    id: 'convict', common: 'Cíclido convicto', scientific: 'Amatitlania nigrofasciata', adultCm: 12, k: 0.025, metab: 1.2,
    tempC: [20, 28], ph: [6.6, 8.0], minGroup: 1, temperament: 'agresivo', level: 'todos',
    minTankL: 150, minLengthCm: 90, activity: 1.1, turnover: [4, 8], predator: true, territorialMax: 2,
    notes: 'Centroamericano, muy territorial al reproducirse.',
  },
  {
    id: 'pleco', common: 'Plecostomus (pez diablo)', scientific: 'Pterygoplichthys pardalis', adultCm: 35, k: 0.012, metab: 1.3,
    tempC: [23, 29], ph: [6.5, 8.0], minGroup: 1, temperament: 'pacifico', level: 'fondo',
    minTankL: 400, minLengthCm: 150, activity: 0.8, turnover: [5, 10], invasiveMx: true, territorialMax: 1,
    notes: 'Se vende pequeño pero supera 30 cm. Invasor en ríos y presas de México: nunca lo liberes.',
  },
];

export const SPECIES_BY_ID: Record<string, Species> = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

export const adultMass = (s: Species) => s.k * Math.pow(s.adultCm, 3);
