import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { chromium, type Browser } from 'playwright-core';
import * as XLSX from 'xlsx';
import { db } from '../db/index.ts';
import { ensureExtendedSchema } from '../db/admin-extensions.ts';
import {
  generatedTempFiles,
  imageCouponRedemptions,
  imageCoupons,
  imageGenerationLogs,
} from '../db/schema.ts';
import { buildZipArchive, type ZipEntry } from './browser-agent/zip-builder.ts';

const TEMP_ROOT = path.resolve(process.cwd(), '.tmp_generated');

function ensureTempDir() {
  if (!fs.existsSync(TEMP_ROOT)) {
    fs.mkdirSync(TEMP_ROOT, { recursive: true });
  }
}

export function hashDownloadToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function sanitizeFilename(raw: string, fallbackExt: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  const ext = fallbackExt.startsWith('.') ? fallbackExt : `.${fallbackExt}`;
  if (!cleaned) return `file_${Date.now()}${ext}`;
  if (!cleaned.toLowerCase().endsWith(ext.toLowerCase())) {
    return `${cleaned}${ext}`;
  }
  return cleaned;
}

export function safeResolveTempPath(fileNameOnDisk: string): string {
  ensureTempDir();
  const safeBase = path.basename(fileNameOnDisk);
  const resolved = path.resolve(TEMP_ROOT, safeBase);
  if (!resolved.startsWith(TEMP_ROOT + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

export interface MediaAdminConfigDto {
  imageGenEnabled: boolean;
  imageEditEnabled: boolean;
  pdfGenEnabled: boolean;
  zipGenEnabled: boolean;
  fileGenEnabled: boolean;
  freeDailyLimit: number;
  freeMonthlyLimit: number;
  registeredDailyLimit: number;
  registeredMonthlyLimit: number;
  premiumDailyLimit: number;
  premiumMonthlyLimit: number;
  maxUploadMb: number;
  allowedFormats: string[];
  qualitySetting: 'standard' | 'high';
  fileExpiryMinutes: number;
  autoCleanupEnabled: boolean;
  updatedAt: string;
}

export const DEFAULT_MEDIA_CONFIG: MediaAdminConfigDto = {
  imageGenEnabled: true,
  imageEditEnabled: true,
  pdfGenEnabled: true,
  zipGenEnabled: true,
  fileGenEnabled: true,
  freeDailyLimit: 2,
  freeMonthlyLimit: 15,
  registeredDailyLimit: 8,
  registeredMonthlyLimit: 80,
  premiumDailyLimit: 30,
  premiumMonthlyLimit: 300,
  maxUploadMb: 10,
  allowedFormats: ['png', 'jpg', 'jpeg', 'webp'],
  qualitySetting: 'standard',
  fileExpiryMinutes: 30,
  autoCleanupEnabled: true,
  updatedAt: new Date().toISOString(),
};

export async function getMediaAdminConfig(): Promise<MediaAdminConfigDto> {
  await ensureExtendedSchema();
  const res = await db.execute(
    sql`SELECT * FROM media_admin_config WHERE key = 'default' LIMIT 1`,
  );
  const row = (res.rows[0] as Record<string, unknown> | undefined) ?? null;
  if (!row) {
    await db.execute(sql`
      INSERT INTO media_admin_config (key) VALUES ('default')
      ON CONFLICT (key) DO NOTHING
    `);
    return { ...DEFAULT_MEDIA_CONFIG, updatedAt: new Date().toISOString() };
  }
  let formats = ['png', 'jpg', 'jpeg', 'webp'];
  try {
    const parsed = JSON.parse(String(row.allowed_formats_json || '[]'));
    if (Array.isArray(parsed) && parsed.length > 0) {
      formats = parsed.map((f) => String(f).toLowerCase().replace(/^\./, '')).filter(Boolean);
    }
  } catch {
    // keep defaults
  }
  return {
    imageGenEnabled: Boolean(row.image_gen_enabled ?? true),
    imageEditEnabled: Boolean(row.image_edit_enabled ?? true),
    pdfGenEnabled: Boolean(row.pdf_gen_enabled ?? true),
    zipGenEnabled: Boolean(row.zip_gen_enabled ?? true),
    fileGenEnabled: Boolean(row.file_gen_enabled ?? true),
    freeDailyLimit: Number(row.free_daily_limit ?? 2),
    freeMonthlyLimit: Number(row.free_monthly_limit ?? 15),
    registeredDailyLimit: Number(row.registered_daily_limit ?? 8),
    registeredMonthlyLimit: Number(row.registered_monthly_limit ?? 80),
    premiumDailyLimit: Number(row.premium_daily_limit ?? 30),
    premiumMonthlyLimit: Number(row.premium_monthly_limit ?? 300),
    maxUploadMb: Math.max(1, Math.min(25, Number(row.max_upload_mb ?? 10))),
    allowedFormats: formats,
    qualitySetting: row.quality_setting === 'high' ? 'high' : 'standard',
    fileExpiryMinutes: Math.max(5, Math.min(240, Number(row.file_expiry_minutes ?? 30))),
    autoCleanupEnabled: Boolean(row.auto_cleanup_enabled ?? true),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

export async function updateMediaAdminConfig(
  patch: Partial<Omit<MediaAdminConfigDto, 'updatedAt'>>,
): Promise<MediaAdminConfigDto> {
  const current = await getMediaAdminConfig();
  const next: MediaAdminConfigDto = {
    ...current,
    ...patch,
    freeDailyLimit: Math.max(0, Math.min(500, Math.round(patch.freeDailyLimit ?? current.freeDailyLimit))),
    freeMonthlyLimit: Math.max(0, Math.min(5000, Math.round(patch.freeMonthlyLimit ?? current.freeMonthlyLimit))),
    registeredDailyLimit: Math.max(0, Math.min(500, Math.round(patch.registeredDailyLimit ?? current.registeredDailyLimit))),
    registeredMonthlyLimit: Math.max(0, Math.min(5000, Math.round(patch.registeredMonthlyLimit ?? current.registeredMonthlyLimit))),
    premiumDailyLimit: Math.max(0, Math.min(1000, Math.round(patch.premiumDailyLimit ?? current.premiumDailyLimit))),
    premiumMonthlyLimit: Math.max(0, Math.min(10000, Math.round(patch.premiumMonthlyLimit ?? current.premiumMonthlyLimit))),
    maxUploadMb: Math.max(1, Math.min(25, Math.round(patch.maxUploadMb ?? current.maxUploadMb))),
    fileExpiryMinutes: Math.max(5, Math.min(240, Math.round(patch.fileExpiryMinutes ?? current.fileExpiryMinutes))),
    allowedFormats: Array.isArray(patch.allowedFormats) && patch.allowedFormats.length > 0
      ? patch.allowedFormats.map((f) => f.toLowerCase().replace(/^\./, '').trim()).filter(Boolean)
      : current.allowedFormats,
    qualitySetting: patch.qualitySetting === 'high' ? 'high' : patch.qualitySetting === 'standard' ? 'standard' : current.qualitySetting,
    updatedAt: new Date().toISOString(),
  };

  await db.execute(sql`
    UPDATE media_admin_config SET
      image_gen_enabled = ${next.imageGenEnabled},
      image_edit_enabled = ${next.imageEditEnabled},
      pdf_gen_enabled = ${next.pdfGenEnabled},
      zip_gen_enabled = ${next.zipGenEnabled},
      file_gen_enabled = ${next.fileGenEnabled},
      free_daily_limit = ${next.freeDailyLimit},
      free_monthly_limit = ${next.freeMonthlyLimit},
      registered_daily_limit = ${next.registeredDailyLimit},
      registered_monthly_limit = ${next.registeredMonthlyLimit},
      premium_daily_limit = ${next.premiumDailyLimit},
      premium_monthly_limit = ${next.premiumMonthlyLimit},
      max_upload_mb = ${next.maxUploadMb},
      allowed_formats_json = ${JSON.stringify(next.allowedFormats)},
      quality_setting = ${next.qualitySetting},
      file_expiry_minutes = ${next.fileExpiryMinutes},
      auto_cleanup_enabled = ${next.autoCleanupEnabled},
      updated_at = now()
    WHERE key = 'default'
  `);
  return next;
}

export interface ImageQuotaStatus {
  tier: 'free' | 'registered' | 'premium' | 'coupon';
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  imageGenEnabled: boolean;
  imageEditEnabled: boolean;
  pdfGenEnabled: boolean;
  zipGenEnabled: boolean;
  fileGenEnabled: boolean;
  maxUploadMb: number;
  allowedFormats: string[];
  qualitySetting: 'standard' | 'high';
  fileExpiryMinutes: number;
  activeCoupon: {
    id: number;
    code: string;
    label: string;
    dailyLimit: number;
    monthlyLimit: number;
    expiresAt: string | null;
  } | null;
}

export async function getUserImageQuota(params: {
  profileKey: string;
  userId?: number | null;
  userRole?: string | null;
  isPremium?: boolean;
}): Promise<ImageQuotaStatus> {
  await ensureExtendedSchema();
  const cfg = await getMediaAdminConfig();
  const now = new Date();
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [dailyRows, monthlyRows, couponRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(imageGenerationLogs)
      .where(
        and(
          eq(imageGenerationLogs.profileKey, params.profileKey),
          eq(imageGenerationLogs.status, 'ok'),
          gte(imageGenerationLogs.createdAt, dayStart),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(imageGenerationLogs)
      .where(
        and(
          eq(imageGenerationLogs.profileKey, params.profileKey),
          eq(imageGenerationLogs.status, 'ok'),
          gte(imageGenerationLogs.createdAt, monthStart),
        ),
      ),
    db
      .select({
        couponId: imageCoupons.id,
        code: imageCoupons.code,
        label: imageCoupons.label,
        dailyLimit: imageCoupons.dailyLimit,
        monthlyLimit: imageCoupons.monthlyLimit,
        couponActive: imageCoupons.isActive,
        redemptionExpiresAt: imageCouponRedemptions.expiresAt,
        couponExpiresAt: imageCoupons.expiresAt,
      })
      .from(imageCouponRedemptions)
      .innerJoin(imageCoupons, eq(imageCouponRedemptions.couponId, imageCoupons.id))
      .where(eq(imageCouponRedemptions.profileKey, params.profileKey))
      .orderBy(desc(imageCouponRedemptions.redeemedAt))
      .limit(5),
  ]);

  const activeCouponRow = couponRows.find((r) => {
    if (!r.couponActive) return false;
    if (r.redemptionExpiresAt && r.redemptionExpiresAt.getTime() < now.getTime()) return false;
    if (r.couponExpiresAt && r.couponExpiresAt.getTime() < now.getTime()) return false;
    return true;
  });

  const isAdmin = params.userRole === 'admin' || params.userRole === 'super_admin';
  const isRegistered = Boolean(params.userId);
  const baseTier: 'free' | 'registered' | 'premium' =
    isAdmin || params.isPremium ? 'premium' : isRegistered ? 'registered' : 'free';

  let dailyLimit =
    baseTier === 'premium'
      ? cfg.premiumDailyLimit
      : baseTier === 'registered'
        ? cfg.registeredDailyLimit
        : cfg.freeDailyLimit;
  let monthlyLimit =
    baseTier === 'premium'
      ? cfg.premiumMonthlyLimit
      : baseTier === 'registered'
        ? cfg.registeredMonthlyLimit
        : cfg.freeMonthlyLimit;

  let tier: 'free' | 'registered' | 'premium' | 'coupon' = baseTier;
  let activeCoupon: ImageQuotaStatus['activeCoupon'] = null;
  if (activeCouponRow) {
    dailyLimit = Math.max(dailyLimit, activeCouponRow.dailyLimit);
    monthlyLimit = Math.max(monthlyLimit, activeCouponRow.monthlyLimit);
    tier = 'coupon';
    activeCoupon = {
      id: activeCouponRow.couponId,
      code: activeCouponRow.code,
      label: activeCouponRow.label,
      dailyLimit: activeCouponRow.dailyLimit,
      monthlyLimit: activeCouponRow.monthlyLimit,
      expiresAt: activeCouponRow.redemptionExpiresAt
        ? activeCouponRow.redemptionExpiresAt.toISOString()
        : activeCouponRow.couponExpiresAt
          ? activeCouponRow.couponExpiresAt.toISOString()
          : null,
    };
  }

  const dailyUsed = Number(dailyRows[0]?.count ?? 0);
  const monthlyUsed = Number(monthlyRows[0]?.count ?? 0);

  return {
    tier,
    dailyLimit,
    dailyUsed,
    dailyRemaining: Math.max(0, dailyLimit - dailyUsed),
    monthlyLimit,
    monthlyUsed,
    monthlyRemaining: Math.max(0, monthlyLimit - monthlyUsed),
    imageGenEnabled: cfg.imageGenEnabled,
    imageEditEnabled: cfg.imageEditEnabled,
    pdfGenEnabled: cfg.pdfGenEnabled,
    zipGenEnabled: cfg.zipGenEnabled,
    fileGenEnabled: cfg.fileGenEnabled,
    maxUploadMb: cfg.maxUploadMb,
    allowedFormats: cfg.allowedFormats,
    qualitySetting: cfg.qualitySetting,
    fileExpiryMinutes: cfg.fileExpiryMinutes,
    activeCoupon,
  };
}

export async function redeemImageCoupon(params: {
  code: string;
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
}): Promise<{ ok: boolean; message: string; quota?: ImageQuotaStatus }> {
  await ensureExtendedSchema();
  const normalized = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!normalized || normalized.length < 3) {
    return { ok: false, message: 'Enter a valid image coupon code.' };
  }
  const [coupon] = await db
    .select()
    .from(imageCoupons)
    .where(eq(imageCoupons.code, normalized))
    .limit(1);
  if (!coupon || !coupon.isActive) {
    return { ok: false, message: 'Invalid or inactive coupon code.' };
  }
  const now = new Date();
  if (coupon.expiresAt && coupon.expiresAt.getTime() < now.getTime()) {
    return { ok: false, message: 'This coupon has expired.' };
  }
  if (coupon.usedCount >= coupon.maxRedemptions) {
    return { ok: false, message: 'This coupon has reached its maximum redemptions.' };
  }
  const existingForUser = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(imageCouponRedemptions)
    .where(
      and(
        eq(imageCouponRedemptions.couponId, coupon.id),
        eq(imageCouponRedemptions.profileKey, params.profileKey),
      ),
    );
  if (Number(existingForUser[0]?.count ?? 0) >= coupon.perUserLimit) {
    return { ok: false, message: 'You have already redeemed this coupon.' };
  }

  const redemptionExpiry = coupon.expiresAt
    ? coupon.expiresAt
    : new Date(now.getTime() + Math.max(1, coupon.validityDays) * 24 * 60 * 60 * 1000);

  await db.insert(imageCouponRedemptions).values({
    couponId: coupon.id,
    profileKey: params.profileKey,
    userId: params.userId ?? null,
    guestSessionId: params.guestSessionId ?? null,
    expiresAt: redemptionExpiry,
  });
  await db
    .update(imageCoupons)
    .set({ usedCount: sql`${imageCoupons.usedCount} + 1`, updatedAt: now })
    .where(eq(imageCoupons.id, coupon.id));

  const quota = await getUserImageQuota({
    profileKey: params.profileKey,
    userId: params.userId ?? null,
  });
  return {
    ok: true,
    message: `Coupon ${coupon.code} applied! New limit: ${quota.dailyLimit}/day, ${quota.monthlyLimit}/month.`,
    quota,
  };
}

export interface StoredFileCardDto {
  id: string;
  filename: string;
  format: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  pageCount?: number | null;
  fileCount?: number | null;
  downloadUrl: string;
  previewUrl?: string | null;
  expiresAt: string;
  metadata?: Record<string, unknown>;
}

export async function saveGeneratedTempFile(params: {
  profileKey: string;
  userId?: number | null;
  guestSessionId?: string | null;
  conversationId?: string | null;
  filename: string;
  mimeType: string;
  format: string;
  category:
    | 'pdf'
    | 'zip'
    | 'image_gen'
    | 'image_edit'
    | 'upload'
    | 'doc'
    | 'csv'
    | 'xlsx'
    | 'txt'
    | 'html'
    | 'json';
  buffer: Buffer;
  pageCount?: number | null;
  fileCount?: number | null;
  metadata?: Record<string, unknown>;
}): Promise<StoredFileCardDto> {
  await ensureExtendedSchema();
  ensureTempDir();
  const cfg = await getMediaAdminConfig();
  const id = crypto.randomUUID();
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashDownloadToken(rawToken);
  const safeName = sanitizeFilename(params.filename, params.format.toLowerCase());
  const diskFilename = `${id}_${safeName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const fullPath = safeResolveTempPath(diskFilename);

  fs.writeFileSync(fullPath, params.buffer);
  const expiresAt = new Date(Date.now() + Math.max(5, cfg.fileExpiryMinutes) * 60_000);

  await db.insert(generatedTempFiles).values({
    id,
    tokenHash,
    profileKey: params.profileKey,
    userId: params.userId ?? null,
    guestSessionId: params.guestSessionId ?? null,
    conversationId: params.conversationId ?? null,
    filename: safeName,
    mimeType: params.mimeType,
    format: params.format.toUpperCase(),
    category: params.category,
    sizeBytes: params.buffer.length,
    pageCount: params.pageCount ?? null,
    fileCount: params.fileCount ?? null,
    storagePath: diskFilename,
    metadataJson: JSON.stringify(params.metadata || {}),
    status: 'active',
    expiresAt,
  });

  const canPreview =
    params.mimeType === 'application/pdf' ||
    params.mimeType.startsWith('image/') ||
    params.mimeType === 'text/plain' ||
    params.mimeType === 'text/html';

  return {
    id,
    filename: safeName,
    format: params.format.toUpperCase(),
    mimeType: params.mimeType,
    category: params.category,
    sizeBytes: params.buffer.length,
    pageCount: params.pageCount ?? null,
    fileCount: params.fileCount ?? null,
    downloadUrl: `/api/files/${encodeURIComponent(id)}/download?token=${encodeURIComponent(rawToken)}`,
    previewUrl: canPreview
      ? `/api/files/${encodeURIComponent(id)}/preview?token=${encodeURIComponent(rawToken)}`
      : null,
    expiresAt: expiresAt.toISOString(),
    metadata: params.metadata,
  };
}

export async function markConversationLeft(params: {
  profileKey: string;
  conversationId?: string | null;
}): Promise<number> {
  await ensureExtendedSchema();
  const cfg = await getMediaAdminConfig();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + Math.max(5, cfg.fileExpiryMinutes) * 60_000);
  const res = await db
    .update(generatedTempFiles)
    .set({
      leftConversationAt: now,
      expiresAt,
    })
    .where(
      and(
        eq(generatedTempFiles.profileKey, params.profileKey),
        eq(generatedTempFiles.status, 'active'),
        params.conversationId ? eq(generatedTempFiles.conversationId, params.conversationId) : sql`true`,
      ),
    )
    .returning({ id: generatedTempFiles.id });
  return res.length;
}

export async function runMediaCleanupNow(options?: { forceDeleteAllExpired?: boolean }): Promise<{
  deletedFiles: number;
  freedBytes: number;
}> {
  await ensureExtendedSchema();
  const now = new Date();
  const expiredRows = await db
    .select()
    .from(generatedTempFiles)
    .where(
      and(
        eq(generatedTempFiles.status, 'active'),
        options?.forceDeleteAllExpired ? sql`true` : lt(generatedTempFiles.expiresAt, now),
      ),
    );

  let deletedFiles = 0;
  let freedBytes = 0;
  for (const row of expiredRows) {
    try {
      const fullPath = safeResolveTempPath(row.storagePath);
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        fs.unlinkSync(fullPath);
        freedBytes += stat.size;
      }
    } catch {
      // file already gone from disk
    }
    await db
      .update(generatedTempFiles)
      .set({ status: 'deleted', deletedAt: now })
      .where(eq(generatedTempFiles.id, row.id));
    deletedFiles += 1;
  }

  // Sweep orphaned files older than 2 hours inside .tmp_generated
  try {
    ensureTempDir();
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const entry of fs.readdirSync(TEMP_ROOT)) {
      const full = path.resolve(TEMP_ROOT, entry);
      if (!full.startsWith(TEMP_ROOT + path.sep)) continue;
      const st = fs.statSync(full);
      if (st.isFile() && st.mtimeMs < cutoff) {
        fs.unlinkSync(full);
        freedBytes += st.size;
      }
    }
  } catch {
    // ignore sweep error
  }

  // Purge old deleted metadata rows after 24 hours (keeps DB tiny, never touches user accounts)
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await db
    .delete(generatedTempFiles)
    .where(and(eq(generatedTempFiles.status, 'deleted'), lt(generatedTempFiles.deletedAt, dayAgo)));

  return { deletedFiles, freedBytes };
}

let cleanupIntervalHandle: NodeJS.Timeout | null = null;
export function startMediaCleanupScheduler() {
  if (cleanupIntervalHandle) return;
  cleanupIntervalHandle = setInterval(async () => {
    try {
      const cfg = await getMediaAdminConfig();
      if (!cfg.autoCleanupEnabled) return;
      await runMediaCleanupNow();
    } catch {
      // avoid unhandled interval rejection
    }
  }, 2 * 60 * 1000); // checks every 2 minutes for strict 30-min cleanup
  cleanupIntervalHandle.unref();
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function discoverPdfChromium(): string | undefined {
  const candidates = [
    process.env['CHROMIUM_EXECUTABLE_PATH'],
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium-1247/chrome-linux64/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter((c): c is string => Boolean(c));
  return candidates.find((p) => fs.existsSync(p));
}

export interface PdfSectionInput {
  heading?: string;
  body?: string;
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  callout?: string;
}

export async function generateStyledPdfBuffer(input: {
  title: string;
  subtitle?: string;
  author?: string;
  sections: PdfSectionInput[];
  footerNote?: string;
}): Promise<{ buffer: Buffer; pageCount: number }> {
  const createdDate = new Date().toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const sectionsHtml = input.sections
    .map((sec) => {
      const parts: string[] = [];
      if (sec.heading) {
        parts.push(`<h2>${escapeHtml(sec.heading)}</h2>`);
      }
      if (sec.body) {
        const paragraphs = sec.body
          .split(/\n{2,}/)
          .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
          .join('');
        parts.push(paragraphs);
      }
      if (sec.callout) {
        parts.push(`<div class="callout">${escapeHtml(sec.callout).replace(/\n/g, '<br/>')}</div>`);
      }
      if (sec.bullets && sec.bullets.length > 0) {
        parts.push(
          `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`,
        );
      }
      if (sec.table && sec.table.headers.length > 0) {
        const ths = sec.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
        const trs = sec.table.rows
          .map(
            (r) =>
              `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
          )
          .join('');
        parts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
      }
      return `<section class="card">${parts.join('\n')}</section>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="ml">
<head>
  <meta charset="UTF-8" />
  <style>
    @page {
      size: A4;
      margin: 18mm 14mm 18mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans Malayalam", "Noto Serif Malayalam", "DejaVu Sans", Arial, sans-serif;
      color: #18181b;
      line-height: 1.6;
      font-size: 11pt;
      margin: 0;
      padding: 0;
    }
    .hero {
      background: linear-gradient(135deg, #0f172a 0%, #3b0a1c 100%);
      color: #ffffff;
      padding: 20px 24px;
      border-radius: 12px;
      margin-bottom: 18px;
    }
    .hero h1 {
      margin: 0 0 6px 0;
      font-size: 20pt;
      font-weight: 700;
      line-height: 1.3;
    }
    .hero .sub {
      color: #fecdd3;
      font-size: 10.5pt;
      margin: 0;
    }
    .meta {
      display: flex;
      justify-content: space-between;
      font-size: 8.5pt;
      color: #e4e4e7;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid rgba(255,255,255,0.2);
    }
    .card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 14px;
      page-break-inside: avoid;
    }
    h2 {
      margin: 0 0 8px 0;
      font-size: 13pt;
      color: #9f1239;
      border-bottom: 1.5px solid #ffe4e6;
      padding-bottom: 4px;
    }
    p { margin: 0 0 8px 0; }
    ul { margin: 6px 0 8px 18px; padding: 0; }
    li { margin-bottom: 4px; }
    .callout {
      background: #fff1f2;
      border-left: 4px solid #e11d48;
      padding: 10px 12px;
      border-radius: 6px;
      margin: 10px 0;
      font-size: 10pt;
      color: #881337;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      font-size: 9.5pt;
    }
    th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 7px 9px;
      border: 1px solid #1e293b;
    }
    td {
      padding: 6px 9px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <div class="hero">
    <h1>${escapeHtml(input.title)}</h1>
    ${input.subtitle ? `<p class="sub">${escapeHtml(input.subtitle)}</p>` : ''}
    <div class="meta">
      <span>Prepared by ${escapeHtml(input.author || 'FARZANA AI')}</span>
      <span>${escapeHtml(createdDate)}</span>
    </div>
  </div>
  ${sectionsHtml}
</body>
</html>`;

  const executablePath = discoverPdfChromium();
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="width:100%;font-size:8px;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;font-family:sans-serif;">
        <span>${escapeHtml(input.footerNote || input.title)}</span>
        <span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span>
      </div>`,
      margin: { top: '14mm', bottom: '18mm', left: '12mm', right: '12mm' },
    });
    const buf = Buffer.from(pdfBuffer);
    const pdfStr = buf.toString('latin1');
    const pageMatches = pdfStr.match(/\/Type\s*\/Page[^s]/g);
    const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);
    return { buffer: buf, pageCount };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

export function buildDocxBuffer(input: {
  title: string;
  paragraphs: string[];
}): Buffer {
  const escXml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const pXml = [
    `<w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="34"/><w:color w:val="9F1239"/></w:rPr><w:t xml:space="preserve">${escXml(input.title)}</w:t></w:r></w:p>`,
    ...input.paragraphs.map(
      (line) =>
        `<w:p><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${escXml(line)}</w:t></w:r></w:p>`,
    ),
  ].join('');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${pXml}<w:sectPr/></w:body>
</w:document>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rels },
    { name: 'word/document.xml', content: documentXml },
  ];
  return buildZipArchive(entries);
}

export function buildSpreadsheetBuffer(input: {
  sheetName?: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null>>;
  format: 'xlsx' | 'csv';
}): Buffer {
  const aoa = [input.headers, ...input.rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (input.format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from('\ufeff' + csv, 'utf8');
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, (input.sheetName || 'Sheet1').slice(0, 31));
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

export function buildZipFromFiles(files: Array<{ name: string; content: string; isBase64?: boolean }>): {
  buffer: Buffer;
  fileCount: number;
  entries: Array<{ name: string; sizeBytes: number }>;
} {
  const sanitizedEntries: ZipEntry[] = [];
  const meta: Array<{ name: string; sizeBytes: number }> = [];
  for (const f of files.slice(0, 40)) {
    const safeRel = f.name
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\.\//g, '')
      .slice(0, 120) || `file_${sanitizedEntries.length + 1}.txt`;
    const buf = f.isBase64 ? Buffer.from(f.content, 'base64') : Buffer.from(f.content, 'utf8');
    sanitizedEntries.push({ name: safeRel, content: buf });
    meta.push({ name: safeRel, sizeBytes: buf.length });
  }
  return {
    buffer: buildZipArchive(sanitizedEntries),
    fileCount: sanitizedEntries.length,
    entries: meta,
  };
}

let cachedGenAi: GoogleGenAI | null = null;
function getServerGenAi(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedGenAi) {
    cachedGenAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGenAi;
}

export async function generateOrEditImageWithGemini(params: {
  mode: 'generate' | 'edit';
  prompt: string;
  aspectRatio?: string;
  sourceImageBase64?: string | null;
  sourceMimeType?: string | null;
  preserveIdentity?: boolean;
  qualitySetting: 'standard' | 'high';
}): Promise<{ buffer: Buffer; mimeType: string; format: string; modelUsed: string; note?: string }> {
  const ai = getServerGenAi();
  const modelUsed =
    params.qualitySetting === 'high' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';

  const finalPrompt =
    params.mode === 'edit' && params.preserveIdentity !== false
      ? `${params.prompt.trim()}\n\nIMPORTANT: Strictly preserve the original person's facial identity, face structure, skin tone, eyes, hair identity, and natural features from the uploaded photo unless an artistic style transformation is explicitly requested.`
      : params.prompt.trim();

  const input =
    params.mode === 'edit' && params.sourceImageBase64
      ? [
          {
            type: 'image' as const,
            data: params.sourceImageBase64,
            mime_type: params.sourceMimeType || 'image/jpeg',
          },
          {
            type: 'text' as const,
            text: finalPrompt,
          },
        ]
      : finalPrompt;

  const allowedRatios = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9']);
  const aspectRatio = params.aspectRatio && allowedRatios.has(params.aspectRatio) ? params.aspectRatio : '1:1';

  const interaction = await ai.interactions.create({
    model: modelUsed,
    input,
    response_format: {
      type: 'image',
      aspect_ratio: aspectRatio,
      ...(modelUsed === 'gemini-nano-banana-3' ? { image_size: '1K' as const } : {}),
    },
    store: false,
  });

  const img = interaction.output_image;
  if (!img?.data) {
    // Check steps for any model_output image block
    let foundData: string | undefined;
    let foundMime: string | undefined;
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'image' && block.data) {
            foundData = block.data;
            foundMime = block.mime_type || 'image/png';
            break;
          }
        }
      }
      if (foundData) break;
    }
    if (!foundData) {
      throw new Error('The image model did not return an image. Please refine your prompt and try again.');
    }
    const mimeType = foundMime || 'image/png';
    const format = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    return {
      buffer: Buffer.from(foundData, 'base64'),
      mimeType,
      format,
      modelUsed,
      note: interaction.output_text || undefined,
    };
  }

  const mimeType = img.mime_type || 'image/png';
  const format = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
  return {
    buffer: Buffer.from(img.data, 'base64'),
    mimeType,
    format,
    modelUsed,
    note: interaction.output_text || undefined,
  };
}
