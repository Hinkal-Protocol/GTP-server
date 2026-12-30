import { renderAsync } from '@resvg/resvg-js';
import {
  CHARACTER_AVATAR,
  CHARACTER_FACE,
  CHARACTER_FACE_FEELS,
  CHARACTER_PALETTE,
  CHARACTER_SHAPE_ART,
  type CharacterFacePart,
  characterFaceParts,
  type CharacterLook,
  characterPartRadius,
  characterPartWidth,
  characterPolarPath,
  type CharacterShapePart,
  defaultCharacterLook,
} from '@gtp/shared';
import { profilePictureExists, profilePictureUrl, saveCharacterPicture } from '@/API';
import { CHARACTER_PICTURE_FOLDER, CHARACTER_PICTURE_SIZE } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { AccountModel } from '@/models';

const attributes = (values: Record<string, string | number | undefined>): string =>
  Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('');

const shapePartSvg = (part: CharacterShapePart): string => {
  if (part.circle) return `<circle${attributes({ cx: part.circle[0], cy: part.circle[1], r: part.circle[2] })}/>`;
  if (part.rect) {
    const [x, y, width, height, rx] = part.rect;
    const transform = part.rotate ? `rotate(${part.rotate.join(' ')})` : undefined;
    return `<rect${attributes({ x, y, width, height, rx, transform })}/>`;
  }
  return `<path${attributes({ d: part.polar ? characterPolarPath(part.polar) : part.path })}/>`;
};

const facePartSvg = (part: CharacterFacePart, u: number): string => {
  const fill = part.fill ?? 'none';
  const stroke = part.width ? CHARACTER_FACE.ink : undefined;
  const strokeWidth = part.width ? characterPartWidth(part, u, CHARACTER_AVATAR.minLine) : undefined;
  if (part.circle) {
    const r = characterPartRadius(part.circle, part.width, u, CHARACTER_AVATAR.minLine);
    return `<circle${attributes({ cx: part.circle[0], cy: part.circle[1], r, fill, stroke, 'stroke-width': strokeWidth })}/>`;
  }
  if (part.ellipse) {
    const [cx, cy, rx, ry] = part.ellipse;
    return `<ellipse${attributes({ cx, cy, rx, ry, fill })}/>`;
  }
  return `<path${attributes({ d: part.path, fill, stroke, 'stroke-width': strokeWidth })}/>`;
};

const characterSvg = (look: CharacterLook): string => {
  const shape = CHARACTER_SHAPE_ART[look.shape % CHARACTER_SHAPE_ART.length];
  const colour = CHARACTER_PALETTE[look.colour % CHARACTER_PALETTE.length];
  const face = characterFaceParts(CHARACTER_FACE_FEELS[look.face % CHARACTER_FACE_FEELS.length], CHARACTER_AVATAR.gaze);
  const u = shape.fs * CHARACTER_AVATAR.faceScale;
  const faceGroup = (eye: boolean): string =>
    `<g transform="translate(${shape.fx} ${shape.fy}) scale(${u})">${face
      .filter((part) => Boolean(part.eye) === eye)
      .map((part) => facePartSvg(part, u))
      .join('')}</g>`;
  const ground = colour.ground ? `<rect width="40" height="40" fill="${colour.ground}"/>` : '';
  const body = `<g fill="${colour.fill}">${shape.parts.map(shapePartSvg).join('')}</g>`;
  const faces = `<g stroke-linecap="round" stroke-linejoin="round"><g>${faceGroup(true)}</g>${faceGroup(false)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${ground}<g>${body}${faces}</g></svg>`;
};

const drawCharacterPicture = async (look: CharacterLook): Promise<Buffer> =>
  (await renderAsync(characterSvg(look), { fitTo: { mode: 'width', value: CHARACTER_PICTURE_SIZE } })).asPng();

const characterUploads = new Map<string, Promise<void>>();

const uploadCharacterPicture = async (name: string, look: CharacterLook): Promise<void> => {
  if (await profilePictureExists(name)) return;
  await saveCharacterPicture(name, await drawCharacterPicture(look));
};

const characterPictureOf = async (look: CharacterLook): Promise<string | null> => {
  const name = `${CHARACTER_PICTURE_FOLDER}/${look.shape}-${look.colour}-${look.face}.png`;
  let upload = characterUploads.get(name);
  if (!upload) {
    upload = uploadCharacterPicture(name, look);
    characterUploads.set(name, upload);
    upload.catch(() => characterUploads.delete(name));
  }
  try {
    await upload;
    return profilePictureUrl(name);
  } catch (error) {
    Logger.error('uploading a character picture failed:', error);
    return null;
  }
};

export const accountPictureOf = async (filter: { email: string } | { googleSub: string }): Promise<string | null> => {
  const account = await AccountModel.findOne('email' in filter ? { emailHash: lookupHash(filter.email) } : filter, {
    email: 1,
    picture: 1,
    character: 1,
  });
  if (account?.picture) return profilePictureUrl(account.picture);
  const email = account?.email ?? ('email' in filter ? filter.email : '');
  return email ? characterPictureOf(account?.character ?? defaultCharacterLook(email)) : null;
};
