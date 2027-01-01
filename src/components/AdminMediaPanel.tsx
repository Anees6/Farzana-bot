import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderArchive,
  HardDrive,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Ticket,
  Trash2,
} from 'lucide-react';
import { AdminAccordionCard, AdminStatBox } from './AdminAccordionCard.tsx';

interface MediaConfig {
  imageGenEnabled: boolean;
  imageEditEnabled: boolean;
  pdfGenEnabled: boolean;
  zipGenEnabled: boolean;
  fileGenEnabled: boolean;
  freeDailyLimit: number;
  freeMonthlyLimit: number;
  registeredDailyLimit: number;
  registeredMonthlyLimit: number;
  premiumDailyLimit: number;
  premiumMonthlyLimit: number;
  maxUploadMb: number;
  allowedFormats: string[];
  qualitySetting: 'standard' | 'high';
  fileExpiryMinutes: number;
  autoCleanupEnabled: boolean;
}

interface MediaStatsPayload {
  stats: {
    totalGenerated: number;
    dailyGenerated: number;
    monthlyGenerated: number;
    failedCount: number;
    quotaBlockedCount: number;
    activeTempFiles: number;
    totalStorageBytes: number;
    totalCouponRedemptions: number;
  };
  activeFiles: Array<{
    id: string;
    profileKey: string;
    filename: string;
    format: string;
    category: string;
    sizeBytes: number;
    pageCount: number | null;
    fileCount: number | null;
    createdAt: string;
    expiresAt: string;
  }>;
  recentLogs: Array<{
    id: number;
    profileKey: string;
    membershipTier: string;
    mode: string;
    prompt: string;
    modelUsed: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
  userUsage: Array<{
    profileKey: string;
    membershipTier: string;
    totalOk: number;
    todayOk: number;
    failedCount: number;
    lastAt: string | null;
  }>;
  coupons: Array<{
    id: number;
    code: string;
    label: string;
    dailyLimit: number;
    monthlyLimit: number;
    maxRedemptions: number;
    usedCount: number;
    perUserLimit: number;
    validityDays: number;
    expiresAt: string | null;
    isActive: boolean;
    note: string | null;
  }>;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminMediaPanel({ adminToken }: { adminToken: string }) {
  const [config, setConfig] = useState<MediaConfig | null>(null);
  const [stats, setStats] = useState<MediaStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Coupon creation draft
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('Image Boost');
  const [newDaily, setNewDaily] = useState(15);
  const [newMonthly, setNewMonthly] = useState(150);
  const [newMaxRedeem, setNewMaxRedeem] = useState(50);
  const [newDays, setNewDays] = useState(30);
  const [creatingCoupon, setCreatingCoupon] = useState(false);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    }),
    [adminToken],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [cfgRes, statsRes] = await Promise.all([
        fetch('/api/admin/media/config', { headers: authHeaders() }),
        fetch('/api/admin/media/stats', { headers: authHeaders() }),
      ]);
      const cfgJson = await cfgRes.json();
      const statsJson = await statsRes.json();
      if (cfgRes.ok && cfgJson.config) setConfig(cfgJson.config);
      if (statsRes.ok && statsJson.stats) setStats(statsJson);
      if (!cfgRes.ok) throw new Error(cfgJson.error || 'Failed to load media config.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load media management.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveConfig = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    setErr(null);
    try {
      const res = await fetch('/api/admin/media/config', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(config),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save configuration.');
      setConfig(json.config);
      setNotice('Image & file settings saved and enforced immediately.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const createCoupon = async () => {
    setCreatingCoupon(true);
    setErr(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/media/coupons', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          code: newCode.trim() || undefined,
          label: newLabel.trim() || 'Image Boost',
          dailyLimit: newDaily,
          monthlyLimit: newMonthly,
          maxRedemptions: newMaxRedeem,
          validityDays: newDays,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create coupon.');
      setNewCode('');
      setNotice(`Created image coupon ${json.coupon.code}`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create coupon.');
    } finally {
      setCreatingCoupon(false);
    }
  };

  const toggleCoupon = async (id: number, isActive: boolean) => {
    await fetch(`/api/admin/media/coupons/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ isActive }),
    });
    await loadAll();
  };

  const deleteCoupon = async (id: number) => {
    await fetch(`/api/admin/media/coupons/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    await loadAll();
  };

  const triggerCleanup = async (forceAll: boolean) => {
    setCleaning(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/media/cleanup', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ forceAll }),
      });
      const json = await res.json();
      setNotice(`Cleanup done: removed ${json.deletedFiles} file(s), freed ${fmtBytes(json.freedBytes)}.`);
      await loadAll();
    } finally {
      setCleaning(false);
    }
  };

  const deleteTempFile = async (id: string) => {
    await fetch(`/api/admin/media/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    await loadAll();
  };

  if (loading && !config) {
    return (
      <div className="flex items-center justify-center py-12 text-rose-200 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading Image & File Management...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ImagePlus className="h-4 w-4 text-rose-400" />
            Image & File Management
          </h2>
          <p className="text-xs text-rose-200/70">
            Control AI image generation/editing, PDF/ZIP/file limits, coupons, storage & 30-min cleanup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-100 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-red-400/35 bg-red-950/50 px-3 py-2 text-xs text-red-100 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {/* Monitoring KPI Grid */}
      {stats && (
        <AdminAccordionCard
          title="Media Usage Stats"
          badge={`${stats.stats.totalGenerated} Gen · ${stats.stats.activeTempFiles} Temp`}
          icon={<ImagePlus className="h-3.5 w-3.5" />}
          accent="sky"
        >
          <AdminStatBox
            items={[
              { label: 'Total Generated', value: stats.stats.totalGenerated },
              { label: 'Today / Month', value: `${stats.stats.dailyGenerated} / ${stats.stats.monthlyGenerated}`, tone: 'emerald' },
              { label: 'Failed / Blocked', value: `${stats.stats.failedCount} / ${stats.stats.quotaBlockedCount}`, tone: 'amber' },
              { label: 'Temp Storage', value: `${stats.stats.activeTempFiles} (${fmtBytes(stats.stats.totalStorageBytes)})`, tone: 'sky' },
            ]}
          />
        </AdminAccordionCard>
      )}

      {/* Feature Toggles & Limits */}
      {config && (
        <AdminAccordionCard
          title="Feature Controls & Limits"
          badge={config.qualitySetting === 'high' ? 'High' : 'Standard'}
          icon={<Save className="h-3.5 w-3.5" />}
          accent="rose"
        >
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
            Feature Toggles
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                ['imageGenEnabled', 'Image Generation'],
                ['imageEditEnabled', 'Image Editing'],
                ['pdfGenEnabled', 'PDF Generation'],
                ['zipGenEnabled', 'ZIP Generation'],
                ['fileGenEnabled', 'Smart File Exports'],
                ['autoCleanupEnabled', 'Auto Cleanup'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white cursor-pointer"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={config[key]}
                  onChange={(e) => setConfig({ ...config, [key]: e.target.checked })}
                  className="accent-rose-500 h-4 w-4"
                />
              </label>
            ))}
          </div>

          <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300 pt-2">
            Daily & Monthly Image Limits
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                ['freeDailyLimit', 'Free / Day'],
                ['freeMonthlyLimit', 'Free / Month'],
                ['registeredDailyLimit', 'Registered / Day'],
                ['registeredMonthlyLimit', 'Registered / Month'],
                ['premiumDailyLimit', 'Premium / Day'],
                ['premiumMonthlyLimit', 'Premium / Month'],
                ['maxUploadMb', 'Max Upload (MB)'],
                ['fileExpiryMinutes', 'Expiry (Minutes)'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="block space-y-1">
                <span className="text-[11px] text-rose-200/75">{label}</span>
                <input
                  type="number"
                  min={0}
                  value={config[field]}
                  onChange={(e) => setConfig({ ...config, [field]: Number(e.target.value) })}
                  className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white focus:border-rose-400 focus:outline-none"
                />
              </label>
            ))}
            <label className="block space-y-1">
              <span className="text-[11px] text-rose-200/75">Image Quality</span>
              <select
                value={config.qualitySetting}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    qualitySetting: e.target.value === 'high' ? 'high' : 'standard',
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white focus:border-rose-400 focus:outline-none"
              >
                <option value="standard">Standard (Fast Flash Image)</option>
                <option value="high">High (Nano Banana 3)</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void saveConfig()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Limits & Settings
          </button>
        </AdminAccordionCard>
      )}

      {/* Image Generation Coupons */}
      <AdminAccordionCard
        title="Image Boost Coupons"
        badge={`${stats?.coupons.length ?? 0}`}
        icon={<Ticket className="h-3.5 w-3.5" />}
        accent="amber"
      >
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
          <input
            type="text"
            placeholder="Code (auto)"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white"
          />
          <input
            type="text"
            placeholder="Label"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white"
          />
          <input
            type="number"
            placeholder="Daily"
            value={newDaily}
            onChange={(e) => setNewDaily(Number(e.target.value))}
            className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white"
          />
          <input
            type="number"
            placeholder="Monthly"
            value={newMonthly}
            onChange={(e) => setNewMonthly(Number(e.target.value))}
            className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white"
          />
          <input
            type="number"
            placeholder="Max uses"
            value={newMaxRedeem}
            onChange={(e) => setNewMaxRedeem(Number(e.target.value))}
            className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-white"
          />
          <button
            type="button"
            onClick={() => void createCoupon()}
            disabled={creatingCoupon}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500 disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" /> Create
          </button>
        </div>

        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {stats?.coupons.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-mono font-bold text-amber-300">{c.code}</span>
                <span className="ml-2 text-white/80">{c.label}</span>
                <p className="text-[10.5px] text-white/55">
                  {c.dailyLimit}/day • {c.monthlyLimit}/month • Used {c.usedCount}/{c.maxRedemptions}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleCoupon(c.id, !c.isActive)}
                  className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold ${
                    c.isActive
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                      : 'bg-white/10 text-white/55 border border-white/15'
                  }`}
                >
                  {c.isActive ? 'Active' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteCoupon(c.id)}
                  className="rounded-lg bg-red-500/15 p-1.5 text-red-300 hover:bg-red-500/30"
                  aria-label="Delete coupon"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {(!stats || stats.coupons.length === 0) && (
            <p className="text-xs text-white/50">No image coupons created yet.</p>
          )}
        </div>
      </AdminAccordionCard>

      {/* Temp Files & Manual Cleanup */}
      <AdminAccordionCard
        title="Temporary Files & Storage"
        badge={`${stats?.activeFiles.length ?? 0} Files`}
        icon={<HardDrive className="h-3.5 w-3.5" />}
        accent="sky"
        headerRight={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void triggerCleanup(false)}
              className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-100 hover:bg-sky-500/25 cursor-pointer"
            >
              Clean
            </button>
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void triggerCleanup(true)}
              className="rounded-lg border border-red-400/35 bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-100 hover:bg-red-500/25 cursor-pointer"
            >
              Purge
            </button>
          </div>
        }
      >
        <div className="space-y-1.5 max-h-52 overflow-y-auto">
          {stats?.activeFiles.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px]">
              <div className="min-w-0 flex items-center gap-2">
                <FolderArchive className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{f.filename}</p>
                  <p className="text-[10px] text-white/50">
                    {f.format} • {fmtBytes(f.sizeBytes)} • {f.profileKey}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void deleteTempFile(f.id)}
                className="rounded-lg bg-red-500/15 p-1 text-red-300 hover:bg-red-500/30"
                aria-label="Delete temporary file"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {(!stats || stats.activeFiles.length === 0) && (
            <p className="text-xs text-white/50">No active temporary files stored.</p>
          )}
        </div>
      </AdminAccordionCard>

      {/* Per-user usage & Recent Logs */}
      {stats && stats.recentLogs.length > 0 && (
        <AdminAccordionCard
          title="Generation & Error Logs"
          badge={`${stats.recentLogs.length}`}
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          accent="rose"
        >
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {stats.recentLogs.slice(0, 25).map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[10.5px]">
                <span className="truncate text-white/85">
                  <strong className={l.status === 'ok' ? 'text-emerald-300' : l.status === 'quota_blocked' ? 'text-amber-300' : 'text-red-300'}>
                    [{l.status}]
                  </strong>{' '}
                  {l.mode}: {l.prompt}
                </span>
                <span className="shrink-0 text-white/45">{l.profileKey}</span>
              </div>
            ))}
          </div>
        </AdminAccordionCard>
      )}
    </div>
  );
}
