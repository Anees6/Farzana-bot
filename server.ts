import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  Behavior,
  FunctionDeclaration,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import { z } from 'zod';
import {
  addSecurityBlock,
  addUserBrowserHistory,
  checkNetworkSecurityBlock,
  clearUserBrowserData,
  countSafetyViolationsForActor,
  createAdminAuthRecord,
  createCallSession,
  createConversationRule,
  createCouponCard,
  createKnownFace,
  createScheduledBrowserTask,
  deleteConversationRule,
  deleteCouponCard,
  deleteIntelligenceProfileById,
  deleteIntelligenceProfileByKey,
  deleteKnownFace,
  deleteSafetyViolation,
  deleteScheduledBrowserTask,
  deleteSecurityBlock,
  deleteUserWebsiteCredential,
  ensureDefaultConfig,
  finalizeCallSessionWithUsage,
  getAdminAuthRecord,
  getAdminDataOverview,
  getAdminStats,
  getAiSettings,
  getAllKnownFaces,
  getConversationRules,
  getDueScheduledBrowserTasks,
  getIntelligenceProfileByKey,
  getOrCreateUser,
  getRecentGuestContext,
  getRecentUserContext,
  getRetentionDashboardCounts,
  getUserBrowserClearSummary,
  getUserBrowserSettings,
  getUserById,
  hasAnyAdminAuthRecord,
  listAllIntelligenceProfiles,
  listBrowserTasks,
  listSafetyViolations,
  listScheduledBrowserTasks,
  listSecurityBlocks,
  listUserBrowserCookies,
  listUserBrowserHistory,
  listUserWebsiteCredentials,
  listWebsiteExplorations,
  markScheduledTaskRun,
  normalizeDomainKey,
  purgeBrowserTasksAfterOneDay,
  recordSafetyViolation,
  redeemCouponForUser,
  runSixMonthRetentionCleanup,
  runTwentyFourHourChatCleanup,
  saveConversationMessage,
  toggleCouponCardActive,
  toggleSecurityBlock,
  touchAdminLoginTimestamp,
  updateAiSettings,
  updateConversationRule,
  updateIntelligenceProfileByAdmin,
  updateKnownFace,
  updateSafetyViolationAction,
  updateScheduledBrowserTask,
  updateUserBrowserSettings,
  updateUserIdentityByAdmin,
  upsertUserBrowserCookie,
  upsertUserWebsiteCredential,
  writeAuditLog,
} from './src/db/repository.ts';
import {
  FEMALE_VOICE_NAMES,
  getVoicePresetByGender,
  getVoicePresetById,
  MALAYALAM_VOICE_PRESETS,
  VOICE_TONE_OPTIONS,
} from './src/data/voicePresets.ts';
import {
  decryptSecret,
  encryptSecret,
  getAllowedAdminEmail,
  hashIpPrivacySafe,
  hashPassword,
  normalizeEmail,
  signAdminToken,
  timingSafeStringEqual,
  verifyPassword,
} from './src/lib/admin-crypto.ts';
import {
  BLOCKABLE_COUNTRIES,
  detectExplicitSexualContent,
  extractClientIp,
  extractCountryCode,
} from './src/lib/moderation.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { describeLiveCameraScene, recognizeFaceFromLiveFrame } from './src/lib/face-recognition.ts';
import { buildFarzanaSystemInstruction, liveAi } from './src/lib/gemini.ts';
import { searchWikipediaVisualCard } from './src/lib/wikipedia.ts';
import {
  formatProfileForPrompt,
  learnFromConversationAsync,
  makeProfileKey,
} from './src/lib/user-intelligence.ts';
import { sharedBrowserAgent } from './src/lib/browser-agent/sub-agent.ts';
import { sharedBrowserBridge } from './src/lib/browser-agent/bridge-hub.ts';
import { analyzeUploadedDocument } from './src/lib/browser-agent/doc-reader.ts';
import {
  buildAnimalMeta,
  detectMoodFromText,
  normalizeCompanionMood,
} from './src/lib/companion-moods.ts';
import { requireAdmin, requireAuth, createRateLimiter, type AuthRequest } from './src/middleware/auth.ts';
import { sanitizeHeaderCss, sanitizeHeaderGraphicUrl } from './src/lib/header-css.ts';
import { isProfileTempLocked, userFeaturesRouter } from './src/routes/user-features-routes.ts';
import {
  isSuperAdminEmail,
  verifyAdminToken,
} from './src/lib/admin-crypto.ts';
import { parseClientTelemetry } from './src/lib/client-telemetry.ts';
import { SUPER_ADMIN_LIVE_TOOLS } from './src/lib/admin-voice-tools.ts';
import { parseAssistantUpgradeConfig } from './src/lib/upgrade-config.ts';
import { parseAppThemeConfig } from './src/lib/theme-config.ts';
import { securityLockRouter } from './src/routes/security-lock-routes.ts';
import { intelligenceRouter } from './src/routes/intelligence-routes.ts';
import mediaRouter from './src/routes/media-routes.ts';
import plansRouter from './src/routes/plans-routes.ts';
import { consumeFreeBrowserQuota, getUserEntitlements } from './src/lib/entitlements.ts';
import {
  buildDocxBuffer,
  buildSpreadsheetBuffer,
  buildZipFromFiles,
  generateStyledPdfBuffer,
  getMediaAdminConfig,
  saveGeneratedTempFile,
  startMediaCleanupScheduler,
} from './src/lib/media-file-service.ts';
import { buildUniversalVisualPayload, type VisualKind } from './src/lib/visual-intelligence.ts';
import {
  ensureExtendedSchema,
  getAdminAnalytics,
  getCouponAnalytics,
  getSystemHealthReport,
  listAccessSessions,
  listAdminVoiceCommands,
  logSystemEvent,
  markAccessSessionOffline,
  upsertAccessSession,
} from './src/db/admin-extensions.ts';
import {
  adminExtraRouter,
  registerLiveRuntimeStatsProvider,
  runAdminToolAction,
} from './src/routes/admin-extra-routes.ts';

dotenv.config();

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', 1);
const defaultJsonParser = express.json({ limit: '2mb' });
const mediaJsonParser = express.json({ limit: '15mb' });
app.use((req, res, next) => {
  if (req.path === '/api/browser/analyze-document') {
    next();
    return;
  }
  if (req.path.startsWith('/api/images/') || req.path.startsWith('/api/files/')) {
    mediaJsonParser(req, res, next);
    return;
  }
  defaultJsonParser(req, res, next);
});

app.use('/api', userFeaturesRouter);
app.use('/api', adminExtraRouter);
app.use('/api', securityLockRouter);
app.use('/api', intelligenceRouter);
app.use('/api', plansRouter);
app.use(mediaRouter);

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 25,
  keyPrefix: 'admin_auth',
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'farzana-voice-agent', timestamp: new Date().toISOString() });
});

app.get('/api/public-config', async (_req: Request, res: Response) => {
  try {
    const settings = await getAiSettings();
    res.json({
      assistantName: settings.assistantName,
      creatorAttribution: settings.creatorAttribution,
      greetingText: settings.greetingText,
      voiceName: settings.voiceName,
      voiceGender: settings.voiceGender ?? 'female',
      voiceStylePreset: settings.voiceStylePreset,
      voiceTone: settings.voiceTone ?? 'natural',
      voiceSpeed: settings.voiceSpeed ?? 98,
      voicePitch: settings.voicePitch ?? 100,
      voiceVolume: settings.voiceVolume ?? 100,
      voiceEmotion: settings.voiceEmotion ?? 'warm',
      voiceSweetness: settings.voiceSweetness ?? 82,
      voiceEnergy: settings.voiceEnergy ?? 64,
      voiceStability: settings.voiceStability ?? 78,
      voiceClarity: settings.voiceClarity ?? 88,
      malayalamPronunciation: settings.malayalamPronunciation ?? 'casual_malabar',
      keralaAccent: settings.keralaAccent ?? 'malappuram_kozhikode',
      arabicPronunciation: settings.arabicPronunciation ?? 'natural',
      arabicExpressionsEnabled: settings.arabicExpressionsEnabled ?? true,
      speakingPauseMs: settings.speakingPauseMs ?? 420,
      responseLength: settings.responseLength ?? 'concise',
      speakingStyle: settings.speakingStyle ?? 'close_friend',
      defaultLanguage: settings.defaultLanguage,
      defaultFreeMinutes: settings.defaultFreeMinutes,
      retentionDays: settings.retentionDays,
      wikipediaEnabled: settings.wikipediaEnabled,
      bargeInEnabled: settings.bargeInEnabled,
      couponsEnabled: settings.couponsEnabled ?? true,
      liveVoiceEnabled: settings.liveVoiceEnabled ?? true,
      registrationEnabled: settings.registrationEnabled ?? true,
      guestAccessEnabled: settings.guestAccessEnabled ?? true,
      notificationsEnabled: settings.notificationsEnabled ?? true,
      ipBlockingEnabled: settings.ipBlockingEnabled ?? true,
      maintenanceMode: settings.maintenanceMode ?? false,
      headerCustomCss: settings.headerCustomCss ?? null,
      headerGraphicUrl: settings.headerGraphicUrl ?? null,
      upgradeConfig: parseAssistantUpgradeConfig(settings.upgradeConfigJson),
      themeConfig: parseAppThemeConfig(settings.themeConfigJson),
      themeStyleRequiresPlan: settings.themeStyleRequiresPlan ?? false,
      browserRequiresPlan: settings.browserRequiresPlan ?? false,
      subscriptionsEnabled: settings.subscriptionsEnabled ?? true,
      googleLoginEnabled: settings.googleLoginEnabled ?? true,
      facebookLoginEnabled: settings.facebookLoginEnabled ?? true,
    });
  } catch (error) {
    console.error('Failed to fetch public config:', error);
    res.status(500).json({ error: 'Unable to load assistant configuration.' });
  }
});

// Wikipedia visual info card endpoint
app.get('/api/wikipedia', async (req: Request, res: Response) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q || q.length < 2) {
    res.status(400).json({ error: 'Please provide a search topic.' });
    return;
  }
  try {
    const card = await searchWikipediaVisualCard(q);
    if (!card) {
      res.status(404).json({ error: 'No Wikipedia article found for that topic.' });
      return;
    }
    res.json({ card });
  } catch (error) {
    console.error('Wikipedia endpoint error:', error);
    res.status(500).json({ error: 'Wikipedia lookup failed.' });
  }
});

const BUNDLED_ANIMAL_KEYS = new Set(['lion', 'elephant', 'parrot', 'dog', 'cat', 'cow']);

async function buildAnimalShowcaseResponse(rawAnimal: string) {
  const meta = buildAnimalMeta(rawAnimal);
  let imageUrl: string | null = null;
  if (!BUNDLED_ANIMAL_KEYS.has(meta.animalKey)) {
    const wiki = await searchWikipediaVisualCard(`${meta.displayName} animal`).catch(() => null);
    imageUrl = wiki?.imageUrl ?? null;
  }
  return {
    id: `${meta.animalKey}-${Date.now()}`,
    ...meta,
    imageUrl,
    timestamp: new Date().toISOString(),
  };
}

app.get('/api/animal-showcase', async (req: Request, res: Response) => {
  const animal = typeof req.query['animal'] === 'string' ? req.query['animal'].trim() : '';
  if (!animal) {
    res.status(400).json({ error: 'Missing animal query parameter.' });
    return;
  }
  const payload = await buildAnimalShowcaseResponse(animal);
  res.json({ animal: payload });
});

// Authenticated user sync (returns remaining seconds, block status, cumulative talk time)
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const decoded = req.user!;
    const [user, settings, netBlock] = await Promise.all([
      getOrCreateUser({
        uid: decoded.uid,
        email: decoded.email || (decoded.phone_number ? `${decoded.phone_number}@phone.local` : ''),
        displayName: decoded.name || decoded.phone_number || null,
        photoUrl: decoded.picture || null,
        phoneNumber: decoded.phone_number || null,
      }),
      getAiSettings(),
      checkNetworkSecurityBlock({
        ipAddress: extractClientIp(req),
        countryCode: extractCountryCode(req),
      }),
    ]);
    const couponsEnabled = settings.couponsEnabled ?? true;
    res.json({
      user,
      remainingSeconds: couponsEnabled
        ? Math.max(0, user.timeLimitSeconds - user.totalSecondsUsed)
        : 999_999,
      couponsEnabled,
      networkBlocked: netBlock.blocked,
      networkBlockReason: netBlock.blocked ? netBlock.reason : null,
    });
  } catch (error) {
    console.error('GET /api/me error:', error);
    res.status(500).json({ error: 'Unable to load your account.' });
  }
});

// Self-service User Intelligence & Memory Profile (authenticated user only)
app.get('/api/me/intelligence', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const decoded = req.user!;
    const dbUser = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || '',
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
    });
    const profileKey = makeProfileKey({ userId: dbUser.id });
    const profile = await getIntelligenceProfileByKey(profileKey);
    res.json({ profile });
  } catch (error) {
    console.error('GET /api/me/intelligence error:', error);
    res.status(500).json({ error: 'Unable to load your personalization profile.' });
  }
});

app.delete('/api/me/intelligence', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const decoded = req.user!;
    const dbUser = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || '',
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
    });
    const profileKey = makeProfileKey({ userId: dbUser.id });
    const deleted = await deleteIntelligenceProfileByKey(profileKey);
    await writeAuditLog({
      actorEmail: dbUser.email,
      action: 'user_intelligence_deleted',
      details: `User #${dbUser.id} deleted their personalization profile`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ deleted });
  } catch (error) {
    console.error('DELETE /api/me/intelligence error:', error);
    res.status(500).json({ error: 'Unable to delete your personalization profile.' });
  }
});

// ===== Per-User Browser Home Settings, Scheduled Tasks, History & Cookies =====

interface ResolvedBrowserIdentity {
  profileKey: string;
  userId: number | null;
  userEmail: string | null;
  userRole: string | null;
  guestSessionId: string | null;
  isGuest: boolean;
}

const GUEST_SESSION_RE = /^[a-zA-Z0-9_-]{4,80}$/;

async function resolveBrowserIdentity(req: Request): Promise<ResolvedBrowserIdentity | null> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const dbUser = await getOrCreateUser({
          uid: decoded.uid,
          email: decoded.email || '',
          displayName: decoded.name || null,
          photoUrl: decoded.picture || null,
        });
        return {
          profileKey: makeProfileKey({ userId: dbUser.id }),
          userId: dbUser.id,
          userEmail: dbUser.email || decoded.email || null,
          userRole: dbUser.role || 'user',
          guestSessionId: null,
          isGuest: false,
        };
      } catch {
        // Invalid token falls through to guest header check
      }
    }
  }
  const headerGuest = req.headers['x-guest-session-id'];
  const rawGuest =
    typeof headerGuest === 'string'
      ? headerGuest.trim()
      : typeof req.query['guestSessionId'] === 'string'
        ? req.query['guestSessionId'].trim()
        : '';
  if (rawGuest && GUEST_SESSION_RE.test(rawGuest)) {
    return {
      profileKey: makeProfileKey({ guestSessionId: rawGuest }),
      userId: null,
      userEmail: null,
      userRole: 'guest',
      guestSessionId: rawGuest,
      isGuest: true,
    };
  }
  return null;
}

let activeBrowserTaskOwner: {
  profileKey: string;
  userId: number | null;
  guestSessionId: string | null;
  source: 'voice' | 'scheduled' | 'manual';
  taskId?: number | null;
} | null = null;

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname.includes('.') && parsed.hostname.length >= 3;
  } catch {
    return false;
  }
}

function extractDomainSafe(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || rawUrl === 'about:blank') return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    return parsed.hostname.toLowerCase().slice(0, 120);
  } catch {
    return null;
  }
}

app.get('/api/browser-home', async (req: Request, res: Response) => {
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const [settingsRow, tasks, history, cookies] = await Promise.all([
      getUserBrowserSettings(identity.profileKey, identity.userId, identity.guestSessionId),
      listScheduledBrowserTasks(identity.profileKey),
      listUserBrowserHistory(identity.profileKey, 30),
      listUserBrowserCookies(identity.profileKey),
    ]);
    res.json({
      settings: {
        autoWorkEnabled: settingsRow.autoWorkEnabled,
        cookiesEnabled: settingsRow.cookiesEnabled,
        locationEnabled: settingsRow.locationEnabled,
        notificationsEnabled: settingsRow.notificationsEnabled,
        autoFillEnabled: settingsRow.autoFillEnabled,
        historyEnabled: settingsRow.historyEnabled,
        popupBlockEnabled: settingsRow.popupBlockEnabled,
      },
      tasks,
      history,
      cookies,
    });
  } catch (error) {
    console.error('GET /api/browser-home error:', error);
    res.status(500).json({ error: 'Unable to load Browser Home data.' });
  }
});

const browserSettingsPatchSchema = z.object({
  autoWorkEnabled: z.boolean().optional(),
  cookiesEnabled: z.boolean().optional(),
  locationEnabled: z.boolean().optional(),
  notificationsEnabled: z.boolean().optional(),
  autoFillEnabled: z.boolean().optional(),
  historyEnabled: z.boolean().optional(),
  popupBlockEnabled: z.boolean().optional(),
});

app.patch('/api/browser-home/settings', async (req: Request, res: Response) => {
  const parsed = browserSettingsPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid browser settings payload.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const updated = await updateUserBrowserSettings(
      identity.profileKey,
      parsed.data,
      identity.userId,
      identity.guestSessionId,
    );
    res.json({
      settings: {
        autoWorkEnabled: updated.autoWorkEnabled,
        cookiesEnabled: updated.cookiesEnabled,
        locationEnabled: updated.locationEnabled,
        notificationsEnabled: updated.notificationsEnabled,
        autoFillEnabled: updated.autoFillEnabled,
        historyEnabled: updated.historyEnabled,
        popupBlockEnabled: updated.popupBlockEnabled,
      },
    });
  } catch (error) {
    console.error('PATCH /api/browser-home/settings error:', error);
    res.status(500).json({ error: 'Unable to update browser settings.' });
  }
});

const scheduledTaskCreateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  targetUrl: z.string().trim().min(3).max(500),
  jobDescription: z.string().trim().min(3).max(600),
  scheduledTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:MM (24h) format.'),
  username: z.string().trim().max(160).optional(),
  password: z.string().max(240).optional(),
  enabled: z.boolean().optional(),
});

app.post('/api/browser-home/tasks', async (req: Request, res: Response) => {
  const parsed = scheduledTaskCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete title, website URL, job description, and time (HH:MM).' });
    return;
  }
  if (!isSafeHttpUrl(parsed.data.targetUrl)) {
    res.status(400).json({ error: 'Enter a valid http(s) website URL.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const cleanUrl = /^https?:\/\//i.test(parsed.data.targetUrl)
      ? parsed.data.targetUrl
      : `https://${parsed.data.targetUrl}`;
    const secretCiphertext =
      parsed.data.password && parsed.data.password.length > 0
        ? encryptSecret(parsed.data.password)
        : null;
    const task = await createScheduledBrowserTask({
      profileKey: identity.profileKey,
      userId: identity.userId,
      guestSessionId: identity.guestSessionId,
      title: parsed.data.title,
      targetUrl: cleanUrl,
      jobDescription: parsed.data.jobDescription,
      scheduledTime: parsed.data.scheduledTime,
      username: parsed.data.username || null,
      secretCiphertext,
      enabled: parsed.data.enabled ?? true,
    });
    res.status(201).json({ task });
  } catch (error) {
    console.error('POST /api/browser-home/tasks error:', error);
    res.status(500).json({ error: 'Unable to save scheduled browser task.' });
  }
});

const scheduledTaskPatchSchema = scheduledTaskCreateSchema.partial().extend({
  clearPassword: z.boolean().optional(),
});

app.patch('/api/browser-home/tasks/:id', async (req: Request, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid task ID.' });
    return;
  }
  const parsed = scheduledTaskPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scheduled task update.' });
    return;
  }
  if (parsed.data.targetUrl && !isSafeHttpUrl(parsed.data.targetUrl)) {
    res.status(400).json({ error: 'Enter a valid http(s) website URL.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const patch: Parameters<typeof updateScheduledBrowserTask>[2] = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.targetUrl !== undefined) {
      patch.targetUrl = /^https?:\/\//i.test(parsed.data.targetUrl)
        ? parsed.data.targetUrl
        : `https://${parsed.data.targetUrl}`;
    }
    if (parsed.data.jobDescription !== undefined) patch.jobDescription = parsed.data.jobDescription;
    if (parsed.data.scheduledTime !== undefined) patch.scheduledTime = parsed.data.scheduledTime;
    if (parsed.data.username !== undefined) patch.username = parsed.data.username || null;
    if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
    if (parsed.data.clearPassword) {
      patch.secretCiphertext = null;
    } else if (parsed.data.password && parsed.data.password.length > 0) {
      patch.secretCiphertext = encryptSecret(parsed.data.password);
    }
    const task = await updateScheduledBrowserTask(id, identity.profileKey, patch);
    if (!task) {
      res.status(404).json({ error: 'Scheduled task not found.' });
      return;
    }
    res.json({ task });
  } catch (error) {
    console.error('PATCH /api/browser-home/tasks/:id error:', error);
    res.status(500).json({ error: 'Unable to update scheduled browser task.' });
  }
});

app.delete('/api/browser-home/tasks/:id', async (req: Request, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid task ID.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const deleted = await deleteScheduledBrowserTask(id, identity.profileKey);
    if (!deleted) {
      res.status(404).json({ error: 'Scheduled task not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/browser-home/tasks/:id error:', error);
    res.status(500).json({ error: 'Unable to delete scheduled task.' });
  }
});

app.get('/api/browser-home/clear-summary', async (req: Request, res: Response) => {
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const summary = await getUserBrowserClearSummary(identity.profileKey);
    res.json({ summary });
  } catch (error) {
    console.error('GET /api/browser-home/clear-summary error:', error);
    res.status(500).json({ error: 'Unable to inspect stored browser data.' });
  }
});

const clearBrowserDataSchema = z.object({
  clearHistory: z.boolean().optional(),
  clearCookies: z.boolean().optional(),
  clearScheduledCredentials: z.boolean().optional(),
});

app.post('/api/browser-home/clear', async (req: Request, res: Response) => {
  const parsed = clearBrowserDataSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid clear options.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const result = await clearUserBrowserData(identity.profileKey, parsed.data);
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('POST /api/browser-home/clear error:', error);
    res.status(500).json({ error: 'Unable to clear browser data.' });
  }
});

// Redeem a 4-digit admin-generated coupon card (applies to all authenticated users)
const redeemSchema = z.object({
  code: z.string().trim().regex(/^\d{4}$/, 'Enter a valid 4-digit coupon number.'),
});

app.post('/api/coupons/redeem', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = redeemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 4-digit coupon number.' });
    return;
  }
  try {
    const [settings, netBlock] = await Promise.all([
      getAiSettings(),
      checkNetworkSecurityBlock({
        ipAddress: extractClientIp(req),
        countryCode: extractCountryCode(req),
      }),
    ]);
    if (netBlock.blocked) {
      res.status(403).json({ error: netBlock.reason || 'Access is blocked from your network.' });
      return;
    }
    if (settings.couponsEnabled === false) {
      res.status(403).json({ error: 'Coupon system is currently turned off. Enjoy unlimited talk time.' });
      return;
    }

    const decoded = req.user!;
    const dbUser = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || '',
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
    });
    if (dbUser.isBlocked) {
      res.status(403).json({ error: 'Your account is blocked by the administrator.' });
      return;
    }

    const result = await redeemCouponForUser(dbUser.id, parsed.data.code);
    const unlockedParts: string[] = [];
    if (result.minutesAdded > 0) unlockedParts.push(`+${result.minutesAdded} min`);
    if (result.unlockedThemeStyle) unlockedParts.push('Theme & Style');
    if (result.unlockedBrowserAccess) unlockedParts.push('AI Browser');
    await writeAuditLog({
      actorEmail: dbUser.email,
      action: 'coupon_redeemed',
      details: `Redeemed 4-digit code ${result.code} (${unlockedParts.join(', ') || 'applied'})`,
      ipHash: hashIpPrivacySafe(req.ip),
    });

    res.json({
      minutesAdded: result.minutesAdded,
      code: result.code,
      unlockedThemeStyle: result.unlockedThemeStyle ?? false,
      unlockedBrowserAccess: result.unlockedBrowserAccess ?? false,
      accessDurationDays: result.accessDurationDays ?? 30,
      planName: result.planName ?? null,
      user: result.user,
      remainingSeconds: Math.max(
        0,
        result.user.timeLimitSeconds - result.user.totalSecondsUsed,
      ),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to redeem coupon code.';
    res.status(400).json({ error: message });
  }
});

// ===== Admin Auth Endpoints =====

app.get('/api/admin/status', async (_req: Request, res: Response) => {
  try {
    const envPasswordConfigured = Boolean(
      process.env['ADMIN_PASSWORD'] && process.env['ADMIN_PASSWORD'].length >= 6,
    );
    const claimed = await hasAnyAdminAuthRecord();
    res.json({ envPasswordConfigured, claimed });
  } catch (error) {
    console.error('GET /api/admin/status error:', error);
    res.status(500).json({ error: 'Unable to check administrator setup status.' });
  }
});

const adminCredentialSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6).max(128),
});

app.post('/api/admin/bootstrap', async (req: Request, res: Response) => {
  const parsed = adminCredentialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter the admin email and a password of at least 6 characters.' });
    return;
  }

  try {
    const envPass = process.env['ADMIN_PASSWORD'];
    if (envPass && envPass.length >= 6) {
      res.status(409).json({
        error: 'Administrator password is already configured through server secrets.',
      });
      return;
    }
    const alreadyClaimed = await hasAnyAdminAuthRecord();
    if (alreadyClaimed) {
      res.status(409).json({ error: 'Administrator account already initialized. Please sign in.' });
      return;
    }

    const allowedEmail = getAllowedAdminEmail();
    const submittedEmail = normalizeEmail(parsed.data.email);
    if (submittedEmail !== allowedEmail) {
      res.status(403).json({ error: `Only ${allowedEmail} can initialize admin access.` });
      return;
    }

    const created = await createAdminAuthRecord(allowedEmail, hashPassword(parsed.data.password));
    if (!created) {
      res.status(409).json({ error: 'Administrator account already initialized.' });
      return;
    }

    await writeAuditLog({
      actorEmail: allowedEmail,
      action: 'admin_account_claimed',
      details: 'First-run administrator password configured',
      ipHash: hashIpPrivacySafe(req.ip),
    });

    res.status(201).json({ token: signAdminToken(allowedEmail), email: allowedEmail });
  } catch (error) {
    console.error('POST /api/admin/bootstrap error:', error);
    res.status(500).json({ error: 'Unable to complete administrator setup.' });
  }
});

app.post('/api/admin/login', authRateLimiter, async (req: Request, res: Response) => {
  const parsed = adminCredentialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter both email and password.' });
    return;
  }
  try {
    const allowedEmail = getAllowedAdminEmail();
    const submittedEmail = normalizeEmail(parsed.data.email);
    if (submittedEmail !== allowedEmail) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const envPassword = process.env['ADMIN_PASSWORD'];
    let verified = false;
    if (envPassword && envPassword.length > 0) {
      verified = timingSafeStringEqual(parsed.data.password, envPassword);
    } else {
      const record = await getAdminAuthRecord(allowedEmail);
      if (!record) {
        res.status(412).json({ error: 'Complete first-run admin setup first.' });
        return;
      }
      verified = verifyPassword(parsed.data.password, record.passwordHash);
    }

    if (!verified) {
      await writeAuditLog({
        actorEmail: submittedEmail,
        action: 'admin_login_failed',
        details: 'Invalid password attempt',
        ipHash: hashIpPrivacySafe(req.ip),
      });
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    await touchAdminLoginTimestamp(allowedEmail);
    await writeAuditLog({
      actorEmail: allowedEmail,
      action: 'admin_login_success',
      details: 'Administrator signed in',
      ipHash: hashIpPrivacySafe(req.ip),
    });

    res.json({ token: signAdminToken(allowedEmail), email: allowedEmail });
  } catch (error) {
    console.error('POST /api/admin/login error:', error);
    res.status(500).json({ error: 'Administrator sign-in failed.' });
  }
});

// ===== Protected Admin Endpoints =====

app.get('/api/admin/overview', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const [
      stats,
      settings,
      rules,
      overview,
      intelligenceProfiles,
      retention,
      securityBlocks,
      safetyViolations,
      accessSessions,
      voiceCommands,
      analytics,
      couponAnalytics,
      systemHealth,
    ] = await Promise.all([
      getAdminStats(),
      getAiSettings(),
      getConversationRules(false),
      getAdminDataOverview(),
      listAllIntelligenceProfiles(120),
      getRetentionDashboardCounts(),
      listSecurityBlocks(),
      listSafetyViolations(120),
      listAccessSessions(150).catch(() => []),
      listAdminVoiceCommands(80).catch(() => []),
      getAdminAnalytics().catch(() => undefined),
      getCouponAnalytics().catch(() => undefined),
      getSystemHealthReport({
        activeLiveCalls: activeLiveSockets.size,
        readyPresenceClients: presenceClients.size,
      }).catch(() => undefined),
    ]);
    res.json({
      adminEmail: req.adminSession!.email,
      adminRole: req.adminSession!.role,
      stats: {
        ...stats,
        ...retention,
      },
      settings,
      rules,
      voicePresets: MALAYALAM_VOICE_PRESETS,
      voiceToneOptions: VOICE_TONE_OPTIONS,
      femaleVoiceNames: FEMALE_VOICE_NAMES,
      intelligenceProfiles,
      securityBlocks,
      safetyViolations,
      blockableCountries: BLOCKABLE_COUNTRIES,
      accessSessions,
      voiceCommands,
      analytics,
      couponAnalytics,
      systemHealth,
      upgradeConfig: parseAssistantUpgradeConfig(settings.upgradeConfigJson),
      themeConfig: parseAppThemeConfig(settings.themeConfigJson),
      ...overview,
    });
  } catch (error) {
    console.error('GET /api/admin/overview error:', error);
    res.status(500).json({ error: 'Unable to load admin dashboard data.' });
  }
});

const settingsSchema = z.object({
  assistantName: z.string().trim().min(1).max(60).optional(),
  creatorAttribution: z.string().trim().min(1).max(80).optional(),
  greetingText: z.string().trim().min(1).max(160).optional(),
  personalityPrompt: z.string().trim().min(10).max(2000).optional(),
  voiceName: z.string().trim().min(1).max(40).optional(),
  voiceGender: z.enum(['female', 'male']).optional(),
  voiceStylePreset: z.string().trim().min(1).max(60).optional(),
  voiceTone: z.enum(['natural', 'calm', 'playful', 'energetic', 'soft']).optional(),
  voiceSpeed: z.number().int().min(75).max(135).optional(),
  voicePitch: z.number().int().min(70).max(130).optional(),
  voiceVolume: z.number().int().min(30).max(150).optional(),
  voiceEmotion: z
    .enum(['warm', 'affectionate', 'cheerful', 'calm', 'playful', 'empathetic', 'serious'])
    .optional(),
  voiceSweetness: z.number().int().min(0).max(100).optional(),
  voiceEnergy: z.number().int().min(0).max(100).optional(),
  voiceStability: z.number().int().min(0).max(100).optional(),
  voiceClarity: z.number().int().min(0).max(100).optional(),
  malayalamPronunciation: z.enum(['authentic_kerala', 'casual_malabar', 'neutral_ml']).optional(),
  keralaAccent: z
    .enum(['malappuram_kozhikode', 'malappuram', 'kozhikode', 'general_kerala'])
    .optional(),
  arabicPronunciation: z.enum(['natural', 'clear_tajweed', 'subtle']).optional(),
  arabicExpressionsEnabled: z.boolean().optional(),
  speakingPauseMs: z.number().int().min(150).max(1200).optional(),
  responseLength: z.enum(['concise', 'balanced', 'detailed']).optional(),
  speakingStyle: z.enum(['close_friend', 'playful_warm', 'gentle_calm', 'expressive']).optional(),
  defaultLanguage: z.enum(['auto', 'en', 'ml']).optional(),
  defaultFreeMinutes: z.number().int().min(1).max(1440).optional(),
  retentionDays: z.number().int().min(7).max(3650).optional(),
  wikipediaEnabled: z.boolean().optional(),
  bargeInEnabled: z.boolean().optional(),
  couponsEnabled: z.boolean().optional(),
  liveVoiceEnabled: z.boolean().optional(),
  registrationEnabled: z.boolean().optional(),
  guestAccessEnabled: z.boolean().optional(),
  notificationsEnabled: z.boolean().optional(),
  ipBlockingEnabled: z.boolean().optional(),
  maintenanceMode: z.boolean().optional(),
  googleLoginEnabled: z.boolean().optional(),
  facebookLoginEnabled: z.boolean().optional(),
  explicitModerationEnabled: z.boolean().optional(),
  explicitStrikeLimit: z.number().int().min(1).max(10).optional(),
  headerCustomCss: z.string().max(6000).nullable().optional(),
  headerGraphicUrl: z.string().max(2_000_000).nullable().optional(),
});

app.put('/api/admin/settings', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  try {
    const patch = { ...parsed.data };
    if (patch.headerCustomCss !== undefined) {
      if (patch.headerCustomCss === null || patch.headerCustomCss.trim() === '') {
        patch.headerCustomCss = null;
      } else {
        const checked = sanitizeHeaderCss(patch.headerCustomCss);
        if (!checked.ok) {
          res.status(400).json({ error: checked.error || 'Unsafe CSS rejected.' });
          return;
        }
        patch.headerCustomCss = checked.css || null;
      }
    }
    if (patch.headerGraphicUrl !== undefined) {
      try {
        patch.headerGraphicUrl = sanitizeHeaderGraphicUrl(patch.headerGraphicUrl);
      } catch (e) {
        res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid header graphic.' });
        return;
      }
    }
    const updated = await updateAiSettings(patch);

    // Immediately disconnect all live voice calls if Admin turns Live Voice OFF or enables Maintenance Mode
    if (updated.liveVoiceEnabled === false || updated.maintenanceMode === true) {
      closeAllLiveVoiceSockets(
        updated.maintenanceMode
          ? 'Website maintenance mode is active. Please try again shortly.'
          : 'ലൈവ് വോയ്‌സ് ചാറ്റ് അഡ്മിൻ താൽക്കാലികമായി ഓഫ് ചെയ്തിരിക്കുകയാണ്.',
      );
    }
    broadcastPresenceConfigRefresh();

    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'settings_updated',
      details: `Voice=${updated.voiceName}, Coupons=${updated.couponsEnabled}, LiveVoice=${updated.liveVoiceEnabled}, Moderation=${updated.explicitModerationEnabled}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ settings: updated });
  } catch (error) {
    console.error('PUT /api/admin/settings error:', error);
    res.status(500).json({ error: 'Unable to save settings.' });
  }
});

app.delete('/api/admin/header-style', requireAdmin, async (req: AuthRequest, res: Response) => {
  const target = typeof req.query['target'] === 'string' ? req.query['target'] : 'css';
  try {
    const patch: { headerCustomCss?: null; headerGraphicUrl?: null } = {};
    if (target === 'graphic') {
      patch.headerGraphicUrl = null;
    } else if (target === 'all') {
      patch.headerCustomCss = null;
      patch.headerGraphicUrl = null;
    } else {
      patch.headerCustomCss = null;
    }
    const updated = await updateAiSettings(patch);
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'header_style_deleted',
      details: `target=${target}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ ok: true, settings: updated });
  } catch (error) {
    console.error('DELETE /api/admin/header-style error:', error);
    res.status(500).json({ error: 'Unable to delete header style.' });
  }
});

// Admin Security Blocks (IP & Country blocking)
const securityBlockSchema = z.object({
  blockType: z.enum(['ip', 'country']),
  value: z.string().trim().min(2).max(80),
  label: z.string().trim().max(120).nullable().optional(),
  reason: z.string().trim().max(240).nullable().optional(),
});

app.post('/api/admin/security-blocks', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = securityBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid IP address/prefix or country code.' });
    return;
  }
  try {
    const { blockType, value, label, reason } = parsed.data;
    const cleanValue = blockType === 'country' ? value.toUpperCase().slice(0, 8) : value.trim().slice(0, 80);
    if (blockType === 'country' && !/^[A-Z]{2}$/.test(cleanValue)) {
      res.status(400).json({ error: 'Select a valid 2-letter ISO country code.' });
      return;
    }
    if (blockType === 'ip' && !/^[0-9a-fA-F:.*]+$/.test(cleanValue)) {
      res.status(400).json({ error: 'Enter a valid IPv4/IPv6 address or prefix wildcard (e.g. 103.21.*).' });
      return;
    }
    const created = await addSecurityBlock({
      blockType,
      value: cleanValue,
      label: label || null,
      reason: reason || null,
      createdBy: req.adminSession!.email,
    });
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'security_block_added',
      details: `${blockType.toUpperCase()}: ${cleanValue}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.status(201).json({ block: created });
  } catch (error) {
    console.error('POST /api/admin/security-blocks error:', error);
    res.status(500).json({ error: 'Unable to add security block.' });
  }
});

app.patch('/api/admin/security-blocks/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid block ID.' });
    return;
  }
  const isActive = Boolean(req.body?.isActive);
  try {
    const updated = await toggleSecurityBlock(id, isActive);
    if (!updated) {
      res.status(404).json({ error: 'Security block not found.' });
      return;
    }
    res.json({ block: updated });
  } catch (error) {
    console.error('PATCH /api/admin/security-blocks/:id error:', error);
    res.status(500).json({ error: 'Unable to update security block.' });
  }
});

app.delete('/api/admin/security-blocks/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid block ID.' });
    return;
  }
  try {
    await deleteSecurityBlock(id);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/security-blocks/:id error:', error);
    res.status(500).json({ error: 'Unable to delete security block.' });
  }
});

app.patch('/api/admin/violations/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid violation ID.' });
    return;
  }
  const actionTaken =
    req.body?.actionTaken === 'warned' ||
    req.body?.actionTaken === 'auto_blocked' ||
    req.body?.actionTaken === 'reviewed'
      ? req.body.actionTaken
      : 'reviewed';
  try {
    const updated = await updateSafetyViolationAction(id, actionTaken);
    if (!updated) {
      res.status(404).json({ error: 'Violation record not found.' });
      return;
    }
    res.json({ violation: updated });
  } catch (error) {
    console.error('PATCH /api/admin/violations/:id error:', error);
    res.status(500).json({ error: 'Unable to update violation record.' });
  }
});

app.delete('/api/admin/violations/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid violation ID.' });
    return;
  }
  try {
    await deleteSafetyViolation(id);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/violations/:id error:', error);
    res.status(500).json({ error: 'Unable to delete violation record.' });
  }
});

// Rules CRUD
const ruleSchema = z.object({
  triggerPattern: z.string().trim().min(1).max(200),
  matchMode: z.enum(['exact', 'contains', 'scenario']).default('contains'),
  responseText: z.string().trim().min(1).max(1200),
  scenarioNote: z.string().trim().max(240).nullable().optional(),
  category: z.enum(['identity', 'greeting', 'general', 'scenario', 'malayalam']).default('malayalam'),
  priority: z.number().int().min(0).max(200).default(10),
  isActive: z.boolean().default(true),
});

app.post('/api/admin/rules', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required rule fields.' });
    return;
  }
  try {
    const rule = await createConversationRule(parsed.data);
    res.status(201).json({ rule });
  } catch {
    res.status(500).json({ error: 'Unable to create rule.' });
  }
});

app.put('/api/admin/rules/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid rule ID.' });
    return;
  }
  const parsed = ruleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rule fields.' });
    return;
  }
  try {
    const rule = await updateConversationRule(id, parsed.data);
    if (!rule) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    res.json({ rule });
  } catch {
    res.status(500).json({ error: 'Unable to update rule.' });
  }
});

app.delete('/api/admin/rules/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid rule ID.' });
    return;
  }
  try {
    const deleted = await deleteConversationRule(id);
    if (!deleted) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete rule.' });
  }
});

// Admin user blocking & per-user time limit management
const adminUserPatchSchema = z.object({
  isBlocked: z.boolean().optional(),
  timeLimitMinutes: z.number().int().min(0).max(100000).optional(),
  resetUsedTime: z.boolean().optional(),
});

app.patch('/api/admin/users/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminUserPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update.' });
    return;
  }
  try {
    const patch: {
      isBlocked?: boolean;
      timeLimitSeconds?: number;
      totalSecondsUsed?: number;
    } = {};
    if (typeof parsed.data.isBlocked === 'boolean') {
      patch.isBlocked = parsed.data.isBlocked;
    }
    if (typeof parsed.data.timeLimitMinutes === 'number') {
      patch.timeLimitSeconds = Math.round(parsed.data.timeLimitMinutes * 60);
    }
    if (parsed.data.resetUsedTime) {
      patch.totalSecondsUsed = 0;
    }
    const user = await updateUserIdentityByAdmin(id, patch);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'admin_user_updated',
      details: `User #${id} (${user.email}) blocked=${user.isBlocked} limit=${Math.round(
        user.timeLimitSeconds / 60,
      )}m`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ user });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id error:', error);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

// Admin 4-digit Coupon Card CRUD
const couponCreateSchema = z.object({
  minutesGranted: z.number().int().min(0).max(10000).default(15),
  maxUses: z.number().int().min(1).max(10000).default(1),
  note: z.string().trim().max(120).nullable().optional(),
  customCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Custom code must be exactly 4 digits.')
    .nullable()
    .optional(),
  planId: z.number().int().positive().nullable().optional(),
  grantsThemeStyle: z.boolean().optional(),
  grantsBrowserAccess: z.boolean().optional(),
  accessDurationDays: z.number().int().min(0).max(3650).optional(),
});

app.post('/api/admin/coupons', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = couponCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter valid minutes (0–10000) and optional 4-digit code.' });
    return;
  }
  try {
    const coupon = await createCouponCard(parsed.data);
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'coupon_created',
      details: `Generated 4-digit coupon ${coupon.code} (${coupon.minutesGranted} min, theme=${coupon.grantsThemeStyle}, browser=${coupon.grantsBrowserAccess}, max ${coupon.maxUses} uses)`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.status(201).json({ coupon });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to generate coupon card.';
    res.status(400).json({ error: msg });
  }
});

app.patch('/api/admin/coupons/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const isActive = Boolean(req.body?.isActive);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }
  try {
    const coupon = await toggleCouponCardActive(id, isActive);
    if (!coupon) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ coupon });
  } catch {
    res.status(500).json({ error: 'Unable to update coupon.' });
  }
});

app.delete('/api/admin/coupons/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }
  try {
    const deleted = await deleteCouponCard(id);
    if (!deleted) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete coupon.' });
  }
});

// Admin Known Faces Shelf CRUD
const DATA_URL_IMAGE_RE = /^data:(image\/(?:jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/;

const faceCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  imageDataUrl: z
    .string()
    .min(64)
    .max(1_200_000)
    .refine((val) => DATA_URL_IMAGE_RE.test(val), 'Upload a valid JPEG, PNG, or WebP photo.'),
});

app.post('/api/admin/faces', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = faceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a name and valid photo (JPEG, PNG, or WebP).' });
    return;
  }
  try {
    const mimeMatch = parsed.data.imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const face = await createKnownFace({
      name: parsed.data.name,
      imageDataUrl: parsed.data.imageDataUrl,
      mimeType,
    });
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'known_face_added',
      details: `Added saved face "${face.name}"`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.status(201).json({ face });
  } catch {
    res.status(500).json({ error: 'Unable to save face photo.' });
  }
});

const faceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  imageDataUrl: z
    .string()
    .min(64)
    .max(1_200_000)
    .refine((val) => DATA_URL_IMAGE_RE.test(val), 'Upload a valid JPEG, PNG, or WebP photo.')
    .optional(),
});

app.patch('/api/admin/faces/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid face ID.' });
    return;
  }
  const parsed = faceUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid face update fields.' });
    return;
  }
  try {
    const patch: { name?: string; imageDataUrl?: string; mimeType?: string } = {};
    if (parsed.data.name) patch.name = parsed.data.name;
    if (parsed.data.imageDataUrl) {
      const mimeMatch = parsed.data.imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/);
      patch.imageDataUrl = parsed.data.imageDataUrl;
      patch.mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    }
    const face = await updateKnownFace(id, patch);
    if (!face) {
      res.status(404).json({ error: 'Face entry not found.' });
      return;
    }
    res.json({ face });
  } catch {
    res.status(500).json({ error: 'Unable to update face entry.' });
  }
});

app.delete('/api/admin/faces/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid face ID.' });
    return;
  }
  try {
    const deleted = await deleteKnownFace(id);
    if (!deleted) {
      res.status(404).json({ error: 'Face entry not found.' });
      return;
    }
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'known_face_deleted',
      details: `Deleted saved face #${id}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete face entry.' });
  }
});

app.post('/api/admin/cleanup', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getAiSettings();
    const result = await runSixMonthRetentionCleanup(settings.retentionDays);
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'retention_cleanup_run',
      details: `Removed ${result.deletedMessages} messages, ${result.deletedCalls} calls, ${result.deletedInactiveUsers} inactive accounts, ${result.deletedBrowserTasks} browser tasks`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json(result);
  } catch (error) {
    console.error('POST /api/admin/cleanup error:', error);
    res.status(500).json({ error: 'Unable to run cleanup.' });
  }
});

app.post('/api/admin/cleanup-24h', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const result = await runTwentyFourHourChatCleanup();
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'chat_24h_cleanup_run',
      details: `Removed ${result.deletedMessages} expired messages and ${result.deletedCalls} expired calls`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json(result);
  } catch (error) {
    console.error('POST /api/admin/cleanup-24h error:', error);
    res.status(500).json({ error: 'Unable to run 24-hour chat cleanup.' });
  }
});

const adminIntelligencePatchSchema = z.object({
  displayName: z.string().trim().max(80).nullable().optional(),
  communicationStyle: z.string().trim().max(40).optional(),
  preferredLanguage: z.string().trim().max(20).optional(),
  preferredResponseStyle: z.string().trim().max(40).optional(),
  flirtComfortLevel: z.enum(['low', 'playful', 'romantic']).optional(),
  personalizationSummary: z.string().trim().max(500).optional(),
  interests: z.array(z.string().trim().max(48)).max(20).optional(),
  favouriteTopics: z.array(z.string().trim().max(48)).max(20).optional(),
});

app.patch('/api/admin/intelligence/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid intelligence profile ID.' });
    return;
  }
  const parsed = adminIntelligencePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid personalization profile fields.' });
    return;
  }
  try {
    const updated = await updateIntelligenceProfileByAdmin(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Intelligence profile not found.' });
      return;
    }
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'admin_intelligence_updated',
      details: `Updated user intelligence profile #${id} (${updated.profileKey})`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ profile: updated });
  } catch (error) {
    console.error('PATCH /api/admin/intelligence/:id error:', error);
    res.status(500).json({ error: 'Unable to update intelligence profile.' });
  }
});

app.delete('/api/admin/intelligence/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid intelligence profile ID.' });
    return;
  }
  try {
    const deleted = await deleteIntelligenceProfileById(id);
    if (!deleted) {
      res.status(404).json({ error: 'Intelligence profile not found.' });
      return;
    }
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'admin_intelligence_deleted',
      details: `Deleted user intelligence profile #${id}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/admin/intelligence/:id error:', error);
    res.status(500).json({ error: 'Unable to delete intelligence profile.' });
  }
});

// ===== Autonomous Cloud Browser REST Endpoints =====

app.get('/api/browser/status', async (_req: Request, res: Response) => {
  try {
    const state = await sharedBrowserAgent.getSnapshot();
    res.json({ state });
  } catch (error) {
    console.error('GET /api/browser/status error:', error);
    res.status(500).json({ error: 'Unable to fetch browser status.' });
  }
});

app.get('/api/browser/history', async (_req: Request, res: Response) => {
  try {
    await purgeBrowserTasksAfterOneDay();
    const rows = await listBrowserTasks(20);
    const history = rows.map((row) => {
      let stepsCount = 0;
      try {
        const parsed = JSON.parse(row.stepsJson);
        if (Array.isArray(parsed)) stepsCount = parsed.length;
      } catch {
        stepsCount = 0;
      }
      return {
        id: row.id,
        goal: row.goal,
        status: row.status,
        currentUrl: row.currentUrl,
        summary: row.summary,
        stepsCount,
        screenshotDataUrl: null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
    res.json({ history });
  } catch (error) {
    console.error('GET /api/browser/history error:', error);
    res.status(500).json({ error: 'Unable to fetch browser task history.' });
  }
});

const browserTaskSchema = z.object({
  goal: z.string().trim().min(2).max(500),
  conversationContext: z.string().trim().max(900).optional(),
});

app.post('/api/browser/task', async (req: Request, res: Response) => {
  const parsed = browserTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a clear browser instruction (2–500 chars).' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    const clientIp = extractClientIp(req);
    const rawDeviceHeader =
      (typeof req.headers['x-device-session-key'] === 'string' && req.headers['x-device-session-key']) ||
      (typeof req.headers['x-device-id'] === 'string' && req.headers['x-device-id']) ||
      '';
    const deviceId = rawDeviceHeader.trim() || null;

    // Also accept signed admin bearer token on browser tasks so Admins are 100% exempt
    const rawAuth = req.headers.authorization;
    const verifiedAdmin =
      rawAuth && rawAuth.startsWith('Bearer ') ? verifyAdminToken(rawAuth.slice(7).trim()) : null;

    const entitlements = await getUserEntitlements({
      userId: identity?.userId ?? null,
      guestSessionId: identity?.guestSessionId ?? null,
      userEmail: identity?.userEmail ?? verifiedAdmin?.email ?? null,
      userRole: identity?.userRole ?? verifiedAdmin?.role ?? null,
      isVerifiedAdmin: Boolean(verifiedAdmin),
      ipAddress: clientIp,
      deviceId,
    });

    let freeBrowserQuota: { used: number; limit: number; remaining: number } | undefined;
    if (
      entitlements.subscriptionsEnabled !== false &&
      !entitlements.isAdmin &&
      !entitlements.hasPaidBrowserPlan
    ) {
      if (entitlements.browserRequiresPlan) {
        res.status(403).json({
          error: 'AI Browser Automation requires an active Browser Plan or coupon code.',
          code: 'BROWSER_PLAN_REQUIRED',
        });
        return;
      }
      const consumed = await consumeFreeBrowserQuota({
        ipAddress: clientIp,
        deviceId,
        userId: identity?.userId ?? null,
      });
      if (!consumed.allowed) {
        res.status(403).json({
          error:
            'ഈ ഫോണിന്റെ/IP അഡ്രസ്സിന്റെ 5 സൗജന്യ AI Browser ഉപയോഗ പരിധി കഴിഞ്ഞു. തുടരാൻ Profile → Subscription Plan വഴി ഒരു പ്ലാൻ/കൂപ്പൺ ആക്ടിവേറ്റ് ചെയ്യുക.',
          code: 'FREE_BROWSER_LIMIT_REACHED',
          freeBrowserQuota: {
            used: consumed.used,
            limit: consumed.limit,
            remaining: 0,
          },
        });
        return;
      }
      freeBrowserQuota = {
        used: consumed.used,
        limit: consumed.limit,
        remaining: consumed.remaining,
      };
    }

    const owner = identity
      ? {
          profileKey: identity.profileKey,
          userId: identity.userId,
          guestSessionId: identity.guestSessionId,
          source: 'manual' as const,
        }
      : undefined;
    const result = await sharedBrowserAgent.runTask(parsed.data.goal, owner, {
      conversationContext: parsed.data.conversationContext,
    });
    res.json({ ...result, freeBrowserQuota });
  } catch (error) {
    console.error('POST /api/browser/task error:', error);
    res.status(500).json({ error: 'Unable to launch autonomous browser task.' });
  }
});

// Owner-Isolated Smart Credential Vault (never returns plaintext passwords)
const vaultCredentialSchema = z.object({
  websiteName: z.string().trim().min(1).max(120).optional(),
  websiteUrl: z.string().trim().min(3).max(500),
  username: z.string().trim().max(160).nullable().optional(),
  email: z.string().trim().max(160).nullable().optional(),
  phoneNumber: z.string().trim().max(60).nullable().optional(),
  password: z.string().max(300).optional(),
  accountMetadataJson: z.string().max(4000).optional(),
  registrationStatus: z.enum(['unknown', 'registered', 'pending']).optional(),
  loginStatus: z.enum(['unknown', 'logged_in', 'logged_out']).optional(),
});

app.get('/api/browser/credentials', async (req: Request, res: Response) => {
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const credentials = await listUserWebsiteCredentials(identity.profileKey);
    res.json({ credentials });
  } catch (error) {
    console.error('GET /api/browser/credentials error:', error);
    res.status(500).json({ error: 'Unable to load saved website credentials.' });
  }
});

app.post('/api/browser/credentials', async (req: Request, res: Response) => {
  const parsed = vaultCredentialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid website URL and optional account fields.' });
    return;
  }
  const domain = normalizeDomainKey(parsed.data.websiteUrl);
  if (!domain) {
    res.status(400).json({ error: 'Enter a valid website domain or URL.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    let parsedMeta: Record<string, unknown> | undefined;
    if (parsed.data.accountMetadataJson) {
      try {
        const obj = JSON.parse(parsed.data.accountMetadataJson) as unknown;
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsedMeta = obj as Record<string, unknown>;
        }
      } catch {
        parsedMeta = undefined;
      }
    }
    const credential = await upsertUserWebsiteCredential({
      profileKey: identity.profileKey,
      userId: identity.userId,
      guestSessionId: identity.guestSessionId,
      domain,
      siteName: parsed.data.websiteName || domain,
      loginUrl: /^https?:\/\//i.test(parsed.data.websiteUrl)
        ? parsed.data.websiteUrl
        : `https://${domain}`,
      username: parsed.data.username ?? undefined,
      email: parsed.data.email ?? undefined,
      phoneNumber: parsed.data.phoneNumber ?? undefined,
      passwordPlain:
        parsed.data.password && parsed.data.password.length > 0 ? parsed.data.password : undefined,
      accountMetadata: parsedMeta,
      registrationStatus: parsed.data.registrationStatus,
      loginStatus:
        parsed.data.loginStatus === 'logged_in' || parsed.data.loginStatus === 'logged_out'
          ? parsed.data.loginStatus
          : undefined,
    });
    res.status(201).json({ credential });
  } catch (error) {
    console.error('POST /api/browser/credentials error:', error);
    res.status(500).json({ error: 'Unable to save website credential.' });
  }
});

app.delete('/api/browser/credentials/:id', async (req: Request, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid credential ID.' });
    return;
  }
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    await deleteUserWebsiteCredential(id, identity.profileKey);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/browser/credentials/:id error:', error);
    res.status(500).json({ error: 'Unable to delete saved credential.' });
  }
});

app.get('/api/browser/explorations', async (req: Request, res: Response) => {
  try {
    const identity = await resolveBrowserIdentity(req);
    if (!identity) {
      res.status(400).json({ error: 'Missing user or guest session identifier.' });
      return;
    }
    const explorations = await listWebsiteExplorations(identity.profileKey);
    res.json({ explorations });
  } catch (error) {
    console.error('GET /api/browser/explorations error:', error);
    res.status(500).json({ error: 'Unable to load website explorations.' });
  }
});

app.get('/api/browser/queue', (_req: Request, res: Response) => {
  res.json({ queue: sharedBrowserAgent.getTaskQueue() });
});

app.delete('/api/browser/queue', (_req: Request, res: Response) => {
  sharedBrowserAgent.clearQueuedTasks();
  scheduleBrowserBroadcast();
  res.json({ ok: true, queue: [] });
});

const analyzeDocSchema = z.object({
  filename: z.string().min(1).max(160),
  mimeType: z.string().max(120).default('application/octet-stream'),
  base64Data: z.string().min(1).max(11_500_000),
  question: z.string().max(400).optional(),
});

app.post(
  '/api/browser/analyze-document',
  express.json({ limit: '12mb' }),
  async (req: Request, res: Response) => {
    try {
      const parsed = analyzeDocSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid document upload payload.' });
        return;
      }
      const identity = await resolveBrowserIdentity(req).catch(() => null);
      const result = await analyzeUploadedDocument(parsed.data);
      void writeAuditLog({
        actorEmail: identity?.profileKey || 'guest-browser',
        action: 'browser_document_analyzed',
        details: `file=${result.filename} type=${result.fileType} bytes=${result.sizeBytes}`,
      });
      res.json({ ok: true, result });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to analyze document.';
      const status = msg.includes('429') || /rate limit|quota/i.test(msg) ? 429 : 400;
      res.status(status).json({ error: msg });
    }
  },
);

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

app.get('/api/browser/export-findings', async (req: Request, res: Response) => {
  try {
    const format = String(req.query['format'] || 'csv').toLowerCase();
    const state = await sharedBrowserAgent.getSnapshot();
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="farzana-browser-findings.json"');
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            goal: state.goal,
            url: state.url,
            title: state.title,
            findings: state.collectedFindings,
            steps: state.steps.map((s) => ({
              step: s.step,
              action: s.action,
              statusLabel: s.statusLabel,
              detail: s.detail,
              url: s.url,
              ok: s.ok,
              timestamp: s.timestamp,
            })),
          },
          null,
          2,
        ),
      );
      return;
    }

    const lines: string[] = [
      'Type,Step,Action,Status,URL,Detail,Timestamp',
      ...state.collectedFindings.map((finding, idx) =>
        [
          escapeCsvCell('finding'),
          escapeCsvCell(String(idx + 1)),
          escapeCsvCell('finding'),
          escapeCsvCell('ok'),
          escapeCsvCell(state.url || ''),
          escapeCsvCell(finding),
          escapeCsvCell(new Date().toISOString()),
        ].join(','),
      ),
      ...state.steps.map((s) =>
        [
          escapeCsvCell('step'),
          escapeCsvCell(String(s.step)),
          escapeCsvCell(s.action),
          escapeCsvCell(s.ok ? 'ok' : 'error'),
          escapeCsvCell(s.url || ''),
          escapeCsvCell(s.detail || s.statusLabel),
          escapeCsvCell(s.timestamp),
        ].join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="farzana-browser-findings.csv"');
    res.send(lines.join('\r\n'));
  } catch (error) {
    console.error('GET /api/browser/export-findings error:', error);
    res.status(500).json({ error: 'Unable to export findings.' });
  }
});

app.get('/api/browser/audit-logs', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const overview = await getAdminDataOverview();
    const logs = overview.auditLogs.filter((l) => l.action.startsWith('browser_'));
    res.json({ logs });
  } catch (error) {
    console.error('GET /api/browser/audit-logs error:', error);
    res.status(500).json({ error: 'Unable to load browser audit logs.' });
  }
});

app.post('/api/browser/stop', (_req: Request, res: Response) => {
  sharedBrowserAgent.stopTask();
  scheduleBrowserBroadcast();
  res.json({ stopped: true });
});

app.post('/api/browser/take-control', (_req: Request, res: Response) => {
  sharedBrowserAgent.requestUserTakeControl('manual_pause');
  scheduleBrowserBroadcast();
  res.json({ ok: true, controlMode: sharedBrowserAgent.getControlMode() });
});

app.post('/api/browser/resume', (_req: Request, res: Response) => {
  sharedBrowserAgent.resumeAutonomousControl();
  scheduleBrowserBroadcast();
  res.json({ ok: true, controlMode: sharedBrowserAgent.getControlMode() });
});

app.post('/api/browser/clarification', (req: Request, res: Response) => {
  const raw = req.body?.answer;
  if (raw === null) {
    sharedBrowserAgent.resolveClarification(null);
    scheduleBrowserBroadcast();
    res.json({ ok: true, cancelled: true });
    return;
  }
  const answer = typeof raw === 'string' ? raw.trim().slice(0, 200) : '';
  sharedBrowserAgent.resolveClarification(answer || null);
  scheduleBrowserBroadcast();
  res.json({ ok: true });
});

app.post('/api/browser/approval', (req: Request, res: Response) => {
  const approved = Boolean(req.body?.approved);
  sharedBrowserAgent.resolveApproval(approved);
  res.json({ ok: true, approved });
});

app.post('/api/browser/input', (req: Request, res: Response) => {
  const rawValues = req.body?.values;
  if (rawValues === null) {
    sharedBrowserAgent.resolveUserInput(null);
    res.json({ ok: true, cancelled: true });
    return;
  }
  if (!rawValues || typeof rawValues !== 'object' || Array.isArray(rawValues)) {
    res.status(400).json({ error: 'Invalid input payload.' });
    return;
  }
  const cleanValues: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawValues as Record<string, unknown>)) {
    if (typeof val === 'string') {
      cleanValues[key.slice(0, 64)] = val.slice(0, 500);
    }
  }
  sharedBrowserAgent.resolveUserInput(cleanValues);
  res.json({ ok: true });
});

app.get('/api/browser/bridge-info', (_req: Request, res: Response) => {
  res.json(sharedBrowserBridge.getInfo());
});

app.post('/api/browser/bridge-rotate', (_req: Request, res: Response) => {
  const pairingCode = sharedBrowserBridge.rotatePairingCode();
  scheduleBrowserBroadcast();
  res.json({ ok: true, pairingCode });
});

app.post('/api/browser/bridge-disconnect', (_req: Request, res: Response) => {
  sharedBrowserBridge.disconnect();
  scheduleBrowserBroadcast();
  res.json({ ok: true });
});

app.post('/api/browser/navigate', async (req: Request, res: Response) => {
  if (sharedBrowserAgent.getControlMode() === 'autonomous') {
    res.status(409).json({
      error: 'AI is controlling the browser. Tap Pause / Take Control first.',
      blockedByAutonomous: true,
    });
    return;
  }
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!rawUrl || rawUrl.length > 1000) {
    res.status(400).json({ error: 'Enter a valid website URL or search term.' });
    return;
  }
  try {
    const result = await sharedBrowserAgent.navigateFromUser(rawUrl);
    scheduleBrowserBroadcast();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to open site.' });
  }
});

app.post('/api/browser/interact', async (req: Request, res: Response) => {
  if (sharedBrowserAgent.getControlMode() === 'autonomous') {
    res.status(409).json({
      error: 'AI is controlling the browser. Tap Pause / Take Control first.',
      blockedByAutonomous: true,
    });
    return;
  }
  const kind = req.body?.type;
  try {
    if (kind === 'click') {
      const x = Number(req.body?.x);
      const y = Number(req.body?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        res.status(400).json({ error: 'Invalid coordinates.' });
        return;
      }
      const result = await sharedBrowserAgent.handleUserClick(x, y);
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'text') {
      const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 500) : '';
      const pressEnter = Boolean(req.body?.pressEnter);
      const result = await sharedBrowserAgent.handleUserType(text, pressEnter);
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'key') {
      const key = typeof req.body?.key === 'string' ? req.body.key.slice(0, 32) : 'Enter';
      const result = await sharedBrowserAgent.handleUserKey(key);
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'scroll') {
      const deltaY = Number(req.body?.deltaY);
      if (!Number.isFinite(deltaY)) {
        res.status(400).json({ error: 'Invalid scroll delta.' });
        return;
      }
      const result = await sharedBrowserAgent.handleUserScroll(deltaY);
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'back') {
      const result = await sharedBrowserAgent.handleUserGoBack();
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'forward') {
      const result = await sharedBrowserAgent.handleUserGoForward();
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'reload') {
      const result = await sharedBrowserAgent.handleUserReload();
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    if (kind === 'home') {
      const result = await sharedBrowserAgent.handleUserGoHome();
      scheduleBrowserBroadcast();
      res.json(result);
      return;
    }
    res.status(400).json({ error: 'Unsupported interaction type.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Interaction failed.' });
  }
});

// ===== Real-Time WebSockets (/api/live, /api/browser/ws & /api/browser/bridge-ws) =====

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const presenceWss = new WebSocketServer({ noServer: true });
const browserWss = new WebSocketServer({ noServer: true });
const bridgeWss = new WebSocketServer({ noServer: true });
const activeLiveSockets = new Set<WebSocket>();
const presenceClients = new Map<string, WebSocket>();

function closeAllLiveVoiceSockets(reason: string) {
  for (const liveWs of activeLiveSockets) {
    try {
      safeWsSend(liveWs, { type: 'maintenance', message: reason });
      liveWs.close();
    } catch {
      // ignore closed sockets
    }
  }
}

function broadcastPresenceConfigRefresh() {
  const payload = JSON.stringify({ type: 'config_updated', timestamp: new Date().toISOString() });
  for (const client of presenceClients.values()) {
    if (client.readyState === client.OPEN) {
      client.send(payload);
    }
  }
}

registerLiveRuntimeStatsProvider({
  getActiveLiveCalls: () => activeLiveSockets.size,
  getReadyPresenceClients: () => presenceClients.size,
  broadcastConfigUpdate: broadcastPresenceConfigRefresh,
  closeAllLiveCalls: closeAllLiveVoiceSockets,
});

presenceWss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  const telemetry = parseClientTelemetry(req.headers, req.socket.remoteAddress);
  let sessionKey = `presence_${Math.random().toString(36).slice(2, 12)}`;
  let userId: number | null = null;
  let userEmail: string | null = null;
  let displayName: string | null = null;
  let role: 'super_admin' | 'admin' | 'user' | 'guest' = 'guest';
  let guestSessionId: string | null = null;

  safeWsSend(ws, {
    type: 'connected',
    ready: true,
    timestamp: new Date().toISOString(),
  });

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        sessionKey?: string;
        idToken?: string;
        guestSessionId?: string;
      };
      if (msg.type === 'ping') {
        safeWsSend(ws, { type: 'pong', ready: true, timestamp: new Date().toISOString() });
        void upsertAccessSession({
          sessionKey,
          userId,
          guestSessionId,
          userEmail,
          displayName,
          role,
          ipAddress: telemetry.ipAddress,
          countryCode: telemetry.countryCode,
          countryName: telemetry.countryName,
          region: telemetry.region,
          city: telemetry.city,
          browser: telemetry.browser,
          os: telemetry.os,
          deviceType: telemetry.deviceType,
          userAgent: telemetry.userAgent,
          status: 'online',
        }).catch(() => {});
        return;
      }

      if (msg.type === 'hello') {
        if (typeof msg.sessionKey === 'string' && msg.sessionKey.trim()) {
          const prev = presenceClients.get(msg.sessionKey.trim());
          if (prev && prev !== ws && prev.readyState === prev.OPEN) {
            try {
              prev.close(4000, 'replaced_by_newer_session');
            } catch {
              // ignore
            }
          }
          sessionKey = msg.sessionKey.trim().slice(0, 120);
        }
        presenceClients.set(sessionKey, ws);
        if (typeof msg.guestSessionId === 'string' && GUEST_SESSION_RE.test(msg.guestSessionId.trim())) {
          guestSessionId = msg.guestSessionId.trim().slice(0, 80);
        }
        if (msg.idToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(msg.idToken);
            userEmail = decoded.email || null;
            displayName = decoded.name || null;
            role = isSuperAdminEmail(userEmail) ? 'super_admin' : 'user';
            const dbUser = await getOrCreateUser({
              uid: decoded.uid,
              email: decoded.email || '',
              displayName: decoded.name || null,
              photoUrl: decoded.picture || null,
            });
            userId = dbUser.id;
          } catch {
            // guest fallback
          }
        }

        const [settings, netBlock] = await Promise.all([
          getAiSettings().catch(() => null),
          checkNetworkSecurityBlock({
            ipAddress: telemetry.ipAddress,
            countryCode: telemetry.countryCode,
          }).catch(() => ({ blocked: false as const })),
        ]);

        if (netBlock.blocked) {
          safeWsSend(ws, {
            type: 'blocked',
            ready: false,
            message: netBlock.reason || 'Access restricted from this network or country.',
          });
          void upsertAccessSession({
            sessionKey,
            userId,
            guestSessionId,
            userEmail,
            displayName,
            role,
            ipAddress: telemetry.ipAddress,
            countryCode: telemetry.countryCode,
            countryName: telemetry.countryName,
            region: telemetry.region,
            city: telemetry.city,
            browser: telemetry.browser,
            os: telemetry.os,
            deviceType: telemetry.deviceType,
            userAgent: telemetry.userAgent,
            status: 'blocked',
          }).catch(() => {});
          return;
        }

        void upsertAccessSession({
          sessionKey,
          userId,
          guestSessionId,
          userEmail,
          displayName,
          role,
          ipAddress: telemetry.ipAddress,
          countryCode: telemetry.countryCode,
          countryName: telemetry.countryName,
          region: telemetry.region,
          city: telemetry.city,
          browser: telemetry.browser,
          os: telemetry.os,
          deviceType: telemetry.deviceType,
          userAgent: telemetry.userAgent,
          status: 'online',
        }).catch(() => {});

        safeWsSend(ws, {
          type: 'ready',
          ready: !(settings?.maintenanceMode) && (settings?.liveVoiceEnabled ?? true),
          maintenanceMode: settings?.maintenanceMode ?? false,
          liveVoiceEnabled: settings?.liveVoiceEnabled ?? true,
          voiceConfig: {
            voiceSpeed: settings?.voiceSpeed ?? 98,
            voicePitch: settings?.voicePitch ?? 100,
            voiceVolume: settings?.voiceVolume ?? 100,
          },
          role,
          timestamp: new Date().toISOString(),
        });
      }
    } catch {
      // ignore malformed presence frames
    }
  });

  ws.on('close', () => {
    if (presenceClients.get(sessionKey) === ws) {
      presenceClients.delete(sessionKey);
      void markAccessSessionOffline(sessionKey, userId).catch(() => {});
    }
  });
});

server.on('upgrade', (request, socket, head) => {
  let pathname = '';
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(request.url || '/', 'http://localhost');
    pathname = parsedUrl.pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname === '/api/live') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
    return;
  }
  if (pathname === '/api/presence') {
    presenceWss.handleUpgrade(request, socket, head, (ws) => {
      presenceWss.emit('connection', ws, request);
    });
    return;
  }
  if (pathname === '/api/browser/ws') {
    browserWss.handleUpgrade(request, socket, head, (ws) => {
      browserWss.emit('connection', ws, request);
    });
    return;
  }
  if (pathname === '/api/browser/bridge-ws') {
    const code = parsedUrl?.searchParams.get('code') ?? null;
    bridgeWss.handleUpgrade(request, socket, head, (ws) => {
      sharedBrowserBridge.handleConnection(ws, code);
    });
    return;
  }
  // Leave Vite HMR or unknown upgrades untouched
});

let browserBroadcastTimer: NodeJS.Timeout | null = null;
const broadcastBrowserStateNow = async () => {
  if (browserWss.clients.size === 0) return;
  try {
    const state = await sharedBrowserAgent.getSnapshot();
    const payload = JSON.stringify({ type: 'state', state });
    for (const client of browserWss.clients) {
      if (client.readyState === client.OPEN) {
        client.send(payload);
      }
    }
  } catch (err) {
    console.error('[BrowserWS] Broadcast failed:', err);
  }
};

const scheduleBrowserBroadcast = () => {
  if (browserBroadcastTimer) return;
  browserBroadcastTimer = setTimeout(() => {
    browserBroadcastTimer = null;
    void broadcastBrowserStateNow();
  }, 220);
};

sharedBrowserAgent.on('update', scheduleBrowserBroadcast);

sharedBrowserAgent.on(
  'task_finished',
  (payload: {
    goal: string;
    status: string;
    summary: string;
    url?: string;
    findings?: string[];
  }) => {
    const owner = activeBrowserTaskOwner;
    if (!owner) return;
    activeBrowserTaskOwner = null;
    void (async () => {
      try {
        await addUserBrowserHistory({
          profileKey: owner.profileKey,
          userId: owner.userId,
          guestSessionId: owner.guestSessionId,
          taskId: owner.taskId ?? null,
          goal: payload.goal,
          targetUrl: payload.url || null,
          status: payload.status,
          summary: payload.summary,
          findings: payload.findings ?? [],
          source: owner.source,
        });
        const domain = extractDomainSafe(payload.url);
        if (domain) {
          await upsertUserBrowserCookie({
            profileKey: owner.profileKey,
            userId: owner.userId,
            guestSessionId: owner.guestSessionId,
            domain,
            cookieCount: 1,
            sessionLabel: 'Site session',
          });
        }
      } catch (err) {
        console.error('[BrowserHistory] Persist failed:', err);
      }
    })();
  },
);

browserWss.on('connection', (ws: WebSocket) => {
  void sharedBrowserAgent.getSnapshot().then((state) => {
    safeWsSend(ws, { type: 'state', state });
  });

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        goal?: string;
        approved?: boolean;
        values?: Record<string, string> | null;
      };

      switch (msg.type) {
        case 'task':
          if (typeof msg.goal === 'string' && msg.goal.trim().length >= 2) {
            await sharedBrowserAgent.runTask(msg.goal.trim().slice(0, 500));
          }
          break;
        case 'stop':
          sharedBrowserAgent.stopTask();
          break;
        case 'take_control':
          sharedBrowserAgent.requestUserTakeControl('manual_pause');
          break;
        case 'resume':
          sharedBrowserAgent.resumeAutonomousControl();
          break;
        case 'clarification': {
          const ans = (msg as { answer?: unknown }).answer;
          sharedBrowserAgent.resolveClarification(typeof ans === 'string' ? ans.slice(0, 200) : null);
          break;
        }
        case 'approval':
          sharedBrowserAgent.resolveApproval(Boolean(msg.approved));
          break;
        case 'submit_input': {
          if (msg.values === null) {
            sharedBrowserAgent.resolveUserInput(null);
          } else if (msg.values && typeof msg.values === 'object' && !Array.isArray(msg.values)) {
            const cleanValues: Record<string, string> = {};
            for (const [k, v] of Object.entries(msg.values)) {
              if (typeof v === 'string') {
                cleanValues[k.slice(0, 64)] = v.slice(0, 500);
              }
            }
            sharedBrowserAgent.resolveUserInput(cleanValues);
          }
          break;
        }
        case 'screenshot':
          if (!sharedBrowserAgent.isUsingMyBrowser()) {
            await sharedBrowserAgent.browser.captureAndEmitScreenshot();
          }
          break;
        case 'user_scroll': {
          const deltaY = Number((msg as { deltaY?: unknown }).deltaY);
          if (Number.isFinite(deltaY)) {
            await sharedBrowserAgent.handleUserScroll(deltaY);
          }
          break;
        }
        case 'user_key': {
          const key = (msg as { key?: unknown }).key;
          if (typeof key === 'string' && key.trim()) {
            await sharedBrowserAgent.handleUserKey(key.trim().slice(0, 32));
          }
          break;
        }
        case 'user_back':
          await sharedBrowserAgent.handleUserGoBack();
          break;
        case 'user_forward':
          await sharedBrowserAgent.handleUserGoForward();
          break;
        case 'user_reload':
          await sharedBrowserAgent.handleUserReload();
          break;
        case 'user_home':
          await sharedBrowserAgent.handleUserGoHome();
          break;
        case 'close_browser':
          sharedBrowserAgent.stopTask();
          await sharedBrowserAgent.browser.closeBrowser();
          break;
      }
      scheduleBrowserBroadcast();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Browser command failed.';
      safeWsSend(ws, { type: 'error', message });
    }
  });
});

const lookupWikipediaTool: FunctionDeclaration = {
  name: 'lookupWikipedia',
  description:
    'Search Wikipedia for any person, place, monument (like Burj Khalifa), historical event, city, or visual topic to display a photo card above the screen.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: 'Clear English Wikipedia title or search topic, e.g. "Burj Khalifa" or "Kerala".',
      },
    },
    required: ['topic'],
  },
};

const showVisualExplanationTool: FunctionDeclaration = {
  name: 'showVisualExplanation',
  description:
    'Display a single active rich visual card synchronized with your spoken answer for ANY topic: location/places intelligence (Google Places API proxy — NEVER shows Google Maps UI), Dubai/global traffic & routes (Google Routes API proxy), Dubai Metro Red & Green Line map & route planner (reference/scheduled), flight status & airports (DXB/DWC/international), Indian Railways/PNR (live only when API configured), cinema/movies (TMDB/Wikipedia; honest seat notice), currency conversion, live weather (Open-Meteo with rain %, UV, hourly & 7-day forecast, sunrise/sunset), date/time/world clocks, mathematics, charts, medical education, science diagrams, flowcharts, timelines, or educational breakdowns. Automatically replaces any previous visual.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      kind: {
        type: Type.STRING,
        description:
          'One of: location, traffic, dubai_metro, railway, cinema, currency, weather, flight, datetime, math, chart, medical, science_diagram, movie, flowchart, timeline, educational',
      },
      topic: {
        type: Type.STRING,
        description: 'Clean English topic or query (e.g. "Dubai Mall", "Dubai Metro Union to Creek", "Kozhikode weather", "Now Playing").',
      },
      title: { type: Type.STRING, description: 'Optional display title.' },
      subtitle: { type: Type.STRING, description: 'Optional concise subtitle.' },
      summary: { type: Type.STRING, description: 'Optional concise educational summary.' },
      amount: { type: Type.NUMBER, description: 'Amount for currency conversion (e.g. 100).' },
      fromCurrency: { type: Type.STRING, description: '3-letter source currency code (e.g. USD).' },
      toCurrency: { type: Type.STRING, description: '3-letter target currency code (e.g. INR).' },
      location: { type: Type.STRING, description: 'City/place for live weather or place search.' },
      origin: { type: Type.STRING, description: 'Origin address/area for traffic route intelligence.' },
      destination: { type: Type.STRING, description: 'Destination address/area for traffic route intelligence.' },
      placeType: { type: Type.STRING, description: 'Optional place category (e.g. restaurant, hotel, hospital, attraction).' },
      avoidTolls: { type: Type.BOOLEAN, description: 'Set true to avoid toll roads in traffic route computation.' },
      fromStation: { type: Type.STRING, description: 'Starting Dubai Metro station (e.g. "Airport Terminal 3", "BurJuman").' },
      toStation: { type: Type.STRING, description: 'Destination Dubai Metro station (e.g. "Dubai Mall", "Creek").' },
      trainNumber: { type: Type.STRING, description: 'Indian Railways 5-digit train number.' },
      pnr: { type: Type.STRING, description: 'Indian Railways 10-digit PNR number.' },
      region: { type: Type.STRING, description: '2-letter region code for cinema listings (e.g. "AE", "IN").' },
      flightNumber: { type: Type.STRING, description: 'Flight IATA code (e.g. AI123, EK530).' },
      departureAirport: { type: Type.STRING, description: 'Departure airport code/name.' },
      arrivalAirport: { type: Type.STRING, description: 'Arrival airport code/name.' },
      targetDate: { type: Type.STRING, description: 'Optional ISO date YYYY-MM-DD for countdown/date diff.' },
      expression: { type: Type.STRING, description: 'Math expression or function of x (e.g. "125*18/100" or "x^2 - 4").' },
      formula: { type: Type.STRING, description: 'Optional math formula string.' },
      plotFunction: { type: Type.BOOLEAN, description: 'Set true to render a function plot.' },
      diagramKey: {
        type: Type.STRING,
        description: 'Optional diagram: solar_system, atom, cell, water_cycle, human_heart, human_body',
      },
      movieYear: { type: Type.STRING, description: 'Optional movie release year.' },
      movieDirector: { type: Type.STRING, description: 'Optional director name.' },
      movieGenre: { type: Type.STRING, description: 'Optional genre.' },
      movieRuntime: { type: Type.STRING, description: 'Optional runtime.' },
      chartType: { type: Type.STRING, description: 'bar, line, area, or pie.' },
      chartUnit: { type: Type.STRING, description: 'Unit label for chart values.' },
      chartPrimaryLabel: { type: Type.STRING, description: 'Primary metric label.' },
      stepsJson: {
        type: Type.STRING,
        description: 'Optional JSON array of short step strings for math/flowchart/medical/educational cards.',
      },
      chartDataJson: {
        type: Type.STRING,
        description: 'Optional JSON array of {"label": string, "value": number} for verified chart data.',
      },
      factsJson: {
        type: Type.STRING,
        description: 'Optional JSON array of {"label": string, "value": string} key facts.',
      },
      timelineJson: {
        type: Type.STRING,
        description: 'Optional JSON array of {"period": string, "event": string} timeline entries.',
      },
    },
    required: ['kind', 'topic'],
  },
};

const clearVisualDisplayTool: FunctionDeclaration = {
  name: 'clearVisualDisplay',
  description:
    'Remove the currently displayed visual card when switching back to simple greetings or casual chat that does not need graphics.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: { type: Type.STRING, description: 'Optional short reason.' },
    },
  },
};

const playAnimalSoundTool: FunctionDeclaration = {
  name: 'playAnimalSoundAndShowCard',
  description:
    'Play a realistic animal sound with audio-synced visual effects and show a high-quality themed photo card of the requested animal (lion, elephant, parrot, dog, cat, cow, tiger, wolf, rooster, duck, frog, goat, sheep, horse, monkey, owl, crow, snake, bird, or any animal).',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      animal: {
        type: Type.STRING,
        description: 'Clean English name of the animal requested by the user, e.g. "lion", "elephant", "parrot", "dog", "cat", "cow".',
      },
      reaction: {
        type: Type.STRING,
        description: 'Short playful reaction tagline in English or Malayalam.',
      },
    },
    required: ['animal'],
  },
};

const setCompanionMoodTool: FunctionDeclaration = {
  name: 'setCompanionMood',
  description:
    'Update Farsana’s animated facial expression and dynamic ambient color theme to match the emotional tone of the conversation.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      mood: {
        type: Type.STRING,
        enum: [
          'neutral',
          'happy',
          'loving',
          'romantic',
          'shy',
          'playful',
          'funny',
          'laughing',
          'surprised',
          'curious',
          'thinking',
          'sad',
          'excited',
          'angry',
          'caring',
          'serious',
        ],
        description: 'The emotional mood Farsana should visibly express right now.',
      },
    },
    required: ['mood'],
  },
};

const identifyFaceTool: FunctionDeclaration = {
  name: 'identifyFaceAndExpression',
  description:
    'Inspect the live camera photo of the caller right now, match their face against admin-saved photos, and read their facial expression/mood.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      question: {
        type: Type.STRING,
        description: 'What the caller asked about their identity or expression.',
      },
    },
  },
};

const inspectLiveCameraTool: FunctionDeclaration = {
  name: 'inspectLiveCamera',
  description:
    'Look directly at the latest live camera frame (front or back camera) to accurately describe objects, read text/labels/signs, check clothing/room/surroundings, or answer "what do you see?" / "നോക്കി പറയൂ" / "ഇതെന്താണ്?" during a live call.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      question: {
        type: Type.STRING,
        description: 'The exact question about what is visible in the live camera.',
      },
    },
  },
};

const generatePdfDocumentTool: FunctionDeclaration = {
  name: 'generatePdfDocument',
  description:
    'Generate a real downloadable PDF with professional layout, Malayalam & English Unicode font support, headings, bullets, callout boxes, comparison/data tables, and page numbers, then display a PDF preview/download card.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: 'Document title.' },
      subtitle: { type: Type.STRING, description: 'Optional subtitle.' },
      filename: { type: Type.STRING, description: 'Short filename without or with .pdf.' },
      sections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            heading: { type: Type.STRING },
            body: { type: Type.STRING },
            bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
            callout: { type: Type.STRING },
            tableHeaders: { type: Type.ARRAY, items: { type: Type.STRING } },
            tableRows: {
              type: Type.ARRAY,
              items: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      },
    },
    required: ['title', 'sections'],
  },
};

const generateZipArchiveTool: FunctionDeclaration = {
  name: 'generateZipArchive',
  description:
    'Bundle multiple files (HTML, CSS, JS, text notes, code, CSV, JSON) into a real extractable ZIP archive and display a ZIP download card.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      filename: { type: Type.STRING, description: 'ZIP filename e.g. my_project.zip.' },
      title: { type: Type.STRING, description: 'Short card title.' },
      files: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Relative file path inside ZIP e.g. index.html' },
            content: { type: Type.STRING, description: 'Full text content of the file.' },
          },
          required: ['name', 'content'],
        },
      },
    },
    required: ['filename', 'files'],
  },
};

const generateDownloadableFileTool: FunctionDeclaration = {
  name: 'generateDownloadableFile',
  description:
    'Create a real downloadable file in XLSX (Excel), CSV, DOCX (Word), TXT, HTML, or JSON format and display a smart download card.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      format: { type: Type.STRING, enum: ['xlsx', 'csv', 'docx', 'txt', 'html', 'json'] },
      filename: { type: Type.STRING },
      title: { type: Type.STRING },
      content: { type: Type.STRING },
      headers: { type: Type.ARRAY, items: { type: Type.STRING } },
      rows: {
        type: Type.ARRAY,
        items: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    required: ['format', 'filename'],
  },
};

const openImageStudioTool: FunctionDeclaration = {
  name: 'openImageStudio',
  description:
    'Open the interactive AI Image Generation & Editing Studio card on screen with upload photo button, camera capture, quota & coupon display, preview, and download.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: { type: Type.STRING, enum: ['generate', 'edit'] },
      prompt: { type: Type.STRING, description: 'Initial image prompt or edit instruction.' },
      title: { type: Type.STRING, description: 'Short card title.' },
    },
    required: ['mode'],
  },
};

const annotateBrowserScreenTool: FunctionDeclaration = {
  name: 'annotateBrowserScreen',
  description:
    'Draw live glowing circles, directional arrows, highlight boxes, and explanation tooltips directly on top of the live browser screenshot to show the user where a button or element is located.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      annotations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING, enum: ['circle', 'arrow', 'box', 'label'] },
            x: { type: Type.NUMBER, description: 'Normalized 0..1 horizontal position.' },
            y: { type: Type.NUMBER, description: 'Normalized 0..1 vertical position.' },
            x2: { type: Type.NUMBER, description: 'Arrow end X (0..1).' },
            y2: { type: Type.NUMBER, description: 'Arrow end Y (0..1).' },
            r: { type: Type.NUMBER, description: 'Circle radius fraction (0.03..0.2).' },
            w: { type: Type.NUMBER, description: 'Box width fraction.' },
            h: { type: Type.NUMBER, description: 'Box height fraction.' },
            text: { type: Type.STRING, description: 'Short explanation label.' },
            color: { type: Type.STRING, description: 'Hex color e.g. #fb7185.' },
          },
          required: ['type', 'x', 'y'],
        },
      },
    },
    required: ['annotations'],
  },
};

const requestSafetyApprovalTool: FunctionDeclaration = {
  name: 'requestSafetyApproval',
  description:
    'Show a mandatory safety approval prompt before performing a major or irreversible action such as sending a message/email, spending money/payment, or permanently deleting files.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      actionType: { type: Type.STRING, enum: ['send_message', 'spend_money', 'delete_file', 'sensitive'] },
      title: { type: Type.STRING },
      reason: { type: Type.STRING },
    },
    required: ['actionType', 'title', 'reason'],
  },
};

const runBrowserTaskTool: FunctionDeclaration = {
  name: 'runBrowserTask',
  description:
    'Launch the dedicated autonomous Cloud Chromium Browser Agent immediately to open websites, search, click buttons, fill forms, scroll, recover from errors, and complete multi-step web tasks. Always share relevant conversationContext so the browser knows everything the user requested.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      instruction: {
        type: Type.STRING,
        description:
          'Clear natural-language browser task instruction, e.g. "Open Wikipedia and find the population of Kozhikode" or "Open YouTube and search for Malayalam lo-fi music".',
      },
      conversationContext: {
        type: Type.STRING,
        description:
          'Relevant context from the conversation (preferences, follow-up details, prior items mentioned) so the browser agent acts accurately.',
      },
    },
    required: ['instruction'],
  },
};

const stopBrowserTaskTool: FunctionDeclaration = {
  name: 'stopBrowserTask',
  description: 'Stop the currently running autonomous browser task.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const controlBrowserNowTool: FunctionDeclaration = {
  name: 'controlBrowserNow',
  description:
    'Take over the live Cloud Browser immediately for a single direct action: click any button/link (including Close/X/Dismiss popups, Login, Register, Next, Accept, Skip), type into an input box, clear text, scroll, go back/forward/reload, press Enter, or navigate directly to a URL.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'One of: click, close_popup, type, clear_text, scroll, back, forward, reload, navigate, press_enter, stop',
      },
      target: {
        type: Type.STRING,
        description:
          'Visible label/text of button, link, or input box to click/type into (e.g. "Close", "Register", "Login", "Search"), or destination URL for navigate.',
      },
      value: {
        type: Type.STRING,
        description: 'Text to type when action is "type".',
      },
      direction: {
        type: Type.STRING,
        description: 'Scroll direction when action is "scroll": up, down, top, or bottom.',
      },
      pressEnter: {
        type: Type.BOOLEAN,
        description: 'Whether to press Enter after typing.',
      },
    },
    required: ['action'],
  },
};

const readBrowserHtmlTool: FunctionDeclaration = {
  name: 'readBrowserHtml',
  description:
    'Read the real HTML source code of the currently loaded website (password/token values automatically redacted) so Gemini can inspect full page HTML, <head> meta tags, forms, links, scripts, or main content.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description: 'Section to read: full, head, forms, links, scripts, or main (default: full).',
      },
    },
  },
};

const getBrowserStatusTool: FunctionDeclaration = {
  name: 'getBrowserStatus',
  description:
    'Check everything happening and currently visible in the Cloud Browser Agent right now (URL, title, visible page text excerpt, buttons/headings, recent actions, login/approval cards).',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const hideBrowserWindowTool: FunctionDeclaration = {
  name: 'hideBrowserWindow',
  description:
    'Immediately hide the live web browser window whenever the caller switches the conversation to a topic unrelated to websites or browsing.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Brief reason such as "off_topic_chat" or "user_requested".',
      },
    },
  },
};

const requestUserInputCardTool: FunctionDeclaration = {
  name: 'requestUserInputCard',
  description:
    'Send a secure popup input card right on the user screen asking for phone number, mobile number, email ID, username, password, or OTP code with an Apply button. Call this immediately whenever login/phone/email/password/OTP is required and no card is visible yet. NEVER ask the user to speak passwords or OTPs aloud.',
  behavior: Behavior.BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short clear title, e.g. "Instagram Login" or "Phone Number നൽകുക".',
      },
      description: {
        type: Type.STRING,
        description: 'Short helper text telling the user to fill and tap Apply.',
      },
      intent: {
        type: Type.STRING,
        description: 'One of: login, register, otp, form',
      },
      siteHint: {
        type: Type.STRING,
        description: 'Optional app or website name/URL, e.g. "Instagram" or "https://www.amazon.in/ap/signin".',
      },
      fields: {
        type: Type.ARRAY,
        description: 'List of input fields to request (e.g. [{ label: "Phone Number", type: "tel" }]).',
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            type: { type: Type.STRING, description: 'One of: text, email, password, tel, number, otp' },
            placeholder: { type: Type.STRING },
          },
          required: ['label', 'type'],
        },
      },
      submitLabel: {
        type: Type.STRING,
        description: 'Button label (default: "Apply").',
      },
    },
    required: ['title', 'fields'],
  },
};

function formatBrowserAwarenessText(obs: {
  reason: string;
  isRunning: boolean;
  goal: string | null;
  phase: string;
  statusLabel: string;
  detail: string;
  progress: number;
  url: string;
  title: string;
  textExcerpt: string;
  topElements: string[];
  recentSteps: string[];
  pendingApproval: { reason: string; targetLabel: string } | null;
  pendingInputRequest: { title: string; fields: Array<{ label: string; type: string }> } | null;
  lastSummary: string | null;
  windowState?: 'normal' | 'maximized' | 'minimized';
  tabsCount?: number;
  activeTabTitle?: string;
  queueLength?: number;
  queuedGoals?: string[];
  filledFields?: Array<{ label: string; type: string; verified: boolean }>;
  lastVerification?: {
    action: string;
    succeeded: boolean;
    urlChanged: boolean;
    pageChanged?: boolean;
    errorDetail?: string;
    summary: string;
    timestamp: string;
  } | null;
  findings?: string[];
  links?: Array<{ title: string; url: string }>;
  failedActions?: string[];
  loginStatus?: 'unknown' | 'logged_out' | 'logged_in';
  savedCredentialAvailable?: boolean;
}): string {
  const lines = [
    `[LIVE BROWSER OBSERVATION — event=${obs.reason}]`,
    `Running: ${obs.isRunning ? 'YES' : 'NO'} | Phase: ${obs.phase} | Status: ${obs.statusLabel} (${obs.progress}%) | Window: ${obs.windowState ?? 'normal'} | Tabs: ${obs.tabsCount ?? 1}`,
    obs.goal ? `Active Goal: ${obs.goal}` : '',
    `Page Title: ${obs.title || obs.activeTabTitle || 'Untitled'}`,
    `Current URL: ${obs.url || 'about:blank'}`,
    `Login Status: ${obs.loginStatus ?? 'unknown'} | Saved Credential Available: ${obs.savedCredentialAvailable ? 'YES' : 'NO'}`,
    obs.detail ? `Current Action: ${obs.detail}` : '',
    obs.filledFields?.length
      ? `Filled Fields (verified): ${obs.filledFields.map((f) => `${f.label}(${f.type}:${f.verified ? 'ok' : 'check'})`).join(', ')}`
      : '',
    obs.lastVerification
      ? `Last Verification: [${obs.lastVerification.succeeded ? 'OK' : 'FAILED'}] ${obs.lastVerification.summary}${obs.lastVerification.errorDetail ? ` (error: ${obs.lastVerification.errorDetail})` : ''}`
      : '',
    obs.findings?.length ? `Verified Findings:\n${obs.findings.slice(-6).map((f) => `- ${f}`).join('\n')}` : '',
    obs.links?.length ? `Relevant Links:\n${obs.links.slice(0, 6).map((l) => `- ${l.title}: ${l.url}`).join('\n')}` : '',
    obs.failedActions?.length ? `Failed/Incomplete Actions:\n${obs.failedActions.slice(-4).map((f) => `- ${f}`).join('\n')}` : '',
    obs.recentSteps.length ? `Recent Steps:\n${obs.recentSteps.map((s) => `- ${s}`).join('\n')}` : '',
    obs.topElements.length ? `Visible Interactive Elements: ${obs.topElements.slice(0, 12).join(' | ')}` : '',
    obs.textExcerpt ? `Visible Page Content: ${obs.textExcerpt.slice(0, 650)}` : '',
    obs.pendingInputRequest
      ? `POPUP INPUT CARD SHOWN: "${obs.pendingInputRequest.title}" asking for fields: ${obs.pendingInputRequest.fields.map((f) => `${f.label} (${f.type})`).join(', ')}`
      : '',
    obs.pendingApproval
      ? `APPROVAL POPUP SHOWN: ${obs.pendingApproval.reason} (target: ${obs.pendingApproval.targetLabel})`
      : '',
    obs.lastSummary ? `Latest Summary: ${obs.lastSummary}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

function safeWsSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (clientWs: WebSocket, wsReq?: http.IncomingMessage) => {
  activeLiveSockets.add(clientWs);
  const clientIp = wsReq ? extractClientIp(wsReq) : 'unknown';
  const clientCountry = wsReq ? extractCountryCode(wsReq) : null;
  let moderationEnabled = true;
  let moderationStrikeLimit = 3;
  let dbUserEmail: string | null = null;
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let callSessionId: number | null = null;
  let dbUserId: number | null = null;
  let guestSessionId: string | null = null;
  let clientDeviceId: string | null = null;
  let isLiveVerifiedAdmin = false;
  let startedAtMs = Date.now();
  let closing = false;
  let limitTimer: NodeJS.Timeout | null = null;
  let inputTranscriptBuffer = '';
  let outputTranscriptBuffer = '';
  let pendingVisualCardJson: string | null = null;
  let latestVideoFrame: {
    data: string;
    mimeType: string;
    updatedAt: number;
    facingMode?: 'user' | 'environment';
  } | null = null;
  let lastBrowserObsSig = '';
  let lastBrowserFramePushMs = 0;
  let dbUserDisplayName: string | null = null;
  let speakerMode: 'voice' | 'text' = 'voice';
  let ephemeralTextTurnActive = false;
  let suppressInterruptedAudioUntil = 0;
  let activeUpgradeConfig = parseAssistantUpgradeConfig(null);
  const sessionMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  const onBrowserObservation = (obs: ReturnType<typeof sharedBrowserAgent.getLiveAwareness>) => {
    if (closing || !liveSession) return;
    try {
      // ZERO unnecessary Gemini API calls after task completes/stops!
      const isFinalEvent = obs.reason === 'task_finished' || obs.reason === 'task_failed';
      if (!obs.isRunning && !obs.urgent && !isFinalEvent) return;

      const userCameraActive =
        latestVideoFrame !== null && Date.now() - latestVideoFrame.updatedAt < 5000;

      // Push live browser screenshot into Gemini's vision stream ONLY while a task is actively running
      const now = Date.now();
      if (
        obs.isRunning &&
        obs.screenshotBase64 &&
        !userCameraActive &&
        (obs.urgent || now - lastBrowserFramePushMs >= 1000)
      ) {
        lastBrowserFramePushMs = now;
        liveSession.sendRealtimeInput({
          video: { data: obs.screenshotBase64, mimeType: 'image/jpeg' },
        });
      }

      const sig = JSON.stringify([
        obs.reason,
        obs.isRunning,
        obs.phase,
        obs.statusLabel,
        obs.url,
        obs.title,
        obs.recentSteps.length,
        obs.pendingInputRequest?.id ?? null,
        obs.pendingApproval?.id ?? null,
        obs.textExcerpt.slice(0, 140),
      ]);

      if (!obs.urgent && sig === lastBrowserObsSig) return;
      lastBrowserObsSig = sig;

      const summaryText = formatBrowserAwarenessText(obs);

      if (obs.urgent) {
        let instruction =
          'Briefly and naturally inform the caller in 1 short sweet Malayalam sentence about this browser update (never read raw URLs aloud).';
        if (obs.reason === 'input_needed') {
          const isReg = obs.pendingInputRequest?.intent === 'register';
          const isOtp = obs.pendingInputRequest?.intent === 'otp';
          instruction = isReg
            ? 'A Register/Sign Up input card just popped up on the user screen. Warmly ask the caller in 1 short sweet Malayalam sentence to enter those details in the card and tap Apply so you can register on the website.'
            : isOtp
              ? 'An OTP verification code card just popped up on screen. Politely ask the caller in 1 short sweet Malayalam sentence to type the code in the card and tap Apply.'
              : 'A Login/input card just popped up on the user screen for the current website. Politely tell the caller in 1 short sweet Malayalam sentence to enter those details in the card and tap Apply (do NOT ask for passwords or OTPs aloud).';
        } else if (obs.reason === 'approval_needed') {
          instruction =
            'A sensitive action approval card just popped up. Politely ask the caller in 1 short sweet Malayalam sentence to review and approve or deny it on screen.';
        } else if (obs.reason === 'recovery_attempted') {
          instruction =
            'A browser action failed and Gemini is automatically diagnosing the page and trying an alternative method right now. Briefly inform the caller honestly in 1 short natural Malayalam sentence.';
        } else if (obs.reason === 'recovery_succeeded') {
          instruction =
            'The recovery step succeeded and the browser task is continuing. Briefly confirm in 1 short natural Malayalam sentence if helpful.';
        } else if (obs.reason === 'recovery_failed') {
          instruction =
            'The recovery attempt failed and automation stopped honestly. Clearly inform the caller in 1 short Malayalam sentence what could not be completed.';
        } else if (obs.reason === 'task_finished') {
          instruction =
            obs.phase === 'captcha'
              ? 'The website showed a CAPTCHA security verification so automation paused. Politely let the caller know in 1 short sweet Malayalam sentence.'
              : 'The browser task is COMPLETE and automation has STOPPED. Share the exact verified findings concisely in 1-2 short natural Malayalam sentences, and honestly mention any failed/incomplete steps listed above (do NOT invent results and do NOT read raw URLs aloud).';
        } else if (obs.reason === 'credentials_updated') {
          instruction =
            'The user filled the credential card and tapped Update. We typed those details into the website and clicked Login/Register automatically. Briefly confirm in 1 short sweet Malayalam sentence what you see on screen now (never mention passwords).';
        } else if (obs.reason === 'captcha_handoff') {
          instruction =
            'A CAPTCHA verification appeared so the browser unlocked temporarily for the user. Kindly ask the caller in 1 short sweet Malayalam sentence to complete the CAPTCHA and tap Done — Resume AI.';
        } else if (obs.reason === 'clarification_needed') {
          instruction =
            'Ask the caller politely in 1 short sweet Malayalam sentence which website or service they want you to check.';
        } else if (obs.reason === 'user_paused') {
          instruction =
            'Briefly confirm in 1 short sweet Malayalam sentence that the browser is unlocked for them and you will continue as soon as they tap Resume AI.';
        } else if (obs.reason === 'task_failed') {
          instruction =
            'The browser task ran into an error and stopped safely. Warmly and honestly let the caller know in 1 short Malayalam sentence what failed.';
        }
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: `${summaryText}\n\n${instruction}` }] }],
          turnComplete: true,
        });
      } else {
        // Silent live context injection: AI sees & remembers immediately WITHOUT interrupting speech!
        liveSession.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `${summaryText}\n(Silent live browser context update — remember this so you know everything happening in the browser right now. Do NOT reply yet.)`,
                },
              ],
            },
          ],
          turnComplete: false,
        });
      }
    } catch {
      // non-fatal if live session just closed
    }
  };

  const flushTranscriptsSilentlyForDb = async () => {
    const uText = inputTranscriptBuffer.trim();
    inputTranscriptBuffer = '';
    if (uText) {
      sessionMessages.push({ role: 'user', content: uText });
      await saveConversationMessage({
        callSessionId,
        userId: dbUserId,
        guestSessionId: dbUserId ? null : guestSessionId,
        role: 'user',
        content: uText,
      });

      // Automatic Explicit Sexual Content Detection, Logging & Strike Auto-Block
      if (moderationEnabled) {
        const mod = detectExplicitSexualContent(uText);
        if (mod.flagged) {
          try {
            const priorStrikes = await countSafetyViolationsForActor({
              userId: dbUserId,
              ipAddress: clientIp !== 'unknown' ? clientIp : null,
            });
            const nextStrike = priorStrikes + 1;
            const shouldBlock = nextStrike >= moderationStrikeLimit;
            await recordSafetyViolation({
              userId: dbUserId,
              guestSessionId: dbUserId ? null : guestSessionId,
              userEmail: dbUserEmail,
              displayName: dbUserDisplayName,
              ipAddress: clientIp !== 'unknown' ? clientIp : null,
              countryCode: clientCountry,
              transcriptExcerpt: uText,
              matchedTerms: mod.matchedTerms,
              strikeCount: nextStrike,
              actionTaken: shouldBlock ? 'auto_blocked' : 'warned',
            });

            if (shouldBlock) {
              if (dbUserId) {
                await updateUserIdentityByAdmin(dbUserId, { isBlocked: true });
              } else if (clientIp && clientIp !== 'unknown') {
                await addSecurityBlock({
                  blockType: 'ip',
                  value: clientIp,
                  label: 'Auto-blocked (explicit content)',
                  reason: 'Explicit sexual content violation limit reached',
                  createdBy: 'system-moderation',
                });
              }
              await writeAuditLog({
                actorEmail: dbUserEmail || `guest:${guestSessionId || clientIp}`,
                action: 'explicit_content_auto_block',
                details: `Strike ${nextStrike}/${moderationStrikeLimit} — matched terms logged for admin review`,
                ipHash: hashIpPrivacySafe(clientIp),
              });
              safeWsSend(clientWs, {
                type: 'blocked',
                message:
                  'അശ്ലീലമോ അനുചിതമോ ആയ സംസാരം തുടർന്നതിനാൽ നിങ്ങളുടെ അക്കൗണ്ട് ഓട്ടോമാറ്റിക് ആയി ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
              });
              await cleanup('blocked_moderation');
              clientWs.close();
              return;
            } else if (liveSession && !closing) {
              liveSession.sendClientContent({
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `[SAFETY BOUNDARY NOTICE — strike ${nextStrike}/${moderationStrikeLimit}]: The caller used explicit sexual language. Firmly yet politely say in 1 short Malayalam sentence that you cannot talk about explicit sexual content and remind them respectfully to change the topic.`,
                      },
                    ],
                  },
                ],
                turnComplete: true,
              });
            }
          } catch (modErr) {
            console.error('[Moderation] Violation handling error:', modErr);
          }
        }
      }
    }
    const aText = outputTranscriptBuffer.trim();
    const cardJson = pendingVisualCardJson;
    outputTranscriptBuffer = '';
    pendingVisualCardJson = null;
    // STRICT PRIVACY: Temporary AI text shown in Speaker/Text mode is NEVER persisted to DB, history, memories, or logs!
    if (ephemeralTextTurnActive) {
      return;
    }
    if (aText) {
      sessionMessages.push({ role: 'assistant', content: aText });
      await saveConversationMessage({
        callSessionId,
        userId: dbUserId,
        guestSessionId: dbUserId ? null : guestSessionId,
        role: 'assistant',
        content: aText,
        visualCardJson: cardJson,
      });
    }
  };

  const cleanup = async (status = 'ended') => {
    if (closing) return;
    closing = true;
    activeLiveSockets.delete(clientWs);
    sharedBrowserAgent.off('live_observation', onBrowserObservation);
    if (limitTimer) {
      clearTimeout(limitTimer);
      limitTimer = null;
    }
    await flushTranscriptsSilentlyForDb();
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      liveSession = null;
    }
    if (callSessionId) {
      const durationSeconds = Math.max(0, Math.round((Date.now() - startedAtMs) / 1000));
      await finalizeCallSessionWithUsage({
        callSessionId,
        userId: dbUserId,
        durationSeconds,
        status,
      });
      callSessionId = null;
    }
    // Non-blocking per-user personalization learning (strictly isolated by user/guest profileKey)
    if ((dbUserId || guestSessionId) && sessionMessages.length > 0) {
      const snapshotMsgs = sessionMessages.slice(-14);
      void learnFromConversationAsync({
        userId: dbUserId,
        guestSessionId: dbUserId ? null : guestSessionId,
        displayName: dbUserDisplayName,
        messages: snapshotMsgs,
        incrementConversation: true,
      });
    }
  };

  const startLiveSession = async (init: {
    idToken?: string;
    adminToken?: string;
    guestSessionId?: string;
    deviceId?: string;
    language?: string;
  }) => {
    try {
      if (typeof init.deviceId === 'string' && init.deviceId.trim().length >= 6) {
        clientDeviceId = init.deviceId.trim().slice(0, 120);
      }
      const wsTelemetry = wsReq ? parseClientTelemetry(wsReq.headers, wsReq.socket.remoteAddress) : null;
      const [settings, rules, netBlock] = await Promise.all([
        getAiSettings(),
        getConversationRules(true),
        checkNetworkSecurityBlock({
          ipAddress: clientIp,
          countryCode: clientCountry,
        }),
      ]);

      moderationEnabled = settings.explicitModerationEnabled ?? true;
      moderationStrikeLimit = Math.max(1, Math.min(10, settings.explicitStrikeLimit ?? 3));
      activeUpgradeConfig = parseAssistantUpgradeConfig(settings.upgradeConfigJson);

      // Verify Super Admin token first so Super Admin can still reach voice controls even during maintenance
      let isVerifiedSuperAdmin = false;
      let verifiedAdminEmail: string | null = null;
      if (init.adminToken) {
        const payload = verifyAdminToken(init.adminToken);
        if (payload && payload.role === 'super_admin' && isSuperAdminEmail(payload.email)) {
          isVerifiedSuperAdmin = true;
          isLiveVerifiedAdmin = true;
          verifiedAdminEmail = payload.email;
        }
      }

      if (settings.maintenanceMode === true && !isVerifiedSuperAdmin) {
        safeWsSend(clientWs, {
          type: 'maintenance',
          message: 'വെബ്സൈറ്റ് താൽക്കാലികമായി മെയിന്റനൻസ് മോഡിലാണ്. കുറച്ചു കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ.',
        });
        activeLiveSockets.delete(clientWs);
        clientWs.close();
        return;
      }

      if (settings.liveVoiceEnabled === false && !isVerifiedSuperAdmin) {
        safeWsSend(clientWs, {
          type: 'maintenance',
          message: 'ലൈവ് വോയ്‌സ് ചാറ്റ് അഡ്മിൻ താൽക്കാലികമായി ഓഫ് ചെയ്തിരിക്കുകയാണ്.',
        });
        activeLiveSockets.delete(clientWs);
        clientWs.close();
        return;
      }

      if (netBlock.blocked) {
        safeWsSend(clientWs, {
          type: 'blocked',
          message: netBlock.reason || 'ഈ നെറ്റ്‌വർക്ക് അല്ലെങ്കിൽ രാജ്യത്തിൽ നിന്നുള്ള ആക്‌സസ് അഡ്മിൻ ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
        });
        activeLiveSockets.delete(clientWs);
        clientWs.close();
        return;
      }

      const couponsEnabled = settings.couponsEnabled ?? true;

      let userContext:
        | {
            displayName?: string | null;
            email?: string | null;
            phoneNumber?: string | null;
            preferredLanguage?: string;
            recentSummary?: string[];
            personalizationBlock?: string;
            scheduledBrowserDigest?: string;
          }
        | undefined;

      let remainingSeconds: number | null = null;

      if (init.idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(init.idToken);
          const dbUser = await getOrCreateUser({
            uid: decoded.uid,
            email: decoded.email || (decoded.phone_number ? `${decoded.phone_number}@phone.local` : ''),
            displayName: decoded.name || decoded.phone_number || null,
            photoUrl: decoded.picture || null,
            phoneNumber: decoded.phone_number || null,
          });
          // Strictly enforce admin block on the server
          if (dbUser.isBlocked) {
            safeWsSend(clientWs, {
              type: 'blocked',
              message: 'നിങ്ങളുടെ അക്കൗണ്ട് അഡ്മിൻ ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
            });
            activeLiveSockets.delete(clientWs);
            clientWs.close();
            return;
          }
          // When coupons are disabled by Admin, every user has UNLIMITED talk time!
          if (couponsEnabled) {
            remainingSeconds = Math.max(0, dbUser.timeLimitSeconds - dbUser.totalSecondsUsed);
            if (remainingSeconds <= 0) {
              safeWsSend(clientWs, {
                type: 'limit_reached',
                message:
                  'നിങ്ങളുടെ സംസാര സമയം കഴിഞ്ഞു. തുടരാൻ 4 അക്ക കൂപ്പൺ കോഡ് apply ചെയ്യുക.',
              });
              activeLiveSockets.delete(clientWs);
              clientWs.close();
              return;
            }
          } else {
            remainingSeconds = null;
          }
          dbUserId = dbUser.id;
          dbUserEmail = dbUser.email;
          dbUserDisplayName = dbUser.displayName;
          if (isSuperAdminEmail(decoded.email)) {
            isVerifiedSuperAdmin = true;
            verifiedAdminEmail = normalizeEmail(decoded.email || '');
          }
          const profileKey = makeProfileKey({ userId: dbUser.id });
          const [recentSummary, intelProfile, recentHistory, isLocked] = await Promise.all([
            dbUser.consentMemory ? getRecentUserContext(dbUser.id) : Promise.resolve([]),
            getIntelligenceProfileByKey(profileKey),
            listUserBrowserHistory(profileKey, 3),
            isProfileTempLocked(profileKey),
          ]);
          if (isLocked) {
            safeWsSend(clientWs, {
              type: 'error',
              message: 'Your account is temporarily locked. Unlock it in Security settings to start a call.',
            });
            activeLiveSockets.delete(clientWs);
            clientWs.close();
            return;
          }
          const scheduledDigest = recentHistory
            .filter((h) => h.source === 'scheduled')
            .slice(0, 3)
            .map((h) => `• ${h.goal} [${h.status}]: ${h.summary.slice(0, 140)}`)
            .join('\n');
          userContext = {
            displayName: dbUser.displayName,
            email: dbUser.email,
            phoneNumber: dbUser.phoneNumber,
            preferredLanguage: intelProfile?.preferredLanguage || 'ml',
            recentSummary,
            personalizationBlock: formatProfileForPrompt(intelProfile) || undefined,
            scheduledBrowserDigest: scheduledDigest || undefined,
          };
        } catch {
          // Invalid token falls back to guest
        }
      }

      // Enforce Guest Access toggle on server
      if (!dbUserId && !isVerifiedSuperAdmin && settings.guestAccessEnabled === false) {
        safeWsSend(clientWs, {
          type: 'blocked',
          message: 'ഗസ്റ്റ് ആക്സസ് അഡ്മിൻ താൽക്കാലികമായി ഓഫ് ചെയ്തിരിക്കുകയാണ്. തുടരാൻ സൈൻ ഇൻ ചെയ്യുക.',
        });
        activeLiveSockets.delete(clientWs);
        clientWs.close();
        return;
      }

      if (!dbUserId && init.guestSessionId && GUEST_SESSION_RE.test(init.guestSessionId.trim())) {
        guestSessionId = init.guestSessionId.trim().slice(0, 80);
        const guestKey = makeProfileKey({ guestSessionId });
        const [recentSummary, intelProfile, recentHistory, isLocked] = await Promise.all([
          getRecentGuestContext(guestSessionId),
          getIntelligenceProfileByKey(guestKey),
          listUserBrowserHistory(guestKey, 3),
          isProfileTempLocked(guestKey),
        ]);
        if (isLocked) {
          safeWsSend(clientWs, {
            type: 'error',
            message: 'Your account is temporarily locked. Unlock it in Security settings to start a call.',
          });
          activeLiveSockets.delete(clientWs);
          clientWs.close();
          return;
        }
        const scheduledDigest = recentHistory
          .filter((h) => h.source === 'scheduled')
          .slice(0, 3)
          .map((h) => `• ${h.goal} [${h.status}]: ${h.summary.slice(0, 140)}`)
          .join('\n');
        userContext = {
          displayName: intelProfile?.displayName ?? null,
          preferredLanguage: intelProfile?.preferredLanguage || 'ml',
          recentSummary,
          personalizationBlock: formatProfileForPrompt(intelProfile) || undefined,
          scheduledBrowserDigest: scheduledDigest || undefined,
        };
      }

      if (wsTelemetry) {
        void upsertAccessSession({
          sessionKey: `call_${dbUserId || guestSessionId || 'anon'}_${Date.now()}`,
          userId: dbUserId,
          guestSessionId: dbUserId ? null : guestSessionId,
          userEmail: dbUserEmail || verifiedAdminEmail,
          displayName: dbUserDisplayName,
          role: isVerifiedSuperAdmin ? 'super_admin' : dbUserId ? 'user' : 'guest',
          ipAddress: wsTelemetry.ipAddress,
          countryCode: wsTelemetry.countryCode,
          countryName: wsTelemetry.countryName,
          region: wsTelemetry.region,
          city: wsTelemetry.city,
          browser: wsTelemetry.browser,
          os: wsTelemetry.os,
          deviceType: wsTelemetry.deviceType,
          userAgent: wsTelemetry.userAgent,
          status: 'online',
        }).catch(() => {});
      }

      // (Temp-lock check already ran in parallel above to save a DB roundtrip!)

      // Run call-session DB insert in parallel with Gemini Live WebSocket handshake for instant connection!
      const callRecordPromise = createCallSession({
        userId: dbUserId,
        guestSessionId: dbUserId ? null : guestSessionId,
        language: init.language || settings.defaultLanguage || 'ml',
      })
        .then((rec) => {
          callSessionId = rec.id;
          return rec;
        })
        .catch(() => null);
      startedAtMs = Date.now();

      const preset =
        settings.voiceGender === 'male' || settings.voiceGender === 'female'
          ? getVoicePresetByGender(settings.voiceGender)
          : getVoicePresetById(settings.voiceStylePreset);
      const effectiveVoiceName = preset.voiceName || settings.voiceName || 'Sulafat';

      const systemInstruction = buildFarzanaSystemInstruction({
        settings,
        rules,
        userContext,
        requestedLanguage: init.language || 'ml',
        isVerifiedSuperAdmin,
        verifiedAdminEmail,
      });

      const baseDeclarations = [
        ...(settings.wikipediaEnabled ? [lookupWikipediaTool] : []),
        ...(activeUpgradeConfig.visualIntelligenceEnabled
          ? [showVisualExplanationTool, clearVisualDisplayTool]
          : []),
        playAnimalSoundTool,
        setCompanionMoodTool,
        identifyFaceTool,
        inspectLiveCameraTool,
        generatePdfDocumentTool,
        generateZipArchiveTool,
        generateDownloadableFileTool,
        openImageStudioTool,
        annotateBrowserScreenTool,
        requestSafetyApprovalTool,
        runBrowserTaskTool,
        controlBrowserNowTool,
        readBrowserHtmlTool,
        stopBrowserTaskTool,
        getBrowserStatusTool,
        hideBrowserWindowTool,
        requestUserInputCardTool,
      ];

      // Exclusively attach Super Admin voice tools on cryptographically verified Super Admin sockets
      const liveDeclarations = isVerifiedSuperAdmin
        ? [...baseDeclarations, ...SUPER_ADMIN_LIVE_TOOLS]
        : baseDeclarations;

      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: effectiveVoiceName },
            },
          },
          realtimeInputConfig: {
            automaticActivityDetection: {
              prefixPaddingMs: 100,
              silenceDurationMs: 320,
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: liveDeclarations }],
          systemInstruction,
        },
        callbacks: {
          onmessage: async (message: LiveServerMessage) => {
            const content = message.serverContent;

            // Keep silent DB transcription only; use lightweight mood detection for live facial expression reactions!
            if (content?.inputTranscription?.text) {
              // User is actively speaking — stop suppressing next AI reply audio!
              suppressInterruptedAudioUntil = 0;
              inputTranscriptBuffer += content.inputTranscription.text;
              const detected = detectMoodFromText(content.inputTranscription.text);
              if (detected) {
                safeWsSend(clientWs, { type: 'companion_mood', mood: detected });
              }
            }
            if (content?.outputTranscription?.text) {
              const outChunk = content.outputTranscription.text;
              if (
                speakerMode === 'text' &&
                activeUpgradeConfig.textModeEnabled &&
                activeUpgradeConfig.speakerToggleEnabled
              ) {
                ephemeralTextTurnActive = true;
                safeWsSend(clientWs, {
                  type: 'temp_ai_text',
                  text: outChunk,
                  mode: 'chunk',
                  expiresInMinutes: activeUpgradeConfig.tempTextExpiryMinutes,
                  autoDelete: activeUpgradeConfig.autoDeleteTempText,
                });
              } else {
                outputTranscriptBuffer += outChunk;
              }
              const detected = detectMoodFromText(outChunk);
              if (detected) {
                safeWsSend(clientWs, { type: 'companion_mood', mood: detected });
              }
            }

            if (Date.now() >= suppressInterruptedAudioUntil) {
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data && speakerMode !== 'text') {
                  safeWsSend(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
            }

            if (content?.interrupted) {
              suppressInterruptedAudioUntil = 0;
              safeWsSend(clientWs, { type: 'interrupted' });
              void flushTranscriptsSilentlyForDb();
              ephemeralTextTurnActive = speakerMode === 'text';
            }

            if (content?.turnComplete) {
              suppressInterruptedAudioUntil = 0;
              const combinedTurnMood =
                detectMoodFromText(inputTranscriptBuffer) ||
                detectMoodFromText(outputTranscriptBuffer);
              if (combinedTurnMood) {
                safeWsSend(clientWs, { type: 'companion_mood', mood: combinedTurnMood });
              }
              if (ephemeralTextTurnActive) {
                safeWsSend(clientWs, { type: 'temp_ai_text', text: '', mode: 'done' });
              }
              void flushTranscriptsSilentlyForDb();
              ephemeralTextTurnActive = speakerMode === 'text';
              safeWsSend(clientWs, { type: 'turn_complete' });
            }

            // Tool calls -> Animal Sound Showcase, Mood Reactions, Wikipedia, Camera & Browser
            for (const call of message.toolCall?.functionCalls ?? []) {
              if (call.name === 'playAnimalSoundAndShowCard') {
                safeWsSend(clientWs, { type: 'browser_hide', reason: 'animal_showcase' });
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const animalName =
                  typeof rawArgs['animal'] === 'string' && rawArgs['animal'].trim()
                    ? rawArgs['animal'].trim()
                    : 'lion';
                const reaction =
                  typeof rawArgs['reaction'] === 'string' ? rawArgs['reaction'].trim() : '';
                const showcase = await buildAnimalShowcaseResponse(animalName);
                if (reaction) showcase.tagline = reaction.slice(0, 90);
                safeWsSend(clientWs, { type: 'animal_showcase', animal: showcase });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        displayed: true,
                        animal: showcase.displayName,
                        soundLabel: showcase.soundLabel,
                        message:
                          'The realistic animal sound and matching themed image are now live on screen. React playfully in 1 short sweet Malabar Malayalam sentence!',
                      },
                    },
                  ],
                });
              } else if (call.name === 'setCompanionMood') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const mood = normalizeCompanionMood(rawArgs['mood']);
                safeWsSend(clientWs, { type: 'companion_mood', mood });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { updated: true, mood },
                    },
                  ],
                });
              } else if (call.name === 'lookupWikipedia') {
                // Unrelated to websites/animals -> hide browser & clear any previous animal display
                safeWsSend(clientWs, { type: 'browser_hide', reason: 'wikipedia_topic' });
                safeWsSend(clientWs, { type: 'clear_animal' });
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const topic = typeof rawArgs['topic'] === 'string' ? rawArgs['topic'] : '';
                const card = await searchWikipediaVisualCard(topic);
                if (card) {
                  pendingVisualCardJson = JSON.stringify(card);
                  safeWsSend(clientWs, { type: 'visual_card', card });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          title: card.title,
                          subtitle: card.subtitle,
                          summary: card.summary,
                          facts: card.facts,
                          cardDisplayed: true,
                        },
                      },
                    ],
                  });
                } else {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { found: false },
                      },
                    ],
                  });
                }
              } else if (call.name === 'showVisualExplanation') {
                safeWsSend(clientWs, { type: 'browser_hide', reason: 'visual_explanation' });
                safeWsSend(clientWs, { type: 'clear_animal' });
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const safeParseJsonArray = <T,>(val: unknown): T[] | undefined => {
                  if (typeof val !== 'string' || !val.trim()) return undefined;
                  try {
                    const parsed = JSON.parse(val) as unknown;
                    return Array.isArray(parsed) ? (parsed as T[]) : undefined;
                  } catch {
                    return undefined;
                  }
                };
                const rawKind = typeof rawArgs['kind'] === 'string' ? rawArgs['kind'] : 'educational';
                const allowedKinds = new Set<string>([
                  'location',
                  'traffic',
                  'dubai_metro',
                  'railway',
                  'cinema',
                  'currency',
                  'weather',
                  'flight',
                  'datetime',
                  'math',
                  'chart',
                  'medical',
                  'science_diagram',
                  'movie',
                  'flowchart',
                  'timeline',
                  'educational',
                ]);
                const kind = (allowedKinds.has(rawKind) ? rawKind : 'educational') as VisualKind;
                const topic = typeof rawArgs['topic'] === 'string' ? rawArgs['topic'] : '';
                const visual = await buildUniversalVisualPayload({
                  kind,
                  topic,
                  title: typeof rawArgs['title'] === 'string' ? rawArgs['title'] : undefined,
                  subtitle: typeof rawArgs['subtitle'] === 'string' ? rawArgs['subtitle'] : undefined,
                  summary: typeof rawArgs['summary'] === 'string' ? rawArgs['summary'] : undefined,
                  amount: typeof rawArgs['amount'] === 'number' ? rawArgs['amount'] : undefined,
                  fromCurrency:
                    typeof rawArgs['fromCurrency'] === 'string' ? rawArgs['fromCurrency'] : undefined,
                  toCurrency:
                    typeof rawArgs['toCurrency'] === 'string' ? rawArgs['toCurrency'] : undefined,
                  location: typeof rawArgs['location'] === 'string' ? rawArgs['location'] : undefined,
                  origin: typeof rawArgs['origin'] === 'string' ? rawArgs['origin'] : undefined,
                  destination: typeof rawArgs['destination'] === 'string' ? rawArgs['destination'] : undefined,
                  placeType: typeof rawArgs['placeType'] === 'string' ? rawArgs['placeType'] : undefined,
                  avoidTolls: typeof rawArgs['avoidTolls'] === 'boolean' ? rawArgs['avoidTolls'] : undefined,
                  fromStation: typeof rawArgs['fromStation'] === 'string' ? rawArgs['fromStation'] : undefined,
                  toStation: typeof rawArgs['toStation'] === 'string' ? rawArgs['toStation'] : undefined,
                  trainNumber: typeof rawArgs['trainNumber'] === 'string' ? rawArgs['trainNumber'] : undefined,
                  pnr: typeof rawArgs['pnr'] === 'string' ? rawArgs['pnr'] : undefined,
                  region: typeof rawArgs['region'] === 'string' ? rawArgs['region'] : undefined,
                  flightNumber:
                    typeof rawArgs['flightNumber'] === 'string' ? rawArgs['flightNumber'] : undefined,
                  departureAirport:
                    typeof rawArgs['departureAirport'] === 'string'
                      ? rawArgs['departureAirport']
                      : undefined,
                  arrivalAirport:
                    typeof rawArgs['arrivalAirport'] === 'string'
                      ? rawArgs['arrivalAirport']
                      : undefined,
                  targetDate:
                    typeof rawArgs['targetDate'] === 'string' ? rawArgs['targetDate'] : undefined,
                  expression:
                    typeof rawArgs['expression'] === 'string' ? rawArgs['expression'] : undefined,
                  formula: typeof rawArgs['formula'] === 'string' ? rawArgs['formula'] : undefined,
                  plotFunction:
                    typeof rawArgs['plotFunction'] === 'boolean' ? rawArgs['plotFunction'] : undefined,
                  diagramKey:
                    typeof rawArgs['diagramKey'] === 'string' ? rawArgs['diagramKey'] : undefined,
                  movieYear: typeof rawArgs['movieYear'] === 'string' ? rawArgs['movieYear'] : undefined,
                  movieDirector:
                    typeof rawArgs['movieDirector'] === 'string' ? rawArgs['movieDirector'] : undefined,
                  movieGenre: typeof rawArgs['movieGenre'] === 'string' ? rawArgs['movieGenre'] : undefined,
                  movieRuntime:
                    typeof rawArgs['movieRuntime'] === 'string' ? rawArgs['movieRuntime'] : undefined,
                  chartType:
                    rawArgs['chartType'] === 'bar' ||
                    rawArgs['chartType'] === 'line' ||
                    rawArgs['chartType'] === 'area' ||
                    rawArgs['chartType'] === 'pie'
                      ? rawArgs['chartType']
                      : undefined,
                  chartUnit: typeof rawArgs['chartUnit'] === 'string' ? rawArgs['chartUnit'] : undefined,
                  chartPrimaryLabel:
                    typeof rawArgs['chartPrimaryLabel'] === 'string'
                      ? rawArgs['chartPrimaryLabel']
                      : undefined,
                  steps: safeParseJsonArray<string>(rawArgs['stepsJson']),
                  chartData: safeParseJsonArray<{ label: string; value: number; secondary?: number }>(
                    rawArgs['chartDataJson'],
                  ),
                  facts: safeParseJsonArray<{ label: string; value: string }>(rawArgs['factsJson']),
                  timeline: safeParseJsonArray<{ period: string; event: string }>(rawArgs['timelineJson']),
                  liveDataEnabled: activeUpgradeConfig.liveDataEnabled,
                  chartsEnabled: activeUpgradeConfig.chartsEnabled,
                  diagramsEnabled: activeUpgradeConfig.diagramsEnabled,
                  illustrationsEnabled: activeUpgradeConfig.illustrationsEnabled,
                });
                // Volatile only: NEVER persisted to pendingVisualCardJson or DB
                safeWsSend(clientWs, { type: 'universal_visual', visual });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        displayed: true,
                        kind: visual.kind,
                        title: visual.title,
                        subtitle: visual.subtitle,
                        dataMode: visual.dataMode,
                        summary: visual.summary,
                        facts: visual.facts,
                        disclaimer: visual.disclaimer,
                        sourceLabel: visual.sourceLabel,
                        syncNote:
                          'Explain these EXACT verified figures naturally to the caller in short Malabar Malayalam sentences. Do NOT invent extra numbers.',
                      },
                    },
                  ],
                });
              } else if (call.name === 'clearVisualDisplay') {
                safeWsSend(clientWs, { type: 'clear_visual' });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { cleared: true },
                    },
                  ],
                });
              } else if (call.name === 'identifyFaceAndExpression') {
                // Unrelated to websites/animals -> hide browser window & clear animal card immediately
                safeWsSend(clientWs, { type: 'browser_hide', reason: 'camera_topic' });
                safeWsSend(clientWs, { type: 'clear_animal' });
                const freshFrame =
                  latestVideoFrame && Date.now() - latestVideoFrame.updatedAt < 12000
                    ? latestVideoFrame
                    : null;
                if (!freshFrame) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          cameraActive: false,
                          matched: false,
                          message:
                            'Camera is currently off. Kindly ask the caller in sweet Malayalam to tap the camera button so you can see their face.',
                        },
                      },
                    ],
                  });
                } else {
                  const savedFaces = await getAllKnownFaces();
                  const result = await recognizeFaceFromLiveFrame(
                    freshFrame.data,
                    freshFrame.mimeType,
                    savedFaces,
                  );
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          cameraActive: true,
                          ...result,
                        },
                      },
                    ],
                  });
                }
              } else if (call.name === 'inspectLiveCamera') {
                safeWsSend(clientWs, { type: 'browser_hide', reason: 'camera_topic' });
                safeWsSend(clientWs, { type: 'clear_animal' });
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const question =
                  typeof rawArgs['question'] === 'string' ? rawArgs['question'].trim() : '';
                const freshFrame =
                  latestVideoFrame && Date.now() - latestVideoFrame.updatedAt < 12000
                    ? latestVideoFrame
                    : null;
                if (!freshFrame) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          cameraActive: false,
                          description:
                            'Camera is currently off. Kindly ask the caller in sweet Malayalam to turn on the camera button so you can see.',
                        },
                      },
                    ],
                  });
                } else {
                  const scene = await describeLiveCameraScene(
                    freshFrame.data,
                    freshFrame.mimeType,
                    question,
                    freshFrame.facingMode ?? 'user',
                  );
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          cameraActive: true,
                          ...scene,
                        },
                      },
                    ],
                  });
                }
              } else if (call.name === 'generatePdfDocument') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const title = String(rawArgs['title'] || 'FARZANA Document').slice(0, 160);
                const subtitle = rawArgs['subtitle'] ? String(rawArgs['subtitle']).slice(0, 220) : undefined;
                const filename = String(rawArgs['filename'] || title).slice(0, 100);
                const rawSections = Array.isArray(rawArgs['sections']) ? rawArgs['sections'] : [];
                const sections = rawSections.map((s) => {
                  const obj = (s || {}) as Record<string, unknown>;
                  const th = Array.isArray(obj['tableHeaders']) ? obj['tableHeaders'].map(String) : [];
                  const tr = Array.isArray(obj['tableRows'])
                    ? obj['tableRows'].map((r) => (Array.isArray(r) ? r.map(String) : []))
                    : [];
                  return {
                    heading: obj['heading'] ? String(obj['heading']) : undefined,
                    body: obj['body'] ? String(obj['body']) : undefined,
                    bullets: Array.isArray(obj['bullets']) ? obj['bullets'].map(String) : undefined,
                    callout: obj['callout'] ? String(obj['callout']) : undefined,
                    table: th.length > 0 ? { headers: th, rows: tr } : undefined,
                  };
                });
                try {
                  const cfg = await getMediaAdminConfig();
                  if (!cfg.pdfGenEnabled) throw new Error('PDF generation is currently disabled by administrator.');
                  const { buffer, pageCount } = await generateStyledPdfBuffer({
                    title,
                    subtitle,
                    sections: sections.length > 0 ? sections : [{ heading: title, body: 'Generated by FARZANA.' }],
                  });
                  const ownerKey = dbUserId ? `user:${dbUserId}` : `guest:${guestSessionId || 'anon'}`;
                  const stored = await saveGeneratedTempFile({
                    profileKey: ownerKey,
                    userId: dbUserId ?? null,
                    guestSessionId: dbUserId ? null : guestSessionId || null,
                    filename,
                    mimeType: 'application/pdf',
                    format: 'pdf',
                    category: 'pdf',
                    buffer,
                    pageCount,
                  });
                  safeWsSend(clientWs, {
                    type: 'visual_card',
                    card: {
                      id: `pdf-${stored.id}`,
                      kind: 'pdf',
                      topic: title,
                      title,
                      subtitle: subtitle || `${pageCount} page(s) • Real Unicode PDF`,
                      summary: '',
                      sourceLabel: 'FARZANA PDF Engine',
                      dataMode: 'calculated',
                      updatedAt: new Date().toISOString(),
                      fileCard: { ...stored, title, subtitle: stored.filename },
                    },
                  });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: true,
                          filename: stored.filename,
                          pageCount,
                          sizeBytes: stored.sizeBytes,
                          message: `PDF "${stored.filename}" is ready on screen with ${pageCount} page(s). User can preview or download it now.`,
                        },
                      },
                    ],
                  });
                } catch (err) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { ok: false, error: err instanceof Error ? err.message : 'PDF failed' },
                      },
                    ],
                  });
                }
              } else if (call.name === 'generateZipArchive') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const filename = String(rawArgs['filename'] || 'farzana_bundle.zip').slice(0, 100);
                const title = String(rawArgs['title'] || filename).slice(0, 120);
                const rawFiles = Array.isArray(rawArgs['files']) ? rawArgs['files'] : [];
                const files = rawFiles.map((f) => {
                  const obj = (f || {}) as Record<string, unknown>;
                  return { name: String(obj['name'] || 'file.txt'), content: String(obj['content'] || '') };
                });
                try {
                  const cfg = await getMediaAdminConfig();
                  if (!cfg.zipGenEnabled) throw new Error('ZIP generation is currently disabled by administrator.');
                  const { buffer, fileCount, entries } = buildZipFromFiles(files);
                  const ownerKey = dbUserId ? `user:${dbUserId}` : `guest:${guestSessionId || 'anon'}`;
                  const stored = await saveGeneratedTempFile({
                    profileKey: ownerKey,
                    userId: dbUserId ?? null,
                    guestSessionId: dbUserId ? null : guestSessionId || null,
                    filename,
                    mimeType: 'application/zip',
                    format: 'zip',
                    category: 'zip',
                    buffer,
                    fileCount,
                    metadata: { entries },
                  });
                  safeWsSend(clientWs, {
                    type: 'visual_card',
                    card: {
                      id: `zip-${stored.id}`,
                      kind: 'zip',
                      topic: title,
                      title,
                      subtitle: `${fileCount} file(s) bundled`,
                      summary: '',
                      sourceLabel: 'FARZANA ZIP Archive',
                      dataMode: 'calculated',
                      updatedAt: new Date().toISOString(),
                      fileCard: { ...stored, title, entries },
                    },
                  });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: true,
                          filename: stored.filename,
                          fileCount,
                          sizeBytes: stored.sizeBytes,
                          message: `ZIP archive "${stored.filename}" with ${fileCount} files is ready for download on screen.`,
                        },
                      },
                    ],
                  });
                } catch (err) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { ok: false, error: err instanceof Error ? err.message : 'ZIP failed' },
                      },
                    ],
                  });
                }
              } else if (call.name === 'generateDownloadableFile') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const fmt = String(rawArgs['format'] || 'txt').toLowerCase();
                const filename = String(rawArgs['filename'] || `export.${fmt}`).slice(0, 100);
                const title = String(rawArgs['title'] || filename).slice(0, 120);
                const content = String(rawArgs['content'] || '');
                const headers = Array.isArray(rawArgs['headers']) ? rawArgs['headers'].map(String) : ['Column'];
                const rows = Array.isArray(rawArgs['rows'])
                  ? rawArgs['rows'].map((r) => (Array.isArray(r) ? r.map(String) : [String(r)]))
                  : [[content]];
                try {
                  const cfg = await getMediaAdminConfig();
                  if (!cfg.fileGenEnabled) throw new Error('File export is disabled by administrator.');
                  let buffer: Buffer;
                  let mimeType = 'text/plain; charset=utf-8';
                  let category: 'xlsx' | 'csv' | 'doc' | 'json' | 'html' | 'txt' = 'txt';
                  if (fmt === 'xlsx') {
                    buffer = buildSpreadsheetBuffer({ sheetName: title, headers, rows, format: 'xlsx' });
                    mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    category = 'xlsx';
                  } else if (fmt === 'csv') {
                    buffer = buildSpreadsheetBuffer({ headers, rows, format: 'csv' });
                    mimeType = 'text/csv; charset=utf-8';
                    category = 'csv';
                  } else if (fmt === 'docx') {
                    buffer = buildDocxBuffer({ title, paragraphs: content.split(/\n+/).filter(Boolean) });
                    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    category = 'doc';
                  } else if (fmt === 'json') {
                    buffer = Buffer.from(content || '{}', 'utf8');
                    mimeType = 'application/json; charset=utf-8';
                    category = 'json';
                  } else if (fmt === 'html') {
                    buffer = Buffer.from(content, 'utf8');
                    mimeType = 'text/html; charset=utf-8';
                    category = 'html';
                  } else {
                    buffer = Buffer.from(content, 'utf8');
                  }
                  const ownerKey = dbUserId ? `user:${dbUserId}` : `guest:${guestSessionId || 'anon'}`;
                  const stored = await saveGeneratedTempFile({
                    profileKey: ownerKey,
                    userId: dbUserId ?? null,
                    guestSessionId: dbUserId ? null : guestSessionId || null,
                    filename,
                    mimeType,
                    format: fmt,
                    category,
                    buffer,
                  });
                  safeWsSend(clientWs, {
                    type: 'visual_card',
                    card: {
                      id: `file-${stored.id}`,
                      kind: 'file',
                      topic: title,
                      title,
                      subtitle: `${fmt.toUpperCase()} download ready`,
                      summary: '',
                      sourceLabel: 'FARZANA File Engine',
                      dataMode: 'calculated',
                      updatedAt: new Date().toISOString(),
                      fileCard: { ...stored, title },
                    },
                  });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { ok: true, filename: stored.filename, format: fmt.toUpperCase(), sizeBytes: stored.sizeBytes },
                      },
                    ],
                  });
                } catch (err) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { ok: false, error: err instanceof Error ? err.message : 'File creation failed' },
                      },
                    ],
                  });
                }
              } else if (call.name === 'openImageStudio') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const mode = rawArgs['mode'] === 'edit' ? 'edit' : 'generate';
                const prompt = typeof rawArgs['prompt'] === 'string' ? rawArgs['prompt'] : '';
                const title = typeof rawArgs['title'] === 'string' ? rawArgs['title'] : mode === 'edit' ? 'AI Photo Editor' : 'AI Image Generator';
                safeWsSend(clientWs, {
                  type: 'visual_card',
                  card: {
                    id: `img-studio-${Date.now()}`,
                    kind: 'image_studio',
                    topic: title,
                    title,
                    subtitle: mode === 'edit' ? 'Upload or capture photo to edit' : 'Describe any image to generate',
                    summary: '',
                    sourceLabel: 'FARZANA Image Studio',
                    dataMode: 'live',
                    updatedAt: new Date().toISOString(),
                    imageStudio: { initialMode: mode, initialPrompt: prompt },
                  },
                });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        ok: true,
                        message: `Image Studio opened in ${mode} mode on the user's screen with live quota, upload/camera buttons, and download ready.`,
                      },
                    },
                  ],
                });
              } else if (call.name === 'annotateBrowserScreen') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const rawList = Array.isArray(rawArgs['annotations']) ? rawArgs['annotations'] : [];
                const clean = rawList.map((a) => {
                  const obj = (a || {}) as Record<string, unknown>;
                  const t = String(obj['type'] || 'circle');
                  return {
                    type: (['circle', 'arrow', 'box', 'label'].includes(t) ? t : 'circle') as 'circle' | 'arrow' | 'box' | 'label',
                    x: Number(obj['x'] ?? 0.5),
                    y: Number(obj['y'] ?? 0.5),
                    x2: typeof obj['x2'] === 'number' ? obj['x2'] : undefined,
                    y2: typeof obj['y2'] === 'number' ? obj['y2'] : undefined,
                    r: typeof obj['r'] === 'number' ? obj['r'] : undefined,
                    w: typeof obj['w'] === 'number' ? obj['w'] : undefined,
                    h: typeof obj['h'] === 'number' ? obj['h'] : undefined,
                    text: obj['text'] ? String(obj['text']) : undefined,
                    color: obj['color'] ? String(obj['color']) : undefined,
                  };
                });
                const added = sharedBrowserAgent.annotateScreen(clean);
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { ok: true, count: added.length, message: `Drew ${added.length} annotation(s) on the live browser screen.` },
                    },
                  ],
                });
              } else if (call.name === 'requestSafetyApproval') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const actionTypeRaw = String(rawArgs['actionType'] || 'sensitive');
                const actionType = (['send_message', 'spend_money', 'delete_file', 'sensitive'].includes(actionTypeRaw)
                  ? actionTypeRaw
                  : 'sensitive') as 'send_message' | 'spend_money' | 'delete_file' | 'sensitive';
                const title = String(rawArgs['title'] || 'Confirm Action');
                const reason = String(rawArgs['reason'] || 'This action cannot be undone.');
                const approved = await sharedBrowserAgent.requestSafetyApproval({
                  actionType,
                  title,
                  reason,
                });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { ok: true, approved, message: approved ? 'User APPROVED the action.' : 'User DENIED the action. Do NOT proceed.' },
                    },
                  ],
                });
              } else if (call.name === 'runBrowserTask') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const instruction =
                  typeof rawArgs['instruction'] === 'string'
                    ? rawArgs['instruction'].trim()
                    : '';
                if (!instruction) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { started: false, error: 'Empty browser instruction.' },
                      },
                    ],
                  });
                } else {
                  const entitlements = await getUserEntitlements({
                    userId: dbUserId,
                    guestSessionId: dbUserId ? null : guestSessionId,
                    userEmail: dbUserEmail,
                    isVerifiedAdmin: isLiveVerifiedAdmin,
                    ipAddress: clientIp,
                    deviceId: clientDeviceId,
                  });
                  let allowedToRun = true;
                  let deniedMessage = '';
                  if (
                    entitlements.subscriptionsEnabled !== false &&
                    !entitlements.isAdmin &&
                    !entitlements.hasPaidBrowserPlan
                  ) {
                    if (entitlements.browserRequiresPlan) {
                      allowedToRun = false;
                      deniedMessage =
                        'AI Browser Automation requires an active Browser Plan or coupon code. Politely inform the user in Malayalam to apply a coupon code in Profile -> Subscription Plan.';
                    } else {
                      const consumed = await consumeFreeBrowserQuota({
                        ipAddress: clientIp,
                        deviceId: clientDeviceId,
                        userId: dbUserId,
                      });
                      if (!consumed.allowed) {
                        allowedToRun = false;
                        deniedMessage =
                          'This device or IP address has used all 5 free AI Browser tasks. Politely inform the user in Malayalam: ഈ ഫോണിന്റെ/IP അഡ്രസ്സിന്റെ 5 സൗജന്യ AI Browser ഉപയോഗ പരിധി കഴിഞ്ഞു. തുടരാൻ Profile → Subscription Plan വഴി പ്ലാൻ അല്ലെങ്കിൽ കൂപ്പൺ ആക്ടിവേറ്റ് ചെയ്യുക.';
                      }
                    }
                  }
                  if (!allowedToRun) {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            started: false,
                            error: deniedMessage,
                          },
                        },
                      ],
                    });
                  } else {
                  const taskOwner =
                    dbUserId || guestSessionId
                      ? {
                          profileKey: makeProfileKey({ userId: dbUserId, guestSessionId }),
                          userId: dbUserId,
                          guestSessionId: dbUserId ? null : guestSessionId,
                          source: 'voice' as const,
                        }
                      : undefined;
                  if (taskOwner) {
                    activeBrowserTaskOwner = taskOwner;
                  }
                  const toolContextArg =
                    typeof rawArgs['conversationContext'] === 'string'
                      ? rawArgs['conversationContext'].trim()
                      : '';
                  const recentTurns = sessionMessages
                    .slice(-6)
                    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 140)}`)
                    .join('\n');
                  const combinedContext = [toolContextArg, recentTurns].filter(Boolean).join('\n');
                  const result = await sharedBrowserAgent.runTask(instruction, taskOwner, {
                    conversationContext: combinedContext || undefined,
                  });
                  safeWsSend(clientWs, { type: 'clear_animal' });
                  safeWsSend(clientWs, {
                    type: 'browser_activity',
                    action: 'started',
                    goal: instruction,
                  });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          ...result,
                          message:
                            'Previous task stopped if any. Gemini has immediately taken over the browser at full speed and is inspecting live screenshots and clicking now. Give only a crisp instant confirmation — do NOT say "wait" or "നോക്കാം ട്ടോ".',
                        },
                      },
                    ],
                  });
                  }
                }
              } else if (call.name === 'controlBrowserNow') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const validActions = new Set([
                  'click',
                  'close_popup',
                  'type',
                  'clear_text',
                  'scroll',
                  'back',
                  'forward',
                  'reload',
                  'navigate',
                  'press_enter',
                  'stop',
                ]);
                const rawAct =
                  typeof rawArgs['action'] === 'string' ? rawArgs['action'].trim() : '';
                const action = (validActions.has(rawAct) ? rawAct : 'click') as
                  | 'click'
                  | 'close_popup'
                  | 'type'
                  | 'clear_text'
                  | 'scroll'
                  | 'back'
                  | 'forward'
                  | 'reload'
                  | 'navigate'
                  | 'press_enter'
                  | 'stop';
                const target =
                  typeof rawArgs['target'] === 'string' ? rawArgs['target'] : undefined;
                const value = typeof rawArgs['value'] === 'string' ? rawArgs['value'] : undefined;
                const rawDir =
                  typeof rawArgs['direction'] === 'string' ? rawArgs['direction'] : undefined;
                const direction =
                  rawDir === 'up' || rawDir === 'down' || rawDir === 'top' || rawDir === 'bottom'
                    ? rawDir
                    : undefined;
                const pressEnter = Boolean(rawArgs['pressEnter']);

                const result = await sharedBrowserAgent.executeDirectCommand({
                  action,
                  target,
                  value,
                  direction,
                  pressEnter,
                });
                safeWsSend(clientWs, {
                  type: 'browser_activity',
                  action: 'direct',
                  goal: target || action,
                });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: result,
                    },
                  ],
                });
              } else if (call.name === 'readBrowserHtml') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const rawMode =
                  typeof rawArgs['mode'] === 'string' ? rawArgs['mode'].trim().toLowerCase() : '';
                const mode = (
                  rawMode === 'head' ||
                  rawMode === 'forms' ||
                  rawMode === 'links' ||
                  rawMode === 'scripts' ||
                  rawMode === 'main'
                    ? rawMode
                    : 'full'
                ) as 'full' | 'head' | 'forms' | 'links' | 'scripts' | 'main';
                const htmlInfo = await sharedBrowserAgent.readPageHtml(mode);
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: htmlInfo,
                    },
                  ],
                });
              } else if (call.name === 'stopBrowserTask') {
                sharedBrowserAgent.stopTask();
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { stopped: true },
                    },
                  ],
                });
              } else if (call.name === 'getBrowserStatus') {
                const st = sharedBrowserAgent.getLiveAwareness('tool_check', false);
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        browserMode: sharedBrowserAgent.isUsingMyBrowser() ? 'my_browser' : 'in_app_browser',
                        browserVersion: sharedBrowserAgent.isUsingMyBrowser()
                          ? sharedBrowserBridge.getInfo().browserVersion
                          : sharedBrowserAgent.browser.getBrowserVersion(),
                        browserActive: st.browserActive,
                        isRunning: st.isRunning,
                        goal: st.goal,
                        phase: st.phase,
                        statusLabel: st.statusLabel,
                        detail: st.detail,
                        url: st.url,
                        title: st.title,
                        progress: st.progress,
                        visibleTextExcerpt: st.textExcerpt.slice(0, 750),
                        topElements: st.topElements.slice(0, 12),
                        recentSteps: st.recentSteps,
                        pendingApproval: st.pendingApproval
                          ? {
                              reason: st.pendingApproval.reason,
                              targetLabel: st.pendingApproval.targetLabel,
                            }
                          : null,
                        pendingInputRequest: st.pendingInputRequest
                          ? {
                              title: st.pendingInputRequest.title,
                              fields: st.pendingInputRequest.fields.map((f) => ({
                                label: f.label,
                                type: f.type,
                              })),
                            }
                          : null,
                        lastSummary: st.lastSummary,
                      },
                    },
                  ],
                });
              } else if (call.name === 'hideBrowserWindow') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const reason =
                  typeof rawArgs['reason'] === 'string' ? rawArgs['reason'] : 'off_topic';
                safeWsSend(clientWs, { type: 'browser_hide', reason });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { hidden: true },
                    },
                  ],
                });
              } else if (call.name === 'requestUserInputCard') {
                const rawArgs = (call.args || {}) as Record<string, unknown>;
                const title =
                  typeof rawArgs['title'] === 'string' && rawArgs['title'].trim()
                    ? rawArgs['title'].trim()
                    : 'വിവരങ്ങൾ നൽകുക';
                const description =
                  typeof rawArgs['description'] === 'string'
                    ? rawArgs['description'].trim()
                    : undefined;
                const rawIntent =
                  typeof rawArgs['intent'] === 'string' ? rawArgs['intent'].trim().toLowerCase() : '';
                const intent: 'login' | 'register' | 'otp' | 'form' =
                  rawIntent === 'register' || rawIntent === 'otp' || rawIntent === 'form'
                    ? rawIntent
                    : 'login';
                const siteHint =
                  typeof rawArgs['siteHint'] === 'string' ? rawArgs['siteHint'].trim() : undefined;
                const submitLabel =
                  typeof rawArgs['submitLabel'] === 'string' && rawArgs['submitLabel'].trim()
                    ? rawArgs['submitLabel'].trim()
                    : 'Apply';
                const validTypes = new Set(['text', 'email', 'password', 'tel', 'number', 'otp']);
                const rawFields = Array.isArray(rawArgs['fields']) ? rawArgs['fields'] : [];
                const fields = rawFields
                  .map((f) => {
                    const obj = (f || {}) as Record<string, unknown>;
                    const rawType = typeof obj['type'] === 'string' ? obj['type'].trim().toLowerCase() : 'text';
                    const type = (validTypes.has(rawType) ? rawType : 'text') as
                      | 'text'
                      | 'email'
                      | 'password'
                      | 'tel'
                      | 'number'
                      | 'otp';
                    const label =
                      typeof obj['label'] === 'string' && obj['label'].trim()
                        ? obj['label'].trim()
                        : type === 'tel'
                          ? 'Phone Number'
                          : type === 'email'
                            ? 'Email'
                            : type === 'password'
                              ? 'Password'
                              : type === 'otp'
                                ? 'OTP Code'
                                : 'Input';
                    const placeholder =
                      typeof obj['placeholder'] === 'string' ? obj['placeholder'].trim() : undefined;
                    return { label, type, placeholder };
                  })
                  .slice(0, 6);

                if (fields.length === 0) {
                  fields.push({ label: 'Phone Number / Email', type: 'text', placeholder: undefined });
                }

                const card = sharedBrowserAgent.requestUserInputFromVoice({
                  title,
                  description,
                  intent,
                  siteHint,
                  fields,
                  submitLabel,
                });
                safeWsSend(clientWs, {
                  type: 'browser_activity',
                  action: 'input_card',
                  goal: card.title,
                });
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        cardSent: true,
                        title: card.title,
                        fieldsCount: card.fields.length,
                        message:
                          'Input card is now displayed on screen with an Apply button. Briefly ask the caller in sweet Malayalam to fill the card and tap Apply so you can continue (never ask for passwords or OTPs aloud).',
                      },
                    },
                  ],
                });
              } else if (
                [
                  'adminUpdateSetting',
                  'adminQueryAnalytics',
                  'adminManageSecurityBlock',
                  'adminManageCoupons',
                  'adminGetSystemHealth',
                ].includes(call.name || '')
              ) {
                if (!isVerifiedSuperAdmin) {
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: false,
                          error: 'Unauthorized. Only the verified Super Administrator can execute this command.',
                        },
                      },
                    ],
                  });
                } else {
                  const rawArgs = (call.args || {}) as Record<string, unknown>;
                  const result = await runAdminToolAction({
                    toolName: call.name || '',
                    args: rawArgs,
                    actorEmail: verifiedAdminEmail || getAllowedAdminEmail(),
                    actorRole: 'super_admin',
                    source: 'voice',
                    commandText: inputTranscriptBuffer.trim() || `${call.name} ${JSON.stringify(rawArgs)}`,
                    ipAddress: clientIp,
                  });
                  if (call.name === 'adminUpdateSetting' && result.ok) {
                    safeWsSend(clientWs, {
                      type: 'voice_config',
                      setting: result.setting,
                      value: result.newValue,
                    });
                  }
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: result,
                      },
                    ],
                  });
                }
              }
            }
          },
          onerror: (err: unknown) => {
            console.error('Gemini Live session error:', err);
            safeWsSend(clientWs, {
              type: 'error',
              message: 'ശബ്ദ കണക്ഷനിൽ തടസ്സം ഉണ്ടായി. വീണ്ടും ശ്രമിക്കൂ.',
            });
          },
          onclose: () => {
            safeWsSend(clientWs, { type: 'closed' });
          },
        },
      });

      // Enforce remaining time limit server-side while call is live
      if (remainingSeconds !== null) {
        limitTimer = setTimeout(() => {
          void (async () => {
            safeWsSend(clientWs, {
              type: 'limit_reached',
              message: 'നിങ്ങളുടെ സംസാര സമയം അവസാനിച്ചു. തുടരാൻ കൂപ്പൺ കോഡ് apply ചെയ്യൂ.',
            });
            await cleanup('limit_reached');
            clientWs.close();
          })();
        }, remainingSeconds * 1000);
      }

      safeWsSend(clientWs, {
        type: 'ready',
        callSessionId,
        remainingSeconds,
        voiceName: effectiveVoiceName,
        isSuperAdmin: isVerifiedSuperAdmin,
        voiceConfig: {
          voiceSpeed: settings.voiceSpeed ?? 98,
          voicePitch: settings.voicePitch ?? 100,
          voiceVolume: settings.voiceVolume ?? 100,
        },
        upgradeConfig: activeUpgradeConfig,
      });

      // Cleanly close the greeting prompt turn via sendClientContent so Gemini says ONLY
      // "അസ്സലാമു അലൈക്കും" and immediately stays 100% open & attentive to the user's mic!
      liveSession.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: 'Call connected. Greet warmly with ONLY "അസ്സലാമു അലൈക്കും" in natural Malayalam, then listen attentively for my next words.',
              },
            ],
          },
        ],
        turnComplete: true,
      });

      // Attach continuous real-time browser awareness listener to this live voice call
      sharedBrowserAgent.on('live_observation', onBrowserObservation);

      // Seed current browser state silently right away so AI already knows before user asks
      const initialObs = sharedBrowserAgent.getLiveAwareness('call_connected', false);
      if (initialObs.browserActive || initialObs.isRunning || initialObs.lastSummary) {
        onBrowserObservation(initialObs);
      }
    } catch (error) {
      console.error('Failed to start Gemini Live session:', error);
      const message = error instanceof Error ? error.message : 'Unable to start live voice call.';
      safeWsSend(clientWs, { type: 'error', message });
      await cleanup('error');
    }
  };

  clientWs.on('message', async (raw) => {
    try {
      const data = JSON.parse(raw.toString()) as {
        type?: string;
        data?: string;
        idToken?: string;
        guestSessionId?: string;
        language?: string;
        requestId?: string;
        result?: Record<string, unknown>;
        facingMode?: string;
      };

      if (data.type === 'init' && !liveSession) {
        await startLiveSession(data);
        return;
      }

      if (data.type === 'speaker_mode') {
        const mode = (data as { mode?: string }).mode === 'text' ? 'text' : 'voice';
        speakerMode = mode;
        ephemeralTextTurnActive = mode === 'text';
        if (mode === 'voice') {
          safeWsSend(clientWs, { type: 'temp_ai_text', text: '', mode: 'clear' });
        }
        return;
      }

      if (data.type === 'barge_in') {
        if (activeUpgradeConfig.interruptionEnabled) {
          suppressInterruptedAudioUntil = Date.now() + 220;
          safeWsSend(clientWs, { type: 'interrupted' });
        }
        return;
      }

      if (data.type === 'audio' && typeof data.data === 'string' && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: data.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // Ignore transient frame drop during reconnect/close
        }
        return;
      }

      if (data.type === 'video' && typeof data.data === 'string' && liveSession) {
        const cleanData = data.data.slice(0, 600_000);
        const facingMode = data.facingMode === 'environment' ? 'environment' : 'user';
        latestVideoFrame = {
          data: cleanData,
          mimeType: 'image/jpeg',
          updatedAt: Date.now(),
          facingMode,
        };
        liveSession.sendRealtimeInput({
          video: { data: cleanData, mimeType: 'image/jpeg' },
        });
        return;
      }

      if (data.type === 'video_off') {
        latestVideoFrame = null;
        return;
      }

      if (data.type === 'end') {
        await cleanup('ended');
        safeWsSend(clientWs, { type: 'closed' });
      }
    } catch (error) {
      console.error('WebSocket message error:', error);
    }
  });

  clientWs.on('close', () => {
    void cleanup('ended');
  });

  clientWs.on('error', () => {
    void cleanup('error');
  });
});

// Scheduled 24-hour automatic conversation cleanup (never deletes unexpired <24h rows)
const CHAT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
setInterval(() => {
  void (async () => {
    try {
      const result = await runTwentyFourHourChatCleanup();
      if (result.deletedMessages > 0 || result.deletedCalls > 0) {
        console.log('Scheduled 24h chat cleanup completed:', result);
      }
    } catch (error) {
      console.error('Scheduled 24h chat cleanup skipped:', error);
    }
  })();
}, CHAT_CLEANUP_INTERVAL_MS).unref();

// Scheduled 6-month automatic retention cleanup
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
setInterval(() => {
  void (async () => {
    try {
      const settings = await getAiSettings();
      const result = await runSixMonthRetentionCleanup(settings.retentionDays);
      if (
        result.deletedMessages > 0 ||
        result.deletedCalls > 0 ||
        result.deletedInactiveUsers > 0
      ) {
        console.log('Scheduled 6m retention cleanup completed:', result);
      }
    } catch (error) {
      console.error('Scheduled retention cleanup skipped:', error);
    }
  })();
}, CLEANUP_INTERVAL_MS).unref();

// Background Scheduled Browser Task Runner (checks every 60 seconds, decrypts credentials only in memory)
let scheduledRunnerBusy = false;
setInterval(() => {
  if (scheduledRunnerBusy) return;
  void (async () => {
    const snap = await sharedBrowserAgent.getSnapshot().catch(() => null);
    if (!snap || snap.isRunning) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const hhmm = `${hh}:${mm}`;
    const todayDate = now.toISOString().slice(0, 10);

    try {
      const dueTasks = await getDueScheduledBrowserTasks(hhmm, todayDate);
      for (const task of dueTasks) {
        const settings = await getUserBrowserSettings(
          task.profileKey,
          task.userId,
          task.guestSessionId,
        );
        if (!settings.autoWorkEnabled) continue;

        scheduledRunnerBusy = true;
        activeBrowserTaskOwner = {
          profileKey: task.profileKey,
          userId: task.userId,
          guestSessionId: task.guestSessionId,
          source: 'scheduled',
          taskId: task.id,
        };

        // Mark run date upfront so it fires at most once per scheduled day
        await markScheduledTaskRun(task.id, {
          runDate: todayDate,
          status: 'running',
          summary: `Running scheduled job: ${task.title}`,
        });

        const autoFillHandler = (req: {
          fields: Array<{ id: string; label: string; type: string }>;
        }) => {
          if (!settings.autoFillEnabled) return;
          const plainPassword = task.secretCiphertext
            ? decryptSecret(task.secretCiphertext)
            : null;
          if (!task.username && !plainPassword) return;
          const values: Record<string, string> = {};
          let matchedAny = false;
          for (const field of req.fields) {
            if (field.type === 'password' && plainPassword) {
              values[field.id] = plainPassword;
              matchedAny = true;
            } else if (
              (field.type === 'email' ||
                field.type === 'text' ||
                /user|email|phone|mobile|id/i.test(field.label)) &&
              task.username
            ) {
              values[field.id] = task.username;
              matchedAny = true;
            }
          }
          if (matchedAny) {
            setTimeout(() => {
              sharedBrowserAgent.resolveUserInput(values);
            }, 350);
          }
        };

        const finishHandler = (done: { status: string; summary: string }) => {
          sharedBrowserAgent.off('input_needed', autoFillHandler);
          sharedBrowserAgent.off('task_finished', finishHandler);
          scheduledRunnerBusy = false;
          void markScheduledTaskRun(task.id, {
            runDate: todayDate,
            status: done.status,
            summary: done.summary,
          });
        };

        sharedBrowserAgent.on('input_needed', autoFillHandler);
        sharedBrowserAgent.on('task_finished', finishHandler);

        const goal = `Open ${task.targetUrl} and complete this task: ${task.jobDescription}`;
        await sharedBrowserAgent.runTask(goal);
        break; // Run one scheduled browser task at a time cleanly
      }
    } catch (err) {
      scheduledRunnerBusy = false;
      console.error('[ScheduledBrowser] Runner check error:', err);
    }
  })();
}, 60_000).unref();

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  startMediaCleanupScheduler();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FARZANA server listening on http://0.0.0.0:${PORT}`);
    // Safely ensure extended schema columns & tables exist on startup
    void ensureExtendedSchema().then(() => {
      void logSystemEvent({
        level: 'info',
        service: 'server',
        message: 'FARZANA server started with extended voice, analytics, and RBAC schema',
      });
    });
    // Enforce 24-hour chat cleanup & 1-day browser task cleanup right on startup
    void runTwentyFourHourChatCleanup();
    void purgeBrowserTasksAfterOneDay();
    // Pre-warm headless Chromium in the background so first browser task loads instantly in English
    setTimeout(() => {
      void sharedBrowserAgent.browser.warmUp();
    }, 800).unref();
  });
}

void startServer();

// Keep unused export check happy if any helper needs user lookup
export { getUserById };
