import { Router } from 'express';
import { listSavedQuestions, setSavedQuestion } from '@/controllers/savedQuestions';

const router = Router();

router.get('/saved-questions', listSavedQuestions);
router.put('/saved-questions', setSavedQuestion);

export default router;
