import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { getOptionalIdToken } from '../lib/firebase.ts';
import type { FileCardPayload } from './FileDownloadCard.tsx';

interface ImageQuotaInfo {
  tier: string;
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  imageGenEnabled: boolean;
  imageEditEnabled: boolean;
  maxUploadMb: number;
  allowedFormats: string[];
  qualitySetting: 'standard' | 'high';
  fileExpiryMinutes: number;
  activeCoupon: {
    code: string;
    label: string;
    expiresAt: string | null;
  } | null;
}

interface ImageStudioCardProps {
  initialPrompt?: string;
  initialMode?: 'generate' | 'edit';
  guestSessionId?: string;
  conversationId?: string;
  onImageReady?: (file: FileCardPayload, mode: 'generate' | 'edit') => void;
}

const ASPECT_OPTIONS = ['1:1', '3:4', '4:3', '9:16', '16:9'] as const;

export function ImageStudioCard({
  initialPrompt = '',
  initialMode = 'generate',
  guestSessionId = '',
  conversationId = '',
  onImageReady,
}: ImageStudioCardProps) {
  const [mode, setMode] = useState<'generate' | 'edit'>(initialMode);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [aspectRatio, setAspectRatio] = useState<(typeof ASPECT_OPTIONS)[number]>('1:1');
  const [preserveIdentity, setPreserveIdentity] = useState(true);
  const [uploadedFile, setUploadedFile] = useState<{
    dataUrl: string;
    name: string;
    sizeBytes: number;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [stageText, setStageText] = useState('');
  const [resultFile, setResultFile] = useState<FileCardPayload | null>(null);
  const [resultPreview, setResultPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const [quota, setQuota] = useState<ImageQuotaInfo | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  const uploadRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const buildHeaders = useCallback(async () => {
    const token = await getOptionalIdToken().catch(() => null);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (guestSessionId) headers['X-Guest-Session-Id'] = guestSessionId;
    return headers;
  }, [guestSessionId]);

  const loadQuota = useCallback(async () => {
    try {
      const headers = await buildHeaders();
      const res = await fetch('/api/media/quota', { headers });
      const data = await res.json();
      if (res.ok && data.quota) setQuota(data.quota);
    } catch {
      // ignore offline quota check
    }
  }, [buildHeaders]);

  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    const maxBytes = (quota?.maxUploadMb ?? 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(`Image exceeds ${quota?.maxUploadMb ?? 10} MB limit.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedFile({
          dataUrl: reader.result,
          name: file.name,
          sizeBytes: file.size,
        });
        setMode('edit');
      }
    };
    reader.onerror = () => setError('Could not read selected image.');
    reader.readAsDataURL(file);
  };

  const handleRedeemCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponBusy(true);
    setCouponMsg(null);
    try {
      const headers = await buildHeaders();
      const res = await fetch('/api/media/redeem-coupon', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: couponCode.trim(), guestSessionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponMsg(data.error || 'Could not redeem coupon.');
      } else {
        setCouponMsg(data.message || 'Coupon applied!');
        setCouponCode('');
        if (data.quota) setQuota(data.quota);
      }
    } catch {
      setCouponMsg('Network error redeeming coupon.');
    } finally {
      setCouponBusy(false);
    }
  };

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setError(mode === 'edit' ? 'Describe how you want to edit the photo.' : 'Enter a prompt to generate an image.');
      return;
    }
    if (mode === 'edit' && !uploadedFile) {
      setError('Upload or capture a photo first to edit it.');
      return;
    }
    setError(null);
    setGenerating(true);
    setStageText(mode === 'edit' ? 'Checking photo & quota...' : 'Checking quota & starting generator...');
    try {
      const headers = await buildHeaders();
      setStageText(
        mode === 'edit'
          ? 'Applying edits while preserving identity...'
          : 'Generating image with Gemini...',
      );
      const endpoint = mode === 'edit' ? '/api/images/edit' : '/api/images/generate';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: cleanPrompt,
          aspectRatio,
          preserveIdentity,
          sourceDataUrl: mode === 'edit' ? uploadedFile?.dataUrl : undefined,
          guestSessionId,
          conversationId,
        }),
      });
      const data = await res.json();
      if (data.quota) setQuota(data.quota);
      if (!res.ok) {
        throw new Error(data.error || `Generation failed (${res.status}).`);
      }
      if (data.file) {
        setResultFile(data.file);
        setResultPreview(data.file.previewUrl || data.file.downloadUrl);
        onImageReady?.(data.file, mode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate image.');
    } finally {
      setGenerating(false);
      setStageText('');
    }
  };

  return (
    <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#190911]/95 via-[#0d0810]/95 to-[#120b18]/95 p-3.5 text-white shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl">
      {/* Header + Mode Switch */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-fuchsia-600 shadow-lg">
            {mode === 'edit' ? <Wand2 className="h-4 w-4 text-white" /> : <Sparkles className="h-4 w-4 text-white" />}
          </div>
          <div>
            <p className="text-[12.5px] font-semibold leading-tight">AI Image Studio</p>
            <p className="text-[10px] text-rose-200/70 leading-tight">
              {quota?.qualitySetting === 'high' ? 'High Quality (Nano Banana 3)' : 'Fast Studio (Gemini Image)'}
            </p>
          </div>
        </div>
        <div className="flex rounded-xl bg-white/5 p-0.5 border border-white/10">
          <button
            type="button"
            onClick={() => setMode('generate')}
            className={`rounded-lg px-2.5 py-1 text-[10.5px] font-medium transition ${
              mode === 'generate' ? 'bg-rose-600 text-white shadow' : 'text-white/65 hover:text-white'
            }`}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setMode('edit')}
            className={`rounded-lg px-2.5 py-1 text-[10.5px] font-medium transition ${
              mode === 'edit' ? 'bg-rose-600 text-white shadow' : 'text-white/65 hover:text-white'
            }`}
          >
            Edit Photo
          </button>
        </div>
      </div>

      {/* Live Quota Readout */}
      {quota && (
        <div className="mt-2.5 rounded-xl border border-white/10 bg-black/35 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              Today:{' '}
              <strong className={quota.dailyRemaining > 0 ? 'text-emerald-300' : 'text-red-300'}>
                {quota.dailyRemaining}/{quota.dailyLimit}
              </strong>{' '}
              left
            </span>
            <span>
              Month:{' '}
              <strong className={quota.monthlyRemaining > 0 ? 'text-sky-300' : 'text-red-300'}>
                {quota.monthlyRemaining}/{quota.monthlyLimit}
              </strong>{' '}
              left
            </span>
            {quota.activeCoupon && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-amber-200 border border-amber-400/30">
                <Ticket className="h-2.5 w-2.5" />
                {quota.activeCoupon.code}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCouponOpen((v) => !v)}
            className="text-rose-300 hover:text-rose-200 font-semibold underline-offset-2 hover:underline"
          >
            {couponOpen ? 'Hide coupon' : 'Use coupon'}
          </button>
        </div>
      )}

      {couponOpen && (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="Enter image coupon code"
            className="flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/40 focus:border-rose-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleRedeemCoupon()}
            disabled={couponBusy}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-60"
          >
            {couponBusy ? '...' : 'Apply'}
          </button>
        </div>
      )}
      {couponMsg && <p className="mt-1 text-[10px] text-amber-200">{couponMsg}</p>}

      {/* Photo Upload / Camera Capture Interface */}
      <input
        ref={uploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />

      {mode === 'edit' && (
        <div className="mt-2.5">
          {uploadedFile ? (
            <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black/50 p-2 flex items-center gap-2.5">
              <img
                src={uploadedFile.dataUrl}
                alt="Uploaded reference"
                className="h-16 w-16 rounded-lg object-cover border border-white/15"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-medium text-white">{uploadedFile.name}</p>
                <p className="text-[10px] text-emerald-300 inline-flex items-center gap-1 mt-0.5">
                  <CheckCircle2 className="h-3 w-3" /> Ready for AI edit
                </p>
                <label className="mt-1 flex items-center gap-1.5 text-[10px] text-white/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preserveIdentity}
                    onChange={(e) => setPreserveIdentity(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Preserve original face identity
                </label>
              </div>
              <button
                type="button"
                onClick={() => setUploadedFile(null)}
                className="rounded-lg bg-white/10 p-1.5 text-white/75 hover:bg-red-500/30 hover:text-white"
                aria-label="Remove uploaded image"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => uploadRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-rose-400/50 bg-rose-500/10 py-3 text-[11px] font-medium text-rose-100 hover:bg-rose-500/20 transition"
              >
                <Upload className="h-4 w-4" /> Upload Photo
              </button>
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400/50 bg-sky-500/10 py-3 text-[11px] font-medium text-sky-100 hover:bg-sky-500/20 transition"
              >
                <Camera className="h-4 w-4" /> Camera Photo
              </button>
            </div>
          )}
        </div>
      )}

      {/* Prompt & Settings */}
      <textarea
        rows={2}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={
          mode === 'edit'
            ? 'Describe edits (e.g., change background to Munnar misty hills, studio lighting)...'
            : 'Describe the image you want to create...'
        }
        className="mt-2.5 w-full resize-none rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-[12px] text-white placeholder:text-white/40 focus:border-rose-400 focus:outline-none"
      />

      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {ASPECT_OPTIONS.map((ar) => (
            <button
              key={ar}
              type="button"
              onClick={() => setAspectRatio(ar)}
              className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                aspectRatio === ar
                  ? 'bg-white/20 text-white border border-rose-400/60'
                  : 'bg-white/5 text-white/60 border border-transparent hover:text-white'
              }`}
            >
              {ar}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-fuchsia-600 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-[0_6px_20px_rgba(244,63,94,0.45)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
        >
          {generating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5" />
          )}
          {generating ? 'Working...' : mode === 'edit' ? 'Edit' : 'Generate'}
        </button>
      </div>

      {/* Real Processing Indicator (NO fake percentage!) */}
      {generating && (
        <div className="mt-3 rounded-xl border border-rose-400/30 bg-rose-950/30 p-3 flex items-center gap-2.5 animate-pulse">
          <Loader2 className="h-4 w-4 animate-spin text-rose-300 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-rose-100">{stageText || 'Generating...'}</p>
            <p className="text-[9.5px] text-white/55">Real server generation in progress — please hold on.</p>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-2.5 rounded-xl border border-red-400/40 bg-red-950/55 px-3 py-2 text-[11px] text-red-100">
          {error}
        </div>
      )}

      {/* Final Generated / Edited Preview */}
      {resultPreview && resultFile && !generating && (
        <div className="mt-3 space-y-2">
          <div className="group relative overflow-hidden rounded-xl border border-white/15 bg-black">
            <img
              src={resultPreview}
              alt={prompt || 'Generated image'}
              className="w-full max-h-72 object-contain transition-transform duration-500 group-hover:scale-[1.02]"
            />
            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              className="absolute right-2 top-2 rounded-lg bg-black/70 p-1.5 text-white border border-white/20 hover:bg-black"
              aria-label="Open fullscreen"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate
            </button>
            <a
              href={resultFile.downloadUrl}
              download={resultFile.filename}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>
          </div>
        </div>
      )}

      {fullscreenOpen && resultPreview && (
        <div
          className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/95 p-4"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setFullscreenOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
            aria-label="Close fullscreen preview"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={resultPreview}
            alt="Fullscreen generated preview"
            className="max-h-[85vh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
          />
          {resultFile && (
            <a
              href={resultFile.downloadUrl}
              download={resultFile.filename}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="h-4 w-4" /> Download {resultFile.format}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
