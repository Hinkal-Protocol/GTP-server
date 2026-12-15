import { Router } from 'express';
import { listSavedQuestions, setSavedQuestion } from '@/controllers/savedQuestions';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.get('/saved-questions', rejectWithoutAccess, listSavedQuestions);
router.put('/saved-questions', rejectWithoutAccess, setSavedQuestion);

export default router;
