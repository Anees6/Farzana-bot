import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  ImagePlus,
  Mic,
  Palette,
  Phone,
  RotateCcw,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_APP_THEME_CONFIG,
  THEME_MIX_PRESETS,
  hexToRgba,
  type AppThemeConfig,
} from '../lib/theme-config.ts';

interface ThemeCustomizerProps {
  mode: 'admin' | 'user';
  initialTheme?: AppThemeConfig | null;
  saving?: boolean;
  onApply: (theme: AppThemeConfig) => Promise<void> | void;
  onDeleteWallpaper: () => Promise<void> | void;
  onDeleteAll: () => Promise<void> | void;
  onPreviewError?: (msg: string) => void;
  compact?: boolean;
}

function compressWallpaperToDataUrl(file: File, maxDim = 1080, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

type SectionKey = 'bg' | 'window' | 'settings' | 'text' | 'buttons' | 'menu' | 'wallpaper';

export function ThemeCustomizer({
  mode,
  initialTheme,
  saving = false,
  onApply,
  onDeleteWallpaper,
  onDeleteAll,
  onPreviewError,
  compact = false,
}: ThemeCustomizerProps) {
  const [draft, setDraft] = useState<AppThemeConfig>(() => ({
    ...DEFAULT_APP_THEME_CONFIG,
    ...(initialTheme ?? {}),
  }));
  const [activeSection, setActiveSection] = useState<SectionKey>('bg');
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!dirty && initialTheme) {
      setDraft({ ...DEFAULT_APP_THEME_CONFIG, ...initialTheme });
    }
  }, [initialTheme, dirty]);

  const update = <K extends keyof AppThemeConfig>(key: K, value: AppThemeConfig[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, enabled: true, [key]: value }));
  };

  const applyPreset = (presetConfig: Partial<AppThemeConfig>) => {
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      ...presetConfig,
      enabled: true,
    }));
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      const msg = 'Please select a JPG, PNG, or WebP photo.';
      setLocalError(msg);
      onPreviewError?.(msg);
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressWallpaperToDataUrl(file);
      if (dataUrl.length > 1_350_000) {
        throw new Error('Image is too large even after compression. Try a smaller photo.');
      }
      setDirty(true);
      setDraft((prev) => ({ ...prev, enabled: true, wallpaperDataUrl: dataUrl }));
      setActiveSection('wallpaper');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load photo.';
      setLocalError(msg);
      onPreviewError?.(msg);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleApplyClick = async () => {
    setLocalError(null);
    await onApply({ ...draft, enabled: true });
    setDirty(false);
  };

  const handleDeleteWallpaperClick = async () => {
    setLocalError(null);
    setDraft((prev) => ({ ...prev, wallpaperDataUrl: null }));
    setDirty(false);
    await onDeleteWallpaper();
  };

  const handleDeleteAllClick = async () => {
    setLocalError(null);
    setDraft({ ...DEFAULT_APP_THEME_CONFIG });
    setDirty(false);
    await onDeleteAll();
  };

  const renderColorInput = (label: string, key: keyof AppThemeConfig) => (
    <label className="flex items-center justify-between gap-2 rounded-lg bg-black/35 border border-white/10 px-2 py-1.5 cursor-pointer">
      <span className="text-[10.5px] text-rose-100/90 truncate">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono-tabular text-[9.5px] text-white/60 uppercase">
          {String(draft[key])}
        </span>
        <input
          type="color"
          value={String(draft[key])}
          onChange={(e) => update(key, e.target.value as AppThemeConfig[typeof key])}
          className="h-5 w-7 rounded border border-white/25 bg-transparent cursor-pointer"
        />
      </div>
    </label>
  );

  const previewBg = `linear-gradient(${draft.bgAngle}deg, ${draft.bgColor1} 0%, ${draft.bgColor2} 52%, ${draft.bgColor3} 100%)`;
  const previewWinBg = hexToRgba(draft.windowBg, Math.max(0.2, Math.min(1, draft.windowOpacity / 100)));
  const previewWinBorder = hexToRgba(draft.windowBorder, 0.55);
  const previewBtnBg = hexToRgba(draft.buttonBg, 0.9);
  const previewBtnBorder = hexToRgba(draft.buttonBorder, 0.55);
  const previewMenuBg = `linear-gradient(145deg, ${draft.menuBg}, ${draft.bgColor1})`;

  const sections: Array<[SectionKey, string]> = [
    ['bg', 'Call BG'],
    ['window', 'Window'],
    ['settings', 'Settings'],
    ['text', 'Text'],
    ['buttons', 'Buttons'],
    ['menu', 'Menu'],
    ['wallpaper', 'Photo'],
  ];

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
      {/* Live Mini AI Call / Chat Window Preview */}
      <div className="rounded-2xl border border-white/15 bg-black/45 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-rose-200">
            <Palette className="h-3.5 w-3.5 text-rose-400" />
            Live Preview {dirty ? '· Unsaved' : ''}
          </span>
          {draft.wallpaperDataUrl && (
            <span className="text-[9.5px] text-emerald-300 font-medium">Wallpaper Active</span>
          )}
        </div>

        {/* Miniature Phone Screen */}
        <div
          className={`relative w-full overflow-hidden rounded-2xl border border-white/20 flex flex-col justify-between ${
            compact ? 'h-[190px]' : 'h-[235px]'
          }`}
          style={{ background: previewBg }}
        >
          {/* Wallpaper Photo Layer — visible immediately upon upload! */}
          {draft.wallpaperDataUrl && (
            <img
              src={draft.wallpaperDataUrl}
              alt="Wallpaper preview"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              style={{
                opacity: draft.wallpaperOpacity / 100,
                filter: draft.wallpaperBlur > 0 ? `blur(${draft.wallpaperBlur}px)` : undefined,
              }}
            />
          )}

          {/* Mini Header */}
          <div className="relative z-10 flex h-8 items-center justify-between px-2.5 bg-black/25 backdrop-blur-sm border-b border-white/10">
            <span className="text-[9px] font-semibold tracking-wider uppercase" style={{ color: draft.textAccent }}>
              Live
            </span>
            <span className="text-[11px] font-bold tracking-[0.2em]" style={{ color: draft.textPrimary }}>
              FARSANA
            </span>
            <div
              className="flex h-5 w-5 items-center justify-center rounded-full border"
              style={{
                background: previewMenuBg,
                color: draft.menuColor,
                borderColor: draft.menuBorder,
              }}
              title="Menu button preview"
            >
              <User className="h-2.5 w-2.5" />
            </div>
          </div>

          {/* Mini Window + Text + Settings Strip */}
          <div className="relative z-10 flex-1 flex items-center justify-center gap-2 px-2.5 py-2">
            <div
              className="flex-1 rounded-xl border p-2 backdrop-blur-md space-y-1"
              style={{
                background: previewWinBg,
                borderColor: previewWinBorder,
              }}
            >
              <p className="text-[10px] font-semibold leading-tight" style={{ color: draft.textPrimary }}>
                AI Call Window
              </p>
              <p className="text-[8.5px] leading-snug" style={{ color: draft.textSecondary }}>
                Assalamu Alaikum! Wallpaper &amp; colors preview live.
              </p>
              <span className="inline-block text-[8px] font-semibold" style={{ color: draft.textAccent }}>
                Active · IST Live
              </span>
            </div>

            <div
              className="w-[74px] h-full rounded-xl border p-1.5 backdrop-blur-md flex flex-col justify-between"
              style={{
                background: hexToRgba(draft.settingsBg, 0.92),
                borderColor: hexToRgba(draft.settingsBorder, 0.55),
              }}
            >
              <p className="text-[8px] font-semibold" style={{ color: draft.textPrimary }}>
                Settings
              </p>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-white/15" />
                <div className="h-1.5 w-2/3 rounded-full" style={{ background: draft.textAccent }} />
              </div>
              <span className="text-[7.5px]" style={{ color: draft.textSecondary }}>
                Drawer
              </span>
            </div>
          </div>

          {/* Mini Bottom Control Dock */}
          <div className="relative z-10 flex items-center justify-center gap-2 pb-2">
            <div
              className="flex items-center gap-2 rounded-full border px-3 py-1 backdrop-blur-md"
              style={{ background: previewWinBg, borderColor: previewWinBorder }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border"
                style={{
                  background: previewBtnBg,
                  color: draft.buttonColor,
                  borderColor: previewBtnBorder,
                  boxShadow: `0 0 10px ${hexToRgba(draft.buttonGlow, 0.55)}`,
                }}
              >
                <Mic className="h-2.5 w-2.5" />
              </span>
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-white"
                style={{
                  background: `linear-gradient(145deg, ${draft.buttonGlow}, #047857)`,
                  boxShadow: `0 0 12px ${hexToRgba(draft.buttonGlow, 0.65)}`,
                }}
              >
                <Phone className="h-3 w-3" />
              </span>
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border"
                style={{
                  background: previewBtnBg,
                  color: draft.buttonColor,
                  borderColor: previewBtnBorder,
                  boxShadow: `0 0 10px ${hexToRgba(draft.buttonGlow, 0.55)}`,
                }}
              >
                <Volume2 className="h-2.5 w-2.5" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Color Mix Presets */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-200/75">
          Quick Color Mix
        </p>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {THEME_MIX_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => applyPreset(preset.config)}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-2.5 py-1 text-[10px] font-medium text-white hover:border-rose-400/60 cursor-pointer"
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30"
                style={{
                  background: `linear-gradient(135deg, ${preset.config.bgColor1}, ${preset.config.textAccent})`,
                }}
              />
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {sections.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveSection(id)}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
              activeSection === id
                ? 'bg-rose-600 text-white'
                : 'bg-white/[0.06] text-rose-200/80 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Active Color / Wallpaper Controls */}
      <div className="rounded-xl border border-white/10 bg-black/35 p-2.5 space-y-2">
        {activeSection === 'bg' && (
          <>
            {renderColorInput('Mix Color 1 (Top)', 'bgColor1')}
            {renderColorInput('Mix Color 2 (Mid)', 'bgColor2')}
            {renderColorInput('Mix Color 3 (Bottom)', 'bgColor3')}
            <label className="block space-y-1 pt-0.5">
              <div className="flex justify-between text-[10px] text-rose-200/80">
                <span>Mix Angle</span>
                <span className="font-mono-tabular">{draft.bgAngle}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={draft.bgAngle}
                onChange={(e) => update('bgAngle', Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </label>
          </>
        )}

        {activeSection === 'window' && (
          <>
            {renderColorInput('Window / Card Bg', 'windowBg')}
            {renderColorInput('Window Border Glow', 'windowBorder')}
            <label className="block space-y-1 pt-0.5">
              <div className="flex justify-between text-[10px] text-rose-200/80">
                <span>Window Opacity</span>
                <span className="font-mono-tabular">{draft.windowOpacity}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={draft.windowOpacity}
                onChange={(e) => update('windowOpacity', Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </label>
          </>
        )}

        {activeSection === 'settings' && (
          <>
            {renderColorInput('Settings Drawer Bg', 'settingsBg')}
            {renderColorInput('Settings Border', 'settingsBorder')}
          </>
        )}

        {activeSection === 'text' && (
          <>
            {renderColorInput('Primary Text', 'textPrimary')}
            {renderColorInput('Secondary Text', 'textSecondary')}
            {renderColorInput('Accent / Highlight Text', 'textAccent')}
          </>
        )}

        {activeSection === 'buttons' && (
          <>
            {renderColorInput('Control Button Bg', 'buttonBg')}
            {renderColorInput('Button Icon / Text', 'buttonColor')}
            {renderColorInput('Button Border', 'buttonBorder')}
            {renderColorInput('Button Glow Color', 'buttonGlow')}
          </>
        )}

        {activeSection === 'menu' && (
          <>
            {renderColorInput('Menu Button Bg', 'menuBg')}
            {renderColorInput('Menu Icon / Text', 'menuColor')}
            {renderColorInput('Menu Border Ring', 'menuBorder')}
          </>
        )}

        {activeSection === 'wallpaper' && (
          <div className="space-y-2.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-600/25 hover:bg-rose-600/40 py-2 px-3 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {uploading ? 'Processing…' : draft.wallpaperDataUrl ? 'Change Photo' : 'Upload Wallpaper'}
              </button>
              {draft.wallpaperDataUrl && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteWallpaperClick()}
                  aria-label="Delete wallpaper"
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-400/45 bg-red-950/60 hover:bg-red-800/70 py-2 px-2.5 text-[11px] font-semibold text-red-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-rose-200/80">
                <span>Wallpaper Opacity</span>
                <span className="font-mono-tabular">{draft.wallpaperOpacity}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={draft.wallpaperOpacity}
                onChange={(e) => update('wallpaperOpacity', Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-rose-200/80">
                <span>Wallpaper Blur</span>
                <span className="font-mono-tabular">{draft.wallpaperBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                value={draft.wallpaperBlur}
                onChange={(e) => update('wallpaperBlur', Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </label>

            <p className="text-[9.5px] text-rose-200/60 leading-snug">
              {mode === 'admin'
                ? 'Photo previews above immediately. Tap Apply to save to database as default base template, or Delete to remove.'
                : 'Photo previews above immediately. Saved privately to your account only — no other user can see it.'}
            </p>
          </div>
        )}
      </div>

      {localError && (
        <p className="rounded-lg border border-rose-500/40 bg-rose-950/70 px-2.5 py-1.5 text-[10.5px] text-rose-100">
          {localError}
        </p>
      )}

      {/* Action Buttons: Apply + Delete Wallpaper / Reset All */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={saving || uploading}
          onClick={() => void handleApplyClick()}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 py-2.5 px-3 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          {saving ? 'Applying…' : 'Apply Theme'}
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleDeleteAllClick()}
          title={mode === 'admin' ? 'Delete theme & wallpaper from database' : 'Reset my custom theme'}
          className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/45 bg-red-950/55 hover:bg-red-800/65 py-2.5 px-3 text-[11px] font-semibold text-red-100 cursor-pointer disabled:opacity-50"
        >
          {mode === 'admin' ? <Trash2 className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
          {mode === 'admin' ? 'Delete' : 'Reset'}
        </button>
      </div>
    </div>
  );
}
