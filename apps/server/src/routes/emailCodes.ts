import { Router } from 'express';
import { confirmEmail, currentVerifiedEmail, sendEmailCode } from '@/controllers/emailCodes';

const router = Router();

router.get('/email-verification', currentVerifiedEmail);
router.post('/email-verification', sendEmailCode);
router.post('/email-verification/confirm', confirmEmail);

export default router;
