import { HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import { BLOG_ERRORS } from '@/constants';

export const rejectOversizedBlogImage = (
  error: { status?: unknown },
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (error?.status === HttpStatus.PayloadTooLarge)
    res.status(HttpStatus.PayloadTooLarge).json({ error: BLOG_ERRORS.badImage });
  else next(error);
};
