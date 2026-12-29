import { Router } from 'express';
import { listCharacters, removePicture, setCharacter, uploadPicture } from '@/controllers/characters';

const router = Router();

router.get('/characters', listCharacters);
router.put('/characters', setCharacter);
router.put('/characters/picture', uploadPicture);
router.delete('/characters/picture', removePicture);

export default router;
