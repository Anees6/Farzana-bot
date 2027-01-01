import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  getAllowedAdminEmail,
  normalizeEmail,
  verifyAdminToken,
  type AdminTokenPayload,
} from '../lib/admin-crypto.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminSession?: AdminTokenPayload;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.user = await adminAuth.verifyIdToken(token);
      } catch {
        // Treat invalid optional bearer as guest
      }
    }
  }
  next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }

  // First check custom server-signed admin session token
  const adminPayload = verifyAdminToken(token);
  if (adminPayload) {
    req.adminSession = adminPayload;
    next();
    return;
  }

  // Also allow authorized owner/admin signed in with Firebase Auth
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const decodedEmail = decoded.email ? normalizeEmail(decoded.email) : '';
    const allowedAdmin = getAllowedAdminEmail();
    if (decodedEmail && decodedEmail === allowedAdmin) {
      req.user = decoded;
      req.adminSession = {
        email: decodedEmail,
        role: 'super_admin',
        iat: decoded.iat,
        exp: decoded.exp,
      };
      next();
      return;
    }
    res.status(403).json({ error: 'This account does not have administrator access.' });
  } catch {
    res.status(401).json({ error: 'Invalid or expired administrator session.' });
  }
};

export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAdmin(req, res, () => {
    const allowedAdmin = getAllowedAdminEmail();
    const email = req.adminSession?.email ? normalizeEmail(req.adminSession.email) : '';
    if (req.adminSession?.role === 'super_admin' && email === allowedAdmin) {
      next();
      return;
    }
    res.status(403).json({
      error: 'Super Administrator authorization is required for this command.',
    });
  });
};

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = `${options.keyPrefix}:${req.ip || 'unknown'}`;
    const current = rateLimitBuckets.get(key);
    if (!current || current.resetAt <= now) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      if (rateLimitBuckets.size > 5000) {
        for (const [k, v] of rateLimitBuckets) {
          if (v.resetAt <= now) rateLimitBuckets.delete(k);
        }
      }
      next();
      return;
    }
    if (current.count >= options.max) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    current.count += 1;
    next();
  };
}
