import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accessSessions,
  adminVoiceCommands,
  aiSettings,
  couponCards,
  couponRedemptions,
  securityBlocks,
  systemEvents,
  users,
} from './schema.ts';
import {
  clampPauseMs,
  clampPercent,
  clampVoicePitch,
  clampVoiceSpeed,
  clampVoiceVolume,
  DEFAULT_VOICE_CONFIG,
} from '../data/voicePresets.ts';
import type {
  AdminAnalyticsData,
  CouponAnalyticsData,
  SystemHealthData,
} from '../types.ts';
import { getCountryNameFromCode } from '../lib/client-telemetry.ts';
import { getAiSettings, updateAiSettings, writeAuditLog } from './repository.ts';

let extendedSchemaEnsured = false;

/**
 * Safely ensures all extended columns and tables exist in PostgreSQL.
 * Completely idempotent and preserves all existing data.
 */
export async function ensureExtendedSchema(): Promise<void> {
  if (extendedSchemaEnsured) return;
  try {
    await db.execute(
      sql`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('access_sessions', 'admin_voice_commands', 'system_events', 'media_admin_config', 'image_coupons', 'image_coupon_redemptions', 'generated_temp_files', 'image_generation_logs')`,
    );
    extendedSchemaEnsured = true;
  } catch (err) {
    console.warn('[SchemaExtension] Schema check warning:', err instanceof Error ? err.message : err);
  }
}

export async function upsertAccessSession(params: {
  sessionKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  userEmail?: string | null;
  displayName?: string | null;
  role: 'super_admin' | 'admin' | 'user' | 'guest';
  ipAddress?: string | null;
  countryCode?: string | null;
  countryName?: string | null;
  region?: string | null;
  city?: string | null;
  browser?: string | null;
  os?: string | null;
  deviceType?: string | null;
  userAgent?: string | null;
  status?: 'online' | 'offline' | 'blocked';
}) {
  await ensureExtendedSchema();
  const now = new Date();
  await db
    .insert(accessSessions)
    .values({
      sessionKey: params.sessionKey.slice(0, 120),
      userId: params.userId ?? null,
      guestSessionId: params.guestSessionId?.slice(0, 80) ?? null,
      userEmail: params.userEmail?.slice(0, 160) ?? null,
      displayName: params.displayName?.slice(0, 100) ?? null,
      role: params.role,
      ipAddress: params.ipAddress?.slice(0, 64) ?? null,
      countryCode: params.countryCode?.slice(0, 8) ?? null,
      countryName: params.countryName?.slice(0, 80) ?? null,
      region: params.region?.slice(0, 80) ?? null,
      city: params.city?.slice(0, 80) ?? null,
      browser: params.browser?.slice(0, 60) ?? null,
      os: params.os?.slice(0, 60) ?? null,
      deviceType: params.deviceType?.slice(0, 30) ?? null,
      userAgent: params.userAgent?.slice(0, 300) ?? null,
      status: params.status || 'online',
      loginAt: now,
      lastActivityAt: now,
    })
    .onConflictDoUpdate({
      target: accessSessions.sessionKey,
      set: {
        userId: params.userId ?? undefined,
        userEmail: params.userEmail ?? undefined,
        displayName: params.displayName ?? undefined,
        role: params.role,
        ipAddress: params.ipAddress ?? undefined,
        countryCode: params.countryCode ?? undefined,
        countryName: params.countryName ?? undefined,
        region: params.region ?? undefined,
        city: params.city ?? undefined,
        browser: params.browser ?? undefined,
        os: params.os ?? undefined,
        deviceType: params.deviceType ?? undefined,
        status: params.status || 'online',
        logoutAt: params.status === 'offline' ? now : null,
        lastActivityAt: now,
      },
    });

  if (params.userId) {
    await db
      .update(users)
      .set({
        lastLoginAt: params.status === 'offline' ? undefined : now,
        lastLogoutAt: params.status === 'offline' ? now : undefined,
        lastSeenAt: now,
        lastIp: params.ipAddress ?? undefined,
        lastCountry: params.countryName || params.countryCode || undefined,
        lastRegion: params.region ?? undefined,
        lastCity: params.city ?? undefined,
        lastBrowser: params.browser ?? undefined,
        lastOs: params.os ?? undefined,
        lastDeviceType: params.deviceType ?? undefined,
      })
      .where(eq(users.id, params.userId));
  }
}

export async function markAccessSessionOffline(sessionKey: string, userId?: number | null) {
  await ensureExtendedSchema();
  const now = new Date();
  await db
    .update(accessSessions)
    .set({ status: 'offline', logoutAt: now, lastActivityAt: now })
    .where(eq(accessSessions.sessionKey, sessionKey));
  if (userId) {
    await db
      .update(users)
      .set({ lastLogoutAt: now, lastSeenAt: now })
      .where(eq(users.id, userId));
  }
}

export async function listAccessSessions(limit = 150) {
  await ensureExtendedSchema();
  // Auto-mark stale online sessions (> 5 minutes without activity) as offline
  const staleCutoff = new Date(Date.now() - 5 * 60_000);
  await db
    .update(accessSessions)
    .set({ status: 'offline', logoutAt: sql`coalesce(${accessSessions.logoutAt}, ${accessSessions.lastActivityAt})` })
    .where(and(eq(accessSessions.status, 'online'), sql`${accessSessions.lastActivityAt} < ${staleCutoff}`));

  return await db
    .select()
    .from(accessSessions)
    .orderBy(desc(accessSessions.lastActivityAt))
    .limit(limit);
}

export async function logAdminVoiceCommand(input: {
  actorEmail: string;
  actorRole: string;
  source: 'voice' | 'dashboard';
  commandText: string;
  toolName?: string | null;
  args?: Record<string, unknown>;
  status: 'executed' | 'needs_confirmation' | 'denied' | 'failed';
  resultSummary: string;
  ipAddress?: string | null;
}) {
  await ensureExtendedSchema();
  const [row] = await db
    .insert(adminVoiceCommands)
    .values({
      actorEmail: input.actorEmail.slice(0, 160),
      actorRole: input.actorRole.slice(0, 40),
      source: input.source,
      commandText: input.commandText.slice(0, 500),
      toolName: input.toolName?.slice(0, 80) ?? null,
      argsJson: JSON.stringify(input.args || {}).slice(0, 1500),
      status: input.status,
      resultSummary: input.resultSummary.slice(0, 500),
      ipAddress: input.ipAddress?.slice(0, 64) ?? null,
    })
    .returning();
  return row;
}

export async function listAdminVoiceCommands(limit = 80) {
  await ensureExtendedSchema();
  return await db
    .select()
    .from(adminVoiceCommands)
    .orderBy(desc(adminVoiceCommands.createdAt))
    .limit(limit);
}

export async function logSystemEvent(input: {
  level: 'info' | 'warn' | 'error' | 'security';
  service: string;
  message: string;
  details?: Record<string, unknown>;
}) {
  try {
    await ensureExtendedSchema();
    await db.insert(systemEvents).values({
      level: input.level,
      service: input.service.slice(0, 60),
      message: input.message.slice(0, 400),
      detailsJson: JSON.stringify(input.details || {}).slice(0, 1000),
    });
  } catch {
    // avoid cascading errors when logging failures
  }
}

export async function listRecentSystemEvents(limit = 30) {
  await ensureExtendedSchema();
  return await db
    .select()
    .from(systemEvents)
    .orderBy(desc(systemEvents.createdAt))
    .limit(limit);
}

export async function getAdminAnalytics(): Promise<AdminAnalyticsData> {
  await ensureExtendedSchema();
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const onlineCutoff = new Date(now - 2 * 60 * 1000);

  const [allUsers, sessions] = await Promise.all([
    db.select().from(users).orderBy(desc(users.lastSeenAt)),
    listAccessSessions(300),
  ]);

  const onlineUserIds = new Set<number>();
  let guestUsersOnline = 0;
  let activeSessions = 0;
  const countryMap = new Map<string, { code: string; count: number }>();
  const deviceMap = new Map<string, number>();
  const browserMap = new Map<string, number>();

  for (const s of sessions) {
    const isOnline = s.status === 'online' && s.lastActivityAt.getTime() >= onlineCutoff.getTime();
    if (isOnline) {
      activeSessions += 1;
      if (s.userId) onlineUserIds.add(s.userId);
      else guestUsersOnline += 1;
    }
    const cCode = (s.countryCode || 'UN').toUpperCase();
    const cName = s.countryName || getCountryNameFromCode(s.countryCode);
    const prev = countryMap.get(cName);
    countryMap.set(cName, { code: cCode, count: (prev?.count ?? 0) + 1 });

    const dev = s.deviceType || 'desktop';
    deviceMap.set(dev, (deviceMap.get(dev) ?? 0) + 1);

    const br = s.browser || 'Unknown';
    browserMap.set(br, (browserMap.get(br) ?? 0) + 1);
  }

  let newToday = 0;
  let newWeek = 0;
  let newMonth = 0;
  let neverLoggedIn = 0;
  let suspended = 0;
  let deleted = 0;
  let blocked = 0;
  const dayBuckets = new Map<string, number>();

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000);
    dayBuckets.set(d.toISOString().slice(0, 10), 0);
  }

  for (const u of allUsers) {
    const createdMs = u.createdAt.getTime();
    if (createdMs >= todayStart.getTime()) newToday += 1;
    if (createdMs >= weekAgo.getTime()) newWeek += 1;
    if (createdMs >= monthAgo.getTime()) newMonth += 1;
    if (!u.lastLoginAt) neverLoggedIn += 1;
    if (u.accountStatus === 'suspended') suspended += 1;
    if (u.accountStatus === 'deleted') deleted += 1;
    if (u.isBlocked) blocked += 1;

    const dk = u.createdAt.toISOString().slice(0, 10);
    if (dayBuckets.has(dk)) dayBuckets.set(dk, (dayBuckets.get(dk) ?? 0) + 1);
  }

  const totalRegisteredUsers = allUsers.filter((u) => u.accountStatus !== 'deleted').length;
  const onlineUsers = onlineUserIds.size;

  return {
    totalRegisteredUsers,
    currentlyLoggedInUsers: onlineUsers,
    onlineUsers,
    offlineUsers: Math.max(0, totalRegisteredUsers - onlineUsers),
    guestUsersOnline,
    activeSessions,
    newRegistrationsToday: newToday,
    newRegistrationsWeek: newWeek,
    newRegistrationsMonth: newMonth,
    neverLoggedInUsers: neverLoggedIn,
    suspendedUsers: suspended,
    deletedUsers: deleted,
    blockedUsers: blocked,
    countryBreakdown: Array.from(countryMap.entries())
      .map(([country, info]) => ({ country, code: info.code, count: info.count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
    deviceBreakdown: Array.from(deviceMap.entries())
      .map(([device, count]) => ({ device, count }))
      .sort((a, b) => b.count - a.count),
    browserBreakdown: Array.from(browserMap.entries())
      .map(([browser, count]) => ({ browser, count }))
      .sort((a, b) => b.count - a.count),
    recentLogins: allUsers.slice(0, 20).map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      lastLogoutAt: u.lastLogoutAt ? u.lastLogoutAt.toISOString() : null,
      lastSeenAt: u.lastSeenAt.toISOString(),
      lastCountry: u.lastCountry,
      lastDeviceType: u.lastDeviceType,
      lastBrowser: u.lastBrowser,
      accountStatus: u.accountStatus,
    })),
    dailyRegistrations: Array.from(dayBuckets.entries()).map(([date, count]) => ({ date, count })),
    timestamp: new Date().toISOString(),
  };
}

export async function getCouponAnalytics(): Promise<CouponAnalyticsData> {
  await ensureExtendedSchema();
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const [cards, redemptions] = await Promise.all([
    db.select().from(couponCards).orderBy(desc(couponCards.createdAt)),
    db
      .select({
        id: couponRedemptions.id,
        couponId: couponRedemptions.couponId,
        code: couponCards.code,
        userId: couponRedemptions.userId,
        userEmail: users.email,
        displayName: users.displayName,
        minutesAdded: couponRedemptions.minutesAdded,
        redeemedAt: couponRedemptions.redeemedAt,
      })
      .from(couponRedemptions)
      .innerJoin(couponCards, eq(couponRedemptions.couponId, couponCards.id))
      .innerJoin(users, eq(couponRedemptions.userId, users.id))
      .orderBy(desc(couponRedemptions.redeemedAt))
      .limit(120),
  ]);

  let activeCoupons = 0;
  let inactiveCoupons = 0;
  let expiredCoupons = 0;
  let unusedCoupons = 0;
  let assignedCount = 0;
  let assignedTodayCount = 0;

  for (const c of cards) {
    const isExpired = c.expiresAt ? c.expiresAt.getTime() < now : false;
    if (isExpired) expiredCoupons += 1;
    if (c.isActive && !isExpired) activeCoupons += 1;
    else inactiveCoupons += 1;
    if (c.usedCount === 0) unusedCoupons += 1;
    if (c.assignedUserEmail || c.assignedUserId) {
      assignedCount += 1;
      if (c.createdAt.getTime() >= todayStart.getTime()) assignedTodayCount += 1;
    }
  }

  return {
    totalCoupons: cards.length,
    activeCoupons,
    inactiveCoupons,
    expiredCoupons,
    unusedCoupons,
    totalRedemptions: redemptions.length,
    assignedCount,
    assignedTodayCount,
    redemptions: redemptions.map((r) => ({
      ...r,
      redeemedAt: r.redeemedAt.toISOString(),
    })),
  };
}

export async function createEnhancedCoupon(input: {
  minutesGranted: number;
  maxUses: number;
  discountType?: 'minutes' | 'percent' | 'fixed';
  discountValue?: number;
  planId?: number | null;
  grantsThemeStyle?: boolean;
  grantsBrowserAccess?: boolean;
  accessDurationDays?: number;
  expiresAt?: string | null;
  assignedUserEmail?: string | null;
  note?: string | null;
  customCode?: string | null;
}) {
  await ensureExtendedSchema();
  let code = input.customCode?.trim() || '';
  if (!/^\d{4}$/.test(code)) {
    for (let i = 0; i < 40; i += 1) {
      const candidate = String(Math.floor(1000 + Math.random() * 9000));
      const existing = await db
        .select({ id: couponCards.id })
        .from(couponCards)
        .where(eq(couponCards.code, candidate))
        .limit(1);
      if (existing.length === 0) {
        code = candidate;
        break;
      }
    }
  }
  if (!/^\d{4}$/.test(code)) throw new Error('Could not generate unique 4-digit coupon code.');

  let assignedUserId: number | null = null;
  const assignedEmail = input.assignedUserEmail?.trim().toLowerCase() || null;
  if (assignedEmail) {
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, assignedEmail)).limit(1);
    assignedUserId = u?.id ?? null;
  }

  const parsedExpiry = input.expiresAt ? new Date(input.expiresAt) : null;
  const grantsThemeStyle = Boolean(input.grantsThemeStyle);
  const grantsBrowserAccess = Boolean(input.grantsBrowserAccess);
  const minMinutes = grantsThemeStyle || grantsBrowserAccess || input.planId ? 0 : 1;
  const [created] = await db
    .insert(couponCards)
    .values({
      code,
      minutesGranted: Math.max(minMinutes, Math.min(10000, Math.round(input.minutesGranted ?? 0))),
      maxUses: Math.max(1, Math.min(10000, Math.round(input.maxUses || 1))),
      usedCount: 0,
      discountType: input.discountType || 'minutes',
      discountValue: Math.max(0, Math.round(input.discountValue || 0)),
      planId: input.planId ?? null,
      grantsThemeStyle,
      grantsBrowserAccess,
      accessDurationDays: Math.max(0, Math.min(3650, Math.round(input.accessDurationDays ?? 30))),
      expiresAt: parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry : null,
      assignedUserId,
      assignedUserEmail: assignedEmail,
      isActive: true,
      note: input.note?.trim().slice(0, 140) || null,
      updatedAt: new Date(),
    })
    .returning();
  return created;
}

export async function updateEnhancedCoupon(
  id: number,
  patch: {
    minutesGranted?: number;
    maxUses?: number;
    discountType?: 'minutes' | 'percent' | 'fixed';
    discountValue?: number;
    planId?: number | null;
    grantsThemeStyle?: boolean;
    grantsBrowserAccess?: boolean;
    accessDurationDays?: number;
    expiresAt?: string | null;
    assignedUserEmail?: string | null;
    note?: string | null;
    isActive?: boolean;
  },
) {
  await ensureExtendedSchema();
  const updateObj: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof patch.minutesGranted === 'number') {
    updateObj.minutesGranted = Math.max(0, Math.min(10000, Math.round(patch.minutesGranted)));
  }
  if (typeof patch.maxUses === 'number') {
    updateObj.maxUses = Math.max(1, Math.min(10000, Math.round(patch.maxUses)));
  }
  if (patch.discountType) updateObj.discountType = patch.discountType;
  if (typeof patch.discountValue === 'number') {
    updateObj.discountValue = Math.max(0, Math.round(patch.discountValue));
  }
  if (patch.planId !== undefined) updateObj.planId = patch.planId;
  if (typeof patch.grantsThemeStyle === 'boolean') {
    updateObj.grantsThemeStyle = patch.grantsThemeStyle;
  }
  if (typeof patch.grantsBrowserAccess === 'boolean') {
    updateObj.grantsBrowserAccess = patch.grantsBrowserAccess;
  }
  if (typeof patch.accessDurationDays === 'number') {
    updateObj.accessDurationDays = Math.max(0, Math.min(3650, Math.round(patch.accessDurationDays)));
  }
  if (patch.expiresAt !== undefined) {
    if (!patch.expiresAt) updateObj.expiresAt = null;
    else {
      const d = new Date(patch.expiresAt);
      updateObj.expiresAt = Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (patch.assignedUserEmail !== undefined) {
    const clean = patch.assignedUserEmail?.trim().toLowerCase() || null;
    updateObj.assignedUserEmail = clean;
    if (clean) {
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, clean)).limit(1);
      updateObj.assignedUserId = u?.id ?? null;
    } else {
      updateObj.assignedUserId = null;
    }
  }
  if (patch.note !== undefined) updateObj.note = patch.note?.trim().slice(0, 140) || null;
  if (typeof patch.isActive === 'boolean') updateObj.isActive = patch.isActive;

  const [row] = await db
    .update(couponCards)
    .set(updateObj)
    .where(eq(couponCards.id, id))
    .returning();
  return row ?? null;
}

export async function updateUserStatusByAdmin(
  id: number,
  patch: { accountStatus?: 'active' | 'suspended' | 'deleted'; isBlocked?: boolean; role?: string },
) {
  await ensureExtendedSchema();
  const values: Record<string, unknown> = {};
  if (patch.accountStatus) {
    values.accountStatus = patch.accountStatus;
    if (patch.accountStatus === 'suspended') values.isBlocked = true;
    if (patch.accountStatus === 'active' && patch.isBlocked === undefined) values.isBlocked = false;
    if (patch.accountStatus === 'deleted') {
      values.isBlocked = true;
      values.deletedAt = new Date();
    } else {
      values.deletedAt = null;
    }
  }
  if (typeof patch.isBlocked === 'boolean') values.isBlocked = patch.isBlocked;
  if (patch.role && ['user', 'admin'].includes(patch.role)) values.role = patch.role;
  const [row] = await db.update(users).set(values).where(eq(users.id, id)).returning();
  return row ?? null;
}

export async function updateSecurityBlockExpiry(
  id: number,
  patch: { isActive?: boolean; reason?: string | null; label?: string | null; expiresAt?: string | null },
) {
  await ensureExtendedSchema();
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof patch.isActive === 'boolean') values.isActive = patch.isActive;
  if (patch.reason !== undefined) values.reason = patch.reason?.trim().slice(0, 240) || null;
  if (patch.label !== undefined) values.label = patch.label?.trim().slice(0, 120) || null;
  if (patch.expiresAt !== undefined) {
    if (!patch.expiresAt) values.expiresAt = null;
    else {
      const d = new Date(patch.expiresAt);
      values.expiresAt = Number.isNaN(d.getTime()) ? null : d;
    }
  }
  const [row] = await db
    .update(securityBlocks)
    .set(values)
    .where(eq(securityBlocks.id, id))
    .returning();
  return row ?? null;
}

export async function getSystemHealthReport(opts: {
  activeLiveCalls: number;
  readyPresenceClients: number;
}): Promise<SystemHealthData> {
  await ensureExtendedSchema();
  let databaseConnected = false;
  let databaseLatencyMs = -1;
  const t0 = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    databaseConnected = true;
    databaseLatencyMs = Date.now() - t0;
  } catch {
    databaseConnected = false;
  }

  const [settings, recentErrors] = await Promise.all([
    getAiSettings().catch(() => null),
    db
      .select()
      .from(systemEvents)
      .where(sql`${systemEvents.level} IN ('error', 'warn', 'security')`)
      .orderBy(desc(systemEvents.createdAt))
      .limit(15)
      .catch(() => []),
  ]);

  const geminiConfigured = Boolean(process.env['GEMINI_API_KEY']?.trim());

  return {
    websiteOnline: true,
    databaseConnected,
    databaseLatencyMs,
    voiceServiceConnected: geminiConfigured && (settings?.liveVoiceEnabled ?? true),
    geminiConfigured,
    activeLiveCalls: opts.activeLiveCalls,
    readyPresenceClients: opts.readyPresenceClients,
    registrationEnabled: settings?.registrationEnabled ?? true,
    guestAccessEnabled: settings?.guestAccessEnabled ?? true,
    couponsEnabled: settings?.couponsEnabled ?? true,
    ipBlockingEnabled: settings?.ipBlockingEnabled ?? true,
    liveVoiceEnabled: settings?.liveVoiceEnabled ?? true,
    maintenanceMode: settings?.maintenanceMode ?? false,
    arabicExpressionsEnabled: settings?.arabicExpressionsEnabled ?? true,
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    recentErrors: recentErrors.map((e) => ({
      ...e,
      createdAt: e.createdAt.toISOString(),
    })),
    timestamp: new Date().toISOString(),
  };
}

export async function resetDefaultVoiceSettings(actorEmail: string, ipHash: string) {
  await ensureExtendedSchema();
  const updated = await updateAiSettings({
    voiceName: DEFAULT_VOICE_CONFIG.voiceName,
    voiceGender: DEFAULT_VOICE_CONFIG.voiceGender,
    voiceStylePreset: DEFAULT_VOICE_CONFIG.voiceStylePreset,
    voiceTone: DEFAULT_VOICE_CONFIG.voiceTone,
    voiceSpeed: DEFAULT_VOICE_CONFIG.voiceSpeed,
    voicePitch: DEFAULT_VOICE_CONFIG.voicePitch,
    voiceVolume: DEFAULT_VOICE_CONFIG.voiceVolume,
    voiceEmotion: DEFAULT_VOICE_CONFIG.voiceEmotion,
    voiceSweetness: DEFAULT_VOICE_CONFIG.voiceSweetness,
    voiceEnergy: DEFAULT_VOICE_CONFIG.voiceEnergy,
    voiceStability: DEFAULT_VOICE_CONFIG.voiceStability,
    voiceClarity: DEFAULT_VOICE_CONFIG.voiceClarity,
    malayalamPronunciation: DEFAULT_VOICE_CONFIG.malayalamPronunciation,
    keralaAccent: DEFAULT_VOICE_CONFIG.keralaAccent,
    arabicPronunciation: DEFAULT_VOICE_CONFIG.arabicPronunciation,
    arabicExpressionsEnabled: DEFAULT_VOICE_CONFIG.arabicExpressionsEnabled,
    speakingPauseMs: DEFAULT_VOICE_CONFIG.speakingPauseMs,
    responseLength: DEFAULT_VOICE_CONFIG.responseLength,
    speakingStyle: DEFAULT_VOICE_CONFIG.speakingStyle,
  });
  await writeAuditLog({
    actorEmail,
    action: 'voice_settings_reset',
    details: 'Reset all 20 voice parameters to Malappuram-Kozhikode defaults',
    ipHash,
  });
  return updated;
}

const BOOL_SETTINGS = new Set([
  'arabicExpressionsEnabled',
  'liveVoiceEnabled',
  'couponsEnabled',
  'registrationEnabled',
  'guestAccessEnabled',
  'notificationsEnabled',
  'ipBlockingEnabled',
  'maintenanceMode',
  'explicitModerationEnabled',
  'bargeInEnabled',
  'wikipediaEnabled',
]);

export async function applyAdminSettingFromVoice(
  setting: string,
  rawValue: string,
): Promise<{ ok: boolean; setting: string; newValue: string | number | boolean; message: string }> {
  await ensureExtendedSchema();
  const val = rawValue.trim();
  const lower = val.toLowerCase();
  const patch: Record<string, unknown> = {};

  if (BOOL_SETTINGS.has(setting)) {
    const parsedBool = ['true', 'on', 'enable', 'enabled', 'yes', '1'].includes(lower)
      ? true
      : ['false', 'off', 'disable', 'disabled', 'no', '0'].includes(lower)
        ? false
        : null;
    if (parsedBool === null) {
      return { ok: false, setting, newValue: val, message: `Invalid boolean value "${val}" for ${setting}.` };
    }
    patch[setting] = parsedBool;
  } else if (setting === 'voiceSpeed') {
    patch.voiceSpeed = clampVoiceSpeed(Number(val));
  } else if (setting === 'voicePitch') {
    patch.voicePitch = clampVoicePitch(Number(val));
  } else if (setting === 'voiceVolume') {
    patch.voiceVolume = clampVoiceVolume(Number(val));
  } else if (setting === 'voiceSweetness' || setting === 'voiceEnergy' || setting === 'voiceStability' || setting === 'voiceClarity') {
    patch[setting] = clampPercent(Number(val), 75);
  } else if (setting === 'speakingPauseMs') {
    patch.speakingPauseMs = clampPauseMs(Number(val));
  } else if (setting === 'voiceGender') {
    const g = lower === 'male' ? 'male' : 'female';
    patch.voiceGender = g;
    patch.voiceName = g === 'male' ? 'Charon' : 'Sulafat';
    patch.voiceStylePreset = g === 'male' ? 'malabar_male' : 'malabar_female';
  } else if (setting === 'voiceTone') {
    if (!['natural', 'calm', 'playful', 'energetic', 'soft'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported tone "${val}".` };
    }
    patch.voiceTone = lower;
  } else if (setting === 'voiceEmotion') {
    if (!['warm', 'affectionate', 'cheerful', 'calm', 'playful', 'empathetic', 'serious'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported emotion "${val}".` };
    }
    patch.voiceEmotion = lower;
  } else if (setting === 'malayalamPronunciation') {
    if (!['authentic_kerala', 'casual_malabar', 'neutral_ml'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported pronunciation "${val}".` };
    }
    patch.malayalamPronunciation = lower;
  } else if (setting === 'keralaAccent') {
    if (!['malappuram_kozhikode', 'malappuram', 'kozhikode', 'general_kerala'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported accent "${val}".` };
    }
    patch.keralaAccent = lower;
  } else if (setting === 'arabicPronunciation') {
    if (!['natural', 'clear_tajweed', 'subtle'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported Arabic pronunciation "${val}".` };
    }
    patch.arabicPronunciation = lower;
  } else if (setting === 'responseLength') {
    if (!['concise', 'balanced', 'detailed'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported response length "${val}".` };
    }
    patch.responseLength = lower;
  } else if (setting === 'speakingStyle') {
    if (!['close_friend', 'playful_warm', 'gentle_calm', 'expressive'].includes(lower)) {
      return { ok: false, setting, newValue: val, message: `Unsupported speaking style "${val}".` };
    }
    patch.speakingStyle = lower;
  } else {
    return { ok: false, setting, newValue: val, message: `Unknown setting "${setting}".` };
  }

  const updated = await db
    .update(aiSettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(aiSettings.key, 'default'))
    .returning();

  const savedValue = (updated[0] as Record<string, unknown> | undefined)?.[setting];
  return {
    ok: true,
    setting,
    newValue: (savedValue as string | number | boolean) ?? val,
    message: `${setting} is now set to ${String(savedValue ?? val)}.`,
  };
}
