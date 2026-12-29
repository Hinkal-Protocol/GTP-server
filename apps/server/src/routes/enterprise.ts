import { Router } from 'express';
import { requestApiAccess } from '@/controllers/enterprise';
import { rejectOverEnterpriseCap } from '@/middlewares/rateLimit';

const router = Router();

router.post('/enterprise/requests', rejectOverEnterpriseCap, requestApiAccess);

export default router;
