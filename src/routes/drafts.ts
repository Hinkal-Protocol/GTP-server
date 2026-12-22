import { Router } from 'express';
import { deleteDraft, detachDraft, listDrafts, saveDraft, uploadDraftFile } from '@/controllers/drafts';
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.get('/drafts', rejectWithoutAccess, listDrafts);
router.post('/drafts/files', rejectWithoutAccess, rejectWithoutUsage, uploadDraftFile);
router.put('/drafts/:draftId', rejectWithoutAccess, saveDraft);
router.delete('/drafts/:draftId', rejectWithoutAccess, deleteDraft);
router.post('/drafts/:draftId/detach', rejectWithoutAccess, detachDraft);

export default router;
