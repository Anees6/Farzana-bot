import fs from 'node:fs';
import { Router, type Response } from 'express';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { ensureExtendedSchema } from '../db/admin-extensions.ts';
import {
  generatedTempFiles,
  imageCouponRedemptions,
  imageCoupons,
  imageGenerationLogs,
  users,
} from '../db/schema.ts';
import {
  createRateLimiter,
  optionalAuth,
  requireAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  buildDocxBuffer,
  buildSpreadsheetBuffer,
  buildZipFromFiles,
  generateOrEditImageWithGemini,
  generateStyledPdfBuffer,
  getMediaAdminConfig,
  getUserImageQuota,
  hashDownloadToken,
  markConversationLeft,
  redeemImageCoupon,
  runMediaCleanupNow,
  safeResolveTempPath,
  saveGeneratedTempFile,
  updateMediaAdminConfig,
} from '../lib/media-file-service.ts';

const mediaRouter = Router();
const inFlightImageProfiles = new Set<string>();

const imageGenLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 12,
  keyPrefix: 'media_img',
});
const fileGenLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 25,
  keyPrefix: 'media_file',
});

async function resolveOwnerFromReq(req: AuthRequest): Promise<{
  profileKey: string;
  userId: number | null;
  userRole: string | null;
  guestSessionId: string | null;
  isPremium: boolean;
}> {
  if (req.user?.uid) {
    const [u] = await db
      .select({ id: users.id, role: users.role, isBlocked: users.isBlocked })
      .from(users)
      .where(eq(users.uid, req.user.uid))
      .limit(1);
    if (u) {
      return {
        profileKey: `user:${u.id}`,
        userId: u.id,
        userRole: u.role,
        guestSessionId: null,
        isPremium: u.role === 'admin' || u.role === 'super_admin',
      };
    }
  }
  const rawGuest =
    (typeof req.headers['x-guest-session-id'] === 'string' && req.headers['x-guest-session-id']) ||
    (typeof req.body?.guestSessionId === 'string' && req.body.guestSessionId) ||
    (typeof req.query?.guestSessionId === 'string' && req.query.guestSessionId) ||
    '';
  const cleanGuest = rawGuest.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
  return {
    profileKey: `guest:${cleanGuest}`,
    userId: null,
    userRole: 'guest',
    guestSessionId: cleanGuest,
    isPremium: false,
  };
}

// ============================================================
// USER QUOTA & COUPON ENDPOINTS
// ============================================================

mediaRouter.get('/api/media/quota', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveOwnerFromReq(req);
    const quota = await getUserImageQuota(owner);
    res.json({ ok: true, quota });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load quota.' });
  }
});

mediaRouter.post('/api/media/redeem-coupon', optionalAuth, async (req: AuthRequest, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  if (!code.trim()) {
    res.status(400).json({ error: 'Please enter a coupon code.' });
    return;
  }
  try {
    const owner = await resolveOwnerFromReq(req);
    const result = await redeemImageCoupon({
      code,
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to redeem coupon.' });
  }
});

// ============================================================
// REAL FILE GENERATION (PDF, ZIP, DOCX, XLSX, CSV, TXT, HTML, JSON)
// ============================================================

const pdfSchema = z.object({
  title: z.string().min(1).max(160),
  subtitle: z.string().max(240).optional(),
  author: z.string().max(80).optional(),
  filename: z.string().max(120).optional(),
  footerNote: z.string().max(120).optional(),
  conversationId: z.string().max(100).optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().max(140).optional(),
        body: z.string().max(8000).optional(),
        bullets: z.array(z.string().max(500)).max(40).optional(),
        callout: z.string().max(1500).optional(),
        table: z
          .object({
            headers: z.array(z.string().max(120)).max(12),
            rows: z.array(z.array(z.string().max(400)).max(12)).max(100),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(30),
});

mediaRouter.post('/api/files/pdf', fileGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = pdfSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid PDF request payload.' });
    return;
  }
  try {
    const cfg = await getMediaAdminConfig();
    if (!cfg.pdfGenEnabled) {
      res.status(403).json({ error: 'PDF generation is currently disabled by administrator.' });
      return;
    }
    const owner = await resolveOwnerFromReq(req);
    const { buffer, pageCount } = await generateStyledPdfBuffer({
      title: parsed.data.title,
      subtitle: parsed.data.subtitle,
      author: parsed.data.author,
      sections: parsed.data.sections,
      footerNote: parsed.data.footerNote,
    });
    const file = await saveGeneratedTempFile({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
      conversationId: parsed.data.conversationId ?? null,
      filename: parsed.data.filename || parsed.data.title,
      mimeType: 'application/pdf',
      format: 'pdf',
      category: 'pdf',
      buffer,
      pageCount,
      metadata: {
        title: parsed.data.title,
        subtitle: parsed.data.subtitle || '',
      },
    });
    res.json({ ok: true, file });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDF generation failed.' });
  }
});

const zipSchema = z.object({
  filename: z.string().min(1).max(120),
  conversationId: z.string().max(100).optional(),
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(140),
        content: z.string().max(2_000_000),
        isBase64: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(40),
});

mediaRouter.post('/api/files/zip', fileGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = zipSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ZIP request payload.' });
    return;
  }
  try {
    const cfg = await getMediaAdminConfig();
    if (!cfg.zipGenEnabled) {
      res.status(403).json({ error: 'ZIP generation is currently disabled by administrator.' });
      return;
    }
    const owner = await resolveOwnerFromReq(req);
    const { buffer, fileCount, entries } = buildZipFromFiles(parsed.data.files);
    const file = await saveGeneratedTempFile({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
      conversationId: parsed.data.conversationId ?? null,
      filename: parsed.data.filename,
      mimeType: 'application/zip',
      format: 'zip',
      category: 'zip',
      buffer,
      fileCount,
      metadata: { entries },
    });
    res.json({ ok: true, file });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'ZIP generation failed.' });
  }
});

const smartFileSchema = z.object({
  format: z.enum(['txt', 'csv', 'xlsx', 'docx', 'json', 'html', 'pdf', 'zip']),
  filename: z.string().min(1).max(120),
  title: z.string().max(160).optional(),
  content: z.string().max(2_000_000).optional(),
  headers: z.array(z.string().max(120)).max(20).optional(),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).max(20)).max(500).optional(),
  files: z
    .array(z.object({ name: z.string().min(1).max(140), content: z.string().max(1_000_000), isBase64: z.boolean().optional() }))
    .max(40)
    .optional(),
  conversationId: z.string().max(100).optional(),
});

mediaRouter.post('/api/files/generate', fileGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = smartFileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid file generation request.' });
    return;
  }
  try {
    const cfg = await getMediaAdminConfig();
    const { format, filename, title, content, headers, rows, files, conversationId } = parsed.data;
    if (format === 'pdf' && !cfg.pdfGenEnabled) {
      res.status(403).json({ error: 'PDF generation is disabled by administrator.' });
      return;
    }
    if (format === 'zip' && !cfg.zipGenEnabled) {
      res.status(403).json({ error: 'ZIP generation is disabled by administrator.' });
      return;
    }
    if (!['pdf', 'zip'].includes(format) && !cfg.fileGenEnabled) {
      res.status(403).json({ error: 'File generation is disabled by administrator.' });
      return;
    }
    const owner = await resolveOwnerFromReq(req);

    if (format === 'pdf') {
      const { buffer, pageCount } = await generateStyledPdfBuffer({
        title: title || filename,
        sections: [
          {
            heading: title || 'Summary',
            body: content || '',
            ...(headers && headers.length > 0
              ? {
                  table: {
                    headers,
                    rows: (rows || []).map((r) => r.map((c) => String(c ?? ''))),
                  },
                }
              : {}),
          },
        ],
      });
      const file = await saveGeneratedTempFile({
        profileKey: owner.profileKey,
        userId: owner.userId,
        guestSessionId: owner.guestSessionId,
        conversationId: conversationId ?? null,
        filename,
        mimeType: 'application/pdf',
        format: 'pdf',
        category: 'pdf',
        buffer,
        pageCount,
      });
      res.json({ ok: true, file });
      return;
    }

    if (format === 'zip') {
      const list = files && files.length > 0 ? files : [{ name: 'notes.txt', content: content || '' }];
      const { buffer, fileCount, entries } = buildZipFromFiles(list);
      const file = await saveGeneratedTempFile({
        profileKey: owner.profileKey,
        userId: owner.userId,
        guestSessionId: owner.guestSessionId,
        conversationId: conversationId ?? null,
        filename,
        mimeType: 'application/zip',
        format: 'zip',
        category: 'zip',
        buffer,
        fileCount,
        metadata: { entries },
      });
      res.json({ ok: true, file });
      return;
    }

    let buffer: Buffer;
    let mimeType = 'text/plain; charset=utf-8';
    let category: 'doc' | 'csv' | 'xlsx' | 'txt' | 'html' | 'json' = 'txt';

    if (format === 'xlsx') {
      buffer = buildSpreadsheetBuffer({
        sheetName: title || 'Data',
        headers: headers || ['Column 1'],
        rows: rows || [[content || '']],
        format: 'xlsx',
      });
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      category = 'xlsx';
    } else if (format === 'csv') {
      buffer = buildSpreadsheetBuffer({
        headers: headers || ['Column 1'],
        rows: rows || [[content || '']],
        format: 'csv',
      });
      mimeType = 'text/csv; charset=utf-8';
      category = 'csv';
    } else if (format === 'docx') {
      buffer = buildDocxBuffer({
        title: title || filename,
        paragraphs: (content || '').split(/\n+/).filter(Boolean),
      });
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      category = 'doc';
    } else if (format === 'json') {
      buffer = Buffer.from(content || '{}', 'utf8');
      mimeType = 'application/json; charset=utf-8';
      category = 'json';
    } else if (format === 'html') {
      buffer = Buffer.from(content || '<!DOCTYPE html><html><body></body></html>', 'utf8');
      mimeType = 'text/html; charset=utf-8';
      category = 'html';
    } else {
      buffer = Buffer.from(content || '', 'utf8');
      mimeType = 'text/plain; charset=utf-8';
      category = 'txt';
    }

    const file = await saveGeneratedTempFile({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
      conversationId: conversationId ?? null,
      filename,
      mimeType,
      format,
      category,
      buffer,
    });
    res.json({ ok: true, file });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'File generation failed.' });
  }
});

// ============================================================
// SECURE TOKEN / OWNER DOWNLOAD & PREVIEW (HTTP 410 ON EXPIRY)
// ============================================================

async function serveStoredFile(req: AuthRequest, res: Response, asDownload: boolean) {
  await ensureExtendedSchema();
  const fileId = String(req.params.id || '').trim();
  const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (!fileId) {
    res.status(400).json({ error: 'Invalid file ID.' });
    return;
  }

  const [record] = await db
    .select()
    .from(generatedTempFiles)
    .where(eq(generatedTempFiles.id, fileId))
    .limit(1);

  if (!record) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const owner = await resolveOwnerFromReq(req);
  const tokenMatches = Boolean(rawToken && hashDownloadToken(rawToken) === record.tokenHash);
  const ownerMatches = record.profileKey === owner.profileKey || owner.userRole === 'admin' || owner.userRole === 'super_admin';
  if (!tokenMatches && !ownerMatches) {
    res.status(403).json({ error: 'You do not have permission to access this file.' });
    return;
  }

  if (record.status !== 'active' || record.expiresAt.getTime() < Date.now()) {
    res.status(410).json({
      error: 'This temporary file has expired and was automatically deleted for your privacy.',
    });
    return;
  }

  let fullPath: string;
  try {
    fullPath = safeResolveTempPath(record.storagePath);
  } catch {
    res.status(400).json({ error: 'Invalid storage reference.' });
    return;
  }
  if (!fs.existsSync(fullPath)) {
    res.status(410).json({ error: 'This temporary file is no longer available.' });
    return;
  }

  const asciiFallback =
    record.filename
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;\r\n]/g, '_')
      .replace(/_+/g, '_')
      .trim() || `download.${record.format.toLowerCase() || 'bin'}`;
  const utf8Encoded = encodeURIComponent(record.filename).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${asDownload ? 'attachment' : 'inline'}; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
  );
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  fs.createReadStream(fullPath).pipe(res);
}

mediaRouter.get('/api/files/:id/download', optionalAuth, async (req: AuthRequest, res: Response) => {
  await serveStoredFile(req, res, true);
});

mediaRouter.get('/api/files/:id/preview', optionalAuth, async (req: AuthRequest, res: Response) => {
  await serveStoredFile(req, res, false);
});

mediaRouter.post('/api/files/conversation-left', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const owner = await resolveOwnerFromReq(req);
    const conversationId =
      typeof req.body?.conversationId === 'string' ? req.body.conversationId.slice(0, 100) : null;
    const marked = await markConversationLeft({
      profileKey: owner.profileKey,
      conversationId,
    });
    res.json({ ok: true, markedForCleanup: marked });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to mark files.' });
  }
});

// ============================================================
// IMAGE UPLOAD, GENERATION & EDITING (SERVER-SIDE QUOTA ENFORCED)
// ============================================================

mediaRouter.post('/api/images/upload', fileGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const cfg = await getMediaAdminConfig();
    if (!cfg.imageEditEnabled) {
      res.status(403).json({ error: 'Image upload & editing is currently disabled by administrator.' });
      return;
    }
    const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'uploaded_photo.jpg';
    const conversationId =
      typeof req.body?.conversationId === 'string' ? req.body.conversationId.slice(0, 100) : null;
    const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(rawDataUrl);
    if (!m) {
      res.status(400).json({ error: 'Invalid image data format. Upload PNG, JPG, or WEBP.' });
      return;
    }
    const mimeType = m[1].toLowerCase();
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    if (!cfg.allowedFormats.some((f) => f === ext || (ext === 'jpg' && f === 'jpeg'))) {
      res.status(400).json({
        error: `Unsupported image format. Allowed: ${cfg.allowedFormats.join(', ').toUpperCase()}.`,
      });
      return;
    }
    const buffer = Buffer.from(m[2], 'base64');
    const maxBytes = cfg.maxUploadMb * 1024 * 1024;
    if (buffer.length > maxBytes) {
      res.status(413).json({ error: `Image exceeds max upload size of ${cfg.maxUploadMb} MB.` });
      return;
    }
    const owner = await resolveOwnerFromReq(req);
    const file = await saveGeneratedTempFile({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
      conversationId,
      filename,
      mimeType,
      format: ext,
      category: 'upload',
      buffer,
    });
    res.json({ ok: true, file });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

async function handleImageGenerationOrEdit(
  req: AuthRequest,
  res: Response,
  mode: 'generate' | 'edit',
) {
  const owner = await resolveOwnerFromReq(req);
  if (inFlightImageProfiles.has(owner.profileKey)) {
    res.status(429).json({ error: 'Please wait for your current image request to finish.' });
    return;
  }
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length < 2) {
    res.status(400).json({ error: 'Please enter a clear image prompt or edit instruction.' });
    return;
  }
  const aspectRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '1:1';
  const preserveIdentity = req.body?.preserveIdentity !== false;
  const conversationId =
    typeof req.body?.conversationId === 'string' ? req.body.conversationId.slice(0, 100) : null;

  inFlightImageProfiles.add(owner.profileKey);
  try {
    const quota = await getUserImageQuota(owner);
    if (mode === 'generate' && !quota.imageGenEnabled) {
      res.status(403).json({ error: 'Image generation is currently disabled by administrator.' });
      return;
    }
    if (mode === 'edit' && !quota.imageEditEnabled) {
      res.status(403).json({ error: 'Image editing is currently disabled by administrator.' });
      return;
    }

    if (quota.dailyRemaining <= 0 || quota.monthlyRemaining <= 0) {
      await db.insert(imageGenerationLogs).values({
        profileKey: owner.profileKey,
        userId: owner.userId,
        membershipTier: quota.tier,
        couponId: quota.activeCoupon?.id ?? null,
        mode,
        prompt: prompt.slice(0, 400),
        modelUsed: quota.qualitySetting === 'high' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image',
        status: 'quota_blocked',
        errorMessage: quota.dailyRemaining <= 0 ? 'Daily limit reached' : 'Monthly limit reached',
      });
      res.status(429).json({
        error:
          quota.dailyRemaining <= 0
            ? `Daily image limit reached (${quota.dailyUsed}/${quota.dailyLimit}). Redeem a coupon or try tomorrow.`
            : `Monthly image limit reached (${quota.monthlyUsed}/${quota.monthlyLimit}). Redeem a coupon to unlock more.`,
        quota,
      });
      return;
    }

    let sourceImageBase64: string | null = null;
    let sourceMimeType: string | null = null;
    if (mode === 'edit') {
      const sourceFileId = typeof req.body?.sourceFileId === 'string' ? req.body.sourceFileId.trim() : '';
      const rawDataUrl = typeof req.body?.sourceDataUrl === 'string' ? req.body.sourceDataUrl : '';
      if (sourceFileId) {
        const [src] = await db
          .select()
          .from(generatedTempFiles)
          .where(
            and(
              eq(generatedTempFiles.id, sourceFileId),
              eq(generatedTempFiles.profileKey, owner.profileKey),
              eq(generatedTempFiles.status, 'active'),
            ),
          )
          .limit(1);
        if (!src || src.expiresAt.getTime() < Date.now()) {
          res.status(410).json({ error: 'Uploaded source photo has expired. Please upload again.' });
          return;
        }
        const full = safeResolveTempPath(src.storagePath);
        sourceImageBase64 = fs.readFileSync(full).toString('base64');
        sourceMimeType = src.mimeType;
      } else if (rawDataUrl) {
        const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(rawDataUrl);
        if (!m) {
          res.status(400).json({ error: 'Invalid source photo format.' });
          return;
        }
        sourceMimeType = m[1].toLowerCase();
        sourceImageBase64 = m[2];
        const approxBytes = Math.ceil((sourceImageBase64.length * 3) / 4);
        if (approxBytes > quota.maxUploadMb * 1024 * 1024) {
          res.status(413).json({ error: `Source photo exceeds ${quota.maxUploadMb} MB limit.` });
          return;
        }
      } else {
        res.status(400).json({ error: 'Please upload or capture a photo to edit.' });
        return;
      }
    }

    const result = await generateOrEditImageWithGemini({
      mode,
      prompt,
      aspectRatio,
      sourceImageBase64,
      sourceMimeType,
      preserveIdentity,
      qualitySetting: quota.qualitySetting,
    });

    const slug = prompt.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32) || 'farzana_image';
    const file = await saveGeneratedTempFile({
      profileKey: owner.profileKey,
      userId: owner.userId,
      guestSessionId: owner.guestSessionId,
      conversationId,
      filename: `${mode === 'edit' ? 'edited' : 'ai'}_${slug}.${result.format}`,
      mimeType: result.mimeType,
      format: result.format,
      category: mode === 'edit' ? 'image_edit' : 'image_gen',
      buffer: result.buffer,
      metadata: {
        prompt: prompt.slice(0, 400),
        modelUsed: result.modelUsed,
        aspectRatio,
        note: result.note || '',
      },
    });

    await db.insert(imageGenerationLogs).values({
      profileKey: owner.profileKey,
      userId: owner.userId,
      membershipTier: quota.tier,
      couponId: quota.activeCoupon?.id ?? null,
      mode,
      prompt: prompt.slice(0, 400),
      modelUsed: result.modelUsed,
      status: 'ok',
      fileId: file.id,
    });

    const updatedQuota = await getUserImageQuota(owner);
    res.json({ ok: true, file, quota: updatedQuota, note: result.note || null });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Image request failed.';
    try {
      const q = await getUserImageQuota(owner);
      await db.insert(imageGenerationLogs).values({
        profileKey: owner.profileKey,
        userId: owner.userId,
        membershipTier: q.tier,
        couponId: q.activeCoupon?.id ?? null,
        mode,
        prompt: prompt.slice(0, 400),
        modelUsed: q.qualitySetting === 'high' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image',
        status: 'failed',
        errorMessage: msg.slice(0, 300),
      });
    } catch {
      // avoid masking original error
    }
    const isPaidKeyIssue = /RESOURCE_EXHAUSTED|429|PERMISSION_DENIED|403|billing|paid/i.test(msg);
    res.status(isPaidKeyIssue ? 402 : 500).json({
      error: isPaidKeyIssue
        ? 'Image generation requires a billing-enabled Gemini API key. Select a paid API key in AI Studio settings and retry.'
        : msg,
    });
  } finally {
    inFlightImageProfiles.delete(owner.profileKey);
  }
}

mediaRouter.post('/api/images/generate', imageGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  await handleImageGenerationOrEdit(req, res, 'generate');
});

mediaRouter.post('/api/images/edit', imageGenLimiter, optionalAuth, async (req: AuthRequest, res: Response) => {
  await handleImageGenerationOrEdit(req, res, 'edit');
});

// ============================================================
// ADMIN IMAGE & FILE MANAGEMENT ENDPOINTS
// ============================================================

mediaRouter.get('/api/admin/media/config', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const config = await getMediaAdminConfig();
    res.json({ ok: true, config });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load media config.' });
  }
});

const mediaConfigPatchSchema = z.object({
  imageGenEnabled: z.boolean().optional(),
  imageEditEnabled: z.boolean().optional(),
  pdfGenEnabled: z.boolean().optional(),
  zipGenEnabled: z.boolean().optional(),
  fileGenEnabled: z.boolean().optional(),
  freeDailyLimit: z.number().int().min(0).max(500).optional(),
  freeMonthlyLimit: z.number().int().min(0).max(5000).optional(),
  registeredDailyLimit: z.number().int().min(0).max(500).optional(),
  registeredMonthlyLimit: z.number().int().min(0).max(5000).optional(),
  premiumDailyLimit: z.number().int().min(0).max(1000).optional(),
  premiumMonthlyLimit: z.number().int().min(0).max(10000).optional(),
  maxUploadMb: z.number().int().min(1).max(25).optional(),
  allowedFormats: z.array(z.string().min(2).max(8)).min(1).max(10).optional(),
  qualitySetting: z.enum(['standard', 'high']).optional(),
  fileExpiryMinutes: z.number().int().min(5).max(240).optional(),
  autoCleanupEnabled: z.boolean().optional(),
});

mediaRouter.put('/api/admin/media/config', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = mediaConfigPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid media configuration.' });
    return;
  }
  try {
    const config = await updateMediaAdminConfig(parsed.data);
    res.json({ ok: true, config });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update media config.' });
  }
});

mediaRouter.get('/api/admin/media/stats', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    await ensureExtendedSchema();
    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setUTCHours(0, 0, 0, 0);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [
      totalsRows,
      activeFiles,
      recentLogs,
      coupons,
      redemptionCountRows,
      topUsersRows,
    ] = await Promise.all([
      db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE status = 'ok')::int AS total_generated,
          COUNT(*) FILTER (WHERE status = 'ok' AND created_at >= ${dayStart})::int AS daily_generated,
          COUNT(*) FILTER (WHERE status = 'ok' AND created_at >= ${monthStart})::int AS monthly_generated,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_count,
          COUNT(*) FILTER (WHERE status = 'quota_blocked')::int AS blocked_count
        FROM image_generation_logs
      `),
      db
        .select()
        .from(generatedTempFiles)
        .where(eq(generatedTempFiles.status, 'active'))
        .orderBy(desc(generatedTempFiles.createdAt))
        .limit(80),
      db
        .select()
        .from(imageGenerationLogs)
        .orderBy(desc(imageGenerationLogs.createdAt))
        .limit(60),
      db.select().from(imageCoupons).orderBy(desc(imageCoupons.createdAt)),
      db.select({ count: sql<number>`count(*)::int` }).from(imageCouponRedemptions),
      db.execute(sql`
        SELECT
          profile_key,
          membership_tier,
          COUNT(*) FILTER (WHERE status = 'ok')::int AS total_ok,
          COUNT(*) FILTER (WHERE status = 'ok' AND created_at >= ${dayStart})::int AS today_ok,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_cnt,
          MAX(created_at) AS last_at
        FROM image_generation_logs
        GROUP BY profile_key, membership_tier
        ORDER BY total_ok DESC
        LIMIT 30
      `),
    ]);

    const t = (totalsRows.rows[0] as Record<string, unknown> | undefined) ?? {};
    const totalStorageBytes = activeFiles.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);

    res.json({
      ok: true,
      stats: {
        totalGenerated: Number(t.total_generated ?? 0),
        dailyGenerated: Number(t.daily_generated ?? 0),
        monthlyGenerated: Number(t.monthly_generated ?? 0),
        failedCount: Number(t.failed_count ?? 0),
        quotaBlockedCount: Number(t.blocked_count ?? 0),
        activeTempFiles: activeFiles.length,
        totalStorageBytes,
        totalCouponRedemptions: Number(redemptionCountRows[0]?.count ?? 0),
      },
      activeFiles: activeFiles.map((f) => ({
        id: f.id,
        profileKey: f.profileKey,
        filename: f.filename,
        format: f.format,
        category: f.category,
        sizeBytes: f.sizeBytes,
        pageCount: f.pageCount,
        fileCount: f.fileCount,
        createdAt: f.createdAt.toISOString(),
        expiresAt: f.expiresAt.toISOString(),
      })),
      recentLogs: recentLogs.map((l) => ({
        id: l.id,
        profileKey: l.profileKey,
        membershipTier: l.membershipTier,
        mode: l.mode,
        prompt: l.prompt,
        modelUsed: l.modelUsed,
        status: l.status,
        errorMessage: l.errorMessage,
        createdAt: l.createdAt.toISOString(),
      })),
      userUsage: topUsersRows.rows.map((u) => {
        const r = u as Record<string, unknown>;
        return {
          profileKey: String(r.profile_key || ''),
          membershipTier: String(r.membership_tier || 'free'),
          totalOk: Number(r.total_ok ?? 0),
          todayOk: Number(r.today_ok ?? 0),
          failedCount: Number(r.failed_cnt ?? 0),
          lastAt: r.last_at ? new Date(String(r.last_at)).toISOString() : null,
        };
      }),
      coupons: coupons.map((c) => ({
        ...c,
        expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load media stats.' });
  }
});

const couponCreateSchema = z.object({
  code: z.string().trim().min(3).max(24).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  dailyLimit: z.number().int().min(1).max(500),
  monthlyLimit: z.number().int().min(1).max(5000),
  maxRedemptions: z.number().int().min(1).max(10000),
  perUserLimit: z.number().int().min(1).max(20).optional(),
  validityDays: z.number().int().min(1).max(365).optional(),
  expiresAt: z.string().nullable().optional(),
  note: z.string().max(180).nullable().optional(),
});

mediaRouter.post('/api/admin/media/coupons', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = couponCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon details.' });
    return;
  }
  try {
    await ensureExtendedSchema();
    const rawCode =
      parsed.data.code?.toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
      `IMG${Math.floor(1000 + Math.random() * 9000)}`;
    const exp = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
    const [created] = await db
      .insert(imageCoupons)
      .values({
        code: rawCode,
        label: parsed.data.label || 'Image Bonus',
        dailyLimit: parsed.data.dailyLimit,
        monthlyLimit: parsed.data.monthlyLimit,
        maxRedemptions: parsed.data.maxRedemptions,
        perUserLimit: parsed.data.perUserLimit ?? 1,
        validityDays: parsed.data.validityDays ?? 30,
        expiresAt: exp && !Number.isNaN(exp.getTime()) ? exp : null,
        note: parsed.data.note ?? null,
        isActive: true,
      })
      .returning();
    res.json({ ok: true, coupon: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create coupon.' });
  }
});

mediaRouter.patch('/api/admin/media/coupons/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body?.isActive === 'boolean') patch.isActive = req.body.isActive;
    if (typeof req.body?.dailyLimit === 'number') patch.dailyLimit = Math.max(1, Math.min(500, Math.round(req.body.dailyLimit)));
    if (typeof req.body?.monthlyLimit === 'number') patch.monthlyLimit = Math.max(1, Math.min(5000, Math.round(req.body.monthlyLimit)));
    if (typeof req.body?.maxRedemptions === 'number') patch.maxRedemptions = Math.max(1, Math.min(10000, Math.round(req.body.maxRedemptions)));
    if (typeof req.body?.label === 'string') patch.label = req.body.label.trim().slice(0, 60);
    if (req.body?.note !== undefined) patch.note = req.body.note ? String(req.body.note).slice(0, 180) : null;

    const [updated] = await db
      .update(imageCoupons)
      .set(patch)
      .where(eq(imageCoupons.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ ok: true, coupon: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update coupon.' });
  }
});

mediaRouter.delete('/api/admin/media/coupons/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }
  try {
    await db.delete(imageCoupons).where(eq(imageCoupons.id, id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete coupon.' });
  }
});

mediaRouter.post('/api/admin/media/cleanup', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const forceAll = Boolean(req.body?.forceAll);
    const result = await runMediaCleanupNow({ forceDeleteAllExpired: forceAll });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cleanup failed.' });
  }
});

mediaRouter.delete('/api/admin/media/files/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    const [row] = await db
      .select()
      .from(generatedTempFiles)
      .where(eq(generatedTempFiles.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    try {
      const fullPath = safeResolveTempPath(row.storagePath);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      // ignore disk errors
    }
    await db
      .update(generatedTempFiles)
      .set({ status: 'deleted', deletedAt: new Date() })
      .where(eq(generatedTempFiles.id, id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed.' });
  }
});

// Helper used internally for server-side Gemini Live tools
export {
  buildDocxBuffer,
  buildSpreadsheetBuffer,
  buildZipFromFiles,
  generateOrEditImageWithGemini,
  generateStyledPdfBuffer,
  getMediaAdminConfig,
  getUserImageQuota,
  saveGeneratedTempFile,
};

export default mediaRouter;
