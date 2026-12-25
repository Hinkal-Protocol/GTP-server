import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { renderAsync } from '@resvg/resvg-js';
import satori from 'satori';
import { sentencesOf, WEB_ORIGIN, withoutRefs } from '@gtp/shared';
import {
  SHARE_ASSETS_DIR,
  SHARE_IMAGE_HEIGHT,
  SHARE_IMAGE_JPEG_QUALITY,
  SHARE_IMAGE_WIDTH,
  SHARE_LINE_FONT_SIZES,
  SHARE_LINE_MAX_LINES,
  SHARE_LINE_MIN_FONT_PX,
  SHARE_QUESTION_MAX_LINES,
} from '@/constants';
import type { QuestionRecord, ShareAssets, ShareImageInput, ShareNode, ShareStyle } from '@/types';
import { askerWording } from '../requests/requests';

let assets: Promise<ShareAssets> | null = null;

const assetFile = (name: string): Promise<Buffer> => readFile(path.join(SHARE_ASSETS_DIR, name));

const loadAssets = async (): Promise<ShareAssets> => {
  const [apfel, barlowMedium, barlowSemibold, georgian, noto, background, mark] = await Promise.all(
    [
      'apfel-grotezk-400.woff2',
      'barlow-500.woff2',
      'barlow-600.woff2',
      'noto-sans-georgian.woff2',
      'noto-sans.woff2',
      'background.jpg',
      'gtp-mark.svg',
    ].map(assetFile),
  );
  return {
    fonts: [
      { name: 'Apfel Grotezk', data: apfel, weight: 400, style: 'normal' },
      { name: 'Barlow', data: barlowMedium, weight: 500, style: 'normal' },
      { name: 'Barlow', data: barlowSemibold, weight: 600, style: 'normal' },
      { name: 'Noto Sans Georgian', data: georgian, weight: 400, style: 'normal' },
      { name: 'Noto Sans', data: noto, weight: 400, style: 'normal' },
    ],
    background: `data:image/jpeg;base64,${background.toString('base64')}`,
    mark: `data:image/svg+xml;base64,${mark.toString('base64')}`,
  };
};

const loadedAssets = (): Promise<ShareAssets> => {
  assets ??= loadAssets().catch((error: unknown) => {
    assets = null;
    throw error;
  });
  return assets;
};

const node = (type: string, style: ShareStyle, children?: ShareNode['props']['children']): ShareNode => ({
  type,
  key: null,
  props: { style, children },
});

const image = (src: string, width: number, height: number, style: ShareStyle = {}): ShareNode => ({
  type: 'img',
  key: null,
  props: { src, width, height, style },
});

const lineFontPx = (line: string): number =>
  SHARE_LINE_FONT_SIZES.find(({ upTo }) => line.length <= upTo)?.px ?? SHARE_LINE_MIN_FONT_PX;

const cardOf = ({ question, line }: ShareImageInput, { background, mark }: ShareAssets): ShareNode =>
  node('div', { display: 'flex', width: SHARE_IMAGE_WIDTH, height: SHARE_IMAGE_HEIGHT, backgroundColor: '#000000' }, [
    image(background, SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT, { position: 'absolute', left: 0, top: 0 }),
    node(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        position: 'absolute',
        left: 310,
        top: 130,
        width: 580,
        borderRadius: 18,
        overflow: 'hidden',
        border: '1px solid rgba(255, 255, 255, 0.08)',
      },
      [
        node(
          'div',
          {
            display: 'flex',
            gap: 8,
            padding: '16px 24px',
            backgroundColor: '#2b2842',
            fontFamily: 'Barlow',
            fontWeight: 600,
            fontSize: 17,
            lineHeight: 1.35,
            color: '#ece9f5',
          },
          [
            node('div', { display: 'flex', flexShrink: 0, color: '#8f8ca3' }, 'Q:'),
            node('div', { display: 'block', lineClamp: SHARE_QUESTION_MAX_LINES }, question),
          ],
        ),
        node(
          'div',
          { display: 'flex', flexDirection: 'column', gap: 26, padding: '26px 26px 20px', backgroundColor: '#1a1925' },
          [
            node(
              'div',
              {
                display: 'block',
                maxWidth: 480,
                fontFamily: 'Apfel Grotezk',
                fontSize: lineFontPx(line),
                lineHeight: 1.22,
                color: '#ffffff',
                lineClamp: SHARE_LINE_MAX_LINES,
              },
              line,
            ),
            node('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
              node('div', { display: 'flex', alignItems: 'center', gap: 9 }, [
                image(mark, 24, 21),
                node(
                  'div',
                  { fontFamily: 'Barlow', fontWeight: 600, fontSize: 15, color: '#ffffff' },
                  'Verified by GTP',
                ),
              ]),
              node(
                'div',
                { fontFamily: 'Barlow', fontWeight: 500, fontSize: 13, color: '#8f8ca3' },
                new URL(WEB_ORIGIN).host,
              ),
            ]),
          ],
        ),
      ],
    ),
  ]);

const firstSentence = (text: string): string => (sentencesOf(text)[0] ?? text).trim();

export const drawShareImage = async (question: QuestionRecord): Promise<Buffer> => {
  const line =
    question.shareLines?.named ?? firstSentence(withoutRefs(question.artifact?.disclosure.summary ?? '').trim());
  const loaded = await loadedAssets();
  const svg = await satori(cardOf({ question: askerWording(question), line }, loaded), {
    width: SHARE_IMAGE_WIDTH,
    height: SHARE_IMAGE_HEIGHT,
    fonts: loaded.fonts,
  });
  const { pixels, width, height } = await renderAsync(svg);
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  return canvas.encode('jpeg', SHARE_IMAGE_JPEG_QUALITY);
};
