import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { EMAIL_CODE_LENGTH, EMAIL_CODE_OUTCOME, VERIFIED_EMAIL_HEADER } from '@gtp/shared';
import type { Request } from 'express';
import { trusted } from 'mongoose';
import {
  EMAIL_CODE_ERRORS,
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_SEND_LIMIT,
  EMAIL_CODE_SEND_WINDOW_MS,
  EMAIL_CODE_TTL_MS,
  MILLISECONDS_PER_MINUTE,
  SESSION_SECRET,
  VERIFIED_EMAIL_MAX_AGE_MS,
  VERIFIED_EMAIL_SEPARATOR,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { sendEmail } from '@/functions/mail';
import { EmailCodeModel } from '@/models';
import type { EmailCodeIssue, EmailCodeOutcome } from '@/types';

const hashCode = (email: string, code: string): string =>
  createHmac('sha256', SESSION_SECRET).update(`${email}:${code}`).digest('hex');

const sameHash = (a: string, b: string): boolean =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const TOKEN_PURPOSE = 'gtp-verified-email';

const tokenSignatureOf = (value: string): string =>
  createHmac('sha256', SESSION_SECRET).update(`${TOKEN_PURPOSE}.${value}`).digest('base64url');

const newCode = (): string =>
  randomInt(0, 10 ** EMAIL_CODE_LENGTH)
    .toString()
    .padStart(EMAIL_CODE_LENGTH, '0');

const sendCodeEmail = (email: string, code: string): Promise<string> =>
  sendEmail(email, `${code} is your GTP code`, {
    preheader: `It works for the next ${EMAIL_CODE_TTL_MS / MILLISECONDS_PER_MINUTE} minutes.`,
    title: 'Your confirmation code',
    paragraphs: ['Enter it on GTP to confirm this is your email.'],
    code,
    note: `Works for ${EMAIL_CODE_TTL_MS / MILLISECONDS_PER_MINUTE} minutes. Didn’t ask for it? Ignore this email.`,
  });

export const issueEmailCode = async (email: string): Promise<EmailCodeIssue> => {
  const now = Date.now();
  const emailHash = lookupHash(email);
  const found = await EmailCodeModel.findOne({ emailHash });
  const pending = Boolean(found?.codeHash && found.expiresAt.getTime() > now);

  const cooldownLeft = found ? found.lastSentAt.getTime() + EMAIL_CODE_RESEND_MS - now : 0;
  if (cooldownLeft > 0) return { sent: false, retryInMs: cooldownLeft, pending, error: EMAIL_CODE_ERRORS.cooldown };

  const windowLeft = found ? found.windowStartedAt.getTime() + EMAIL_CODE_SEND_WINDOW_MS - now : 0;
  const freshWindow = windowLeft <= 0;
  if (!freshWindow && (found?.sends ?? 0) >= EMAIL_CODE_SEND_LIMIT) {
    return { sent: false, retryInMs: windowLeft, pending, error: EMAIL_CODE_ERRORS.tooMany };
  }

  const code = newCode();
  const windowStartedAt = freshWindow || !found ? new Date(now) : found.windowStartedAt;
  await EmailCodeModel.updateOne(
    { emailHash },
    {
      $set: {
        email,
        codeHash: hashCode(email, code),
        expiresAt: new Date(now + EMAIL_CODE_TTL_MS),
        attempts: 0,
        lastSentAt: new Date(now),
        sends: freshWindow || !found ? 1 : found.sends + 1,
        windowStartedAt,
        purgeAt: new Date(Math.max(now + EMAIL_CODE_TTL_MS, windowStartedAt.getTime() + EMAIL_CODE_SEND_WINDOW_MS)),
      },
    },
    { upsert: true },
  );

  try {
    await sendCodeEmail(email, code);
  } catch (error) {
    // A code that never left must not hold the resend cooldown.
    await EmailCodeModel.updateOne({ emailHash }, { $set: { codeHash: '', lastSentAt: new Date(0) } });
    throw error;
  }
  return { sent: true, resendInMs: EMAIL_CODE_RESEND_MS };
};

export const confirmEmailCode = async (email: string, code: string): Promise<EmailCodeOutcome> => {
  const now = new Date();
  const emailHash = lookupHash(email);
  // Counting the try before comparing keeps parallel guesses inside the attempt limit.
  const found = await EmailCodeModel.findOneAndUpdate(
    {
      emailHash,
      codeHash: trusted({ $ne: '' }),
      expiresAt: trusted({ $gt: now }),
      attempts: trusted({ $lt: EMAIL_CODE_MAX_ATTEMPTS }),
    },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (!found) {
    const stale = await EmailCodeModel.findOne({ emailHash });
    if (!stale?.codeHash) return EMAIL_CODE_OUTCOME.missing;
    return stale.expiresAt > now ? EMAIL_CODE_OUTCOME.locked : EMAIL_CODE_OUTCOME.expired;
  }

  if (sameHash(hashCode(email, code), found.codeHash)) {
    await EmailCodeModel.updateOne({ emailHash }, { $set: { codeHash: '' } });
    return EMAIL_CODE_OUTCOME.verified;
  }
  return found.attempts >= EMAIL_CODE_MAX_ATTEMPTS ? EMAIL_CODE_OUTCOME.locked : EMAIL_CODE_OUTCOME.wrong;
};

export const verifiedEmailToken = (email: string): string => {
  const value = Buffer.from([email, Date.now() + VERIFIED_EMAIL_MAX_AGE_MS].join(VERIFIED_EMAIL_SEPARATOR)).toString(
    'base64url',
  );
  return `${value}.${tokenSignatureOf(value)}`;
};

export const verifiedEmailFrom = (req: Request): string | null => {
  const [value = '', signature = ''] = (req.get(VERIFIED_EMAIL_HEADER) ?? '').split('.');
  const expected = Buffer.from(tokenSignatureOf(value));
  const offered = Buffer.from(signature);
  if (!value || expected.length !== offered.length || !timingSafeEqual(expected, offered)) return null;
  const decoded = Buffer.from(value, 'base64url').toString();
  const at = decoded.lastIndexOf(VERIFIED_EMAIL_SEPARATOR);
  const expiresAt = Number(decoded.slice(at + 1));
  return at > 0 && expiresAt > Date.now() ? decoded.slice(0, at) : null;
};
