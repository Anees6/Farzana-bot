import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Clock,
  Cookie,
  Globe,
  History,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { getOptionalIdToken } from '../lib/firebase.ts';
import type {
  BrowserClearSummaryDto,
  ScheduledBrowserTaskDto,
  UserBrowserCookieDto,
  UserBrowserHistoryDto,
  UserBrowserSettingsDto,
} from '../types.ts';

type HomeSubTab = 'tasks' | 'history' | 'privacy';

interface BrowserHomePanelProps {
  guestSessionId: string;
  userKey: string;
}

const DEFAULT_SETTINGS: UserBrowserSettingsDto = {
  autoWorkEnabled: true,
  cookiesEnabled: true,
  locationEnabled: false,
  notificationsEnabled: true,
  autoFillEnabled: true,
  historyEnabled: true,
  popupBlockEnabled: true,
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function BrowserHomePanel({ guestSessionId, userKey }: BrowserHomePanelProps) {
  const [subTab, setSubTab] = useState<HomeSubTab>('tasks');
  const [settings, setSettings] = useState<UserBrowserSettingsDto>(DEFAULT_SETTINGS);
  const [tasks, setTasks] = useState<ScheduledBrowserTaskDto[]>([]);
  const [history, setHistory] = useState<UserBrowserHistoryDto[]>([]);
  const [cookies, setCookies] = useState<UserBrowserCookieDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Task form state
  const [showForm, setShowForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [clearSavedPass, setClearSavedPass] = useState(false);
  const [savingTask, setSavingTask] = useState(false);

  // Clear cookies/history confirmation modal state
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearSummary, setClearSummary] = useState<BrowserClearSummaryDto | null>(null);
  const [clearHistoryOpt, setClearHistoryOpt] = useState(true);
  const [clearCookiesOpt, setClearCookiesOpt] = useState(true);
  const [clearCredsOpt, setClearCredsOpt] = useState(false);
  const [clearing, setClearing] = useState(false);

  const browserFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('X-Guest-Session-Id', guestSessionId);
      const token = await getOptionalIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(path, { ...init, headers });
    },
    [guestSessionId],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await browserFetch('/api/browser-home');
      const json = (await res.json()) as {
        settings?: UserBrowserSettingsDto;
        tasks?: ScheduledBrowserTaskDto[];
        history?: UserBrowserHistoryDto[];
        cookies?: UserBrowserCookieDto[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Could not load Browser Home.');
      if (json.settings) setSettings(json.settings);
      setTasks(json.tasks ?? []);
      setHistory(json.history ?? []);
      setCookies(json.cookies ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Browser Home.');
    } finally {
      setLoading(false);
    }
  }, [browserFetch]);

  useEffect(() => {
    void loadData();
  }, [loadData, userKey]);

  const handleToggleSetting = async (key: keyof UserBrowserSettingsDto) => {
    const nextValue = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: nextValue }));
    setErrorMsg(null);
    try {
      const res = await browserFetch('/api/browser-home/settings', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextValue }),
      });
      if (!res.ok) {
        setSettings((prev) => ({ ...prev, [key]: !nextValue }));
        throw new Error('Could not save setting.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Setting update failed.');
    }
  };

  const resetForm = () => {
    setEditingTaskId(null);
    setTitle('');
    setTargetUrl('');
    setJobDescription('');
    setScheduledTime('09:00');
    setUsername('');
    setPassword('');
    setClearSavedPass(false);
    setShowForm(false);
  };

  const handleStartEdit = (task: ScheduledBrowserTaskDto) => {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setTargetUrl(task.targetUrl);
    setJobDescription(task.jobDescription);
    setScheduledTime(task.scheduledTime);
    setUsername(task.username || '');
    setPassword('');
    setClearSavedPass(false);
    setShowForm(true);
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    setSavingTask(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const isEditing = editingTaskId !== null;
      const payload: Record<string, unknown> = {
        title: title.trim(),
        targetUrl: targetUrl.trim(),
        jobDescription: jobDescription.trim(),
        scheduledTime: scheduledTime.trim(),
        username: username.trim(),
      };
      if (password.length > 0) {
        payload['password'] = password;
      } else if (isEditing && clearSavedPass) {
        payload['clearPassword'] = true;
      }

      const res = await browserFetch(
        isEditing ? `/api/browser-home/tasks/${editingTaskId}` : '/api/browser-home/tasks',
        {
          method: isEditing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save task.');
      setPassword('');
      resetForm();
      setNotice(
        isEditing ? 'Scheduled task updated securely.' : 'Scheduled task saved (password encrypted).',
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingTask(false);
    }
  };

  const handleToggleTask = async (task: ScheduledBrowserTaskDto) => {
    const res = await browserFetch(`/api/browser-home/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !task.enabled }),
    });
    if (res.ok) {
      await loadData();
    }
  };

  const handleDeleteTask = async (id: number) => {
    const res = await browserFetch(`/api/browser-home/tasks/${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setNotice('Scheduled task deleted.');
      await loadData();
    }
  };

  const openClearDialog = async () => {
    setErrorMsg(null);
    setNotice(null);
    setClearHistoryOpt(true);
    setClearCookiesOpt(true);
    setClearCredsOpt(false);
    try {
      const res = await browserFetch('/api/browser-home/clear-summary');
      const json = (await res.json()) as { summary?: BrowserClearSummaryDto; error?: string };
      if (!res.ok || !json.summary) throw new Error(json.error || 'Unable to inspect stored data.');
      setClearSummary(json.summary);
      setClearModalOpen(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load clear summary.');
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    setErrorMsg(null);
    try {
      const res = await browserFetch('/api/browser-home/clear', {
        method: 'POST',
        body: JSON.stringify({
          clearHistory: clearHistoryOpt,
          clearCookies: clearCookiesOpt,
          clearScheduledCredentials: clearCredsOpt,
        }),
      });
      const json = (await res.json()) as {
        deletedHistory?: number;
        deletedCookies?: number;
        clearedCredentials?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Could not clear browser data.');
      setClearModalOpen(false);
      setNotice(
        `Cleared ${json.deletedHistory ?? 0} history items, ${json.deletedCookies ?? 0} cookie domains${
          json.clearedCredentials ? `, and ${json.clearedCredentials} saved logins` : ''
        }.`,
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Clear failed.');
    } finally {
      setClearing(false);
    }
  };

  const permissionItems: Array<{
    key: keyof UserBrowserSettingsDto;
    label: string;
    desc: string;
  }> = [
    { key: 'cookiesEnabled', label: 'Cookies', desc: 'Save site session cookies per user' },
    { key: 'historyEnabled', label: 'History', desc: 'Keep task & browsing history in your profile' },
    { key: 'autoFillEnabled', label: 'Auto-Fill Login', desc: 'Fill encrypted scheduled logins automatically' },
    { key: 'popupBlockEnabled', label: 'Pop-up Blocker', desc: 'Auto-block intrusive pop-ups' },
    { key: 'notificationsEnabled', label: 'Notifications', desc: 'Share task updates during your next call' },
    { key: 'locationEnabled', label: 'Location', desc: 'Allow websites to request location' },
  ];

  return (
    <div className="space-y-2.5 text-rose-50 max-h-[60vh] overflow-y-auto pr-0.5">
      {/* Sub-navigation bar */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 flex-1 min-w-0">
          {(
            [
              ['tasks', 'Auto & Tasks', Clock],
              ['history', 'History', History],
              ['privacy', 'Cookies', Cookie],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === id
                  ? 'bg-gradient-to-r from-rose-600 to-red-700 text-white'
                  : 'bg-white/[0.06] text-rose-200/80 hover:text-white'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          aria-label="Refresh Browser Home"
          className="flex h-7 w-7 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10 text-rose-200 hover:text-white cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1.5 text-[10px] text-emerald-100">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-400/45 bg-rose-950/75 px-2.5 py-1.5 text-[10px] text-rose-100">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: Auto Work & Scheduled Tasks */}
      {subTab === 'tasks' && (
        <div className="space-y-2.5">
          {/* Master Auto Browser Work Toggle */}
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-black/50 border border-rose-400/30 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Auto Browser Work</p>
              <p className="text-[10px] text-rose-200/70">
                Run scheduled jobs automatically &amp; share results on your next call.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoWorkEnabled}
              onClick={() => void handleToggleSetting('autoWorkEnabled')}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                settings.autoWorkEnabled ? 'bg-emerald-500' : 'bg-white/20'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.autoWorkEnabled ? 'translate-x-5.5 left-0' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between px-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/75">
              Scheduled Tasks ({tasks.length})
            </span>
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm();
                } else {
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600/85 hover:bg-rose-500 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer"
            >
              {showForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
              {showForm ? 'Close' : 'Add Job'}
            </button>
          </div>

          {showForm && (
            <form
              onSubmit={(e) => void handleSaveTask(e)}
              className="rounded-2xl border border-rose-400/40 bg-black/65 p-3 space-y-2"
            >
              <p className="text-[11px] font-semibold text-white">
                {editingTaskId !== null ? 'Edit Scheduled Job' : 'New Scheduled Browser Job'}
              </p>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Job title (e.g. Daily Order Check)"
                className="w-full rounded-xl bg-black/60 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
              />
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  required
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="col-span-2 rounded-xl bg-black/60 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
                />
                <input
                  type="time"
                  required
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="rounded-xl bg-black/60 border border-rose-400/30 px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-rose-300"
                />
              </div>
              <textarea
                required
                rows={2}
                maxLength={600}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="What should the AI do on this website?"
                className="w-full rounded-xl bg-black/60 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username / Email (optional)"
                  className="rounded-xl bg-black/60 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editingTaskId ? 'New password (optional)' : 'Password (encrypted)'}
                  className="rounded-xl bg-black/60 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
                />
              </div>
              <p className="flex items-center gap-1 text-[9px] text-emerald-200/80">
                <Lock className="h-2.5 w-2.5 shrink-0" />
                Passwords are AES-256 encrypted on the server and never shown in plain text.
              </p>
              {editingTaskId !== null && (
                <label className="flex items-center gap-1.5 text-[10px] text-rose-200/85">
                  <input
                    type="checkbox"
                    checked={clearSavedPass}
                    onChange={(e) => setClearSavedPass(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Remove saved password
                </label>
              )}
              <button
                type="submit"
                disabled={savingTask}
                className="w-full py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {savingTask ? 'Saving...' : editingTaskId !== null ? 'Update Job' : 'Save Scheduled Job'}
              </button>
            </form>
          )}

          {tasks.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/35 py-6 text-center text-[11px] text-rose-200/65">
              No scheduled browser jobs yet. Tap &ldquo;Add Job&rdquo; to automate a daily check.
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-2xl border border-rose-400/25 bg-black/45 p-2.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-white truncate">{task.title}</p>
                      <p className="text-[10px] text-rose-200/70 truncate">{task.targetUrl}</p>
                    </div>
                    <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-mono text-amber-200 shrink-0">
                      {task.scheduledTime}
                    </span>
                  </div>
                  <p className="text-[10px] text-rose-100/80 line-clamp-2">{task.jobDescription}</p>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <div className="flex items-center gap-1.5 text-[9px] text-rose-200/75 min-w-0">
                      {task.hasPassword && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-300 shrink-0">
                          <KeyRound className="h-2.5 w-2.5" />
                          Saved
                        </span>
                      )}
                      {task.lastStatus && (
                        <span className="truncate">Last: {task.lastStatus}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleTask(task)}
                        className={`px-2 py-0.5 rounded-md text-[9px] font-semibold cursor-pointer ${
                          task.enabled
                            ? 'bg-emerald-600/35 text-emerald-100 border border-emerald-400/40'
                            : 'bg-white/10 text-rose-200/70 border border-white/15'
                        }`}
                      >
                        {task.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(task)}
                        aria-label="Edit task"
                        className="p-1 rounded-md bg-white/[0.06] text-rose-200 hover:text-white cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTask(task.id)}
                        aria-label="Delete task"
                        className="p-1 rounded-md bg-white/[0.06] text-rose-300 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {task.lastResultSummary && (
                    <p className="text-[9px] text-emerald-100/80 bg-emerald-950/35 rounded-lg px-2 py-1 line-clamp-2">
                      {task.lastResultSummary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Per-User Browser History */}
      {subTab === 'history' && (
        <div className="space-y-2">
          {history.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/35 py-8 text-center text-[11px] text-rose-200/65">
              No browser task history saved for your account yet.
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-rose-400/20 bg-black/45 p-2.5 space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-semibold text-white leading-snug line-clamp-1">
                    {item.goal}
                  </p>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase shrink-0 ${
                      item.source === 'scheduled'
                        ? 'bg-sky-500/25 text-sky-200'
                        : 'bg-white/10 text-rose-200/80'
                    }`}
                  >
                    {item.source}
                  </span>
                </div>
                {item.targetUrl && (
                  <p className="text-[9px] text-rose-200/60 truncate">{item.targetUrl}</p>
                )}
                <p className="text-[10px] text-rose-100/85 leading-snug">{item.summary}</p>
                {item.findings.length > 0 && (
                  <ul className="space-y-0.5 pt-1 border-t border-white/10 text-[9px] text-emerald-100/85">
                    {item.findings.slice(0, 4).map((f, idx) => (
                      <li key={idx}>• {f}</li>
                    ))}
                  </ul>
                )}
                <div className="flex items-center justify-between text-[9px] text-rose-200/55 pt-0.5">
                  <span className="capitalize">{item.status}</span>
                  <span>{formatDateTime(item.createdAt)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: Cookies, Permissions & Clear Warning */}
      {subTab === 'privacy' && (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            {permissionItems.map((perm) => {
              const on = settings[perm.key];
              return (
                <div
                  key={perm.key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white">{perm.label}</p>
                    <p className="text-[9px] text-rose-200/65">{perm.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => void handleToggleSetting(perm.key)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                      on ? 'bg-rose-500' : 'bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        on ? 'translate-x-4 left-0.5' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-black/45 border border-rose-400/20 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-100">
                <Globe className="h-3 w-3 text-rose-300" />
                Saved Site Cookies ({cookies.length})
              </span>
              <span className="inline-flex items-center gap-1 text-[9px] text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Isolated per user
              </span>
            </div>
            {cookies.length === 0 ? (
              <p className="text-[10px] text-rose-200/60">No cookie domains recorded yet.</p>
            ) : (
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {cookies.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2 py-1 text-[10px]"
                  >
                    <span className="text-white truncate">{c.domain}</span>
                    <span className="text-rose-200/70 shrink-0 font-mono">
                      {c.cookieCount}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void openClearDialog()}
            className="w-full py-2 rounded-xl bg-rose-950/85 hover:bg-rose-800/80 border border-rose-400/45 text-[11px] font-semibold text-rose-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cookies &amp; History
          </button>
        </div>
      )}

      {/* Explicit Warning Dialog before permanent DB deletion */}
      {clearModalOpen && clearSummary && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="glass-ruby w-full max-w-[360px] rounded-[26px] border border-rose-400/60 p-4 space-y-3 shadow-[0_24px_60px_rgba(0,0,0,0.95)]">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600/25 border border-rose-400/50 text-rose-300 shrink-0">
                <AlertTriangle className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">സ്ഥിരമായി ഡിലീറ്റ് ചെയ്യണോ?</h3>
                <p className="text-[11px] text-rose-100/90 leading-snug mt-0.5">
                  ഇവയെല്ലാം ഡിലീറ്റ് ചെയ്താൽ എല്ലാ ഹിസ്റ്ററിയും ഡാറ്റയും ഡാറ്റാബേസിൽ നിന്ന് സ്ഥിരമായി പോകും. ഉറപ്പാണോ?
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-black/55 border border-white/10 p-2.5 space-y-1.5 text-[11px]">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-rose-100">
                  <input
                    type="checkbox"
                    checked={clearHistoryOpt}
                    onChange={(e) => setClearHistoryOpt(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Browser History
                </span>
                <span className="font-mono text-rose-200">{clearSummary.historyCount} items</span>
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-rose-100">
                  <input
                    type="checkbox"
                    checked={clearCookiesOpt}
                    onChange={(e) => setClearCookiesOpt(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Site Cookies
                </span>
                <span className="font-mono text-rose-200">
                  {clearSummary.cookieDomainCount} domains
                </span>
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-rose-100">
                  <input
                    type="checkbox"
                    checked={clearCredsOpt}
                    onChange={(e) => setClearCredsOpt(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Saved Task Logins
                </span>
                <span className="font-mono text-amber-200">
                  {clearSummary.savedCredentialsCount} saved
                </span>
              </label>

              {clearSummary.cookieDomains.length > 0 && (
                <p className="text-[9px] text-rose-200/65 pt-1 border-t border-white/10 truncate">
                  Sites: {clearSummary.cookieDomains.join(', ')}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={clearing || (!clearHistoryOpt && !clearCookiesOpt && !clearCredsOpt)}
                onClick={() => void handleConfirmClear()}
                className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {clearing ? 'Deleting...' : 'ഉറപ്പ് — Delete All'}
              </button>
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-rose-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
