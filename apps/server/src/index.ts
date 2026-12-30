import 'dotenv/config';
import {
  ALLOWED_WEB_ORIGINS,
  BLOG_IMAGE_TYPES,
  DEPLOYMENT_MODE,
  HttpStatus,
  PROFILE_PICTURE_MAX_BYTES,
  PROFILE_PICTURE_TYPES,
} from '@gtp/shared';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { json, type NextFunction, raw, type Request, type Response, text } from 'express';
import mongoose from 'mongoose';
import {
  ADMIN_PANEL_ORIGINS,
  ANALYZE_BODY_LIMIT,
  BASE_URL,
  BLOG_IMAGE_BODY_LIMIT,
  BREVO_WEBHOOK_PATH,
  CORS_PREFLIGHT_MAX_AGE_SECONDS,
  DB_URI,
  ERROR_MESSAGES,
  EVIDENCE_SELECTION_BODY_LIMIT,
  HSTS_HEADER,
  INIT_FAILED,
  IS_TEE,
  JSON_BODY_LIMIT,
  MONGO_CONNECTION_OPTIONS,
  MONGO_UNREACHABLE_HINT,
  MONGO_UNREACHABLE_PATTERN,
  port,
  PROOF_CHUNK_BODY_LIMIT,
  REQUEST_FILES_BODY_LIMIT,
  SECURITY_EVENT_BODY_LIMIT,
  SECURITY_EVENTS_PATH,
  SERVER_LISTENING,
  SESSION_SECRET,
  STRIPE_WEBHOOK_PATH,
  TEE_KEEP_ALIVE_TIMEOUT_MS,
  UNDERSTAND_BODY_LIMIT,
  UNKNOWN_ERROR,
} from '@/constants';
import { stripeWebhook } from '@/controllers/billing';
import { brevoEvents } from '@/controllers/mailEvents';
import { loadRoutes } from '@/loaders/routeLoader';
import { attachAttestor } from '@/services/attestor';
import { rejectForeignOrigin } from '@/middlewares/rejectForeignOrigin';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { rejectUnlessSignedIn } from '@/middlewares/requireSession';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';
import { rejectOversizedBlogImage } from '@/middlewares/rejectOversizedBlogImage';
import { rejectOversizedPicture } from '@/middlewares/rejectOversizedPicture';
import { Logger, messageFrom } from '@/functions/utils';
import { trackGeminiCaller } from '@/services/usage/gemini-usage';

const app = express();
app.set('trust proxy', 2);
app.disable('x-powered-by');
// The API only returns JSON, so nothing may load from, run in or frame its responses.
app.use((_req, res, next) => {
  res.setHeader('Strict-Transport-Security', HSTS_HEADER);
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  // Responses carry user data, so browsers and proxies must not keep a copy
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(`${BASE_URL.replace(/\/$/, '')}/admin`, cors({ origin: ADMIN_PANEL_ORIGINS }));
app.use(cors({ origin: [...ALLOWED_WEB_ORIGINS], credentials: true, maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS }));
app.use(cookieParser(SESSION_SECRET));
app.use(rejectForeignOrigin);
app.use((_req, res, next) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
// Proofs arrive in large chunks, a check carries the evidence sealed from them, and the Gmail and Granola steps send up
// to a thousand message headers or two hundred meeting overviews. They are read first, with their own limits and only
// for signed-in users; the ordinary parsers below skip a body that has already been read.
app.post(
  `${BASE_URL.replace(/\/$/, '')}/requests/:requestId/questions/:questionId/proofs`,
  rejectUnlessSignedIn,
  json({ limit: PROOF_CHUNK_BODY_LIMIT }),
);
app.post(
  `${BASE_URL.replace(/\/$/, '')}/requests/:requestId/questions/:questionId/check`,
  rejectUnlessSignedIn,
  json({ limit: ANALYZE_BODY_LIMIT }),
);
app.post(
  `${BASE_URL.replace(/\/$/, '')}/requests/:requestId/questions/:questionId/evidence/:source/:step`,
  rejectUnlessSignedIn,
  json({ limit: EVIDENCE_SELECTION_BODY_LIMIT }),
);
app.post(
  `${BASE_URL.replace(/\/$/, '')}/questions/understand`,
  rejectOverQuestionCap,
  json({ limit: UNDERSTAND_BODY_LIMIT }),
);
app.post(
  [
    `${BASE_URL.replace(/\/$/, '')}/requests`,
    `${BASE_URL.replace(/\/$/, '')}/requests/many`,
    `${BASE_URL.replace(/\/$/, '')}/requests/:requestId/questions`,
    `${BASE_URL.replace(/\/$/, '')}/drafts/files`,
  ],
  json({ limit: REQUEST_FILES_BODY_LIMIT }),
);
app.post(
  `${BASE_URL.replace(/\/$/, '')}/admin/blog/images`,
  rejectUnlessAdmin,
  raw({ type: BLOG_IMAGE_TYPES, limit: BLOG_IMAGE_BODY_LIMIT }),
  rejectOversizedBlogImage,
);
app.put(
  [`${BASE_URL.replace(/\/$/, '')}/characters/picture`, `${BASE_URL.replace(/\/$/, '')}/teams/:teamId/picture`],
  rejectUnlessSignedIn,
  raw({ type: PROFILE_PICTURE_TYPES, limit: PROFILE_PICTURE_MAX_BYTES }),
  rejectOversizedPicture,
);
app.post(SECURITY_EVENTS_PATH, text({ type: () => true, limit: SECURITY_EVENT_BODY_LIMIT }));
app.post(STRIPE_WEBHOOK_PATH, raw({ type: 'application/json' }), stripeWebhook);
app.post(BREVO_WEBHOOK_PATH, json({ limit: JSON_BODY_LIMIT }), brevoEvents);
app.use(json({ limit: JSON_BODY_LIMIT }));
// After the body parsers, whose stream callbacks would drop the scope
app.use(trackGeminiCaller);

loadRoutes(app);

// JSON instead of Express's HTML error pages; body parser errors carry their own 4xx status.
app.use((_req: Request, res: Response) => {
  res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.notFound });
});
app.use((error: { status?: unknown }, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const given = Number(error?.status);
  const status = given >= HttpStatus.BadRequest && given < 600 ? given : HttpStatus.ServerError;
  if (status >= HttpStatus.ServerError) Logger.error('unhandled request error:', messageFrom(error, UNKNOWN_ERROR));
  res.status(status).json({ error: ERROR_MESSAGES.unexpected });
});

const startServer = async () => {
  try {
    mongoose.set('strictQuery', true);
    mongoose.set('sanitizeFilter', true);
    mongoose.set('toJSON', { getters: true, virtuals: false });
    await mongoose.connect(DB_URI, MONGO_CONNECTION_OPTIONS);

    const server = app.listen(port, () => {
      Logger.log(SERVER_LISTENING, port, 'DEPLOYMENT_MODE:', DEPLOYMENT_MODE);
    });
    if (IS_TEE) server.keepAliveTimeout = TEE_KEEP_ALIVE_TIMEOUT_MS;
    attachAttestor(server);
  } catch (error) {
    Logger.error(INIT_FAILED, messageFrom(error, UNKNOWN_ERROR));

    if (MONGO_UNREACHABLE_PATTERN.test(messageFrom(error, ''))) {
      Logger.error(MONGO_UNREACHABLE_HINT);
    }

    process.exit(1);
  }
};

startServer();
