import crypto from 'node:crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env['ADMIN_SESSION_SECRET'];
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function normalizeEmail(raw: string): string {
  // Normalize Cyrillic 'е' (U+0435) homoglyph so admin login handles typed/copied variants cleanly.
  return raw
    .trim()
    .toLowerCase()
    .replace(/\u0435/g, 'e');
}

export function getAllowedAdminEmail(): string {
  return normalizeEmail(process.env['ADMIN_EMAIL'] || 'anee8086876273@gmail.com');
}

export function hashIpPrivacySafe(ip: string | undefined): string {
  if (!ip) return 'unknown';
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(ip)
    .digest('hex')
    .slice(0, 20);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against dummy to keep constant work
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export type AdminRole = 'super_admin' | 'admin';

export interface AdminTokenPayload {
  email: string;
  role: AdminRole;
  iat: number;
  exp: number;
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return timingSafeStringEqual(normalizeEmail(email), getAllowedAdminEmail());
}

export function signAdminToken(email: string, role?: AdminRole): string {
  const normalized = normalizeEmail(email);
  const resolvedRole: AdminRole =
    role || (isSuperAdminEmail(normalized) ? 'super_admin' : 'admin');
  const now = Math.floor(Date.now() / 1000);
  const payload: AdminTokenPayload = {
    email: normalized,
    role: resolvedRole,
    iat: now,
    exp: now + 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (payload.role !== 'admin' && payload.role !== 'super_admin') return null;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getFieldEncryptionKey(): Buffer {
  const configured =
    process.env['USER_SECRET_ENC_KEY'] ||
    process.env['ADMIN_SESSION_SECRET'] ||
    EPHEMERAL_SECRET;
  return crypto.createHash('sha256').update(configured).digest();
}

export function encryptSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getFieldEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getFieldEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
