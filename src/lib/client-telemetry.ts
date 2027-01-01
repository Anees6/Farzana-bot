import type { IncomingHttpHeaders } from 'node:http';

const COUNTRY_NAMES: Record<string, string> = {
  IN: 'India',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  QA: 'Qatar',
  OM: 'Oman',
  KW: 'Kuwait',
  BH: 'Bahrain',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  SG: 'Singapore',
  MY: 'Malaysia',
  DE: 'Germany',
  FR: 'France',
  IT: 'Italy',
  NL: 'Netherlands',
  JP: 'Japan',
  KR: 'South Korea',
  RU: 'Russia',
  CN: 'China',
  PK: 'Pakistan',
  BD: 'Bangladesh',
  LK: 'Sri Lanka',
  NP: 'Nepal',
};

export interface ClientTelemetry {
  ipAddress: string;
  countryCode: string | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  browser: string;
  os: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  userAgent: string;
}

function readHeader(headers: IncomingHttpHeaders, name: string): string | null {
  const val = headers[name.toLowerCase()];
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (Array.isArray(val) && val[0]?.trim()) return val[0].trim();
  return null;
}

export function extractClientIpFromHeaders(headers: IncomingHttpHeaders, fallbackIp?: string): string {
  const cf = readHeader(headers, 'cf-connecting-ip');
  if (cf) return cf.slice(0, 64);
  const xff = readHeader(headers, 'x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.replace(/^::ffff:/, '').slice(0, 64);
  }
  const realIp = readHeader(headers, 'x-real-ip');
  if (realIp) return realIp.replace(/^::ffff:/, '').slice(0, 64);
  return (fallbackIp || 'unknown').replace(/^::ffff:/, '').slice(0, 64);
}

export function parseUserAgent(uaRaw: string | null | undefined): {
  browser: string;
  os: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
} {
  const ua = (uaRaw || '').toLowerCase();
  let browser = 'Unknown';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('samsungbrowser')) browser = 'Samsung Internet';
  else if (ua.includes('chrome/') || ua.includes('crios/')) browser = 'Chrome';
  else if (ua.includes('firefox/') || ua.includes('fxios/')) browser = 'Firefox';
  else if (ua.includes('safari/')) browser = 'Safari';
  else if (ua.includes('curl')) browser = 'cURL';
  else if (ua.includes('node')) browser = 'Node Client';

  let os = 'Unknown';
  if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) os = 'iOS';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os x') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';

  let deviceType: 'mobile' | 'tablet' | 'desktop' = 'desktop';
  if (ua.includes('ipad') || ua.includes('tablet')) deviceType = 'tablet';
  else if (ua.includes('mobile') || ua.includes('android') || ua.includes('iphone')) {
    deviceType = 'mobile';
  }

  return { browser, os, deviceType };
}

/**
 * Extracts approximate network location strictly from standard proxy/CDN headers.
 * Never claims GPS precision and never triggers external network calls.
 */
export function parseClientTelemetry(
  headers: IncomingHttpHeaders,
  fallbackIp?: string,
): ClientTelemetry {
  const ipAddress = extractClientIpFromHeaders(headers, fallbackIp);
  const rawCountry =
    readHeader(headers, 'cf-ipcountry') ||
    readHeader(headers, 'x-appengine-country') ||
    readHeader(headers, 'x-vercel-ip-country') ||
    readHeader(headers, 'x-client-country');
  const countryCode =
    rawCountry && /^[A-Za-z]{2}$/.test(rawCountry) && rawCountry.toUpperCase() !== 'ZZ'
      ? rawCountry.toUpperCase()
      : null;
  const countryName = countryCode ? COUNTRY_NAMES[countryCode] || countryCode : null;

  const region =
    readHeader(headers, 'cf-region') ||
    readHeader(headers, 'x-appengine-region') ||
    readHeader(headers, 'x-vercel-ip-country-region') ||
    null;

  const city =
    readHeader(headers, 'cf-ipcity') ||
    readHeader(headers, 'x-appengine-city') ||
    readHeader(headers, 'x-vercel-ip-city') ||
    null;

  const userAgent = (readHeader(headers, 'user-agent') || '').slice(0, 300);
  const { browser, os, deviceType } = parseUserAgent(userAgent);

  return {
    ipAddress,
    countryCode,
    countryName,
    region: region ? region.slice(0, 80) : null,
    city: city ? city.slice(0, 80) : null,
    browser,
    os,
    deviceType,
    userAgent,
  };
}

export function getCountryNameFromCode(code: string | null | undefined): string {
  if (!code) return 'Unknown';
  const upper = code.toUpperCase();
  return COUNTRY_NAMES[upper] || upper;
}
