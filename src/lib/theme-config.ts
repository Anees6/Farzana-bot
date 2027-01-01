import { z } from 'zod';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const hexColorSchema = z.string().regex(HEX_COLOR_RE, 'Expected #RRGGBB color');

export function isSafeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim())
    ? value.trim().toLowerCase()
    : fallback;
}

/**
 * Validates wallpaper image strings: allows safe raster data URLs (jpeg/png/webp)
 * capped at 1.4 MB, or clean HTTPS URLs. Blocks SVG/script payloads.
 */
export function sanitizeWallpaperUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    const allowedPrefix = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/;
    if (!allowedPrefix.test(trimmed)) return null;
    if (trimmed.length > 1_400_000) return null;
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export interface AppThemeConfig {
  enabled: boolean;
  // AI Call page multi-stop background mix
  bgColor1: string;
  bgColor2: string;
  bgColor3: string;
  bgAngle: number; // 0..360

  // Window / Card glass surface
  windowBg: string;
  windowBorder: string;
  windowOpacity: number; // 20..100

  // Settings / Profile drawer surface
  settingsBg: string;
  settingsBorder: string;

  // Text colors
  textPrimary: string;
  textSecondary: string;
  textAccent: string;

  // Control buttons (bottom dock)
  buttonBg: string;
  buttonColor: string;
  buttonBorder: string;
  buttonGlow: string;

  // Header menu / profile button
  menuBg: string;
  menuColor: string;
  menuBorder: string;

  // Full chat/call window wallpaper
  wallpaperDataUrl: string | null;
  wallpaperOpacity: number; // 10..100
  wallpaperBlur: number; // 0..20
}

export const DEFAULT_APP_THEME_CONFIG: AppThemeConfig = {
  enabled: false,
  bgColor1: '#160308',
  bgColor2: '#080103',
  bgColor3: '#130207',
  bgAngle: 180,

  windowBg: '#2a0a12',
  windowBorder: '#ff5672',
  windowOpacity: 72,

  settingsBg: '#1c060d',
  settingsBorder: '#f43f5e',

  textPrimary: '#fff6f7',
  textSecondary: '#fecdd3',
  textAccent: '#fb7185',

  buttonBg: '#2e0d16',
  buttonColor: '#ffe4e6',
  buttonBorder: '#fb7185',
  buttonGlow: '#f43f5e',

  menuBg: '#be123c',
  menuColor: '#ffffff',
  menuBorder: '#fb7185',

  wallpaperDataUrl: null,
  wallpaperOpacity: 65,
  wallpaperBlur: 0,
};

export const appThemePatchSchema = z.object({
  enabled: z.boolean().optional(),
  bgColor1: hexColorSchema.optional(),
  bgColor2: hexColorSchema.optional(),
  bgColor3: hexColorSchema.optional(),
  bgAngle: z.number().int().min(0).max(360).optional(),

  windowBg: hexColorSchema.optional(),
  windowBorder: hexColorSchema.optional(),
  windowOpacity: z.number().int().min(20).max(100).optional(),

  settingsBg: hexColorSchema.optional(),
  settingsBorder: hexColorSchema.optional(),

  textPrimary: hexColorSchema.optional(),
  textSecondary: hexColorSchema.optional(),
  textAccent: hexColorSchema.optional(),

  buttonBg: hexColorSchema.optional(),
  buttonColor: hexColorSchema.optional(),
  buttonBorder: hexColorSchema.optional(),
  buttonGlow: hexColorSchema.optional(),

  menuBg: hexColorSchema.optional(),
  menuColor: hexColorSchema.optional(),
  menuBorder: hexColorSchema.optional(),

  wallpaperDataUrl: z
    .string()
    .max(1_400_000)
    .nullable()
    .optional(),
  wallpaperOpacity: z.number().int().min(10).max(100).optional(),
  wallpaperBlur: z.number().int().min(0).max(20).optional(),
});

export function parseAppThemeConfig(rawJson: string | null | undefined): AppThemeConfig {
  if (!rawJson) return { ...DEFAULT_APP_THEME_CONFIG };
  try {
    const raw = JSON.parse(rawJson) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_THEME_CONFIG };
    const d = DEFAULT_APP_THEME_CONFIG;
    return {
      enabled: raw.enabled === true,
      bgColor1: isSafeHex(raw.bgColor1, d.bgColor1),
      bgColor2: isSafeHex(raw.bgColor2, d.bgColor2),
      bgColor3: isSafeHex(raw.bgColor3, d.bgColor3),
      bgAngle: clampInt(raw.bgAngle, 0, 360, d.bgAngle),

      windowBg: isSafeHex(raw.windowBg, d.windowBg),
      windowBorder: isSafeHex(raw.windowBorder, d.windowBorder),
      windowOpacity: clampInt(raw.windowOpacity, 20, 100, d.windowOpacity),

      settingsBg: isSafeHex(raw.settingsBg, d.settingsBg),
      settingsBorder: isSafeHex(raw.settingsBorder, d.settingsBorder),

      textPrimary: isSafeHex(raw.textPrimary, d.textPrimary),
      textSecondary: isSafeHex(raw.textSecondary, d.textSecondary),
      textAccent: isSafeHex(raw.textAccent, d.textAccent),

      buttonBg: isSafeHex(raw.buttonBg, d.buttonBg),
      buttonColor: isSafeHex(raw.buttonColor, d.buttonColor),
      buttonBorder: isSafeHex(raw.buttonBorder, d.buttonBorder),
      buttonGlow: isSafeHex(raw.buttonGlow, d.buttonGlow),

      menuBg: isSafeHex(raw.menuBg, d.menuBg),
      menuColor: isSafeHex(raw.menuColor, d.menuColor),
      menuBorder: isSafeHex(raw.menuBorder, d.menuBorder),

      wallpaperDataUrl: sanitizeWallpaperUrl(raw.wallpaperDataUrl),
      wallpaperOpacity: clampInt(raw.wallpaperOpacity, 10, 100, d.wallpaperOpacity),
      wallpaperBlur: clampInt(raw.wallpaperBlur, 0, 20, d.wallpaperBlur),
    };
  } catch {
    return { ...DEFAULT_APP_THEME_CONFIG };
  }
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function hexToRgba(hex: string, alpha: number): string {
  const safe = isSafeHex(hex, '#000000');
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

export function buildThemeCssVars(theme: AppThemeConfig | null | undefined): Record<string, string> {
  if (!theme || !theme.enabled) return {};
  const winAlpha = Math.max(0.2, Math.min(1, theme.windowOpacity / 100));
  return {
    '--app-bg-gradient': `linear-gradient(${theme.bgAngle}deg, ${theme.bgColor1} 0%, ${theme.bgColor2} 52%, ${theme.bgColor3} 100%)`,
    '--app-window-bg': hexToRgba(theme.windowBg, winAlpha),
    '--app-window-border': hexToRgba(theme.windowBorder, 0.42),
    '--app-settings-bg': `linear-gradient(180deg, ${hexToRgba(theme.settingsBg, 0.96)} 0%, ${hexToRgba(theme.bgColor2, 0.98)} 100%)`,
    '--app-settings-border': hexToRgba(theme.settingsBorder, 0.38),
    '--app-text-primary': theme.textPrimary,
    '--app-text-secondary': theme.textSecondary,
    '--app-text-accent': theme.textAccent,
    '--app-btn-bg': hexToRgba(theme.buttonBg, 0.85),
    '--app-btn-color': theme.buttonColor,
    '--app-btn-border': hexToRgba(theme.buttonBorder, 0.45),
    '--app-btn-glow': hexToRgba(theme.buttonGlow, 0.55),
    '--app-menu-bg': `linear-gradient(145deg, ${theme.menuBg}, ${theme.bgColor1})`,
    '--app-menu-color': theme.menuColor,
    '--app-menu-border': hexToRgba(theme.menuBorder, 0.65),
  };
}

export const USER_THEME_STORAGE_KEY = 'farzana_user_theme_v1';

export const THEME_MIX_PRESETS: Array<{ name: string; config: Partial<AppThemeConfig> }> = [
  {
    name: 'Crimson Glass',
    config: {
      bgColor1: '#2a040d',
      bgColor2: '#070103',
      bgColor3: '#190208',
      bgAngle: 165,
      windowBg: '#22060c',
      windowBorder: '#ff002b',
      windowOpacity: 78,
      settingsBg: '#190309',
      settingsBorder: '#ff002b',
      textPrimary: '#ffffff',
      textSecondary: '#fda4af',
      textAccent: '#ff2a4d',
      buttonBg: '#26080f',
      buttonColor: '#ffe4e6',
      buttonBorder: '#ff2a4d',
      buttonGlow: '#ff002b',
      menuBg: '#dc2626',
      menuColor: '#ffffff',
      menuBorder: '#ff4d6d',
    },
  },
  {
    name: 'Midnight Emerald',
    config: {
      bgColor1: '#042f2e',
      bgColor2: '#020c0c',
      bgColor3: '#064e3b',
      bgAngle: 145,
      windowBg: '#062620',
      windowBorder: '#10b981',
      windowOpacity: 76,
      settingsBg: '#041f1a',
      settingsBorder: '#34d399',
      textPrimary: '#ecfdf5',
      textSecondary: '#a7f3d0',
      textAccent: '#34d399',
      buttonBg: '#06332a',
      buttonColor: '#d1fae5',
      buttonBorder: '#10b981',
      buttonGlow: '#10b981',
      menuBg: '#059669',
      menuColor: '#ffffff',
      menuBorder: '#6ee7b7',
    },
  },
  {
    name: 'Royal Gold',
    config: {
      bgColor1: '#2c1e05',
      bgColor2: '#090702',
      bgColor3: '#3b2506',
      bgAngle: 160,
      windowBg: '#1f1606',
      windowBorder: '#f59e0b',
      windowOpacity: 80,
      settingsBg: '#1a1204',
      settingsBorder: '#fbbf24',
      textPrimary: '#fffbeb',
      textSecondary: '#fde68a',
      textAccent: '#fbbf24',
      buttonBg: '#2a1d07',
      buttonColor: '#fef3c7',
      buttonBorder: '#f59e0b',
      buttonGlow: '#f59e0b',
      menuBg: '#d97706',
      menuColor: '#ffffff',
      menuBorder: '#fcd34d',
    },
  },
  {
    name: 'Deep Ocean',
    config: {
      bgColor1: '#082f49',
      bgColor2: '#020814',
      bgColor3: '#1e1b4b',
      bgAngle: 150,
      windowBg: '#0b1d38',
      windowBorder: '#38bdf8',
      windowOpacity: 74,
      settingsBg: '#09152b',
      settingsBorder: '#38bdf8',
      textPrimary: '#f0f9ff',
      textSecondary: '#bae6fd',
      textAccent: '#38bdf8',
      buttonBg: '#0c2444',
      buttonColor: '#e0f2fe',
      buttonBorder: '#38bdf8',
      buttonGlow: '#0ea5e9',
      menuBg: '#0284c7',
      menuColor: '#ffffff',
      menuBorder: '#7dd3fc',
    },
  },
  {
    name: 'Sunset Plum',
    config: {
      bgColor1: '#3b0764',
      bgColor2: '#12031c',
      bgColor3: '#831843',
      bgAngle: 140,
      windowBg: '#280a3d',
      windowBorder: '#e879f9',
      windowOpacity: 74,
      settingsBg: '#1f072e',
      settingsBorder: '#f472b6',
      textPrimary: '#fdf4ff',
      textSecondary: '#f5d0fe',
      textAccent: '#f472b6',
      buttonBg: '#360c4c',
      buttonColor: '#fae8ff',
      buttonBorder: '#e879f9',
      buttonGlow: '#d946ef',
      menuBg: '#a21caf',
      menuColor: '#ffffff',
      menuBorder: '#f0abfc',
    },
  },
  {
    name: 'Obsidian Red',
    config: {
      bgColor1: '#0f0204',
      bgColor2: '#000000',
      bgColor3: '#1c0307',
      bgAngle: 180,
      windowBg: '#0e0204',
      windowBorder: '#ef4444',
      windowOpacity: 84,
      settingsBg: '#0b0103',
      settingsBorder: '#dc2626',
      textPrimary: '#ffffff',
      textSecondary: '#d4d4d8',
      textAccent: '#ff002b',
      buttonBg: '#180407',
      buttonColor: '#ffffff',
      buttonBorder: '#ef4444',
      buttonGlow: '#ff002b',
      menuBg: '#991b1b',
      menuColor: '#ffffff',
      menuBorder: '#ff002b',
    },
  },
];

export const USER_THEME_STORAGE_PREFIX = 'farzana_user_theme_v2_';
export const LEGACY_USER_THEME_STORAGE_KEY = 'farzana_user_theme_v1';

export function getUserThemeStorageKey(userKey: string | null | undefined): string {
  const safe = (userKey || 'guest').replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 96);
  return `${USER_THEME_STORAGE_PREFIX}${safe || 'guest'}`;
}

export function loadUserThemeFromStorage(userKey?: string | null): AppThemeConfig | null {
  if (!userKey) return null;
  try {
    // Purge legacy global key so an old theme from another user never bleeds across accounts
    if (localStorage.getItem(LEGACY_USER_THEME_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_USER_THEME_STORAGE_KEY);
    }
    const raw = localStorage.getItem(getUserThemeStorageKey(userKey));
    if (!raw) return null;
    const parsed = parseAppThemeConfig(raw);
    return parsed.enabled ? parsed : null;
  } catch {
    return null;
  }
}

export function saveUserThemeToStorage(theme: AppThemeConfig, userKey?: string | null): void {
  if (!userKey) return;
  try {
    localStorage.removeItem(LEGACY_USER_THEME_STORAGE_KEY);
    localStorage.setItem(getUserThemeStorageKey(userKey), JSON.stringify({ ...theme, enabled: true }));
  } catch {
    // ignore storage quota errors (DB remains source of truth)
  }
}

export function clearUserThemeFromStorage(userKey?: string | null): void {
  try {
    localStorage.removeItem(LEGACY_USER_THEME_STORAGE_KEY);
    if (userKey) {
      localStorage.removeItem(getUserThemeStorageKey(userKey));
    }
  } catch {
    // ignore
  }
}

