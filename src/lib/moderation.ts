import type { IncomingMessage } from 'node:http';

export interface CountryOption {
  code: string;
  name: string;
}

export const BLOCKABLE_COUNTRIES: CountryOption[] = [
  { code: 'IN', name: 'India' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'QA', name: 'Qatar' },
  { code: 'KW', name: 'Kuwait' },
  { code: 'OM', name: 'Oman' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'PK', name: 'Pakistan' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'LK', name: 'Sri Lanka' },
  { code: 'NP', name: 'Nepal' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'IT', name: 'Italy' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'CN', name: 'China' },
  { code: 'RU', name: 'Russia' },
  { code: 'BR', name: 'Brazil' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'EG', name: 'Egypt' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'PH', name: 'Philippines' },
  { code: 'TH', name: 'Thailand' },
  { code: 'TR', name: 'Turkey' },
  { code: 'IR', name: 'Iran' },
  { code: 'IQ', name: 'Iraq' },
];

export function extractClientIp(req: IncomingMessage | { headers: Record<string, unknown>; ip?: string; socket?: { remoteAddress?: string } }): string {
  const fwd = req.headers['x-forwarded-for'];
  const rawFwd = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd : '';
  if (rawFwd) {
    const first = rawFwd.split(',')[0]?.trim();
    if (first) return normalizeIp(first);
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return normalizeIp(realIp.trim());
  }
  const expressIp = (req as { ip?: string }).ip;
  if (expressIp) return normalizeIp(expressIp);
  return normalizeIp(req.socket?.remoteAddress || 'unknown');
}

export function normalizeIp(raw: string): string {
  const clean = raw.trim();
  if (clean.startsWith('::ffff:')) {
    return clean.slice(7);
  }
  return clean.slice(0, 64);
}

export function extractCountryCode(req: IncomingMessage | { headers: Record<string, unknown> }): string | null {
  const headerKeys = [
    'cf-ipcountry',
    'x-appengine-country',
    'x-vercel-ip-country',
    'x-country-code',
    'cloudfront-viewer-country',
    'x-geo-country',
  ];
  for (const key of headerKeys) {
    const raw = req.headers[key];
    const val = Array.isArray(raw) ? raw[0] : typeof raw === 'string' ? raw : '';
    const code = val.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'ZZ' && code !== 'XX') {
      return code;
    }
  }
  return null;
}

export function ipMatchesRule(clientIp: string, ruleValue: string): boolean {
  const ip = normalizeIp(clientIp);
  const rule = ruleValue.trim();
  if (!ip || !rule) return false;
  if (ip === rule) return true;
  if (rule.endsWith('*')) {
    const prefix = rule.slice(0, -1);
    return prefix.length >= 3 && ip.startsWith(prefix);
  }
  if (rule.endsWith('.')) {
    return rule.length >= 4 && ip.startsWith(rule);
  }
  return false;
}

export interface ExplicitDetectionResult {
  flagged: boolean;
  matchedTerms: string[];
  severity: 'none' | 'moderate' | 'high';
}

// Explicit sexual solicitation / vulgar content patterns (English + Manglish + Malayalam).
// Intentionally avoids flagging mild innocent romance/compliments like "sweet", "love", "blush".
const HIGH_SEVERITY_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'explicit_en_1', re: /\b(nude\s*pics?|send\s*(me\s+)?nudes?|show\s*(me\s+)?your\s*(boobs|breasts|pussy|ass|body)|sex\s*chat|phone\s*sex|cyber\s*sex|video\s*sex|dirty\s*talk|talk\s*dirty|masturbat\w*|blowjob|handjob|fuck\s*me|want\s*to\s*fuck|fucked\s*you|lick\s*my|suck\s*my|orgasm|horny\s*for\s*you|undress\s*for|take\s*off\s*your\s*clothes)\b/i },
  { label: 'explicit_en_2', re: /\b(boobs|tits|pussy|dick|cock|penis|vagina|cum\s*on|porn|hentai|xxx|strip\s*naked|get\s*naked|sleep\s*with\s*me\s*naked|make\s*love\s*hard|erotic\s*story|roleplay\s*sex|sext\w*)\b/i },
  { label: 'explicit_manglish', re: /\b(kambi\s*(katha|talk|chat|call)|pooru|kundi|mula\s*(kanikk|katt)|thuni\s*(ooru|azhik)|nagnan|nagna\s*photo|kallan\s*poor|kunna|myr|thayoli|vedichi|koodhi|ookk|vazha\s*kalik|sex\s*cheyy|sex\s*cheyyan|sex\s*paray)\b/i },
  { label: 'explicit_ml', re: /(സെക്സ്\s*ചാറ്റ്|സെക്സ്\s*ചെയ്യ|സെക്സ്\s*പറയ|നഗ്ന\s*ഫോട്ടോ|നഗ്നമായി|തുണി\s*അഴിക്ക|കമ്പി\s*കഥ|പൂറ്|കുണ്ണ|മുല\s*കാണി|കുണ്ടി|ഊക്ക|മൈര|വേശ്യ|ലിംഗം|യോനി|രതിമൂർച്ഛ|കാമം|അശ്ലീല)/i },
];

const MODERATE_SEVERITY_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'suggestive_en', re: /\b(horny|turned\s*on|touch\s*yourself|bed\s*with\s*me|naked\s*pic|sexy\s*body\s*show|send\s*hot\s*pic|intimate\s*pic)\b/i },
  { label: 'suggestive_ml', re: /(വികാരപരമായ|കാമാവേശം|ശരീരം\s*കാണിക്ക|കിടക്കയിൽ\s*വാ)/i },
];

export function detectExplicitSexualContent(text: string): ExplicitDetectionResult {
  const clean = text.trim();
  if (clean.length < 3) return { flagged: false, matchedTerms: [], severity: 'none' };

  const matched: string[] = [];
  for (const item of HIGH_SEVERITY_PATTERNS) {
    const m = clean.match(item.re);
    if (m && m[0]) matched.push(m[0].toLowerCase().slice(0, 40));
  }
  if (matched.length > 0) {
    return {
      flagged: true,
      matchedTerms: Array.from(new Set(matched)).slice(0, 8),
      severity: 'high',
    };
  }

  for (const item of MODERATE_SEVERITY_PATTERNS) {
    const m = clean.match(item.re);
    if (m && m[0]) matched.push(m[0].toLowerCase().slice(0, 40));
  }
  if (matched.length > 0) {
    return {
      flagged: true,
      matchedTerms: Array.from(new Set(matched)).slice(0, 8),
      severity: 'moderate',
    };
  }

  return { flagged: false, matchedTerms: [], severity: 'none' };
}
