import { requireEnv } from '@/functions/utils';

export const port = requireEnv('PORT');
export const DB_URI = requireEnv('DB_URI');
export const SESSION_SECRET = requireEnv('SESSION_SECRET');
export const EVIDENCE_SECRET = requireEnv('EVIDENCE_SECRET');
export const DATA_ENCRYPTION_KEY = requireEnv('DATA_ENCRYPTION_KEY');
export const ATTESTOR_SIGNING_KEY = requireEnv('ATTESTOR_SIGNING_KEY');
export const BREVO_API_KEY = requireEnv('BREVO_API_KEY');
export const BREVO_WEBHOOK_TOKEN = requireEnv('BREVO_WEBHOOK_TOKEN');
export const ADMIN_JWT_PUBLIC_KEY = requireEnv('ADMIN_JWT_PUBLIC_KEY');
export const STRIPE_SECRET_KEY = requireEnv('STRIPE_SECRET_KEY');
export const STRIPE_WEBHOOK_SECRET = requireEnv('STRIPE_WEBHOOK_SECRET');
export const STRIPE_PORTAL_CONFIGURATION = requireEnv('STRIPE_PORTAL_CONFIGURATION');
export const STRIPE_TEAM_PORTAL_CONFIGURATION = requireEnv('STRIPE_TEAM_PORTAL_CONFIGURATION');
export const TREG_API_KEY = requireEnv('TREG_API_KEY');
