import { DatePreset, LandCondition, PaymentMethod } from '../types/api';

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  const [y, m, d] = parts;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Number(m) - 1;
  return `${Number(d)} ${months[monthIdx] ?? m} ${y}`;
}

export const DATE_PRESET_OPTIONS: Array<{ key: DatePreset | 'all'; label: string }> = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7_days', label: '7 Days' },
  { key: 'last_30_days', label: '30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'previous_month', label: 'Prev Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom' },
];

export const LAND_CONDITION_OPTIONS: Array<{
  value: LandCondition;
  label: string;
  hindi: string;
}> = [
  { value: 'SUKHA', label: 'Sukha (Dry land)', hindi: 'सूखा' },
  { value: 'KADHO', label: 'Kado (Wet/Muddy)', hindi: 'कादो' },
  { value: 'GEELA', label: 'Geela / Wet', hindi: 'गीला' },
  { value: 'OTHER', label: 'Other', hindi: 'अन्य' },
];

export const PAYMENT_METHOD_OPTIONS: Array<{
  value: PaymentMethod;
  label: string;
  hindi: string;
}> = [
  { value: 'CASH', label: 'Cash', hindi: 'नकद' },
  { value: 'UPI', label: 'UPI', hindi: 'यूपीआई' },
  { value: 'BANK_TRANSFER', label: 'Bank', hindi: 'बैंक' },
  { value: 'OTHER', label: 'Other', hindi: 'अन्य' },
];

export function getLandConditionLabel(val: LandCondition): string {
  const found = LAND_CONDITION_OPTIONS.find((o) => o.value === val);
  return found ? `${found.label}` : val;
}

export function getPaymentMethodLabel(val: PaymentMethod): string {
  const found = PAYMENT_METHOD_OPTIONS.find((o) => o.value === val);
  return found ? found.label : val;
}
