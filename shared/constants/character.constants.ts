import {
  type CharacterColour,
  type CharacterEye,
  type CharacterFaceRecipe,
  CharacterFeel,
  CharacterMove,
  type CharacterShapeArt,
} from '../types';

export const CHARACTER_SHAPES = 16;
export const CHARACTER_COLOURS = 24;
export const CHARACTER_FACES = 32;
export const CHARACTER_DEFAULT_COLOURS = 10;
export const PROFILE_PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PROFILE_PICTURE_MAX_BYTES = 1024 * 1024;
export const PROFILE_PICTURE_SIZE = 256;

export const CHARACTER_FACE = {
  eyeX: 0.42,
  eyeY: -0.04,
  eye: 0.1,
  line: 0.05,
  mouthY: 0.03,
  mouthWidth: 0.075,
  ink: '#17142A',
  blush: '#E98E89',
  tear: '#5F82D8',
  heart: '#E0475F',
} as const;

export const CHARACTER_FEELS: Record<CharacterFeel, CharacterFaceRecipe> = {
  [CharacterFeel.Happy]: { eyes: ['chev', 'chev'], mouth: 'u' },
  [CharacterFeel.Pleasure]: { eyes: ['arcUp', 'arcUp'], mouth: 'u' },
  [CharacterFeel.Peaceful]: { eyes: ['arcDown', 'arcDown'], mouth: 'u' },
  [CharacterFeel.Normal]: { eyes: ['dot', 'dot'], mouth: 'flat' },
  [CharacterFeel.Wink]: { eyes: ['dot', 'arcUp'], mouth: 'u' },
  [CharacterFeel.Cheeky]: { eyes: ['dot', 'chev'], mouth: 'tongue' },
  [CharacterFeel.Love]: { eyes: ['heart', 'heart'], mouth: 'u' },
  [CharacterFeel.Shy]: { eyes: ['dot', 'dot'], mouth: 'smallU', extra: 'blush' },
  [CharacterFeel.Laughing]: { eyes: ['arcUp', 'arcUp'], mouth: 'open' },
  [CharacterFeel.Excited]: { eyes: ['wide', 'wide'], mouth: 'open', extra: 'sparkle' },
  [CharacterFeel.Starry]: { eyes: ['sparkle', 'sparkle'], mouth: 'u' },
  [CharacterFeel.Smug]: { eyes: ['lid', 'lid'], mouth: 'smirk' },
  [CharacterFeel.Flutter]: { eyes: ['chev', 'chev'], mouth: 'wavy' },
  [CharacterFeel.Surprised]: { eyes: ['dot', 'dot'], mouth: 'oval' },
  [CharacterFeel.Thinking]: { eyes: ['up', 'up'], mouth: 'side', extra: 'browUp' },
  [CharacterFeel.Confused]: { eyes: ['dot', 'ring'], mouth: 'wavy', extra: 'browUp' },
  [CharacterFeel.Determined]: { eyes: ['dot', 'dot'], mouth: 'dash', extra: 'brows' },
  [CharacterFeel.Unimpressed]: { eyes: ['flat', 'flat'], mouth: 'flat' },
  [CharacterFeel.Numb]: { eyes: ['ring', 'ring'], mouth: 'flat' },
  [CharacterFeel.Tired]: { eyes: ['slant', 'slant'], mouth: 'dash' },
  [CharacterFeel.Sleepy]: { eyes: ['half', 'half'], mouth: 'flat' },
  [CharacterFeel.Yawn]: { eyes: ['arcDown', 'arcDown'], mouth: 'tallO' },
  [CharacterFeel.Asleep]: { eyes: ['arcDown', 'arcDown'], mouth: 'smallO', extra: 'z' },
  [CharacterFeel.Anxious]: { eyes: ['ringDot', 'ringDot'], mouth: 'dash' },
  [CharacterFeel.Scared]: { eyes: ['wide', 'wide'], mouth: 'smallO', extra: 'sweat' },
  [CharacterFeel.Stressed]: { eyes: ['spiral', 'spiral'], mouth: 'zig' },
  [CharacterFeel.Dizzy]: { eyes: ['x', 'x'], mouth: 'wavy' },
  [CharacterFeel.Sad]: { eyes: ['tick', 'tick'], mouth: 'dash', extra: 'tear' },
  [CharacterFeel.Crying]: { eyes: ['arcDown', 'arcDown'], mouth: 'wavy', extra: 'tears' },
  [CharacterFeel.Disappointed]: { eyes: ['none', 'none'], mouth: 'frown', extra: 'worried' },
  [CharacterFeel.Grumpy]: { eyes: ['flat', 'flat'], mouth: 'frown', extra: 'brows' },
  [CharacterFeel.Angry]: { eyes: ['dot', 'dot'], mouth: 'frown', extra: 'angry' },
};

export const CHARACTER_FACE_FEELS: CharacterFeel[] = Object.values(CharacterFeel);

export const CHARACTER_OPEN_EYES: ReadonlySet<CharacterEye> = new Set<CharacterEye>([
  'dot',
  'ring',
  'ringDot',
  'half',
  'wide',
  'up',
  'lid',
]);

export const CHARACTER_AVATAR = { box: 40, faceScale: 1.3, minLine: 1.45, gaze: [0.2, 0] as [number, number] } as const;

export const CHARACTER_SHAPE_ART: CharacterShapeArt[] = [
  {
    name: 'Arch',
    move: CharacterMove.Hop,
    parts: [{ path: 'M11 44V19c0-8.5 5-13 11-13s11 4.5 11 13v25z' }],
    fx: 22,
    fy: 20,
    fs: 10.5,
  },
  {
    name: 'Pebble',
    move: CharacterMove.Rock,
    parts: [{ rect: [5, 11, 29, 29, 10], rotate: [-16, 19, 26] }],
    fx: 19,
    fy: 24,
    fs: 12,
  },
  {
    name: 'Hills',
    move: CharacterMove.Sway,
    parts: [{ path: 'M-2 44V30C2 21 6 15 12 17c4 1.5 5 6 8 6s4-11.5 11-13c7-1 11 9 11 20v14z' }],
    fx: 29,
    fy: 22,
    fs: 10.5,
  },
  {
    name: 'Drop',
    move: CharacterMove.Rock,
    parts: [{ path: 'M7 7c9 1.5 27 7 27 21 0 8.5-6.5 14-14 14S6 36.5 6 28c0-8 3-14 1-21z' }],
    fx: 21,
    fy: 28,
    fs: 12,
  },
  {
    name: 'Pill',
    move: CharacterMove.Sway,
    parts: [{ rect: [12, 3, 22, 44, 11], rotate: [28, 23, 25] }],
    fx: 20,
    fy: 18,
    fs: 10,
  },
  {
    name: 'Dome',
    move: CharacterMove.Hop,
    parts: [{ path: 'M-2 44V35C2 21 12 14 22 14s19 7 20 21v9z' }],
    fx: 24,
    fy: 26,
    fs: 12,
  },
  {
    name: 'Crown',
    move: CharacterMove.Hop,
    parts: [
      {
        path: 'M7 44V21c0-4 1.5-8 4-11 1.5 4 3 5 5 2 1.5-3 3-6 4-7 1 1 2.5 4 4 7 2 3 3.5 2 5-2 2.5 3 4 7 4 11v23z',
      },
    ],
    fx: 20,
    fy: 26,
    fs: 11,
  },
  { name: 'Moon', move: CharacterMove.Rock, parts: [{ circle: [30, 24, 17] }], fx: 24, fy: 22, fs: 11 },
  {
    name: 'Block',
    move: CharacterMove.Hop,
    parts: [{ path: 'M13 3H27Q30 3 30.6 6L37 44H3L9.4 6Q10 3 13 3Z' }],
    fx: 20,
    fy: 21,
    fs: 11,
  },
  {
    name: 'Leaf',
    move: CharacterMove.Sway,
    parts: [{ path: 'M4 44C2 26 9 9 29 5C35 4 41 7 41 13C41 31 28 44 4 44Z' }],
    fx: 23,
    fy: 23,
    fs: 12,
  },
  {
    name: 'Worm',
    move: CharacterMove.Sway,
    parts: [
      {
        path: 'M5 14C5 8 11 4 17 6C26 9 27 18 24 24C22 28 27 31 33 30C38 29 43 31 44 34V44C40 40 35 39 30 40C20 42 13 36 14.5 28C15.5 22 13.5 18.5 10 19.5C7 20.3 5 17.5 5 14Z',
      },
    ],
    fx: 11.5,
    fy: 12.5,
    fs: 7,
  },
  {
    name: 'Burst',
    move: CharacterMove.Hop,
    parts: [{ polar: { cx: 23, cy: 29, base: 16, amount: 3.2, lobes: 11, turn: 0 } }],
    fx: 23,
    fy: 27,
    fs: 11,
  },
  {
    name: 'Clover',
    move: CharacterMove.Sway,
    parts: [
      { circle: [21, 13.5, 8.5] },
      { circle: [12, 23, 8.5] },
      { circle: [30, 23, 8.5] },
      { circle: [21, 31, 8.5] },
      { circle: [21, 22.5, 9] },
      { rect: [24, 34, 5, 13, 2.5], rotate: [-22, 26.5, 40] },
    ],
    fx: 21,
    fy: 22.5,
    fs: 10.5,
  },
  {
    name: 'Shell',
    move: CharacterMove.Hop,
    parts: [
      {
        path: 'M-2 45V28.31A7.5 7.5 0 0 1 4.16 23.55A7.5 7.5 0 0 1 13.26 14.71A7.5 7.5 0 0 1 26.74 14.71A7.5 7.5 0 0 1 35.84 23.55A7.5 7.5 0 0 1 42 28.31V45z',
      },
    ],
    fx: 20,
    fy: 29,
    fs: 11,
  },
  {
    name: 'Vase',
    move: CharacterMove.Rock,
    parts: [{ path: 'M14 3H26V9C34 13 38 21 38 30V44H2V30C2 21 6 13 14 9Z' }],
    fx: 20,
    fy: 28,
    fs: 12,
  },
  {
    name: 'Star',
    move: CharacterMove.Sway,
    parts: [{ polar: { cx: 20, cy: 24, base: 12.5, amount: 6.5, lobes: 5, turn: Math.PI / 2 } }],
    fx: 20,
    fy: 25,
    fs: 9.5,
  },
];

export const CHARACTER_PALETTE: CharacterColour[] = [
  { name: 'Peach', ground: null, fill: '#F2B07F' },
  { name: 'Lilac', ground: null, fill: '#B3AAF6' },
  { name: 'Butter', ground: null, fill: '#F6D290' },
  { name: 'Mint', ground: null, fill: '#A6EADC' },
  { name: 'Rose', ground: null, fill: '#E07C88' },
  { name: 'Steel', ground: null, fill: '#9DB0DC' },
  { name: 'Apricot', ground: null, fill: '#F3C07A' },
  { name: 'Periwinkle', ground: null, fill: '#8B7FF0' },
  { name: 'Blush', ground: null, fill: '#E98E89' },
  { name: 'Iris', ground: null, fill: '#9F94F3' },
  { name: 'Cream', ground: null, fill: '#F8E4A6' },
  { name: 'Lavender', ground: null, fill: '#CDC6FC' },
  { name: 'Mist', ground: null, fill: '#BCCBEA' },
  { name: 'Deep rose', ground: null, fill: '#C95575' },
  { name: 'Periwinkle and butter', ground: '#8B7FF0', fill: '#F6D290' },
  { name: 'Raspberry and mint', ground: '#B23A62', fill: '#A6EADC' },
  { name: 'Steel and apricot', ground: '#9DB0DC', fill: '#F3C07A' },
  { name: 'Rose and lavender', ground: '#C95575', fill: '#CDC6FC' },
  { name: 'Iris and peach', ground: '#9F94F3', fill: '#F2B07F' },
  { name: 'Blush and lilac', ground: '#E98E89', fill: '#B3AAF6' },
  { name: 'Raspberry and apricot', ground: '#B23A62', fill: '#F3C07A' },
  { name: 'Periwinkle and mint', ground: '#8B7FF0', fill: '#A6EADC' },
  { name: 'Mint and periwinkle', ground: '#A6EADC', fill: '#8B7FF0' },
  { name: 'Butter and rose', ground: '#F6D290', fill: '#E07C88' },
];
