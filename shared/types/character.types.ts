export interface CharacterLook {
  shape: number;
  colour: number;
  face: number;
}

export interface SavedCharacter {
  email: string;
  look: CharacterLook | null;
  picture: string | null;
}

export interface UploadedPicture {
  picture: string;
}

export interface CharacterBody {
  look: CharacterLook | null;
}

export enum CharacterFeel {
  Happy = 'Happy',
  Pleasure = 'Pleasure',
  Peaceful = 'Peaceful',
  Normal = 'Normal',
  Wink = 'Wink',
  Cheeky = 'Cheeky',
  Love = 'Love',
  Shy = 'Shy',
  Laughing = 'Laughing',
  Excited = 'Excited',
  Starry = 'Starry',
  Smug = 'Smug',
  Flutter = 'Flutter',
  Surprised = 'Surprised',
  Thinking = 'Thinking',
  Confused = 'Confused',
  Determined = 'Determined',
  Unimpressed = 'Unimpressed',
  Numb = 'Numb',
  Tired = 'Tired',
  Sleepy = 'Sleepy',
  Yawn = 'Yawn',
  Asleep = 'Asleep',
  Anxious = 'Anxious',
  Scared = 'Scared',
  Stressed = 'Stressed',
  Dizzy = 'Dizzy',
  Sad = 'Sad',
  Crying = 'Crying',
  Disappointed = 'Disappointed',
  Grumpy = 'Grumpy',
  Angry = 'Angry',
}

export type CharacterEye =
  | 'chev'
  | 'arcUp'
  | 'arcDown'
  | 'dot'
  | 'up'
  | 'ring'
  | 'wide'
  | 'ringDot'
  | 'half'
  | 'lid'
  | 'flat'
  | 'slant'
  | 'tick'
  | 'x'
  | 'heart'
  | 'sparkle'
  | 'spiral'
  | 'none';

export type CharacterMouth =
  | 'u'
  | 'smallU'
  | 'flat'
  | 'dash'
  | 'side'
  | 'frown'
  | 'smirk'
  | 'wavy'
  | 'zig'
  | 'tongue'
  | 'open'
  | 'oval'
  | 'smallO'
  | 'tallO';

export type CharacterFaceExtra =
  'angry' | 'worried' | 'brows' | 'browUp' | 'tear' | 'tears' | 'blush' | 'sweat' | 'sparkle' | 'z';

export interface CharacterFaceRecipe {
  eyes: [CharacterEye, CharacterEye];
  mouth: CharacterMouth;
  extra?: CharacterFaceExtra;
}

export interface CharacterFacePart {
  eye?: boolean;
  path?: string;
  circle?: [number, number, number];
  ellipse?: [number, number, number, number];
  width?: number;
  fill?: string;
}

export interface CharacterPolar {
  cx: number;
  cy: number;
  base: number;
  amount: number;
  lobes: number;
  turn: number;
}

export interface CharacterShapePart {
  path?: string;
  circle?: [number, number, number];
  rect?: [number, number, number, number, number];
  rotate?: [number, number, number];
  polar?: CharacterPolar;
}

export enum CharacterMove {
  Hop = 'hop',
  Rock = 'rock',
  Sway = 'sway',
}

export interface CharacterShapeArt {
  name: string;
  move: CharacterMove;
  parts: CharacterShapePart[];
  fx: number;
  fy: number;
  fs: number;
}

export interface CharacterColour {
  name: string;
  ground: string | null;
  fill: string;
}
