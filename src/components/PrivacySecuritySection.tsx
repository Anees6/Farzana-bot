import { useCallback, useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Grid3X3,
  History,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { userApiFetch } from '../lib/client-api.ts';
import { formatIstDateTime12h } from '../lib/ist-format.ts';
import type { FaceAngle, FaceSensitivity } from '../lib/biometric-match.ts';
import { FaceScannerModal } from './FaceScannerModal.tsx';
import { PatternLockPad } from './PatternLockPad.tsx';

export interface SecurityHistoryEntryDto {
  id: number;
  eventType: string;
  method: 'face' | 'pattern' | 'recovery' | 'system';
  success: boolean;
  confidencePct: number | null;
  details: string;
  createdAt: string;
}

export interface SecurityRegisteredAngleDto {
  angle: FaceAngle;
  qualityScore: number;
  verificationStatus: string;
  registeredAt: string;
  hasEncryptedPhoto: boolean;
}

export interface SecurityStatusDto {
  accountId: string;
  faceLockEnabled: boolean;
  patternLockEnabled: boolean;
  hasFaceRegistered: boolean;
  hasPatternSet: boolean;
  hasRecoveryCode: boolean;
  requireBothLocks: boolean;
  primaryMethod: 'face' | 'pattern';
  faceSensitivity: FaceSensitivity;
  retainPhotosConsent: boolean;
  biometricConsentAt: string | null;
  registeredAngles: SecurityRegisteredAngleDto[];
  failedAttempts: number;
  lockoutActive: boolean;
  lockoutRemainingSec: number;
  lastFaceSuccessAt: string | null;
  lastFaceFailureAt: string | null;
  lastPatternSuccessAt: string | null;
  lastPatternFailureAt: string | null;
  isLockedOnBoot: boolean;
  history: SecurityHistoryEntryDto[];
}

interface PrivacySecuritySectionProps {
  firebaseUser: FirebaseUser;
  onSecurityChanged?: () => void;
}

function formatEventTitle(entry: SecurityHistoryEntryDto): string {
  switch (entry.eventType) {
    case 'face_registered':
      return 'Face Profile Registered';
    case 'face_deleted':
      return 'Face Data Deleted';
    case 'face_verify_ok':
      return 'Face Unlock Verified';
    case 'face_verify_fail':
      return 'Face Unlock Failed';
    case 'spoof_detected':
      return 'Spoof Attempt Blocked';
    case 'pattern_set':
      return 'Pattern Lock Updated';
    case 'pattern_deleted':
      return 'Pattern Lock Removed';
    case 'pattern_verify_ok':
      return 'Pattern Unlock Verified';
    case 'pattern_verify_fail':
      return 'Pattern Unlock Failed';
    case 'recovery_code_regenerated':
      return 'Recovery Code Renewed';
    case 'recovery_used':
      return 'Account Recovery Unlock';
    case 'recovery_failed':
      return 'Recovery Code Rejected';
    case 'settings_updated':
      return 'Security Settings Changed';
    default:
      return entry.eventType.replace(/_/g, ' ');
  }
}

export function PrivacySecuritySection({
  firebaseUser,
  onSecurityChanged,
}: PrivacySecuritySectionProps) {
  const [status, setStatus] = useState<SecurityStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [patternModalOpen, setPatternModalOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmDeleteFace, setConfirmDeleteFace] = useState(false);
  const [confirmDeletePattern, setConfirmDeletePattern] = useState(false);
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await userApiFetch('/api/security/status');
      if (res.ok) {
        const json = (await res.json()) as SecurityStatusDto;
        setStatus(json);
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Could not load Privacy & Security status.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    void loadStatus();
  }, [firebaseUser, loadStatus]);

  const notifyUpdated = useCallback(async () => {
    await loadStatus();
    onSecurityChanged?.();
  }, [loadStatus, onSecurityChanged]);

  const updateSetting = async (patch: Record<string, unknown>, successText?: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await userApiFetch('/api/security/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not update setting.');
      }
      if (successText) setFeedback({ kind: 'ok', text: successText });
      await notifyUpdated();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFaceLock = () => {
    if (!status) return;
    if (!status.hasFaceRegistered) {
      setFaceModalOpen(true);
      return;
    }
    const next = !status.faceLockEnabled;
    void updateSetting(
      {
        faceLockEnabled: next,
        ...(!next && status.requireBothLocks ? { requireBothLocks: false } : {}),
      },
      next ? 'Face Lock enabled.' : 'Face Lock disabled.',
    );
  };

  const handleTogglePatternLock = () => {
    if (!status) return;
    if (!status.hasPatternSet) {
      setPatternModalOpen(true);
      return;
    }
    const next = !status.patternLockEnabled;
    void updateSetting(
      {
        patternLockEnabled: next,
        ...(!next && status.requireBothLocks ? { requireBothLocks: false } : {}),
      },
      next ? 'Pattern Lock enabled.' : 'Pattern Lock disabled.',
    );
  };

  const handleToggleBothLocks = () => {
    if (!status) return;
    const next = !status.requireBothLocks;
    if (next && (!status.hasFaceRegistered || !status.hasPatternSet)) {
      setFeedback({
        kind: 'err',
        text: 'Register both Face Lock and Pattern Lock first to require both.',
      });
      return;
    }
    void updateSetting(
      { requireBothLocks: next },
      next ? 'Both Face & Pattern Lock are now required.' : 'Dual-lock requirement turned off.',
    );
  };

  const handleSavePattern = async (pattern: number[]): Promise<boolean> => {
    setFeedback(null);
    try {
      const res = await userApiFetch('/api/security/pattern', {
        method: 'POST',
        body: JSON.stringify({ pattern, enableImmediately: true }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        recoveryCode?: string | null;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ kind: 'err', text: json.error || 'Could not save pattern.' });
        return false;
      }
      setFeedback({ kind: 'ok', text: 'Pattern Lock saved with salted encryption.' });
      setPatternModalOpen(false);
      if (json.recoveryCode) {
        setRevealedCode(json.recoveryCode);
        setCopiedCode(false);
      }
      await notifyUpdated();
      return true;
    } catch {
      setFeedback({ kind: 'err', text: 'Network error while saving pattern.' });
      return false;
    }
  };

  const handleDeleteFace = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await userApiFetch('/api/security/face', { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'Delete failed.');
      setConfirmDeleteFace(false);
      setFeedback({ kind: 'ok', text: 'Face biometric profile and photos permanently deleted.' });
      await notifyUpdated();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete face data.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePattern = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await userApiFetch('/api/security/pattern', { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'Remove failed.');
      setConfirmDeletePattern(false);
      setFeedback({ kind: 'ok', text: 'Pattern Lock disabled and removed.' });
      await notifyUpdated();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to remove pattern lock.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateRecovery = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await userApiFetch('/api/security/recovery/regenerate', { method: 'POST' });
      const json = (await res.json()) as { recoveryCode?: string; error?: string };
      if (!res.ok || !json.recoveryCode) {
        throw new Error(json.error || 'Could not regenerate recovery code.');
      }
      setRevealedCode(json.recoveryCode);
      setCopiedCode(false);
      setFeedback({ kind: 'ok', text: 'New recovery code generated. Save it safely.' });
      await notifyUpdated();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Recovery regeneration failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const hasEncryptedPhotos = Boolean(status?.registeredAngles.some((a) => a.hasEncryptedPhoto));

  const lastSuccessTs = (() => {
    if (!status) return null;
    const dates = [status.lastFaceSuccessAt, status.lastPatternSuccessAt].filter(
      Boolean,
    ) as string[];
    return dates.sort().reverse()[0] ?? null;
  })();

  const lastFailureTs = (() => {
    if (!status) return null;
    const dates = [status.lastFaceFailureAt, status.lastPatternFailureAt].filter(
      Boolean,
    ) as string[];
    return dates.sort().reverse()[0] ?? null;
  })();

  if (loading && !status) {
    return (
      <div className="rounded-xl bg-black/40 border border-sky-400/20 p-3 space-y-2">
        <div className="h-4 w-36 rounded bg-white/10 animate-pulse" />
        <div className="h-14 rounded-lg bg-white/[0.05] animate-pulse" />
        <div className="h-14 rounded-lg bg-white/[0.05] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Section Header */}
      <div className="rounded-xl bg-gradient-to-br from-[#081224]/90 via-black/60 to-[#1a0710]/85 border border-sky-400/30 p-2.5 space-y-2.5 shadow-[0_0_24px_rgba(56,189,248,0.12)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-300">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-semibold text-white truncate">
                Privacy &amp; Security
              </p>
              <p className="text-[9.5px] text-sky-200/75 truncate">
                Face Lock &amp; Pattern Lock
              </p>
            </div>
          </div>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide border ${
              status?.isLockedOnBoot
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/5 text-white/60'
            }`}
          >
            {status?.isLockedOnBoot ? 'Protected' : 'Unlocked'}
          </span>
        </div>

        {/* Status Summary Grid */}
        {status && (
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-0.5">
              <p className="text-sky-200/70">Face Lock</p>
              <p className="font-semibold text-white">
                {status.faceLockEnabled
                  ? 'Enabled'
                  : status.hasFaceRegistered
                    ? 'Disabled'
                    : 'Not Set'}
              </p>
              <p className="text-[9px] text-white/50">
                {status.registeredAngles.length}/5 angles encrypted
              </p>
            </div>
            <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-0.5">
              <p className="text-rose-200/70">Pattern Lock</p>
              <p className="font-semibold text-white">
                {status.patternLockEnabled
                  ? 'Enabled'
                  : status.hasPatternSet
                    ? 'Disabled'
                    : 'Not Set'}
              </p>
              <p className="text-[9px] text-white/50">
                {status.hasPatternSet ? 'Salted scrypt hash' : 'No pattern saved'}
              </p>
            </div>
          </div>
        )}

        {/* Last Verification & Failed Attempts Summary */}
        {status && (
          <div className="rounded-lg bg-black/35 border border-white/10 px-2 py-1.5 space-y-1 text-[9.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/60 flex items-center gap-1">
                <Clock className="h-3 w-3 text-emerald-300" />
                Last Unlock
              </span>
              <span className="text-white/85 font-mono-tabular">
                {lastSuccessTs ? formatIstDateTime12h(lastSuccessTs) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/60 flex items-center gap-1">
                <ShieldAlert className="h-3 w-3 text-rose-300" />
                Last Failed
              </span>
              <span className="text-rose-200/85 font-mono-tabular">
                {lastFailureTs ? formatIstDateTime12h(lastFailureTs) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-white/10">
              <span className="text-white/65">Failed Unlock Attempts</span>
              <span
                className={`font-semibold font-mono-tabular ${
                  status.failedAttempts > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {status.failedAttempts}
                {status.lockoutActive ? ` (Locked ${status.lockoutRemainingSec}s)` : ''}
              </span>
            </div>
          </div>
        )}

        {/* Inline Feedback */}
        {feedback && (
          <p
            className={`text-[10px] rounded-lg px-2 py-1.5 border ${
              feedback.kind === 'ok'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-100'
                : 'bg-rose-950/75 border-rose-500/40 text-rose-100'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* One-time Recovery Code Banner */}
        {revealedCode && (
          <div className="rounded-xl bg-emerald-950/55 border border-emerald-400/45 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-bold text-emerald-200">Save Recovery Code</p>
              <button
                type="button"
                onClick={() => setRevealedCode(null)}
                className="text-emerald-200/70 hover:text-white cursor-pointer"
                aria-label="Hide recovery code"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-black/55 px-2 py-1.5">
              <span className="font-mono-tabular text-[11px] font-bold tracking-wider text-emerald-300">
                {revealedCode}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(revealedCode);
                  setCopiedCode(true);
                }}
                className="inline-flex items-center gap-1 rounded bg-emerald-600/35 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-100 cursor-pointer"
              >
                {copiedCode ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {/* 1, 3, 5 — Face Lock Controls */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ScanFace className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-white leading-tight">Enable Face Lock</p>
                <p className="text-[9.5px] text-white/55 leading-tight">
                  3D liveness &amp; encrypted biometrics
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleFaceLock}
              className={`h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer relative ${
                status?.faceLockEnabled ? 'bg-sky-500' : 'bg-white/20'
              }`}
              aria-label="Enable Face Lock"
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                  status?.faceLockEnabled ? 'left-4' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setFaceModalOpen(true)}
              className="py-1.5 rounded-lg bg-sky-600/25 border border-sky-400/35 text-[10px] font-semibold text-sky-100 hover:bg-sky-600/40 cursor-pointer"
            >
              {status?.hasFaceRegistered ? 'Change Face Lock' : 'Set Up Face Lock'}
            </button>
            <button
              type="button"
              disabled={busy || !status?.faceLockEnabled}
              onClick={() =>
                void updateSetting(
                  { faceLockEnabled: false, requireBothLocks: false },
                  'Face Lock disabled.',
                )
              }
              className="py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[10px] font-medium text-white/80 hover:bg-white/15 disabled:opacity-40 cursor-pointer"
            >
              Disable Face Lock
            </button>
          </div>

          {/* Delete Biometric Face Registration */}
          {status?.hasFaceRegistered && (
            <div className="pt-1 border-t border-white/10">
              {!confirmDeleteFace ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFace(true)}
                  className="w-full py-1 rounded-md text-[9.5px] text-rose-300/90 hover:text-rose-200 hover:bg-rose-950/40 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete Face Registration Data
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFace(false)}
                    className="flex-1 py-1 rounded bg-white/10 text-[9.5px] text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteFace()}
                    className="flex-1 py-1 rounded bg-red-600 text-[9.5px] font-semibold text-white cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Optional Retained Photo Consent indicator */}
          {hasEncryptedPhotos && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void updateSetting(
                  { retainPhotosConsent: false },
                  'Stored encrypted face photos deleted.',
                )
              }
              className="w-full py-1 rounded-md border border-amber-400/25 bg-amber-950/30 text-[9.5px] text-amber-200 hover:bg-amber-900/40 cursor-pointer"
            >
              Remove Stored Encrypted Face Photos
            </button>
          )}
        </div>

        {/* 2, 4, 6 — Pattern Lock Controls */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Grid3X3 className="h-3.5 w-3.5 text-rose-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-white leading-tight">
                  Enable Pattern Lock
                </p>
                <p className="text-[9.5px] text-white/55 leading-tight">
                  3×3 animated unlock pattern
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleTogglePatternLock}
              className={`h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer relative ${
                status?.patternLockEnabled ? 'bg-rose-500' : 'bg-white/20'
              }`}
              aria-label="Enable Pattern Lock"
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                  status?.patternLockEnabled ? 'left-4' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPatternModalOpen(true)}
              className="py-1.5 rounded-lg bg-rose-600/25 border border-rose-400/35 text-[10px] font-semibold text-rose-100 hover:bg-rose-600/40 cursor-pointer"
            >
              {status?.hasPatternSet ? 'Change Pattern Lock' : 'Set Up Pattern Lock'}
            </button>
            <button
              type="button"
              disabled={busy || !status?.patternLockEnabled}
              onClick={() =>
                void updateSetting(
                  { patternLockEnabled: false, requireBothLocks: false },
                  'Pattern Lock disabled.',
                )
              }
              className="py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[10px] font-medium text-white/80 hover:bg-white/15 disabled:opacity-40 cursor-pointer"
            >
              Disable Pattern Lock
            </button>
          </div>

          {status?.hasPatternSet && (
            <div className="pt-1 border-t border-white/10">
              {!confirmDeletePattern ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePattern(true)}
                  className="w-full py-1 rounded-md text-[9.5px] text-rose-300/85 hover:bg-rose-950/40 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete Saved Pattern
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePattern(false)}
                    className="flex-1 py-1 rounded bg-white/10 text-[9.5px] text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeletePattern()}
                    className="flex-1 py-1 rounded bg-red-600 text-[9.5px] font-semibold text-white cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 11 — Enable Both Face & Pattern Lock */}
        <div className="flex items-center justify-between gap-2 rounded-lg bg-black/45 border border-white/10 px-2.5 py-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Lock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white leading-tight">
                Enable Both Face &amp; Pattern
              </p>
              <p className="text-[9.5px] text-white/55 leading-tight">
                Require two-step unlock together
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleBothLocks}
            className={`h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer relative ${
              status?.requireBothLocks ? 'bg-amber-500' : 'bg-white/20'
            }`}
            aria-label="Enable Both Face and Pattern Lock"
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                status?.requireBothLocks ? 'left-4' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        {/* 12 — Primary Unlock Method */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-1.5">
          <p className="text-[10.5px] font-medium text-white">Primary Unlock Method</p>
          <div className="grid grid-cols-2 gap-1.5">
            {(['face', 'pattern'] as const).map((method) => {
              const active = status?.primaryMethod === method;
              return (
                <button
                  key={method}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void updateSetting(
                      { primaryMethod: method },
                      `Primary unlock set to ${method === 'face' ? 'Face Lock' : 'Pattern Lock'}.`,
                    )
                  }
                  className={`py-1.5 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'border-sky-400/60 bg-sky-500/25 text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                  }`}
                >
                  {method === 'face' ? 'Face Lock' : 'Pattern Lock'}
                </button>
              );
            })}
          </div>
        </div>

        {/* 7 — Face Recognition Sensitivity */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-1.5">
          <p className="text-[10.5px] font-medium text-white">Face Recognition Sensitivity</p>
          <div className="grid grid-cols-3 gap-1">
            {(['low', 'medium', 'high'] as FaceSensitivity[]).map((lvl) => {
              const active = status?.faceSensitivity === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void updateSetting(
                      { faceSensitivity: lvl },
                      `Face sensitivity set to ${lvl.toUpperCase()}.`,
                    )
                  }
                  className={`py-1.5 rounded-lg text-[10px] font-semibold uppercase border transition-colors cursor-pointer ${
                    active
                      ? 'border-rose-400/60 bg-rose-500/25 text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>

        {/* 10 — Account Recovery */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10.5px] font-medium text-white">
              <KeyRound className="h-3.5 w-3.5 text-emerald-300" />
              Account Recovery
            </span>
            <span className="text-[9px] text-white/55">
              {status?.hasRecoveryCode ? 'Code active' : 'Not generated'}
            </span>
          </div>
          <p className="text-[9.5px] text-white/60 leading-snug">
            Generate a one-time recovery code or re-verify with your Google/Password login if locked out.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRegenerateRecovery()}
            className="w-full py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-400/35 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-600/35 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            {status?.hasRecoveryCode ? 'Regenerate Recovery Code' : 'Generate Recovery Code'}
          </button>
        </div>

        {/* 8 — Face Verification History */}
        <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="w-full flex items-center justify-between text-[10.5px] font-medium text-white cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-sky-300" />
              Face Verification History ({status?.history.length ?? 0})
            </span>
            <span className="text-[9.5px] text-sky-300">{showHistory ? 'Hide' : 'View'}</span>
          </button>

          {showHistory && status && (
            <div className="max-h-44 overflow-y-auto space-y-1 pt-1 border-t border-white/10">
              {status.history.length === 0 ? (
                <p className="text-[10px] text-white/45 py-2 text-center">No security activity yet.</p>
              ) : (
                status.history.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1.5 text-[9.5px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`font-semibold inline-flex items-center gap-1 ${
                          item.success ? 'text-emerald-200' : 'text-rose-200'
                        }`}
                      >
                        {item.success ? (
                          <Check className="h-2.5 w-2.5" />
                        ) : (
                          <AlertTriangle className="h-2.5 w-2.5" />
                        )}
                        {formatEventTitle(item)}
                      </span>
                      {typeof item.confidencePct === 'number' && (
                        <span className="font-mono-tabular text-[9px] text-sky-200/80">
                          {item.confidencePct}%
                        </span>
                      )}
                    </div>
                    <p className="text-white/55 leading-tight">{item.details}</p>
                    <p className="text-[8.5px] text-white/40 font-mono-tabular">
                      {formatIstDateTime12h(item.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3D Camera Face Scanner Registration Modal */}
      <FaceScannerModal
        open={faceModalOpen}
        mode="register"
        onClose={() => setFaceModalOpen(false)}
        onRegistered={(code) => {
          if (code) {
            setRevealedCode(code);
            setCopiedCode(false);
          }
          setFeedback({
            kind: 'ok',
            text: '5-angle Face Lock profile encrypted and activated.',
          });
          void notifyUpdated();
        }}
      />

      {/* Pattern Lock Setup / Change Modal */}
      {patternModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/88 backdrop-blur-xl p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Set Pattern Lock"
        >
          <div className="w-full max-w-[350px] rounded-[28px] border border-rose-400/35 bg-gradient-to-b from-[#120612] via-[#09040b] to-[#050308] p-5 shadow-[0_0_60px_rgba(244,63,94,0.22)]">
            <PatternLockPad
              mode="setup"
              onComplete={handleSavePattern}
              onCancel={() => setPatternModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
