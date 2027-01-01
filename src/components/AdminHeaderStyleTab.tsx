import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, Eye, Image as ImageIcon, Palette, Trash2, Upload } from 'lucide-react';
import {
  HEADER_CSS_PRESETS,
  sanitizeHeaderCss,
  sanitizeHeaderGraphicUrl,
} from '../lib/header-css.ts';
import { MobileHeader } from './MobileHeader.tsx';

interface AdminHeaderStyleTabProps {
  adminToken: string;
  initialCss: string | null | undefined;
  initialGraphicUrl: string | null | undefined;
  onUpdated: () => Promise<void> | void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

function compressGraphicToDataUrl(file: File, maxWidth = 1000, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/gif') {
      if (file.size > 1_200_000) {
        reject(new Error('GIF must be under 1.2 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read GIF file.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, 1));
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
        resolve(canvas.toDataURL('image/webp', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function AdminHeaderStyleTab({
  adminToken,
  initialCss,
  initialGraphicUrl,
  onUpdated,
  onNotice,
  onError,
}: AdminHeaderStyleTabProps) {
  const [cssDraft, setCssDraft] = useState(initialCss || '');
  const [graphicDraft, setGraphicDraft] = useState(initialGraphicUrl || '');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cssCheck = useMemo(() => sanitizeHeaderCss(cssDraft), [cssDraft]);

  const previewGraphic = useMemo(() => {
    if (!graphicDraft.trim()) return null;
    try {
      return sanitizeHeaderGraphicUrl(graphicDraft);
    } catch {
      return null;
    }
  }, [graphicDraft]);

  const graphicError = useMemo(() => {
    if (!graphicDraft.trim()) return null;
    try {
      sanitizeHeaderGraphicUrl(graphicDraft);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Invalid graphic URL.';
    }
  }, [graphicDraft]);

  const handleUploadGraphic = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      onError('Please upload a PNG, JPG, WebP, or GIF graphic.');
      return;
    }
    try {
      const dataUrl = await compressGraphicToDataUrl(file);
      setGraphicDraft(dataUrl);
      onNotice('Graphic loaded into preview — click Apply Graphic to show it animated on the header.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyCss = async () => {
    if (!cssCheck.ok) {
      onError(cssCheck.error || 'Please fix the CSS before applying.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          headerCustomCss: cssDraft.trim() ? cssDraft.trim() : null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not apply header CSS.');
      onNotice('Header CSS applied live!');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Apply failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCss = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/header-style?target=css', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete header CSS.');
      setCssDraft('');
      onNotice('Header CSS deleted and removed from the header.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyGraphic = async () => {
    if (graphicError) {
      onError(graphicError);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          headerGraphicUrl: graphicDraft.trim() ? graphicDraft.trim() : null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not apply header graphic.');
      onNotice(
        graphicDraft.trim()
          ? 'Animated header graphic applied!'
          : 'Header graphic cleared — header is now static.',
      );
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Apply failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGraphic = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/header-style?target=graphic', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete header graphic.');
      setGraphicDraft('');
      onNotice('Header graphic deleted — header animation turned off.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Preview Box */}
      <div className="glass-ruby rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Eye className="h-4 w-4 text-rose-400" />
            Live Header Result Preview
          </div>
          <span className="text-[10px] text-rose-200/75">
            {previewGraphic ? 'Animated Graphic ON' : 'Static Header'}
          </span>
        </div>

        <div className="rounded-2xl overflow-hidden border border-rose-500/30 bg-[#120308]">
          <MobileHeader
            firebaseUser={null}
            headerCustomCss={cssCheck.ok ? cssDraft : null}
            headerGraphicUrl={previewGraphic}
            scopeId="admin-header-preview"
            previewMode
            onOpenUserSheet={() => {}}
          />
          <div className="px-4 py-3 text-center text-[10px] text-rose-200/50 border-t border-white/5">
            Preview updates live as you edit CSS or graphic — click Apply to publish.
          </div>
        </div>
      </div>

      {/* Custom Header CSS Editor */}
      <div className="glass-ruby rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Palette className="h-4 w-4 text-rose-400" />
            Header Custom CSS Style
          </div>
          {initialCss ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-600/30 border border-emerald-400/40 text-emerald-100">
              Active
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/10 text-rose-200/70">
              Default
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {HEADER_CSS_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setCssDraft(preset.css)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-rose-400/25 text-[10px] font-medium text-rose-100 hover:bg-rose-600/30 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <textarea
          rows={7}
          value={cssDraft}
          onChange={(e) => setCssDraft(e.target.value)}
          spellCheck={false}
          placeholder={`background: linear-gradient(90deg, #7f1d1d, #be123c);\nborder-bottom: 2px solid #fb7185;\nbox-shadow: 0 8px 24px rgba(244,63,94,0.45);`}
          className="w-full rounded-xl bg-black/60 border border-rose-500/30 px-3 py-2.5 text-xs font-mono text-rose-50 placeholder:text-rose-200/35 focus:outline-none focus:border-rose-400"
        />

        {!cssCheck.ok && (
          <p className="rounded-xl bg-rose-950/75 border border-rose-500/45 px-3 py-2 text-[11px] text-rose-100">
            {cssCheck.error}
          </p>
        )}

        <p className="text-[10px] text-rose-200/65 leading-relaxed">
          Enter CSS declarations directly or use <code className="font-mono">header &#123; ... &#125;</code> and <code className="font-mono">@keyframes</code>. Styles are strictly scoped to the header only.
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || !cssCheck.ok}
            onClick={() => void handleApplyCss()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            Apply CSS to Header
          </button>
          <button
            type="button"
            disabled={busy || (!initialCss && !cssDraft)}
            onClick={() => void handleDeleteCss()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border border-rose-400/40 bg-rose-950/50 text-rose-100 hover:bg-rose-800/60 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Animated Header Graphic Photo */}
      <div className="glass-ruby rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ImageIcon className="h-4 w-4 text-rose-400" />
            Header Graphics Photo (Animation Trigger)
          </div>
          {initialGraphicUrl ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-600/30 border border-emerald-400/40 text-emerald-100">
              Animated
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/10 text-rose-200/70">
              None (Static)
            </span>
          )}
        </div>

        <p className="text-[10px] text-rose-200/70 leading-relaxed">
          Header animates <strong>only</strong> when a graphics photo is set here. Delete it to turn animation completely off.
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => void handleUploadGraphic(e)}
          className="hidden"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] border border-rose-400/30 text-xs font-medium text-rose-100 hover:bg-rose-600/30 cursor-pointer shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Photo
          </button>
          <input
            type="text"
            value={graphicDraft.startsWith('data:') ? '' : graphicDraft}
            onChange={(e) => setGraphicDraft(e.target.value)}
            placeholder={
              graphicDraft.startsWith('data:')
                ? 'Uploaded image ready in preview'
                : 'Or paste https:// graphic URL'
            }
            className="flex-1 min-w-0 rounded-xl bg-black/50 border border-rose-500/30 px-3 py-2 text-xs text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
          />
        </div>

        {graphicError && (
          <p className="rounded-xl bg-rose-950/75 border border-rose-500/45 px-3 py-2 text-[11px] text-rose-100">
            {graphicError}
          </p>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || Boolean(graphicError)}
            onClick={() => void handleApplyGraphic()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            Apply Graphic
          </button>
          <button
            type="button"
            disabled={busy || (!initialGraphicUrl && !graphicDraft)}
            onClick={() => void handleDeleteGraphic()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border border-rose-400/40 bg-rose-950/50 text-rose-100 hover:bg-rose-800/60 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Photo
          </button>
        </div>
      </div>
    </div>
  );
}
