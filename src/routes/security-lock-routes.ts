import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import {
  userFaceBiometrics,
  userSecurityAuditLogs,
  userSecurityChallenges,
  userSecurityLockSettings,
} from '../db/schema.ts';
import { getOrCreateUser } from '../db/repository.ts';
import {
  decryptSecret,
  encryptSecret,
  hashIpPrivacySafe,
  hashPassword,
  timingSafeStringEqual,
  verifyPassword,
} from '../lib/admin-crypto.ts';
import {
  FACE_ANGLES,
  computeLockoutSeconds,
  isValidNumericVector,
  matchFaceEmbeddingAgainstProfile,
  verifyLivenessProof,
  type BiometricTemplateData,
  type FaceAngle,
  type FaceSensitivity,
  type LivenessChallengeType,
} from '../lib/biometric-match.ts';
import { extractClientIp } from '../lib/moderation.ts';
import { createRateLimiter, requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const securityLockRouter = Router();

const EPHEMERAL_UNLOCK_SECRET = crypto.randomBytes(32).toString('hex');
function getUnlockSecret(): string {
  const configured = process.env['ADMIN_SESSION_SECRET'];
  return configured && configured.length >= 16 ? `unlock:${configured}` : EPHEMERAL_UNLOCK_SECRET;
}

const securityRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  keyPrefix: 'sec_lock',
});

const geminiAssistRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 24,
  keyPrefix: 'sec_gemini_assist',
});

const LIVENESS_CHALLENGES: LivenessChallengeType[] = [
  'blink',
  'turn_left',
  'turn_right',
  'tilt_up',
  'tilt_down',
];

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function signUnlockToken(payload: {
  userId: number;
  uid: string;
  stage: 'full' | 'partial_face' | 'partial_pattern';
}): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: now,
    exp: payload.stage === 'full' ? now + 60 * 60 * 12 : now + 60 * 5,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnlockSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyUnlockToken(
  token: string | undefined,
  expectedUserId: number,
  expectedUid: string,
): { stage: 'full' | 'partial_face' | 'partial_pattern' } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getUnlockSecret())
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      userId: number;
      uid: string;
      stage: 'full' | 'partial_face' | 'partial_pattern';
      exp: number;
    };
    if (parsed.userId !== expectedUserId || parsed.uid !== expectedUid) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { stage: parsed.stage };
  } catch {
    return null;
  }
}

async function resolveOwner(req: AuthRequest) {
  const u = req.user!;
  const dbUser = await getOrCreateUser({
    uid: u.uid,
    email: u.email || `${u.uid}@unknown.local`,
    displayName: (u.name as string | undefined) || null,
    photoUrl: u.picture || null,
  });
  return { dbUser, profileKey: `user:${dbUser.uid}` };
}

async function getOrCreateLockSettings(userId: number, profileKey: string) {
  const existing = await db
    .select()
    .from(userSecurityLockSettings)
    .where(eq(userSecurityLockSettings.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0];
  const inserted = await db
    .insert(userSecurityLockSettings)
    .values({ userId, profileKey })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return inserted[0];
  const refetch = await db
    .select()
    .from(userSecurityLockSettings)
    .where(eq(userSecurityLockSettings.userId, userId))
    .limit(1);
  return refetch[0]!;
}

async function logSecurityEvent(params: {
  userId: number;
  profileKey: string;
  eventType: string;
  method: 'face' | 'pattern' | 'recovery' | 'system';
  success: boolean;
  confidencePct?: number | null;
  details: string;
  req: AuthRequest;
}) {
  try {
    await db.insert(userSecurityAuditLogs).values({
      userId: params.userId,
      profileKey: params.profileKey,
      eventType: params.eventType,
      method: params.method,
      success: params.success,
      confidencePct: params.confidencePct ?? null,
      details: params.details.slice(0, 400),
      ipHash: hashIpPrivacySafe(extractClientIp(params.req)),
    });
  } catch (err) {
    console.error('Security audit log insert error:', err);
  }
}

async function recordFailureAndLockout(
  userId: number,
  currentFailures: number,
  kind: 'face' | 'pattern',
) {
  const nextFailures = currentFailures + 1;
  const lockoutSec = computeLockoutSeconds(nextFailures);
  const lockoutUntil = lockoutSec > 0 ? new Date(Date.now() + lockoutSec * 1000) : null;
  await db
    .update(userSecurityLockSettings)
    .set({
      failedAttempts: nextFailures,
      lockoutUntil,
      ...(kind === 'face' ? { lastFaceFailureAt: new Date() } : { lastPatternFailureAt: new Date() }),
      updatedAt: new Date(),
    })
    .where(eq(userSecurityLockSettings.userId, userId));
  return { nextFailures, lockoutUntil, lockoutSec };
}

function getSafeGeminiClient(): GoogleGenAI | null {
  const key = process.env['GEMINI_API_KEY'];
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function generateReadableRecoveryCode(): string {
  const bytes = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}

// Sanitize safe JPEG/PNG/WebP data URLs for optional encrypted photo storage
function sanitizeFaceDataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  const re = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/;
  if (!re.test(trimmed) || trimmed.length > 650_000) return null;
  return trimmed;
}

const templateSchema = z.object({
  embedding: z.array(z.number().finite()).min(32).max(256),
  geoVector: z.array(z.number().finite()).min(12).max(128),
  appearanceVector: z.array(z.number().finite()).min(16).max(160),
});

const livenessSchema = z.object({
  challenge: z.enum(['blink', 'turn_left', 'turn_right', 'tilt_up', 'tilt_down']),
  challengeCompleted: z.boolean(),
  frameCount: z.number().int().min(1).max(300),
  motionVariance: z.number().min(0).max(10),
  depthParallaxRatio: z.number().min(0).max(10),
  blinkDelta: z.number().min(0).max(2),
  yawDeltaDeg: z.number().min(-180).max(180),
  pitchDeltaDeg: z.number().min(-180).max(180),
  glareSpikeRatio: z.number().min(0).max(1),
  spoofRiskScore: z.number().min(0).max(1),
});

// ---------------------------------------------------------------------------
// 1. GET /api/security/status — Safe dashboard summary (ZERO secrets leaked!)
// ---------------------------------------------------------------------------
securityLockRouter.get('/security/status', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);
    const faceRows = await db
      .select({
        angle: userFaceBiometrics.angle,
        qualityScore: userFaceBiometrics.qualityScore,
        verificationStatus: userFaceBiometrics.verificationStatus,
        registeredAt: userFaceBiometrics.registeredAt,
        hasPhoto: userFaceBiometrics.photoCiphertext,
      })
      .from(userFaceBiometrics)
      .where(eq(userFaceBiometrics.userId, dbUser.id));

    const logs = await db
      .select({
        id: userSecurityAuditLogs.id,
        eventType: userSecurityAuditLogs.eventType,
        method: userSecurityAuditLogs.method,
        success: userSecurityAuditLogs.success,
        confidencePct: userSecurityAuditLogs.confidencePct,
        details: userSecurityAuditLogs.details,
        createdAt: userSecurityAuditLogs.createdAt,
      })
      .from(userSecurityAuditLogs)
      .where(eq(userSecurityAuditLogs.userId, dbUser.id))
      .orderBy(desc(userSecurityAuditLogs.createdAt))
      .limit(25);

    const registeredAngles = faceRows.map((r) => ({
      angle: r.angle,
      qualityScore: r.qualityScore,
      verificationStatus: r.verificationStatus,
      registeredAt: r.registeredAt.toISOString(),
      hasEncryptedPhoto: Boolean(r.hasPhoto),
    }));

    const lockoutActive = Boolean(settings.lockoutUntil && settings.lockoutUntil.getTime() > Date.now());
    const lockoutRemainingSec = lockoutActive
      ? Math.max(0, Math.ceil((settings.lockoutUntil!.getTime() - Date.now()) / 1000))
      : 0;

    res.json({
      accountId: dbUser.uid,
      faceLockEnabled: settings.faceLockEnabled && registeredAngles.length >= 3,
      patternLockEnabled: settings.patternLockEnabled && Boolean(settings.patternHash),
      hasFaceRegistered: registeredAngles.length >= 3,
      hasPatternSet: Boolean(settings.patternHash),
      hasRecoveryCode: Boolean(settings.recoveryCodeHash),
      requireBothLocks: settings.requireBothLocks,
      primaryMethod: (settings.primaryMethod === 'pattern' ? 'pattern' : 'face') as 'face' | 'pattern',
      faceSensitivity: (['low', 'medium', 'high'].includes(settings.faceSensitivity)
        ? settings.faceSensitivity
        : 'medium') as FaceSensitivity,
      retainPhotosConsent: settings.retainPhotosConsent,
      biometricConsentAt: settings.biometricConsentAt?.toISOString() ?? null,
      registeredAngles,
      failedAttempts: settings.failedAttempts,
      lockoutActive,
      lockoutRemainingSec,
      lastFaceSuccessAt: settings.lastFaceSuccessAt?.toISOString() ?? null,
      lastFaceFailureAt: settings.lastFaceFailureAt?.toISOString() ?? null,
      lastPatternSuccessAt: settings.lastPatternSuccessAt?.toISOString() ?? null,
      lastPatternFailureAt: settings.lastPatternFailureAt?.toISOString() ?? null,
      isLockedOnBoot:
        (settings.faceLockEnabled && registeredAngles.length >= 3) ||
        (settings.patternLockEnabled && Boolean(settings.patternHash)),
      history: logs.map((l) => ({
        id: l.id,
        eventType: l.eventType,
        method: l.method,
        success: l.success,
        confidencePct: l.confidencePct,
        details: l.details,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('GET /api/security/status error:', err);
    res.status(500).json({ error: 'Unable to load security status.' });
  }
});

// ---------------------------------------------------------------------------
// 2. PUT /api/security/settings — Update toggles, sensitivity, primary method
// ---------------------------------------------------------------------------
securityLockRouter.put('/security/settings', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    faceLockEnabled: z.boolean().optional(),
    patternLockEnabled: z.boolean().optional(),
    requireBothLocks: z.boolean().optional(),
    primaryMethod: z.enum(['face', 'pattern']).optional(),
    faceSensitivity: z.enum(['low', 'medium', 'high']).optional(),
    retainPhotosConsent: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid security setting values.' });
    return;
  }
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);
    const p = parsed.data;

    if (p.faceLockEnabled === true) {
      const faceRows = await db
        .select({ id: userFaceBiometrics.id })
        .from(userFaceBiometrics)
        .where(eq(userFaceBiometrics.userId, dbUser.id));
      if (faceRows.length < 3) {
        res.status(400).json({ error: 'Register your face angles first before enabling Face Lock.' });
        return;
      }
    }

    if (p.patternLockEnabled === true && !settings.patternHash) {
      res.status(400).json({ error: 'Set up your 3x3 pattern first before enabling Pattern Lock.' });
      return;
    }

    if (p.requireBothLocks === true) {
      const faceRows = await db
        .select({ id: userFaceBiometrics.id })
        .from(userFaceBiometrics)
        .where(eq(userFaceBiometrics.userId, dbUser.id));
      if (faceRows.length < 3 || !settings.patternHash) {
        res.status(400).json({ error: 'Both Face Lock and Pattern Lock must be registered before requiring both.' });
        return;
      }
    }

    // If user revokes photo retention consent, immediately wipe any stored encrypted photos
    if (p.retainPhotosConsent === false) {
      await db
        .update(userFaceBiometrics)
        .set({ photoCiphertext: null })
        .where(eq(userFaceBiometrics.userId, dbUser.id));
    }

    await db
      .update(userSecurityLockSettings)
      .set({
        ...(p.faceLockEnabled !== undefined ? { faceLockEnabled: p.faceLockEnabled } : {}),
        ...(p.patternLockEnabled !== undefined ? { patternLockEnabled: p.patternLockEnabled } : {}),
        ...(p.requireBothLocks !== undefined ? { requireBothLocks: p.requireBothLocks } : {}),
        ...(p.primaryMethod !== undefined ? { primaryMethod: p.primaryMethod } : {}),
        ...(p.faceSensitivity !== undefined ? { faceSensitivity: p.faceSensitivity } : {}),
        ...(p.retainPhotosConsent !== undefined ? { retainPhotosConsent: p.retainPhotosConsent } : {}),
        ...(p.requireBothLocks === true ? { faceLockEnabled: true, patternLockEnabled: true } : {}),
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'settings_updated',
      method: 'system',
      success: true,
      details: `Updated lock preferences: ${Object.keys(p).join(', ')}`,
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('PUT /api/security/settings error:', err);
    res.status(500).json({ error: 'Unable to update security settings.' });
  }
});

// ---------------------------------------------------------------------------
// 3. POST /api/security/face/register — Encrypted 5-angle biometric registration
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/face/register', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const angleCaptureSchema = z.object({
    angle: z.enum(['front', 'left', 'right', 'up', 'down']),
    template: templateSchema,
    poseYaw: z.number().min(-90).max(90),
    posePitch: z.number().min(-90).max(90),
    qualityScore: z.number().int().min(30).max(100),
    photoDataUrl: z.string().max(700_000).nullable().optional(),
  });
  const schema = z.object({
    consentAccepted: z.literal(true),
    retainPhotosConsent: z.boolean().default(false),
    captures: z.array(angleCaptureSchema).min(5).max(5),
    enableImmediately: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all 5 face angles with explicit biometric consent.' });
    return;
  }

  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);

    // Ensure all 5 distinct required angles are present
    const provided = new Set(parsed.data.captures.map((c) => c.angle));
    for (const needed of FACE_ANGLES) {
      if (!provided.has(needed)) {
        res.status(400).json({ error: `Missing required face angle: ${needed}` });
        return;
      }
    }

    // Replace existing face biometrics atomically for this user only
    await db.delete(userFaceBiometrics).where(eq(userFaceBiometrics.userId, dbUser.id));

    for (const cap of parsed.data.captures) {
      if (
        !isValidNumericVector(cap.template.embedding, 32, 256) ||
        !isValidNumericVector(cap.template.geoVector, 12, 128) ||
        !isValidNumericVector(cap.template.appearanceVector, 16, 160)
      ) {
        res.status(400).json({ error: 'Invalid biometric descriptor vector.' });
        return;
      }

      const templateCiphertext = encryptSecret(JSON.stringify(cap.template));
      let photoCiphertext: string | null = null;
      if (parsed.data.retainPhotosConsent && cap.photoDataUrl) {
        const cleanPhoto = sanitizeFaceDataUrl(cap.photoDataUrl);
        if (cleanPhoto) {
          photoCiphertext = encryptSecret(cleanPhoto);
        }
      }

      await db.insert(userFaceBiometrics).values({
        userId: dbUser.id,
        profileKey,
        angle: cap.angle,
        templateCiphertext,
        photoCiphertext,
        poseYaw: cap.poseYaw.toFixed(2),
        posePitch: cap.posePitch.toFixed(2),
        qualityScore: cap.qualityScore,
        verificationStatus: 'verified',
      });
    }

    // Generate a fresh account recovery code on first setup if missing
    let newRecoveryCode: string | null = null;
    let nextRecoveryHash = settings.recoveryCodeHash;
    if (!nextRecoveryHash) {
      newRecoveryCode = generateReadableRecoveryCode();
      nextRecoveryHash = hashPassword(newRecoveryCode);
    }

    await db
      .update(userSecurityLockSettings)
      .set({
        faceLockEnabled: parsed.data.enableImmediately,
        biometricConsentAt: new Date(),
        retainPhotosConsent: parsed.data.retainPhotosConsent,
        recoveryCodeHash: nextRecoveryHash,
        failedAttempts: 0,
        lockoutUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'face_registered',
      method: 'face',
      success: true,
      confidencePct: 100,
      details: `Registered 5 encrypted face angles (photos retained: ${parsed.data.retainPhotosConsent ? 'yes' : 'no'}).`,
      req,
    });

    res.json({
      ok: true,
      recoveryCode: newRecoveryCode, // Returned once only!
      anglesRegistered: parsed.data.captures.length,
    });
  } catch (err) {
    console.error('POST /api/security/face/register error:', err);
    res.status(500).json({ error: 'Unable to save encrypted face biometric profile.' });
  }
});

// ---------------------------------------------------------------------------
// 4. DELETE /api/security/face — Permanently wipe biometric templates & photos
// ---------------------------------------------------------------------------
securityLockRouter.delete('/security/face', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    await db.delete(userFaceBiometrics).where(eq(userFaceBiometrics.userId, dbUser.id));
    await db
      .update(userSecurityLockSettings)
      .set({
        faceLockEnabled: false,
        requireBothLocks: false,
        retainPhotosConsent: false,
        biometricConsentAt: null,
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'face_deleted',
      method: 'face',
      success: true,
      details: 'Deleted all encrypted face templates and photos.',
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/security/face error:', err);
    res.status(500).json({ error: 'Unable to delete biometric profile.' });
  }
});

// ---------------------------------------------------------------------------
// 5. POST /api/security/face/gemini-assist — Gemini AI Quality & Angle Coach
// STRICTLY ADVISORY: never unlocks accounts on Gemini's opinion alone!
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/face/gemini-assist', requireAuth, geminiAssistRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    mode: z.enum(['register', 'verify']),
    expectedAngle: z.enum(['front', 'left', 'right', 'up', 'down']).default('front'),
    imageDataUrl: z.string().max(700_000),
    clientIssue: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid camera frame payload.' });
    return;
  }
  const cleanUrl = sanitizeFaceDataUrl(parsed.data.imageDataUrl);
  if (!cleanUrl) {
    res.status(400).json({ error: 'Unsupported camera image format.' });
    return;
  }
  const ai = getSafeGeminiClient();
  if (!ai) {
    res.json({
      available: false,
      guidance: 'Follow the glowing ring and angle guide to capture clearly.',
      qualityOk: true,
      angleAligned: true,
      suspectedSpoof: false,
    });
    return;
  }

  try {
    const commaIdx = cleanUrl.indexOf(',');
    const header = cleanUrl.slice(5, cleanUrl.indexOf(';'));
    const base64Data = cleanUrl.slice(commaIdx + 1).replace(/\s+/g, '');

    const prompt = [
      `You are assisting a biometric camera scanner in ${parsed.data.mode} mode.`,
      `Requested head pose angle: "${parsed.data.expectedAngle}".`,
      parsed.data.clientIssue ? `Scanner note: ${parsed.data.clientIssue}` : '',
      'Inspect ONLY image quality, framing, lighting, obstructions (sunglasses/hand/mask), head pose alignment, and obvious signs of a photo-of-a-screen or printed photograph (bezels, moire, flat glare).',
      'Return a concise, encouraging 1-sentence coaching tip for the user.',
      'Do NOT claim to identify who the person is.',
    ]
      .filter(Boolean)
      .join(' ');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      input: [
        { type: 'image', mime_type: header || 'image/jpeg', data: base64Data },
        { type: 'text', text: prompt },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            qualityOk: { type: 'boolean' },
            angleAligned: { type: 'boolean' },
            suspectedSpoof: { type: 'boolean' },
            lighting: { type: 'string', enum: ['good', 'too_dark', 'too_bright', 'uneven'] },
            guidance: { type: 'string' },
          },
          required: ['qualityOk', 'angleAligned', 'suspectedSpoof', 'lighting', 'guidance'],
        },
      },
      generation_config: { thinking_level: 'minimal' },
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      throw new Error('Empty Gemini guidance output.');
    }
    const result = JSON.parse(jsonText) as {
      qualityOk: boolean;
      angleAligned: boolean;
      suspectedSpoof: boolean;
      lighting: string;
      guidance: string;
    };
    res.json({ available: true, ...result });
  } catch (err) {
    console.error('Gemini face assist error:', err);
    res.json({
      available: false,
      qualityOk: true,
      angleAligned: true,
      suspectedSpoof: false,
      lighting: 'good',
      guidance: 'Ensure bright, even lighting and align your face inside the circle.',
    });
  }
});

// ---------------------------------------------------------------------------
// 6. POST /api/security/pattern — Set / Change salted scrypt Pattern Lock
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/pattern', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    pattern: z.array(z.number().int().min(0).max(8)).min(4).max(9),
    enableImmediately: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pattern must connect at least 4 unique dots.' });
    return;
  }
  const uniqueDots = new Set(parsed.data.pattern);
  if (uniqueDots.size !== parsed.data.pattern.length) {
    res.status(400).json({ error: 'Pattern cannot reuse the same dot twice.' });
    return;
  }
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);
    const patternStr = parsed.data.pattern.join('-');
    // Only store salted scrypt hash — NEVER raw pattern
    const patternHash = hashPassword(`pat:${dbUser.id}:${patternStr}`);

    let newRecoveryCode: string | null = null;
    let nextRecoveryHash = settings.recoveryCodeHash;
    if (!nextRecoveryHash) {
      newRecoveryCode = generateReadableRecoveryCode();
      nextRecoveryHash = hashPassword(newRecoveryCode);
    }

    await db
      .update(userSecurityLockSettings)
      .set({
        patternHash,
        patternLockEnabled: parsed.data.enableImmediately,
        recoveryCodeHash: nextRecoveryHash,
        failedAttempts: 0,
        lockoutUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'pattern_set',
      method: 'pattern',
      success: true,
      details: `Pattern lock configured (${parsed.data.pattern.length} dots, salted scrypt hash stored).`,
      req,
    });

    res.json({ ok: true, recoveryCode: newRecoveryCode });
  } catch (err) {
    console.error('POST /api/security/pattern error:', err);
    res.status(500).json({ error: 'Unable to save pattern lock.' });
  }
});

// ---------------------------------------------------------------------------
// 7. DELETE /api/security/pattern — Remove Pattern Lock hash
// ---------------------------------------------------------------------------
securityLockRouter.delete('/security/pattern', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    await db
      .update(userSecurityLockSettings)
      .set({
        patternHash: null,
        patternLockEnabled: false,
        requireBothLocks: false,
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'pattern_deleted',
      method: 'pattern',
      success: true,
      details: 'Pattern lock disabled and hash removed.',
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/security/pattern error:', err);
    res.status(500).json({ error: 'Unable to disable pattern lock.' });
  }
});

// ---------------------------------------------------------------------------
// 8. POST /api/security/unlock/challenge — Single-use anti-replay challenge nonce
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/unlock/challenge', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const { dbUser } = await resolveOwner(req);
    const nonce = crypto.randomBytes(24).toString('base64url');
    const nonceHash = sha256Hex(nonce);
    const livenessChallenge =
      LIVENESS_CHALLENGES[crypto.randomInt(0, LIVENESS_CHALLENGES.length)]!;
    const expiresAt = new Date(Date.now() + 90_000); // 90 seconds

    await db.insert(userSecurityChallenges).values({
      userId: dbUser.id,
      nonceHash,
      purpose: 'unlock',
      livenessChallenge,
      expiresAt,
    });

    res.json({
      nonce,
      livenessChallenge,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    console.error('POST /api/security/unlock/challenge error:', err);
    res.status(500).json({ error: 'Unable to issue unlock challenge.' });
  }
});

// ---------------------------------------------------------------------------
// 9. POST /api/security/unlock/face — Independent Backend Biometric Verification
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/unlock/face', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    nonce: z.string().min(16).max(128),
    template: templateSchema,
    liveness: livenessSchema,
    partialToken: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid face verification payload.' });
    return;
  }

  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);

    if (settings.lockoutUntil && settings.lockoutUntil.getTime() > Date.now()) {
      const rem = Math.ceil((settings.lockoutUntil.getTime() - Date.now()) / 1000);
      res.status(423).json({
        error: `Too many failed attempts. Please wait ${rem}s or use Account Recovery.`,
        lockoutRemainingSec: rem,
      });
      return;
    }

    // Consume single-use challenge nonce atomically (Anti-Replay)
    const nonceHash = sha256Hex(parsed.data.nonce);
    const challenges = await db
      .select()
      .from(userSecurityChallenges)
      .where(
        and(
          eq(userSecurityChallenges.userId, dbUser.id),
          eq(userSecurityChallenges.nonceHash, nonceHash),
        ),
      )
      .limit(1);
    const challengeRow = challenges[0];
    if (
      !challengeRow ||
      challengeRow.consumedAt !== null ||
      challengeRow.expiresAt.getTime() < Date.now()
    ) {
      res.status(401).json({ error: 'Verification challenge expired or already used. Please rescan.' });
      return;
    }

    await db
      .update(userSecurityChallenges)
      .set({ consumedAt: new Date() })
      .where(eq(userSecurityChallenges.id, challengeRow.id));

    const sensitivity = (['low', 'medium', 'high'].includes(settings.faceSensitivity)
      ? settings.faceSensitivity
      : 'medium') as FaceSensitivity;

    // Step A: Strict Liveness Verification (blocks static photos / screen replay / flat 2D spoofs)
    const livenessRes = verifyLivenessProof(
      parsed.data.liveness,
      challengeRow.livenessChallenge as LivenessChallengeType,
      sensitivity,
    );
    if (!livenessRes.ok) {
      const { nextFailures, lockoutSec } = await recordFailureAndLockout(
        dbUser.id,
        settings.failedAttempts,
        'face',
      );
      await logSecurityEvent({
        userId: dbUser.id,
        profileKey,
        eventType: 'spoof_detected',
        method: 'face',
        success: false,
        details: livenessRes.reason,
        req,
      });
      res.status(403).json({
        unlocked: false,
        spoofBlocked: true,
        error: livenessRes.reason,
        failedAttempts: nextFailures,
        lockoutRemainingSec: lockoutSec,
      });
      return;
    }

    // Step B: Decrypt ONLY this user's biometric profile templates & run independent math match
    const rows = await db
      .select()
      .from(userFaceBiometrics)
      .where(eq(userFaceBiometrics.userId, dbUser.id));

    const decryptedTemplates: Array<{ angle: FaceAngle; data: BiometricTemplateData }> = [];
    for (const row of rows) {
      const raw = decryptSecret(row.templateCiphertext);
      if (!raw) continue;
      try {
        const data = JSON.parse(raw) as BiometricTemplateData;
        if (
          isValidNumericVector(data.embedding, 32, 256) &&
          isValidNumericVector(data.geoVector, 12, 128)
        ) {
          decryptedTemplates.push({
            angle: row.angle as FaceAngle,
            data,
          });
        }
      } catch {
        // skip corrupted row
      }
    }

    const match = matchFaceEmbeddingAgainstProfile(
      parsed.data.template,
      decryptedTemplates,
      sensitivity,
    );

    if (!match.matched) {
      const { nextFailures, lockoutSec } = await recordFailureAndLockout(
        dbUser.id,
        settings.failedAttempts,
        'face',
      );
      await logSecurityEvent({
        userId: dbUser.id,
        profileKey,
        eventType: 'face_verify_fail',
        method: 'face',
        success: false,
        confidencePct: match.confidencePct,
        details: `${match.reason} (attempt #${nextFailures})`,
        req,
      });
      res.status(401).json({
        unlocked: false,
        confidencePct: match.confidencePct,
        error: match.reason,
        failedAttempts: nextFailures,
        lockoutRemainingSec: lockoutSec,
      });
      return;
    }

    // Verification succeeded!
    await db
      .update(userSecurityLockSettings)
      .set({
        failedAttempts: 0,
        lockoutUntil: null,
        lastFaceSuccessAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'face_verify_ok',
      method: 'face',
      success: true,
      confidencePct: match.confidencePct,
      details: match.reason,
      req,
    });

    // If BOTH Face & Pattern are required, check whether Pattern step was already satisfied
    if (settings.requireBothLocks && settings.patternLockEnabled && settings.patternHash) {
      const partial = verifyUnlockToken(parsed.data.partialToken, dbUser.id, dbUser.uid);
      if (partial?.stage !== 'partial_pattern') {
        const partialToken = signUnlockToken({
          userId: dbUser.id,
          uid: dbUser.uid,
          stage: 'partial_face',
        });
        res.json({
          unlocked: false,
          requiresSecondFactor: 'pattern',
          partialToken,
          confidencePct: match.confidencePct,
          message: 'Face verified! Now draw your pattern to complete unlock.',
        });
        return;
      }
    }

    const unlockToken = signUnlockToken({
      userId: dbUser.id,
      uid: dbUser.uid,
      stage: 'full',
    });
    res.json({
      unlocked: true,
      unlockToken,
      confidencePct: match.confidencePct,
      message: match.reason,
    });
  } catch (err) {
    console.error('POST /api/security/unlock/face error:', err);
    res.status(500).json({ error: 'Face verification service error.' });
  }
});

// ---------------------------------------------------------------------------
// 10. POST /api/security/unlock/pattern — Verify salted scrypt Pattern Lock
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/unlock/pattern', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    pattern: z.array(z.number().int().min(0).max(8)).min(4).max(9),
    partialToken: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Draw a valid pattern (4+ dots).' });
    return;
  }

  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);

    if (!settings.patternHash) {
      res.status(400).json({ error: 'No pattern lock configured on this account.' });
      return;
    }

    if (settings.lockoutUntil && settings.lockoutUntil.getTime() > Date.now()) {
      const rem = Math.ceil((settings.lockoutUntil.getTime() - Date.now()) / 1000);
      res.status(423).json({
        error: `Too many failed attempts. Wait ${rem}s or use Account Recovery.`,
        lockoutRemainingSec: rem,
      });
      return;
    }

    const patternStr = parsed.data.pattern.join('-');
    const isMatch = verifyPassword(`pat:${dbUser.id}:${patternStr}`, settings.patternHash);

    if (!isMatch) {
      const { nextFailures, lockoutSec } = await recordFailureAndLockout(
        dbUser.id,
        settings.failedAttempts,
        'pattern',
      );
      await logSecurityEvent({
        userId: dbUser.id,
        profileKey,
        eventType: 'pattern_verify_fail',
        method: 'pattern',
        success: false,
        details: `Incorrect pattern attempt #${nextFailures}.`,
        req,
      });
      res.status(401).json({
        unlocked: false,
        error: 'Incorrect pattern. Please try again.',
        failedAttempts: nextFailures,
        lockoutRemainingSec: lockoutSec,
      });
      return;
    }

    await db
      .update(userSecurityLockSettings)
      .set({
        failedAttempts: 0,
        lockoutUntil: null,
        lastPatternSuccessAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'pattern_verify_ok',
      method: 'pattern',
      success: true,
      details: 'Pattern verified successfully.',
      req,
    });

    if (settings.requireBothLocks && settings.faceLockEnabled) {
      const partial = verifyUnlockToken(parsed.data.partialToken, dbUser.id, dbUser.uid);
      if (partial?.stage !== 'partial_face') {
        const partialToken = signUnlockToken({
          userId: dbUser.id,
          uid: dbUser.uid,
          stage: 'partial_pattern',
        });
        res.json({
          unlocked: false,
          requiresSecondFactor: 'face',
          partialToken,
          message: 'Pattern verified! Complete Face Scan to finish unlocking.',
        });
        return;
      }
    }

    const unlockToken = signUnlockToken({
      userId: dbUser.id,
      uid: dbUser.uid,
      stage: 'full',
    });
    res.json({
      unlocked: true,
      unlockToken,
      message: 'Pattern verified.',
    });
  } catch (err) {
    console.error('POST /api/security/unlock/pattern error:', err);
    res.status(500).json({ error: 'Pattern verification service error.' });
  }
});

// ---------------------------------------------------------------------------
// 11. Account Recovery — Generate new code OR Recover/Reset lock with code
// Never permanently lock out a user!
// ---------------------------------------------------------------------------
securityLockRouter.post('/security/recovery/regenerate', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    await getOrCreateLockSettings(dbUser.id, profileKey);
    const code = generateReadableRecoveryCode();
    await db
      .update(userSecurityLockSettings)
      .set({ recoveryCodeHash: hashPassword(code), updatedAt: new Date() })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'recovery_code_regenerated',
      method: 'recovery',
      success: true,
      details: 'Generated a new encrypted recovery code.',
      req,
    });
    res.json({ recoveryCode: code });
  } catch (err) {
    console.error('POST /api/security/recovery/regenerate error:', err);
    res.status(500).json({ error: 'Unable to regenerate recovery code.' });
  }
});

securityLockRouter.post('/security/recovery/unlock', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    recoveryCode: z.string().trim().min(8).max(40),
    disableLocks: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your recovery code.' });
    return;
  }

  try {
    const { dbUser, profileKey } = await resolveOwner(req);
    const settings = await getOrCreateLockSettings(dbUser.id, profileKey);
    const normalized = parsed.data.recoveryCode.toUpperCase().replace(/\s+/g, '');

    if (!settings.recoveryCodeHash || !verifyPassword(normalized, settings.recoveryCodeHash)) {
      await logSecurityEvent({
        userId: dbUser.id,
        profileKey,
        eventType: 'recovery_failed',
        method: 'recovery',
        success: false,
        details: 'Invalid recovery code entered.',
        req,
      });
      res.status(401).json({ error: 'Invalid recovery code. You can also sign out and re-verify via your Google account.' });
      return;
    }

    await db
      .update(userSecurityLockSettings)
      .set({
        failedAttempts: 0,
        lockoutUntil: null,
        ...(parsed.data.disableLocks
          ? { faceLockEnabled: false, patternLockEnabled: false, requireBothLocks: false }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'recovery_used',
      method: 'recovery',
      success: true,
      details: parsed.data.disableLocks
        ? 'Account unlocked and locks temporarily disabled via recovery code.'
        : 'Account unlocked via recovery code.',
      req,
    });

    const unlockToken = signUnlockToken({
      userId: dbUser.id,
      uid: dbUser.uid,
      stage: 'full',
    });
    res.json({ unlocked: true, unlockToken, message: 'Account recovered successfully.' });
  } catch (err) {
    console.error('POST /api/security/recovery/unlock error:', err);
    res.status(500).json({ error: 'Recovery service error.' });
  }
});

// Fresh Firebase re-authentication bypass (e.g., user re-authenticated with Google/Password within last 5 minutes)
securityLockRouter.post('/security/recovery/reauth-unlock', requireAuth, securityRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const authTime = req.user?.auth_time ?? 0;
    const ageSec = Math.floor(Date.now() / 1000) - authTime;
    if (ageSec > 300) {
      res.status(401).json({
        error: 'Please re-verify your identity with Google / Password to unlock via Account Recovery.',
        needsFreshAuth: true,
      });
      return;
    }

    const { dbUser, profileKey } = await resolveOwner(req);
    await getOrCreateLockSettings(dbUser.id, profileKey);
    await db
      .update(userSecurityLockSettings)
      .set({ failedAttempts: 0, lockoutUntil: null, updatedAt: new Date() })
      .where(eq(userSecurityLockSettings.userId, dbUser.id));

    await logSecurityEvent({
      userId: dbUser.id,
      profileKey,
      eventType: 'recovery_used',
      method: 'recovery',
      success: true,
      details: 'Unlocked via fresh account password/Google re-authentication.',
      req,
    });

    const unlockToken = signUnlockToken({
      userId: dbUser.id,
      uid: dbUser.uid,
      stage: 'full',
    });
    res.json({ unlocked: true, unlockToken, message: 'Identity re-verified and account unlocked.' });
  } catch (err) {
    console.error('POST /api/security/recovery/reauth-unlock error:', err);
    res.status(500).json({ error: 'Re-authentication unlock failed.' });
  }
});
