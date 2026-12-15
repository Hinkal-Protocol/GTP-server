import { Router } from 'express';
import { acceptInvite, acceptOwnRequest } from '@/controllers/invites';

const router = Router();

router.post('/invites/accept', acceptInvite);
router.post('/requests/:requestId/accept', acceptOwnRequest);

export default router;
