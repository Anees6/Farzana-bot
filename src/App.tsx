import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { MobileHeader } from './components/MobileHeader.tsx';
import { MobileCallingScreen } from './components/MobileCallingScreen.tsx';
import { UserCouponSheet, type UserSheetTab } from './components/UserCouponSheet.tsx';
import { ChatSidebarDrawer } from './components/ChatSidebarDrawer.tsx';
import { TextChatPanel } from './components/TextChatPanel.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { LoginSuccessToast } from './components/LoginSuccessToast.tsx';
import { useVoiceCall } from './hooks/useVoiceCall.ts';
import { useBrowserAgent } from './hooks/useBrowserAgent.ts';
import { auth, authFetch, getOptionalIdToken, logOut, signInWithGoogle } from './lib/firebase.ts';
import { getOrCreateDeviceSessionKey, playNotificationChime, userApiFetch } from './lib/client-api.ts';
import { COMPANION_MOOD_THEMES } from './lib/companion-moods.ts';
import {
  getAnimalVisualTheme,
  playAnimalSound,
  type AnimalPlaybackHandle,
} from './lib/animal-sounds.ts';
import {
  getActiveIndianFestival,
  getIstDateTimeInfo,
  type IndianFestival,
} from './lib/indian-festivals.ts';
import type {
  AnimalShowcasePayload,
  AppThemeConfig,
  AppView,
  ChatMessageDto,
  ChatThreadDto,
  CompanionMood,
  PublicConfig,
  UniversalVisualPayload,
  UserEntitlementsDto,
  UserPreferencesDto,
  UserProfile,
  VisualInfoCard,
} from './types.ts';
import {
  buildThemeCssVars,
  clearUserThemeFromStorage,
  loadUserThemeFromStorage,
  saveUserThemeToStorage,
} from './lib/theme-config.ts';

const ACTIVE_CHAT_THREAD_KEY = 'farzana_active_chat_thread_id';

const DEFAULT_PREFS: UserPreferencesDto = {
  notifyCallComplete: true,
  notifyNewFeatures: true,
  notifySound: true,
  notifyVibration: true,
  dndMode: false,
  loginAlertEnabled: true,
  isTempLocked: false,
  twoFactorEnabled: false,
  chatHistoryEnabled: true,
  autoSaveEnabled: true,
  chatThemeId: 1,
  chatFontSize: 'md',
};

const ANIMAL_AUTO_CLEAR_MS = 10_000;

const DEFAULT_CONFIG: PublicConfig = {
  assistantName: 'FARZANA',
  creatorAttribution: 'Aneesh Pallam',
  greetingText: 'Assalamu Alaikum!',
  voiceName: 'Sulafat',
  voiceGender: 'female',
  voiceStylePreset: 'malabar_female',
  voiceTone: 'natural',
  voiceSpeed: 100,
  defaultLanguage: 'ml',
  defaultFreeMinutes: 10,
  retentionDays: 180,
  wikipediaEnabled: true,
  bargeInEnabled: true,
  couponsEnabled: true,
  liveVoiceEnabled: true,
  googleLoginEnabled: true,
  facebookLoginEnabled: true,
  headerCustomCss: null,
  headerGraphicUrl: null,
};

export default function App() {
  const [view, setView] = useState<AppView>('call');
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(600);
  const [userSheetOpen, setUserSheetOpen] = useState(false);
  const [userSheetTab, setUserSheetTab] = useState<UserSheetTab>('account');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [textChatOpen, setTextChatOpen] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferencesDto>(() => {
    try {
      const savedThemeId = Number(localStorage.getItem('farzana_chat_theme_id') || '1');
      return {
        ...DEFAULT_PREFS,
        chatThemeId: savedThemeId >= 1 && savedThemeId <= 50 ? savedThemeId : 1,
      };
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const [chatThreads, setChatThreads] = useState<ChatThreadDto[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<number | null>(() => {
    try {
      const raw = Number(localStorage.getItem(ACTIVE_CHAT_THREAD_KEY) || '0');
      return Number.isInteger(raw) && raw > 0 ? raw : null;
    } catch {
      return null;
    }
  });
  const [chatMessages, setChatMessages] = useState<ChatMessageDto[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [visualCard, setVisualCard] = useState<VisualInfoCard | null>(null);
  const [universalVisual, setUniversalVisual] = useState<UniversalVisualPayload | null>(null);
  const [companionMood, setCompanionMood] = useState<CompanionMood>('neutral');
  const [activeFestival, setActiveFestival] = useState<IndianFestival | null>(() =>
    getActiveIndianFestival(new Date()),
  );
  const [animalShowcase, setAnimalShowcase] = useState<AnimalShowcasePayload | null>(null);
  const [animalPhase, setAnimalPhase] = useState<'enter' | 'exit'>('enter');
  const [animalSoundLevel, setAnimalSoundLevel] = useState(0);
  const [isAnimalSoundPlaying, setIsAnimalSoundPlaying] = useState(false);
  const [animalRemainingMs, setAnimalRemainingMs] = useState(ANIMAL_AUTO_CLEAR_MS);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('farzana_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [userCustomTheme, setUserCustomTheme] = useState<AppThemeConfig | null>(null);
  const [entitlements, setEntitlements] = useState<UserEntitlementsDto | null>(null);
  const [themeSaving, setThemeSaving] = useState(false);
  // iPhone Dynamic Island login success notification state
  const [loginToastOpen, setLoginToastOpen] = useState(false);
  const [loginToastName, setLoginToastName] = useState<string | null>(null);
  const hadAuthUserRef = useRef<boolean | null>(null);
  const lastConfigJsonRef = useRef<string>('');
  const lastProfileJsonRef = useRef<string>('');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const animalPlaybackRef = useRef<AnimalPlaybackHandle | null>(null);
  const animalClearTimerRef = useRef<number | null>(null);
  const animalExitTimerRef = useRef<number | null>(null);
  const animalCountdownRef = useRef<number | null>(null);
  const animalDeadlineRef = useRef<number>(0);

  const stopAnimalTimers = useCallback(() => {
    if (animalClearTimerRef.current) {
      window.clearTimeout(animalClearTimerRef.current);
      animalClearTimerRef.current = null;
    }
    if (animalExitTimerRef.current) {
      window.clearTimeout(animalExitTimerRef.current);
      animalExitTimerRef.current = null;
    }
    if (animalCountdownRef.current) {
      window.clearInterval(animalCountdownRef.current);
      animalCountdownRef.current = null;
    }
  }, []);

  const stopAnimalAudio = useCallback(() => {
    if (animalPlaybackRef.current) {
      animalPlaybackRef.current.stop();
      animalPlaybackRef.current = null;
    }
    setAnimalSoundLevel(0);
    setIsAnimalSoundPlaying(false);
  }, []);

  const clearAnimalShowcase = useCallback(
    (immediate = false) => {
      stopAnimalTimers();
      stopAnimalAudio();
      if (immediate) {
        setAnimalShowcase(null);
        setAnimalPhase('enter');
        setAnimalRemainingMs(ANIMAL_AUTO_CLEAR_MS);
        return;
      }
      setAnimalShowcase((current) => {
        if (!current) return null;
        setAnimalPhase('exit');
        animalExitTimerRef.current = window.setTimeout(() => {
          setAnimalShowcase(null);
          setAnimalPhase('enter');
          setAnimalRemainingMs(ANIMAL_AUTO_CLEAR_MS);
        }, 270);
        return current;
      });
    },
    [stopAnimalAudio, stopAnimalTimers],
  );

  const startAnimalAutoClearCountdown = useCallback(() => {
    if (animalClearTimerRef.current) window.clearTimeout(animalClearTimerRef.current);
    if (animalCountdownRef.current) window.clearInterval(animalCountdownRef.current);
    animalDeadlineRef.current = Date.now() + ANIMAL_AUTO_CLEAR_MS;
    setAnimalRemainingMs(ANIMAL_AUTO_CLEAR_MS);
    animalCountdownRef.current = window.setInterval(() => {
      const remaining = Math.max(0, animalDeadlineRef.current - Date.now());
      setAnimalRemainingMs(remaining);
    }, 100);
    animalClearTimerRef.current = window.setTimeout(() => {
      clearAnimalShowcase(false);
    }, ANIMAL_AUTO_CLEAR_MS);
  }, [clearAnimalShowcase]);

  const showAnimalShowcase = useCallback(
    (animal: AnimalShowcasePayload) => {
      stopAnimalTimers();
      stopAnimalAudio();
      setVisualCard(null);
      setUniversalVisual(null);
      setAnimalShowcase(animal);
      setAnimalPhase('enter');
      startAnimalAutoClearCountdown();
      setIsAnimalSoundPlaying(true);
      animalPlaybackRef.current = playAnimalSound(animal.animalKey, {
        onLevel: (lvl) => setAnimalSoundLevel(lvl),
        onEnd: () => {
          animalPlaybackRef.current = null;
          setAnimalSoundLevel(0);
          setIsAnimalSoundPlaying(false);
        },
      });
    },
    [startAnimalAutoClearCountdown, stopAnimalAudio, stopAnimalTimers],
  );

  const replayAnimalSound = useCallback(() => {
    if (!animalShowcase) return;
    stopAnimalAudio();
    startAnimalAutoClearCountdown();
    setIsAnimalSoundPlaying(true);
    animalPlaybackRef.current = playAnimalSound(animalShowcase.animalKey, {
      onLevel: (lvl) => setAnimalSoundLevel(lvl),
      onEnd: () => {
        animalPlaybackRef.current = null;
        setAnimalSoundLevel(0);
        setIsAnimalSoundPlaying(false);
      },
    });
  }, [animalShowcase, startAnimalAutoClearCountdown, stopAnimalAudio]);

  useEffect(() => {
    return () => {
      stopAnimalTimers();
      stopAnimalAudio();
    };
  }, [stopAnimalAudio, stopAnimalTimers]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('farzana_theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchPublicConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/public-config');
      if (res.ok) {
        const json = (await res.json()) as PublicConfig;
        const serialized = JSON.stringify(json);
        if (serialized !== lastConfigJsonRef.current) {
          lastConfigJsonRef.current = serialized;
          setConfig(json);
        }
      }
    } catch {
      // Keep default config
    }
  }, []);

  const syncUserAccount = useCallback(async () => {
    if (!auth.currentUser) {
      lastProfileJsonRef.current = '';
      setProfile(null);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const json = (await res.json()) as {
          user: UserProfile;
          remainingSeconds: number;
        };
        const serialized = JSON.stringify({
          user: json.user,
          remainingSeconds: json.remainingSeconds,
        });
        if (serialized !== lastProfileJsonRef.current) {
          lastProfileJsonRef.current = serialized;
          setProfile(json.user);
          setRemainingSeconds(json.remainingSeconds);
        }
      }
    } catch {
      // Ignore transient auth sync error
    }
  }, []);

  useEffect(() => {
    void fetchPublicConfig();
    const timer = window.setInterval(() => {
      void fetchPublicConfig();
    }, 30_000);
    const onFocus = () => {
      void fetchPublicConfig();
      const nextFest = getActiveIndianFestival(new Date());
      setActiveFestival((prev) => (prev?.id === nextFest?.id ? prev : nextFest));
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchPublicConfig]);

  // Strict IST 11:59 PM cutoff: clear or switch festival graphics automatically at 00:00 IST
  useEffect(() => {
    let midnightTimer: number | null = null;
    const syncFestival = () => {
      const nextFest = getActiveIndianFestival(new Date());
      setActiveFestival((prev) => (prev?.id === nextFest?.id ? prev : nextFest));
    };
    const scheduleNextMidnight = () => {
      const ist = getIstDateTimeInfo(new Date());
      syncFestival();
      midnightTimer = window.setTimeout(() => {
        syncFestival();
        scheduleNextMidnight();
      }, ist.msUntilNextIstMidnight + 1000);
    };
    scheduleNextMidnight();
    const safetyInterval = window.setInterval(syncFestival, 30_000);
    return () => {
      if (midnightTimer) window.clearTimeout(midnightTimer);
      window.clearInterval(safetyInterval);
    };
  }, []);

  const loadPreferences = useCallback(async () => {
    try {
      const res = await userApiFetch('/api/me/preferences');
      if (res.ok) {
        const json = (await res.json()) as { preferences: UserPreferencesDto };
        if (json.preferences) {
          setPreferences(json.preferences);
          try {
            localStorage.setItem('farzana_chat_theme_id', String(json.preferences.chatThemeId));
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // non-fatal
    }
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<UserPreferencesDto>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
    if (patch.chatThemeId) {
      try {
        localStorage.setItem('farzana_chat_theme_id', String(patch.chatThemeId));
      } catch {
        // ignore
      }
    }
    try {
      const res = await userApiFetch('/api/me/preferences', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const json = (await res.json()) as { preferences: UserPreferencesDto };
        if (json.preferences) setPreferences(json.preferences);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const loadChatThreads = useCallback(async () => {
    try {
      const res = await userApiFetch('/api/chats');
      if (res.ok) {
        const json = (await res.json()) as { threads: ChatThreadDto[] };
        setChatThreads(json.threads ?? []);
      }
    } catch {
      // non-fatal
    }
  }, []);

  const loadThreadMessages = useCallback(async (threadId: number) => {
    setChatLoading(true);
    setChatError(null);
    try {
      const res = await userApiFetch(`/api/chats/${threadId}/messages`);
      if (res.ok) {
        const json = (await res.json()) as { messages: ChatMessageDto[] };
        setChatMessages(json.messages ?? []);
      } else if (res.status === 404) {
        setActiveThreadId(null);
        setChatMessages([]);
      }
    } catch {
      setChatError('Unable to load chat messages.');
    } finally {
      setChatLoading(false);
    }
  }, []);

  const createNewChat = useCallback(async (): Promise<ChatThreadDto | null> => {
    try {
      const res = await userApiFetch('/api/chats', {
        method: 'POST',
        body: JSON.stringify({ title: 'New Chat' }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { thread: ChatThreadDto };
      setChatThreads((prev) => [json.thread, ...prev]);
      setActiveThreadId(json.thread.id);
      setChatMessages([]);
      setChatError(null);
      try {
        localStorage.setItem(ACTIVE_CHAT_THREAD_KEY, String(json.thread.id));
      } catch {
        // ignore
      }
      return json.thread;
    } catch {
      return null;
    }
  }, []);

  const ensureActiveThreadId = useCallback(async (): Promise<number | null> => {
    if (activeThreadId && chatThreads.some((t) => t.id === activeThreadId)) {
      return activeThreadId;
    }
    const existing = chatThreads.find((t) => !t.isArchived);
    if (existing) {
      setActiveThreadId(existing.id);
      try {
        localStorage.setItem(ACTIVE_CHAT_THREAD_KEY, String(existing.id));
      } catch {
        // ignore
      }
      return existing.id;
    }
    const created = await createNewChat();
    return created?.id ?? null;
  }, [activeThreadId, chatThreads, createNewChat]);

  const handleSelectThread = useCallback(
    (threadId: number) => {
      setActiveThreadId(threadId);
      try {
        localStorage.setItem(ACTIVE_CHAT_THREAD_KEY, String(threadId));
      } catch {
        // ignore
      }
      void loadThreadMessages(threadId);
      setTextChatOpen(true);
    },
    [loadThreadMessages],
  );

  const handleSendChatMessage = useCallback(
    async (content: string, replyToMessageId: number | null): Promise<boolean> => {
      setChatSending(true);
      setChatError(null);
      try {
        const tid = await ensureActiveThreadId();
        if (!tid) {
          setChatError('Could not open a chat thread.');
          return false;
        }
        const res = await userApiFetch(`/api/chats/${tid}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            content,
            replyToMessageId,
            language: config.defaultLanguage === 'en' ? 'en' : 'ml',
          }),
        });
        const json = (await res.json()) as {
          userMessage?: ChatMessageDto;
          assistantMessage?: ChatMessageDto;
          error?: string;
        };
        if (!res.ok || !json.userMessage || !json.assistantMessage) {
          setChatError(json.error || 'Could not send message.');
          return false;
        }
        setChatMessages((prev) => [...prev, json.userMessage!, json.assistantMessage!]);
        void loadChatThreads();
        playNotificationChime({
          soundEnabled: preferences.notifySound,
          vibrationEnabled: preferences.notifyVibration,
          dndMode: preferences.dndMode,
        });
        return true;
      } catch {
        setChatError('Network error. Try again.');
        return false;
      } finally {
        setChatSending(false);
      }
    },
    [
      config.defaultLanguage,
      ensureActiveThreadId,
      loadChatThreads,
      preferences.dndMode,
      preferences.notifySound,
      preferences.notifyVibration,
    ],
  );

  const handleDeleteChatMessage = useCallback(
    async (msgId: number) => {
      if (!activeThreadId) return;
      const res = await userApiFetch(`/api/chats/${activeThreadId}/messages/${msgId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setChatMessages((prev) => prev.filter((m) => m.id !== msgId));
      }
    },
    [activeThreadId],
  );

  const handleClearActiveChat = useCallback(async () => {
    if (!activeThreadId) return;
    const res = await userApiFetch(`/api/chats/${activeThreadId}/messages`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setChatMessages([]);
      void loadChatThreads();
    }
  }, [activeThreadId, loadChatThreads]);

  const handleExportThread = useCallback(async (threadId: number, format: 'txt' | 'json') => {
    try {
      const res = await userApiFetch(`/api/chats/${threadId}/export?format=${format}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `farzana-chat-${threadId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, []);

  const handleRenameThread = useCallback(async (threadId: number, title: string) => {
    setChatThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, title } : t)));
    await userApiFetch(`/api/chats/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  }, []);

  const handleTogglePinThread = useCallback(async (threadId: number, isPinned: boolean) => {
    setChatThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, isPinned } : t)));
    await userApiFetch(`/api/chats/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned }),
    });
    void loadChatThreads();
  }, [loadChatThreads]);

  const handleToggleArchiveThread = useCallback(async (threadId: number, isArchived: boolean) => {
    setChatThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, isArchived } : t)));
    await userApiFetch(`/api/chats/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isArchived }),
    });
  }, []);

  const handleDeleteThread = useCallback(
    async (threadId: number) => {
      const res = await userApiFetch(`/api/chats/${threadId}`, { method: 'DELETE' });
      if (res.ok) {
        setChatThreads((prev) => prev.filter((t) => t.id !== threadId));
        if (activeThreadId === threadId) {
          setActiveThreadId(null);
          setChatMessages([]);
          try {
            localStorage.removeItem(ACTIVE_CHAT_THREAD_KEY);
          } catch {
            // ignore
          }
        }
      }
    },
    [activeThreadId],
  );

  const loadEntitlementsAndPrivateTheme = useCallback(async (activeKey: string) => {
    // Immediately swap to this account's local cached theme (or null — NEVER another user's!)
    const cached = loadUserThemeFromStorage(activeKey);
    setUserCustomTheme(cached);
    try {
      const [entRes, themeRes] = await Promise.all([
        userApiFetch('/api/user/entitlements'),
        userApiFetch('/api/user/theme'),
      ]);
      if (entRes.ok) {
        const entJson = (await entRes.json()) as { entitlements?: UserEntitlementsDto };
        if (entJson.entitlements) setEntitlements(entJson.entitlements);
      }
      if (themeRes.ok) {
        const tJson = (await themeRes.json()) as { themeConfig?: AppThemeConfig | null };
        if (tJson.themeConfig?.enabled) {
          setUserCustomTheme(tJson.themeConfig);
          saveUserThemeToStorage(tJson.themeConfig, activeKey);
        } else {
          setUserCustomTheme(null);
          clearUserThemeFromStorage(activeKey);
        }
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    let deferredTimer: number | null = null;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      const guestId =
        (() => {
          try {
            return window.localStorage.getItem('farzana_guest_session_id') || 'anon';
          } catch {
            return 'anon';
          }
        })();
      const activeKey = user?.uid ? `uid:${user.uid}` : `guest:${guestId}`;
      void loadEntitlementsAndPrivateTheme(activeKey);
      // Defer secondary preferences/chat history fetches slightly so initial paint stays silky smooth
      if (deferredTimer) window.clearTimeout(deferredTimer);
      deferredTimer = window.setTimeout(() => {
        void loadPreferences();
        void loadChatThreads();
      }, 180);
      if (user) {
        // Show iPhone Dynamic Island tick notification when user signs in
        if (hadAuthUserRef.current === false) {
          setLoginToastName(user.displayName || user.email?.split('@')[0] || null);
          setLoginToastOpen(true);
        }
        hadAuthUserRef.current = true;
        void syncUserAccount();
        void userApiFetch('/api/me/sessions/heartbeat', { method: 'POST' })
          .then(async (res) => {
            if (res.status === 401) {
              const json = (await res.json().catch(() => ({}))) as { revoked?: boolean };
              if (json.revoked) {
                void logOut();
              }
            }
          })
          .catch(() => {});
      } else {
        hadAuthUserRef.current = false;
        lastProfileJsonRef.current = '';
        setProfile(null);
      }
    });
    return () => {
      if (deferredTimer) window.clearTimeout(deferredTimer);
      unsubscribe();
    };
  }, [loadChatThreads, loadEntitlementsAndPrivateTheme, loadPreferences, syncUserAccount]);

  useEffect(() => {
    if (textChatOpen && activeThreadId) {
      void loadThreadMessages(activeThreadId);
    }
  }, [textChatOpen, activeThreadId, loadThreadMessages]);

  const browser = useBrowserAgent();

  const handleVisualCard = useCallback(
    (card: VisualInfoCard) => {
      clearAnimalShowcase(true);
      setUniversalVisual(null);
      setVisualCard(card);
    },
    [clearAnimalShowcase],
  );

  const handleUniversalVisual = useCallback(
    (visual: UniversalVisualPayload) => {
      clearAnimalShowcase(true);
      setVisualCard(null);
      setUniversalVisual(visual);
    },
    [clearAnimalShowcase],
  );

  const handleClearVisual = useCallback(() => {
    setVisualCard(null);
    setUniversalVisual(null);
  }, []);

  const voice = useVoiceCall({
    bargeInEnabled: config.bargeInEnabled,
    voiceSpeedPct: config.voiceSpeed ?? 98,
    voicePitchPct: config.voicePitch ?? 100,
    voiceVolumePct: config.voiceVolume ?? 100,
    upgradeConfig: config.upgradeConfig,
    onConfigUpdated: () => {
      void fetchPublicConfig();
    },
    onVisualCard: handleVisualCard,
    onUniversalVisual: handleUniversalVisual,
    onClearVisual: handleClearVisual,
    onCompanionMood: setCompanionMood,
    onAnimalShowcase: showAnimalShowcase,
    onClearAnimal: () => clearAnimalShowcase(false),
    onBrowserActivity: () => {
      clearAnimalShowcase(true);
      setVisualCard(null);
      setUniversalVisual(null);
      browser.openBrowserFullScreen();
    },
    onHideBrowser: () => browser.hideBrowser(),
    onCallEnded: () => {
      clearAnimalShowcase(true);
      setUniversalVisual(null);
      setCompanionMood('neutral');
      void syncUserAccount();
      if (preferences.notifyCallComplete) {
        playNotificationChime({
          soundEnabled: preferences.notifySound,
          vibrationEnabled: preferences.notifyVibration,
          dndMode: preferences.dndMode,
        });
      }
    },
    onLimitReached: () => {
      if (firebaseUser && config.couponsEnabled) {
        setUserSheetTab('account');
        setUserSheetOpen(true);
      }
    },
  });

  // Tapping Mute during a call immediately silences the bot and smoothly opens Silent Text Chat!
  const handleToggleMuteWithChat = useCallback(() => {
    const willMute = !voice.isMuted;
    voice.toggleMute();
    if (willMute) {
      setTextChatOpen(true);
      void ensureActiveThreadId();
    } else {
      setTextChatOpen(false);
    }
  }, [ensureActiveThreadId, voice]);

  const activeThread = chatThreads.find((t) => t.id === activeThreadId) ?? null;

  const liveVoiceLocked = config.liveVoiceEnabled === false;

  useEffect(() => {
    if (liveVoiceLocked && voice.isActive) {
      voice.endCall();
    }
  }, [liveVoiceLocked, voice]);

  // Stamp temporary generated files for strict 30-min cleanup when user leaves conversation or closes tab
  useEffect(() => {
    const notifyLeave = () => {
      const guestSessionId = window.localStorage.getItem('farzana_guest_session_id') || '';
      const payload = JSON.stringify({ guestSessionId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/files/conversation-left',
          new Blob([payload], { type: 'application/json' }),
        );
      } else {
        void fetch('/api/files/conversation-left', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };
    window.addEventListener('pagehide', notifyLeave);
    return () => window.removeEventListener('pagehide', notifyLeave);
  }, []);

  // Keep button taps instant with zero forced layout reads or DOM insertion lag

  const handleSignIn = () => {
    if (config.googleLoginEnabled === false) return;
    void signInWithGoogle()
      .then((cred) => {
        const u = cred?.user;
        if (u) {
          setLoginToastName(u.displayName || u.email?.split('@')[0] || null);
          setLoginToastOpen(true);
        }
      })
      .catch(() => {
        voice.setErrorMessage('Sign-in cancelled or unavailable.');
      });
  };

  const handleSignOut = () => {
    void logOut();
    hadAuthUserRef.current = false;
    lastProfileJsonRef.current = '';
    setProfile(null);
    // Clear active user theme immediately so next user NEVER sees previous user's theme
    setUserCustomTheme(null);
  };

  const handleSubmitBrowserTask = useCallback(
    async (goal: string) => {
      const token = await getOptionalIdToken().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Guest-Session-Id': voice.guestSessionId,
        'X-Device-Session-Key': getOrCreateDeviceSessionKey(),
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/browser/task', {
        method: 'POST',
        headers,
        body: JSON.stringify({ goal }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        browser.setWsError(err.error || 'Unable to start browser task.');
        void loadEntitlementsAndPrivateTheme(
          firebaseUser?.uid ? `uid:${firebaseUser.uid}` : `guest:${voice.guestSessionId}`,
        );
        return;
      }
      clearAnimalShowcase(true);
      setVisualCard(null);
      setUniversalVisual(null);
      browser.openBrowserFullScreen();
      void loadEntitlementsAndPrivateTheme(
        firebaseUser?.uid ? `uid:${firebaseUser.uid}` : `guest:${voice.guestSessionId}`,
      );
    },
    [browser, clearAnimalShowcase, firebaseUser?.uid, loadEntitlementsAndPrivateTheme, voice.guestSessionId],
  );

  const activeMoodTheme = COMPANION_MOOD_THEMES[companionMood] ?? COMPANION_MOOD_THEMES.neutral;
  const activeShellBg =
    view === 'call' && !browser.isBrowserOpen && animalShowcase && animalPhase === 'enter'
      ? getAnimalVisualTheme(animalShowcase.animalKey).shellBg
      : activeMoodTheme.shellBg;

  const activeThemeOwnerKey = firebaseUser?.uid
    ? `uid:${firebaseUser.uid}`
    : `guest:${voice.guestSessionId}`;

  const effectiveTheme =
    userCustomTheme?.enabled
      ? userCustomTheme
      : config.themeConfig?.enabled
        ? config.themeConfig
        : null;
  const customThemeVars = buildThemeCssVars(effectiveTheme);

  const handleSaveUserTheme = useCallback(
    async (next: AppThemeConfig) => {
      setThemeSaving(true);
      try {
        const res = await userApiFetch('/api/user/theme', {
          method: 'PUT',
          body: JSON.stringify({ ...next, enabled: true }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          themeConfig?: AppThemeConfig;
          error?: string;
        };
        if (!res.ok || !json.themeConfig) {
          throw new Error(json.error || 'Could not save your personal theme.');
        }
        saveUserThemeToStorage(json.themeConfig, activeThemeOwnerKey);
        setUserCustomTheme(json.themeConfig);
      } finally {
        setThemeSaving(false);
      }
    },
    [activeThemeOwnerKey],
  );

  const handleDeleteUserWallpaper = useCallback(async () => {
    setThemeSaving(true);
    try {
      const res = await userApiFetch('/api/user/theme/wallpaper', { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { themeConfig?: AppThemeConfig | null };
      const updated = json.themeConfig ?? null;
      if (updated?.enabled) {
        saveUserThemeToStorage(updated, activeThemeOwnerKey);
        setUserCustomTheme(updated);
      } else {
        setUserCustomTheme((prev) => {
          if (!prev) return null;
          const next = { ...prev, wallpaperDataUrl: null };
          saveUserThemeToStorage(next, activeThemeOwnerKey);
          return next;
        });
      }
    } finally {
      setThemeSaving(false);
    }
  }, [activeThemeOwnerKey]);

  const handleClearUserTheme = useCallback(async () => {
    setThemeSaving(true);
    try {
      await userApiFetch('/api/user/theme', { method: 'DELETE' });
    } catch {
      // still clear locally
    } finally {
      clearUserThemeFromStorage(activeThemeOwnerKey);
      setUserCustomTheme(null);
      setThemeSaving(false);
    }
  }, [activeThemeOwnerKey]);

  return (
    <div data-theme={theme} className="min-h-[100dvh] w-full flex flex-col items-center justify-center sm:py-4 overflow-x-hidden">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="fixed top-0 inset-x-0 z-50 flex flex-wrap items-center justify-center gap-2 border-b border-amber-400/50 bg-amber-950/95 px-4 py-2 text-center text-[11px] font-medium text-amber-100 backdrop-blur-md"
        >
          <span>
            Google Maps Platform quota reached — live place &amp; traffic lookups are temporarily paused.
          </span>
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-bold text-amber-200 hover:text-white"
          >
            Check Quota Guide
          </a>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="ml-2 rounded border border-amber-300/40 px-1.5 py-0.5 text-[10px] hover:bg-amber-800/50 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* Centered luxury mobile app shell (expands smoothly on desktop when Live Browser is maximized) */}
      <main
        data-custom-theme={effectiveTheme ? 'true' : undefined}
        className={`mobile-shell relative w-full transition-[max-width] duration-300 ${
          view === 'call' && browser.isBrowserOpen && browser.isExpanded
            ? 'max-w-[920px]'
            : 'max-w-[430px]'
        } h-[100dvh] sm:h-[850px] sm:max-h-[92dvh] sm:rounded-[38px] sm:border sm:border-rose-500/25 flex flex-col overflow-hidden`}
        style={{
          ...(theme === 'dark' && !effectiveTheme ? { background: activeShellBg } : {}),
          ...customThemeVars,
        }}
      >
        {/* Full-height Custom Chat/Call Window Wallpaper Layer (from User override or Admin DB) */}
        {view === 'call' && effectiveTheme?.wallpaperDataUrl && (
          <img
            src={effectiveTheme.wallpaperDataUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
            style={{
              opacity: effectiveTheme.wallpaperOpacity / 100,
              filter:
                effectiveTheme.wallpaperBlur > 0
                  ? `blur(${effectiveTheme.wallpaperBlur}px)`
                  : undefined,
            }}
          />
        )}
        {view === 'call' && (
          <>
            <MobileHeader
              firebaseUser={firebaseUser}
              liveVoiceLocked={liveVoiceLocked}
              isMuted={voice.isActive && voice.isMuted}
              profileDrawerOpen={userSheetOpen && !liveVoiceLocked}
              headerCustomCss={config.headerCustomCss}
              headerGraphicUrl={config.headerGraphicUrl}
              activeFestival={activeFestival}
              onOpenUserSheet={() => {
                setUserSheetTab('account');
                setUserSheetOpen((prev) => !prev);
              }}
              onSignOut={handleSignOut}
            />
            <div
              className={`relative flex-1 flex flex-col transition-all duration-300 ${
                liveVoiceLocked ? 'grayscale opacity-75 pointer-events-none select-none' : ''
              }`}
              aria-disabled={liveVoiceLocked}
            >
              <MobileCallingScreen
                callState={voice.callState}
                connectionStatus={voice.connectionStatus}
                isActive={voice.isActive}
                isMuted={voice.isMuted}
                isSpeakerOn={voice.isSpeakerOn}
                durationSeconds={voice.durationSeconds}
                micLevel={voice.micLevel}
                aiLevel={voice.aiLevel}
                errorMessage={voice.errorMessage}
                onDismissError={() => voice.setErrorMessage(null)}
                visualCard={visualCard}
                onDismissCard={() => setVisualCard(null)}
                universalVisual={universalVisual}
                onDismissUniversalVisual={() => setUniversalVisual(null)}
                tempAiText={voice.tempAiText}
                tempTextExpiresAtMs={voice.tempTextExpiresAtMs}
                onTempTextExpired={voice.clearTempAiText}
                upgradeConfig={config.upgradeConfig}
                companionMood={companionMood}
                activeFestival={activeFestival}
                animalShowcase={animalShowcase}
                animalPhase={animalPhase}
                animalSoundLevel={animalSoundLevel}
                isAnimalSoundPlaying={isAnimalSoundPlaying}
                animalRemainingMs={animalRemainingMs}
                animalTotalDurationMs={ANIMAL_AUTO_CLEAR_MS}
                onReplayAnimal={replayAnimalSound}
                onCloseAnimal={() => clearAnimalShowcase(false)}
                onStartCall={() => void voice.startCall()}
                onEndCall={voice.endCall}
                onToggleMute={handleToggleMuteWithChat}
                onToggleSpeaker={voice.toggleSpeaker}
                isCameraOn={voice.isCameraOn}
                cameraStream={voice.cameraStream}
                cameraFacingMode={voice.cameraFacingMode}
                onToggleCamera={() => void voice.toggleCamera()}
                onFlipCamera={() => void voice.flipCamera()}
                browserState={browser.state}
                isBrowserOpen={browser.isBrowserOpen}
                isBrowserExpanded={browser.isExpanded}
                browserError={browser.wsError}
                guestSessionId={voice.guestSessionId}
                userKey={firebaseUser?.uid || voice.guestSessionId}
                theme={theme}
                onToggleTheme={toggleTheme}
                speechRate={voice.speechRate}
                onChangeSpeechRate={voice.setSpeechRate}
                onSubmitBrowserTask={handleSubmitBrowserTask}
                onDismissBrowserError={() => browser.setWsError(null)}
                onOpenBrowser={browser.openBrowser}
                onCloseBrowser={browser.closeBrowser}
                onToggleBrowserExpand={browser.toggleExpanded}
                onStopBrowserTask={browser.stopTask}
                onTakeControlBrowser={browser.takeControl}
                onResumeBrowser={browser.resumeControl}
                onSubmitBrowserClarification={browser.submitClarification}
                onRespondBrowserApproval={browser.respondApproval}
                onSubmitBrowserInput={browser.submitUserInput}
                onBrowserNavigate={browser.navigateToUrl}
                onBrowserClick={browser.clickViewport}
                onBrowserScroll={browser.scrollViewport}
                onBrowserType={browser.typeInViewport}
                onBrowserKey={browser.pressKeyInViewport}
                onBrowserBack={browser.goBack}
                onBrowserForward={browser.goForward}
                onBrowserReload={browser.reloadPage}
                onBrowserHome={browser.goHome}
              />
            </div>
            {liveVoiceLocked && (
              <div className="pointer-events-none absolute inset-x-6 bottom-8 z-30 rounded-2xl border border-white/25 bg-black/85 backdrop-blur-md px-4 py-3 text-center shadow-2xl">
                <p className="text-xs font-semibold text-white">
                  ലൈവ് വോയ്‌സ് ചാറ്റ് താൽക്കാലികമായി നിർത്തിവച്ചിരിക്കുകയാണ്
                </p>
                <p className="text-[11px] text-neutral-300 mt-1">
                  Admin turns Live Voice back ON when ready. Google Sign In / Sign Out remains available above.
                </p>
              </div>
            )}

            <UserCouponSheet
              open={userSheetOpen && !liveVoiceLocked}
              initialTab={userSheetTab}
              onClose={() => setUserSheetOpen(false)}
              firebaseUser={firebaseUser}
              profile={profile}
              remainingSeconds={remainingSeconds}
              couponsEnabled={config.couponsEnabled ?? true}
              subscriptionsEnabled={config.subscriptionsEnabled ?? true}
              googleLoginEnabled={config.googleLoginEnabled ?? true}
              facebookLoginEnabled={config.facebookLoginEnabled ?? true}
              preferences={preferences}
              userTheme={userCustomTheme}
              adminTheme={config.themeConfig ?? null}
              entitlements={entitlements}
              themeSaving={themeSaving}
              onSaveUserTheme={handleSaveUserTheme}
              onClearUserTheme={handleClearUserTheme}
              onDeleteUserWallpaper={handleDeleteUserWallpaper}
              onUpdatePrefs={updatePreferences}
              onRedeemed={(updatedUser, remSec) => {
                setProfile(updatedUser);
                setRemainingSeconds(remSec);
                void loadEntitlementsAndPrivateTheme(activeThemeOwnerKey);
              }}
              onSignOut={handleSignOut}
              onSignIn={handleSignIn}
              onOpenAdmin={() => setView('admin')}
            />
          </>
        )}

        {view === 'admin' && (
          <AdminPanel
            onBack={() => setView('call')}
            onConfigUpdated={() => {
              void fetchPublicConfig();
              void loadEntitlementsAndPrivateTheme(activeThemeOwnerKey);
            }}
          />
        )}
      </main>

      <ChatSidebarDrawer
        open={sidebarOpen && view === 'call'}
        onClose={() => setSidebarOpen(false)}
        threads={chatThreads}
        activeThreadId={activeThreadId}
        preferences={preferences}
        isSignedIn={Boolean(firebaseUser)}
        onSelectThread={handleSelectThread}
        onNewChat={() => {
          void createNewChat().then((created) => {
            if (created) setTextChatOpen(true);
          });
        }}
        onRenameThread={(id, title) => void handleRenameThread(id, title)}
        onTogglePin={(id, pinned) => void handleTogglePinThread(id, pinned)}
        onToggleArchive={(id, archived) => void handleToggleArchiveThread(id, archived)}
        onDeleteThread={(id) => void handleDeleteThread(id)}
        onExportThread={(id, fmt) => void handleExportThread(id, fmt)}
        onUpdatePrefs={(patch) => void updatePreferences(patch)}
        onOpenSettingsTab={(tab) => {
          setUserSheetTab(tab === 'memory' ? 'account' : tab);
          setUserSheetOpen(true);
        }}
      />

      <TextChatPanel
        open={textChatOpen && view === 'call' && !liveVoiceLocked}
        isMutedCall={voice.isMuted}
        callActive={voice.isActive}
        thread={activeThread}
        messages={chatMessages}
        loadingMessages={chatLoading}
        sending={chatSending}
        error={chatError}
        themeId={preferences.chatThemeId}
        fontSize={preferences.chatFontSize}
        isTempLocked={preferences.isTempLocked}
        onClose={() => setTextChatOpen(false)}
        onUnmuteAndResume={
          voice.isActive && voice.isMuted ? handleToggleMuteWithChat : undefined
        }
        onSendMessage={handleSendChatMessage}
        onDeleteMessage={(id) => void handleDeleteChatMessage(id)}
        onClearChat={() => void handleClearActiveChat()}
        onExportChat={(fmt) => {
          if (activeThreadId) void handleExportThread(activeThreadId, fmt);
        }}
        onSelectTheme={(id) => void updatePreferences({ chatThemeId: id })}
        onOpenSidebar={() => setSidebarOpen(true)}
      />

      <LoginSuccessToast
        visible={loginToastOpen}
        name={loginToastName}
        onDone={() => setLoginToastOpen(false)}
      />
    </div>
  );
}
