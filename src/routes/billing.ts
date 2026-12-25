import { Router } from 'express';
import {
  createCheckout,
  deleteBillingCard,
  deletePayAsYouGo,
  deletePlan,
  getBillingDetails,
  getBillingTesters,
  getCheckoutResult,
  getPlanSwitch,
  getUsage,
  giveUsage,
  openPortal,
  postPlanResume,
  postPlanSwitch,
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
router.get('/billing/switch', rejectUnlessSignedIn, getPlanSwitch);
router.post('/billing/switch', rejectUnlessSignedIn, postPlanSwitch);
router.get('/billing/details', rejectUnlessSignedIn, getBillingDetails);
router.delete('/billing/card', rejectUnlessSignedIn, deleteBillingCard);
router.delete('/billing/plan', rejectUnlessSignedIn, deletePlan);
router.post('/billing/plan/resume', rejectUnlessSignedIn, postPlanResume);
router.put('/billing/pay-as-you-go', rejectUnlessSignedIn, putPayAsYouGo);
router.delete('/billing/pay-as-you-go', rejectUnlessSignedIn, deletePayAsYouGo);
router.post('/admin/usage-gifts', rejectUnlessAdmin, giveUsage);
router.get('/admin/billing-testers', rejectUnlessAdmin, getBillingTesters);
router.put('/admin/billing-testers', rejectUnlessAdmin, putBillingTester);

export default router;
