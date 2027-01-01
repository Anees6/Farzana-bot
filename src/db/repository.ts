import crypto from 'node:crypto';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAuthState,
  aiSettings,
  auditLogs,
  browserTasks,
  callSessions,
  conversationRules,
  conversations,
  couponCards,
  couponRedemptions,
  featurePlans,
  knownFaces,
  safetyViolations,
  scheduledBrowserTasks,
  securityBlocks,
  userBrowserCookies,
  userBrowserHistory,
  userBrowserSettings,
  userIntelligenceProfiles,
  userPreferences,
  userWebsiteCredentials,
  users,
  websiteExplorations,
} from './schema.ts';
import { encryptSecret, decryptSecret } from '../lib/admin-crypto.ts';
import { ipMatchesRule } from '../lib/moderation.ts';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;

export const DEFAULT_PERSONALITY =
  'Be a sweet, loving, playful, caring, confident, bright 19-year-old Malayali girl speaking live on a phone call. Adapt naturally to the caller’s mood and talk in warm, natural everyday Kerala Malayalam by default.';

const DEFAULT_RULES = [
  {
    triggerPattern: 'what is your name',
    matchMode: 'contains',
    responseText: 'My name is Farzana.',
    scenarioNote: 'Permanent assistant identity',
    category: 'identity',
    priority: 100,
    isActive: true,
  },
  {
    triggerPattern: 'who created you',
    matchMode: 'contains',
    responseText: 'I was created by Aneesh Pallam.',
    scenarioNote: 'Permanent creator attribution',
    category: 'identity',
    priority: 100,
    isActive: true,
  },
  {
    triggerPattern: 'നിന്റെ പേര് എന്താണ്',
    matchMode: 'contains',
    responseText: 'എന്റെ പേര് ഫർസാന എന്നാണ്.',
    scenarioNote: 'Malayalam identity reply',
    category: 'malayalam',
    priority: 100,
    isActive: true,
  },
  {
    triggerPattern: 'നിന്നെ ആരാണ് ഉണ്ടാക്കിയത്',
    matchMode: 'contains',
    responseText: 'എന്നെ ഉണ്ടാക്കിയത് അനീഷ് പള്ളം ആണ്.',
    scenarioNote: 'Malayalam creator reply',
    category: 'malayalam',
    priority: 100,
    isActive: true,
  },
  {
    triggerPattern: 'how are you',
    matchMode: 'contains',
    responseText: "I'm doing great! How are you doing today?",
    scenarioNote: 'Warm everyday check-in',
    category: 'greeting',
    priority: 80,
    isActive: true,
  },
];

let defaultsEnsured = false;

export async function ensureDefaultConfig(): Promise<void> {
  if (defaultsEnsured) return;
  try {
    await db
      .insert(aiSettings)
      .values({
        key: 'default',
        assistantName: 'FARZANA',
        creatorAttribution: 'Aneesh Pallam',
        greetingText: 'Assalamu Alaikum!',
        personalityPrompt: DEFAULT_PERSONALITY,
        voiceName: 'Sulafat',
        voiceGender: 'female',
        voiceStylePreset: 'malabar_female',
        voiceTone: 'natural',
        voiceSpeed: 100,
        defaultLanguage: 'ml',
        defaultFreeMinutes: 10,
        retentionDays: 180,
        wikipediaEnabled: true,
        bargeInEnabled: true,
        couponsEnabled: true,
        liveVoiceEnabled: true,
        explicitModerationEnabled: true,
        explicitStrikeLimit: 3,
      })
      .onConflictDoNothing({ target: aiSettings.key });

    const existingRules = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conversationRules);
    if ((existingRules[0]?.count ?? 0) === 0) {
      await db.insert(conversationRules).values(DEFAULT_RULES);
    }
    defaultsEnsured = true;
  } catch (error) {
    console.error('Failed to ensure default config:', error);
    throw new Error('Database initialization failed. Please try again.', { cause: error });
  }
}

export async function getAiSettings() {
  try {
    await ensureDefaultConfig();
    const rows = await db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.key, 'default'))
      .limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to fetch AI settings:', error);
    throw new Error('Unable to load assistant settings.', { cause: error });
  }
}

export async function updateAiSettings(patch: {
  assistantName?: string;
  creatorAttribution?: string;
  greetingText?: string;
  personalityPrompt?: string;
  voiceName?: string;
  voiceGender?: string;
  voiceStylePreset?: string;
  voiceTone?: string;
  voiceSpeed?: number;
  voicePitch?: number;
  voiceVolume?: number;
  voiceEmotion?: string;
  voiceSweetness?: number;
  voiceEnergy?: number;
  voiceStability?: number;
  voiceClarity?: number;
  malayalamPronunciation?: string;
  keralaAccent?: string;
  arabicPronunciation?: string;
  arabicExpressionsEnabled?: boolean;
  speakingPauseMs?: number;
  responseLength?: string;
  speakingStyle?: string;
  defaultLanguage?: string;
  defaultFreeMinutes?: number;
  retentionDays?: number;
  wikipediaEnabled?: boolean;
  bargeInEnabled?: boolean;
  couponsEnabled?: boolean;
  liveVoiceEnabled?: boolean;
  registrationEnabled?: boolean;
  guestAccessEnabled?: boolean;
  notificationsEnabled?: boolean;
  ipBlockingEnabled?: boolean;
  maintenanceMode?: boolean;
  explicitModerationEnabled?: boolean;
  explicitStrikeLimit?: number;
  headerCustomCss?: string | null;
  headerGraphicUrl?: string | null;
  upgradeConfigJson?: string;
  themeConfigJson?: string;
  themeStyleRequiresPlan?: boolean;
  browserRequiresPlan?: boolean;
  subscriptionsEnabled?: boolean;
  googleLoginEnabled?: boolean;
  facebookLoginEnabled?: boolean;
}) {
  try {
    await ensureDefaultConfig();
    const rows = await db
      .update(aiSettings)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(aiSettings.key, 'default'))
      .returning();
    return rows[0];
  } catch (error) {
    console.error('Failed to update AI settings:', error);
    throw new Error('Unable to save assistant settings.', { cause: error });
  }
}

export async function getConversationRules(activeOnly = false) {
  try {
    await ensureDefaultConfig();
    const query = activeOnly
      ? db
          .select()
          .from(conversationRules)
          .where(eq(conversationRules.isActive, true))
          .orderBy(desc(conversationRules.priority), desc(conversationRules.updatedAt))
      : db
          .select()
          .from(conversationRules)
          .orderBy(desc(conversationRules.priority), desc(conversationRules.updatedAt));
    return await query;
  } catch (error) {
    console.error('Failed to fetch conversation rules:', error);
    throw new Error('Unable to load conversation rules.', { cause: error });
  }
}

export async function createConversationRule(input: {
  triggerPattern: string;
  matchMode: string;
  responseText: string;
  scenarioNote?: string | null;
  category?: string;
  priority?: number;
  isActive?: boolean;
}) {
  try {
    const [row] = await db
      .insert(conversationRules)
      .values({
        triggerPattern: input.triggerPattern,
        matchMode: input.matchMode,
        responseText: input.responseText,
        scenarioNote: input.scenarioNote ?? null,
        category: input.category ?? 'general',
        priority: input.priority ?? 10,
        isActive: input.isActive ?? true,
        updatedAt: new Date(),
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to create conversation rule:', error);
    throw new Error('Unable to create conversation rule.', { cause: error });
  }
}

export async function updateConversationRule(
  id: number,
  input: Partial<{
    triggerPattern: string;
    matchMode: string;
    responseText: string;
    scenarioNote: string | null;
    category: string;
    priority: number;
    isActive: boolean;
  }>,
) {
  try {
    const [row] = await db
      .update(conversationRules)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(conversationRules.id, id))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Failed to update conversation rule:', error);
    throw new Error('Unable to update conversation rule.', { cause: error });
  }
}

export async function deleteConversationRule(id: number): Promise<boolean> {
  try {
    const rows = await db
      .delete(conversationRules)
      .where(eq(conversationRules.id, id))
      .returning({ id: conversationRules.id });
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to delete conversation rule:', error);
    throw new Error('Unable to delete conversation rule.', { cause: error });
  }
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
  phoneNumber?: string | null;
}) {
  try {
    const settings = await getAiSettings();
    const starterSeconds = Math.max(60, (settings.defaultFreeMinutes ?? 10) * 60);

    // Enforce registrationEnabled strictly on brand-new accounts
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);
    if (existing.length === 0 && settings.registrationEnabled === false) {
      throw new Error('New user registrations are temporarily disabled by the administrator.');
    }

    const now = new Date();
    const retentionExpiresAt = new Date(now.getTime() + SIX_MONTHS_MS);

    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
        phoneNumber: params.phoneNumber ?? null,
        preferredLanguage: 'ml',
        timeLimitSeconds: starterSeconds,
        totalSecondsUsed: 0,
        lifetimeConversations: 0,
        isBlocked: false,
        lastSeenAt: now,
        retentionExpiresAt,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? undefined,
          photoUrl: params.photoUrl ?? undefined,
          phoneNumber: params.phoneNumber ?? undefined,
          lastSeenAt: now,
          retentionExpiresAt,
        },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to upsert user:', error);
    throw new Error('Unable to sync user profile.', { cause: error });
  }
}

export async function getUserById(userId: number) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to load user by ID:', error);
    return null;
  }
}

export async function createCallSession(params: {
  userId?: number | null;
  guestSessionId?: string | null;
  language?: string;
}) {
  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TWENTY_FOUR_HOURS_MS);
    const [row] = await db
      .insert(callSessions)
      .values({
        userId: params.userId ?? null,
        guestSessionId: params.guestSessionId ?? null,
        status: 'connected',
        language: params.language ?? 'ml',
        startedAt: now,
        expiresAt,
      })
      .returning();
    if (params.userId) {
      await db
        .update(users)
        .set({
          lifetimeConversations: sql`${users.lifetimeConversations} + 1`,
          lastSeenAt: now,
          retentionExpiresAt: new Date(now.getTime() + SIX_MONTHS_MS),
        })
        .where(eq(users.id, params.userId));
    }
    return row;
  } catch (error) {
    console.error('Failed to create call session:', error);
    throw new Error('Unable to record call session.', { cause: error });
  }
}

export async function finalizeCallSessionWithUsage(params: {
  callSessionId: number;
  userId?: number | null;
  durationSeconds: number;
  status?: string;
}) {
  const safeSeconds = Math.max(0, Math.round(params.durationSeconds));
  try {
    await db
      .update(callSessions)
      .set({
        status: params.status ?? 'ended',
        durationSeconds: safeSeconds,
        endedAt: new Date(),
      })
      .where(eq(callSessions.id, params.callSessionId));

    if (params.userId && safeSeconds > 0) {
      await db
        .update(users)
        .set({
          totalSecondsUsed: sql`${users.totalSecondsUsed} + ${safeSeconds}`,
          lastSeenAt: new Date(),
        })
        .where(eq(users.id, params.userId));
    }
  } catch (error) {
    console.error('Failed to finalize call session & usage:', error);
  }
}

export async function saveConversationMessage(params: {
  callSessionId?: number | null;
  userId?: number | null;
  guestSessionId?: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  visualCardJson?: string | null;
}) {
  try {
    const trimmed = params.content.trim();
    if (!trimmed) return null;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TWENTY_FOUR_HOURS_MS);
    const [row] = await db
      .insert(conversations)
      .values({
        callSessionId: params.callSessionId ?? null,
        userId: params.userId ?? null,
        guestSessionId: params.guestSessionId ?? null,
        role: params.role,
        content: trimmed,
        visualCardJson: params.visualCardJson ?? null,
        createdAt: now,
        expiresAt,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to save conversation message:', error);
    return null;
  }
}

export async function getRecentUserContext(userId: number) {
  try {
    const now = new Date();
    const rows = await db
      .select({ role: conversations.role, content: conversations.content })
      .from(conversations)
      .where(
        and(
          eq(conversations.userId, userId),
          sql`(${conversations.expiresAt} IS NULL OR ${conversations.expiresAt} > ${now})`,
        ),
      )
      .orderBy(desc(conversations.createdAt))
      .limit(8);
    return rows
      .reverse()
      .map((r) => `${r.role === 'user' ? 'User' : 'Farzana'}: ${r.content.slice(0, 120)}`);
  } catch {
    return [];
  }
}

export async function getRecentGuestContext(guestSessionId: string) {
  try {
    const now = new Date();
    const rows = await db
      .select({ role: conversations.role, content: conversations.content })
      .from(conversations)
      .where(
        and(
          eq(conversations.guestSessionId, guestSessionId),
          sql`${conversations.userId} IS NULL`,
          sql`(${conversations.expiresAt} IS NULL OR ${conversations.expiresAt} > ${now})`,
        ),
      )
      .orderBy(desc(conversations.createdAt))
      .limit(8);
    return rows
      .reverse()
      .map((r) => `${r.role === 'user' ? 'User' : 'Farzana'}: ${r.content.slice(0, 120)}`);
  } catch {
    return [];
  }
}

// ===== 4-Digit Coupon Cards =====

async function generateUniqueFourDigitCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = String(crypto.randomInt(1000, 10000));
    const existing = await db
      .select({ id: couponCards.id })
      .from(couponCards)
      .where(eq(couponCards.code, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
  }
  throw new Error('Unable to generate a unique 4-digit code. Try clearing old coupons.');
}

export async function createCouponCard(input: {
  minutesGranted: number;
  maxUses: number;
  note?: string | null;
  customCode?: string | null;
  planId?: number | null;
  grantsThemeStyle?: boolean;
  grantsBrowserAccess?: boolean;
  accessDurationDays?: number;
}) {
  try {
    const code =
      input.customCode && /^\d{4}$/.test(input.customCode.trim())
        ? input.customCode.trim()
        : await generateUniqueFourDigitCode();

    let planMinutes = 0;
    let planTheme = false;
    let planBrowser = false;
    let planDays = 30;
    if (input.planId) {
      const [plan] = await db
        .select()
        .from(featurePlans)
        .where(eq(featurePlans.id, input.planId))
        .limit(1);
      if (plan) {
        planMinutes = plan.talkMinutesIncluded || 0;
        planTheme = Boolean(plan.grantsThemeStyle);
        planBrowser = Boolean(plan.grantsBrowserAccess);
        planDays = plan.durationDays;
      }
    }

    const grantsThemeStyle = Boolean(input.grantsThemeStyle || planTheme);
    const grantsBrowserAccess = Boolean(input.grantsBrowserAccess || planBrowser);
    const accessDurationDays =
      typeof input.accessDurationDays === 'number'
        ? Math.max(0, Math.min(3650, Math.round(input.accessDurationDays)))
        : planDays;
    const minVal = grantsThemeStyle || grantsBrowserAccess ? 0 : 1;
    const requestedMinutes =
      typeof input.minutesGranted === 'number' ? Math.round(input.minutesGranted) : planMinutes;

    const [card] = await db
      .insert(couponCards)
      .values({
        code,
        minutesGranted: Math.max(minVal, Math.min(10000, requestedMinutes || planMinutes)),
        maxUses: Math.max(1, Math.min(10000, Math.round(input.maxUses))),
        usedCount: 0,
        planId: input.planId ?? null,
        grantsThemeStyle,
        grantsBrowserAccess,
        accessDurationDays,
        isActive: true,
        note: input.note?.trim() || null,
      })
      .returning();
    return card;
  } catch (error) {
    console.error('Failed to create coupon card:', error);
    throw new Error('Could not generate coupon card. Code may already exist.', { cause: error });
  }
}

export async function getAllCouponCards() {
  try {
    return await db
      .select()
      .from(couponCards)
      .orderBy(desc(couponCards.createdAt));
  } catch (error) {
    console.error('Failed to list coupon cards:', error);
    throw new Error('Unable to load coupon cards.', { cause: error });
  }
}

export async function toggleCouponCardActive(id: number, isActive: boolean) {
  try {
    const [row] = await db
      .update(couponCards)
      .set({ isActive })
      .where(eq(couponCards.id, id))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Failed to update coupon:', error);
    throw new Error('Unable to update coupon card.', { cause: error });
  }
}

export async function deleteCouponCard(id: number): Promise<boolean> {
  try {
    const rows = await db
      .delete(couponCards)
      .where(eq(couponCards.id, id))
      .returning({ id: couponCards.id });
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to delete coupon:', error);
    throw new Error('Unable to delete coupon card.', { cause: error });
  }
}

export async function redeemCouponForUser(userId: number, rawCode: string) {
  const code = rawCode.trim();
  if (!/^\d{4}$/.test(code)) {
    throw new Error('Enter a valid 4-digit coupon number.');
  }

  return await db.transaction(async (tx) => {
    const [coupon] = await tx
      .select()
      .from(couponCards)
      .where(eq(couponCards.code, code))
      .limit(1);

    if (!coupon || !coupon.isActive) {
      throw new Error('Invalid or inactive coupon code.');
    }
    if (coupon.usedCount >= coupon.maxUses) {
      throw new Error('This coupon code has already reached its usage limit.');
    }

    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
      throw new Error('This coupon code has expired.');
    }

    const [already] = await tx
      .select({ id: couponRedemptions.id })
      .from(couponRedemptions)
      .where(
        and(eq(couponRedemptions.couponId, coupon.id), eq(couponRedemptions.userId, userId)),
      )
      .limit(1);

    if (already) {
      throw new Error('You have already redeemed this coupon code.');
    }

    // Resolve optional linked Feature Plan
    let linkedPlan: (typeof featurePlans.$inferSelect) | null = null;
    if (coupon.planId) {
      const [plan] = await tx
        .select()
        .from(featurePlans)
        .where(eq(featurePlans.id, coupon.planId))
        .limit(1);
      linkedPlan = plan ?? null;
    }

    const grantsThemeStyle = Boolean(coupon.grantsThemeStyle || linkedPlan?.grantsThemeStyle);
    const grantsBrowserAccess = Boolean(
      coupon.grantsBrowserAccess || linkedPlan?.grantsBrowserAccess,
    );
    const durationDays =
      typeof coupon.accessDurationDays === 'number'
        ? coupon.accessDurationDays
        : (linkedPlan?.durationDays ?? 30);
    const effectiveMinutes = Math.max(
      0,
      (coupon.minutesGranted ?? 0) || (linkedPlan?.talkMinutesIncluded ?? 0),
    );
    const addedSeconds = effectiveMinutes * 60;

    // Atomic conditional increment guarding against concurrent double redemption
    const updatedCoupons = await tx
      .update(couponCards)
      .set({ usedCount: sql`${couponCards.usedCount} + 1` })
      .where(
        and(
          eq(couponCards.id, coupon.id),
          eq(couponCards.isActive, true),
          sql`${couponCards.usedCount} < ${couponCards.maxUses}`,
        ),
      )
      .returning();

    if (updatedCoupons.length === 0) {
      throw new Error('This coupon code is no longer available.');
    }

    await tx.insert(couponRedemptions).values({
      couponId: coupon.id,
      userId,
      minutesAdded: effectiveMinutes,
    });

    const [updatedUser] = await tx
      .update(users)
      .set({
        timeLimitSeconds: sql`${users.timeLimitSeconds} + ${addedSeconds}`,
        lastSeenAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    // Grant Theme/Style and/or AI Browser access on this user's private user_preferences row
    if (grantsThemeStyle || grantsBrowserAccess || linkedPlan) {
      const profileKey = `user:${userId}`;
      const [existingPref] = await tx
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.profileKey, profileKey))
        .limit(1);

      const nowMs = Date.now();
      const extendMs = Math.max(0, durationDays) * 24 * 60 * 60 * 1000;
      const computeExpiry = (currentDate: Date | null | undefined) => {
        if (durationDays === 0) return null;
        const base = currentDate ? Math.max(nowMs, new Date(currentDate).getTime()) : nowMs;
        return new Date(base + extendMs);
      };

      const nextThemePermanent = grantsThemeStyle
        ? Boolean(existingPref?.themeStylePermanent || durationDays === 0)
        : Boolean(existingPref?.themeStylePermanent);
      const nextThemeUntil = grantsThemeStyle
        ? nextThemePermanent
          ? null
          : computeExpiry(existingPref?.themeStyleUnlockedUntil)
        : existingPref?.themeStyleUnlockedUntil ?? null;

      const nextBrowserPermanent = grantsBrowserAccess
        ? Boolean(existingPref?.browserAccessPermanent || durationDays === 0)
        : Boolean(existingPref?.browserAccessPermanent);
      const nextBrowserUntil = grantsBrowserAccess
        ? nextBrowserPermanent
          ? null
          : computeExpiry(existingPref?.browserAccessUnlockedUntil)
        : existingPref?.browserAccessUnlockedUntil ?? null;

      const planName =
        linkedPlan?.name ??
        existingPref?.activePlanName ??
        (grantsThemeStyle && grantsBrowserAccess
          ? 'VIP Theme + Browser'
          : grantsThemeStyle
            ? 'Theme & Style'
            : grantsBrowserAccess
              ? 'AI Browser Access'
              : null);

      if (existingPref) {
        await tx
          .update(userPreferences)
          .set({
            activePlanId: linkedPlan?.id ?? existingPref.activePlanId ?? null,
            activePlanName: planName,
            themeStylePermanent: nextThemePermanent,
            themeStyleUnlockedUntil: nextThemeUntil,
            browserAccessPermanent: nextBrowserPermanent,
            browserAccessUnlockedUntil: nextBrowserUntil,
            updatedAt: new Date(),
          })
          .where(eq(userPreferences.profileKey, profileKey));
      } else {
        await tx.insert(userPreferences).values({
          profileKey,
          userId,
          guestSessionId: null,
          activePlanId: linkedPlan?.id ?? null,
          activePlanName: planName,
          themeStylePermanent: nextThemePermanent,
          themeStyleUnlockedUntil: nextThemeUntil,
          browserAccessPermanent: nextBrowserPermanent,
          browserAccessUnlockedUntil: nextBrowserUntil,
          themeConfigJson: '{}',
          updatedAt: new Date(),
        });
      }
    }

    return {
      minutesAdded: effectiveMinutes,
      code: coupon.code,
      user: updatedUser,
      unlockedThemeStyle: grantsThemeStyle,
      unlockedBrowserAccess: grantsBrowserAccess,
      accessDurationDays: durationDays,
      planName: linkedPlan?.name ?? null,
    };
  });
}

// ===== Admin Stats & Overview =====

export async function getAdminStats() {
  try {
    await ensureDefaultConfig();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);

    const [totalUsersRow] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const [activeUsersRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(sql`${users.lastSeenAt} >= ${sevenDaysAgo}`);
    const [blockedUsersRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.isBlocked, true));
    const [totalCallsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(callSessions);
    const [totalTalkSecondsRow] = await db
      .select({ total: sql<number>`coalesce(sum(${users.totalSecondsUsed}), 0)::int` })
      .from(users);
    const [expiredMessagesRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conversations)
      .where(lt(conversations.createdAt, sixMonthsAgo));
    const [totalRulesRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conversationRules);
    const [totalCouponsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(couponCards);
    const [totalKnownFacesRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(knownFaces);

    return {
      totalUsers: totalUsersRow?.count ?? 0,
      activeUsers: activeUsersRow?.count ?? 0,
      blockedUsers: blockedUsersRow?.count ?? 0,
      totalCalls: totalCallsRow?.count ?? 0,
      totalTalkSeconds: totalTalkSecondsRow?.total ?? 0,
      expiredRecordsPending: expiredMessagesRow?.count ?? 0,
      totalRules: totalRulesRow?.count ?? 0,
      totalCoupons: totalCouponsRow?.count ?? 0,
      totalKnownFaces: totalKnownFacesRow?.count ?? 0,
    };
  } catch (error) {
    console.error('Failed to fetch admin stats:', error);
    throw new Error('Unable to load dashboard metrics.', { cause: error });
  }
}

export async function getAdminDataOverview() {
  try {
    const [userRows, callRows, couponRows, faceRows, logRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.totalSecondsUsed), desc(users.lastSeenAt)).limit(100),
      db.select().from(callSessions).orderBy(desc(callSessions.startedAt)).limit(60),
      db.select().from(couponCards).orderBy(desc(couponCards.createdAt)).limit(80),
      db.select().from(knownFaces).orderBy(desc(knownFaces.updatedAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40),
    ]);
    return {
      users: userRows,
      calls: callRows,
      coupons: couponRows,
      knownFaces: faceRows,
      auditLogs: logRows,
    };
  } catch (error) {
    console.error('Failed to fetch admin overview:', error);
    throw new Error('Unable to load admin records.', { cause: error });
  }
}

// ===== Admin Known Faces Shelf CRUD =====

export async function getAllKnownFaces() {
  try {
    return await db.select().from(knownFaces).orderBy(desc(knownFaces.updatedAt));
  } catch (error) {
    console.error('Failed to load known faces:', error);
    throw new Error('Unable to load saved faces.', { cause: error });
  }
}

export async function createKnownFace(input: {
  name: string;
  imageDataUrl: string;
  mimeType: string;
}) {
  try {
    const [row] = await db
      .insert(knownFaces)
      .values({
        name: input.name.trim(),
        imageDataUrl: input.imageDataUrl,
        mimeType: input.mimeType,
        updatedAt: new Date(),
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to save known face:', error);
    throw new Error('Unable to save face photo.', { cause: error });
  }
}

export async function updateKnownFace(
  id: number,
  input: { name?: string; imageDataUrl?: string; mimeType?: string },
) {
  try {
    const [row] = await db
      .update(knownFaces)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(knownFaces.id, id))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Failed to update known face:', error);
    throw new Error('Unable to update face entry.', { cause: error });
  }
}

export async function deleteKnownFace(id: number): Promise<boolean> {
  try {
    const rows = await db
      .delete(knownFaces)
      .where(eq(knownFaces.id, id))
      .returning({ id: knownFaces.id });
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to delete known face:', error);
    throw new Error('Unable to delete face photo.', { cause: error });
  }
}

export async function runTwentyFourHourChatCleanup() {
  try {
    const now = new Date();
    const oneDayCutoff = new Date(now.getTime() - TWENTY_FOUR_HOURS_MS);

    // Strictly delete ONLY messages/sessions whose 24-hour retention period HAS EXPIRED
    const deletedMessages = await db
      .delete(conversations)
      .where(
        sql`(${conversations.expiresAt} IS NOT NULL AND ${conversations.expiresAt} <= ${now}) OR (${conversations.expiresAt} IS NULL AND ${conversations.createdAt} <= ${oneDayCutoff})`,
      )
      .returning({ id: conversations.id });

    const deletedCalls = await db
      .delete(callSessions)
      .where(
        sql`(${callSessions.expiresAt} IS NOT NULL AND ${callSessions.expiresAt} <= ${now}) OR (${callSessions.expiresAt} IS NULL AND ${callSessions.startedAt} <= ${oneDayCutoff})`,
      )
      .returning({ id: callSessions.id });

    return {
      ranAt: now.toISOString(),
      deletedMessages: deletedMessages.length,
      deletedCalls: deletedCalls.length,
    };
  } catch (error) {
    console.error('24-hour chat cleanup failed:', error);
    return { ranAt: new Date().toISOString(), deletedMessages: 0, deletedCalls: 0 };
  }
}

export async function runSixMonthRetentionCleanup(retentionDays = 180) {
  try {
    const safeDays = Math.max(1, Math.min(3650, Math.round(retentionDays)));
    const cutoff = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
    const oneDayCutoff = new Date(Date.now() - TWENTY_FOUR_HOURS_MS);

    // 1. Always enforce exact 24-hour conversation cleanup
    const chatResult = await runTwentyFourHourChatCleanup();

    // 2. Delete inactive registered user & admin accounts past 6-month retention
    // Cascades cleanly to user_sessions, coupon_redemptions, intelligence profiles, browser settings/history/tasks
    const deletedInactiveUsers = await db
      .delete(users)
      .where(
        sql`(${users.retentionExpiresAt} IS NOT NULL AND ${users.retentionExpiresAt} <= ${new Date()}) OR (${users.retentionExpiresAt} IS NULL AND ${users.lastSeenAt} < ${cutoff})`,
      )
      .returning({ id: users.id });

    // Also prune stale guest intelligence profiles inactive for > 6 months
    await db
      .delete(userIntelligenceProfiles)
      .where(
        and(
          eq(userIntelligenceProfiles.isGuest, true),
          lt(userIntelligenceProfiles.lastActiveAt, cutoff),
        ),
      );

    const deletedInactiveAdmins = await db
      .delete(adminAuthState)
      .where(lt(adminAuthState.updatedAt, cutoff))
      .returning({ id: adminAuthState.id });

    // 3. Delete browser tasks older than 1 day & ensure NO browser screenshots remain in DB
    const deletedBrowserTasks = await db
      .delete(browserTasks)
      .where(lt(browserTasks.updatedAt, oneDayCutoff))
      .returning({ id: browserTasks.id });

    await db
      .update(browserTasks)
      .set({ screenshotDataUrl: null })
      .where(sql`${browserTasks.screenshotDataUrl} IS NOT NULL`);

    return {
      cutoff: cutoff.toISOString(),
      deletedMessages: chatResult.deletedMessages,
      deletedCalls: chatResult.deletedCalls,
      deletedInactiveUsers: deletedInactiveUsers.length + deletedInactiveAdmins.length,
      deletedBrowserTasks: deletedBrowserTasks.length,
    };
  } catch (error) {
    console.error('Retention cleanup failed:', error);
    throw new Error('Unable to run database cleanup.', { cause: error });
  }
}

export async function touchAdminLoginTimestamp(email: string) {
  try {
    await db
      .update(adminAuthState)
      .set({ updatedAt: new Date() })
      .where(eq(adminAuthState.email, email));
  } catch {
    // non-fatal
  }
}

export async function purgeBrowserTasksAfterOneDay() {
  try {
    const oneDayCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db
      .delete(browserTasks)
      .where(lt(browserTasks.updatedAt, oneDayCutoff));
    await db
      .update(browserTasks)
      .set({ screenshotDataUrl: null })
      .where(sql`${browserTasks.screenshotDataUrl} IS NOT NULL`);
  } catch (error) {
    console.error('Failed to purge expired browser tasks:', error);
  }
}

export async function updateUserIdentityByAdmin(
  id: number,
  patch: {
    displayName?: string | null;
    role?: string;
    consentMemory?: boolean;
    isBlocked?: boolean;
    timeLimitSeconds?: number;
    totalSecondsUsed?: number;
  },
) {
  try {
    const [row] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, id))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Admin user update failed:', error);
    throw new Error('Unable to update user record.', { cause: error });
  }
}

export async function getAdminAuthRecord(email: string) {
  try {
    const rows = await db
      .select()
      .from(adminAuthState)
      .where(eq(adminAuthState.email, email))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to read admin auth record:', error);
    throw new Error('Authentication lookup failed.', { cause: error });
  }
}

export async function hasAnyAdminAuthRecord(): Promise<boolean> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminAuthState);
    return (rows[0]?.count ?? 0) > 0;
  } catch (error) {
    console.error('Failed to check admin auth state:', error);
    throw new Error('Authentication state lookup failed.', { cause: error });
  }
}

export async function createAdminAuthRecord(email: string, passwordHash: string) {
  try {
    const [row] = await db
      .insert(adminAuthState)
      .values({ email, passwordHash, updatedAt: new Date() })
      .onConflictDoNothing({ target: adminAuthState.email })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Failed to save admin credentials:', error);
    throw new Error('Unable to save administrator credentials.', { cause: error });
  }
}

export async function writeAuditLog(params: {
  actorEmail?: string | null;
  action: string;
  details?: string | null;
  ipHash?: string | null;
}) {
  try {
    await db.insert(auditLogs).values({
      actorEmail: params.actorEmail ?? null,
      action: params.action,
      details: params.details ?? null,
      ipHash: params.ipHash ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

// ===== Autonomous Browser Agent Task Persistence =====

export async function createBrowserTask(input: {
  sessionKey?: string;
  goal: string;
  status?: string;
  currentUrl?: string | null;
}) {
  try {
    const [row] = await db
      .insert(browserTasks)
      .values({
        sessionKey: input.sessionKey ?? 'default',
        goal: input.goal.slice(0, 500),
        status: input.status ?? 'running',
        currentUrl: input.currentUrl ?? null,
        stepsJson: '[]',
        updatedAt: new Date(),
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to create browser task:', error);
    return null;
  }
}

export async function updateBrowserTask(
  id: number,
  patch: {
    status?: string;
    currentUrl?: string | null;
    summary?: string | null;
    stepsJson?: string;
    screenshotDataUrl?: string | null;
  },
) {
  try {
    const [row] = await db
      .update(browserTasks)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(browserTasks.id, id))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Failed to update browser task:', error);
    return null;
  }
}

export async function listBrowserTasks(limit = 20) {
  try {
    return await db
      .select()
      .from(browserTasks)
      .orderBy(desc(browserTasks.updatedAt))
      .limit(Math.max(1, Math.min(50, limit)));
  } catch (error) {
    console.error('Failed to list browser tasks:', error);
    return [];
  }
}

// ===== User Intelligence & Personalization Profiles =====

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : [];
  } catch {
    return [];
  }
}

function mergeUniqueStrings(existing: string[], incoming?: string[], cap = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of [...existing, ...(incoming ?? [])]) {
    const clean = val.trim().slice(0, 48);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= cap) break;
  }
  return out;
}

export function serializeIntelligenceProfile(
  row: typeof userIntelligenceProfiles.$inferSelect,
) {
  return {
    id: row.id,
    profileKey: row.profileKey,
    userId: row.userId,
    guestSessionId: row.guestSessionId,
    isGuest: row.isGuest,
    displayName: row.displayName,
    interests: parseStringArray(row.interestsJson),
    favouriteTopics: parseStringArray(row.favouriteTopicsJson),
    communicationStyle: row.communicationStyle,
    preferredLanguage: row.preferredLanguage,
    personalityTraits: parseStringArray(row.personalityTraitsJson),
    favouriteActivities: parseStringArray(row.favouriteActivitiesJson),
    frequentlyDiscussedSubjects: parseStringArray(row.frequentlyDiscussedJson),
    preferredResponseStyle: row.preferredResponseStyle,
    emotionalPreferences: parseStringArray(row.emotionalPreferencesJson),
    enjoyedTopics: parseStringArray(row.enjoyedTopicsJson),
    flirtComfortLevel: row.flirtComfortLevel,
    personalizationSummary: row.personalizationSummary,
    totalConversations: row.totalConversations,
    lastActiveAt: row.lastActiveAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getIntelligenceProfileByKey(profileKey: string) {
  try {
    const rows = await db
      .select()
      .from(userIntelligenceProfiles)
      .where(eq(userIntelligenceProfiles.profileKey, profileKey))
      .limit(1);
    return rows[0] ? serializeIntelligenceProfile(rows[0]) : null;
  } catch (error) {
    console.error('Failed to read intelligence profile:', error);
    return null;
  }
}

export async function mergeIntelligenceProfile(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  isGuest: boolean;
  displayName?: string | null;
  patch: {
    interests?: string[];
    favouriteTopics?: string[];
    communicationStyle?: string;
    preferredLanguage?: string;
    personalityTraits?: string[];
    favouriteActivities?: string[];
    frequentlyDiscussedSubjects?: string[];
    preferredResponseStyle?: string;
    emotionalPreferences?: string[];
    enjoyedTopics?: string[];
    flirtComfortLevel?: string;
    personalizationSummary?: string;
  };
  incrementConversation?: boolean;
}) {
  try {
    const now = new Date();
    const existingRows = await db
      .select()
      .from(userIntelligenceProfiles)
      .where(eq(userIntelligenceProfiles.profileKey, input.profileKey))
      .limit(1);
    const existing = existingRows[0];

    const p = input.patch || {};
    if (!existing) {
      const [inserted] = await db
        .insert(userIntelligenceProfiles)
        .values({
          profileKey: input.profileKey,
          userId: input.userId ?? null,
          guestSessionId: input.guestSessionId ?? null,
          isGuest: input.isGuest,
          displayName: input.displayName ?? null,
          interestsJson: JSON.stringify(mergeUniqueStrings([], p.interests)),
          favouriteTopicsJson: JSON.stringify(mergeUniqueStrings([], p.favouriteTopics)),
          communicationStyle: (p.communicationStyle || 'friendly').slice(0, 40),
          preferredLanguage: (p.preferredLanguage || 'ml').slice(0, 20),
          personalityTraitsJson: JSON.stringify(mergeUniqueStrings([], p.personalityTraits)),
          favouriteActivitiesJson: JSON.stringify(mergeUniqueStrings([], p.favouriteActivities)),
          frequentlyDiscussedJson: JSON.stringify(mergeUniqueStrings([], p.frequentlyDiscussedSubjects)),
          preferredResponseStyle: (p.preferredResponseStyle || 'balanced').slice(0, 40),
          emotionalPreferencesJson: JSON.stringify(mergeUniqueStrings([], p.emotionalPreferences)),
          enjoyedTopicsJson: JSON.stringify(mergeUniqueStrings([], p.enjoyedTopics)),
          flirtComfortLevel:
            p.flirtComfortLevel === 'low' || p.flirtComfortLevel === 'romantic'
              ? p.flirtComfortLevel
              : 'playful',
          personalizationSummary: (p.personalizationSummary || '').slice(0, 400),
          totalConversations: input.incrementConversation ? 1 : 0,
          lastActiveAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: userIntelligenceProfiles.profileKey })
        .returning();
      return inserted ? serializeIntelligenceProfile(inserted) : null;
    }

    const [updated] = await db
      .update(userIntelligenceProfiles)
      .set({
        displayName: input.displayName || existing.displayName,
        interestsJson: JSON.stringify(
          mergeUniqueStrings(parseStringArray(existing.interestsJson), p.interests),
        ),
        favouriteTopicsJson: JSON.stringify(
          mergeUniqueStrings(parseStringArray(existing.favouriteTopicsJson), p.favouriteTopics),
        ),
        communicationStyle: p.communicationStyle
          ? p.communicationStyle.slice(0, 40)
          : existing.communicationStyle,
        preferredLanguage: p.preferredLanguage
          ? p.preferredLanguage.slice(0, 20)
          : existing.preferredLanguage,
        personalityTraitsJson: JSON.stringify(
          mergeUniqueStrings(parseStringArray(existing.personalityTraitsJson), p.personalityTraits),
        ),
        favouriteActivitiesJson: JSON.stringify(
          mergeUniqueStrings(
            parseStringArray(existing.favouriteActivitiesJson),
            p.favouriteActivities,
          ),
        ),
        frequentlyDiscussedJson: JSON.stringify(
          mergeUniqueStrings(
            parseStringArray(existing.frequentlyDiscussedJson),
            p.frequentlyDiscussedSubjects,
          ),
        ),
        preferredResponseStyle: p.preferredResponseStyle
          ? p.preferredResponseStyle.slice(0, 40)
          : existing.preferredResponseStyle,
        emotionalPreferencesJson: JSON.stringify(
          mergeUniqueStrings(
            parseStringArray(existing.emotionalPreferencesJson),
            p.emotionalPreferences,
          ),
        ),
        enjoyedTopicsJson: JSON.stringify(
          mergeUniqueStrings(parseStringArray(existing.enjoyedTopicsJson), p.enjoyedTopics),
        ),
        flirtComfortLevel:
          p.flirtComfortLevel === 'low' ||
          p.flirtComfortLevel === 'playful' ||
          p.flirtComfortLevel === 'romantic'
            ? p.flirtComfortLevel
            : existing.flirtComfortLevel,
        personalizationSummary: p.personalizationSummary
          ? p.personalizationSummary.slice(0, 400)
          : existing.personalizationSummary,
        totalConversations: input.incrementConversation
          ? existing.totalConversations + 1
          : existing.totalConversations,
        lastActiveAt: now,
        updatedAt: now,
      })
      .where(eq(userIntelligenceProfiles.profileKey, input.profileKey))
      .returning();

    return updated ? serializeIntelligenceProfile(updated) : null;
  } catch (error) {
    console.error('Failed to merge intelligence profile:', error);
    return null;
  }
}

export async function listAllIntelligenceProfiles(limit = 120) {
  try {
    const rows = await db
      .select()
      .from(userIntelligenceProfiles)
      .orderBy(desc(userIntelligenceProfiles.lastActiveAt))
      .limit(Math.max(1, Math.min(200, limit)));
    return rows.map(serializeIntelligenceProfile);
  } catch (error) {
    console.error('Failed to list intelligence profiles:', error);
    return [];
  }
}

export async function updateIntelligenceProfileByAdmin(
  id: number,
  patch: Partial<{
    displayName: string | null;
    communicationStyle: string;
    preferredLanguage: string;
    preferredResponseStyle: string;
    flirtComfortLevel: string;
    personalizationSummary: string;
    interests: string[];
    favouriteTopics: string[];
  }>,
) {
  try {
    const updateValues: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.displayName !== undefined) updateValues['displayName'] = patch.displayName;
    if (patch.communicationStyle !== undefined)
      updateValues['communicationStyle'] = patch.communicationStyle.slice(0, 40);
    if (patch.preferredLanguage !== undefined)
      updateValues['preferredLanguage'] = patch.preferredLanguage.slice(0, 20);
    if (patch.preferredResponseStyle !== undefined)
      updateValues['preferredResponseStyle'] = patch.preferredResponseStyle.slice(0, 40);
    if (patch.flirtComfortLevel !== undefined)
      updateValues['flirtComfortLevel'] = patch.flirtComfortLevel.slice(0, 20);
    if (patch.personalizationSummary !== undefined)
      updateValues['personalizationSummary'] = patch.personalizationSummary.slice(0, 500);
    if (patch.interests !== undefined)
      updateValues['interestsJson'] = JSON.stringify(mergeUniqueStrings([], patch.interests, 20));
    if (patch.favouriteTopics !== undefined)
      updateValues['favouriteTopicsJson'] = JSON.stringify(
        mergeUniqueStrings([], patch.favouriteTopics, 20),
      );

    const [updated] = await db
      .update(userIntelligenceProfiles)
      .set(updateValues)
      .where(eq(userIntelligenceProfiles.id, id))
      .returning();
    return updated ? serializeIntelligenceProfile(updated) : null;
  } catch (error) {
    console.error('Failed to update intelligence profile:', error);
    return null;
  }
}

export async function deleteIntelligenceProfileById(id: number): Promise<boolean> {
  try {
    const rows = await db
      .delete(userIntelligenceProfiles)
      .where(eq(userIntelligenceProfiles.id, id))
      .returning({ id: userIntelligenceProfiles.id });
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to delete intelligence profile:', error);
    return false;
  }
}

export async function deleteIntelligenceProfileByKey(profileKey: string): Promise<boolean> {
  try {
    const rows = await db
      .delete(userIntelligenceProfiles)
      .where(eq(userIntelligenceProfiles.profileKey, profileKey))
      .returning({ id: userIntelligenceProfiles.id });
    return rows.length > 0;
  } catch {
    return false;
  }
}

// ===== Per-User Browser Home Settings, Scheduled Tasks, History & Cookies =====

export async function getUserBrowserSettings(
  profileKey: string,
  userId?: number | null,
  guestSessionId?: string | null,
) {
  try {
    const existing = await db
      .select()
      .from(userBrowserSettings)
      .where(eq(userBrowserSettings.profileKey, profileKey))
      .limit(1);
    if (existing[0]) return existing[0];
    const [created] = await db
      .insert(userBrowserSettings)
      .values({
        profileKey,
        userId: userId ?? null,
        guestSessionId: userId ? null : (guestSessionId ?? null),
        autoWorkEnabled: true,
        cookiesEnabled: true,
        locationEnabled: false,
        notificationsEnabled: true,
        autoFillEnabled: true,
        historyEnabled: true,
        popupBlockEnabled: true,
      })
      .onConflictDoNothing({ target: userBrowserSettings.profileKey })
      .returning();
    if (created) return created;
    const retry = await db
      .select()
      .from(userBrowserSettings)
      .where(eq(userBrowserSettings.profileKey, profileKey))
      .limit(1);
    return retry[0];
  } catch (error) {
    console.error('Failed to load user browser settings:', error);
    throw new Error('Unable to load browser settings.', { cause: error });
  }
}

export async function updateUserBrowserSettings(
  profileKey: string,
  patch: Partial<{
    autoWorkEnabled: boolean;
    cookiesEnabled: boolean;
    locationEnabled: boolean;
    notificationsEnabled: boolean;
    autoFillEnabled: boolean;
    historyEnabled: boolean;
    popupBlockEnabled: boolean;
  }>,
  userId?: number | null,
  guestSessionId?: string | null,
) {
  await getUserBrowserSettings(profileKey, userId, guestSessionId);
  const [updated] = await db
    .update(userBrowserSettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(userBrowserSettings.profileKey, profileKey))
    .returning();
  return updated;
}

export function sanitizeScheduledTask(row: typeof scheduledBrowserTasks.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    targetUrl: row.targetUrl,
    jobDescription: row.jobDescription,
    scheduledTime: row.scheduledTime,
    username: row.username || '',
    hasPassword: Boolean(row.secretCiphertext),
    enabled: row.enabled,
    lastRunDate: row.lastRunDate,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    lastStatus: row.lastStatus,
    lastResultSummary: row.lastResultSummary,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listScheduledBrowserTasks(profileKey: string) {
  const rows = await db
    .select()
    .from(scheduledBrowserTasks)
    .where(eq(scheduledBrowserTasks.profileKey, profileKey))
    .orderBy(scheduledBrowserTasks.scheduledTime, desc(scheduledBrowserTasks.updatedAt));
  return rows.map(sanitizeScheduledTask);
}

export async function createScheduledBrowserTask(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  title: string;
  targetUrl: string;
  jobDescription: string;
  scheduledTime: string;
  username?: string | null;
  secretCiphertext?: string | null;
  enabled?: boolean;
}) {
  const [row] = await db
    .insert(scheduledBrowserTasks)
    .values({
      profileKey: input.profileKey,
      userId: input.userId ?? null,
      guestSessionId: input.userId ? null : (input.guestSessionId ?? null),
      title: input.title.trim().slice(0, 120),
      targetUrl: input.targetUrl.trim().slice(0, 500),
      jobDescription: input.jobDescription.trim().slice(0, 600),
      scheduledTime: input.scheduledTime.trim().slice(0, 5),
      username: input.username?.trim().slice(0, 160) || null,
      secretCiphertext: input.secretCiphertext || null,
      enabled: input.enabled ?? true,
      updatedAt: new Date(),
    })
    .returning();
  return sanitizeScheduledTask(row);
}

export async function updateScheduledBrowserTask(
  id: number,
  profileKey: string,
  patch: Partial<{
    title: string;
    targetUrl: string;
    jobDescription: string;
    scheduledTime: string;
    username: string | null;
    secretCiphertext: string | null;
    enabled: boolean;
  }>,
) {
  const [row] = await db
    .update(scheduledBrowserTasks)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(scheduledBrowserTasks.id, id), eq(scheduledBrowserTasks.profileKey, profileKey)))
    .returning();
  return row ? sanitizeScheduledTask(row) : null;
}

export async function deleteScheduledBrowserTask(
  id: number,
  profileKey: string,
): Promise<boolean> {
  const rows = await db
    .delete(scheduledBrowserTasks)
    .where(and(eq(scheduledBrowserTasks.id, id), eq(scheduledBrowserTasks.profileKey, profileKey)))
    .returning({ id: scheduledBrowserTasks.id });
  return rows.length > 0;
}

export async function getDueScheduledBrowserTasks(hhmm: string, todayDate: string) {
  return await db
    .select()
    .from(scheduledBrowserTasks)
    .where(
      and(
        eq(scheduledBrowserTasks.enabled, true),
        eq(scheduledBrowserTasks.scheduledTime, hhmm),
        sql`(${scheduledBrowserTasks.lastRunDate} IS NULL OR ${scheduledBrowserTasks.lastRunDate} <> ${todayDate})`,
      ),
    );
}

export async function markScheduledTaskRun(
  id: number,
  params: { runDate: string; status: string; summary: string },
) {
  await db
    .update(scheduledBrowserTasks)
    .set({
      lastRunDate: params.runDate,
      lastRunAt: new Date(),
      lastStatus: params.status,
      lastResultSummary: params.summary.slice(0, 600),
      updatedAt: new Date(),
    })
    .where(eq(scheduledBrowserTasks.id, id));
}

export async function addUserBrowserHistory(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  taskId?: number | null;
  goal: string;
  targetUrl?: string | null;
  status: string;
  summary: string;
  findings?: string[];
  source?: 'voice' | 'scheduled' | 'manual';
}) {
  try {
    const settings = await getUserBrowserSettings(
      input.profileKey,
      input.userId,
      input.guestSessionId,
    );
    if (!settings.historyEnabled) return null;
    const [row] = await db
      .insert(userBrowserHistory)
      .values({
        profileKey: input.profileKey,
        userId: input.userId ?? null,
        guestSessionId: input.userId ? null : (input.guestSessionId ?? null),
        taskId: input.taskId ?? null,
        goal: input.goal.slice(0, 300),
        targetUrl: input.targetUrl?.slice(0, 500) || null,
        status: input.status.slice(0, 40),
        summary: input.summary.slice(0, 600),
        findingsJson: JSON.stringify((input.findings ?? []).slice(0, 10)),
        source: input.source ?? 'voice',
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to add user browser history:', error);
    return null;
  }
}

export async function listUserBrowserHistory(profileKey: string, limit = 30) {
  const rows = await db
    .select()
    .from(userBrowserHistory)
    .where(eq(userBrowserHistory.profileKey, profileKey))
    .orderBy(desc(userBrowserHistory.createdAt))
    .limit(Math.max(1, Math.min(80, limit)));
  return rows.map((r) => ({
    id: r.id,
    taskId: r.taskId,
    goal: r.goal,
    targetUrl: r.targetUrl,
    status: r.status,
    summary: r.summary,
    findings: parseStringArray(r.findingsJson),
    source: r.source,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function upsertUserBrowserCookie(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  domain: string;
  cookieCount?: number;
  sessionLabel?: string;
}) {
  try {
    const cleanDomain = input.domain.trim().toLowerCase().slice(0, 120);
    if (!cleanDomain || cleanDomain === 'about:blank') return;
    const settings = await getUserBrowserSettings(
      input.profileKey,
      input.userId,
      input.guestSessionId,
    );
    if (!settings.cookiesEnabled) return;
    await db
      .insert(userBrowserCookies)
      .values({
        profileKey: input.profileKey,
        userId: input.userId ?? null,
        guestSessionId: input.userId ? null : (input.guestSessionId ?? null),
        domain: cleanDomain,
        cookieCount: Math.max(1, input.cookieCount ?? 1),
        sessionLabel: (input.sessionLabel || 'Site session').slice(0, 80),
        lastSeenAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userBrowserCookies.profileKey, userBrowserCookies.domain],
        set: {
          cookieCount: sql`GREATEST(${userBrowserCookies.cookieCount}, ${Math.max(1, input.cookieCount ?? 1)})`,
          lastSeenAt: new Date(),
        },
      });
  } catch {
    // non-fatal
  }
}

export async function listUserBrowserCookies(profileKey: string) {
  const rows = await db
    .select()
    .from(userBrowserCookies)
    .where(eq(userBrowserCookies.profileKey, profileKey))
    .orderBy(desc(userBrowserCookies.lastSeenAt));
  return rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    cookieCount: r.cookieCount,
    sessionLabel: r.sessionLabel,
    lastSeenAt: r.lastSeenAt.toISOString(),
  }));
}

export async function getUserBrowserClearSummary(profileKey: string) {
  const [histRows, cookieRows, taskRows] = await Promise.all([
    db
      .select({ id: userBrowserHistory.id, goal: userBrowserHistory.goal })
      .from(userBrowserHistory)
      .where(eq(userBrowserHistory.profileKey, profileKey)),
    db
      .select({ domain: userBrowserCookies.domain, cookieCount: userBrowserCookies.cookieCount })
      .from(userBrowserCookies)
      .where(eq(userBrowserCookies.profileKey, profileKey)),
    db
      .select({
        id: scheduledBrowserTasks.id,
        hasSecret: sql<boolean>`${scheduledBrowserTasks.secretCiphertext} IS NOT NULL`,
      })
      .from(scheduledBrowserTasks)
      .where(eq(scheduledBrowserTasks.profileKey, profileKey)),
  ]);
  return {
    historyCount: histRows.length,
    cookieDomainCount: cookieRows.length,
    totalCookies: cookieRows.reduce((s, r) => s + r.cookieCount, 0),
    cookieDomains: cookieRows.map((r) => r.domain).slice(0, 12),
    scheduledTaskCount: taskRows.length,
    savedCredentialsCount: taskRows.filter((t) => t.hasSecret).length,
  };
}

export async function clearUserBrowserData(
  profileKey: string,
  options: {
    clearHistory?: boolean;
    clearCookies?: boolean;
    clearScheduledCredentials?: boolean;
  },
) {
  let deletedHistory = 0;
  let deletedCookies = 0;
  let clearedCredentials = 0;

  if (options.clearHistory !== false) {
    const rows = await db
      .delete(userBrowserHistory)
      .where(eq(userBrowserHistory.profileKey, profileKey))
      .returning({ id: userBrowserHistory.id });
    deletedHistory = rows.length;
  }

  if (options.clearCookies !== false) {
    const rows = await db
      .delete(userBrowserCookies)
      .where(eq(userBrowserCookies.profileKey, profileKey))
      .returning({ id: userBrowserCookies.id });
    deletedCookies = rows.length;
  }

  if (options.clearScheduledCredentials) {
    const rows = await db
      .update(scheduledBrowserTasks)
      .set({ secretCiphertext: null, username: null, updatedAt: new Date() })
      .where(eq(scheduledBrowserTasks.profileKey, profileKey))
      .returning({ id: scheduledBrowserTasks.id });
    clearedCredentials = rows.length;
  }

  return { deletedHistory, deletedCookies, clearedCredentials };
}

export async function getRetentionDashboardCounts() {
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - TWENTY_FOUR_HOURS_MS);
  const sixMonthsAgo = new Date(now.getTime() - SIX_MONTHS_MS);
  const [active24hMsgs] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(conversations)
    .where(sql`(${conversations.expiresAt} IS NULL OR ${conversations.expiresAt} > ${now})`);
  const [expiredMsgs] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(conversations)
    .where(
      sql`(${conversations.expiresAt} IS NOT NULL AND ${conversations.expiresAt} <= ${now}) OR (${conversations.expiresAt} IS NULL AND ${conversations.createdAt} <= ${oneDayAgo})`,
    );
  const [profilesCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(userIntelligenceProfiles);
  const [expiredAccounts] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(
      sql`(${users.retentionExpiresAt} IS NOT NULL AND ${users.retentionExpiresAt} <= ${now}) OR (${users.retentionExpiresAt} IS NULL AND ${users.lastSeenAt} < ${sixMonthsAgo})`,
    );
  return {
    active24hMessages: active24hMsgs?.count ?? 0,
    expiredMessagesPending: expiredMsgs?.count ?? 0,
    intelligenceProfilesCount: profilesCount?.count ?? 0,
    expiredAccountsPending: expiredAccounts?.count ?? 0,
  };
}

// ===== Per-User Encrypted Website Credential Vault (Strictly Isolated) =====

export function normalizeDomainKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
    return host.slice(0, 120);
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0]
      .slice(0, 120);
  }
}

export function sanitizeWebsiteCredential(row: typeof userWebsiteCredentials.$inferSelect) {
  let metadata: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row.accountMetadataJson) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      metadata = parsed as Record<string, unknown>;
    }
  } catch {
    metadata = {};
  }
  return {
    id: row.id,
    domain: row.domain,
    siteName: row.siteName,
    loginUrl: row.loginUrl,
    username: row.username,
    email: row.email,
    phoneNumber: row.phoneNumber,
    hasPassword: Boolean(row.passwordCiphertext),
    registrationStatus: row.registrationStatus,
    loginStatus: row.loginStatus,
    accountMetadata: metadata,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listUserWebsiteCredentials(profileKey: string) {
  const rows = await db
    .select()
    .from(userWebsiteCredentials)
    .where(eq(userWebsiteCredentials.profileKey, profileKey))
    .orderBy(desc(userWebsiteCredentials.updatedAt));
  return rows.map(sanitizeWebsiteCredential);
}

export async function getUserWebsiteCredentialHint(profileKey: string, rawDomainOrUrl: string) {
  const domain = normalizeDomainKey(rawDomainOrUrl);
  if (!domain) return null;
  const rows = await db
    .select()
    .from(userWebsiteCredentials)
    .where(
      and(
        eq(userWebsiteCredentials.profileKey, profileKey),
        eq(userWebsiteCredentials.domain, domain),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    credentialId: row.id,
    domain: row.domain,
    siteName: row.siteName,
    username: row.username,
    email: row.email,
    phoneNumber: row.phoneNumber,
    hasSavedPassword: Boolean(row.passwordCiphertext),
    registrationStatus: row.registrationStatus,
    loginStatus: row.loginStatus,
  };
}

export async function getDecryptedWebsitePasswordForUser(
  profileKey: string,
  rawDomainOrUrl: string,
): Promise<string | null> {
  const domain = normalizeDomainKey(rawDomainOrUrl);
  if (!domain) return null;
  const rows = await db
    .select({ passwordCiphertext: userWebsiteCredentials.passwordCiphertext })
    .from(userWebsiteCredentials)
    .where(
      and(
        eq(userWebsiteCredentials.profileKey, profileKey),
        eq(userWebsiteCredentials.domain, domain),
      ),
    )
    .limit(1);
  const cipher = rows[0]?.passwordCiphertext;
  if (!cipher) return null;
  return decryptSecret(cipher);
}

export async function upsertUserWebsiteCredential(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  domain: string;
  siteName?: string;
  loginUrl?: string | null;
  username?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  passwordPlain?: string | null;
  accountMetadata?: Record<string, unknown>;
  registrationStatus?: 'unknown' | 'registered' | 'pending';
  loginStatus?: 'logged_out' | 'logged_in';
}) {
  const domain = normalizeDomainKey(input.domain);
  if (!domain) throw new Error('Valid website domain is required.');

  const existingRows = await db
    .select()
    .from(userWebsiteCredentials)
    .where(
      and(
        eq(userWebsiteCredentials.profileKey, input.profileKey),
        eq(userWebsiteCredentials.domain, domain),
      ),
    )
    .limit(1);
  const existing = existingRows[0];
  const now = new Date();
  const nextCipher =
    typeof input.passwordPlain === 'string' && input.passwordPlain.length > 0
      ? encryptSecret(input.passwordPlain)
      : existing?.passwordCiphertext ?? null;

  let mergedMeta: Record<string, unknown> = {};
  if (existing?.accountMetadataJson) {
    try {
      const parsed = JSON.parse(existing.accountMetadataJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        mergedMeta = parsed as Record<string, unknown>;
      }
    } catch {
      mergedMeta = {};
    }
  }
  if (input.accountMetadata) {
    mergedMeta = { ...mergedMeta, ...input.accountMetadata };
  }

  if (!existing) {
    const [inserted] = await db
      .insert(userWebsiteCredentials)
      .values({
        profileKey: input.profileKey,
        userId: input.userId ?? null,
        guestSessionId: input.userId ? null : (input.guestSessionId ?? null),
        domain,
        siteName: (input.siteName || domain).trim().slice(0, 100),
        loginUrl: input.loginUrl?.trim().slice(0, 500) || null,
        username: input.username?.trim().slice(0, 160) || null,
        email: input.email?.trim().slice(0, 160) || null,
        phoneNumber: input.phoneNumber?.trim().slice(0, 40) || null,
        passwordCiphertext: nextCipher,
        accountMetadataJson: JSON.stringify(mergedMeta).slice(0, 4000),
        registrationStatus: input.registrationStatus ?? 'unknown',
        loginStatus: input.loginStatus ?? 'logged_out',
        lastVerifiedAt: input.loginStatus === 'logged_in' ? now : null,
        updatedAt: now,
      })
      .returning();
    return sanitizeWebsiteCredential(inserted);
  }

  const [updated] = await db
    .update(userWebsiteCredentials)
    .set({
      siteName: input.siteName?.trim().slice(0, 100) || existing.siteName,
      loginUrl: input.loginUrl !== undefined ? (input.loginUrl?.trim().slice(0, 500) || null) : existing.loginUrl,
      username: input.username ? input.username.trim().slice(0, 160) : existing.username,
      email: input.email ? input.email.trim().slice(0, 160) : existing.email,
      phoneNumber: input.phoneNumber ? input.phoneNumber.trim().slice(0, 40) : existing.phoneNumber,
      passwordCiphertext: nextCipher,
      accountMetadataJson: JSON.stringify(mergedMeta).slice(0, 4000),
      registrationStatus: input.registrationStatus ?? existing.registrationStatus,
      loginStatus: input.loginStatus ?? existing.loginStatus,
      lastVerifiedAt: input.loginStatus === 'logged_in' ? now : existing.lastVerifiedAt,
      updatedAt: now,
    })
    .where(
      and(
        eq(userWebsiteCredentials.id, existing.id),
        eq(userWebsiteCredentials.profileKey, input.profileKey),
      ),
    )
    .returning();
  return sanitizeWebsiteCredential(updated);
}

export async function deleteUserWebsiteCredential(id: number, profileKey: string): Promise<boolean> {
  const rows = await db
    .delete(userWebsiteCredentials)
    .where(
      and(
        eq(userWebsiteCredentials.id, id),
        eq(userWebsiteCredentials.profileKey, profileKey),
      ),
    )
    .returning({ id: userWebsiteCredentials.id });
  return rows.length > 0;
}

// ===== Website Exploration Metadata =====

export async function upsertWebsiteExploration(input: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  domain: string;
  siteTitle?: string | null;
  currentUrl?: string | null;
  mainPages?: string[];
  navigation?: string[];
  profileSections?: string[];
  accountInfoLocations?: string[];
  summary?: string;
}) {
  const domain = normalizeDomainKey(input.domain);
  if (!domain) return null;
  const now = new Date();
  const [row] = await db
    .insert(websiteExplorations)
    .values({
      profileKey: input.profileKey,
      userId: input.userId ?? null,
      guestSessionId: input.userId ? null : (input.guestSessionId ?? null),
      domain,
      siteTitle: input.siteTitle?.slice(0, 140) || null,
      currentUrl: input.currentUrl?.slice(0, 500) || null,
      mainPagesJson: JSON.stringify((input.mainPages ?? []).slice(0, 20)),
      navigationJson: JSON.stringify((input.navigation ?? []).slice(0, 25)),
      profileSectionsJson: JSON.stringify((input.profileSections ?? []).slice(0, 20)),
      accountInfoLocationsJson: JSON.stringify((input.accountInfoLocations ?? []).slice(0, 20)),
      summary: (input.summary ?? '').slice(0, 600),
      lastExploredAt: now,
    })
    .onConflictDoUpdate({
      target: [websiteExplorations.profileKey, websiteExplorations.domain],
      set: {
        siteTitle: input.siteTitle?.slice(0, 140) || undefined,
        currentUrl: input.currentUrl?.slice(0, 500) || undefined,
        mainPagesJson: JSON.stringify((input.mainPages ?? []).slice(0, 20)),
        navigationJson: JSON.stringify((input.navigation ?? []).slice(0, 25)),
        profileSectionsJson: JSON.stringify((input.profileSections ?? []).slice(0, 20)),
        accountInfoLocationsJson: JSON.stringify((input.accountInfoLocations ?? []).slice(0, 20)),
        summary: (input.summary ?? '').slice(0, 600),
        lastExploredAt: now,
      },
    })
    .returning();
  return row;
}

export async function listWebsiteExplorations(profileKey: string) {
  const rows = await db
    .select()
    .from(websiteExplorations)
    .where(eq(websiteExplorations.profileKey, profileKey))
    .orderBy(desc(websiteExplorations.lastExploredAt));
  return rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    siteTitle: r.siteTitle,
    currentUrl: r.currentUrl,
    mainPages: parseStringArray(r.mainPagesJson),
    navigation: parseStringArray(r.navigationJson),
    profileSections: parseStringArray(r.profileSectionsJson),
    accountInfoLocations: parseStringArray(r.accountInfoLocationsJson),
    summary: r.summary,
    lastExploredAt: r.lastExploredAt.toISOString(),
  }));
}

export async function getWebsiteExplorationForDomain(profileKey: string, rawUrlOrDomain: string) {
  const domain = normalizeDomainKey(rawUrlOrDomain);
  if (!domain) return null;
  const rows = await db
    .select()
    .from(websiteExplorations)
    .where(
      and(
        eq(websiteExplorations.profileKey, profileKey),
        eq(websiteExplorations.domain, domain),
      ),
    )
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return {
    domain: r.domain,
    siteTitle: r.siteTitle,
    navigation: parseStringArray(r.navigationJson),
    profileSections: parseStringArray(r.profileSectionsJson),
    accountInfoLocations: parseStringArray(r.accountInfoLocationsJson),
    summary: r.summary,
  };
}

// ===== Admin Security Blocks (IP & Country) =====

export async function listSecurityBlocks() {
  return await db
    .select()
    .from(securityBlocks)
    .orderBy(desc(securityBlocks.createdAt));
}

export async function addSecurityBlock(input: {
  blockType: 'ip' | 'country';
  value: string;
  label?: string | null;
  reason?: string | null;
  createdBy?: string | null;
}) {
  const cleanValue =
    input.blockType === 'country'
      ? input.value.trim().toUpperCase().slice(0, 2)
      : input.value.trim().slice(0, 64);
  if (!cleanValue) throw new Error('Block target value is required.');
  const [row] = await db
    .insert(securityBlocks)
    .values({
      blockType: input.blockType,
      value: cleanValue,
      label: input.label?.trim().slice(0, 120) || null,
      reason: input.reason?.trim().slice(0, 240) || null,
      isActive: true,
      createdBy: input.createdBy?.trim().slice(0, 120) || null,
    })
    .onConflictDoUpdate({
      target: [securityBlocks.blockType, securityBlocks.value],
      set: {
        isActive: true,
        label: input.label?.trim().slice(0, 120) || undefined,
        reason: input.reason?.trim().slice(0, 240) || undefined,
      },
    })
    .returning();
  return row;
}

export async function toggleSecurityBlock(id: number, isActive: boolean) {
  const [row] = await db
    .update(securityBlocks)
    .set({ isActive })
    .where(eq(securityBlocks.id, id))
    .returning();
  return row ?? null;
}

export async function deleteSecurityBlock(id: number): Promise<boolean> {
  const rows = await db
    .delete(securityBlocks)
    .where(eq(securityBlocks.id, id))
    .returning({ id: securityBlocks.id });
  return rows.length > 0;
}

export async function checkNetworkSecurityBlock(params: {
  ipAddress: string;
  countryCode: string | null;
}): Promise<{ blocked: boolean; reason?: string; matchType?: 'ip' | 'country' }> {
  try {
    const settings = await getAiSettings().catch(() => null);
    if (settings && settings.ipBlockingEnabled === false) {
      return { blocked: false };
    }
    const now = Date.now();
    const rules = await db
      .select()
      .from(securityBlocks)
      .where(eq(securityBlocks.isActive, true));
    for (const rule of rules) {
      if (rule.expiresAt && rule.expiresAt.getTime() < now) continue;
      if (rule.blockType === 'ip' && ipMatchesRule(params.ipAddress, rule.value)) {
        return {
          blocked: true,
          matchType: 'ip',
          reason: rule.reason || 'നിങ്ങളുടെ IP അഡ്രസ്സ് അഡ്മിൻ ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
        };
      }
      if (
        rule.blockType === 'country' &&
        params.countryCode &&
        params.countryCode.toUpperCase() === rule.value.toUpperCase()
      ) {
        return {
          blocked: true,
          matchType: 'country',
          reason:
            rule.reason ||
            `ഈ രാജ്യത്ത് (${rule.label || rule.value}) നിന്നുള്ള ആക്സസ് അഡ്മിൻ നിയന്ത്രിച്ചിരിക്കുകയാണ്.`,
        };
      }
    }
    return { blocked: false };
  } catch (error) {
    console.error('Security block lookup error:', error);
    return { blocked: false };
  }
}

// ===== Explicit Content Safety Violations (Admin Visibility w/ Email ID) =====

export async function countSafetyViolationsForActor(params: {
  userId?: number | null;
  guestSessionId?: string | null;
  ipAddress?: string | null;
}): Promise<number> {
  if (params.userId) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(safetyViolations)
      .where(eq(safetyViolations.userId, params.userId));
    return row?.count ?? 0;
  }
  if (params.guestSessionId) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(safetyViolations)
      .where(eq(safetyViolations.guestSessionId, params.guestSessionId));
    return row?.count ?? 0;
  }
  if (params.ipAddress) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(safetyViolations)
      .where(eq(safetyViolations.ipAddress, params.ipAddress));
    return row?.count ?? 0;
  }
  return 0;
}

export async function recordSafetyViolation(input: {
  userId?: number | null;
  guestSessionId?: string | null;
  userEmail?: string | null;
  displayName?: string | null;
  ipAddress?: string | null;
  countryCode?: string | null;
  transcriptExcerpt: string;
  matchedTerms: string[];
  strikeCount: number;
  actionTaken: 'warned' | 'auto_blocked' | 'reviewed';
}) {
  const [row] = await db
    .insert(safetyViolations)
    .values({
      userId: input.userId ?? null,
      guestSessionId: input.guestSessionId ?? null,
      userEmail: input.userEmail?.slice(0, 160) || null,
      displayName: input.displayName?.slice(0, 120) || null,
      ipAddress: input.ipAddress?.slice(0, 64) || null,
      countryCode: input.countryCode?.slice(0, 4) || null,
      transcriptExcerpt: input.transcriptExcerpt.slice(0, 600),
      matchedTerms: input.matchedTerms.join(', ').slice(0, 200),
      strikeCount: input.strikeCount,
      actionTaken: input.actionTaken,
    })
    .returning();
  return row;
}

export async function listSafetyViolations(limit = 100) {
  const rows = await db
    .select()
    .from(safetyViolations)
    .orderBy(desc(safetyViolations.createdAt))
    .limit(Math.max(1, Math.min(200, limit)));
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    guestSessionId: r.guestSessionId,
    userEmail: r.userEmail,
    displayName: r.displayName,
    ipAddress: r.ipAddress,
    countryCode: r.countryCode,
    transcriptExcerpt: r.transcriptExcerpt,
    matchedTerms: r.matchedTerms,
    strikeCount: r.strikeCount,
    actionTaken: r.actionTaken,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function updateSafetyViolationAction(id: number, actionTaken: string) {
  const [row] = await db
    .update(safetyViolations)
    .set({ actionTaken })
    .where(eq(safetyViolations.id, id))
    .returning();
  return row ?? null;
}

export async function deleteSafetyViolation(id: number): Promise<boolean> {
  const rows = await db
    .delete(safetyViolations)
    .where(eq(safetyViolations.id, id))
    .returning({ id: safetyViolations.id });
  return rows.length > 0;
}

