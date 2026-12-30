import type { PopulationEntry } from '../services/api/contracts';
import { SPECIES_BY_ID, type Species } from './species';

export interface CompatIssue {
  level: 'info' | 'warn' | 'crit';
  title: string;
  detail: string;
  species: string[];
}

export interface TankDims {
  volumeL: number;
  lengthCm: number;
  heightCm: number;
}

const fmtR = (r: [number, number], u: string) => `${r[0]}–${r[1]} ${u}`;

export function checkCompatibility(pop: PopulationEntry[], tank: TankDims, conditions: { tempC: number; ph: number }): CompatIssue[] {
  const issues: CompatIssue[] = [];
  const present = pop
    .filter((p) => p.count > 0 && SPECIES_BY_ID[p.speciesId])
    .map((p) => ({ s: SPECIES_BY_ID[p.speciesId] as Species, n: p.count }));
  if (!present.length) return issues;

  const tLo = Math.max(...present.map((x) => x.s.tempC[0]));
  const tHi = Math.min(...present.map((x) => x.s.tempC[1]));
  if (tLo > tHi) {
    const cold = present.reduce((a, b) => (a.s.tempC[1] < b.s.tempC[1] ? a : b));
    const warm = present.reduce((a, b) => (a.s.tempC[0] > b.s.tempC[0] ? a : b));
    issues.push({
      level: 'crit', title: 'Rangos de temperatura incompatibles',
      detail: `${cold.s.common} (${fmtR(cold.s.tempC, '°C')}) y ${warm.s.common} (${fmtR(warm.s.tempC, '°C')}) no comparten una temperatura adecuada.`,
      species: [cold.s.id, warm.s.id],
    });
  }
  for (const { s } of present) {
    const [lo, hi] = s.tempC;
    const t = conditions.tempC;
    if (t < lo || t > hi) {
      const off = t < lo ? lo - t : t - hi;
      issues.push({
        level: off > 2 ? 'crit' : 'warn', title: `Temperatura fuera de rango para ${s.common}`,
        detail: `El escenario usa ${t.toFixed(1)} °C; la especie requiere ${fmtR(s.tempC, '°C')}.`, species: [s.id],
      });
    }
    const [plo, phi] = s.ph;
    if (conditions.ph < plo - 0.2 || conditions.ph > phi + 0.2) {
      issues.push({
        level: 'warn', title: `pH poco adecuado para ${s.common}`,
        detail: `pH de partida ${conditions.ph.toFixed(1)}; la especie prefiere ${s.ph[0]}–${s.ph[1]}.`, species: [s.id],
      });
    }
  }

  for (const { s, n } of present) {
    if (s.minGroup > 1 && n < s.minGroup) {
      issues.push({ level: 'warn', title: `${s.common}: grupo menor al recomendado`, detail: `Hay ${n}; se recomiendan al menos ${s.minGroup} para reducir el estrés.`, species: [s.id] });
    }
    if (s.territorialMax !== undefined && n > s.territorialMax) {
      issues.push({
        level: s.id === 'betta' ? 'crit' : 'warn', title: `${s.common}: demasiados ejemplares territoriales`,
        detail: `Con ${n} ejemplares habrá peleas (máximo recomendado: ${s.territorialMax}${s.id === 'betta' ? ' macho' : ''}).`, species: [s.id],
      });
    }
  }

  for (const a of present) {
    for (const b of present) {
      if (a.s.id === b.s.id) continue;
      if (a.s.predator && b.s.adultCm <= a.s.adultCm * 0.4) {
        issues.push({
          level: 'crit', title: `${a.s.common} puede depredar a ${b.s.common}`,
          detail: `Un adulto de ${a.s.adultCm} cm puede comer peces de ${b.s.adultCm} cm.`, species: [a.s.id, b.s.id],
        });
      }
      if (a.s.finNipper && b.s.longFinned) {
        issues.push({ level: 'warn', title: `${a.s.common} muerde aletas de ${b.s.common}`, detail: 'Las aletas largas atraen a especies mordedoras; habrá estrés y heridas.', species: [a.s.id, b.s.id] });
      }
      if (a.s.temperament === 'agresivo' && b.s.temperament === 'pacifico') {
        issues.push({ level: 'crit', title: `${a.s.common} es agresivo con ${b.s.common}`, detail: 'Especie territorial que acosa a peces tranquilos, en especial al reproducirse.', species: [a.s.id, b.s.id] });
      }
    }
  }

  for (const { s } of present) {
    if (tank.volumeL < s.minTankL) {
      issues.push({
        level: tank.volumeL < s.minTankL * 0.6 ? 'crit' : 'warn', title: `Acuario pequeño para ${s.common}`,
        detail: `Volumen neto ${Math.round(tank.volumeL)} L; recomendado ≥ ${s.minTankL} L para un adulto de ${s.adultCm} cm.`, species: [s.id],
      });
    } else if (tank.lengthCm < s.minLengthCm) {
      issues.push({ level: 'warn', title: `Acuario corto para ${s.common}`, detail: `Largo ${Math.round(tank.lengthCm)} cm; recomendado ≥ ${s.minLengthCm} cm de nado.`, species: [s.id] });
    }
    if (s.minHeightCm && tank.heightCm < s.minHeightCm) {
      issues.push({ level: 'warn', title: `Acuario bajo para ${s.common}`, detail: `Alto ${Math.round(tank.heightCm)} cm; esta especie necesita ≥ ${s.minHeightCm} cm.`, species: [s.id] });
    }
    if (s.invasiveMx) {
      issues.push({ level: 'info', title: `${s.common}: especie invasora en México`, detail: 'Nunca la liberes en ríos, presas o drenajes.', species: [s.id] });
    }
  }

  const seen = new Set<string>();
  return issues.filter((i) => (seen.has(i.title) ? false : (seen.add(i.title), true)));
}
