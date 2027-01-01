import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Globe,
  Palette,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { FeaturePlanRecord } from '../types.ts';
import { AdminAccordionCard } from './AdminAccordionCard.tsx';

interface PlanUserAccessRow {
  id: number;
  email: string;
  displayName: string | null;
  role: string;
  activePlanId: number | null;
  activePlanName: string | null;
  themeStylePermanent: boolean;
  themeStyleUnlockedUntil: string | null;
  browserAccessPermanent: boolean;
  browserAccessUnlockedUntil: string | null;
}

interface AdminPlansTabProps {
  adminToken: string;
  onConfigUpdated?: () => void;
}

function isFutureDate(iso: string | null): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() > Date.now();
}

export function AdminPlansTab({ adminToken, onConfigUpdated }: AdminPlansTabProps) {
  const [plans, setPlans] = useState<FeaturePlanRecord[]>([]);
  const [gates, setGates] = useState({
    subscriptionsEnabled: true,
    themeStyleRequiresPlan: false,
    browserRequiresPlan: false,
  });
  const [users, setUsers] = useState<PlanUserAccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Create plan form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceLabel, setPriceLabel] = useState('Coupon');
  const [durationDays, setDurationDays] = useState(30);
  const [talkMinutesIncluded, setTalkMinutesIncluded] = useState(0);
  const [grantsThemeStyle, setGrantsThemeStyle] = useState(true);
  const [grantsBrowserAccess, setGrantsBrowserAccess] = useState(false);
  const [badgeColor, setBadgeColor] = useState<'rose' | 'emerald' | 'amber' | 'sky' | 'violet'>('rose');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/feature-plans', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Unable to load feature plans.');
      const json = (await res.json()) as {
        plans: FeaturePlanRecord[];
        gates: {
          subscriptionsEnabled?: boolean;
          themeStyleRequiresPlan: boolean;
          browserRequiresPlan: boolean;
        };
        users: PlanUserAccessRow[];
      };
      setPlans(json.plans ?? []);
      setGates({
        subscriptionsEnabled: json.gates?.subscriptionsEnabled ?? true,
        themeStyleRequiresPlan: json.gates?.themeStyleRequiresPlan ?? false,
        browserRequiresPlan: json.gates?.browserRequiresPlan ?? false,
      });
      setUsers(json.users ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load plans.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleGate = async (
    key: 'subscriptionsEnabled' | 'themeStyleRequiresPlan' | 'browserRequiresPlan',
  ) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const nextVal = !gates[key];
      const res = await fetch('/api/admin/feature-gates', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ [key]: nextVal }),
      });
      const json = (await res.json()) as {
        gates?: {
          subscriptionsEnabled?: boolean;
          themeStyleRequiresPlan: boolean;
          browserRequiresPlan: boolean;
        };
        error?: string;
      };
      if (!res.ok || !json.gates) throw new Error(json.error || 'Could not update setting.');
      setGates({
        subscriptionsEnabled: json.gates.subscriptionsEnabled ?? true,
        themeStyleRequiresPlan: json.gates.themeStyleRequiresPlan,
        browserRequiresPlan: json.gates.browserRequiresPlan,
      });
      setNotice(
        key === 'subscriptionsEnabled'
          ? nextVal
            ? 'Subscription System is ON — Plan/Coupon rules & 5-browser free limit are active.'
            : 'Subscription System is OFF — Zero restrictions for everyone & Subscription tab is hidden from users.'
          : key === 'themeStyleRequiresPlan'
            ? nextVal
              ? 'Theme & Style now requires a Plan or Coupon Code.'
              : 'Theme & Style is now open for everyone (still strictly private per user).'
            : nextVal
              ? 'AI Browser Automation now requires a Plan or Coupon Code.'
              : 'AI Browser Automation is now open for everyone (5 free per IP/device).',
      );
      onConfigUpdated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle gate.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!grantsThemeStyle && !grantsBrowserAccess && talkMinutesIncluded <= 0) {
      setErrorMsg('Select at least Theme & Style, AI Browser, or included talk minutes.');
      return;
    }
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/feature-plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          priceLabel: priceLabel.trim() || 'Coupon',
          durationDays: Math.max(0, Number(durationDays) || 0),
          talkMinutesIncluded: Math.max(0, Number(talkMinutesIncluded) || 0),
          grantsThemeStyle,
          grantsBrowserAccess,
          badgeColor,
          isActive: true,
        }),
      });
      const json = (await res.json()) as { plan?: FeaturePlanRecord; error?: string };
      if (!res.ok || !json.plan) throw new Error(json.error || 'Could not create plan.');
      setName('');
      setDescription('');
      setTalkMinutesIncluded(0);
      setNotice(`Created plan "${json.plan.name}". You can now attach it to any 4-digit coupon in the Coupons tab.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Plan creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlan = async (id: number) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/feature-plans/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Could not delete plan.');
      setNotice('Plan deleted.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantUser = async (
    userId: number,
    patch: {
      themeAction?: 'keep' | 'grant' | 'revoke';
      browserAction?: 'keep' | 'grant' | 'revoke';
      durationDays?: number;
    },
  ) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/grant-access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          themeAction: patch.themeAction ?? 'keep',
          browserAction: patch.browserAction ?? 'keep',
          durationDays: patch.durationDays ?? 30,
        }),
      });
      if (!res.ok) throw new Error('Unable to update user access.');
      setNotice('User feature access updated.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.displayName || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-rose-400" />
            Feature Plans &amp; Access Control
          </h2>
          <p className="text-[10.5px] text-rose-200/70">
            Control who can customize private Color Themes/Styles and use AI Browser Automation via Plans or Coupons.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="p-2 rounded-lg bg-white/[0.06] border border-white/10 text-rose-200 hover:text-white cursor-pointer"
          aria-label="Refresh plans"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {errorMsg && (
        <p className="text-[11px] text-rose-100 bg-rose-950/80 border border-rose-500/40 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}
      {notice && (
        <p className="text-[11px] text-emerald-100 bg-emerald-950/65 border border-emerald-500/40 rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      {/* Master Access Gates */}
      <AdminAccordionCard
        title="Plan & Coupon Gates"
        badge={
          gates.subscriptionsEnabled
            ? `Sub: ON · Theme: ${gates.themeStyleRequiresPlan ? 'Plan' : 'Free'} · Browser: ${gates.browserRequiresPlan ? 'Plan' : 'Free'}`
            : 'Sub: OFF (All Free)'
        }
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        accent={gates.subscriptionsEnabled ? 'rose' : 'emerald'}
      >
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
            gates.subscriptionsEnabled
              ? 'bg-rose-950/35 border-rose-500/35'
              : 'bg-emerald-950/35 border-emerald-500/35'
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Power
                className={`h-3.5 w-3.5 ${
                  gates.subscriptionsEnabled ? 'text-rose-400' : 'text-emerald-400'
                }`}
              />
              Subscription System
            </p>
            <p className="text-[10px] text-rose-100/75 mt-0.5">
              {gates.subscriptionsEnabled
                ? 'ON — Subscription tab is visible to users; plan rules & 5-browser free limit apply.'
                : 'OFF — Zero restrictions for everyone. Subscription tab is hidden from users.'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleGate('subscriptionsEnabled')}
            className={`px-3.5 py-1.5 rounded-full text-[10.5px] font-bold cursor-pointer shrink-0 transition-colors ${
              gates.subscriptionsEnabled
                ? 'bg-rose-600 text-white shadow'
                : 'bg-emerald-600 text-white shadow'
            }`}
          >
            {gates.subscriptionsEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div
          className={`flex items-center justify-between gap-3 rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 ${
            gates.subscriptionsEnabled ? '' : 'opacity-55'
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-medium text-white flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-rose-400" />
              Require Plan/Coupon for Theme &amp; Style
            </p>
            <p className="text-[10px] text-rose-200/65 mt-0.5">
              {gates.themeStyleRequiresPlan
                ? 'LOCKED — Users need a Theme Plan/Coupon to customize colors. Each user sees only their own theme.'
                : 'FREE — Anyone can customize their own private theme (never shared with other users).'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleGate('themeStyleRequiresPlan')}
            className={`px-3 py-1.5 rounded-full text-[10.5px] font-semibold cursor-pointer shrink-0 ${
              gates.themeStyleRequiresPlan
                ? 'bg-rose-600 text-white'
                : 'bg-emerald-600/80 text-white'
            }`}
          >
            {gates.themeStyleRequiresPlan ? 'Plan Only' : 'Free'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-black/40 border border-white/10 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-sky-400" />
              Require Plan/Coupon for AI Browser
            </p>
            <p className="text-[10px] text-rose-200/65 mt-0.5">
              {gates.browserRequiresPlan
                ? 'LOCKED — Users need a Browser Plan/Coupon for AI Browser tasks.'
                : 'FREE — Anyone can ask the AI Browser to browse websites & help.'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleGate('browserRequiresPlan')}
            className={`px-3 py-1.5 rounded-full text-[10.5px] font-semibold cursor-pointer shrink-0 ${
              gates.browserRequiresPlan
                ? 'bg-sky-600 text-white'
                : 'bg-emerald-600/80 text-white'
            }`}
          >
            {gates.browserRequiresPlan ? 'Plan Only' : 'Free'}
          </button>
        </div>
      </AdminAccordionCard>

      {/* Create New Feature Plan */}
      <AdminAccordionCard
        title="Create Feature Plan"
        badge="New"
        icon={<Sparkles className="h-3.5 w-3.5" />}
        accent="amber"
      >
        <form onSubmit={(e) => void handleCreatePlan(e)} className="space-y-3">

        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Plan name (e.g. Theme + Browser VIP)"
            className="col-span-2 rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white placeholder:text-rose-200/35"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description (optional)"
            className="col-span-2 rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-rose-200/35"
          />
          <label className="space-y-1">
            <span className="text-[10px] text-rose-200/70">Duration Days (0 = Lifetime)</span>
            <input
              type="number"
              min={0}
              max={3650}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-rose-200/70">Bonus Talk Minutes</span>
            <input
              type="number"
              min={0}
              max={100000}
              value={talkMinutesIncluded}
              onChange={(e) => setTalkMinutesIncluded(Number(e.target.value))}
              className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white tabular-nums"
            />
          </label>
          <input
            type="text"
            value={priceLabel}
            onChange={(e) => setPriceLabel(e.target.value)}
            placeholder="Label (e.g. Coupon / ₹99)"
            className="rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white"
          />
          <select
            value={badgeColor}
            onChange={(e) =>
              setBadgeColor(e.target.value as 'rose' | 'emerald' | 'amber' | 'sky' | 'violet')
            }
            className="rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white"
          >
            <option value="rose">Rose Badge</option>
            <option value="sky">Sky Badge</option>
            <option value="emerald">Emerald Badge</option>
            <option value="amber">Gold Badge</option>
            <option value="violet">Violet Badge</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 cursor-pointer text-[11px] text-white">
            <input
              type="checkbox"
              checked={grantsThemeStyle}
              onChange={(e) => setGrantsThemeStyle(e.target.checked)}
              className="accent-rose-500"
            />
            <Palette className="h-3.5 w-3.5 text-rose-400" />
            Theme &amp; Style
          </label>
          <label className="flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 cursor-pointer text-[11px] text-white">
            <input
              type="checkbox"
              checked={grantsBrowserAccess}
              onChange={(e) => setGrantsBrowserAccess(e.target.checked)}
              className="accent-sky-500"
            />
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            AI Browser
          </label>
        </div>

        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="w-full py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Plan
        </button>
      </form>
      </AdminAccordionCard>

      {/* Active Plans List */}
      <AdminAccordionCard
        title="Existing Plans"
        badge={`${plans.length}`}
        icon={<Palette className="h-3.5 w-3.5" />}
        accent="sky"
      >
        {plans.length === 0 ? (
          <p className="text-[11px] text-rose-200/60 text-center py-4 rounded-xl bg-black/30 border border-white/10">
            No feature plans created yet.
          </p>
        ) : (
          plans.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-white/15 bg-black/45 p-3 flex items-start justify-between gap-2.5"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-white">{p.name}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] text-rose-100">
                    {p.priceLabel} · {p.durationDays === 0 ? 'Lifetime' : `${p.durationDays}d`}
                  </span>
                </div>
                {p.description && (
                  <p className="text-[10.5px] text-rose-200/70">{p.description}</p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px]">
                  {p.grantsThemeStyle && (
                    <span className="rounded-md bg-rose-500/20 border border-rose-400/35 px-1.5 py-0.5 text-rose-100">
                      Theme &amp; Style
                    </span>
                  )}
                  {p.grantsBrowserAccess && (
                    <span className="rounded-md bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 text-sky-100">
                      AI Browser
                    </span>
                  )}
                  {p.talkMinutesIncluded > 0 && (
                    <span className="rounded-md bg-emerald-500/20 border border-emerald-400/35 px-1.5 py-0.5 text-emerald-100">
                      +{p.talkMinutesIncluded} min
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeletePlan(p.id)}
                className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-red-500/25 cursor-pointer shrink-0"
                aria-label={`Delete plan ${p.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </AdminAccordionCard>

      {/* Per-User Direct Access Control */}
      <AdminAccordionCard
        title="Grant / Revoke User Access"
        badge={`${filteredUsers.length} Users`}
        icon={<Users className="h-3.5 w-3.5" />}
        accent="emerald"
      >
        <input
          type="text"
          value={userSearch}
          onChange={(e) => setUserSearch(e.target.value)}
          placeholder="Search user email or name…"
          className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-rose-200/35"
        />

        <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
          {filteredUsers.slice(0, 40).map((u) => {
            const hasTheme = u.themeStylePermanent || isFutureDate(u.themeStyleUnlockedUntil);
            const hasBrowser = u.browserAccessPermanent || isFutureDate(u.browserAccessUnlockedUntil);
            return (
              <div
                key={u.id}
                className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white truncate">
                      {u.displayName || u.email}
                    </p>
                    <p className="text-[9.5px] text-rose-200/65 truncate">{u.email}</p>
                  </div>
                  {u.activePlanName && (
                    <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[9px] text-emerald-200">
                      {u.activePlanName}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleGrantUser(u.id, {
                        themeAction: hasTheme ? 'revoke' : 'grant',
                        durationDays: 30,
                      })
                    }
                    className={`rounded-lg py-1.5 px-2 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer border ${
                      hasTheme
                        ? 'bg-rose-600/30 border-rose-400/50 text-rose-100'
                        : 'bg-white/[0.05] border-white/15 text-neutral-300'
                    }`}
                  >
                    {hasTheme && <Check className="h-3 w-3" />}
                    Theme: {hasTheme ? (u.themeStylePermanent ? '∞' : 'ON') : 'OFF'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleGrantUser(u.id, {
                        browserAction: hasBrowser ? 'revoke' : 'grant',
                        durationDays: 30,
                      })
                    }
                    className={`rounded-lg py-1.5 px-2 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer border ${
                      hasBrowser
                        ? 'bg-sky-600/30 border-sky-400/50 text-sky-100'
                        : 'bg-white/[0.05] border-white/15 text-neutral-300'
                    }`}
                  >
                    {hasBrowser && <Check className="h-3 w-3" />}
                    Browser: {hasBrowser ? (u.browserAccessPermanent ? '∞' : 'ON') : 'OFF'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </AdminAccordionCard>
    </div>
  );
}
