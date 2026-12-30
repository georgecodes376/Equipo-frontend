export interface ModelParams {
  feedRatePct: number;
  overfeedTolerance: number;
  proteinFraction: number;
  tanPerFeedProtein: number;
  mediaSSA: number;
  rateAOB: number;
  rateNOB: number;
  ksAOB: number;
  ksNOB: number;
  q10: number;
  maturity: number;
  outageGraceH: number;
  outageLossPerH: number;
  respRate: number;
  kLaBase: number;
  kLaPerTurnover: number;
  kLaMax: number;
  nitrifO2: number;
  alkPerN: number;
  organicDecay: number;
  organicN: number;
  organicBOD: number;
  plantUptake: number;
  spaceCoef: number;
  tapNO3: number;
  tapKH: number;
}

export const DEFAULT_MODEL: ModelParams = {
  feedRatePct: 1.5,
  overfeedTolerance: 1.3,
  proteinFraction: 0.45,
  tanPerFeedProtein: 0.092,
  mediaSSA: 400,
  rateAOB: 0.25,
  rateNOB: 0.35,
  ksAOB: 0.3,
  ksNOB: 0.15,
  q10: 2.0,
  maturity: 1.0,
  outageGraceH: 4,
  outageLossPerH: 0.006,
  respRate: 0.3,
  kLaBase: 0.15,
  kLaPerTurnover: 0.08,
  kLaMax: 1.5,
  nitrifO2: 4.57,
  alkPerN: 7.14,
  organicDecay: 0.2,
  organicN: 0.05,
  organicBOD: 1.2,
  plantUptake: 0.25,
  spaceCoef: 0.35,
  tapNO3: 5,
  tapKH: 5,
};

export interface ParamMeta {
  key: keyof ModelParams;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  group: 'Alimentación y excreción' | 'Filtro biológico' | 'Oxígeno' | 'Química y agua' | 'Espacio';
  help: string;
}

export const MODEL_META: ParamMeta[] = [
  { key: 'feedRatePct', label: 'Ración de mantenimiento', unit: '% biomasa/día', min: 0.5, max: 5, step: 0.1, group: 'Alimentación y excreción', help: 'Peces ornamentales adultos: 1–2 %. Juveniles en crecimiento: más.' },
  { key: 'overfeedTolerance', label: 'Tolerancia de sobrealimentación', unit: '×', min: 1, max: 2, step: 0.05, group: 'Alimentación y excreción', help: 'Lo que exceda esta proporción de la necesidad se considera alimento no consumido.' },
  { key: 'proteinFraction', label: 'Proteína del alimento', unit: 'fracción', min: 0.2, max: 0.6, step: 0.01, group: 'Alimentación y excreción', help: 'Hojuelas comerciales: 0.40–0.50.' },
  { key: 'tanPerFeedProtein', label: 'Coeficiente de excreción', unit: 'g N/g', min: 0.05, max: 0.15, step: 0.001, group: 'Alimentación y excreción', help: 'TAN = alimento × proteína × 0.092 (estimación usual en acuicultura).' },
  { key: 'mediaSSA', label: 'Superficie del material biológico', unit: 'm²/m³', min: 100, max: 1200, step: 10, group: 'Filtro biológico', help: 'Cerámica ≈ 200–450, esponja ≈ 600–1000. Superficie colonizable, no la teórica.' },
  { key: 'rateAOB', label: 'Nitrificación NH₄⁺ → NO₂⁻', unit: 'g N/m²/día', min: 0.05, max: 1, step: 0.01, group: 'Filtro biológico', help: 'Valor conservador para filtros domésticos a 25 °C.' },
  { key: 'rateNOB', label: 'Nitrificación NO₂⁻ → NO₃⁻', unit: 'g N/m²/día', min: 0.05, max: 1.2, step: 0.01, group: 'Filtro biológico', help: 'Si es menor que la anterior, el modelo acumulará nitrito.' },
  { key: 'ksAOB', label: 'Semisaturación (amonio)', unit: 'mg N/L', min: 0.1, max: 2, step: 0.05, group: 'Filtro biológico', help: 'Concentración a la que la nitrificación va a la mitad de su capacidad.' },
  { key: 'ksNOB', label: 'Semisaturación (nitrito)', unit: 'mg N/L', min: 0.1, max: 2, step: 0.05, group: 'Filtro biológico', help: '' },
  { key: 'q10', label: 'Factor de temperatura (Q₁₀)', unit: '', min: 1.2, max: 3, step: 0.1, group: 'Filtro biológico', help: 'Cuánto se multiplica la actividad biológica por cada 10 °C.' },
  { key: 'maturity', label: 'Madurez de la colonia', unit: '0–1', min: 0, max: 1, step: 0.05, group: 'Filtro biológico', help: 'Filtro nuevo (sin ciclar) ≈ 0.1. Filtro con meses de uso ≈ 1.' },
  { key: 'outageGraceH', label: 'Margen sin flujo', unit: 'h', min: 0, max: 24, step: 1, group: 'Filtro biológico', help: 'Horas que la colonia tolera sin circulación antes de deteriorarse.' },
  { key: 'outageLossPerH', label: 'Pérdida de colonia sin flujo', unit: 'fracción/h', min: 0, max: 0.05, step: 0.001, group: 'Filtro biológico', help: '' },
  { key: 'respRate', label: 'Respiración de los peces', unit: 'mg O₂/g/h', min: 0.1, max: 0.8, step: 0.01, group: 'Oxígeno', help: 'A 25 °C; se ajusta con Q₁₀ según la temperatura.' },
  { key: 'kLaBase', label: 'Reaireación sin agitación', unit: '1/h', min: 0.02, max: 0.6, step: 0.01, group: 'Oxígeno', help: 'Intercambio de gases por la superficie en reposo.' },
  { key: 'kLaPerTurnover', label: 'Reaireación por recambio', unit: '1/h por vol/h', min: 0, max: 0.3, step: 0.01, group: 'Oxígeno', help: 'Agitación que aporta la salida del filtro.' },
  { key: 'kLaMax', label: 'Reaireación máxima', unit: '1/h', min: 0.2, max: 3, step: 0.05, group: 'Oxígeno', help: '' },
  { key: 'nitrifO2', label: 'O₂ de la nitrificación', unit: 'g O₂/g N', min: 3, max: 5, step: 0.01, group: 'Oxígeno', help: 'Estequiometría de la nitrificación completa.' },
  { key: 'alkPerN', label: 'Consumo de alcalinidad', unit: 'g CaCO₃/g N', min: 5, max: 8, step: 0.01, group: 'Química y agua', help: 'La nitrificación acidifica: consume KH.' },
  { key: 'organicDecay', label: 'Descomposición orgánica', unit: 'fracción/día', min: 0.02, max: 0.6, step: 0.01, group: 'Química y agua', help: 'Velocidad a la que se degradan restos y alimento no consumido.' },
  { key: 'organicN', label: 'Nitrógeno de la materia orgánica', unit: 'g N/g', min: 0.01, max: 0.1, step: 0.005, group: 'Química y agua', help: '' },
  { key: 'organicBOD', label: 'Demanda de O₂ orgánica', unit: 'g O₂/g', min: 0.5, max: 2, step: 0.05, group: 'Oxígeno', help: '' },
  { key: 'plantUptake', label: 'Absorción por plantas abundantes', unit: 'mg N/L/día', min: 0, max: 1, step: 0.01, group: 'Química y agua', help: 'Se reduce si hay pocas plantas o poca luz.' },
  { key: 'tapNO3', label: 'Nitrato del agua de reposición', unit: 'mg/L', min: 0, max: 50, step: 1, group: 'Química y agua', help: 'Mídelo en el agua de la llave ya acondicionada.' },
  { key: 'tapKH', label: 'KH del agua de reposición', unit: '°dKH', min: 0, max: 20, step: 0.5, group: 'Química y agua', help: '' },
  { key: 'spaceCoef', label: 'Fracción útil de nado', unit: '0–1', min: 0.1, max: 0.8, step: 0.01, group: 'Espacio', help: 'Proporción de la planta del acuario libre de decoración para nadar.' },
];

export const ASSUMPTIONS: string[] = [
  'Los peces se modelan con su tamaño adulto típico y una masa estimada W = k·L³: la carga de juveniles se sobrestima a corto plazo, pero anticipa su crecimiento.',
  'El amonio proviene del alimento consumido (TAN = alimento × proteína × 0.092) y de la descomposición de alimento sobrante y materia orgánica.',
  'La nitrificación ocurre en dos pasos con cinética de saturación; su capacidad depende de la superficie del material biológico, la temperatura (Q₁₀), la madurez y el funcionamiento del filtro.',
  'El oxígeno se calcula con un balance de reaireación (superficie + agitación del filtro) contra respiración, nitrificación y descomposición. La saturación depende de la temperatura.',
  'El pH se estima con la relación KH–CO₂ manteniendo el CO₂ constante; la nitrificación consume KH. No se modela la fotosíntesis diaria.',
  'Los cambios de agua son instantáneos y periódicos; el agua nueva no aporta amonio ni nitrito.',
  'La iluminación solo influye en la absorción por plantas y en un índice cualitativo de riesgo de algas.',
  'La ocupación espacial es un índice heurístico: suma longitud² × actividad de cada pez frente a la planta útil del acuario. No es una regla de litros por pez.',
  'La compatibilidad compara rangos de temperatura y pH, grupo mínimo, territorialidad, depredación por tamaño, mordedores de aletas y temperamento.',
  'Ningún resultado es una predicción validada experimentalmente. Sirve para comparar escenarios entre sí, no como certeza.',
];
