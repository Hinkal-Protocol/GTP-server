import { Router } from 'express';
import { attachUtmSignIn, createUtmVisit, listUtmSources } from '@/controllers/utm';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.post('/utm/visit', createUtmVisit);
router.post('/utm/sign-in', attachUtmSignIn);
router.get('/admin/utm-sources', rejectUnlessAdmin, listUtmSources);

export default router;
