import { Request, Response } from 'express';
import {
  EMAIL_CODE_OUTCOME,
  EMAIL_CODE_PATTERN,
  EMAIL_PATTERN,
  type EmailCodeConfirmInput,
  type EmailCodeInput,
  HttpStatus,
  NON_GOOGLE_EMAIL_PATTERN,
} from '@gtp/shared';
import { EMAIL_CODE_ERRORS, ERROR_MESSAGES, MILLISECONDS_PER_SECOND } from '@/constants';
import { undeliverableReason } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { emailCodeCapReached, rejectOverCap } from '@/middlewares/rateLimit';
import { confirmEmailCode, issueEmailCode, verifiedEmailFrom, verifiedEmailToken } from '@/services/auth/email-code';

const emailOf = (body: unknown): string => {
  const { email } = (body ?? {}) as Partial<EmailCodeInput>;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
};

const inSeconds = (ms: number): number => Math.ceil(ms / MILLISECONDS_PER_SECOND);

const CONFIRM_ERRORS = {
  [EMAIL_CODE_OUTCOME.wrong]: EMAIL_CODE_ERRORS.wrong,
  [EMAIL_CODE_OUTCOME.expired]: EMAIL_CODE_ERRORS.expired,
  [EMAIL_CODE_OUTCOME.missing]: EMAIL_CODE_ERRORS.missing,
  [EMAIL_CODE_OUTCOME.locked]: EMAIL_CODE_ERRORS.locked,
} as const;

export const sendEmailCode = async (req: Request, res: Response) => {
  try {
    const email = emailOf(req.body);
    if (!EMAIL_PATTERN.test(email)) {
      return res.status(HttpStatus.BadRequest).json({ error: EMAIL_CODE_ERRORS.badEmail });
    }
    if (NON_GOOGLE_EMAIL_PATTERN.test(email)) {
      return res.status(HttpStatus.BadRequest).json({ error: EMAIL_CODE_ERRORS.unsupportedEmail });
    }
    if (emailCodeCapReached(req)) return rejectOverCap(res, EMAIL_CODE_ERRORS.tooMany);
    const unreachable = await undeliverableReason(email);
    if (unreachable) return res.status(HttpStatus.BadRequest).json({ error: unreachable });

    const issued = await issueEmailCode(email);
    if (!issued.sent) {
      return res
        .status(HttpStatus.TooManyRequests)
        .json({ error: issued.error, retryInSeconds: inSeconds(issued.retryInMs), pending: issued.pending });
    }
    return res.status(HttpStatus.Ok).json({ email, resendInSeconds: inSeconds(issued.resendInMs) });
  } catch (error) {
    Logger.error('sending an email code failed:', error);
    return res.status(HttpStatus.BadGateway).json({ error: EMAIL_CODE_ERRORS.sendFailed });
  }
};

export const confirmEmail = async (req: Request, res: Response) => {
  try {
    const email = emailOf(req.body);
    const { code } = (req.body ?? {}) as Partial<EmailCodeConfirmInput>;
    const typed = typeof code === 'string' ? code.trim() : '';
    if (!EMAIL_PATTERN.test(email)) {
      return res.status(HttpStatus.BadRequest).json({ error: EMAIL_CODE_ERRORS.badEmail });
    }
    if (!EMAIL_CODE_PATTERN.test(typed)) {
      return res.status(HttpStatus.BadRequest).json({ error: EMAIL_CODE_ERRORS.badCode });
    }

    const outcome = await confirmEmailCode(email, typed);
    if (outcome !== EMAIL_CODE_OUTCOME.verified) {
      return res.status(HttpStatus.BadRequest).json({ error: CONFIRM_ERRORS[outcome], code: outcome });
    }
    return res.status(HttpStatus.Ok).json({ email, token: verifiedEmailToken(email) });
  } catch (error) {
    Logger.error('confirming an email code failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const currentVerifiedEmail = (req: Request, res: Response) => {
  try {
    return res.status(HttpStatus.Ok).json({ email: verifiedEmailFrom(req) });
  } catch (error) {
    Logger.error('reading the verified email failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
