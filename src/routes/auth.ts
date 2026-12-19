import { Router } from 'express';
import {
  currentSession,
  issueGoogleNonce,
  listSignedInAccounts,
  receiveSecurityEvent,
  signInWithGoogle,
  signOut,
  signOutAll,
} from '@/controllers/auth';

const router = Router();

router.get('/session/nonce', issueGoogleNonce);
router.post('/session/google', signInWithGoogle);
router.get('/session', currentSession);
router.get('/session/accounts', listSignedInAccounts);
router.post('/session/sign-out', signOut);
router.post('/session/sign-out-all', signOutAll);
router.post('/session/security-events', receiveSecurityEvent);

export default router;
