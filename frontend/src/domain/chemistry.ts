export function nh3Fraction(ph: number, tempC: number): number {
  const pKa = 0.09018 + 2729.92 / (tempC + 273.15);
  return 1 / (1 + Math.pow(10, pKa - ph));
}

export function doSaturation(tempC: number): number {
  const t = tempC;
  return 14.652 - 0.41022 * t + 0.007991 * t * t - 0.000077774 * t * t * t;
}

export const NO3_TO_N = 14 / 62;
export const NO2_TO_N = 14 / 46;
export const NH4_TO_N = 14 / 18;
export const N_TO_NH3 = 17 / 14;

export const DKH_TO_MG = 17.848;

export const co2FromKhPh = (kh: number, ph: number) => 3 * kh * Math.pow(10, 7 - ph);
export const phFromKhCo2 = (kh: number, co2: number) => 7 - Math.log10(co2 / (3 * Math.max(kh, 0.05)));

export const cToF = (c: number) => (c * 9) / 5 + 32;
export const tdsToEc = (tds: number, factor: number) => tds / factor;
