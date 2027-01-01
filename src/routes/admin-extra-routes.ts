import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  applyAdminSettingFromVoice,
  createEnhancedCoupon,
  getAdminAnalytics,
  getCouponAnalytics,
  getSystemHealthReport,
  listAccessSessions,
  listAdminVoiceCommands,
  logAdminVoiceCommand,
  logSystemEvent,
  resetDefaultVoiceSettings,
  updateEnhancedCoupon,
  updateSecurityBlockExpiry,
  updateUserStatusByAdmin,
} from '../db/admin-extensions.ts';
import {
  addSecurityBlock,
  checkNetworkSecurityBlock,
  deleteCouponCard,
  deleteSecurityBlock,
  getAllCouponCards,
  getAiSettings,
  listSecurityBlocks,
  updateAiSettings,
  writeAuditLog,
} from '../db/repository.ts';
import { hashIpPrivacySafe } from '../lib/admin-crypto.ts';
import { SENSITIVE_ADMIN_SETTINGS } from '../lib/admin-voice-tools.ts';
import {
  assistantUpgradeConfigPatchSchema,
  parseAssistantUpgradeConfig,
} from '../lib/upgrade-config.ts';
import {
  DEFAULT_APP_THEME_CONFIG,
  appThemePatchSchema,
  parseAppThemeConfig,
  sanitizeWallpaperUrl,
} from '../lib/theme-config.ts';
import { buildUniversalVisualPayload } from '../lib/visual-intelligence.ts';
import {
  createRateLimiter,
  requireAdmin,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { extractClientIp } from '../lib/moderation.ts';

export interface LiveRuntimeStatsProvider {
  getActiveLiveCalls: () => number;
  getReadyPresenceClients: () => number;
  broadcastConfigUpdate: () => void;
  closeAllLiveCalls: (reason: string) => void;
}

let statsProvider: LiveRuntimeStatsProvider = {
  getActiveLiveCalls: () => 0,
  getReadyPresenceClients: () => 0,
  broadcastConfigUpdate: () => {},
  closeAllLiveCalls: () => {},
};

export function registerLiveRuntimeStatsProvider(provider: LiveRuntimeStatsProvider) {
  statsProvider = provider;
}

export async function runAdminToolAction(params: {
  toolName: string;
  args: Record<string, unknown>;
  actorEmail: string;
  actorRole: string;
  source: 'voice' | 'dashboard';
  commandText: string;
  ipAddress: string;
}): Promise<Record<string, unknown>> {
  const ipHash = hashIpPrivacySafe(params.ipAddress);

  if (params.toolName === 'adminUpdateSetting') {
    const setting = typeof params.args['setting'] === 'string' ? params.args['setting'].trim() : '';
    const value = params.args['value'] !== undefined ? String(params.args['value']) : '';
    const confirmed = Boolean(params.args['confirmed']);

    if (!setting || !value) {
      return { ok: false, message: 'Specify both setting name and value.' };
    }

    const isSensitiveOff =
      (setting === 'maintenanceMode' && ['true', 'on', 'enable', '1'].includes(value.toLowerCase())) ||
      (['liveVoiceEnabled', 'registrationEnabled', 'guestAccessEnabled', 'ipBlockingEnabled'].includes(setting) &&
        ['false', 'off', 'disable', '0'].includes(value.toLowerCase()));

    if (SENSITIVE_ADMIN_SETTINGS.has(setting) && isSensitiveOff && !confirmed) {
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'needs_confirmation',
        resultSummary: `Awaiting confirmation to set ${setting}=${value}`,
        ipAddress: params.ipAddress,
      });
      return {
        ok: false,
        needsConfirmation: true,
        setting,
        requestedValue: value,
        message: `Please confirm before changing sensitive setting ${setting} to ${value}.`,
      };
    }

    const res = await applyAdminSettingFromVoice(setting, value);
    await logAdminVoiceCommand({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      source: params.source,
      commandText: params.commandText,
      toolName: params.toolName,
      args: params.args,
      status: res.ok ? 'executed' : 'failed',
      resultSummary: res.message,
      ipAddress: params.ipAddress,
    });

    if (res.ok) {
      await writeAuditLog({
        actorEmail: params.actorEmail,
        action: 'admin_voice_setting_updated',
        details: `${setting}=${String(res.newValue)} (${params.source})`,
        ipHash,
      });
      statsProvider.broadcastConfigUpdate();
      if (
        (setting === 'maintenanceMode' && res.newValue === true) ||
        (setting === 'liveVoiceEnabled' && res.newValue === false)
      ) {
        statsProvider.closeAllLiveCalls(
          setting === 'maintenanceMode'
            ? 'Website maintenance mode was enabled by administrator.'
            : 'Live voice service was disabled by administrator.',
        );
      }
    }
    return res;
  }

  if (params.toolName === 'adminQueryAnalytics') {
    const scope = typeof params.args['scope'] === 'string' ? params.args['scope'] : 'summary';
    const analytics = await getAdminAnalytics();
    await logAdminVoiceCommand({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      source: params.source,
      commandText: params.commandText,
      toolName: params.toolName,
      args: params.args,
      status: 'executed',
      resultSummary: `Queried real DB analytics (${scope})`,
      ipAddress: params.ipAddress,
    });
    if (scope === 'online_users') {
      return {
        ok: true,
        onlineUsers: analytics.onlineUsers,
        guestUsersOnline: analytics.guestUsersOnline,
        activeSessions: analytics.activeSessions,
        offlineUsers: analytics.offlineUsers,
      };
    }
    if (scope === 'recent_logins') {
      return { ok: true, recentLogins: analytics.recentLogins.slice(0, 8) };
    }
    if (scope === 'countries') {
      return { ok: true, countryBreakdown: analytics.countryBreakdown };
    }
    if (scope === 'devices') {
      return {
        ok: true,
        deviceBreakdown: analytics.deviceBreakdown,
        browserBreakdown: analytics.browserBreakdown,
      };
    }
    if (scope === 'registrations') {
      return {
        ok: true,
        totalRegisteredUsers: analytics.totalRegisteredUsers,
        newRegistrationsToday: analytics.newRegistrationsToday,
        newRegistrationsWeek: analytics.newRegistrationsWeek,
        newRegistrationsMonth: analytics.newRegistrationsMonth,
        neverLoggedInUsers: analytics.neverLoggedInUsers,
      };
    }
    return {
      ok: true,
      totalRegisteredUsers: analytics.totalRegisteredUsers,
      currentlyLoggedInUsers: analytics.currentlyLoggedInUsers,
      onlineUsers: analytics.onlineUsers,
      offlineUsers: analytics.offlineUsers,
      guestUsersOnline: analytics.guestUsersOnline,
      activeSessions: analytics.activeSessions,
      newRegistrationsToday: analytics.newRegistrationsToday,
      newRegistrationsWeek: analytics.newRegistrationsWeek,
      newRegistrationsMonth: analytics.newRegistrationsMonth,
      neverLoggedInUsers: analytics.neverLoggedInUsers,
      suspendedUsers: analytics.suspendedUsers,
      deletedUsers: analytics.deletedUsers,
      countryBreakdown: analytics.countryBreakdown.slice(0, 5),
    };
  }

  if (params.toolName === 'adminManageSecurityBlock') {
    const action = typeof params.args['action'] === 'string' ? params.args['action'] : 'list';
    const target = typeof params.args['target'] === 'string' ? params.args['target'].trim() : '';
    const reason = typeof params.args['reason'] === 'string' ? params.args['reason'].trim() : null;
    const confirmed = Boolean(params.args['confirmed']);

    if (action === 'list') {
      const blocks = await listSecurityBlocks();
      const active = blocks.filter((b) => b.isActive);
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'executed',
        resultSummary: `Listed ${active.length} active security blocks`,
        ipAddress: params.ipAddress,
      });
      return {
        ok: true,
        blockedIps: active.filter((b) => b.blockType === 'ip').map((b) => b.value),
        blockedCountries: active.filter((b) => b.blockType === 'country').map((b) => b.value),
        totalActive: active.length,
      };
    }

    if (action === 'check') {
      if (!target) return { ok: false, message: 'Provide an IP address or country code to check.' };
      const isCountry = /^[A-Za-z]{2}$/.test(target);
      const check = await checkNetworkSecurityBlock({
        ipAddress: isCountry ? '0.0.0.0' : target,
        countryCode: isCountry ? target.toUpperCase() : null,
      });
      return { ok: true, target, blocked: check.blocked, reason: check.reason || null };
    }

    if (!target) return { ok: false, message: 'Specify an IP address or 2-letter country code.' };

    const isBlock = action === 'block_ip' || action === 'block_country';
    const isCountry = action === 'block_country' || action === 'unblock_country';
    const cleanTarget = isCountry ? target.toUpperCase().slice(0, 2) : target.slice(0, 64);

    if (isCountry && !/^[A-Z]{2}$/.test(cleanTarget)) {
      return { ok: false, message: 'Provide a valid 2-letter ISO country code (e.g. IN, US).' };
    }
    if (!isCountry && !/^[0-9a-fA-F:.*]+$/.test(cleanTarget)) {
      return { ok: false, message: 'Provide a valid IPv4/IPv6 address or prefix wildcard.' };
    }

    if (!confirmed) {
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'needs_confirmation',
        resultSummary: `Confirmation required to ${action} ${cleanTarget}`,
        ipAddress: params.ipAddress,
      });
      return {
        ok: false,
        needsConfirmation: true,
        target: cleanTarget,
        action,
        message: `Please confirm before executing ${isBlock ? 'block' : 'unblock'} on ${isCountry ? 'country' : 'IP'} ${cleanTarget}.`,
      };
    }

    if (isBlock) {
      const created = await addSecurityBlock({
        blockType: isCountry ? 'country' : 'ip',
        value: cleanTarget,
        label: isCountry ? cleanTarget : null,
        reason: reason || `Blocked via admin ${params.source}`,
        createdBy: params.actorEmail,
      });
      await writeAuditLog({
        actorEmail: params.actorEmail,
        action: 'admin_voice_security_block',
        details: `BLOCK ${isCountry ? 'COUNTRY' : 'IP'} ${cleanTarget}`,
        ipHash,
      });
      await logSystemEvent({
        level: 'security',
        service: 'security',
        message: `Blocked ${isCountry ? 'country' : 'IP'} ${cleanTarget}`,
        details: { by: params.actorEmail, reason },
      });
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'executed',
        resultSummary: `Blocked ${cleanTarget} successfully`,
        ipAddress: params.ipAddress,
      });
      return { ok: true, blocked: true, target: cleanTarget, recordId: created?.id };
    }

    const blocks = await listSecurityBlocks();
    const match = blocks.find(
      (b) =>
        b.blockType === (isCountry ? 'country' : 'ip') &&
        b.value.toUpperCase() === cleanTarget.toUpperCase(),
    );
    if (!match) {
      return { ok: false, message: `No block rule found for ${cleanTarget}.` };
    }
    await deleteSecurityBlock(match.id);
    await writeAuditLog({
      actorEmail: params.actorEmail,
      action: 'admin_voice_security_unblock',
      details: `UNBLOCK ${isCountry ? 'COUNTRY' : 'IP'} ${cleanTarget}`,
      ipHash,
    });
    await logAdminVoiceCommand({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      source: params.source,
      commandText: params.commandText,
      toolName: params.toolName,
      args: params.args,
      status: 'executed',
      resultSummary: `Unblocked ${cleanTarget} successfully`,
      ipAddress: params.ipAddress,
    });
    return { ok: true, blocked: false, target: cleanTarget };
  }

  if (params.toolName === 'adminManageCoupons') {
    const action = typeof params.args['action'] === 'string' ? params.args['action'] : 'stats';
    if (action === 'stats') {
      const ca = await getCouponAnalytics();
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'executed',
        resultSummary: `Coupon stats: ${ca.activeCoupons} active, ${ca.totalRedemptions} redeemed`,
        ipAddress: params.ipAddress,
      });
      return { ok: true, ...ca, redemptions: ca.redemptions.slice(0, 10) };
    }
    if (action === 'list') {
      const cards = await getAllCouponCards();
      return {
        ok: true,
        coupons: cards.slice(0, 20).map((c) => ({
          id: c.id,
          code: c.code,
          minutesGranted: c.minutesGranted,
          maxUses: c.maxUses,
          usedCount: c.usedCount,
          discountType: c.discountType,
          discountValue: c.discountValue,
          isActive: c.isActive,
          assignedUserEmail: c.assignedUserEmail,
          expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
        })),
      };
    }
    if (action === 'create') {
      const created = await createEnhancedCoupon({
        minutesGranted: Number(params.args['minutesGranted']) || 15,
        maxUses: Number(params.args['maxUses']) || 1,
        discountType:
          params.args['discountType'] === 'percent' || params.args['discountType'] === 'fixed'
            ? params.args['discountType']
            : 'minutes',
        discountValue: Number(params.args['discountValue']) || 0,
        assignedUserEmail:
          typeof params.args['assignedUserEmail'] === 'string'
            ? params.args['assignedUserEmail']
            : null,
        note: typeof params.args['note'] === 'string' ? params.args['note'] : null,
        customCode: typeof params.args['code'] === 'string' ? params.args['code'] : null,
      });
      await writeAuditLog({
        actorEmail: params.actorEmail,
        action: 'admin_voice_coupon_created',
        details: `Code=${created?.code}, Minutes=${created?.minutesGranted}`,
        ipHash,
      });
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'executed',
        resultSummary: `Created coupon ${created?.code}`,
        ipAddress: params.ipAddress,
      });
      return { ok: true, coupon: created };
    }
    if (action === 'activate' || action === 'deactivate' || action === 'delete') {
      const code = typeof params.args['code'] === 'string' ? params.args['code'].trim() : '';
      const cards = await getAllCouponCards();
      const target = cards.find((c) => c.code === code);
      if (!target) return { ok: false, message: `Coupon "${code}" not found.` };
      if (action === 'delete') {
        if (!params.args['confirmed']) {
          return {
            ok: false,
            needsConfirmation: true,
            message: `Confirm before permanently deleting coupon ${code}.`,
          };
        }
        await deleteCouponCard(target.id);
        await logAdminVoiceCommand({
          actorEmail: params.actorEmail,
          actorRole: params.actorRole,
          source: params.source,
          commandText: params.commandText,
          toolName: params.toolName,
          args: params.args,
          status: 'executed',
          resultSummary: `Deleted coupon ${code}`,
          ipAddress: params.ipAddress,
        });
        return { ok: true, deleted: true, code };
      }
      const nextActive = action === 'activate';
      await updateEnhancedCoupon(target.id, { isActive: nextActive });
      await logAdminVoiceCommand({
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        source: params.source,
        commandText: params.commandText,
        toolName: params.toolName,
        args: params.args,
        status: 'executed',
        resultSummary: `${nextActive ? 'Activated' : 'Deactivated'} coupon ${code}`,
        ipAddress: params.ipAddress,
      });
      return { ok: true, code, isActive: nextActive };
    }
  }

  if (params.toolName === 'adminGetSystemHealth') {
    const health = await getSystemHealthReport({
      activeLiveCalls: statsProvider.getActiveLiveCalls(),
      readyPresenceClients: statsProvider.getReadyPresenceClients(),
    });
    await logAdminVoiceCommand({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      source: params.source,
      commandText: params.commandText,
      toolName: params.toolName,
      args: params.args,
      status: 'executed',
      resultSummary: `DB=${health.databaseConnected ? 'OK' : 'ERR'} (${health.databaseLatencyMs}ms), Calls=${health.activeLiveCalls}`,
      ipAddress: params.ipAddress,
    });
    return { ok: true, ...health };
  }

  return { ok: false, message: `Unknown admin command tool "${params.toolName}".` };
}

export const adminExtraRouter = Router();

const commandRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 40,
  keyPrefix: 'admin_cmd',
});

adminExtraRouter.get('/admin/analytics', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    res.json(await getAdminAnalytics());
  } catch (err) {
    console.error('GET /api/admin/analytics error:', err);
    res.status(500).json({ error: 'Unable to load analytics.' });
  }
});

adminExtraRouter.get('/admin/access-sessions', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    res.json({ sessions: await listAccessSessions(200) });
  } catch (err) {
    console.error('GET /api/admin/access-sessions error:', err);
    res.status(500).json({ error: 'Unable to load access sessions.' });
  }
});

adminExtraRouter.get('/admin/system-health', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    res.json(
      await getSystemHealthReport({
        activeLiveCalls: statsProvider.getActiveLiveCalls(),
        readyPresenceClients: statsProvider.getReadyPresenceClients(),
      }),
    );
  } catch (err) {
    console.error('GET /api/admin/system-health error:', err);
    res.status(500).json({ error: 'Unable to load system health.' });
  }
});

adminExtraRouter.get('/admin/voice-commands', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    res.json({ commands: await listAdminVoiceCommands(100) });
  } catch (err) {
    console.error('GET /api/admin/voice-commands error:', err);
    res.status(500).json({ error: 'Unable to load voice command history.' });
  }
});

const voiceCommandSchema = z.object({
  commandText: z.string().trim().min(2).max(400),
  toolName: z.enum([
    'adminUpdateSetting',
    'adminQueryAnalytics',
    'adminManageSecurityBlock',
    'adminManageCoupons',
    'adminGetSystemHealth',
  ]),
  args: z.record(z.string(), z.unknown()).optional(),
});

function parseNaturalCommand(text: string): { toolName: string; args: Record<string, unknown> } | null {
  const lower = text.toLowerCase();
  if (/arabic\s*expressions?/.test(lower)) {
    const enable = /enable|turn on|activate|start|on/.test(lower) && !/disable|turn off|off/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'arabicExpressionsEnabled', value: String(enable) } };
  }
  if (/maintenance/.test(lower)) {
    const enable = /enable|turn on|activate|on/.test(lower) && !/disable|turn off|off/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'maintenanceMode', value: String(enable) } };
  }
  if (/registration/.test(lower)) {
    const enable = /enable|turn on|allow|on/.test(lower) && !/disable|turn off|off|stop/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'registrationEnabled', value: String(enable) } };
  }
  if (/guest/.test(lower)) {
    const enable = /enable|turn on|allow|on/.test(lower) && !/disable|turn off|off|stop/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'guestAccessEnabled', value: String(enable) } };
  }
  if (/notification/.test(lower)) {
    const enable = /enable|turn on|on/.test(lower) && !/disable|turn off|off/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'notificationsEnabled', value: String(enable) } };
  }
  if (/coupon/.test(lower) && /enable|disable|turn on|turn off/.test(lower)) {
    const enable = /enable|turn on/.test(lower);
    return { toolName: 'adminUpdateSetting', args: { setting: 'couponsEnabled', value: String(enable) } };
  }
  if (/coupon|redeem/.test(lower)) {
    return { toolName: 'adminManageCoupons', args: { action: 'stats' } };
  }
  if (/online|logged in|registered|users|activity|offline/.test(lower)) {
    return { toolName: 'adminQueryAnalytics', args: { scope: 'summary' } };
  }
  if (/health|status|database|error/.test(lower)) {
    return { toolName: 'adminGetSystemHealth', args: {} };
  }
  if (/blocked.*(ip|countr)|show.*block/.test(lower)) {
    return { toolName: 'adminManageSecurityBlock', args: { action: 'list' } };
  }
  return null;
}

adminExtraRouter.post(
  '/admin/voice-command',
  commandRateLimit,
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    const rawText = typeof req.body?.commandText === 'string' ? req.body.commandText.trim() : '';
    const parsedStructured = voiceCommandSchema.safeParse(req.body);
    let toolName = parsedStructured.success ? parsedStructured.data.toolName : '';
    let args: Record<string, unknown> = parsedStructured.success ? parsedStructured.data.args || {} : {};

    if (!toolName && rawText) {
      const inferred = parseNaturalCommand(rawText);
      if (!inferred) {
        res.status(400).json({
          error: 'Could not map that command. Try e.g. "enable Arabic expressions", "how many users are online", or "show website status".',
        });
        return;
      }
      toolName = inferred.toolName;
      args = { ...inferred.args, ...(req.body?.confirmed ? { confirmed: true } : {}) };
    }

    if (!toolName) {
      res.status(400).json({ error: 'Command text or action is required.' });
      return;
    }

    try {
      const result = await runAdminToolAction({
        toolName,
        args,
        actorEmail: req.adminSession!.email,
        actorRole: req.adminSession!.role,
        source: 'dashboard',
        commandText: rawText || `${toolName} ${JSON.stringify(args)}`,
        ipAddress: extractClientIp(req),
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/admin/voice-command error:', err);
      res.status(500).json({ error: 'Unable to execute admin command.' });
    }
  },
);

adminExtraRouter.post(
  '/admin/voice-settings/reset',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await resetDefaultVoiceSettings(
        req.adminSession!.email,
        hashIpPrivacySafe(req.ip),
      );
      statsProvider.broadcastConfigUpdate();
      res.json({ settings: updated });
    } catch (err) {
      console.error('POST /api/admin/voice-settings/reset error:', err);
      res.status(500).json({ error: 'Unable to reset voice settings.' });
    }
  },
);

adminExtraRouter.get('/admin/coupons/analytics', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    res.json(await getCouponAnalytics());
  } catch (err) {
    console.error('GET /api/admin/coupons/analytics error:', err);
    res.status(500).json({ error: 'Unable to load coupon analytics.' });
  }
});

const couponEditSchema = z.object({
  minutesGranted: z.number().int().min(0).max(10000).optional(),
  maxUses: z.number().int().min(1).max(10000).optional(),
  discountType: z.enum(['minutes', 'percent', 'fixed']).optional(),
  discountValue: z.number().int().min(0).max(100000).optional(),
  planId: z.number().int().positive().nullable().optional(),
  grantsThemeStyle: z.boolean().optional(),
  grantsBrowserAccess: z.boolean().optional(),
  accessDurationDays: z.number().int().min(0).max(3650).optional(),
  expiresAt: z.string().nullable().optional(),
  assignedUserEmail: z.string().email().nullable().optional(),
  note: z.string().max(140).nullable().optional(),
  isActive: z.boolean().optional(),
});

adminExtraRouter.put('/admin/coupons/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }
  const parsed = couponEditSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon update payload.' });
    return;
  }
  try {
    const updated = await updateEnhancedCoupon(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'coupon_edited',
      details: `Coupon ${updated.code} updated (active=${updated.isActive}, type=${updated.discountType})`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.json({ coupon: updated });
  } catch (err) {
    console.error('PUT /api/admin/coupons/:id error:', err);
    res.status(500).json({ error: 'Unable to update coupon.' });
  }
});

adminExtraRouter.post('/admin/coupons/enhanced', requireAdmin, async (req: AuthRequest, res: Response) => {
  const schema = couponEditSchema.extend({
    minutesGranted: z.number().int().min(0).max(10000).default(15),
    maxUses: z.number().int().min(1).max(10000).default(1),
    customCode: z.string().regex(/^\d{4}$/).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon payload.' });
    return;
  }
  try {
    const created = await createEnhancedCoupon(parsed.data);
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'coupon_created',
      details: `Coupon ${created?.code} (${created?.discountType}, ${created?.minutesGranted}m)`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    res.status(201).json({ coupon: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create coupon.' });
  }
});

adminExtraRouter.patch(
  '/admin/users/:id/status',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const schema = z.object({
      accountStatus: z.enum(['active', 'suspended', 'deleted']).optional(),
      isBlocked: z.boolean().optional(),
      role: z.enum(['user', 'admin']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user status payload.' });
      return;
    }
    try {
      const updated = await updateUserStatusByAdmin(id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      await writeAuditLog({
        actorEmail: req.adminSession!.email,
        action: 'admin_user_status_changed',
        details: `User #${id} status=${updated.accountStatus} blocked=${updated.isBlocked} role=${updated.role}`,
        ipHash: hashIpPrivacySafe(req.ip),
      });
      res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /api/admin/users/:id/status error:', err);
      res.status(500).json({ error: 'Unable to update user status.' });
    }
  },
);

adminExtraRouter.patch(
  '/admin/security-blocks/:id/details',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid block ID.' });
      return;
    }
    const schema = z.object({
      isActive: z.boolean().optional(),
      reason: z.string().max(240).nullable().optional(),
      label: z.string().max(120).nullable().optional(),
      expiresAt: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid security block payload.' });
      return;
    }
    try {
      const updated = await updateSecurityBlockExpiry(id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Security block not found.' });
        return;
      }
      await writeAuditLog({
        actorEmail: req.adminSession!.email,
        action: 'security_block_updated',
        details: `Block #${id} (${updated.value}) active=${updated.isActive} expires=${updated.expiresAt?.toISOString() || 'never'}`,
        ipHash: hashIpPrivacySafe(req.ip),
      });
      res.json({ block: updated });
    } catch (err) {
      console.error('PATCH /api/admin/security-blocks/:id/details error:', err);
      res.status(500).json({ error: 'Unable to update security block.' });
    }
  },
);

adminExtraRouter.get('/admin/upgrade-config', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await getAiSettings();
    res.json({ upgradeConfig: parseAssistantUpgradeConfig(settings.upgradeConfigJson) });
  } catch (err) {
    console.error('GET /api/admin/upgrade-config error:', err);
    res.status(500).json({ error: 'Unable to load assistant upgrade configuration.' });
  }
});

adminExtraRouter.put('/admin/upgrade-config', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = assistantUpgradeConfigPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid upgrade configuration payload.' });
    return;
  }
  try {
    const current = await getAiSettings();
    const merged = {
      ...parseAssistantUpgradeConfig(current.upgradeConfigJson),
      ...parsed.data,
    };
    await updateAiSettings({ upgradeConfigJson: JSON.stringify(merged) });
    await writeAuditLog({
      actorEmail: req.adminSession!.email,
      action: 'assistant_upgrade_config_updated',
      details: `Updated keys: ${Object.keys(parsed.data).join(', ')}`,
      ipHash: hashIpPrivacySafe(req.ip),
    });
    statsProvider.broadcastConfigUpdate();
    res.json({ upgradeConfig: merged });
  } catch (err) {
    console.error('PUT /api/admin/upgrade-config error:', err);
    res.status(500).json({ error: 'Unable to save assistant upgrade configuration.' });
  }
});

const visualRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'visual_intel',
});

adminExtraRouter.post('/visual-intelligence', visualRateLimit, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    kind: z.enum([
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
    ]),
    topic: z.string().trim().min(1).max(160),
    title: z.string().trim().max(160).optional(),
    amount: z.number().positive().max(1e12).optional(),
    fromCurrency: z.string().trim().max(10).optional(),
    toCurrency: z.string().trim().max(10).optional(),
    location: z.string().trim().max(120).optional(),
    flightNumber: z.string().trim().max(20).optional(),
    expression: z.string().trim().max(160).optional(),
    targetDate: z.string().trim().max(40).optional(),
    timezones: z.array(z.string().max(60)).max(6).optional(),
    diagramKey: z.string().trim().max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid visual request.' });
    return;
  }
  try {
    const settings = await getAiSettings();
    const uc = parseAssistantUpgradeConfig(settings.upgradeConfigJson);
    if (!uc.visualIntelligenceEnabled) {
      res.status(403).json({ error: 'Visual Intelligence is currently disabled by administrator.' });
      return;
    }
    const visual = await buildUniversalVisualPayload({
      ...parsed.data,
      liveDataEnabled: uc.liveDataEnabled,
      chartsEnabled: uc.chartsEnabled,
      diagramsEnabled: uc.diagramsEnabled,
      illustrationsEnabled: uc.illustrationsEnabled,
    });
    res.json({ visual });
  } catch (err) {
    console.error('POST /api/visual-intelligence error:', err);
    res.status(500).json({ error: 'Unable to build visual explanation.' });
  }
});

// ---------------------------------------------------------------------------
// Admin Theme & Full-Window Wallpaper Customizer (persisted in PostgreSQL)
// ---------------------------------------------------------------------------
adminExtraRouter.get('/admin/theme', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await getAiSettings();
    const themeConfig = parseAppThemeConfig(settings.themeConfigJson);
    res.json({
      themeConfig,
      hasCustomTheme: themeConfig.enabled,
      hasWallpaper: Boolean(themeConfig.wallpaperDataUrl),
    });
  } catch (err) {
    console.error('GET /api/admin/theme error:', err);
    res.status(500).json({ error: 'Unable to load theme configuration.' });
  }
});

adminExtraRouter.put('/admin/theme', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = appThemePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid theme colors or wallpaper format.' });
    return;
  }
  try {
    const settings = await getAiSettings();
    const current = parseAppThemeConfig(settings.themeConfigJson);
    const patch = parsed.data;
    let nextWallpaper = current.wallpaperDataUrl;
    if (patch.wallpaperDataUrl !== undefined) {
      if (patch.wallpaperDataUrl === null || patch.wallpaperDataUrl === '') {
        nextWallpaper = null;
      } else {
        const sanitized = sanitizeWallpaperUrl(patch.wallpaperDataUrl);
        if (!sanitized) {
          res.status(400).json({ error: 'Unsupported or oversized wallpaper image (use JPG/PNG/WebP under 1MB).' });
          return;
        }
        nextWallpaper = sanitized;
      }
    }
    const merged = {
      ...DEFAULT_APP_THEME_CONFIG,
      ...current,
      ...patch,
      wallpaperDataUrl: nextWallpaper,
      enabled: patch.enabled ?? true,
    };
    await updateAiSettings({ themeConfigJson: JSON.stringify(merged) });
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'admin_theme_updated',
      details: `enabled=${String(merged.enabled)} hasWallpaper=${String(Boolean(merged.wallpaperDataUrl))}`,
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });
    statsProvider.broadcastConfigUpdate();
    res.json({ themeConfig: merged });
  } catch (err) {
    console.error('PUT /api/admin/theme error:', err);
    res.status(500).json({ error: 'Unable to save theme configuration.' });
  }
});

adminExtraRouter.delete('/admin/theme/wallpaper', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getAiSettings();
    const current = parseAppThemeConfig(settings.themeConfigJson);
    const updated = { ...current, wallpaperDataUrl: null };
    await updateAiSettings({ themeConfigJson: JSON.stringify(updated) });
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'admin_theme_wallpaper_deleted',
      details: 'Deleted wallpaper from database',
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });
    statsProvider.broadcastConfigUpdate();
    res.json({ themeConfig: updated, ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/theme/wallpaper error:', err);
    res.status(500).json({ error: 'Unable to delete wallpaper.' });
  }
});

adminExtraRouter.delete('/admin/theme', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await updateAiSettings({ themeConfigJson: '{}' });
    await writeAuditLog({
      actorEmail: req.adminSession?.email ?? null,
      action: 'admin_theme_deleted',
      details: 'Deleted custom theme and wallpaper from database',
      ipHash: hashIpPrivacySafe(extractClientIp(req)),
    });
    statsProvider.broadcastConfigUpdate();
    res.json({ themeConfig: { ...DEFAULT_APP_THEME_CONFIG }, ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/theme error:', err);
    res.status(500).json({ error: 'Unable to delete theme.' });
  }
});

