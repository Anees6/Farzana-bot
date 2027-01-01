import { Router, type Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { aiSettings, featurePlans, userPreferences, users } from '../db/schema.ts';
import { updateAiSettings, writeAuditLog } from '../db/repository.ts';
import { optionalAuth, requireAdmin, type AuthRequest } from '../middleware/auth.ts';
import { hashIpPrivacySafe } from '../lib/admin-crypto.ts';
import { extractClientIp } from '../lib/moderation.ts';
import {
  DEFAULT_APP_THEME_CONFIG,
  appThemePatchSchema,
  sanitizeWallpaperUrl,
} from '../lib/theme-config.ts';
import {
  buildEntitlementProfileKey,
  clearUserPrivateTheme,
  deleteUserPrivateWallpaper,
  ensureUserPreferenceRow,
  getUserEntitlements,
  getUserPrivateTheme,
  saveUserPrivateTheme,
} from '../lib/entitlements.ts';

const plansRouter = Router();

async function resolveCallerOwner(req: AuthRequest): Promise<{
  profileKey: string;
  userId: number | null;
  userRole: string | null;
  userEmail: string | null;
  guestSessionId: string | null;
}> {
  if (req.user?.uid) {
    const [u] = await db
      .select({ id: users.id, role: users.role, email: users.email })
      .from(users)
      .where(eq(users.uid, req.user.uid))
      .limit(1);
    if (u) {
      return {
        profileKey: `user:${u.id}`,
        userId: u.id,
        userRole: u.role,
        userEmail: u.email,
        guestSessionId: null,
      };
    }
  }
  const rawGuest =
    (typeof req.headers['x-guest-session-id'] === 'string' && req.headers['x-guest-session-id']) ||
    (typeof req.query['guestSessionId'] === 'string' && req.query['guestSessionId']) ||
    '';
  const cleanGuest = rawGuest.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
  return {
    profileKey: `guest:${cleanGuest}`,
    userId: null,
    userRole: 'guest',
    userEmail: req.user?.email ?? null,
    guestSessionId: cleanGuest,
  };
}

function extractDeviceIdHeader(req: AuthRequest): string | null {
  const raw =
    (typeof req.headers['x-device-session-key'] === 'string' && req.headers['x-device-session-key']) ||
    (typeof req.headers['x-device-id'] === 'string' && req.headers['x-device-id']) ||
    (typeof req.query['deviceId'] === 'string' && req.query['deviceId']) ||
    '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length >= 6 ? cleaned : null;
}

// ============================================================
// USER ENTITLEMENTS & STRICTLY ISOLATED PRIVATE THEME ENDPOINTS
// ============================================================

plansRouter.get('/user/entitlements', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveCallerOwner(req);
    const entitlements = await getUserEntitlements({
      ...owner,
      ipAddress: extractClientIp(req),
      deviceId: extractDeviceIdHeader(req),
    });
    res.json({ entitlements });
  } catch (err) {
    console.error('GET /api/user/entitlements error:', err);
    res.status(500).json({ error: 'Unable to load feature access status.' });
  }
});

plansRouter.get('/user/theme', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveCallerOwner(req);
    const themeConfig = await getUserPrivateTheme(owner);
    res.json({ themeConfig });
  } catch (err) {
    console.error('GET /api/user/theme error:', err);
    res.status(500).json({ error: 'Unable to load your personal theme.' });
  }
});

plansRouter.put('/user/theme', optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = appThemePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid theme colors or wallpaper format.' });
    return;
  }
  try {
    const owner = await resolveCallerOwner(req);
    const entitlements = await getUserEntitlements({
      ...owner,
      ipAddress: extractClientIp(req),
      deviceId: extractDeviceIdHeader(req),
    });
    if (!entitlements.hasThemeAccess) {
      res.status(403).json({
        error: 'Custom Theme & Style requires an active Theme Plan or coupon code.',
        code: 'THEME_PLAN_REQUIRED',
      });
      return;
    }

    const current = (await getUserPrivateTheme(owner)) ?? { ...DEFAULT_APP_THEME_CONFIG };
    const patch = parsed.data;
    let nextWallpaper = current.wallpaperDataUrl;
    if (patch.wallpaperDataUrl !== undefined) {
      if (patch.wallpaperDataUrl === null || patch.wallpaperDataUrl === '') {
        nextWallpaper = null;
      } else {
        const sanitized = sanitizeWallpaperUrl(patch.wallpaperDataUrl);
        if (!sanitized) {
          res.status(400).json({
            error: 'Unsupported or oversized wallpaper image (use JPG/PNG/WebP under 1MB).',
          });
          return;
        }
        nextWallpaper = sanitized;
      }
    }

    // Saved strictly to THIS user's private row in user_preferences (NEVER global ai_settings!)
    const saved = await saveUserPrivateTheme(owner, {
      ...DEFAULT_APP_THEME_CONFIG,
      ...current,
      ...patch,
      wallpaperDataUrl: nextWallpaper,
      enabled: patch.enabled ?? true,
    });
    res.json({ themeConfig: saved });
  } catch (err) {
    console.error('PUT /api/user/theme error:', err);
    res.status(500).json({ error: 'Unable to save your personal theme.' });
  }
});

plansRouter.delete('/user/theme/wallpaper', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveCallerOwner(req);
    const updated = await deleteUserPrivateWallpaper(owner);
    res.json({ themeConfig: updated, ok: true });
  } catch (err) {
    console.error('DELETE /api/user/theme/wallpaper error:', err);
    res.status(500).json({ error: 'Unable to remove wallpaper.' });
  }
});

plansRouter.delete('/user/theme', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveCallerOwner(req);
    await clearUserPrivateTheme(owner);
    res.json({ themeConfig: null, ok: true });
  } catch (err) {
    console.error('DELETE /api/user/theme error:', err);
    res.status(500).json({ error: 'Unable to reset your personal theme.' });
  }
});

// ============================================================
// ADMIN FEATURE PLANS, GATES & PER-USER ACCESS MANAGEMENT
// ============================================================

const featurePlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).default(''),
  priceLabel: z.string().trim().max(40).default('Coupon'),
  durationDays: z.number().int().min(0).max(3650).default(30),
  grantsThemeStyle: z.boolean().default(false),
  grantsBrowserAccess: z.boolean().default(false),
  talkMinutesIncluded: z.number().int().min(0).max(100000).default(0),
  badgeColor: z.enum(['rose', 'emerald', 'amber', 'sky', 'violet']).default('rose'),
  isActive: z.boolean().default(true),
});

plansRouter.get('/admin/feature-plans', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const [plans, settingsRows, userRows, prefRows] = await Promise.all([
      db.select().from(featurePlans).orderBy(desc(featurePlans.createdAt)),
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
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          lastSeenAt: users.lastSeenAt,
        })
        .from(users)
        .orderBy(desc(users.lastSeenAt))
        .limit(120),
      db.select().from(userPreferences),
    ]);

    const prefByUserId = new Map<number, (typeof prefRows)[number]>();
    for (const p of prefRows) {
      if (p.userId) prefByUserId.set(p.userId, p);
    }

    const usersWithAccess = userRows.map((u) => {
      const p = prefByUserId.get(u.id);
      return {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        activePlanId: p?.activePlanId ?? null,
        activePlanName: p?.activePlanName ?? null,
        themeStylePermanent: Boolean(p?.themeStylePermanent),
        themeStyleUnlockedUntil: p?.themeStyleUnlockedUntil
          ? new Date(p.themeStyleUnlockedUntil).toISOString()
          : null,
        browserAccessPermanent: Boolean(p?.browserAccessPermanent),
        browserAccessUnlockedUntil: p?.browserAccessUnlockedUntil
          ? new Date(p.browserAccessUnlockedUntil).toISOString()
          : null,
      };
    });

    res.json({
      plans,
      gates: {
        subscriptionsEnabled: settingsRows[0]?.subscriptionsEnabled ?? true,
        themeStyleRequiresPlan: settingsRows[0]?.themeStyleRequiresPlan ?? false,
        browserRequiresPlan: settingsRows[0]?.browserRequiresPlan ?? false,
      },
      users: usersWithAccess,
    });
  } catch (err) {
    console.error('GET /api/admin/feature-plans error:', err);
    res.status(500).json({ error: 'Unable to load feature plans.' });
  }
});

plansRouter.post('/admin/feature-plans', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = featurePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid plan name and settings.' });
    return;
  }
  try {
    const [plan] = await db
      .insert(featurePlans)
      .values({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .returning();
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'feature_plan_created',
      details: `Plan "${plan.name}" theme=${plan.grantsThemeStyle} browser=${plan.grantsBrowserAccess} days=${plan.durationDays}`,
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });
    res.status(201).json({ plan });
  } catch (err) {
    console.error('POST /api/admin/feature-plans error:', err);
    res.status(500).json({ error: 'Unable to create feature plan.' });
  }
});

plansRouter.put('/admin/feature-plans/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  const parsed = featurePlanSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan update data.' });
    return;
  }
  try {
    const [plan] = await db
      .update(featurePlans)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(featurePlans.id, id))
      .returning();
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ plan });
  } catch (err) {
    console.error('PUT /api/admin/feature-plans/:id error:', err);
    res.status(500).json({ error: 'Unable to update feature plan.' });
  }
});

plansRouter.delete('/admin/feature-plans/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  try {
    const deleted = await db
      .delete(featurePlans)
      .where(eq(featurePlans.id, id))
      .returning({ id: featurePlans.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/admin/feature-plans/:id error:', err);
    res.status(500).json({ error: 'Unable to delete feature plan.' });
  }
});

const featureGatesSchema = z.object({
  subscriptionsEnabled: z.boolean().optional(),
  themeStyleRequiresPlan: z.boolean().optional(),
  browserRequiresPlan: z.boolean().optional(),
});

plansRouter.patch('/admin/feature-gates', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = featureGatesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid gate toggle payload.' });
    return;
  }
  try {
    const updated = await updateAiSettings(parsed.data);
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'feature_gates_updated',
      details: `subscriptionsEnabled=${updated.subscriptionsEnabled} themeRequiresPlan=${updated.themeStyleRequiresPlan} browserRequiresPlan=${updated.browserRequiresPlan}`,
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });
    res.json({
      gates: {
        subscriptionsEnabled: updated.subscriptionsEnabled ?? true,
        themeStyleRequiresPlan: updated.themeStyleRequiresPlan,
        browserRequiresPlan: updated.browserRequiresPlan,
      },
    });
  } catch (err) {
    console.error('PATCH /api/admin/feature-gates error:', err);
    res.status(500).json({ error: 'Unable to update feature gate settings.' });
  }
});

const grantUserAccessSchema = z.object({
  themeAction: z.enum(['keep', 'grant', 'revoke']).default('keep'),
  browserAction: z.enum(['keep', 'grant', 'revoke']).default('keep'),
  durationDays: z.number().int().min(0).max(3650).default(30), // 0 = permanent
  planName: z.string().trim().max(80).nullable().optional(),
});

plansRouter.post('/admin/users/:id/grant-access', requireAdmin, async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params['id']);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = grantUserAccessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid grant access payload.' });
    return;
  }
  try {
    const [targetUser] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const profileKey = buildEntitlementProfileKey({ userId });
    await ensureUserPreferenceRow({ profileKey, userId, guestSessionId: null });

    const { themeAction, browserAction, durationDays, planName } = parsed.data;
    const expiryDate =
      durationDays > 0 ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000) : null;

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (themeAction === 'grant') {
      patch.themeStylePermanent = durationDays === 0;
      patch.themeStyleUnlockedUntil = expiryDate;
    } else if (themeAction === 'revoke') {
      patch.themeStylePermanent = false;
      patch.themeStyleUnlockedUntil = null;
    }
    if (browserAction === 'grant') {
      patch.browserAccessPermanent = durationDays === 0;
      patch.browserAccessUnlockedUntil = expiryDate;
    } else if (browserAction === 'revoke') {
      patch.browserAccessPermanent = false;
      patch.browserAccessUnlockedUntil = null;
    }
    if (planName !== undefined) {
      patch.activePlanName = planName;
    }

    await db.update(userPreferences).set(patch).where(eq(userPreferences.profileKey, profileKey));
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'admin_user_access_updated',
      details: `User #${userId} (${targetUser.email}) theme=${themeAction} browser=${browserAction} days=${durationDays}`,
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });

    const entitlements = await getUserEntitlements({ userId, guestSessionId: null });
    res.json({ ok: true, entitlements });
  } catch (err) {
    console.error('POST /api/admin/users/:id/grant-access error:', err);
    res.status(500).json({ error: 'Unable to update user feature access.' });
  }
});

export default plansRouter;
