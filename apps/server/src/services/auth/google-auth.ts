import { createRemoteJWKSet, jwtVerify } from 'jose';
import { type HydratedDocument, trusted } from 'mongoose';
import { DEPLOYMENT_MODE, GOOGLE_CLIENT_ID, MAX_SIGNED_IN_ACCOUNTS } from '@gtp/shared';
import {
  GOOGLE_ISSUERS,
  GOOGLE_JWKS_URL,
  GOOGLE_SECURITY_EVENT_ISSUERS,
  GOOGLE_SESSION_ENDING_EVENTS,
  INVITE_ACCOUNT_PREFIX,
  MILLISECONDS_PER_SECOND,
  SESSION_COOKIE_MAX_AGE_MS,
  SESSION_ENTRY_SEPARATOR,
  SESSION_MAX_AGE_MS,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { AccountModel } from '@/models';
import type { AccountDocument, SessionAccount, SessionEntry } from '@/types';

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
      emailHash: lookupHash(identity.email),
      googleSub: trusted({ $regex: `^${INVITE_ACCOUNT_PREFIX}` }),
      linkedGoogleSub: null,
    })) ??
    new AccountModel({ googleSub: identity.sub, email: identity.email });

  if (account.googleSub !== identity.sub) account.linkedGoogleSub = identity.sub;
  account.email = identity.email;
  account.emailHash = lookupHash(identity.email);
  account.displayName = identity.name ?? account.displayName;
  account.avatarUrl = identity.picture ?? account.avatarUrl;
  if (!account.deployments.includes(DEPLOYMENT_MODE)) account.deployments.push(DEPLOYMENT_MODE);

  return account;
};

// The signed cookie holds one "googleSub:issuedAt" entry per signed-in account, which proves who the user is
// without any server-side session record.
export const sessionEntry = (googleSub: string): SessionEntry => ({ googleSub, issuedAt: Date.now() });

export const sessionCookieValue = (entries: SessionEntry[]): string =>
  entries.map(({ googleSub, issuedAt }) => `${googleSub}:${issuedAt}`).join(SESSION_ENTRY_SEPARATOR);

export const sessionEntriesOf = (cookie: unknown): SessionEntry[] => {
  if (typeof cookie !== 'string' || !cookie) return [];
  return cookie
    .split(SESSION_ENTRY_SEPARATOR)
    .map((part) => {
      const [googleSub, issuedAt] = part.split(':');
      return { googleSub, issuedAt: Number(issuedAt) };
    })
    .filter(
      ({ googleSub, issuedAt }) =>
        Boolean(googleSub) && Number.isFinite(issuedAt) && Date.now() - issuedAt <= SESSION_COOKIE_MAX_AGE_MS,
    )
    .slice(0, MAX_SIGNED_IN_ACCOUNTS);
};

const isLive = (entry: SessionEntry, account: Pick<AccountDocument, 'signedOutAt'>): boolean =>
  Date.now() - entry.issuedAt <= SESSION_MAX_AGE_MS &&
  !(account.signedOutAt && entry.issuedAt <= account.signedOutAt.getTime());

export const sessionFor = async (
  entry: SessionEntry | undefined,
): Promise<HydratedDocument<AccountDocument> | null> => {
  if (!entry) return null;
  const account = await AccountModel.findOne({ googleSub: entry.googleSub });
  return account && isLive(entry, account) ? account : null;
};

export const sessionAccountsOf = async (entries: SessionEntry[]): Promise<SessionAccount[]> => {
  if (!entries.length) return [];
  const accounts = await AccountModel.find({ googleSub: trusted({ $in: entries.map(({ googleSub }) => googleSub) }) });
  const bySub = new Map(accounts.map((account) => [account.googleSub, account]));
  return entries.flatMap((entry) => {
    const account = bySub.get(entry.googleSub);
    return account ? [{ entry, account, live: isLive(entry, account) }] : [];
  });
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
