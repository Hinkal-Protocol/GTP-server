import { Router } from 'express';
import { listCharacters, removePicture, setCharacter, uploadPicture } from '@/controllers/characters';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.get('/characters', rejectWithoutAccess, listCharacters);
router.put('/characters', rejectWithoutAccess, setCharacter);
router.put('/characters/picture', rejectWithoutAccess, uploadPicture);
router.delete('/characters/picture', rejectWithoutAccess, removePicture);

export default router;
