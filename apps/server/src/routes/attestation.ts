import { HttpStatus } from '@gtp/shared';
import { Request, Response, Router } from 'express';
import { Logger } from '@/functions/utils';
import { requestAttestation } from '@/services/tee/attestation';

const router = Router();

router.get('/attestation', async (req: Request, res: Response) => {
  const { nonce } = req.query;
  if (typeof nonce !== 'string') {
    res.sendStatus(HttpStatus.BadRequest);
    return;
  }

  try {
    res.type('application/jwt').send(await requestAttestation(nonce));
  } catch (error) {
    Logger.error('attestation failed:', error);
    res.sendStatus(HttpStatus.ServiceUnavailable);
  }
});

export default router;
