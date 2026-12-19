import { ACCOUNT_HEADER, ACCOUNT_QUERY_PARAM } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';

export const accountFromQuery = (req: Request, _res: Response, next: NextFunction): void => {
  const account = req.query[ACCOUNT_QUERY_PARAM];
  if (!req.get(ACCOUNT_HEADER) && typeof account === 'string' && account) req.headers[ACCOUNT_HEADER] = account;
  next();
};
