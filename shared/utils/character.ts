import { CHARACTER_DEFAULT_COLOURS, CHARACTER_FACES, CHARACTER_SHAPES } from '../constants';
import type { CharacterLook } from '../types';

/* eslint-disable no-bitwise */
const hashOf = (text: string): number => {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

export const defaultCharacterLook = (key: string): CharacterLook => {
  const h = hashOf(`${key.trim().toLowerCase()}|2151`);
  return {
    shape: h % CHARACTER_SHAPES,
    colour: (h >>> 7) % CHARACTER_DEFAULT_COLOURS,
    face: (h >>> 19) % CHARACTER_FACES,
  };
};

/* eslint-enable no-bitwise */
