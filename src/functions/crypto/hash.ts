import { createHash, createHmac } from 'node:crypto';

const compareKeys = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const canonicalize = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => compareKeys(a, b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
};

export const sha256 = (input: string | Buffer): string => {
  return createHash('sha256').update(input).digest('hex');
};

export const hashObject = (value: unknown): string => {
  return sha256(canonicalize(value));
};

export const hmacSha256 = (key: string, input: string): string => createHmac('sha256', key).update(input).digest('hex');
