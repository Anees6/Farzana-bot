import { Router, type Request, type Response } from 'express';
import { Modality, type LiveServerMessage } from '@google/genai';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  userChatMessages,
  userChatThreads,
  userDevicesSessions,
  userPreferences,
  users,
} from '../db/schema.ts';
import {
  getAiSettings,
  getConversationRules,
  getOrCreateUser,
  writeAuditLog,
} from '../db/repository.ts';
import { optionalAuth, requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  decryptSecret,
  encryptSecret,
  hashIpPrivacySafe,
} from '../lib/admin-crypto.ts';
import { ai, buildFarzanaSystemInstruction, liveAi } from '../lib/gemini.ts';
import {
  buildVoiceDeliveryPrompt,
  clampVoiceSpeed,
  getVoicePresetByGender,
  getVoiceToneOption,
} from '../data/voicePresets.ts';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from '../lib/totp.ts';
import { formatIstDateTime12h } from '../lib/ist-format.ts';

export const userFeaturesRouter = Router();

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

interface CallerIdentity {
  profileKey: string;
  userId: number | null;
  guestSessionId: string | null;
  email: string | null;
  displayName: string | null;
  isGuest: boolean;
}

function getGuestSessionIdFromReq(req: Request): string {
  const headerVal = req.headers['x-guest-session-id'];
  const raw = typeof headerVal === 'string' ? headerVal.trim() : '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 6 ? cleaned : 'guest_default';
}

function getDeviceSessionKey(req: Request): string {
  const headerVal = req.headers['x-device-session-key'];
  const raw = typeof headerVal === 'string' ? headerVal.trim() : '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (cleaned.length >= 6) return cleaned;
  return `ua_${hashIpPrivacySafe((req.headers['user-agent'] || 'browser') + (req.ip || ''))}`;
}

function parseFriendlyDeviceLabel(ua: string): string {
  const s = ua.toLowerCase();
  const os = s.includes('android')
    ? 'Android'
    : s.includes('iphone') || s.includes('ipad')
      ? 'iPhone / iPad'
      : s.includes('mac os')
        ? 'Mac'
        : s.includes('windows')
          ? 'Windows'
          : s.includes('linux')
            ? 'Linux'
            : 'Device';
  const browser = s.includes('edg/')
    ? 'Edge'
    : s.includes('chrome/')
      ? 'Chrome'
      : s.includes('firefox/')
        ? 'Firefox'
        : s.includes('safari/')
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`;
}

async function resolveCaller(req: AuthRequest): Promise<CallerIdentity> {
  if (req.user) {
    const dbUser = await getOrCreateUser({
      uid: req.user.uid,
      email: req.user.email || `${req.user.uid}@local.user`,
      displayName: req.user.name ?? null,
      photoUrl: req.user.picture ?? null,
    });
    return {
      profileKey: `user:${dbUser.id}`,
      userId: dbUser.id,
      guestSessionId: null,
      email: dbUser.email,
      displayName: dbUser.displayName,
      isGuest: false,
    };
  }
  const guestSessionId = getGuestSessionIdFromReq(req);
  return {
    profileKey: `guest:${guestSessionId}`,
    userId: null,
    guestSessionId,
    email: null,
    displayName: null,
    isGuest: true,
  };
}

export async function getOrCreateUserPrefsRow(caller: CallerIdentity) {
  const existing = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, caller.profileKey))
    .limit(1);
  if (existing[0]) return existing[0];

  const inserted = await db
    .insert(userPreferences)
    .values({
      profileKey: caller.profileKey,
      userId: caller.userId,
      guestSessionId: caller.guestSessionId,
    })
    .onConflictDoNothing({ target: userPreferences.profileKey })
    .returning();
  if (inserted[0]) return inserted[0];

  const refetched = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, caller.profileKey))
    .limit(1);
  return refetched[0]!;
}

function serializePrefs(row: typeof userPreferences.$inferSelect) {
  return {
    notifyCallComplete: row.notifyCallComplete,
    notifyNewFeatures: row.notifyNewFeatures,
    notifySound: row.notifySound,
    notifyVibration: row.notifyVibration,
    dndMode: row.dndMode,
    loginAlertEnabled: row.loginAlertEnabled,
    isTempLocked: row.isTempLocked,
    twoFactorEnabled: row.twoFactorEnabled,
    chatHistoryEnabled: row.chatHistoryEnabled,
    autoSaveEnabled: row.autoSaveEnabled,
    chatThemeId: row.chatThemeId,
    chatFontSize: (row.chatFontSize === 'sm' || row.chatFontSize === 'lg'
      ? row.chatFontSize
      : 'md') as 'sm' | 'md' | 'lg',
  };
}

export async function isProfileTempLocked(profileKey: string): Promise<boolean> {
  const rows = await db
    .select({ isTempLocked: userPreferences.isTempLocked })
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, profileKey))
    .limit(1);
  return Boolean(rows[0]?.isTempLocked);
}

function pcm16ToWavBuffer(pcmData: Buffer, sampleRate = 24000, numChannels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

// ------------------------------------------------------------
// 1. PERMANENT ACCOUNT DELETION
// ------------------------------------------------------------

userFeaturesRouter.delete('/me/account', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || uid;
    const deleted = await db
      .delete(users)
      .where(eq(users.uid, uid))
      .returning({ id: users.id, email: users.email });

    if (deleted[0]) {
      const profileKey = `user:${deleted[0].id}`;
      await Promise.all([
        db.delete(userPreferences).where(eq(userPreferences.profileKey, profileKey)),
        db.delete(userDevicesSessions).where(eq(userDevicesSessions.profileKey, profileKey)),
        db.delete(userChatThreads).where(eq(userChatThreads.profileKey, profileKey)),
      ]);
      await writeAuditLog({
        actorEmail: deleted[0].email,
        action: 'user_account_deleted_permanent',
        details: `User permanently deleted their account (${deleted[0].email})`,
        ipHash: hashIpPrivacySafe(req.ip),
      });
    } else {
      await writeAuditLog({
        actorEmail: email,
        action: 'user_account_deleted_noop',
        details: 'No matching DB user record found during account delete',
        ipHash: hashIpPrivacySafe(req.ip),
      });
    }

    res.json({ ok: true, deleted: Boolean(deleted[0]) });
  } catch (error) {
    console.error('DELETE /api/me/account error:', error);
    res.status(500).json({ error: 'Unable to delete account right now.' });
  }
});

// ------------------------------------------------------------
// 2. USER PREFERENCES (Notifications, DND, Temp Lock, Chat UI)
// ------------------------------------------------------------

const prefsPatchSchema = z.object({
  notifyCallComplete: z.boolean().optional(),
  notifyNewFeatures: z.boolean().optional(),
  notifySound: z.boolean().optional(),
  notifyVibration: z.boolean().optional(),
  dndMode: z.boolean().optional(),
  loginAlertEnabled: z.boolean().optional(),
  isTempLocked: z.boolean().optional(),
  chatHistoryEnabled: z.boolean().optional(),
  autoSaveEnabled: z.boolean().optional(),
  chatThemeId: z.number().int().min(1).max(50).optional(),
  chatFontSize: z.enum(['sm', 'md', 'lg']).optional(),
});

userFeaturesRouter.get('/me/preferences', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    const row = await getOrCreateUserPrefsRow(caller);
    res.json({ preferences: serializePrefs(row), isGuest: caller.isGuest });
  } catch (error) {
    console.error('GET /api/me/preferences error:', error);
    res.status(500).json({ error: 'Unable to load preferences.' });
  }
});

userFeaturesRouter.put('/me/preferences', optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = prefsPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preferences update.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    await getOrCreateUserPrefsRow(caller);
    const [updated] = await db
      .update(userPreferences)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(userPreferences.profileKey, caller.profileKey))
      .returning();
    res.json({ preferences: serializePrefs(updated!) });
  } catch (error) {
    console.error('PUT /api/me/preferences error:', error);
    res.status(500).json({ error: 'Unable to save preferences.' });
  }
});

// ------------------------------------------------------------
// 3. DEVICES, ACTIVE SESSIONS & LOGIN HISTORY
// ------------------------------------------------------------

userFeaturesRouter.post('/me/sessions/heartbeat', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    const sessionKey = getDeviceSessionKey(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);
    const deviceLabel = parseFriendlyDeviceLabel(ua);
    const ipHash = hashIpPrivacySafe(req.ip);

    const existing = await db
      .select()
      .from(userDevicesSessions)
      .where(
        and(
          eq(userDevicesSessions.profileKey, caller.profileKey),
          eq(userDevicesSessions.sessionKey, sessionKey),
        ),
      )
      .limit(1);

    let newDeviceAlert = false;
    if (existing[0]) {
      if (!existing[0].isActive) {
        // Session was revoked by another device
        res.status(401).json({ error: 'This device session was signed out.', revoked: true });
        return;
      }
      await db
        .update(userDevicesSessions)
        .set({ lastActiveAt: new Date(), ipHash, deviceLabel, userAgent: ua })
        .where(eq(userDevicesSessions.id, existing[0].id));
    } else {
      const priorSessions = await db
        .select({ id: userDevicesSessions.id })
        .from(userDevicesSessions)
        .where(eq(userDevicesSessions.profileKey, caller.profileKey))
        .limit(1);
      const prefs = await getOrCreateUserPrefsRow(caller);
      newDeviceAlert = priorSessions.length > 0 && prefs.loginAlertEnabled;
      await db.insert(userDevicesSessions).values({
        profileKey: caller.profileKey,
        userId: caller.userId,
        sessionKey,
        deviceLabel,
        userAgent: ua,
        ipHash,
        isActive: true,
        isNewDeviceAlert: newDeviceAlert,
        lastActiveAt: new Date(),
      });
    }

    res.json({ ok: true, sessionKey, deviceLabel, newDeviceAlert });
  } catch (error) {
    console.error('POST /api/me/sessions/heartbeat error:', error);
    res.status(500).json({ error: 'Unable to update session.' });
  }
});

userFeaturesRouter.get('/me/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    const currentKey = getDeviceSessionKey(req);
    const rows = await db
      .select()
      .from(userDevicesSessions)
      .where(eq(userDevicesSessions.profileKey, caller.profileKey))
      .orderBy(desc(userDevicesSessions.lastActiveAt))
      .limit(40);
    res.json({
      sessions: rows.map((r) => ({
        id: r.id,
        sessionKey: r.sessionKey,
        deviceLabel: r.deviceLabel,
        userAgent: r.userAgent,
        ipHash: r.ipHash,
        isActive: r.isActive,
        isNewDeviceAlert: r.isNewDeviceAlert,
        isCurrent: r.sessionKey === currentKey,
        lastActiveAt: r.lastActiveAt,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    console.error('GET /api/me/sessions error:', error);
    res.status(500).json({ error: 'Unable to load devices and login history.' });
  }
});

userFeaturesRouter.delete('/me/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid session id.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    await db
      .update(userDevicesSessions)
      .set({ isActive: false })
      .where(
        and(
          eq(userDevicesSessions.id, id),
          eq(userDevicesSessions.profileKey, caller.profileKey),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/me/sessions/:id error:', error);
    res.status(500).json({ error: 'Unable to revoke device session.' });
  }
});

userFeaturesRouter.post('/me/sessions/logout-others', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    const currentKey = getDeviceSessionKey(req);
    await db
      .update(userDevicesSessions)
      .set({ isActive: false })
      .where(
        and(
          eq(userDevicesSessions.profileKey, caller.profileKey),
          ne(userDevicesSessions.sessionKey, currentKey),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/me/sessions/logout-others error:', error);
    res.status(500).json({ error: 'Unable to sign out other devices.' });
  }
});

// ------------------------------------------------------------
// 4. REAL RFC 6238 TOTP TWO-FACTOR AUTHENTICATION (2FA)
// ------------------------------------------------------------

userFeaturesRouter.post('/me/2fa/setup', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    await getOrCreateUserPrefsRow(caller);
    const secret = generateTotpSecret(20);
    const cipher = encryptSecret(secret);
    await db
      .update(userPreferences)
      .set({ totpSecretCiphertext: cipher, twoFactorEnabled: false, updatedAt: new Date() })
      .where(eq(userPreferences.profileKey, caller.profileKey));
    const otpAuthUri = buildOtpAuthUri({
      secret,
      accountEmail: caller.email || req.user!.uid,
      issuer: 'FARZANA',
    });
    res.json({ secret, otpAuthUri });
  } catch (error) {
    console.error('POST /api/me/2fa/setup error:', error);
    res.status(500).json({ error: 'Unable to start 2FA setup.' });
  }
});

userFeaturesRouter.post('/me/2fa/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!/^\d{6}$/.test(code.replace(/\s+/g, ''))) {
    res.status(400).json({ error: 'Enter a valid 6-digit authenticator code.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const prefs = await getOrCreateUserPrefsRow(caller);
    if (!prefs.totpSecretCiphertext) {
      res.status(400).json({ error: 'Start 2FA setup first.' });
      return;
    }
    const secret = decryptSecret(prefs.totpSecretCiphertext);
    if (!secret || !verifyTotpCode(secret, code)) {
      res.status(400).json({ error: 'Invalid 6-digit code. Check your Authenticator app clock and try again.' });
      return;
    }
    const [updated] = await db
      .update(userPreferences)
      .set({ twoFactorEnabled: true, updatedAt: new Date() })
      .where(eq(userPreferences.profileKey, caller.profileKey))
      .returning();
    res.json({ ok: true, preferences: serializePrefs(updated!) });
  } catch (error) {
    console.error('POST /api/me/2fa/verify error:', error);
    res.status(500).json({ error: 'Unable to verify 2FA code.' });
  }
});

userFeaturesRouter.post('/me/2fa/disable', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    await getOrCreateUserPrefsRow(caller);
    const [updated] = await db
      .update(userPreferences)
      .set({ twoFactorEnabled: false, totpSecretCiphertext: null, updatedAt: new Date() })
      .where(eq(userPreferences.profileKey, caller.profileKey))
      .returning();
    res.json({ ok: true, preferences: serializePrefs(updated!) });
  } catch (error) {
    console.error('POST /api/me/2fa/disable error:', error);
    res.status(500).json({ error: 'Unable to disable 2FA.' });
  }
});

// ------------------------------------------------------------
// 5. SILENT TEXT CHAT THREADS & MESSAGES (With Reply/Export/Delete)
// ------------------------------------------------------------

userFeaturesRouter.get('/chats', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const caller = await resolveCaller(req);
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
    const rows = await db
      .select()
      .from(userChatThreads)
      .where(eq(userChatThreads.profileKey, caller.profileKey))
      .orderBy(desc(userChatThreads.isPinned), desc(userChatThreads.lastMessageAt))
      .limit(100);
    const filtered = q
      ? rows.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.lastMessagePreview.toLowerCase().includes(q),
        )
      : rows;
    res.json({ threads: filtered });
  } catch (error) {
    console.error('GET /api/chats error:', error);
    res.status(500).json({ error: 'Unable to load chats.' });
  }
});

userFeaturesRouter.post('/chats', optionalAuth, async (req: AuthRequest, res: Response) => {
  const titleRaw = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const title = titleRaw.slice(0, 80) || 'New Chat';
  try {
    const caller = await resolveCaller(req);
    const [created] = await db
      .insert(userChatThreads)
      .values({
        profileKey: caller.profileKey,
        userId: caller.userId,
        guestSessionId: caller.guestSessionId,
        title,
      })
      .returning();
    res.status(201).json({ thread: created });
  } catch (error) {
    console.error('POST /api/chats error:', error);
    res.status(500).json({ error: 'Unable to create chat.' });
  }
});

const patchThreadSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

userFeaturesRouter.patch('/chats/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  const parsed = patchThreadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const [updated] = await db
      .update(userChatThreads)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(
        and(
          eq(userChatThreads.id, id),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json({ thread: updated });
  } catch (error) {
    console.error('PATCH /api/chats/:id error:', error);
    res.status(500).json({ error: 'Unable to update chat.' });
  }
});

userFeaturesRouter.delete('/chats/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const deleted = await db
      .delete(userChatThreads)
      .where(
        and(
          eq(userChatThreads.id, id),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      )
      .returning({ id: userChatThreads.id });
    if (!deleted[0]) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/chats/:id error:', error);
    res.status(500).json({ error: 'Unable to delete chat.' });
  }
});

userFeaturesRouter.get('/chats/:id/export', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const format = req.query['format'] === 'json' ? 'json' : 'txt';
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const [thread] = await db
      .select()
      .from(userChatThreads)
      .where(
        and(
          eq(userChatThreads.id, id),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      )
      .limit(1);
    if (!thread) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    const messages = await db
      .select()
      .from(userChatMessages)
      .where(
        and(
          eq(userChatMessages.threadId, id),
          eq(userChatMessages.profileKey, caller.profileKey),
        ),
      )
      .orderBy(asc(userChatMessages.createdAt));

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="farzana-chat-${id}.json"`);
      res.send(
        JSON.stringify(
          {
            thread: { id: thread.id, title: thread.title, createdAt: thread.createdAt },
            messages: messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              replyToExcerpt: m.replyToExcerpt,
              timeIst: formatIstDateTime12h(m.createdAt),
              createdAt: m.createdAt,
            })),
          },
          null,
          2,
        ),
      );
      return;
    }

    const lines = [
      `FARZANA Chat Export: ${thread.title}`,
      `Exported: ${formatIstDateTime12h(new Date())}`,
      '----------------------------------------',
      ...messages.map((m) => {
        const who = m.role === 'user' ? 'You' : 'Farsana';
        const replyLine = m.replyToExcerpt ? `\n  (Replying to: "${m.replyToExcerpt}")` : '';
        return `[${formatIstDateTime12h(m.createdAt)}] ${who}:${replyLine}\n${m.content}\n`;
      }),
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="farzana-chat-${id}.txt"`);
    res.send(lines.join('\n'));
  } catch (error) {
    console.error('GET /api/chats/:id/export error:', error);
    res.status(500).json({ error: 'Unable to export chat.' });
  }
});

userFeaturesRouter.get('/chats/:id/messages', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const [thread] = await db
      .select({ id: userChatThreads.id })
      .from(userChatThreads)
      .where(
        and(
          eq(userChatThreads.id, id),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      )
      .limit(1);
    if (!thread) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    const messages = await db
      .select()
      .from(userChatMessages)
      .where(
        and(
          eq(userChatMessages.threadId, id),
          eq(userChatMessages.profileKey, caller.profileKey),
        ),
      )
      .orderBy(asc(userChatMessages.createdAt))
      .limit(250);
    res.json({ messages });
  } catch (error) {
    console.error('GET /api/chats/:id/messages error:', error);
    res.status(500).json({ error: 'Unable to load messages.' });
  }
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(3000),
  replyToMessageId: z.number().int().positive().nullable().optional(),
  language: z.enum(['ml', 'en']).optional(),
});

userFeaturesRouter.post('/chats/:id/messages', optionalAuth, async (req: AuthRequest, res: Response) => {
  const threadId = Number(req.params['id']);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    const prefs = await getOrCreateUserPrefsRow(caller);
    if (prefs.isTempLocked) {
      res.status(423).json({ error: 'Your account is temporarily locked. Unlock it in Security settings to chat.' });
      return;
    }

    const [thread] = await db
      .select()
      .from(userChatThreads)
      .where(
        and(
          eq(userChatThreads.id, threadId),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      )
      .limit(1);
    if (!thread) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    let replyToExcerpt: string | null = null;
    if (parsed.data.replyToMessageId) {
      const [targetMsg] = await db
        .select({ content: userChatMessages.content })
        .from(userChatMessages)
        .where(
          and(
            eq(userChatMessages.id, parsed.data.replyToMessageId),
            eq(userChatMessages.threadId, threadId),
            eq(userChatMessages.profileKey, caller.profileKey),
          ),
        )
        .limit(1);
      if (targetMsg) {
        replyToExcerpt = targetMsg.content.slice(0, 120);
      }
    }

    const shouldPersist = prefs.chatHistoryEnabled && prefs.autoSaveEnabled;
    let userMsgRow: typeof userChatMessages.$inferSelect | null = null;

    const priorHistory = await db
      .select({ role: userChatMessages.role, content: userChatMessages.content })
      .from(userChatMessages)
      .where(
        and(
          eq(userChatMessages.threadId, threadId),
          eq(userChatMessages.profileKey, caller.profileKey),
        ),
      )
      .orderBy(desc(userChatMessages.createdAt))
      .limit(14);
    priorHistory.reverse();

    if (shouldPersist) {
      const [saved] = await db
        .insert(userChatMessages)
        .values({
          threadId,
          profileKey: caller.profileKey,
          role: 'user',
          content: parsed.data.content,
          replyToMessageId: parsed.data.replyToMessageId ?? null,
          replyToExcerpt,
        })
        .returning();
      userMsgRow = saved ?? null;
    }

    const [settings, rules] = await Promise.all([
      getAiSettings(),
      getConversationRules(true),
    ]);

    const sysBase = buildFarzanaSystemInstruction({
      settings,
      rules,
      userContext: {
        displayName: caller.displayName,
        preferredLanguage: parsed.data.language || settings.defaultLanguage || 'ml',
      },
      requestedLanguage: parsed.data.language || settings.defaultLanguage || 'ml',
    });

    const textOnlySystem = `${sysBase}

TEXT CHAT MODE (CRITICAL):
- The user is typing in Silent Text Chat (microphone muted). Do NOT tell them you are speaking aloud or mention tool calls.
- Keep replies warm, natural, crisp, and emotionally expressive in Malappuram–Kozhikode style (or English if the user writes in English).
- Plain text only — short readable paragraphs.`;

    const contents = [
      ...priorHistory.map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }],
      })),
      {
        role: 'user',
        parts: [
          {
            text: replyToExcerpt
              ? `[Replying to your earlier message: "${replyToExcerpt}"]\n${parsed.data.content}`
              : parsed.data.content,
          },
        ],
      },
    ];

    const completion = await ai.models.generateContent({
      model: 'gemini-helium',
      contents,
      config: {
        systemInstruction: textOnlySystem,
        maxOutputTokens: 512,
        temperature: 0.85,
      },
    });

    const replyText =
      completion.text?.trim() ||
      'അയ്യോ, ഒരു നിമിഷം നെറ്റ്‌വർക്ക് പണിയായി. ഒന്ന് കൂടി പറയാമോ?';

    let botMsgRow: typeof userChatMessages.$inferSelect | null = null;
    if (shouldPersist) {
      const [savedBot] = await db
        .insert(userChatMessages)
        .values({
          threadId,
          profileKey: caller.profileKey,
          role: 'assistant',
          content: replyText,
        })
        .returning();
      botMsgRow = savedBot ?? null;

      const nextTitle =
        thread.title === 'New Chat'
          ? parsed.data.content.replace(/\s+/g, ' ').slice(0, 42)
          : thread.title;
      await db
        .update(userChatThreads)
        .set({
          title: nextTitle,
          lastMessagePreview: replyText.slice(0, 90),
          lastMessageAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(userChatThreads.id, threadId));
    }

    const nowIso = new Date().toISOString();
    res.json({
      persisted: shouldPersist,
      userMessage: userMsgRow ?? {
        id: -Date.now(),
        threadId,
        role: 'user',
        content: parsed.data.content,
        replyToMessageId: parsed.data.replyToMessageId ?? null,
        replyToExcerpt,
        createdAt: nowIso,
      },
      assistantMessage: botMsgRow ?? {
        id: -(Date.now() + 1),
        threadId,
        role: 'assistant',
        content: replyText,
        replyToMessageId: null,
        replyToExcerpt: null,
        createdAt: nowIso,
      },
    });
  } catch (error) {
    console.error('POST /api/chats/:id/messages error:', error);
    res.status(500).json({ error: 'Unable to send message right now.' });
  }
});

// Clear entire chat window
userFeaturesRouter.delete('/chats/:id/messages', optionalAuth, async (req: AuthRequest, res: Response) => {
  const threadId = Number(req.params['id']);
  if (!Number.isInteger(threadId) || threadId <= 0) {
    res.status(400).json({ error: 'Invalid chat id.' });
    return;
  }
  try {
    const caller = await resolveCaller(req);
    await db
      .delete(userChatMessages)
      .where(
        and(
          eq(userChatMessages.threadId, threadId),
          eq(userChatMessages.profileKey, caller.profileKey),
        ),
      );
    await db
      .update(userChatThreads)
      .set({ lastMessagePreview: '', updatedAt: new Date() })
      .where(
        and(
          eq(userChatThreads.id, threadId),
          eq(userChatThreads.profileKey, caller.profileKey),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/chats/:id/messages error:', error);
    res.status(500).json({ error: 'Unable to clear chat.' });
  }
});

// Delete individual user message
userFeaturesRouter.delete(
  '/chats/:id/messages/:msgId',
  optionalAuth,
  async (req: AuthRequest, res: Response) => {
    const threadId = Number(req.params['id']);
    const msgId = Number(req.params['msgId']);
    if (!Number.isInteger(threadId) || threadId <= 0 || !Number.isInteger(msgId) || msgId <= 0) {
      res.status(400).json({ error: 'Invalid id.' });
      return;
    }
    try {
      const caller = await resolveCaller(req);
      const deleted = await db
        .delete(userChatMessages)
        .where(
          and(
            eq(userChatMessages.id, msgId),
            eq(userChatMessages.threadId, threadId),
            eq(userChatMessages.profileKey, caller.profileKey),
          ),
        )
        .returning({ id: userChatMessages.id });
      if (!deleted[0]) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/chats/:id/messages/:msgId error:', error);
      res.status(500).json({ error: 'Unable to delete message.' });
    }
  },
);

// ------------------------------------------------------------
// 6. ADMIN LIVE VOICE TEST AUDIO (Exact Gemini 4 Live PCM -> WAV)
// ------------------------------------------------------------

const voiceTestSchema = z.object({
  gender: z.enum(['female', 'male']),
  tone: z.enum(['natural', 'calm', 'playful', 'energetic', 'soft']).default('natural'),
  speed: z.number().int().min(85).max(125).default(100),
  phrase: z.string().trim().max(260).optional(),
});

userFeaturesRouter.post(
  '/admin/voices/test',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const parsed = voiceTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid voice test parameters.' });
      return;
    }
    const preset = getVoicePresetByGender(parsed.data.gender);
    const toneObj = getVoiceToneOption(parsed.data.tone);
    const speed = clampVoiceSpeed(parsed.data.speed);
    const phrase =
      parsed.data.phrase && parsed.data.phrase.length > 0
        ? parsed.data.phrase
        : parsed.data.gender === 'male'
          ? 'അസ്സലാമു അലൈക്കും! ഞാൻ മലപ്പുറം–കോഴിക്കോട് ശൈലിയിലുള്ള ഇന്ത്യൻ ആണ് വോയ്‌സ് ആണ്. എങ്ങനെയുണ്ട് കേൾക്കാൻ?'
          : 'അസ്സലാമു അലൈക്കും! ഞാൻ ഫർസാന, മലപ്പുറം–കോഴിക്കോട് ശൈലിയിലുള്ള ഇന്ത്യൻ പെണ്ണ് വോയ്‌സ് ആണ്. മാഷാ അള്ളാഹ്, എങ്ങനെയുണ്ട് കേൾക്കാൻ?';

    const systemInstruction = `${buildVoiceDeliveryPrompt({
      gender: parsed.data.gender,
      stylePreset: preset.id,
      tone: toneObj.id,
      speed,
    })}
Read the requested phrase naturally ONCE in authentic Malappuram–Kozhikode Malayalam. Do NOT add extra commentary or preamble.`;

    const chunks: Buffer[] = [];
    const sessionHolder: { current: Awaited<ReturnType<typeof liveAi.live.connect>> | null } = {
      current: null,
    };
    let settled = false;

    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve();
          }
        }, 12_000);

        liveAi.live
          .connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: preset.voiceName },
                },
              },
              systemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const parts = message.serverContent?.modelTurn?.parts;
                if (parts) {
                  for (const part of parts) {
                    const data = part.inlineData?.data;
                    if (typeof data === 'string' && data.length > 0) {
                      chunks.push(Buffer.from(data, 'base64'));
                    }
                  }
                }
                if (message.serverContent?.turnComplete && !settled) {
                  settled = true;
                  clearTimeout(timeout);
                  resolve();
                }
              },
              onerror: (err: unknown) => {
                if (!settled) {
                  settled = true;
                  clearTimeout(timeout);
                  reject(err instanceof Error ? err : new Error('Voice preview error'));
                }
              },
              onclose: () => {
                if (!settled) {
                  settled = true;
                  clearTimeout(timeout);
                  resolve();
                }
              },
            },
          })
          .then((sess) => {
            sessionHolder.current = sess;
            sess.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: `Please say exactly this naturally: "${phrase}"` }] }],
              turnComplete: true,
            });
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              reject(err);
            }
          });
      });
    } catch (error) {
      console.error('POST /api/admin/voices/test error:', error);
      res.status(500).json({ error: 'Unable to synthesize voice preview right now.' });
      return;
    } finally {
      try {
        sessionHolder.current?.close();
      } catch {
        // ignore close errors
      }
    }

    if (chunks.length === 0) {
      res.status(502).json({ error: 'No audio returned by voice preview. Please try again.' });
      return;
    }

    const pcm = Buffer.concat(chunks);
    const wav = pcm16ToWavBuffer(pcm, 24000, 1);
    res.json({
      audioDataUrl: `data:audio/wav;base64,${wav.toString('base64')}`,
      mimeType: 'audio/wav',
      voiceName: preset.voiceName,
      gender: parsed.data.gender,
      tone: toneObj.id,
      speed,
      durationSec: Number((pcm.length / 48000).toFixed(2)),
    });
  },
);
