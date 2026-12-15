import { createRemoteJWKSet, jwtVerify } from 'jose';
import { type HydratedDocument, trusted } from 'mongoose';
import { GOOGLE_CLIENT_ID } from '@gtp/shared';
import {
  GOOGLE_ISSUERS,
  GOOGLE_JWKS_URL,
  GOOGLE_SECURITY_EVENT_ISSUERS,
  GOOGLE_SESSION_ENDING_EVENTS,
  INVITE_ACCOUNT_PREFIX,
  MILLISECONDS_PER_SECOND,
  SESSION_MAX_AGE_MS,
} from '@/constants';
import { AccountModel } from '@/models';
import type { AccountDocument } from '@/types';

const googleKeys = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));

interface GoogleIdentity {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

// Signing in only proves who someone is. The browser sends Google's signed ID token; no access or refresh token ever reaches the server.
const verifyCredential = async (credential: string, nonce: string): Promise<GoogleIdentity> => {
  const { payload } = await jwtVerify(credential, googleKeys, { issuer: GOOGLE_ISSUERS, audience: GOOGLE_CLIENT_ID });

  if (!nonce || payload.nonce !== nonce) throw new Error('Google sign-in was not started in this browser');
  if (!payload.sub || typeof payload.email !== 'string' || payload.email_verified !== true) {
    throw new Error('Google did not return a verified account');
  }

  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
};

export const accountForSignIn = async (
  credential: string,
  nonce: string,
): Promise<HydratedDocument<AccountDocument>> => {
  const identity = await verifyCredential(credential, nonce);

  const account =
    (await AccountModel.findOne({ $or: [{ googleSub: identity.sub }, { linkedGoogleSub: identity.sub }] })) ??
    (await AccountModel.findOne({
      email: identity.email,
      googleSub: trusted({ $regex: `^${INVITE_ACCOUNT_PREFIX}` }),
      linkedGoogleSub: null,
    })) ??
    new AccountModel({ googleSub: identity.sub, email: identity.email });

  if (account.googleSub !== identity.sub) account.linkedGoogleSub = identity.sub;
  account.email = identity.email;
  account.displayName = identity.name ?? account.displayName;
  account.avatarUrl = identity.picture ?? account.avatarUrl;

  return account;
};

// The signed cookie holds "googleSub:issuedAt", which proves who the user is
// without any server-side session record.
export const sessionCookieValue = (googleSub: string): string => `${googleSub}:${Date.now()}`;

export const sessionFor = async (cookie: unknown): Promise<HydratedDocument<AccountDocument> | null> => {
  if (typeof cookie !== 'string') return null;

  const [googleSub, issuedAt] = cookie.split(':');
  if (!googleSub || !(Date.now() - Number(issuedAt) <= SESSION_MAX_AGE_MS)) return null;

  const account = await AccountModel.findOne({ googleSub });
  if (account?.signedOutAt && Number(issuedAt) <= account.signedOutAt.getTime()) return null;
  return account;
};

// $max keeps the latest sign-out, so an older or redelivered event never signs out a session started after it.
export const endSessions = async (googleSub: string, at: Date = new Date()): Promise<void> => {
  await AccountModel.updateOne({ $or: [{ googleSub }, { linkedGoogleSub: googleSub }] }, { $max: { signedOutAt: at } });
};

export const securityEventSubjects = async (token: string): Promise<{ subjects: string[]; issuedAt: Date }> => {
  const { payload } = await jwtVerify(token, googleKeys, {
    issuer: GOOGLE_SECURITY_EVENT_ISSUERS,
    audience: GOOGLE_CLIENT_ID,
    algorithms: ['RS256'],
  });
  if (typeof payload.iat !== 'number') throw new Error('Security event has no issue time');

  const events = (payload.events ?? {}) as Record<string, { subject?: { sub?: unknown } } | undefined>;
  const subjects = GOOGLE_SESSION_ENDING_EVENTS.map((type) => events[type]?.subject?.sub).filter(
    (sub): sub is string => typeof sub === 'string' && Boolean(sub),
  );
  return { subjects, issuedAt: new Date(payload.iat * MILLISECONDS_PER_SECOND) };
};
