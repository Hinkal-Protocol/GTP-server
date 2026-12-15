import { COPY_PLACEHOLDER } from '../constants';

export const fillCopy = (template: string, values: Record<string, string | number>): string =>
  template.replace(COPY_PLACEHOLDER, (whole, key: string) => (key in values ? String(values[key]) : whole));

export const copyPlaceholders = (template: string): string[] =>
  [...new Set([...template.matchAll(COPY_PLACEHOLDER)].map((match) => match[1]))].sort();
