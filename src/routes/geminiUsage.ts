import { Router } from 'express';
import { listGeminiUsage } from '@/controllers/geminiUsage';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.get('/admin/gemini-usage', rejectUnlessAdmin, listGeminiUsage);

export default router;
