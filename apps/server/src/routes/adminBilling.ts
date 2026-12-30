import { Router } from 'express';
import { getAdminBillingOverview, getAdminBillingUser, listAdminBillingUsers } from '@/controllers/adminBilling';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.get('/admin/billing/overview', rejectUnlessAdmin, getAdminBillingOverview);
router.get('/admin/billing/users', rejectUnlessAdmin, listAdminBillingUsers);
router.get('/admin/billing/users/:id', rejectUnlessAdmin, getAdminBillingUser);

export default router;
