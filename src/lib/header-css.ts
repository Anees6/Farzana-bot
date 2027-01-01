export interface SanitizedCssResult {
  ok: boolean;
  css: string;
  error?: string;
}

const MAX_HEADER_CSS_LENGTH = 6000;
const MAX_HEADER_GRAPHIC_LENGTH = 2_000_000;

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /[<>]/, reason: 'HTML tags or angle brackets are not allowed in CSS.' },
  { pattern: /@import\b/i, reason: '@import is not allowed for security reasons.' },
  { pattern: /@charset\b/i, reason: '@charset is not allowed.' },
  { pattern: /@namespace\b/i, reason: '@namespace is not allowed.' },
  { pattern: /expression\s*\(/i, reason: 'CSS expression() is not allowed.' },
  { pattern: /javascript\s*:/i, reason: 'javascript: URLs are not allowed.' },
  { pattern: /vbscript\s*:/i, reason: 'vbscript: URLs are not allowed.' },
  { pattern: /behavior\s*:/i, reason: 'behavior: is not allowed.' },
  { pattern: /-moz-binding\s*:/i, reason: '-moz-binding is not allowed.' },
  { pattern: /data\s*:\s*text\/html/i, reason: 'data:text/html URLs are not allowed.' },
  { pattern: /data\s*:\s*image\/svg/i, reason: 'SVG data URLs are not allowed inside CSS.' },
];

export function sanitizeHeaderGraphicUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_HEADER_GRAPHIC_LENGTH) {
    throw new Error('Header graphic image is too large (max ~1.5 MB).');
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  throw new Error('Header graphic must be a PNG, JPG, WebP, or GIF image or a valid http/https image URL.');
}

function validateUrlsInCss(css: string): string | null {
  const urlRegex = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(css)) !== null) {
    const value = (match[2] ?? '').trim();
    if (!value) continue;
    const isSafeHttps = /^https?:\/\/[^\s"'()]+$/i.test(value);
    const isSafeRasterData = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(value);
    if (!isSafeHttps && !isSafeRasterData) {
      return `Blocked unsafe url() value in CSS: only https:// or PNG/JPG/WebP/GIF images are allowed.`;
    }
  }
  return null;
}

export function sanitizeHeaderCss(raw: string | null | undefined): SanitizedCssResult {
  if (!raw || !raw.trim()) {
    return { ok: true, css: '' };
  }
  if (raw.length > MAX_HEADER_CSS_LENGTH) {
    return { ok: false, css: '', error: `Header CSS is too long (max ${MAX_HEADER_CSS_LENGTH} characters).` };
  }
  // Remove CSS comments first so hidden tokens can't bypass checks
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!stripped) {
    return { ok: true, css: '' };
  }
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(stripped)) {
      return { ok: false, css: '', error: rule.reason };
    }
  }
  const urlErr = validateUrlsInCss(stripped);
  if (urlErr) {
    return { ok: false, css: '', error: urlErr };
  }
  return { ok: true, css: stripped };
}

function scopeSelectorList(selectorsRaw: string, scopeId: string): string {
  const scope = `#${scopeId}`;
  return selectorsRaw
    .split(',')
    .map((sel) => {
      const s = sel.trim();
      if (!s) return '';
      if (s === 'header' || s === ':root' || s === 'self' || s === '&' || s === '.app-header') {
        return scope;
      }
      if (s.startsWith('header:')) return `${scope}${s.slice('header'.length)}`;
      if (s.startsWith('header ')) return `${scope} ${s.slice('header '.length)}`;
      if (s.startsWith('.app-header:')) return `${scope}${s.slice('.app-header'.length)}`;
      if (s.startsWith('.app-header ')) return `${scope} ${s.slice('.app-header '.length)}`;
      if (s.startsWith(scope)) return s;
      return `${scope} ${s}`;
    })
    .filter(Boolean)
    .join(', ');
}

function scopeCssBlock(css: string, scopeId: string): string {
  const out: string[] = [];
  let i = 0;
  const len = css.length;

  while (i < len) {
    const openIdx = css.indexOf('{', i);
    if (openIdx === -1) break;

    const prelude = css.slice(i, openIdx).trim();
    // Find matching closing brace accounting for nested blocks
    let depth = 1;
    let j = openIdx + 1;
    while (j < len && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    const body = css.slice(openIdx + 1, Math.max(openIdx + 1, j - 1)).trim();
    i = j;

    if (!prelude) continue;

    if (/^@(-webkit-)?keyframes\b/i.test(prelude)) {
      // Allow keyframes verbatim (already sanitized above)
      out.push(`${prelude} {\n${body}\n}`);
    } else if (/^@media\b|^@supports\b/i.test(prelude)) {
      out.push(`${prelude} {\n${scopeCssBlock(body, scopeId)}\n}`);
    } else if (prelude.startsWith('@')) {
      // Drop any other unknown at-rules
      continue;
    } else {
      const scopedSelectors = scopeSelectorList(prelude, scopeId);
      if (scopedSelectors) {
        out.push(`${scopedSelectors} { ${body} }`);
      }
    }
  }

  return out.join('\n');
}

export function buildScopedHeaderCss(rawCss: string | null | undefined, scopeId: string): string {
  const safeScope = scopeId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeScope) return '';
  const sanitized = sanitizeHeaderCss(rawCss);
  if (!sanitized.ok || !sanitized.css) return '';

  const text = sanitized.css;
  // Raw CSS declarations mode (no braces): apply directly to header container
  if (!text.includes('{') && !text.includes('}')) {
    return `#${safeScope} { ${text} }`;
  }
  return scopeCssBlock(text, safeScope);
}

export const HEADER_CSS_PRESETS: Array<{ label: string; css: string }> = [
  {
    label: 'Ruby Glass Glow',
    css: `background: linear-gradient(90deg, rgba(127, 29, 29, 0.85), rgba(190, 18, 60, 0.6), rgba(69, 10, 10, 0.85));
border-bottom: 1.5px solid rgba(251, 113, 133, 0.55);
box-shadow: 0 10px 30px -10px rgba(244, 63, 94, 0.6);
backdrop-filter: blur(18px);`,
  },
  {
    label: 'Gold Royal Border',
    css: `background: linear-gradient(120deg, rgba(24, 16, 8, 0.9), rgba(120, 53, 15, 0.45), rgba(24, 16, 8, 0.9));
border-bottom: 2px solid rgba(251, 191, 36, 0.75);
box-shadow: 0 12px 34px -14px rgba(245, 158, 11, 0.65);`,
  },
  {
    label: 'Animated Aurora Strip',
    css: `@keyframes headerFlow {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
header {
  background: linear-gradient(270deg, rgba(136,19,55,0.75), rgba(88,28,135,0.65), rgba(15,23,42,0.85), rgba(190,18,60,0.75));
  background-size: 300% 300%;
  animation: headerFlow 7s ease infinite;
  border-bottom: 1px solid rgba(244,114,182,0.5);
}`,
  },
  {
    label: 'Neon Pulse Pill',
    css: `header {
  margin: 8px 10px 0;
  border-radius: 9999px;
  background: rgba(15, 5, 12, 0.85);
  border: 1.5px solid rgba(251, 113, 133, 0.65);
  box-shadow: 0 0 24px rgba(244, 63, 94, 0.45);
}`,
  },
];
