import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, WEB_ORIGIN } from '@gtp/shared';
import { Response } from 'express';
import { ROOT_PATH } from '@/constants';

const SECURE = WEB_ORIGIN.startsWith('https://');
const SAME_SITE = DEPLOYMENT_MODE === DEPLOYMENT_MODES.staging ? 'none' : 'lax';

export const setCookie = (res: Response, name: string, value: string, maxAge: number, signed = false): void => {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite: SAME_SITE,
    secure: SECURE,
    maxAge,
    signed,
    path: ROOT_PATH,
  });
};

export const clearCookie = (res: Response, name: string): void => {
  res.clearCookie(name, { httpOnly: true, sameSite: SAME_SITE, secure: SECURE, path: ROOT_PATH });
};
