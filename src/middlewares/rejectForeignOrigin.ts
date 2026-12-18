import { ALLOWED_WEB_ORIGINS, HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import {
  ADMIN_PATH_PREFIX,
  BREVO_WEBHOOK_PATH,
  ERROR_MESSAGES,
  SAFE_HTTP_METHODS,
  SECURITY_EVENTS_PATH,
  STRIPE_WEBHOOK_PATH,
} from '@/constants';

export const rejectForeignOrigin = (req: Request, res: Response, next: NextFunction): void => {
  const allowed =
    SAFE_HTTP_METHODS.includes(req.method) ||
    req.path.startsWith(ADMIN_PATH_PREFIX) ||
    req.path === SECURITY_EVENTS_PATH ||
    req.path === STRIPE_WEBHOOK_PATH ||
    req.path === BREVO_WEBHOOK_PATH ||
    ALLOWED_WEB_ORIGINS.includes(req.get('origin') ?? '');
  if (allowed) next();
  else res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.foreignOrigin });
};
