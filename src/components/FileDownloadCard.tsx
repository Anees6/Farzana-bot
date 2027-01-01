import { useState } from 'react';
import {
  Archive,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FileType,
  FolderArchive,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';

export interface FileCardPayload {
  id: string;
  filename: string;
  format: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  pageCount?: number | null;
  fileCount?: number | null;
  downloadUrl: string;
  previewUrl?: string | null;
  expiresAt?: string;
  title?: string;
  subtitle?: string;
  entries?: Array<{ name: string; sizeBytes: number }>;
}

function formatFileSize(bytes: number): string {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function formatExpiryLabel(iso?: string): string | null {
  if (!iso) return null;
  const mins = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000));
  if (mins <= 0) return 'Expiring soon';
  return `Auto-cleans in ${mins}m`;
}

export function FileDownloadCard({ file }: { file: FileCardPayload }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fmt = (file.format || '').toUpperCase();
  const isPdf = fmt === 'PDF' || file.mimeType === 'application/pdf';
  const isZip = fmt === 'ZIP' || file.category === 'zip';
  const isSheet = fmt === 'XLSX' || fmt === 'CSV';
  const isImage = file.mimeType?.startsWith('image/');
  const expiryLabel = formatExpiryLabel(file.expiresAt);

  const accent = isPdf
    ? 'from-rose-500/20 via-red-500/10 to-black/40 border-rose-500/35'
    : isZip
      ? 'from-amber-500/20 via-orange-500/10 to-black/40 border-amber-500/35'
      : isSheet
        ? 'from-emerald-500/20 via-teal-500/10 to-black/40 border-emerald-500/35'
        : isImage
          ? 'from-violet-500/20 via-fuchsia-500/10 to-black/40 border-violet-500/35'
          : 'from-sky-500/20 via-cyan-500/10 to-black/40 border-sky-500/35';

  const iconBox = isPdf
    ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
    : isZip
      ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
      : isSheet
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
        : isImage
          ? 'bg-violet-500/20 text-violet-300 border-violet-400/40'
          : 'bg-sky-500/20 text-sky-300 border-sky-400/40';

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    try {
      const res = await fetch(file.downloadUrl);
      if (res.status === 410) {
        throw new Error('This file expired and was automatically deleted.');
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Download failed (${res.status}).`);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = file.filename || `download.${fmt.toLowerCase() || 'bin'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download file.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <div
        className={`rounded-2xl border bg-gradient-to-br p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-300 ${accent}`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${iconBox}`}
          >
            {isPdf ? (
              <FileText className="h-5 w-5" />
            ) : isZip ? (
              <FolderArchive className="h-5 w-5" />
            ) : isSheet ? (
              <FileSpreadsheet className="h-5 w-5" />
            ) : isImage ? (
              <ImageIcon className="h-5 w-5" />
            ) : (
              <FileType className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-white">
                {file.title || file.filename}
              </span>
              <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white/90">
                {fmt || 'FILE'}
              </span>
            </div>
            <p className="truncate text-[11px] text-white/65 mt-0.5">
              {file.subtitle || file.filename}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-white/75">
              <span>{formatFileSize(file.sizeBytes)}</span>
              {typeof file.pageCount === 'number' && file.pageCount > 0 && (
                <span>• {file.pageCount} {file.pageCount === 1 ? 'page' : 'pages'}</span>
              )}
              {typeof file.fileCount === 'number' && file.fileCount > 0 && (
                <span>• {file.fileCount} {file.fileCount === 1 ? 'file' : 'files'}</span>
              )}
              {expiryLabel && (
                <span className="inline-flex items-center gap-1 text-rose-200/80">
                  <Clock className="h-3 w-3" />
                  {expiryLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ZIP included files preview list */}
        {isZip && file.entries && file.entries.length > 0 && (
          <div className="mt-2.5 rounded-xl border border-white/10 bg-black/35 p-2 space-y-1 max-h-28 overflow-y-auto">
            {file.entries.slice(0, 10).map((entry) => (
              <div key={entry.name} className="flex items-center justify-between text-[10.5px] text-amber-100/85 gap-2">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Archive className="h-3 w-3 shrink-0 text-amber-300/80" />
                  <span className="truncate">{entry.name}</span>
                </span>
                <span className="shrink-0 text-white/50">{formatFileSize(entry.sizeBytes)}</span>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="mt-2 rounded-lg border border-red-400/40 bg-red-950/60 px-2.5 py-1.5 text-[10.5px] text-red-200">
            {error}
          </div>
        )}

        <div className="mt-3 flex items-center gap-2">
          {file.previewUrl && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-white/20 active:scale-[0.98]"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={downloading}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-3 py-2 text-[11px] font-semibold text-white shadow-[0_6px_18px_rgba(225,29,72,0.4)] transition hover:from-rose-500 hover:to-red-500 active:scale-[0.98] disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {downloading ? 'Downloading...' : `Download ${fmt || 'File'}`}
          </button>
        </div>
      </div>

      {/* Inline Preview Lightbox */}
      {previewOpen && file.previewUrl && (
        <div
          className="fixed inset-0 z-[120] flex flex-col bg-black/90 backdrop-blur-md p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex items-center justify-between gap-2 pb-2 text-white">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{file.title || file.filename}</p>
              <p className="text-[11px] text-white/60">
                {fmt} • {formatFileSize(file.sizeBytes)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={file.downloadUrl}
                download={file.filename}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" /> Save
              </a>
              <a
                href={file.previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs text-white"
                title="Open in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="rounded-lg border border-white/20 bg-white/10 p-1.5 text-white hover:bg-white/20"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-hidden rounded-xl border border-white/15 bg-white">
            {isImage ? (
              <div className="flex h-full w-full items-center justify-center bg-black p-2">
                <img
                  src={file.previewUrl}
                  alt={file.filename}
                  className="max-h-full max-w-full object-contain rounded-lg"
                />
              </div>
            ) : (
              <iframe
                src={file.previewUrl}
                title={file.filename}
                className="h-full w-full border-0"
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
