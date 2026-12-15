import type { Font } from 'satori';

export type ShareStyle = Record<string, string | number>;

export interface ShareNode {
  type: string;
  key: null;
  props: {
    style?: ShareStyle;
    children?: string | ShareNode | ShareNode[];
    src?: string;
    width?: number;
    height?: number;
  };
}

export interface ShareAssets {
  fonts: Font[];
  background: string;
  mark: string;
}

export interface ShareImageInput {
  question: string;
  line: string;
}

export interface AnswerPreview {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
}
