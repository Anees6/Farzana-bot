import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { and, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { phoneOtpCooldowns } from '../db/schema.ts';
import { extractClientIp } from '../lib/moderation.ts';

const phoneAuthRouter = Router();

export const PHONE_OTP_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const RELEASE_SECRET =
  process.env['OTP_RELEASE_SECRET'] || crypto.randomBytes(32).toString('hex');

const E164_PHONE_RE = /^\+[1-9]\d{6,14}$/;

const reserveSchema = z.object({
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s()-]/g, ''))
    .refine((v) => E164_PHONE_RE.test(v), 'Enter a valid phone number with country code.'),
});

const releaseSchema = z.object({
  reservationToken: z.string().min(20).max(500),
});

function hashOtpKey(kind: 'phone' | 'ip' | 'device', raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (kind === 'ip') {
    if (cleaned.toLowerCase() === 'unknown') return null;
    const normalized = cleaned.replace(/^::ffff:/i, '').toLowerCase().slice(0, 80);
    return crypto
      .createHash('sha256')
      .update(`farzana_phone_otp_v1:ip:${normalized}`)
      .digest('hex')
      .slice(0, 32);
  }
  if (kind === 'device') {
    const safeDevice = cleaned.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    if (safeDevice.length < 6) return null;
    return crypto
      .createHash('sha256')
      .update(`farzana_phone_otp_v1:device:${safeDevice}`)
      .digest('hex')
      .slice(0, 32);
  }
  const safePhone = cleaned.replace(/[^\d+]/g, '').slice(0, 20);
  if (!E164_PHONE_RE.test(safePhone)) return null;
  return crypto
    .createHash('sha256')
    .update(`farzana_phone_otp_v1:phone:${safePhone}`)
    .digest('hex')
    .slice(0, 32);
}

function extractDeviceId(req: Request): string | null {
  const raw =
    (typeof req.headers['x-device-session-key'] === 'string' && req.headers['x-device-session-key']) ||
    (typeof req.headers['x-device-id'] === 'string' && req.headers['x-device-id']) ||
    (typeof req.query['deviceId'] === 'string' && req.query['deviceId']) ||
    '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length >= 6 ? cleaned : null;
}

function signReleaseToken(payload: { keys: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }>; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', RELEASE_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyReleaseToken(token: string): { keys: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }>; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', RELEASE_SECRET).update(encoded).digest('base64url');
  if (expected.length !== sig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      keys?: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }>;
      exp?: number;
    };
    if (!decoded.exp || decoded.exp < Date.now() || !Array.isArray(decoded.keys)) return null;
    return { keys: decoded.keys, exp: decoded.exp };
  } catch {
    return null;
  }
}

async function checkActiveCooldown(keys: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }>) {
  if (keys.length === 0) {
    return { allowed: true, nextAllowedAt: null as string | null, remainingSeconds: 0 };
  }
  const nowMs = Date.now();
  const clauses = keys.map((k) =>
    and(eq(phoneOtpCooldowns.keyType, k.keyType), eq(phoneOtpCooldowns.keyHash, k.keyHash)),
  );
  const rows = await db
    .select({ nextAllowedAt: phoneOtpCooldowns.nextAllowedAt })
    .from(phoneOtpCooldowns)
    .where(clauses.length === 1 ? clauses[0]! : or(...clauses));

  let latestBlockedMs = 0;
  for (const r of rows) {
    const ms = new Date(r.nextAllowedAt).getTime();
    if (ms > nowMs && ms > latestBlockedMs) {
      latestBlockedMs = ms;
    }
  }
  if (latestBlockedMs > nowMs) {
    return {
      allowed: false,
      nextAllowedAt: new Date(latestBlockedMs).toISOString(),
      remainingSeconds: Math.max(1, Math.ceil((latestBlockedMs - nowMs) / 1000)),
    };
  }
  return { allowed: true, nextAllowedAt: null as string | null, remainingSeconds: 0 };
}

phoneAuthRouter.get('/auth/phone-otp/status', async (req: Request, res: Response) => {
  try {
    const rawPhone = typeof req.query['phone'] === 'string' ? req.query['phone'] : '';
    const phoneHash = hashOtpKey('phone', rawPhone);
    const ipHash = hashOtpKey('ip', extractClientIp(req));
    const deviceHash = hashOtpKey('device', extractDeviceId(req));

    const keys: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }> = [];
    if (phoneHash) keys.push({ keyType: 'phone', keyHash: phoneHash });
    if (ipHash) keys.push({ keyType: 'ip', keyHash: ipHash });
    if (deviceHash) keys.push({ keyType: 'device', keyHash: deviceHash });

    const status = await checkActiveCooldown(keys);
    res.json({
      ...status,
      cooldownHours: 24,
    });
  } catch (err) {
    console.error('GET /api/auth/phone-otp/status error:', err);
    res.status(500).json({ error: 'Unable to check OTP cooldown status.' });
  }
});

phoneAuthRouter.post('/auth/phone-otp/reserve', async (req: Request, res: Response) => {
  const parsed = reserveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'കൃത്യമായ ഫോൺ നമ്പർ നൽകുക (ഉദാ: +91 9876543210).',
    });
    return;
  }

  try {
    const phoneHash = hashOtpKey('phone', parsed.data.phone);
    const ipHash = hashOtpKey('ip', extractClientIp(req));
    const deviceHash = hashOtpKey('device', extractDeviceId(req));

    const keys: Array<{ keyType: 'phone' | 'ip' | 'device'; keyHash: string }> = [];
    if (phoneHash) keys.push({ keyType: 'phone', keyHash: phoneHash });
    if (ipHash) keys.push({ keyType: 'ip', keyHash: ipHash });
    if (deviceHash) keys.push({ keyType: 'device', keyHash: deviceHash });

    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const nowMs = now.getTime();
      const clauses = keys.map((k) =>
        and(eq(phoneOtpCooldowns.keyType, k.keyType), eq(phoneOtpCooldowns.keyHash, k.keyHash)),
      );
      const existing = await tx
        .select({
          nextAllowedAt: phoneOtpCooldowns.nextAllowedAt,
        })
        .from(phoneOtpCooldowns)
        .where(clauses.length === 1 ? clauses[0]! : or(...clauses));

      let latestBlockedMs = 0;
      for (const r of existing) {
        const ms = new Date(r.nextAllowedAt).getTime();
        if (ms > nowMs && ms > latestBlockedMs) {
          latestBlockedMs = ms;
        }
      }

      if (latestBlockedMs > nowMs) {
        return {
          allowed: false as const,
          nextAllowedAt: new Date(latestBlockedMs).toISOString(),
          remainingSeconds: Math.max(1, Math.ceil((latestBlockedMs - nowMs) / 1000)),
        };
      }

      const nextAllowedAt = new Date(nowMs + PHONE_OTP_COOLDOWN_MS);
      for (const k of keys) {
        await tx
          .insert(phoneOtpCooldowns)
          .values({
            keyType: k.keyType,
            keyHash: k.keyHash,
            requestCount: 1,
            lastRequestedAt: now,
            nextAllowedAt,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [phoneOtpCooldowns.keyType, phoneOtpCooldowns.keyHash],
            set: {
              requestCount: sql`${phoneOtpCooldowns.requestCount} + 1`,
              lastRequestedAt: now,
              nextAllowedAt,
              updatedAt: now,
            },
          });
      }

      return {
        allowed: true as const,
        nextAllowedAt: nextAllowedAt.toISOString(),
        remainingSeconds: Math.round(PHONE_OTP_COOLDOWN_MS / 1000),
      };
    });

    if (!result.allowed) {
      res.status(429).json({
        error:
          '24 മണിക്കൂറിനുള്ളിൽ ഒരാൾക്ക് ഒരു തവണ മാത്രമേ OTP അഭ്യർത്ഥിക്കാൻ കഴിയൂ. താഴെയുള്ള സമയം കഴിഞ്ഞാൽ വീണ്ടും ശ്രമിക്കുക.',
        code: 'OTP_COOLDOWN_ACTIVE',
        nextAllowedAt: result.nextAllowedAt,
        remainingSeconds: result.remainingSeconds,
      });
      return;
    }

    const reservationToken = signReleaseToken({
      keys,
      exp: Date.now() + 2 * 60 * 1000, // Only rollback-able within 2 minutes if Firebase send fails
    });

    res.json({
      allowed: true,
      nextAllowedAt: result.nextAllowedAt,
      remainingSeconds: result.remainingSeconds,
      reservationToken,
    });
  } catch (err) {
    console.error('POST /api/auth/phone-otp/reserve error:', err);
    res.status(500).json({ error: 'Unable to validate OTP request limit.' });
  }
});

// Rollback reservation strictly if Firebase rejected the send immediately (e.g., invalid number / setup pending)
phoneAuthRouter.post('/auth/phone-otp/release', async (req: Request, res: Response) => {
  const parsed = releaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid release request.' });
    return;
  }
  const verified = verifyReleaseToken(parsed.data.reservationToken);
  if (!verified) {
    res.status(400).json({ error: 'Expired or invalid reservation token.' });
    return;
  }
  try {
    const clauses = verified.keys.map((k) =>
      and(eq(phoneOtpCooldowns.keyType, k.keyType), eq(phoneOtpCooldowns.keyHash, k.keyHash)),
    );
    if (clauses.length > 0) {
      await db
        .delete(phoneOtpCooldowns)
        .where(clauses.length === 1 ? clauses[0]! : or(...clauses));
    }
    res.json({ released: true });
  } catch (err) {
    console.error('POST /api/auth/phone-otp/release error:', err);
    res.status(500).json({ error: 'Unable to release OTP cooldown.' });
  }
});

export default phoneAuthRouter;
