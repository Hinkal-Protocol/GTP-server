import { HttpStatus } from '@gtp/shared';
import { createPublicKey } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { jwtVerify } from 'jose';
import {
  ACCESS_ERRORS,
  ADMIN_JWT_ALGORITHM,
  ADMIN_JWT_AUDIENCE,
  ADMIN_JWT_ISSUER,
  ADMIN_JWT_MAX_AGE,
  ADMIN_JWT_PUBLIC_KEY,
  ADMIN_JWT_REQUIRED_CLAIMS,
  ADMIN_ROLE,
  BEARER_PREFIX,
} from '@/constants';

// Only the data server holds the private key, so a leak here cannot mint admin tokens
const adminKey = createPublicKey({ key: Buffer.from(ADMIN_JWT_PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });

const isAdminSession = async (authorization: string | undefined): Promise<boolean> => {
  if (!authorization?.startsWith(BEARER_PREFIX)) return false;
  try {
    const { payload } = await jwtVerify(authorization.slice(BEARER_PREFIX.length), adminKey, {
      algorithms: [ADMIN_JWT_ALGORITHM],
      issuer: ADMIN_JWT_ISSUER,
      audience: ADMIN_JWT_AUDIENCE,
      requiredClaims: ADMIN_JWT_REQUIRED_CLAIMS,
      maxTokenAge: ADMIN_JWT_MAX_AGE,
    });
    return payload.role === ADMIN_ROLE;
  } catch {
    return false;
  }
};

export const rejectUnlessAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (await isAdminSession(req.get('authorization'))) next();
  else res.status(HttpStatus.Unauthorized).json({ error: ACCESS_ERRORS.adminSessionInvalid });
};
