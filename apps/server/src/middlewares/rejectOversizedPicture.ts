import { HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import { CHARACTER_ERRORS } from '@/constants';

export const rejectOversizedPicture = (
  error: { status?: unknown },
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (error?.status === HttpStatus.PayloadTooLarge)
    res.status(HttpStatus.PayloadTooLarge).json({ error: CHARACTER_ERRORS.badPicture });
  else next(error);
};
