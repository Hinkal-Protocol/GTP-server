import { Router } from 'express';
import {
  createAccessInvite,
  createAdminAccessInvite,
  openAccessInvite,
  redeemAccessInvite,
} from '@/controllers/accessInvites';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.post('/access-invites', rejectWithoutAccess, createAccessInvite);
router.post('/access-invites/open', openAccessInvite);
router.post('/access-invites/redeem', redeemAccessInvite);
router.post('/admin/access-invites', rejectUnlessAdmin, createAdminAccessInvite);

export default router;
