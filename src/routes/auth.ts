import { Router } from 'express';
import { currentSession, issueGoogleNonce, receiveSecurityEvent, signInWithGoogle, signOut } from '@/controllers/auth';

const router = Router();

router.get('/session/nonce', issueGoogleNonce);
router.post('/session/google', signInWithGoogle);
router.get('/session', currentSession);
router.post('/session/sign-out', signOut);
router.post('/session/security-events', receiveSecurityEvent);

export default router;
