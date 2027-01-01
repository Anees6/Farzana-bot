import { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  Grid3X3,
  KeyRound,
  Loader2,
  LogOut,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { userApiFetch } from '../lib/client-api.ts';
import type { SecurityStatusDto } from './PrivacySecuritySection.tsx';
import { FaceScannerModal } from './FaceScannerModal.tsx';
import { PatternLockPad } from './PatternLockPad.tsx';
import { SuccessTickEffect } from './SuccessTickEffect.tsx';

interface AppLockGateProps {
  status: SecurityStatusDto;
  firebaseUser: FirebaseUser;
  onUnlocked: (unlockToken: string) => void;
  onRefreshStatus: () => void;
  onSignOut: () => void;
}

export function AppLockGate({
  status,
  firebaseUser,
  onUnlocked,
  onRefreshStatus,
  onSignOut,
}: AppLockGateProps) {
  const initialMethod: 'face' | 'pattern' = (() => {
    if (status.primaryMethod === 'pattern' && status.patternLockEnabled) return 'pattern';
    if (status.primaryMethod === 'face' && status.faceLockEnabled) return 'face';
    return status.faceLockEnabled ? 'face' : 'pattern';
  })();

  const [activeMethod, setActiveMethod] = useState<'face' | 'pattern'>(initialMethod);
  const [partialToken, setPartialToken] = useState<string | undefined>(undefined);
  const [stepNotice, setStepNotice] = useState<string | null>(null);
  const [faceScannerOpen, setFaceScannerOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState<number>(status.lockoutRemainingSec || 0);
  const [patternStatus, setPatternStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [busy, setBusy] = useState(false);
  const [unlockCelebration, setUnlockCelebration] = useState(false);

  const triggerUnlockWithEffect = (token: string, delayMs = 950) => {
    setUnlockCelebration(true);
    window.setTimeout(() => {
      onUnlocked(token);
    }, delayMs);
  };

  // Account Recovery panel state
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [disableLocksOnRecover, setDisableLocksOnRecover] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');

  const hasGoogle = firebaseUser.providerData.some((p) => p.providerId === 'google.com');
  const hasPassword = firebaseUser.providerData.some((p) => p.providerId === 'password');

  useEffect(() => {
    setLockoutSec(status.lockoutRemainingSec || 0);
  }, [status.lockoutRemainingSec]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = window.setInterval(() => {
      setLockoutSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [lockoutSec]);

  const handlePatternVerify = async (pattern: number[]): Promise<boolean> => {
    if (lockoutSec > 0) return false;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await userApiFetch('/api/security/unlock/pattern', {
        method: 'POST',
        body: JSON.stringify({ pattern, partialToken }),
      });
      const json = (await res.json()) as {
        unlocked?: boolean;
        unlockToken?: string;
        partialToken?: string;
        requiresSecondFactor?: 'face' | 'pattern';
        message?: string;
        error?: string;
        lockoutRemainingSec?: number;
      };
      if (!res.ok) {
        setPatternStatus('error');
        setErrorMsg(json.error || 'Incorrect pattern.');
        if (json.lockoutRemainingSec && json.lockoutRemainingSec > 0) {
          setLockoutSec(json.lockoutRemainingSec);
        }
        onRefreshStatus();
        return false;
      }

      setPatternStatus('success');
      if (json.unlocked && json.unlockToken) {
        triggerUnlockWithEffect(json.unlockToken, 920);
        return true;
      }

      if (json.requiresSecondFactor === 'face' && json.partialToken) {
        setPartialToken(json.partialToken);
        setStepNotice(json.message || 'Pattern verified! Complete Face Scan next.');
        setActiveMethod('face');
        setPatternStatus('idle');
        setFaceScannerOpen(true);
        return true;
      }
      return false;
    } catch {
      setPatternStatus('error');
      setErrorMsg('Network error verifying pattern.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRecoveryCodeUnlock = async () => {
    if (!recoveryCode.trim()) {
      setErrorMsg('Enter your recovery code.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await userApiFetch('/api/security/recovery/unlock', {
        method: 'POST',
        body: JSON.stringify({
          recoveryCode: recoveryCode.trim(),
          disableLocks: disableLocksOnRecover,
        }),
      });
      const json = (await res.json()) as {
        unlocked?: boolean;
        unlockToken?: string;
        error?: string;
      };
      if (!res.ok || !json.unlockToken) {
        setErrorMsg(json.error || 'Invalid recovery code.');
        return;
      }
      onRefreshStatus();
      triggerUnlockWithEffect(json.unlockToken, 850);
    } catch {
      setErrorMsg('Unable to verify recovery code.');
    } finally {
      setBusy(false);
    }
  };

  const handleFreshReauthUnlock = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (hasGoogle) {
        await reauthenticateWithPopup(auth.currentUser, googleAuthProvider);
      } else if (hasPassword && firebaseUser.email) {
        if (!reauthPassword.trim()) {
          setErrorMsg('Enter your account password to re-verify.');
          setBusy(false);
          return;
        }
        const cred = EmailAuthProvider.credential(firebaseUser.email, reauthPassword);
        await reauthenticateWithCredential(auth.currentUser, cred);
      } else {
        setErrorMsg('Sign out and sign back in to complete recovery.');
        setBusy(false);
        return;
      }
      await auth.currentUser.getIdToken(true);
      const res = await userApiFetch('/api/security/recovery/reauth-unlock', { method: 'POST' });
      const json = (await res.json()) as {
        unlocked?: boolean;
        unlockToken?: string;
        error?: string;
      };
      if (!res.ok || !json.unlockToken) {
        setErrorMsg(json.error || 'Re-authentication recovery failed.');
        return;
      }
      onRefreshStatus();
      triggerUnlockWithEffect(json.unlockToken, 850);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Re-authentication was cancelled or failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const canSwitchMethod =
    !status.requireBothLocks && status.faceLockEnabled && status.patternLockEnabled;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-gradient-to-b from-[#040712] via-[#0c040b] to-[#020205] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account Security Lock Screen"
    >
      {/* Subtle futuristic ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            'radial-gradient(circle at 20% 15%, rgba(56,189,248,0.22), transparent 45%), radial-gradient(circle at 80% 85%, rgba(244,63,94,0.24), transparent 48%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[390px] rounded-[30px] border border-sky-400/30 bg-black/75 backdrop-blur-2xl p-6 shadow-[0_25px_75px_rgba(0,0,0,0.85),0_0_45px_rgba(56,189,248,0.16)] space-y-5">
        {/* Identity & Status Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="relative">
            <div className="h-14 w-14 rounded-full overflow-hidden ring-2 ring-sky-400/60 bg-gradient-to-br from-sky-600/70 to-rose-700/70 flex items-center justify-center text-lg font-bold text-white shadow-[0_0_24px_rgba(56,189,248,0.35)]">
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={firebaseUser.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                (firebaseUser.displayName || firebaseUser.email || 'U').charAt(0).toUpperCase()
              )}
            </div>
            <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#090d1a] border border-sky-400/60 text-sky-300">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wide text-white uppercase">
              FARZANA Locked
            </h1>
            <p className="text-[11px] text-sky-100/75 mt-0.5 truncate max-w-[260px]">
              {firebaseUser.displayName || firebaseUser.email}
            </p>
          </div>
          {status.requireBothLocks && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
              Two-Step Lock: {partialToken ? 'Step 2 of 2' : 'Step 1 of 2'}
            </span>
          )}
        </div>

        {stepNotice && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/55 px-3 py-2 text-center text-[11px] text-emerald-100">
            {stepNotice}
          </div>
        )}

        {lockoutSec > 0 && (
          <div className="rounded-xl border border-red-500/45 bg-red-950/65 px-3 py-2.5 flex items-center gap-2 text-[11px] text-red-100">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
            <span>
              Temporarily paused for <strong>{lockoutSec}s</strong> after repeated failed attempts.
              Use Account Recovery below anytime.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/70 px-3 py-2 text-center text-[11px] text-rose-100">
            {errorMsg}
          </div>
        )}

        {/* Unlock Methods */}
        {!showRecovery ? (
          activeMethod === 'face' ? (
            <div className="flex flex-col items-center space-y-4 py-2">
              <div className="relative flex h-32 w-32 items-center justify-center rounded-full border-2 border-sky-400/50 bg-sky-950/25 bio-frame-dual-glow">
                <ScanFace className="h-14 w-14 text-sky-300" />
              </div>
              <p className="text-center text-xs text-white/80 leading-relaxed max-w-[260px]">
                Verify your live face with anti-spoof 3D liveness detection to unlock your account.
              </p>
              <button
                type="button"
                disabled={lockoutSec > 0}
                onClick={() => {
                  setErrorMsg(null);
                  setFaceScannerOpen(true);
                }}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-600 to-rose-600 text-xs font-bold uppercase tracking-wider text-white shadow-[0_0_24px_rgba(56,189,248,0.3)] disabled:opacity-45 cursor-pointer"
              >
                Scan Face to Unlock
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center py-1">
              <PatternLockPad
                mode="verify"
                disabled={busy || lockoutSec > 0}
                status={patternStatus}
                onComplete={handlePatternVerify}
              />
            </div>
          )
        ) : (
          /* Account Recovery Flow */
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <KeyRound className="h-4 w-4 text-emerald-300" />
              Account Recovery
            </div>
            <div className="space-y-2">
              <input
                type="text"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                className="w-full rounded-xl bg-black/60 border border-white/15 px-3 py-2 font-mono-tabular text-xs tracking-widest text-white outline-none focus:border-emerald-400"
              />
              <label className="flex items-center gap-2 text-[10.5px] text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={disableLocksOnRecover}
                  onChange={(e) => setDisableLocksOnRecover(e.target.checked)}
                  className="accent-emerald-500"
                />
                Also disable Face &amp; Pattern Lock after unlocking
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRecoveryCodeUnlock()}
                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Unlock with Recovery Code
              </button>
            </div>

            <div className="border-t border-white/10 pt-2.5 space-y-2">
              <p className="text-[10px] text-white/60 text-center">
                Or re-verify your login identity
              </p>
              {!hasGoogle && hasPassword && (
                <input
                  type="password"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Account password"
                  className="w-full rounded-xl bg-black/60 border border-white/15 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                />
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFreshReauthUnlock()}
                className="w-full py-2 rounded-xl bg-sky-600/30 border border-sky-400/40 text-xs font-semibold text-sky-100 hover:bg-sky-600/45 cursor-pointer"
              >
                {hasGoogle ? 'Re-verify with Google' : 'Re-verify with Password'}
              </button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
          {canSwitchMethod && !showRecovery && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setActiveMethod((m) => (m === 'face' ? 'pattern' : 'face'));
              }}
              className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 cursor-pointer"
            >
              {activeMethod === 'face' ? (
                <>
                  <Grid3X3 className="h-3.5 w-3.5" />
                  Use Pattern
                </>
              ) : (
                <>
                  <ScanFace className="h-3.5 w-3.5" />
                  Use Face
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowRecovery((prev) => !prev);
            }}
            className="text-emerald-300 hover:text-emerald-200 cursor-pointer"
          >
            {showRecovery ? 'Back to Lock' : 'Account Recovery'}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200 cursor-pointer ml-auto"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      <FaceScannerModal
        open={faceScannerOpen}
        mode="verify"
        partialToken={partialToken}
        onClose={() => setFaceScannerOpen(false)}
        onVerified={(res) => {
          setFaceScannerOpen(false);
          if (res.unlocked && res.unlockToken) {
            triggerUnlockWithEffect(res.unlockToken, 900);
            return;
          }
          if (res.requiresSecondFactor === 'pattern' && res.partialToken) {
            setPartialToken(res.partialToken);
            setStepNotice(res.message || 'Face verified! Draw your pattern to finish unlocking.');
            setActiveMethod('pattern');
            return;
          }
          onRefreshStatus();
        }}
      />

      {/* Full-Screen Celebratory Unlock Tick Burst */}
      {unlockCelebration && (
        <div
          className="bio-unlock-overlay fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-lg"
          aria-live="polite"
        >
          <SuccessTickEffect variant="unlock" size={140} label="Unlocked" />
        </div>
      )}
    </div>
  );
}
