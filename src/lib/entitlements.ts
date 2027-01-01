import crypto from 'node:crypto';
import { and, eq, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiSettings, browserFreeUsage, featurePlans, userPreferences, users } from '../db/schema.ts';
import { isSuperAdminEmail } from './admin-crypto.ts';
import { DEFAULT_APP_THEME_CONFIG, parseAppThemeConfig, type AppThemeConfig } from './theme-config.ts';

export const FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE = 5;

export interface UserEntitlementsResult {
  profileKey: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  subscriptionsEnabled: boolean;
  themeStyleRequiresPlan: boolean;
  browserRequiresPlan: boolean;
  hasThemeAccess: boolean;
  hasBrowserAccess: boolean;
  hasPaidBrowserPlan: boolean;
  browserFreeUsed: number;
  browserFreeLimit: number;
  browserFreeRemaining: number;
  themeStyleUnlockedUntil: string | null;
  themeStylePermanent: boolean;
  browserAccessUnlockedUntil: string | null;
  browserAccessPermanent: boolean;
  activePlanId: number | null;
  activePlanName: string | null;
  availablePlans: Array<{
    id: number;
    name: string;
    description: string;
    priceLabel: string;
    durationDays: number;
    grantsThemeStyle: boolean;
    grantsBrowserAccess: boolean;
    talkMinutesIncluded: number;
    badgeColor: string;
  }>;
}

export function buildEntitlementProfileKey(owner: {
  userId?: number | null;
  guestSessionId?: string | null;
}): string {
  if (owner.userId) return `user:${owner.userId}`;
  const cleanGuest = String(owner.guestSessionId || 'anon')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'anon';
  return `guest:${cleanGuest}`;
}

/**
 * Deterministic privacy-safe hash for persistent quota tracking across restarts.
 * Never stores raw IP addresses or raw device IDs in PostgreSQL.
 */
function hashQuotaIdentifier(kind: 'ip' | 'device', raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (kind === 'ip') {
    if (!cleaned || cleaned.toLowerCase() === 'unknown') return null;
    // Strip IPv6 mapped IPv4 prefix for consistent matching
    const normalized = cleaned.replace(/^::ffff:/i, '').toLowerCase().slice(0, 80);
    return crypto
      .createHash('sha256')
      .update(`farzana_browser_quota_v1:ip:${normalized}`)
      .digest('hex')
      .slice(0, 32);
  }
  const safeDevice = cleaned.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (safeDevice.length < 6) return null;
  return crypto
    .createHash('sha256')
    .update(`farzana_browser_quota_v1:device:${safeDevice}`)
    .digest('hex')
    .slice(0, 32);
}

export interface FreeBrowserQuotaResult {
  used: number;
  limit: number;
  remaining: number;
  ipUsed: number;
  deviceUsed: number;
}

export async function getFreeBrowserQuota(params: {
  ipAddress?: string | null;
  deviceId?: string | null;
}): Promise<FreeBrowserQuotaResult> {
  const ipHash = hashQuotaIdentifier('ip', params.ipAddress);
  const deviceHash = hashQuotaIdentifier('device', params.deviceId);
  const clauses = [];
  if (ipHash) clauses.push(and(eq(browserFreeUsage.keyType, 'ip'), eq(browserFreeUsage.keyHash, ipHash)));
  if (deviceHash) clauses.push(and(eq(browserFreeUsage.keyType, 'device'), eq(browserFreeUsage.keyHash, deviceHash)));

  if (clauses.length === 0) {
    return {
      used: 0,
      limit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
      remaining: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
      ipUsed: 0,
      deviceUsed: 0,
    };
  }

  const rows = await db
    .select({
      keyType: browserFreeUsage.keyType,
      usedCount: browserFreeUsage.usedCount,
    })
    .from(browserFreeUsage)
    .where(clauses.length === 1 ? clauses[0]! : or(...clauses));

  let ipUsed = 0;
  let deviceUsed = 0;
  for (const r of rows) {
    if (r.keyType === 'ip') ipUsed = Math.max(ipUsed, Number(r.usedCount) || 0);
    if (r.keyType === 'device') deviceUsed = Math.max(deviceUsed, Number(r.usedCount) || 0);
  }
  const used = Math.max(ipUsed, deviceUsed);
  return {
    used,
    limit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
    remaining: Math.max(0, FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE - used),
    ipUsed,
    deviceUsed,
  };
}

/**
 * Atomically checks and increments the free AI Browser quota (5 per IP OR Device ID).
 * Blocks immediately if either counter has already reached 5.
 */
export async function consumeFreeBrowserQuota(params: {
  ipAddress?: string | null;
  deviceId?: string | null;
  userId?: number | null;
}): Promise<{ allowed: boolean; used: number; limit: number; remaining: number }> {
  const ipHash = hashQuotaIdentifier('ip', params.ipAddress);
  const deviceHash = hashQuotaIdentifier('device', params.deviceId);
  const keys: Array<{ keyType: 'ip' | 'device'; keyHash: string }> = [];
  if (ipHash) keys.push({ keyType: 'ip', keyHash: ipHash });
  if (deviceHash) keys.push({ keyType: 'device', keyHash: deviceHash });

  if (keys.length === 0) {
    return {
      allowed: true,
      used: 0,
      limit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
      remaining: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
    };
  }

  return db.transaction(async (tx) => {
    const clauses = keys.map((k) =>
      and(eq(browserFreeUsage.keyType, k.keyType), eq(browserFreeUsage.keyHash, k.keyHash)),
    );
    const existing = await tx
      .select({
        keyType: browserFreeUsage.keyType,
        usedCount: browserFreeUsage.usedCount,
      })
      .from(browserFreeUsage)
      .where(clauses.length === 1 ? clauses[0]! : or(...clauses));

    let maxUsed = 0;
    for (const r of existing) {
      maxUsed = Math.max(maxUsed, Number(r.usedCount) || 0);
    }

    if (maxUsed >= FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE) {
      return {
        allowed: false,
        used: maxUsed,
        limit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
        remaining: 0,
      };
    }

    let nextMax = maxUsed + 1;
    for (const k of keys) {
      const [row] = await tx
        .insert(browserFreeUsage)
        .values({
          keyType: k.keyType,
          keyHash: k.keyHash,
          usedCount: 1,
          lastUserId: params.userId ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [browserFreeUsage.keyType, browserFreeUsage.keyHash],
          set: {
            usedCount: sql`${browserFreeUsage.usedCount} + 1`,
            lastUserId: params.userId ?? null,
            updatedAt: new Date(),
          },
        })
        .returning({ usedCount: browserFreeUsage.usedCount });
      if (row) nextMax = Math.max(nextMax, Number(row.usedCount) || 1);
    }

    return {
      allowed: true,
      used: nextMax,
      limit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
      remaining: Math.max(0, FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE - nextMax),
    };
  });
}

export async function ensureUserPreferenceRow(owner: {
  profileKey: string;
  userId: number | null;
  guestSessionId: string | null;
}) {
  const existing = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, owner.profileKey))
    .limit(1);
  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(userPreferences)
    .values({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.userId ? null : owner.guestSessionId,
      themeConfigJson: '{}',
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [refetched] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, owner.profileKey))
    .limit(1);
  return refetched;
}

export async function getUserEntitlements(owner: {
  userId: number | null;
  guestSessionId: string | null;
  userRole?: string | null;
  userEmail?: string | null;
  isVerifiedAdmin?: boolean;
  ipAddress?: string | null;
  deviceId?: string | null;
}): Promise<UserEntitlementsResult> {
  const profileKey = buildEntitlementProfileKey(owner);
  const now = Date.now();

  const [settingsRows, prefRows, plans, userRows, freeQuota] = await Promise.all([
    db
      .select({
        themeStyleRequiresPlan: aiSettings.themeStyleRequiresPlan,
        browserRequiresPlan: aiSettings.browserRequiresPlan,
        subscriptionsEnabled: aiSettings.subscriptionsEnabled,
      })
      .from(aiSettings)
      .where(eq(aiSettings.key, 'default'))
      .limit(1),
    db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.profileKey, profileKey))
      .limit(1),
    db
      .select()
      .from(featurePlans)
      .where(eq(featurePlans.isActive, true)),
    owner.userId && (!owner.userRole || !owner.userEmail)
      ? db
          .select({ role: users.role, email: users.email })
          .from(users)
          .where(eq(users.id, owner.userId))
          .limit(1)
      : Promise.resolve([]),
    getFreeBrowserQuota({ ipAddress: owner.ipAddress, deviceId: owner.deviceId }),
  ]);

  const resolvedEmail = owner.userEmail ?? userRows[0]?.email ?? null;
  const role = owner.userRole ?? userRows[0]?.role ?? (owner.userId ? 'user' : 'guest');
  const isAdmin =
    Boolean(owner.isVerifiedAdmin) ||
    role === 'admin' ||
    role === 'super_admin' ||
    (resolvedEmail ? isSuperAdminEmail(resolvedEmail) : false);
  const subscriptionsEnabled = settingsRows[0]?.subscriptionsEnabled ?? true;
  const unrestricted = isAdmin || !subscriptionsEnabled;
  const themeStyleRequiresPlan = settingsRows[0]?.themeStyleRequiresPlan ?? false;
  const browserRequiresPlan = settingsRows[0]?.browserRequiresPlan ?? false;
  const pref = prefRows[0];

  const themeUntilMs = pref?.themeStyleUnlockedUntil ? new Date(pref.themeStyleUnlockedUntil).getTime() : 0;
  const browserUntilMs = pref?.browserAccessUnlockedUntil
    ? new Date(pref.browserAccessUnlockedUntil).getTime()
    : 0;

  const themeStylePermanent = Boolean(pref?.themeStylePermanent);
  const browserAccessPermanent = Boolean(pref?.browserAccessPermanent);

  const hasThemeUnlocked = themeStylePermanent || themeUntilMs > now;
  const hasBrowserUnlocked = browserAccessPermanent || browserUntilMs > now;

  // Admins AND everyone when subscriptionsEnabled === false are 100% exempt from ALL plan gates and usage limits!
  const hasThemeAccess = unrestricted || !themeStyleRequiresPlan || hasThemeUnlocked;
  const hasBrowserAccess =
    unrestricted ||
    hasBrowserUnlocked ||
    (!browserRequiresPlan && freeQuota.remaining > 0);

  return {
    profileKey,
    isAuthenticated: Boolean(owner.userId),
    isAdmin,
    subscriptionsEnabled,
    themeStyleRequiresPlan: unrestricted ? false : themeStyleRequiresPlan,
    browserRequiresPlan: unrestricted ? false : browserRequiresPlan,
    hasThemeAccess,
    hasBrowserAccess,
    hasPaidBrowserPlan: unrestricted || hasBrowserUnlocked,
    browserFreeUsed: unrestricted ? 0 : freeQuota.used,
    browserFreeLimit: FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE,
    browserFreeRemaining: unrestricted ? FREE_BROWSER_LIMIT_PER_IP_OR_DEVICE : freeQuota.remaining,
    themeStyleUnlockedUntil:
      themeUntilMs > 0 ? new Date(themeUntilMs).toISOString() : null,
    themeStylePermanent,
    browserAccessUnlockedUntil:
      browserUntilMs > 0 ? new Date(browserUntilMs).toISOString() : null,
    browserAccessPermanent,
    activePlanId: pref?.activePlanId ?? null,
    activePlanName: pref?.activePlanName ?? null,
    availablePlans: plans.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      priceLabel: p.priceLabel,
      durationDays: p.durationDays,
      grantsThemeStyle: p.grantsThemeStyle,
      grantsBrowserAccess: p.grantsBrowserAccess,
      talkMinutesIncluded: p.talkMinutesIncluded,
      badgeColor: p.badgeColor,
    })),
  };
}

export async function getUserPrivateTheme(owner: {
  userId: number | null;
  guestSessionId: string | null;
}): Promise<AppThemeConfig | null> {
  const profileKey = buildEntitlementProfileKey(owner);
  const [pref] = await db
    .select({ themeConfigJson: userPreferences.themeConfigJson })
    .from(userPreferences)
    .where(eq(userPreferences.profileKey, profileKey))
    .limit(1);
  if (!pref?.themeConfigJson) return null;
  const parsed = parseAppThemeConfig(pref.themeConfigJson);
  return parsed.enabled ? parsed : null;
}

export async function saveUserPrivateTheme(
  owner: {
    userId: number | null;
    guestSessionId: string | null;
  },
  theme: AppThemeConfig,
): Promise<AppThemeConfig> {
  const profileKey = buildEntitlementProfileKey(owner);
  await ensureUserPreferenceRow({
    profileKey,
    userId: owner.userId,
    guestSessionId: owner.guestSessionId,
  });
  const normalized: AppThemeConfig = {
    ...DEFAULT_APP_THEME_CONFIG,
    ...theme,
    enabled: true,
  };
  await db
    .update(userPreferences)
    .set({
      themeConfigJson: JSON.stringify(normalized),
      updatedAt: new Date(),
    })
    .where(eq(userPreferences.profileKey, profileKey));
  return normalized;
}

export async function clearUserPrivateTheme(owner: {
  userId: number | null;
  guestSessionId: string | null;
}): Promise<void> {
  const profileKey = buildEntitlementProfileKey(owner);
  await db
    .update(userPreferences)
    .set({
      themeConfigJson: '{}',
      updatedAt: new Date(),
    })
    .where(eq(userPreferences.profileKey, profileKey));
}

export async function deleteUserPrivateWallpaper(owner: {
  userId: number | null;
  guestSessionId: string | null;
}): Promise<AppThemeConfig | null> {
  const current = await getUserPrivateTheme(owner);
  if (!current) return null;
  const updated = { ...current, wallpaperDataUrl: null };
  return saveUserPrivateTheme(owner, updated);
}
