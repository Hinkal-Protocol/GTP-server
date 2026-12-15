import { HttpStatus } from '@gtp/shared';
import { Request, Response, Router } from 'express';
import mongoose from 'mongoose';
import { ERROR_MESSAGES, PING_RESPONSE, UNKNOWN_ERROR } from '@/constants';
import { Logger, messageFrom } from '@/functions/utils';

const router = Router();

router.get('/ping', (_req: Request, res: Response) => {
  try {
    res.status(HttpStatus.Ok).send(PING_RESPONSE);
  } catch (error) {
    Logger.error('ping failed:', error);
  }
});

router.get('/health/db', async (_req: Request, res: Response) => {
  try {
    const { db } = mongoose.connection;
    if (!db) throw new Error('no database connection');
    await db.admin().ping();
    res.status(HttpStatus.Ok).send(PING_RESPONSE);
  } catch (error) {
    Logger.error('health check failed:', messageFrom(error, UNKNOWN_ERROR));
    res.status(HttpStatus.ServiceUnavailable).json({ error: ERROR_MESSAGES.unexpected });
  }
});

export default router;
