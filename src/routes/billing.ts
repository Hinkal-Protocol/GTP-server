import { Router } from 'express';
import {
  createCheckout,
  deleteBillingCard,
  deletePayAsYouGo,
  getBillingDetails,
  getBillingTesters,
  getCheckoutResult,
  getUsage,
  giveUsage,
  openPortal,
  putBillingTester,
  putPayAsYouGo,
} from '@/controllers/billing';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';
import { rejectUnlessSignedIn } from '@/middlewares/requireSession';

const router = Router();

router.get('/billing/usage', getUsage);
router.post('/billing/checkout', rejectUnlessSignedIn, createCheckout);
router.get('/billing/checkout/:sessionId', rejectUnlessSignedIn, getCheckoutResult);
router.post('/billing/portal', rejectUnlessSignedIn, openPortal);
router.get('/billing/details', rejectUnlessSignedIn, getBillingDetails);
router.delete('/billing/card', rejectUnlessSignedIn, deleteBillingCard);
router.put('/billing/pay-as-you-go', rejectUnlessSignedIn, putPayAsYouGo);
router.delete('/billing/pay-as-you-go', rejectUnlessSignedIn, deletePayAsYouGo);
router.post('/admin/usage-gifts', rejectUnlessAdmin, giveUsage);
router.get('/admin/billing-testers', rejectUnlessAdmin, getBillingTesters);
router.put('/admin/billing-testers', rejectUnlessAdmin, putBillingTester);

export default router;
