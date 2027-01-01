import { useEffect, useState, type FormEvent } from 'react';
import {
  linkWithPopup,
  sendPasswordResetEmail,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  Palette,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { auth, authFetch, googleAuthProvider } from '../lib/firebase.ts';
import { userApiFetch } from '../lib/client-api.ts';
import { formatIstDateTime12h } from '../lib/ist-format.ts';
import { ThemeCustomizer } from './ThemeCustomizer.tsx';
import { SocialLoginSection } from './SocialLoginSection.tsx';
import type {
  AppThemeConfig,
  UserDeviceSessionDto,
  UserEntitlementsDto,
  UserPreferencesDto,
  UserProfile,
} from '../types.ts';

function formatMinutesSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export type UserSheetTab = 'account' | 'plan' | 'security' | 'theme';

interface UserCouponSheetProps {
  open: boolean;
  initialTab?: UserSheetTab;
  onClose: () => void;
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  remainingSeconds: number;
  couponsEnabled: boolean;
  subscriptionsEnabled?: boolean;
  googleLoginEnabled?: boolean;
  facebookLoginEnabled?: boolean;
  preferences: UserPreferencesDto;
  userTheme?: AppThemeConfig | null;
  adminTheme?: AppThemeConfig | null;
  entitlements?: UserEntitlementsDto | null;
  themeSaving?: boolean;
  onSaveUserTheme?: (theme: AppThemeConfig) => Promise<void> | void;
  onClearUserTheme?: () => Promise<void> | void;
  onDeleteUserWallpaper?: () => Promise<void> | void;
  onUpdatePrefs: (patch: Partial<UserPreferencesDto>) => Promise<void> | void;
  onRedeemed: (user: UserProfile, remainingSeconds: number) => void;
  onSignOut: () => void;
  onSignIn: () => void;
  onOpenAdmin: () => void;
  onSecurityChanged?: () => void;
}

export function UserCouponSheet({
  open,
  initialTab = 'account',
  onClose,
  firebaseUser,
  profile,
  remainingSeconds,
  couponsEnabled,
  subscriptionsEnabled: subscriptionsEnabledProp,
  googleLoginEnabled = true,
  facebookLoginEnabled = true,
  preferences,
  userTheme = null,
  adminTheme = null,
  entitlements = null,
  themeSaving = false,
  onSaveUserTheme,
  onClearUserTheme,
  onDeleteUserWallpaper,
  onUpdatePrefs,
  onRedeemed,
  onSignOut,
  onSignIn,
  onOpenAdmin,
  onSecurityChanged,
}: UserCouponSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [activeTab, setActiveTab] = useState<UserSheetTab>(initialTab);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Permanent account deletion state
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Security tab state
  const [newPassword, setNewPassword] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [sessions, setSessions] = useState<UserDeviceSessionDto[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Mount/unmount with smooth slide + spin-close animation
  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setActiveTab(initialTab);
      setSuccessMsg(null);
      setErrorMsg(null);
      setConfirmDeleteAccount(false);
    } else if (rendered) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 290);
      return () => window.clearTimeout(t);
    }
  }, [open, initialTab, rendered]);

  const requestAnimatedClose = (after?: () => void) => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      onClose();
      after?.();
    }, 290);
  };

  const loadSessions = async () => {
    if (!firebaseUser) return;
    setSessionsLoading(true);
    try {
      const res = await userApiFetch('/api/me/sessions');
      if (res.ok) {
        const json = (await res.json()) as { sessions: UserDeviceSessionDto[] };
        setSessions(json.sessions ?? []);
      }
    } catch {
      // non-fatal
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (!rendered || !firebaseUser || activeTab !== 'security') return;
    void loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered, firebaseUser, activeTab]);

  const subscriptionsEnabled =
    entitlements?.subscriptionsEnabled !== undefined
      ? entitlements.subscriptionsEnabled !== false
      : subscriptionsEnabledProp !== false;

  // Guard disallowed tabs (Security only after login; Plan hidden when subscriptions OFF; Theme unlocked when OFF or via active plan)
  useEffect(() => {
    if (!rendered) return;
    const themeUnlocked = Boolean(
      !subscriptionsEnabled ||
        (entitlements &&
          (entitlements.themeStylePermanent ||
            (entitlements.themeStyleUnlockedUntil &&
              new Date(entitlements.themeStyleUnlockedUntil).getTime() > Date.now()))),
    );
    if (activeTab === 'security' && !firebaseUser) {
      setActiveTab('account');
    } else if (activeTab === 'plan' && !subscriptionsEnabled) {
      setActiveTab('account');
    } else if (activeTab === 'theme' && !themeUnlocked) {
      setActiveTab(subscriptionsEnabled ? 'plan' : 'account');
    }
  }, [rendered, activeTab, entitlements, firebaseUser, subscriptionsEnabled]);

  if (!rendered) return null;

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password'),
  );
  const hasGoogleProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'google.com'),
  );

  const hasActiveThemePlan = Boolean(
    entitlements &&
      (entitlements.themeStylePermanent ||
        (entitlements.themeStyleUnlockedUntil &&
          new Date(entitlements.themeStyleUnlockedUntil).getTime() > Date.now())),
  );
  const hasActiveBrowserPlan = Boolean(
    entitlements &&
      (entitlements.browserAccessPermanent ||
        (entitlements.browserAccessUnlockedUntil &&
          new Date(entitlements.browserAccessUnlockedUntil).getTime() > Date.now())),
  );
  const hasAnyActivePlan = Boolean(
    hasActiveThemePlan || hasActiveBrowserPlan || entitlements?.activePlanName,
  );
  const showPlanTab = subscriptionsEnabled;
  const showThemeTab = !subscriptionsEnabled || hasActiveThemePlan;
  const showSecurityTab = Boolean(firebaseUser);

  const visibleTabs: Array<{ id: UserSheetTab; label: string; icon: typeof User }> = [
    { id: 'account', label: 'Account', icon: User },
    ...(showPlanTab
      ? [{ id: 'plan' as const, label: showThemeTab ? 'Plan' : 'Subscription', icon: Crown }]
      : []),
    ...(showThemeTab ? [{ id: 'theme' as const, label: 'Theme', icon: Palette }] : []),
    ...(showSecurityTab ? [{ id: 'security' as const, label: 'Security', icon: KeyRound }] : []),
  ];

  const tabGridClass =
    visibleTabs.length === 1
      ? 'grid-cols-1'
      : visibleTabs.length === 2
        ? 'grid-cols-2'
        : visibleTabs.length === 3
          ? 'grid-cols-3'
          : 'grid-cols-4';

  const effectiveActiveTab: UserSheetTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'account';

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      setErrorMsg('4 അക്ക കൂപ്പൺ നമ്പർ നൽകുക.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await authFetch('/api/coupons/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: cleaned }),
      });
      const json = (await res.json()) as {
        minutesAdded?: number;
        unlockedThemeStyle?: boolean;
        unlockedBrowserAccess?: boolean;
        accessDurationDays?: number;
        planName?: string | null;
        user?: UserProfile;
        remainingSeconds?: number;
        error?: string;
      };
      if (!res.ok || !json.user) {
        throw new Error(json.error || 'കൂപ്പൺ apply ചെയ്യാൻ കഴിഞ്ഞില്ല.');
      }
      const parts: string[] = [];
      if ((json.minutesAdded ?? 0) > 0) parts.push(`+${json.minutesAdded} മിനിറ്റ്`);
      if (json.unlockedThemeStyle) parts.push('Theme & Style');
      if (json.unlockedBrowserAccess) parts.push('AI Browser');
      const durLabel =
        json.unlockedThemeStyle || json.unlockedBrowserAccess
          ? json.accessDurationDays === 0
            ? ' (Lifetime)'
            : ` (${json.accessDurationDays ?? 30} days)`
          : '';
      setSuccessMsg(`${parts.join(' + ') || 'കൂപ്പൺ'}${durLabel} വിജയകരമായി ആക്ടിവേറ്റ് ചെയ്തു!`);
      setCode('');
      onRedeemed(json.user, json.remainingSeconds ?? 0);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Redemption failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePermanentDeleteAccount = async () => {
    if (!firebaseUser) return;
    setDeleteBusy(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/me/account', { method: 'DELETE' });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Account delete ചെയ്യാൻ കഴിഞ്ഞില്ല.');
      }
      onSignOut();
      requestAnimatedClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!auth.currentUser) return;
    if (newPassword.trim().length < 6) {
      setErrorMsg('Minimum 6 characters required for new password.');
      return;
    }
    setSecBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updatePassword(auth.currentUser, newPassword.trim());
      setNewPassword('');
      setSuccessMsg('Password updated successfully.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not update password. Try sending a reset email instead.',
      );
    } finally {
      setSecBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!firebaseUser?.email) return;
    setSecBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      setSuccessMsg(`Password reset email sent to ${firebaseUser.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleLinkGoogle = async () => {
    if (!auth.currentUser) return;
    setSecBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await linkWithPopup(auth.currentUser, googleAuthProvider);
      setSuccessMsg('Google account linked successfully.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not link Google account.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleRevokeSession = async (id: number) => {
    try {
      const res = await userApiFetch(`/api/me/sessions/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, isActive: false } : s)));
        setSuccessMsg('Device signed out.');
      }
    } catch {
      setErrorMsg('Unable to sign out that device.');
    }
  };

  const handleLogoutOthers = async () => {
    setSecBusy(true);
    try {
      const res = await userApiFetch('/api/me/sessions/logout-others', { method: 'POST' });
      if (res.ok) {
        setSessions((prev) => prev.map((s) => (s.isCurrent ? s : { ...s, isActive: false })));
        setSuccessMsg('Signed out from all other devices.');
      }
    } catch {
      setErrorMsg('Unable to sign out other devices.');
    } finally {
      setSecBusy(false);
    }
  };

  const renderToggleRow = (
    label: string,
    description: string,
    checked: boolean,
    onToggle: () => void,
  ) => (
    <div className="flex items-center justify-between gap-2.5 rounded-xl bg-black/40 border border-white/10 px-2.5 py-2">
      <div className="min-w-0">
        <p className="text-[11.5px] font-medium text-white leading-tight">{label}</p>
        <p className="text-[10px] text-rose-200/65 leading-tight mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        className={`h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer relative ${
          checked ? 'bg-rose-600' : 'bg-white/20'
        }`}
        aria-label={label}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? 'left-4' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div
      className="absolute inset-x-0 top-12 bottom-0 z-40 flex items-stretch justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="User profile and settings drawer"
    >
      {/* Subtle backdrop */}
      <button
        type="button"
        aria-label="Close profile drawer"
        onClick={() => requestAnimatedClose()}
        className={`absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-default ${
          closing ? 'animate-profile-backdrop-out' : 'animate-profile-backdrop-in'
        }`}
      />

      {/* Right-docked, compact drawer seamlessly fused into header top & touching bottom edge */}
      <aside
        className={`profile-drawer-surface relative z-10 flex h-full w-[82%] max-w-[320px] flex-col rounded-bl-[24px] overflow-hidden ${
          closing ? 'animate-profile-drawer-out' : 'animate-profile-drawer-in'
        }`}
      >
        {/* Top seamless blended header strip */}
        <div className="flex shrink-0 items-center justify-between gap-2.5 px-3.5 pt-2.5 pb-3 border-b border-rose-500/15 bg-gradient-to-b from-[rgba(28,6,13,0.98)] to-transparent">
          {firebaseUser ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-full overflow-hidden ring-2 ring-rose-500/60 shrink-0 bg-gradient-to-br from-rose-600 to-red-950 flex items-center justify-center text-xs font-semibold text-white">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>
                    {(firebaseUser.displayName || firebaseUser.email || 'U')
                      .charAt(0)
                      .toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {firebaseUser.displayName || 'User'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-rose-600/80 to-red-950 ring-1 ring-rose-400/50 flex items-center justify-center shrink-0">
                <User className="h-4 w-4 text-rose-100" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Profile</p>
                <p className="text-[10px] text-rose-200/65">Sign in &amp; Settings</p>
              </div>
            </div>
          )}

          {/* Stylish spinning Close button */}
          <button
            type="button"
            onClick={() => requestAnimatedClose()}
            aria-label="Close"
            className={`group flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-rose-500/25 to-red-900/40 border border-rose-400/40 text-rose-100 hover:text-white hover:border-rose-300 transition-all cursor-pointer shrink-0 shadow-[0_0_16px_-4px_rgba(244,63,94,0.55)] ${
              closing ? 'animate-close-spin-out' : 'hover:rotate-90 duration-300'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Inner Body */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          {/* Tabs: Subscription hidden when off; Theme shown when unlocked or subscriptions off; Security only after login */}
          <div
            className={`grid gap-1 rounded-xl bg-black/45 border border-rose-500/20 p-1 ${tabGridClass}`}
          >
            {visibleTabs.map((item) => {
              const Icon = item.icon;
              const active = effectiveActiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-0.5 text-[9.5px] font-semibold transition-colors cursor-pointer min-w-0 ${
                    active
                      ? 'bg-gradient-to-r from-rose-600/90 to-red-700/90 text-white shadow'
                      : 'text-rose-200/75 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate w-full text-center leading-tight">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Inline feedback */}
          {errorMsg && (
            <p className="text-[10.5px] text-rose-100 bg-rose-950/80 border border-rose-500/40 rounded-xl px-2.5 py-2">
              {errorMsg}
            </p>
          )}
          {successMsg && (
            <p className="text-[10.5px] text-emerald-100 bg-emerald-950/65 border border-emerald-500/40 rounded-xl px-2.5 py-2">
              {successMsg}
            </p>
          )}

          {/* ===== TAB 1: ACCOUNT ===== */}
          {effectiveActiveTab === 'account' &&
            (!firebaseUser ? (
              <SocialLoginSection
                googleLoginEnabled={googleLoginEnabled}
                facebookLoginEnabled={facebookLoginEnabled}
                onGoogleSignIn={() =>
                  requestAnimatedClose(() => {
                    onSignIn();
                  })
                }
                onAuthSuccess={() => {
                  requestAnimatedClose();
                }}
                onError={(msg) => setErrorMsg(msg)}
                onSuccess={(msg) => setSuccessMsg(msg)}
              />
            ) : (
              <div className="space-y-3">
                {/* Total Spoken & Coupon box — ONLY shown when Admin enables Coupons */}
                {couponsEnabled && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-black/40 border border-rose-500/20 p-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1 text-[10px] text-rose-200/70">
                          <Clock className="h-3 w-3" />
                          Total Spoken
                        </div>
                        <p className="font-mono-tabular text-xs font-semibold text-white">
                          {formatMinutesSeconds(profile?.totalSecondsUsed ?? 0)}
                        </p>
                      </div>
                      <div className="space-y-0.5 border-l border-rose-500/20 pl-2.5">
                        <p className="text-[10px] text-rose-200/70">Remaining</p>
                        <p className="font-mono-tabular text-xs font-semibold text-rose-300">
                          {formatMinutesSeconds(remainingSeconds)}
                        </p>
                      </div>
                    </div>

                    {entitlements && (entitlements.activePlanName || entitlements.themeStyleUnlockedUntil || entitlements.themeStylePermanent || entitlements.browserAccessUnlockedUntil || entitlements.browserAccessPermanent) && (
                      <div className="rounded-xl bg-black/40 border border-emerald-500/25 px-3 py-2 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                          {entitlements.activePlanName || 'Active Feature Access'}
                        </p>
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {(entitlements.themeStylePermanent || (entitlements.themeStyleUnlockedUntil && new Date(entitlements.themeStyleUnlockedUntil).getTime() > Date.now())) && (
                            <span className="rounded-md bg-rose-500/20 border border-rose-400/35 px-1.5 py-0.5 text-rose-100">
                              Theme {entitlements.themeStylePermanent ? '· Lifetime' : `· till ${new Date(entitlements.themeStyleUnlockedUntil!).toLocaleDateString()}`}
                            </span>
                          )}
                          {(entitlements.browserAccessPermanent || (entitlements.browserAccessUnlockedUntil && new Date(entitlements.browserAccessUnlockedUntil).getTime() > Date.now())) && (
                            <span className="rounded-md bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 text-sky-100">
                              AI Browser {entitlements.browserAccessPermanent ? '· Lifetime' : `· till ${new Date(entitlements.browserAccessUnlockedUntil!).toLocaleDateString()}`}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <form onSubmit={(e) => void handleRedeem(e)} className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-100">
                        <Ticket className="h-3.5 w-3.5 text-rose-400" />
                        Apply 4-Digit Coupon Code
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="0000"
                          className="flex-1 min-w-0 rounded-xl bg-black/50 border border-rose-500/30 px-3 py-2 text-center font-mono-tabular text-lg tracking-[0.35em] text-white placeholder:text-rose-200/25 focus:outline-none focus:border-rose-400"
                        />
                        <button
                          type="submit"
                          disabled={busy || code.length !== 4}
                          className="py-2.5 px-3.5 rounded-xl text-[11px] font-semibold text-white bg-gradient-to-br from-rose-500 to-red-700 hover:brightness-110 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          {busy ? '...' : 'Apply'}
                        </button>
                      </div>
                    </form>
                  </>
                )}

                <button
                  type="button"
                  onClick={() =>
                    requestAnimatedClose(() => {
                      onSignOut();
                    })
                  }
                  className="w-full py-2 rounded-xl text-[11.5px] font-medium text-rose-200/85 hover:text-white border border-white/10 hover:bg-white/[0.06] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>

                {/* Permanent User Account Delete (2-step confirmation) */}
                <div className="rounded-xl border border-red-500/35 bg-red-950/35 p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-200">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                    Delete Account
                  </div>
                  {!confirmDeleteAccount ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(true)}
                      className="w-full py-1.5 rounded-lg text-[11px] font-semibold text-red-100 border border-red-500/45 bg-red-900/40 hover:bg-red-800/60 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Account Permanently
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[10px] text-red-100 leading-relaxed">
                        Permanently deletes your account, chats, saved settings, and devices. Cannot be undone!
                      </p>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAccount(false)}
                          className="flex-1 py-1.5 rounded-lg text-[10.5px] text-white bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deleteBusy}
                          onClick={() => void handlePermanentDeleteAccount()}
                          className="flex-1 py-1.5 rounded-lg text-[10.5px] font-semibold text-white bg-red-600 hover:bg-red-500 cursor-pointer inline-flex items-center justify-center gap-1"
                        >
                          {deleteBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                          Confirm
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

          {/* ===== TAB 2: SUBSCRIPTION PLAN (hidden completely when Admin turns Subscriptions OFF) ===== */}
          {effectiveActiveTab === 'plan' && showPlanTab && (
            <div className="space-y-3">
              {/* Header & Active Plan Status */}
              <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-950/60 via-black/70 to-black/80 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300 shrink-0">
                      <Crown className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">Subscription Plan</p>
                      <p className="text-[10px] text-rose-200/70 truncate">
                        {hasAnyActivePlan
                          ? entitlements?.activePlanName || 'Active Plan'
                          : 'No active plan'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold shrink-0 border ${
                      entitlements?.isAdmin
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : hasAnyActivePlan
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/[0.06] border-white/15 text-rose-200/75'
                    }`}
                  >
                    {entitlements?.isAdmin ? 'Admin · Free' : hasAnyActivePlan ? 'Active' : 'Free'}
                  </span>
                </div>

                {entitlements && !entitlements.isAdmin && !hasActiveBrowserPlan && !entitlements.browserRequiresPlan && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-2.5 py-1.5 text-[10px]">
                    <span className="inline-flex items-center gap-1.5 text-rose-100/85">
                      <Globe className="h-3 w-3 text-sky-300" />
                      Free AI Browser
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        (entitlements.browserFreeRemaining ?? 5) > 0
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {entitlements.browserFreeRemaining ?? 5}/{entitlements.browserFreeLimit ?? 5} left
                    </span>
                  </div>
                )}

                {(hasActiveThemePlan || hasActiveBrowserPlan) && (
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10 text-[10px]">
                    {hasActiveThemePlan && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-rose-100">
                        <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                        Theme{' '}
                        {entitlements?.themeStylePermanent
                          ? '· Lifetime'
                          : `· till ${new Date(entitlements!.themeStyleUnlockedUntil!).toLocaleDateString()}`}
                      </span>
                    )}
                    {hasActiveBrowserPlan && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/20 border border-sky-400/35 px-2 py-0.5 text-sky-100">
                        <Globe className="h-3 w-3 text-sky-300" />
                        AI Browser{' '}
                        {entitlements?.browserAccessPermanent
                          ? '· Lifetime'
                          : `· till ${new Date(entitlements!.browserAccessUnlockedUntil!).toLocaleDateString()}`}
                      </span>
                    )}
                  </div>
                )}

                {hasActiveThemePlan ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('theme')}
                    className="w-full py-1.5 px-3 rounded-xl text-[11px] font-semibold text-white bg-gradient-to-r from-rose-600/85 to-red-700/85 hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    Open Theme &amp; Style
                  </button>
                ) : (
                  <p className="text-[10px] text-rose-200/75 leading-snug pt-0.5">
                    Theme പ്ലാൻ ആക്ടിവേറ്റ് ചെയ്യുമ്പോൾ മുകളിലെ ടാബ് വരിയിൽ <strong className="text-white">Theme</strong> ഓപ്ഷൻ വരും.
                  </p>
                )}
              </div>

              {/* Activate Plan with 4-Digit Coupon Code */}
              {firebaseUser ? (
                <form
                  onSubmit={(e) => void handleRedeem(e)}
                  className="rounded-2xl border border-white/10 bg-black/45 p-3 space-y-2"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-100">
                    <Ticket className="h-3.5 w-3.5 text-rose-400" />
                    Activate Plan / Coupon Code
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="0000"
                      className="flex-1 min-w-0 rounded-xl bg-black/55 border border-rose-500/30 px-3 py-2 text-center font-mono-tabular text-base tracking-[0.35em] text-white placeholder:text-rose-200/25 focus:outline-none focus:border-rose-400"
                    />
                    <button
                      type="submit"
                      disabled={busy || code.length !== 4}
                      className="py-2 px-3.5 rounded-xl text-[11px] font-semibold text-white bg-gradient-to-br from-rose-500 to-red-700 hover:brightness-110 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      {busy ? '...' : 'Activate'}
                    </button>
                  </div>
                </form>
              ) : googleLoginEnabled || facebookLoginEnabled ? (
                <div className="google-signin-ring">
                  <button
                    type="button"
                    onClick={() => {
                      if (googleLoginEnabled) {
                        requestAnimatedClose(() => {
                          onSignIn();
                        });
                      } else {
                        setActiveTab('account');
                      }
                    }}
                    className="google-signin-white-btn relative w-full overflow-hidden rounded-[13px] py-2.5 px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    <span aria-hidden="true" className="google-signin-inner-sweep" />
                    <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                      Sign in to Activate Plan
                    </span>
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-rose-500/25 bg-black/45 px-3 py-2 text-center text-[10.5px] text-rose-200/80">
                  ലോഗിൻ താൽക്കാലികമായി അഡ്മിൻ ഓഫ് ചെയ്തിരിക്കുകയാണ്.
                </div>
              )}

              {/* Available Plans from Admin */}
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-100 px-0.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  Available Plans
                </p>
                {entitlements && entitlements.availablePlans.length > 0 ? (
                  entitlements.availablePlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="rounded-xl border border-white/15 bg-black/45 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11.5px] font-semibold text-white truncate">
                          {plan.name}
                        </p>
                        <span className="rounded-full bg-amber-500/20 border border-amber-400/35 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200 shrink-0">
                          {plan.priceLabel} ·{' '}
                          {plan.durationDays === 0 ? 'Lifetime' : `${plan.durationDays}d`}
                        </span>
                      </div>
                      {plan.description && (
                        <p className="text-[10px] text-rose-200/70 leading-snug">
                          {plan.description}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1 pt-0.5 text-[9.5px]">
                        {plan.grantsThemeStyle && (
                          <span className="rounded bg-rose-500/20 border border-rose-400/35 px-1.5 py-0.5 text-rose-100">
                            Theme &amp; Style
                          </span>
                        )}
                        {plan.grantsBrowserAccess && (
                          <span className="rounded bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 text-sky-100">
                            AI Browser
                          </span>
                        )}
                        {plan.talkMinutesIncluded > 0 && (
                          <span className="rounded bg-emerald-500/20 border border-emerald-400/35 px-1.5 py-0.5 text-emerald-100">
                            +{plan.talkMinutesIncluded} min
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl border border-white/10 bg-black/35 px-3 py-3 text-center text-[10.5px] text-rose-200/65">
                    No subscription plans available yet. Enter a coupon code above to unlock features.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ===== TAB 3: SECURITY (Only visible & rendered after Login) ===== */}
          {effectiveActiveTab === 'security' && firebaseUser && (
              <div className="space-y-2.5">
                {/* Password & Google Login */}
                <div className="rounded-xl bg-black/40 border border-white/10 p-2.5 space-y-2">
                  <p className="text-[11.5px] font-semibold text-white">Login Methods</p>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-rose-100/80">Google Account</span>
                    {hasGoogleProvider ? (
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[9.5px] text-emerald-200">
                        Connected
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={secBusy}
                        onClick={() => void handleLinkGoogle()}
                        className="rounded-lg bg-rose-600/80 px-2 py-0.5 text-[9.5px] font-semibold text-white cursor-pointer"
                      >
                        Connect Google
                      </button>
                    )}
                  </div>

                  {hasPasswordProvider ? (
                    <div className="space-y-1.5 pt-1.5 border-t border-white/10">
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password"
                          className="flex-1 min-w-0 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-rose-400"
                        />
                        <button
                          type="button"
                          disabled={secBusy}
                          onClick={() => void handlePasswordChange()}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={secBusy}
                        onClick={() => void handleSendPasswordReset()}
                        className="text-[10px] text-rose-300 underline cursor-pointer"
                      >
                        Send password reset email
                      </button>
                    </div>
                  ) : (
                    <p className="text-[10px] text-rose-200/65 pt-1 border-t border-white/10">
                      Signed in with Google. Manage your password in Google Account settings.
                    </p>
                  )}
                </div>

                {/* New Device Login Alert */}
                {renderToggleRow(
                  'New Device Login Alert',
                  'Flag logins from new browsers or devices.',
                  preferences.loginAlertEnabled,
                  () => void onUpdatePrefs({ loginAlertEnabled: !preferences.loginAlertEnabled }),
                )}

                {/* Active Devices & Login History (IST 12h) */}
                <div className="rounded-xl bg-black/40 border border-white/10 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                      <Laptop className="h-3.5 w-3.5 text-rose-300" />
                      Devices &amp; History
                    </span>
                    <button
                      type="button"
                      disabled={secBusy}
                      onClick={() => void handleLogoutOthers()}
                      className="rounded-md bg-rose-600/25 border border-rose-400/40 px-2 py-0.5 text-[9.5px] font-medium text-rose-100 hover:bg-rose-600/40 cursor-pointer"
                    >
                      Logout others
                    </button>
                  </div>

                  {sessionsLoading ? (
                    <div className="h-12 rounded-lg bg-white/[0.05] animate-pulse" />
                  ) : sessions.length === 0 ? (
                    <p className="text-[10.5px] text-white/50">No device records yet.</p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                      {sessions.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1.5 text-[10.5px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="truncate font-medium text-white">
                                {s.deviceLabel}
                              </span>
                              {s.isCurrent && (
                                <span className="rounded bg-emerald-500/20 px-1 text-[8.5px] text-emerald-200">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-[9.5px] text-white/50">
                              {formatIstDateTime12h(s.lastActiveAt)}
                              {!s.isActive ? ' · Out' : ''}
                            </p>
                          </div>
                          {s.isActive && !s.isCurrent && (
                            <button
                              type="button"
                              onClick={() => void handleRevokeSession(s.id)}
                              className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] text-rose-200 hover:bg-red-500/30 cursor-pointer"
                            >
                              Logout
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

          {/* ===== TAB 4: THEME & WALLPAPER (Visible when Subscriptions OFF or user has active Theme Plan — strictly private per user) ===== */}
          {effectiveActiveTab === 'theme' && showThemeTab && (
            <div className="space-y-2">
              <p className="text-[10px] text-rose-200/75 leading-snug">
                Customize your colors, windows &amp; wallpaper. Saved privately to <strong className="text-white">your account only</strong> — no other user sees your style.
              </p>
              <ThemeCustomizer
                mode="user"
                compact
                saving={themeSaving}
                initialTheme={userTheme ?? adminTheme}
                onApply={async (theme) => {
                  try {
                    await onSaveUserTheme?.(theme);
                    setSuccessMsg('നിങ്ങളുടെ പേഴ്സണൽ തീം സേവ് ചെയ്തു (നിങ്ങൾക്ക് മാത്രം കാണാം).');
                    setErrorMsg(null);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Unable to save theme.');
                  }
                }}
                onDeleteWallpaper={async () => {
                  await onDeleteUserWallpaper?.();
                  setSuccessMsg('Wallpaper removed.');
                  setErrorMsg(null);
                }}
                onDeleteAll={async () => {
                  await onClearUserTheme?.();
                  setSuccessMsg('Reset to default theme.');
                  setErrorMsg(null);
                }}
                onPreviewError={(msg) => setErrorMsg(msg)}
              />
            </div>
          )}
        </div>

        {/* Bottom Docked Glowing Admin Login Entry inside User Profile Drawer */}
        <div className="shrink-0 border-t border-rose-500/20 bg-black/35 p-3">
          <button
            type="button"
            onClick={() =>
              requestAnimatedClose(() => {
                onOpenAdmin();
              })
            }
            className="admin-portal-glow-btn group flex w-full items-center justify-between rounded-2xl border border-rose-300/35 px-3.5 py-2.5 text-left transition-transform active:scale-[0.98] cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/30 border border-white/20 text-white shadow-inner">
                <Shield className="h-4 w-4 transition-transform duration-300 group-hover:scale-110" />
              </span>
              <div>
                <p className="text-xs font-semibold text-white leading-tight">Admin Login</p>
                <p className="text-[10px] text-rose-100/80 leading-tight">
                  Dashboard &amp; Controls
                </p>
              </div>
            </div>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white">
              Open
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
