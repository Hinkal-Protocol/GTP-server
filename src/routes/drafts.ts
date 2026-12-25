import { Router } from 'express';
import { deleteDraft, detachDraft, listDrafts, saveDraft, uploadDraftFile } from '@/controllers/drafts';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.get('/drafts', listDrafts);
router.post('/drafts/files', rejectWithoutUsage, uploadDraftFile);
router.put('/drafts/:draftId', saveDraft);
router.delete('/drafts/:draftId', deleteDraft);
router.post('/drafts/:draftId/detach', detachDraft);

export default router;
