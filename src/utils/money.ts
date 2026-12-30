import Decimal from 'decimal.js';
import { BusinessSettings, LandCondition } from '../types/api';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toDec(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  try {
    return new Decimal(String(value).trim());
  } catch {
    return new Decimal(0);
  }
}

export function formatINR(value: string | number | null | undefined): string {
  const d = toDec(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const rounded = d.toFixed(2);
  const [intPart, decPart] = rounded.split('.');
  const isNeg = intPart.startsWith('-');
  const digits = isNeg ? intPart.slice(1) : intPart;

  let grouped = digits;
  if (digits.length > 3) {
    const lastThree = digits.slice(-3);
    const rest = digits.slice(0, -3);
    grouped = `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`;
  }
  const suffix = decPart && decPart !== '00' ? `.${decPart}` : '';
  return `${isNeg ? '-' : ''}₹${grouped}${suffix}`;
}

export function moneyAdd(...values: Array<string | number | null | undefined>): string {
  return values
    .reduce<Decimal>((acc, v) => acc.plus(toDec(v)), new Decimal(0))
    .toDecimalPlaces(2)
    .toFixed(2);
}

export function moneySub(a: string | number | null | undefined, b: string | number | null | undefined): string {
  return toDec(a).minus(toDec(b)).toDecimalPlaces(2).toFixed(2);
}

export function moneyMaxZero(value: string | number | null | undefined): string {
  const d = toDec(value).toDecimalPlaces(2);
  return d.isNegative() ? '0.00' : d.toFixed(2);
}

export function generateIdempotencyKey(prefix = 'mut'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export type SimplifiedWorkType = 'Rotavator' | 'Cultivator';
export type SimplifiedLandCondition = 'SUKHA' | 'KADHO';

/**
 * Total Amount = (Selected Work Rate ÷ 60) × Total Working Minutes
 * Uses decimal.js ROUND_HALF_UP to 2 decimal places.
 */
export function calculateWorkAmount(
  hourlyRate: string | number | null | undefined,
  durationMinutes: number
): string {
  const rate = toDec(hourlyRate);
  if (rate.lessThanOrEqualTo(0) || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return '0.00';
  }
  return rate
    .div(60)
    .times(durationMinutes)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toFixed(2);
}

export function resolveConfiguredRate(
  settings: BusinessSettings | null | undefined,
  workType: SimplifiedWorkType,
  condition: LandCondition
): { rate: string | null; label: string } {
  const condLabel = condition === 'SUKHA' ? 'Sukha' : 'Kado';
  const label = `${workType} – ${condLabel}`;
  if (!settings) return { rate: null, label };

  let raw: string | null = null;
  if (workType === 'Rotavator' && condition === 'SUKHA') raw = settings.rotavatorSukhaRate;
  else if (workType === 'Rotavator' && condition === 'KADHO') raw = settings.rotavatorKadoRate;
  else if (workType === 'Cultivator' && condition === 'SUKHA') raw = settings.cultivatorSukhaRate;
  else if (workType === 'Cultivator' && condition === 'KADHO') raw = settings.cultivatorKadoRate;

  if (!raw || toDec(raw).lessThanOrEqualTo(0)) {
    return { rate: null, label };
  }
  return { rate: toDec(raw).toFixed(2), label };
}

export function formatMinutesFriendly(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '0 min';
  const safe = Math.floor(totalMinutes);
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return h === 1 ? '1 hr' : `${h} hrs`;
  return `${h} hr ${m} min`;
}
