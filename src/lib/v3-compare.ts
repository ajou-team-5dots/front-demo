// Deep comparison of two dashboard v3 responses (A = memory, B = database).
// Numbers match within a relative error of 1.5e-4: the two paths sum and divide in a different
// order, so the last digits of floats may differ while the value is the same.

export const REL_TOLERANCE = 1.5e-4;
// Below this both values count as zero (1e-12 vs 0 would otherwise fail a relative test).
const ABS_FLOOR = 1e-9;

const numbersMatch = (a: number, b: number): boolean => {
  if (a === b) return true;
  const diff = Math.abs(a - b);
  return diff <= ABS_FLOOR || diff <= REL_TOLERANCE * Math.max(Math.abs(a), Math.abs(b));
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const show = (value: unknown): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
};

/** Null when equal; otherwise where and how the first difference shows. */
export function findDifference(a: unknown, b: unknown, path = '$'): string | null {
  if (typeof a === 'number' && typeof b === 'number') {
    return numbersMatch(a, b) ? null : `${path}: ${a} ≠ ${b}`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}: 길이 ${a.length} ≠ ${b.length}`;
    // ?? stops at the first difference: later items are not compared.
    return a.reduce<string | null>(
      (found, item, i) => found ?? findDifference(item, b[i], `${path}[${i}]`),
      null,
    );
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.reduce<string | null>((found, key) => {
      if (found) return found;
      if (!(key in a) || !(key in b)) return `${path}.${key}: 한쪽에만 있음`;
      return findDifference(a[key], b[key], `${path}.${key}`);
    }, null);
  }
  return a === b ? null : `${path}: ${show(a)} ≠ ${show(b)}`;
}

/** Value at a dotted path such as 'trend.days', or undefined. */
export const pick = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((at, key) => (isRecord(at) ? at[key] : undefined), value);

export const lengthAt = (value: unknown, path: string): number | null => {
  const found = pick(value, path);
  return Array.isArray(found) ? found.length : null;
};
