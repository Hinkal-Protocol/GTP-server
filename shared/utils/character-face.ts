import { CHARACTER_FACE, CHARACTER_FEELS, CHARACTER_OPEN_EYES } from '../constants';
import type { CharacterEye, CharacterFaceExtra, CharacterFacePart, CharacterFeel, CharacterMouth } from '../types';

const { eyeX: EX, eyeY: EY, eye: E, line: W, mouthWidth: MW } = CHARACTER_FACE;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const stroke = (path: string, width: number = W): CharacterFacePart => ({ path, width });

const eyeParts = (kind: CharacterEye, x: number, y: number, side: number, gx: number): CharacterFacePart[] => {
  switch (kind) {
    case 'chev': {
      const s = side < 0 ? 1 : -1;
      return [
        stroke(`M${x - s * E * 0.75} ${y - E * 0.9}L${x + s * E * 0.75} ${y}L${x - s * E * 0.75} ${y + E * 0.9}`),
      ];
    }
    case 'arcUp':
      return [stroke(`M${x - E} ${y + E * 0.45}Q${x} ${y - E * 1.05} ${x + E} ${y + E * 0.45}`)];
    case 'arcDown':
      return [stroke(`M${x - E} ${y - E * 0.35}Q${x} ${y + E} ${x + E} ${y - E * 0.35}`)];
    case 'dot':
      return [{ circle: [x, y, 0.05], fill: CHARACTER_FACE.ink }];
    case 'up':
      return [{ circle: [x - 0.03, y - 0.05, 0.05], fill: CHARACTER_FACE.ink }];
    case 'ring':
      return [{ circle: [x, y, 0.07], width: W * 0.85 }];
    case 'wide':
      return [
        { circle: [x, y, 0.095], width: W * 0.85 },
        { circle: [x + gx * 0.6, y, 0.03], fill: CHARACTER_FACE.ink },
      ];
    case 'ringDot':
      return [
        { circle: [x, y, 0.075], width: W * 0.85 },
        { circle: [x + gx * 0.5, y, 0.03], fill: CHARACTER_FACE.ink },
      ];
    case 'half':
      return [
        { path: `M${x - 0.115} ${y - 0.045}A0.115 0.115 0 0 0 ${x + 0.115} ${y - 0.045}Z`, fill: CHARACTER_FACE.ink },
      ];
    case 'lid':
      return [
        { circle: [x, y + 0.02, 0.045], fill: CHARACTER_FACE.ink },
        stroke(`M${x - E * 0.95} ${y - 0.02}L${x + E * 0.95} ${y - 0.02}`),
      ];
    case 'flat':
      return [stroke(`M${x - E} ${y}L${x + E} ${y}`)];
    case 'slant':
      return [stroke(`M${x - side * E} ${y - E * 0.25}L${x + side * E} ${y + E * 0.3}`)];
    case 'tick':
      return [stroke(`M${x} ${y - E * 0.8}L${x} ${y + E * 0.3}`)];
    case 'x':
      return [
        stroke(
          `M${x - E * 0.7} ${y - E * 0.7}L${x + E * 0.7} ${y + E * 0.7}M${x + E * 0.7} ${y - E * 0.7}L${x - E * 0.7} ${y + E * 0.7}`,
        ),
      ];
    case 'heart':
      return [
        {
          path: `M${x} ${y + 0.07}C${x - 0.13} ${y - 0.01} ${x - 0.07} ${y - 0.13} ${x} ${y - 0.05}C${x + 0.07} ${y - 0.13} ${x + 0.13} ${y - 0.01} ${x} ${y + 0.07}Z`,
          fill: CHARACTER_FACE.heart,
        },
      ];
    case 'sparkle':
      return [
        stroke(
          `M${x} ${y - 0.1}Q${x + 0.015} ${y - 0.015} ${x + 0.1} ${y}Q${x + 0.015} ${y + 0.015} ${x} ${y + 0.1}Q${x - 0.015} ${y + 0.015} ${x - 0.1} ${y}Q${x - 0.015} ${y - 0.015} ${x} ${y - 0.1}Z`,
          W * 0.8,
        ),
      ];
    case 'spiral':
      return [
        stroke(
          `M${x + 0.02} ${y}A0.02 0.02 0 1 1 ${x - 0.02} ${y}A0.045 0.045 0 1 1 ${x + 0.07} ${y}A0.075 0.075 0 1 1 ${x - 0.08} ${y - 0.01}`,
          W * 0.8,
        ),
      ];
    default:
      return [];
  }
};

const extraParts = (extra: CharacterFaceExtra | undefined): CharacterFacePart[] => {
  switch (extra) {
    case 'angry':
      return [
        stroke(
          `M${-EX - 0.11} ${EY - 0.16}L${-EX + 0.09} ${EY - 0.08}M${EX + 0.11} ${EY - 0.16}L${EX - 0.09} ${EY - 0.08}`,
        ),
      ];
    case 'worried':
      return [
        stroke(
          `M${-EX - 0.12} ${EY + 0.04}L${-EX + 0.08} ${EY - 0.08}M${EX + 0.12} ${EY + 0.04}L${EX - 0.08} ${EY - 0.08}`,
        ),
      ];
    case 'brows':
      return [
        stroke(
          `M${-EX - 0.1} ${EY - 0.14}L${-EX + 0.1} ${EY - 0.11}M${EX + 0.1} ${EY - 0.14}L${EX - 0.1} ${EY - 0.11}`,
        ),
      ];
    case 'browUp':
      return [stroke(`M${EX - 0.1} ${EY - 0.16}Q${EX} ${EY - 0.24} ${EX + 0.1} ${EY - 0.17}`)];
    case 'tear':
      return [
        {
          path: `M${EX} ${EY + 0.07}Q${EX - 0.035} ${EY + 0.15} ${EX} ${EY + 0.19}Q${EX + 0.035} ${EY + 0.15} ${EX} ${EY + 0.07}Z`,
          fill: CHARACTER_FACE.tear,
        },
      ];
    case 'tears':
      return [-1, 1].map((s) => ({
        path: `M${s * EX - 0.03} ${EY + 0.06}L${s * EX - 0.03} ${EY + 0.24}Q${s * EX} ${EY + 0.29} ${s * EX + 0.03} ${EY + 0.24}L${s * EX + 0.03} ${EY + 0.06}Z`,
        fill: CHARACTER_FACE.tear,
      }));
    case 'blush':
      return [-1, 1].map((s) => ({
        ellipse: [s * (EX + 0.03), EY + 0.13, 0.1, 0.048] as [number, number, number, number],
        fill: CHARACTER_FACE.blush,
      }));
    case 'sweat':
      return [
        {
          path: `M${EX + 0.16} ${EY - 0.2}Q${EX + 0.11} ${EY - 0.09} ${EX + 0.16} ${EY - 0.06}Q${EX + 0.21} ${EY - 0.09} ${EX + 0.16} ${EY - 0.2}Z`,
          fill: CHARACTER_FACE.tear,
        },
      ];
    case 'sparkle':
      return [
        stroke(
          `M${EX + 0.2} ${EY - 0.24}L${EX + 0.2} ${EY - 0.14}M${EX + 0.15} ${EY - 0.19}L${EX + 0.25} ${EY - 0.19}`,
          W * 0.8,
        ),
      ];
    case 'z':
      return [stroke(`M${EX + 0.12} ${EY - 0.28}h0.08l-0.08 0.08h0.08`, W * 0.8)];
    default:
      return [];
  }
};

const mouthParts = (mouth: CharacterMouth, mx: number, my: number): CharacterFacePart[] => {
  const smile = stroke(`M${mx - MW} ${my - 0.01}Q${mx} ${my + 0.1} ${mx + MW} ${my - 0.01}`);
  switch (mouth) {
    case 'u':
      return [smile];
    case 'smallU':
      return [stroke(`M${mx - 0.045} ${my}Q${mx} ${my + 0.06} ${mx + 0.045} ${my}`)];
    case 'flat':
      return [stroke(`M${mx - MW * 0.85} ${my + 0.02}L${mx + MW * 0.85} ${my + 0.02}`)];
    case 'dash':
      return [stroke(`M${mx - 0.04} ${my + 0.02}L${mx + 0.04} ${my + 0.02}`)];
    case 'side':
      return [stroke(`M${mx + 0.03} ${my + 0.03}L${mx + 0.1} ${my + 0.01}`)];
    case 'frown':
      return [stroke(`M${mx - MW} ${my + 0.07}Q${mx} ${my - 0.03} ${mx + MW} ${my + 0.07}`)];
    case 'smirk':
      return [stroke(`M${mx - 0.05} ${my + 0.03}Q${mx + 0.03} ${my + 0.05} ${mx + 0.09} ${my - 0.02}`)];
    case 'wavy':
      return [stroke(`M${mx - 0.08} ${my + 0.03}q0.02 -0.03 0.04 0t0.04 0t0.04 0t0.04 0`, W * 0.85)];
    case 'zig':
      return [stroke(`M${mx - 0.12} ${my + 0.02}q0.02 -0.035 0.04 0t0.04 0t0.04 0t0.04 0t0.04 0t0.04 0`, W * 0.85)];
    case 'tongue':
      return [
        smile,
        {
          path: `M${mx - 0.05} ${my + 0.045}Q${mx} ${my + 0.21} ${mx + 0.05} ${my + 0.045}Z`,
          fill: CHARACTER_FACE.heart,
        },
      ];
    case 'open':
      return [
        {
          path: `M${mx - 0.07} ${my}Q${mx} ${my - 0.01} ${mx + 0.07} ${my}Q${mx + 0.06} ${my + 0.11} ${mx} ${my + 0.11}Q${mx - 0.06} ${my + 0.11} ${mx - 0.07} ${my}Z`,
          fill: CHARACTER_FACE.ink,
        },
        { ellipse: [mx, my + 0.085, 0.032, 0.02], fill: CHARACTER_FACE.blush },
      ];
    case 'oval':
      return [{ ellipse: [mx, my + 0.05, 0.04, 0.058], fill: CHARACTER_FACE.ink }];
    case 'smallO':
      return [{ circle: [mx, my + 0.04, 0.035], width: W * 0.85 }];
    default:
      return [{ ellipse: [mx, my + 0.07, 0.065, 0.1], fill: CHARACTER_FACE.ink }];
  }
};

export const characterFaceParts = (
  feel: CharacterFeel,
  gaze: readonly [number, number],
  blink = false,
): CharacterFacePart[] => {
  const { eyes, mouth, extra } = CHARACTER_FEELS[feel];
  const gx = clamp(gaze[0], -1, 1) * 0.04;
  const gy = clamp(gaze[1], -1, 1) * 0.03;
  const eye = (kind: CharacterEye, side: number): CharacterFacePart[] => {
    const x = side * EX + gx;
    const y = EY + gy;
    const parts =
      blink && CHARACTER_OPEN_EYES.has(kind)
        ? [stroke(`M${x - E * 0.7} ${y}L${x + E * 0.7} ${y}`)]
        : eyeParts(kind, x, y, side, gx);
    return parts.map((part) => ({ ...part, eye: true }));
  };
  return [
    ...eye(eyes[0], -1),
    ...eye(eyes[1], 1),
    ...extraParts(extra),
    ...mouthParts(mouth, gx * 0.5, CHARACTER_FACE.mouthY + gy * 0.5),
  ];
};

export const characterPartRadius = (
  circle: [number, number, number],
  width: number | undefined,
  u: number,
  minLine: number,
) => (width ? circle[2] : Math.max(circle[2], (minLine * 0.62) / u));

export const characterPartWidth = ({ width }: CharacterFacePart, u: number, minLine: number): number =>
  width ? Math.max(width, minLine / u) : 0;
