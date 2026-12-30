import {
  calculateWorkAmount,
  formatINR,
  moneyAdd,
  moneySub,
} from '../src/utils/money';
import { formatDisplayDate, getLandConditionLabel } from '../src/utils/date';

describe('money utilities', () => {
  test('calculates work amount accurately from hourly rate and minutes', () => {
    expect(calculateWorkAmount('1200', 30)).toBe('600.00');
    expect(calculateWorkAmount('1000', 45)).toBe('750.00');
    expect(calculateWorkAmount('0', 30)).toBe('0.00');
    expect(calculateWorkAmount('1200', 0)).toBe('0.00');
  });

  test('formats INR with Indian comma grouping', () => {
    expect(formatINR('1500')).toBe('₹1,500');
    expect(formatINR('125000.50')).toBe('₹1,25,000.50');
    expect(formatINR('-500')).toBe('-₹500');
  });

  test('adds and subtracts decimal money safely', () => {
    expect(moneyAdd('100.10', '200.20')).toBe('300.30');
    expect(moneySub('3000.00', '2000.00')).toBe('1000.00');
  });
});

describe('date utilities', () => {
  test('formats ISO dates for display', () => {
    expect(formatDisplayDate('2026-04-05')).toBe('5 Apr 2026');
    expect(formatDisplayDate(null)).toBe('—');
  });

  test('returns readable land condition labels', () => {
    expect(getLandConditionLabel('SUKHA')).toBe('Sukha (Dry land)');
    expect(getLandConditionLabel('KADHO')).toBe('Kado (Wet/Muddy)');
  });
});
