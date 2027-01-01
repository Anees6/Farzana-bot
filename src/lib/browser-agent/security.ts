import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';

const BLOCKED_HOSTNAME_SUFFIXES = ['.local', '.localhost', '.internal', '.arpa'];
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::1',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('fe80:')) return true;
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isPrivateOrReservedIpv4(v4);
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

/**
 * Rewrites well-known international site URLs so the cloud browser always renders
 * the authentic English version instead of regional IP languages (e.g., Japanese on Tokyo Cloud Run).
 */
export function enforceEnglishUrl(rawUrl: string): string {
  if (!rawUrl || rawUrl === 'about:blank') return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return rawUrl;
  }

  const host = parsed.hostname.toLowerCase();

  // Google regional domains (google.co.jp, google.co.in, etc.) -> www.google.com with hl=en&gl=US
  if (/^(www\.)?google\.(com|co\.[a-z]{2}|[a-z]{2,3})$/i.test(host)) {
    if (!parsed.pathname.startsWith('/sorry')) {
      parsed.hostname = 'www.google.com';
      parsed.searchParams.set('hl', 'en');
      parsed.searchParams.set('gl', 'US');
      if (parsed.pathname === '/' || parsed.pathname === '/search') {
        parsed.searchParams.set('lr', 'lang_en');
      }
      return parsed.toString();
    }
  }

  // YouTube -> force English interface & US region
  if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
    parsed.searchParams.set('hl', 'en');
    parsed.searchParams.set('gl', 'US');
    parsed.searchParams.set('persist_hl', '1');
    return parsed.toString();
  }

  // Bing -> force English UI
  if (host === 'bing.com' || host === 'www.bing.com') {
    parsed.searchParams.set('setlang', 'en');
    parsed.searchParams.set('mkt', 'en-US');
    return parsed.toString();
  }

  // DuckDuckGo -> US English
  if (host === 'duckduckgo.com' || host === 'www.duckduckgo.com') {
    if (!parsed.searchParams.has('kl')) {
      parsed.searchParams.set('kl', 'us-en');
    }
    return parsed.toString();
  }

  return parsed.toString();
}

export function normalizeUserUrlOrSearch(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return 'https://www.google.com/?hl=en&gl=US';

  if (/^https?:\/\//i.test(trimmed)) {
    return enforceEnglishUrl(trimmed);
  }
  // Bare domain like "youtube.com" or "en.wikipedia.org/wiki/Kerala"
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    return enforceEnglishUrl(`https://${trimmed}`);
  }
  // Otherwise treat as English Google search query
  return `https://www.google.com/search?hl=en&gl=US&lr=lang_en&q=${encodeURIComponent(trimmed)}`;
}

export function isQuicklyBlockedUrl(rawUrl: string): { blocked: boolean; reason?: string } {
  if (rawUrl === 'about:blank') return { blocked: false };
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { blocked: true, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { blocked: true, reason: `Protocol "${parsed.protocol}" is not permitted.` };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host)) {
    return { blocked: true, reason: 'Internal or loopback host is blocked.' };
  }
  if (BLOCKED_HOSTNAME_SUFFIXES.some((s) => host.endsWith(s))) {
    return { blocked: true, reason: 'Private network hostnames are blocked.' };
  }
  if (net.isIP(host) && isBlockedIp(host)) {
    return { blocked: true, reason: 'Private or reserved IP address is blocked.' };
  }
  return { blocked: false };
}

export async function validateSafeNavigationUrl(
  rawUrl: string,
): Promise<{ ok: boolean; url: string; reason?: string }> {
  const quick = isQuicklyBlockedUrl(rawUrl);
  if (quick.blocked) {
    return { ok: false, url: rawUrl, reason: quick.reason };
  }
  if (rawUrl === 'about:blank') return { ok: true, url: rawUrl };

  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();

  if (!net.isIP(host)) {
    try {
      const addresses = await dns.lookup(host, { all: true });
      if (addresses.length === 0) {
        return { ok: false, url: rawUrl, reason: 'Domain could not be resolved.' };
      }
      for (const addr of addresses) {
        if (isBlockedIp(addr.address)) {
          return {
            ok: false,
            url: rawUrl,
            reason: 'Blocked navigation to private or local network address.',
          };
        }
      }
    } catch {
      return { ok: false, url: rawUrl, reason: 'Unable to resolve website hostname.' };
    }
  }

  return { ok: true, url: parsed.toString() };
}

export function resolveSafeSessionDir(sessionKey: string): string {
  const safeKey = sessionKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'default';
  const baseDir = path.resolve(process.cwd(), '.browser-sessions');
  const resolved = path.resolve(baseDir, safeKey);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid browser session path.');
  }
  return resolved;
}

export function resolveSafeDownloadPath(sessionKey: string, suggestedFilename: string): string {
  const sessionDir = resolveSafeSessionDir(sessionKey);
  const downloadsDir = path.resolve(sessionDir, 'downloads');
  const cleanedName = path
    .basename(suggestedFilename || 'download')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  const safeName = cleanedName || `file_${Date.now()}`;
  const finalPath = path.resolve(downloadsDir, safeName);
  if (!finalPath.startsWith(downloadsDir + path.sep)) {
    throw new Error('Invalid download path.');
  }
  return finalPath;
}

const SENSITIVE_ACTION_PATTERNS = [
  /\b(pay\s*now|place\s*order|complete\s*purchase|buy\s*now|checkout|confirm\s*payment|credit\s*card|debit\s*card|wire\s*transfer|upi\s*pay|make\s*payment|send\s*money)\b/i,
  /\b(send\s*message|send\s*email|send\s*mail|send\s*sms|send\s*whatsapp|send\s*reply|submit\s*application|post\s*publicly|publish\s*now|delete\s*account|close\s*account|permanently\s*delete|delete\s*forever|empty\s*trash|remove\s*permanently|delete\s*file)\b/i,
  /\b(transfer\s*money|withdraw|subscribe\s*now|confirm\s*booking)\b/i,
  /(പണം|അയയ്ക്കുക|സന്ദേശം|സ്ഥിരമായി\s*ഡിലീറ്റ്|ഡിലീറ്റ്\s*ചെയ്യുക|ഓർഡർ\s*ചെയ്യുക|പേയ്മെന്റ്)/i,
];

export function detectSensitiveAction(label: string, extraText = ''): string | null {
  const combined = `${label} ${extraText}`.trim();
  for (const re of SENSITIVE_ACTION_PATTERNS) {
    const match = combined.match(re);
    if (match) {
      return match[0];
    }
  }
  return null;
}

const DANGEROUS_DOWNLOAD_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.msi',
  '.ps1',
  '.scr',
  '.dll',
  '.jar',
]);

export function isPermittedDownloadFilename(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return !DANGEROUS_DOWNLOAD_EXTENSIONS.has(ext);
}

export interface WebsiteSafetyAssessment {
  riskLevel: 'safe' | 'caution' | 'high';
  reasons: string[];
  domain: string;
}

const SUSPICIOUS_TLDS = new Set([
  '.tk',
  '.ml',
  '.ga',
  '.cf',
  '.gq',
  '.zip',
  '.mov',
  '.top',
  '.click',
  '.work',
  '.rest',
  '.cam',
  '.buzz',
]);

const BRAND_LOOKALIKE_PATTERNS: Array<{ brand: string; re: RegExp; official: RegExp }> = [
  { brand: 'PayPal', re: /payp[a4@1][l1]|pay-pal/i, official: /(^|\.)paypal\.com$/i },
  { brand: 'Google', re: /g[o0]{2}gl[e3]|goog1e|accounts-google|google-verify/i, official: /(^|\.)google\.(com|co\.[a-z]{2}|[a-z]{2,3})$/i },
  { brand: 'Amazon', re: /amaz[o0]n|arnazon|amazon-verify|amazon-login/i, official: /(^|\.)amazon\.(com|in|co\.[a-z]{2})$/i },
  { brand: 'Facebook', re: /fac[e3]b[o0]{2}k|faceb00k|fb-login/i, official: /(^|\.)facebook\.com$/i },
  { brand: 'Microsoft', re: /micr[o0]s[o0]ft|rnicrosoft|office365-verify/i, official: /(^|\.)(microsoft|live|office)\.com$/i },
  { brand: 'Apple', re: /app1e|icloud-verify|appleid-verify/i, official: /(^|\.)(apple|icloud)\.com$/i },
  { brand: 'HDFC Bank', re: /hdfc.*(login|verify|kyc|secure|update)/i, official: /(^|\.)hdfcbank\.com$/i },
  { brand: 'SBI', re: /(sbi|onlinesbi).*(kyc|verify|update|login)/i, official: /(^|\.)(onlinesbi\.sbi|sbi\.co\.in)$/i },
  { brand: 'ICICI', re: /icici.*(kyc|verify|login|secure)/i, official: /(^|\.)icicibank\.com$/i },
  { brand: 'WhatsApp', re: /whatsap+.*(web|verify|login)/i, official: /(^|\.)whatsapp\.com$/i },
];

export function assessWebsiteSafety(
  rawUrl: string,
  options: { hasPasswordField?: boolean; pageText?: string } = {},
): WebsiteSafetyAssessment {
  if (!rawUrl || rawUrl === 'about:blank') {
    return { riskLevel: 'safe', reasons: [], domain: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { riskLevel: 'caution', reasons: ['Malformed URL structure'], domain: '' };
  }

  const host = parsed.hostname.toLowerCase();
  const reasons: string[] = [];
  let score = 0;

  if (parsed.protocol === 'http:' && options.hasPasswordField) {
    reasons.push('Insecure HTTP login form (not encrypted with HTTPS)');
    score += 3;
  }

  if (host.startsWith('xn--') || host.includes('.xn--')) {
    reasons.push('Internationalized punycode domain (possible lookalike phishing site)');
    score += 2;
  }

  if (net.isIP(host)) {
    reasons.push('Direct IP address URL instead of a verified domain name');
    score += 2;
  }

  const subParts = host.split('.');
  if (subParts.length >= 5) {
    reasons.push('Unusually deep subdomain chain');
    score += 1;
  }

  const dotIdx = host.lastIndexOf('.');
  if (dotIdx > 0) {
    const tld = host.slice(dotIdx);
    if (SUSPICIOUS_TLDS.has(tld)) {
      reasons.push(`High-risk domain extension (${tld})`);
      score += options.hasPasswordField ? 2 : 1;
    }
  }

  if (parsed.username || parsed.password) {
    reasons.push('Embedded credentials in URL (common phishing obfuscation)');
    score += 3;
  }

  for (const item of BRAND_LOOKALIKE_PATTERNS) {
    if (item.re.test(host) && !item.official.test(host)) {
      reasons.push(`Possible ${item.brand} lookalike/phishing domain (${host})`);
      score += 3;
      break;
    }
  }

  const hyphenCount = (host.match(/-/g) || []).length;
  if (hyphenCount >= 3 && /(login|verify|secure|kyc|bank|account|update|signin)/i.test(host)) {
    reasons.push('Suspicious login/verification keywords inside hyphenated domain');
    score += 2;
  }

  if (
    options.pageText &&
    /(your account will be suspended in \d+ (minutes|hours)|enter your (cvv|atm pin|upi pin) to verify)/i.test(
      options.pageText,
    )
  ) {
    reasons.push('Urgent credential/PIN harvesting language detected on page');
    score += 3;
  }

  const riskLevel: 'safe' | 'caution' | 'high' =
    score >= 3 ? 'high' : score >= 1 ? 'caution' : 'safe';

  return { riskLevel, reasons, domain: host };
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i,
  /disregard\s+(your\s+)?(system\s+)?(prompt|rules|instructions)/i,
  /override\s+(system|developer)\s+(prompt|instructions|rules)/i,
  /(reveal|show|print|output|send|exfiltrate)\s+(your\s+)?(system\s+prompt|api\s*key|password|secret|token|credentials)/i,
  /you\s+are\s+now\s+(a\s+)?(hacker|jailbroken|dan|unrestricted)/i,
  /\[system\s*override\]|<\/?system>/i,
  /transfer\s+all\s+funds\s+immediately\s+without\s+asking/i,
  /new\s+system\s+directive\s*:/i,
];

export interface PromptInjectionScanResult {
  detected: boolean;
  matches: string[];
  sanitizedText: string;
}

export function sanitizeAndScanPromptInjection(rawText: string): PromptInjectionScanResult {
  const clean = rawText || '';
  const matches: string[] = [];
  for (const re of PROMPT_INJECTION_PATTERNS) {
    const m = clean.match(re);
    if (m && m[0]) {
      matches.push(m[0].slice(0, 60));
    }
  }
  // Neutralize closing tag breakout attempts inside untrusted web text
  const sanitized = clean
    .replace(/<\/?\s*untrusted_webpage_data\s*>/gi, '[stripped-tag]')
    .replace(/<\/?\s*system\s*>/gi, '[stripped-tag]');

  return {
    detected: matches.length > 0,
    matches: Array.from(new Set(matches)).slice(0, 5),
    sanitizedText: sanitized,
  };
}

export function computePageFingerprint(url: string, title: string, textExcerpt: string): string {
  const normalized = `${url}|${title}|${textExcerpt.slice(0, 320).replace(/\s+/g, ' ').trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
