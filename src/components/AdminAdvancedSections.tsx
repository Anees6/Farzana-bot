import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Globe,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Terminal,
  Ticket,
  Wifi,
} from 'lucide-react';
import { AdminAccordionCard, AdminStatBox } from './AdminAccordionCard.tsx';
import type {
  AccessSessionRecord,
  AdminAnalyticsData,
  AdminOverviewData,
  AdminVoiceCommandRecord,
  AiSettings,
  CouponAnalyticsData,
  SystemHealthData,
} from '../types.ts';
import {
  ARABIC_PRONUNCIATION_OPTIONS,
  KERALA_ACCENT_OPTIONS,
  MALAYALAM_PRONUNCIATION_OPTIONS,
  RESPONSE_LENGTH_OPTIONS,
  SPEAKING_STYLE_OPTIONS,
  VOICE_EMOTION_OPTIONS,
  VOICE_TONE_OPTIONS,
} from '../data/voicePresets.ts';

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${secs % 60}s`;
}

export function AdminAdvancedVoiceSection({
  settings,
  onSaveSettings,
  onResetDefaults,
  onPreviewVoice,
}: {
  settings: AiSettings;
  onSaveSettings: (patch: Partial<AiSettings>) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onPreviewVoice: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Partial<AiSettings>>({
    voiceGender: settings.voiceGender || 'female',
    voiceName: settings.voiceName || 'Sulafat',
    voiceTone: settings.voiceTone || 'natural',
    voiceSpeed: settings.voiceSpeed ?? 98,
    voicePitch: settings.voicePitch ?? 100,
    voiceVolume: settings.voiceVolume ?? 100,
    voiceEmotion: settings.voiceEmotion || 'warm',
    voiceSweetness: settings.voiceSweetness ?? 82,
    voiceEnergy: settings.voiceEnergy ?? 64,
    voiceStability: settings.voiceStability ?? 78,
    voiceClarity: settings.voiceClarity ?? 88,
    malayalamPronunciation: settings.malayalamPronunciation || 'casual_malabar',
    keralaAccent: settings.keralaAccent || 'malappuram_kozhikode',
    arabicPronunciation: settings.arabicPronunciation || 'natural',
    arabicExpressionsEnabled: settings.arabicExpressionsEnabled !== false,
    speakingPauseMs: settings.speakingPauseMs ?? 420,
    responseLength: settings.responseLength || 'concise',
    speakingStyle: settings.speakingStyle || 'close_friend',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminAccordionCard
      title="20-Control AI Voice Settings"
      badge={`${draft.voiceName || 'Sulafat'} · ${draft.voiceTone || 'natural'}`}
      icon={<Mic className="h-3.5 w-3.5" />}
      accent="rose"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-rose-200/70">
            Saved settings apply immediately to live audio playback and future voice calls.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onPreviewVoice()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => void onResetDefaults()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Voice Settings'}
            </button>
          </div>
        </div>

        {/* Gender / Voice Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">1–2. Voice Selection (Indian)</span>
            <select
              value={draft.voiceGender}
              onChange={(e) => {
                const g = e.target.value === 'male' ? 'male' : 'female';
                setDraft((d) => ({
                  ...d,
                  voiceGender: g,
                  voiceName: g === 'male' ? 'Charon' : 'Sulafat',
                  voiceStylePreset: g === 'male' ? 'malabar_male' : 'malabar_female',
                }));
              }}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              <option value="female">Indian Female (Sulafat — Malappuram–Kozhikode)</option>
              <option value="male">Indian Male (Charon — Malappuram–Kozhikode)</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">6. Voice Tone</span>
            <select
              value={draft.voiceTone}
              onChange={(e) => setDraft((d) => ({ ...d, voiceTone: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {VOICE_TONE_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.malayalamLabel})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">7. Voice Emotion</span>
            <select
              value={draft.voiceEmotion}
              onChange={(e) => setDraft((d) => ({ ...d, voiceEmotion: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {VOICE_EMOTION_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">12. Malayalam Pronunciation</span>
            <select
              value={draft.malayalamPronunciation}
              onChange={(e) => setDraft((d) => ({ ...d, malayalamPronunciation: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {MALAYALAM_PRONUNCIATION_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">13–14. Kerala Accent & Style</span>
            <select
              value={draft.keralaAccent}
              onChange={(e) => setDraft((d) => ({ ...d, keralaAccent: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {KERALA_ACCENT_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">15. Arabic Pronunciation</span>
            <select
              value={draft.arabicPronunciation}
              onChange={(e) => setDraft((d) => ({ ...d, arabicPronunciation: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {ARABIC_PRONUNCIATION_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">17. Response Length</span>
            <select
              value={draft.responseLength}
              onChange={(e) => setDraft((d) => ({ ...d, responseLength: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {RESPONSE_LENGTH_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-rose-200/80">18. Speaking Style</span>
            <select
              value={draft.speakingStyle}
              onChange={(e) => setDraft((d) => ({ ...d, speakingStyle: e.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
            >
              {SPEAKING_STYLE_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-3 py-2">
            <div>
              <p className="text-xs font-medium text-white">Arabic Expressions</p>
              <p className="text-[10px] text-rose-200/65">MashaAllah, Alhamdulillah, etc.</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft((d) => ({ ...d, arabicExpressionsEnabled: !d.arabicExpressionsEnabled }))
              }
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                draft.arabicExpressionsEnabled
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                  : 'bg-white/10 text-zinc-300 border border-white/15'
              }`}
            >
              {draft.arabicExpressionsEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/10">
          {[
            { key: 'voicePitch', label: '3. Voice Pitch', min: 70, max: 130, suffix: '%' },
            { key: 'voiceSpeed', label: '4. Speaking Speed', min: 75, max: 135, suffix: '%' },
            { key: 'voiceVolume', label: '5. Voice Volume', min: 30, max: 150, suffix: '%' },
            { key: 'voiceSweetness', label: '8. Sweetness', min: 0, max: 100, suffix: '%' },
            { key: 'voiceEnergy', label: '9. Energy', min: 0, max: 100, suffix: '%' },
            { key: 'voiceStability', label: '10. Stability', min: 0, max: 100, suffix: '%' },
            { key: 'voiceClarity', label: '11. Clarity', min: 0, max: 100, suffix: '%' },
            { key: 'speakingPauseMs', label: '16. Pause Duration', min: 150, max: 1200, suffix: 'ms' },
          ].map((item) => {
            const val = Number((draft as Record<string, unknown>)[item.key] ?? 100);
            return (
              <label key={item.key} className="block rounded-lg border border-white/10 bg-black/25 p-2.5">
                <div className="flex items-center justify-between text-[11px] text-rose-100 mb-1.5">
                  <span>{item.label}</span>
                  <span className="font-mono text-white">
                    {val}
                    {item.suffix}
                  </span>
                </div>
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  value={val}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, [item.key]: Number(e.target.value) }))
                  }
                  className="w-full accent-rose-500"
                />
              </label>
            );
          })}
        </div>
      </div>
    </AdminAccordionCard>
  );
}

export function AdminLiveUsersSection({
  sessions,
  mode,
}: {
  sessions: AccessSessionRecord[];
  mode: 'online' | 'history';
}) {
  const filtered =
    mode === 'online' ? sessions.filter((s) => s.status === 'online') : sessions;

  return (
    <AdminAccordionCard
      title={mode === 'online' ? 'Online Users Now' : 'Login & Access History'}
      badge={`${filtered.length}`}
      icon={<Wifi className="h-3.5 w-3.5" />}
      accent={mode === 'online' ? 'emerald' : 'sky'}
    >
      <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[10.5px] text-amber-100/90">
        Privacy Notice: IP-based country/region/city values are approximate network estimates from
        proxy headers, never GPS device location.
      </div>
      <div className="rounded-xl border border-white/10 bg-black/35 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-rose-200/70">
            <tr>
              <th className="px-3 py-2.5">User / Role</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">IP & Approx Location</th>
              <th className="px-3 py-2.5">Device</th>
              <th className="px-3 py-2.5">Login</th>
              <th className="px-3 py-2.5">Last Activity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-rose-200/60">
                  {mode === 'online' ? 'No users currently online.' : 'No access sessions recorded yet.'}
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.02]">
                  <td className="px-3 py-2">
                    <div className="font-medium text-white">
                      {s.userEmail || s.displayName || 'Guest User'}
                    </div>
                    <div className="text-[10px] text-rose-200/60 uppercase">{s.role}</div>
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        s.status === 'online'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : s.status === 'blocked'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-[11px] text-white/90">{s.ipAddress || 'unknown'}</div>
                    <div className="text-[10px] text-rose-200/65">
                      {[s.city, s.region, s.countryName || s.countryCode].filter(Boolean).join(', ') || 'Unknown'}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-rose-100/80">
                    {s.deviceType || 'desktop'} · {s.browser || 'Unknown'} · {s.os || 'Unknown'}
                  </td>
                  <td className="px-3 py-2 text-rose-200/75">{formatDateTime(s.loginAt)}</td>
                  <td className="px-3 py-2 text-rose-200/75">
                    {formatDateTime(s.lastActivityAt)}
                    {s.logoutAt ? (
                      <div className="text-[10px] text-zinc-400">Out: {formatDateTime(s.logoutAt)}</div>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminAccordionCard>
  );
}

export function AdminAnalyticsSection({ analytics }: { analytics?: AdminAnalyticsData }) {
  if (!analytics) {
    return <p className="text-xs text-rose-200/60">Analytics are loading from PostgreSQL...</p>;
  }
  const maxDay = Math.max(1, ...analytics.dailyRegistrations.map((d) => d.count));

  return (
    <div className="space-y-2.5">
      <AdminAccordionCard
        title="User & Session Stats"
        badge={`${analytics.totalRegisteredUsers} Users · ${analytics.onlineUsers} Online`}
        icon={<BarChart3 className="h-3.5 w-3.5" />}
        accent="rose"
      >
        <AdminStatBox
          items={[
            { label: 'Total Registered', value: analytics.totalRegisteredUsers },
            { label: 'Online Now', value: analytics.onlineUsers, tone: 'emerald' },
            { label: 'Offline Users', value: analytics.offlineUsers },
            { label: 'Guests Online', value: analytics.guestUsersOnline, tone: 'sky' },
            { label: 'New Today', value: analytics.newRegistrationsToday },
            { label: 'New This Week', value: analytics.newRegistrationsWeek },
            { label: 'New This Month', value: analytics.newRegistrationsMonth },
            { label: 'Never Logged In', value: analytics.neverLoggedInUsers },
            { label: 'Active Sessions', value: analytics.activeSessions, tone: 'emerald' },
            { label: 'Suspended', value: analytics.suspendedUsers, tone: 'amber' },
            { label: 'Deleted', value: analytics.deletedUsers },
            { label: 'Blocked', value: analytics.blockedUsers, tone: 'rose' },
          ]}
        />
      </AdminAccordionCard>

      <AdminAccordionCard
        title="Daily Registrations (7 Days)"
        badge={`${analytics.newRegistrationsWeek} Week`}
        icon={<BarChart3 className="h-3.5 w-3.5" />}
        accent="sky"
      >
        <div className="flex items-end gap-2 h-28 pt-1">
          {analytics.dailyRegistrations.map((d) => (
            <div key={d.date} className="flex-1 flex flex-col items-center gap-1">
              <span className="text-[10px] text-white/80 tabular-nums">{d.count}</span>
              <div
                className="w-full rounded-t bg-rose-500/75"
                style={{ height: `${Math.max(4, Math.round((d.count / maxDay) * 80))}px` }}
              />
              <span className="text-[9px] text-rose-200/60">{d.date.slice(5)}</span>
            </div>
          ))}
        </div>
      </AdminAccordionCard>

      <AdminAccordionCard
        title="Country Breakdown"
        badge={`${analytics.countryBreakdown.length}`}
        icon={<Globe className="h-3.5 w-3.5" />}
        accent="emerald"
      >
        <div className="space-y-1.5 text-xs">
          {analytics.countryBreakdown.length === 0 ? (
            <p className="text-rose-200/50">No country data yet.</p>
          ) : (
            analytics.countryBreakdown.map((c) => (
              <div key={c.country} className="flex justify-between">
                <span className="text-rose-100/85">{c.country}</span>
                <span className="font-mono text-white tabular-nums">{c.count}</span>
              </div>
            ))
          )}
        </div>
      </AdminAccordionCard>

      <AdminAccordionCard
        title="Devices & Browsers"
        badge={`${analytics.deviceBreakdown.length} Types`}
        icon={<Activity className="h-3.5 w-3.5" />}
        accent="amber"
      >
        <div className="space-y-1.5 text-xs">
          {analytics.deviceBreakdown.map((d) => (
            <div key={d.device} className="flex justify-between">
              <span className="text-rose-100/85 capitalize">{d.device}</span>
              <span className="font-mono text-white tabular-nums">{d.count}</span>
            </div>
          ))}
          <div className="border-t border-white/10 my-2" />
          {analytics.browserBreakdown.slice(0, 5).map((b) => (
            <div key={b.browser} className="flex justify-between">
              <span className="text-rose-200/75">{b.browser}</span>
              <span className="font-mono text-white/90 tabular-nums">{b.count}</span>
            </div>
          ))}
        </div>
      </AdminAccordionCard>
    </div>
  );
}

export function AdminSystemHealthSection({
  health,
  onRefresh,
}: {
  health?: SystemHealthData;
  onRefresh: () => Promise<void>;
}) {
  if (!health) return <p className="text-xs text-rose-200/60">Checking system health...</p>;
  return (
    <div className="space-y-2.5">
      <AdminAccordionCard
        title="Live System Health"
        badge={`${health.websiteOnline ? 'Online' : 'Down'} · ${formatUptime(health.uptimeSeconds)}`}
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        accent={health.websiteOnline && health.databaseConnected ? 'emerald' : 'rose'}
        headerRight={
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10.5px] text-white hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            Check
          </button>
        }
      >
        <p className="text-[10.5px] text-rose-200/65">
          Updated: {formatDateTime(health.timestamp)} · RAM: {health.memoryRssMb} MB
        </p>
        <AdminStatBox
          items={[
            { label: 'Website Status', value: health.websiteOnline ? 'Online' : 'Down', tone: health.websiteOnline ? 'emerald' : 'rose' },
            { label: 'Database', value: `${health.databaseConnected ? 'OK' : 'Error'} (${health.databaseLatencyMs}ms)`, tone: health.databaseConnected ? 'emerald' : 'rose' },
            { label: 'Voice Service', value: health.voiceServiceConnected ? 'Active' : 'Paused', tone: health.voiceServiceConnected ? 'emerald' : 'amber' },
            { label: 'Gemini API', value: health.geminiConfigured ? 'Configured' : 'Missing', tone: health.geminiConfigured ? 'emerald' : 'rose' },
            { label: 'Active Calls', value: health.activeLiveCalls, tone: 'sky' },
            { label: 'Ready Clients', value: health.readyPresenceClients },
            { label: 'Registration', value: health.registrationEnabled ? 'ON' : 'OFF', tone: health.registrationEnabled ? 'emerald' : 'rose' },
            { label: 'Guest Access', value: health.guestAccessEnabled ? 'ON' : 'OFF', tone: health.guestAccessEnabled ? 'emerald' : 'rose' },
            { label: 'Coupons', value: health.couponsEnabled ? 'ON' : 'OFF', tone: health.couponsEnabled ? 'emerald' : 'amber' },
            { label: 'IP Blocking', value: health.ipBlockingEnabled ? 'ON' : 'OFF', tone: health.ipBlockingEnabled ? 'emerald' : 'amber' },
            { label: 'Arabic Expr.', value: health.arabicExpressionsEnabled ? 'ON' : 'OFF' },
            { label: 'Maintenance', value: health.maintenanceMode ? 'ACTIVE' : 'OFF', tone: health.maintenanceMode ? 'rose' : 'emerald' },
          ]}
        />
      </AdminAccordionCard>

      <AdminAccordionCard
        title="Recent System Events"
        badge={`${health.recentErrors.length}`}
        icon={<AlertTriangle className="h-3.5 w-3.5" />}
        accent={health.recentErrors.length > 0 ? 'amber' : 'emerald'}
      >
        {health.recentErrors.length === 0 ? (
          <p className="text-xs text-emerald-300/80">No errors or warnings recorded.</p>
        ) : (
          <div className="space-y-1.5 text-xs">
            {health.recentErrors.map((ev) => (
              <div key={ev.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-1.5">
                <div>
                  <span className="uppercase text-[10px] font-semibold text-amber-300 mr-2">
                    [{ev.level} · {ev.service}]
                  </span>
                  <span className="text-rose-100">{ev.message}</span>
                </div>
                <span className="text-[10px] text-rose-200/60 shrink-0">{formatDateTime(ev.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </AdminAccordionCard>
    </div>
  );
}

export function AdminVoiceCommandsSection({
  commands,
  adminRole,
  onRunCommand,
}: {
  commands: AdminVoiceCommandRecord[];
  adminRole?: 'super_admin' | 'admin';
  onRunCommand: (commandText: string, confirmed?: boolean) => Promise<Record<string, unknown>>;
}) {
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [pendingConfirmText, setPendingConfirmText] = useState<string | null>(null);

  const submit = async (cmdText: string, confirmed = false) => {
    if (!cmdText.trim()) return;
    setRunning(true);
    try {
      const res = await onRunCommand(cmdText, confirmed);
      if (res.needsConfirmation) {
        setPendingConfirmText(cmdText);
        setLastReply(String(res.message || 'Confirmation required.'));
      } else {
        setPendingConfirmText(null);
        setLastReply(String(res.message || JSON.stringify(res)));
        if (res.ok) setText('');
      }
    } finally {
      setRunning(false);
    }
  };

  const handleForm = (e: FormEvent) => {
    e.preventDefault();
    void submit(text);
  };

  return (
    <div className="space-y-2.5">
      <AdminAccordionCard
        title="Voice Command Console"
        badge={adminRole || 'admin'}
        icon={<Terminal className="h-3.5 w-3.5" />}
        accent="rose"
      >
        <p className="text-[10.5px] text-rose-200/70">
          Verified role: <span className="font-semibold text-emerald-300">{adminRole || 'admin'}</span> · Commands execute strictly after server verification and are logged permanently.
        </p>
        <form onSubmit={handleForm} className="flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='Try: "enable Arabic expressions", "how many users are online", "show website status"'
            className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-rose-200/40"
          />
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {running ? 'Running...' : 'Execute'}
          </button>
        </form>
        {pendingConfirmText && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
            <span>Sensitive command awaiting confirmation: "{pendingConfirmText}"</span>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void submit(pendingConfirmText, true)}
                className="rounded bg-amber-500 px-2.5 py-1 font-semibold text-black cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirmText(null)}
                className="rounded bg-white/10 px-2.5 py-1 text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {lastReply && (
          <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-emerald-200">
            {lastReply}
          </div>
        )}
      </AdminAccordionCard>

      <AdminAccordionCard
        title="Command History"
        badge={`${commands.length}`}
        icon={<Activity className="h-3.5 w-3.5" />}
        accent="sky"
      >
      <div className="rounded-xl border border-white/10 bg-black/35 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-[11px] uppercase text-rose-200/70">
            <tr>
              <th className="px-3 py-2.5">Command</th>
              <th className="px-3 py-2.5">Source</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Result</th>
              <th className="px-3 py-2.5">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {commands.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-rose-200/60">
                  No voice commands executed yet.
                </td>
              </tr>
            ) : (
              commands.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2 text-white">{c.commandText}</td>
                  <td className="px-3 py-2 uppercase text-[10px] text-rose-200/70">{c.source}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        c.status === 'executed'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : c.status === 'needs_confirmation'
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-rose-500/20 text-rose-200'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-rose-100/80">{c.resultSummary}</td>
                  <td className="px-3 py-2 text-rose-200/60">{formatDateTime(c.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      </AdminAccordionCard>
    </div>
  );
}

export function AdminCouponAnalyticsCard({
  analytics,
  data,
}: {
  analytics?: CouponAnalyticsData;
  data: AdminOverviewData;
}) {
  if (!analytics) return null;
  const sysOn = data.settings.couponsEnabled !== false;
  return (
    <div className="space-y-2.5">
      <AdminAccordionCard
        title="Coupon Stats"
        badge={`${analytics.activeCoupons} Active · ${sysOn ? 'ON' : 'OFF'}`}
        icon={<Ticket className="h-3.5 w-3.5" />}
        accent={sysOn ? 'emerald' : 'rose'}
      >
        <AdminStatBox
          items={[
            { label: 'Active Coupons', value: analytics.activeCoupons, tone: 'emerald' },
            { label: 'Expired', value: analytics.expiredCoupons, tone: analytics.expiredCoupons > 0 ? 'rose' : 'default' },
            { label: 'Unused', value: analytics.unusedCoupons, tone: 'sky' },
            { label: 'Total Redeemed', value: analytics.totalRedemptions, tone: 'amber' },
            { label: 'Assigned Users', value: analytics.assignedCount },
            { label: 'Assigned Today', value: analytics.assignedTodayCount },
            { label: 'Total Coupons', value: analytics.totalCoupons },
            { label: 'System Status', value: sysOn ? 'ON' : 'OFF', tone: sysOn ? 'emerald' : 'rose' },
          ]}
        />
      </AdminAccordionCard>

      {analytics.redemptions.length > 0 && (
        <AdminAccordionCard
          title="Redemption History"
          badge={`${analytics.redemptions.length}`}
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          accent="amber"
        >
          <div className="space-y-1 text-xs max-h-40 overflow-y-auto">
            {analytics.redemptions.slice(0, 15).map((r) => (
              <div key={r.id} className="flex justify-between gap-2 text-rose-100/85 border-b border-white/[0.05] pb-1 last:border-b-0">
                <span>
                  <strong className="font-mono text-white">{r.code}</strong> → {r.userEmail} (+{r.minutesAdded}m)
                </span>
                <span className="text-[10px] text-rose-200/60 shrink-0">{formatDateTime(r.redeemedAt)}</span>
              </div>
            ))}
          </div>
        </AdminAccordionCard>
      )}
    </div>
  );
}
