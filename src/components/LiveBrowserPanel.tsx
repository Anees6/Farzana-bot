import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  CornerDownLeft,
  Delete,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Hand,
  HelpCircle,
  History,
  Home,
  KeyRound,
  Keyboard,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  MousePointer2,
  Play,
  RotateCw,
  Send,
  ShieldAlert,
  Smartphone,
  Square,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { getOptionalIdToken } from '../lib/firebase.ts';
import type { BrowserAgentStateSnapshot } from '../types.ts';
import { BrowserHomePanel } from './BrowserHomePanel.tsx';

const AVATAR_SRC = '/assets/aistudio/screenshot_2026-12-21-18-27-58_998ead15.png';

const MOBILE_SPEED_DIAL = [
  { label: 'Google', url: 'https://www.google.com/?hl=en&gl=US', badge: 'G' },
  { label: 'YouTube', url: 'https://www.youtube.com/?hl=en&gl=US', badge: 'YT' },
  { label: 'Instagram', url: 'https://www.instagram.com/', badge: 'IG' },
  { label: 'Amazon', url: 'https://www.amazon.in/', badge: 'AZ' },
  { label: 'Flipkart', url: 'https://www.flipkart.com/', badge: 'FK' },
  { label: 'Swiggy', url: 'https://www.swiggy.com/', badge: 'SW' },
  { label: 'Zomato', url: 'https://www.zomato.com/', badge: 'ZM' },
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/', badge: 'W' },
];

type BrowserPanelTab = 'live' | 'home';
type LiveSubPanel = 'none' | 'timeline' | 'shots' | 'docs';

interface DocAnalysisState {
  filename: string;
  fileType: string;
  sizeBytes: number;
  summary: string;
  keyPoints: string[];
}

interface LiveBrowserPanelProps {
  state: BrowserAgentStateSnapshot;
  phase: 'enter' | 'exit';
  isExpanded: boolean;
  wsError: string | null;
  guestSessionId: string;
  userKey: string;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onSubmitTask?: (goal: string) => Promise<void> | void;
  onDismissError: () => void;
  onMinimize: () => void;
  onToggleExpand: () => void;
  onStopTask: () => void;
  onTakeControl: () => void;
  onResumeControl: () => void;
  onSubmitClarification: (answer: string | null) => void;
  onRespondApproval: (approved: boolean) => void;
  onSubmitUserInput: (values: Record<string, string> | null) => void;
  onNavigateUrl?: (url: string) => Promise<void> | void;
  onClickViewport?: (
    x: number,
    y: number,
  ) => Promise<{ ok: boolean; focusedInput?: boolean; inputType?: string; inputLabel?: string } | null>;
  onScrollViewport?: (deltaY: number) => void;
  onTypeInViewport?: (text: string, pressEnter: boolean) => Promise<void> | void;
  onPressKey?: (key: string) => Promise<void> | void;
  onGoBack?: () => Promise<void> | void;
  onGoForward?: () => Promise<void> | void;
  onReload?: () => Promise<void> | void;
  onGoHome?: () => Promise<void> | void;
}

export function LiveBrowserPanel({
  state,
  phase,
  isExpanded,
  wsError,
  guestSessionId,
  userKey,
  theme = 'dark',
  onToggleTheme,
  onSubmitTask,
  onDismissError,
  onMinimize,
  onToggleExpand,
  onStopTask,
  onTakeControl,
  onResumeControl,
  onSubmitClarification,
  onRespondApproval,
  onSubmitUserInput,
  onNavigateUrl,
  onClickViewport,
  onScrollViewport,
  onTypeInViewport,
  onPressKey,
  onGoBack,
  onGoForward,
  onReload,
  onGoHome,
}: LiveBrowserPanelProps) {
  const hasUrgentPrompt = Boolean(
    state.pendingInputRequest ||
      state.pendingApproval ||
      state.pendingClarification ||
      state.userInteractionReason === 'captcha',
  );

  const [activeTab, setActiveTab] = useState<BrowserPanelTab>(
    state.isRunning || hasUrgentPrompt ? 'live' : 'home',
  );
  const [subPanel, setSubPanel] = useState<LiveSubPanel>('none');
  const [taskInput, setTaskInput] = useState('');
  const [taskSending, setTaskSending] = useState(false);
  const [previewShot, setPreviewShot] = useState<{ label: string; url: string; dataUrl: string } | null>(null);
  const [docQuestion, setDocQuestion] = useState('');
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<DocAnalysisState | null>(null);
  const docFileRef = useRef<HTMLInputElement | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [useSavedPassword, setUseSavedPassword] = useState(false);
  const [saveCredential, setSaveCredential] = useState(false);
  const [clarificationText, setClarificationText] = useState('');
  const [showResultBanner, setShowResultBanner] = useState(true);

  // Full Mobile Chrome Takeover Mode state
  const [addressDraft, setAddressDraft] = useState(state.url && state.url !== 'about:blank' ? state.url : '');
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [showKeyboardBar, setShowKeyboardBar] = useState(false);
  const [keyboardText, setKeyboardText] = useState('');
  const [keyboardLabel, setKeyboardLabel] = useState('Type on page...');
  const [keyboardInputType, setKeyboardInputType] = useState<'text' | 'password' | 'email' | 'tel' | 'search' | 'url' | 'numeric'>('text');
  const [tapRipple, setTapRipple] = useState<{ x: number; y: number; seq: number } | null>(null);
  const keyboardInputRef = useRef<HTMLInputElement | null>(null);
  const viewportImgRef = useRef<HTMLImageElement | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; lastY: number; moved: boolean } | null>(null);

  const isAutonomousLocked = state.controlMode === 'autonomous';
  const isUserHandoff = state.controlMode === 'user_interaction';
  const isFullMobileChrome = isUserHandoff && !hasUrgentPrompt;

  // Sync URL bar with current browser URL unless user is typing
  useEffect(() => {
    if (!isEditingAddress) {
      setAddressDraft(state.url && state.url !== 'about:blank' ? state.url : '');
    }
  }, [state.url, isEditingAddress]);

  // Auto-switch to Live view whenever AI starts working, user takes control, or input/approval needed
  useEffect(() => {
    if (state.isRunning || hasUrgentPrompt || isUserHandoff) {
      setActiveTab('live');
    }
  }, [state.isRunning, hasUrgentPrompt, isUserHandoff]);

  // Focus keyboard input immediately if already mounted and visible
  useEffect(() => {
    if (showKeyboardBar && isFullMobileChrome) {
      keyboardInputRef.current?.focus({ preventScroll: true });
    }
  }, [showKeyboardBar, isFullMobileChrome]);

  // Reset credential form values & flags whenever a new site input prompt arrives (never persist secrets)
  useEffect(() => {
    setFieldValues({});
    setVisiblePasswords({});
    setUseSavedPassword(false);
    setSaveCredential(false);
  }, [state.pendingInputRequest?.id]);

  // Reset clarification input when prompt changes
  useEffect(() => {
    setClarificationText('');
  }, [state.pendingClarification?.id]);

  // Show completion card whenever a new task finishes
  useEffect(() => {
    if (state.taskCompletedResult?.timestamp) {
      setShowResultBanner(true);
    }
  }, [state.taskCompletedResult?.timestamp]);

  const handleApplyInput = (e: FormEvent) => {
    e.preventDefault();
    if (!state.pendingInputRequest) return;
    const payload: Record<string, string> = { ...fieldValues };
    if (useSavedPassword && state.pendingInputRequest.savedHint?.hasSavedPassword) {
      payload['__use_saved_password__'] = '1';
    }
    if (saveCredential && state.pendingInputRequest.allowSaveCredential !== false) {
      payload['__save_credential__'] = '1';
    }
    setFieldValues({});
    setVisiblePasswords({});
    setUseSavedPassword(false);
    setSaveCredential(false);
    onSubmitUserInput(payload);
  };

  const handleCancelInput = () => {
    setFieldValues({});
    setVisiblePasswords({});
    setUseSavedPassword(false);
    setSaveCredential(false);
    onSubmitUserInput(null);
  };

  const handleClarificationSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = clarificationText.trim();
    if (!clean) return;
    setClarificationText('');
    onSubmitClarification(clean);
  };

  const handleTaskSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = taskInput.trim();
    if (!clean || !onSubmitTask || taskSending) return;
    setTaskSending(true);
    try {
      await onSubmitTask(clean);
      setTaskInput('');
      setActiveTab('live');
    } finally {
      setTaskSending(false);
    }
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 8 * 1024 * 1024) {
      setDocError('File exceeds 8 MB limit.');
      return;
    }
    setDocError(null);
    setDocLoading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const token = await getOptionalIdToken().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Guest-Session-Id': guestSessionId,
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/browser/analyze-document', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          question: docQuestion.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; result?: DocAnalysisState; error?: string };
      if (!res.ok || !data.result) {
        setDocError(data.error || 'Could not analyze document.');
        return;
      }
      setDocResult(data.result);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleTakeOver = () => {
    setActiveTab('live');
    onTakeControl();
  };

  const handleFaseenaControl = () => {
    setShowKeyboardBar(false);
    setIsEditingAddress(false);
    onResumeControl();
  };

  const handleAddressSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const target = addressDraft.trim();
    if (!target || !onNavigateUrl) return;
    setIsEditingAddress(false);
    await onNavigateUrl(target);
  };

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isFullMobileChrome) return;
    pointerDownRef.current = { x: e.clientX, y: e.clientY, lastY: e.clientY, moved: false };
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isFullMobileChrome || !pointerDownRef.current) return;
    const dy = pointerDownRef.current.lastY - e.clientY;
    const totalMove =
      Math.abs(e.clientX - pointerDownRef.current.x) + Math.abs(e.clientY - pointerDownRef.current.y);
    if (totalMove > 10) {
      pointerDownRef.current.moved = true;
    }
    if (pointerDownRef.current.moved && Math.abs(dy) >= 24) {
      pointerDownRef.current.lastY = e.clientY;
      onScrollViewport?.(Math.round(dy * 2.2));
    }
  };

  const handleViewportPointerUp = async (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isFullMobileChrome || !pointerDownRef.current) return;
    // Never hijack direct clicks on nested buttons or inputs (e.g., speed dial or controls)
    const targetTag = (e.target as HTMLElement | null)?.closest('button, input, a, select, textarea');
    if (targetTag) {
      pointerDownRef.current = null;
      return;
    }
    const wasScroll = pointerDownRef.current.moved;
    pointerDownRef.current = null;
    if (wasScroll || !onClickViewport) return;

    const img = viewportImgRef.current;
    const el = img ?? e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // Account for object-contain letterboxing so clicks hit exact links/inputs
    let contentLeft = rect.left;
    let contentTop = rect.top;
    let contentWidth = rect.width;
    let contentHeight = rect.height;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const natRatio = img.naturalWidth / img.naturalHeight;
      const boxRatio = rect.width / rect.height;
      if (natRatio > boxRatio) {
        contentHeight = rect.width / natRatio;
        contentTop = rect.top + (rect.height - contentHeight) / 2;
      } else {
        contentWidth = rect.height * natRatio;
        contentLeft = rect.left + (rect.width - contentWidth) / 2;
      }
    }

    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - contentLeft) / contentWidth));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - contentTop) / contentHeight));
    setTapRipple({ x: nx, y: ny, seq: Date.now() });
    const res = await onClickViewport(nx, ny);
    if (res?.focusedInput) {
      const rawType = (res.inputType || 'text').toLowerCase();
      const mappedType: 'text' | 'password' | 'email' | 'tel' | 'search' | 'url' | 'numeric' =
        rawType === 'password'
          ? 'password'
          : rawType === 'email'
            ? 'email'
            : rawType === 'tel'
              ? 'tel'
              : rawType === 'search'
                ? 'search'
                : rawType === 'url'
                  ? 'url'
                  : rawType === 'number'
                    ? 'numeric'
                    : 'text';
      setKeyboardLabel(res.inputLabel || 'Tap here to type on Android keyboard...');
      setKeyboardInputType(mappedType);
      setShowKeyboardBar(true);
      keyboardInputRef.current?.focus({ preventScroll: true });
    }
  };

  const handleViewportWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!isFullMobileChrome || !onScrollViewport) return;
    if (Math.abs(e.deltaY) > 4) {
      onScrollViewport(Math.round(e.deltaY));
    }
  };

  const handleKeyboardSubmit = async (pressEnter: boolean) => {
    if (!onTypeInViewport) return;
    const val = keyboardText;
    setKeyboardText('');
    await onTypeInViewport(val, pressEnter);
  };

  const recentSteps = state.steps.slice(-3);
  const canExport = state.collectedFindings.length > 0 || state.steps.length > 0;

  // FULL-SIZE MOBILE CHROME TAKEOVER EXPERIENCE
  if (isFullMobileChrome) {
    const isHomeScreen = !state.url || state.url === 'about:blank' || !state.screenshot;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Full Mobile Browser"
        className="fixed inset-0 z-50 flex flex-col bg-[#090205] pt-[40px] sm:p-4 sm:pt-[48px]"
      >
        <div className="relative flex-1 flex flex-col w-full max-w-[960px] mx-auto rounded-t-[26px] sm:rounded-[26px] border border-rose-400/35 bg-gradient-to-b from-[#17050a] via-[#0d0306] to-[#110408] shadow-[0_24px_80px_rgba(0,0,0,0.95)] overflow-visible">
          {/* Centered Glowing AI Avatar right over the top edge of the browser window */}
          <div className="pointer-events-none absolute -top-[34px] left-1/2 -translate-x-1/2 z-40 flex flex-col items-center">
            <div className="relative h-[68px] w-[68px] rounded-full overflow-hidden border-2 border-rose-200/90 avatar-top-edge-glow bg-[#160509]">
              <img
                src={AVATAR_SRC}
                alt="Farzana"
                className="h-full w-full object-cover object-[50%_26%]"
              />
            </div>
          </div>

          {/* Top Bar inside the exact same browser window with Faseena Control button */}
          <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-white/10 min-h-[46px]">
            <button
              type="button"
              onClick={handleFaseenaControl}
              className="faseena-control-btn inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 px-3.5 py-1.5 text-[11px] font-bold tracking-wide text-white border border-emerald-200/50 cursor-pointer shrink-0 z-30"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Faseena Control</span>
            </button>

            <div className="flex items-center gap-1.5 z-30">
              <button
                type="button"
                onClick={() => {
                  // Focus synchronously within user gesture so native Android keyboard opens reliably
                  if (!showKeyboardBar) {
                    setShowKeyboardBar(true);
                    requestAnimationFrame(() => keyboardInputRef.current?.focus({ preventScroll: true }));
                  } else {
                    setShowKeyboardBar(false);
                  }
                }}
                title="Toggle Keyboard"
                aria-label="Toggle Keyboard"
                className={`flex h-7 w-7 items-center justify-center rounded-full border cursor-pointer ${
                  showKeyboardBar
                    ? 'bg-rose-600 border-rose-300 text-white'
                    : 'bg-black/60 border-white/15 text-rose-100 hover:text-white'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onMinimize}
                title="Close browser"
                aria-label="Close browser"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 border border-white/15 text-rose-100 hover:bg-rose-600/80 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Mobile Chrome Navigation & Editable URL Bar */}
          <div className="flex items-center gap-1.5 px-2.5 py-2 bg-[#140509] border-b border-white/10">
            <button
              type="button"
              onClick={() => void onGoBack?.()}
              aria-label="Back"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/15 text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void onGoForward?.()}
              aria-label="Forward"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/15 text-white cursor-pointer shrink-0"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void onReload?.()}
              aria-label="Reload"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/15 text-white cursor-pointer shrink-0"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void onGoHome?.()}
              aria-label="Home"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/15 text-white cursor-pointer shrink-0"
            >
              <Home className="h-3.5 w-3.5" />
            </button>
            <form onSubmit={(e) => void handleAddressSubmit(e)} className="flex-1 min-w-0 flex items-center gap-1">
              <input
                type="text"
                value={addressDraft}
                onFocus={() => setIsEditingAddress(true)}
                onBlur={() => setIsEditingAddress(false)}
                onChange={(e) => setAddressDraft(e.target.value)}
                placeholder="Search or type web address..."
                aria-label="Address bar"
                className="w-full h-8 rounded-full bg-black/65 border border-rose-300/30 px-3 text-[12px] text-white placeholder:text-rose-200/45 focus:outline-none focus:border-emerald-300"
              />
            </form>
          </div>

          {wsError && (
            <div className="flex items-center justify-between gap-2 bg-rose-950/90 border-b border-rose-500/45 px-3 py-1 text-[11px] text-rose-100">
              <span className="truncate">{wsError}</span>
              <button type="button" onClick={onDismissError} className="cursor-pointer shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Fully Interactive Mobile Chrome Viewport */}
          <div
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={(e) => void handleViewportPointerUp(e)}
            onWheel={handleViewportWheel}
            className="relative flex-1 min-h-0 w-full bg-[#120408] overflow-hidden flex items-center justify-center select-none touch-none"
          >
            {isHomeScreen ? (
              <div className="h-full w-full flex flex-col items-center justify-center gap-5 p-6 text-center overflow-y-auto">
                <div className="space-y-1">
                  <p className="text-lg font-bold text-white tracking-tight">Mobile Chrome</p>
                  <p className="text-xs text-rose-200/70">Tap any site below or enter a URL above — everything is clickable.</p>
                </div>
                <div className="grid grid-cols-4 gap-3 max-w-[340px] w-full">
                  {MOBILE_SPEED_DIAL.map((site) => (
                    <button
                      key={site.label}
                      type="button"
                      onClick={() => void onNavigateUrl?.(site.url)}
                      className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[0.06] hover:bg-white/15 border border-white/10 py-3 px-2 cursor-pointer transition-colors"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-rose-600/80 to-red-800/80 text-xs font-bold text-white shadow">
                        {site.badge}
                      </span>
                      <span className="text-[10px] font-medium text-rose-100 truncate w-full text-center">
                        {site.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative h-full w-full flex items-center justify-center bg-black">
                <img
                  ref={viewportImgRef}
                  src={state.screenshot!}
                  alt="Interactive Mobile Chrome"
                  draggable={false}
                  className="max-h-full max-w-full w-full h-full object-contain cursor-pointer select-none"
                />
                {tapRipple && (
                  <span
                    key={tapRipple.seq}
                    aria-hidden="true"
                    className="animate-cursor-ripple pointer-events-none absolute h-9 w-9 rounded-full border-2 border-emerald-300 bg-emerald-400/30 shadow-[0_0_20px_rgba(52,211,153,0.95)]"
                    style={{
                      left: `${tapRipple.x * 100}%`,
                      top: `${tapRipple.y * 100}%`,
                    }}
                  />
                )}
              </div>
            )}
          </div>

          {/* Native Android-friendly Keyboard Input Bar (always mounted so focus works synchronously!) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleKeyboardSubmit(true);
            }}
            className={`flex items-center gap-1.5 px-2.5 bg-[#160509] border-t border-white/15 transition-all ${
              showKeyboardBar ? 'py-2 max-h-16 opacity-100' : 'py-1.5 max-h-14 opacity-95'
            }`}
          >
            <input
              ref={keyboardInputRef}
              type={keyboardInputType === 'numeric' ? 'text' : keyboardInputType}
              inputMode={keyboardInputType === 'password' ? 'text' : keyboardInputType}
              enterKeyHint="go"
              autoComplete="off"
              autoCorrect="off"
              value={keyboardText}
              onFocus={() => setShowKeyboardBar(true)}
              onChange={(e) => setKeyboardText(e.target.value)}
              placeholder={showKeyboardBar ? keyboardLabel : 'Tap to type (opens mobile keyboard)...'}
              aria-label="Browser keyboard input"
              className="flex-1 min-w-0 h-9 rounded-xl bg-black/75 border border-emerald-400/45 px-3 text-[16px] sm:text-xs text-white placeholder:text-rose-200/45 focus:outline-none focus:border-emerald-300"
            />
            <button
              type="button"
              onClick={() => void handleKeyboardSubmit(false)}
              className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer shrink-0"
            >
              Type
            </button>
            <button
              type="submit"
              aria-label="Send and Enter"
              className="h-9 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold"
            >
              <CornerDownLeft className="h-3.5 w-3.5" />
              Go
            </button>
            <button
              type="button"
              onClick={() => void onPressKey?.('Backspace')}
              aria-label="Backspace"
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            >
              <Delete className="h-4 w-4" />
            </button>
          </form>

          {/* Bottom Stop Task Bar (visible whenever AI task is active) */}
          {state.isRunning && (
            <div className="px-3 py-2 bg-[#120408] border-t border-white/10">
              <button
                type="button"
                onClick={onStopTask}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 text-xs font-bold text-white inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_-4px_rgba(244,63,94,0.65)] cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Task</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`browser-border-chase-wrap browser-box-shadow relative z-10 w-full ${
        state.isRunning ? 'is-working' : ''
      } ${phase === 'enter' ? 'animate-browser-in' : 'animate-browser-out'}`}
    >
      <section
        aria-label="Live AI Browser"
        className={`browser-panel-surface relative w-full rounded-[20px] overflow-hidden bg-gradient-to-b from-[#160509] via-[#0e0306] to-[#120408] pt-10 pb-2 px-2 space-y-1.5 ${
          isExpanded ? 'max-h-[86vh] flex flex-col' : ''
        }`}
      >
        {/* Top compact bar: Home/Live switch + Window Controls */}
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 z-20">
          <div className="inline-flex items-center rounded-full bg-black/70 border border-white/15 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'home'
                  ? 'bg-gradient-to-r from-rose-600 to-red-700 text-white'
                  : 'text-rose-200/80 hover:text-white'
              }`}
            >
              <Home className="h-3 w-3" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'live'
                  ? 'bg-gradient-to-r from-rose-600 to-red-700 text-white'
                  : 'text-rose-200/80 hover:text-white'
              }`}
            >
              <Globe className="h-3 w-3" />
              <span>Live</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <span
              title={
                state.bridgeConnected
                  ? `Connected: ${state.browserLabel || 'My Browser'}`
                  : 'In-App Chromium 2026 Ready'
              }
              className="hidden xs:inline-flex items-center gap-1 rounded-full bg-black/65 border border-white/15 px-2 py-0.5 text-[9px] font-medium text-rose-100 browser-light-chip"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  state.bridgeConnected ? 'bg-emerald-400' : 'bg-sky-400'
                }`}
              />
              <span className="truncate max-w-[82px]">
                {state.bridgeConnected ? 'My Browser' : 'Chromium'}
              </span>
            </span>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-black/65 border border-white/15 text-rose-200 hover:text-white hover:bg-rose-600/60 cursor-pointer browser-light-chip"
              >
                {theme === 'dark' ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Compact view' : 'Expand view'}
              aria-label={isExpanded ? 'Compact view' : 'Expand view'}
              className="hidden sm:flex h-6 w-6 items-center justify-center rounded-full bg-black/65 border border-white/15 text-rose-200 hover:text-white hover:bg-rose-600/60 cursor-pointer browser-light-chip"
            >
              {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={onMinimize}
              title="Close browser"
              aria-label="Close browser"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-black/65 border border-white/15 text-rose-100 hover:text-white hover:bg-rose-600/80 cursor-pointer browser-light-chip"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* HOME HUB TAB */}
        {activeTab === 'home' ? (
          <div className="pt-1 pb-1">
            <BrowserHomePanel guestSessionId={guestSessionId} userKey={userKey} />
          </div>
        ) : (
          /* LIVE VIEW-ONLY TAB */
          <div className={`space-y-1.5 ${isExpanded ? 'flex-1 flex flex-col min-h-0' : ''}`}>
            {/* Operating Status Strip + Emergency Controls */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {isAutonomousLocked ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/25 border border-rose-300/50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white shrink-0">
                    <Lock className="h-2.5 w-2.5" />
                    AI Working
                  </span>
                ) : isUserHandoff ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/25 border border-amber-400/55 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-100 shrink-0 animate-pulse">
                    <Hand className="h-2.5 w-2.5" />
                    Your Turn
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-rose-400 shrink-0"
                  />
                )}
                <span className="browser-light-text text-[11px] font-semibold text-white truncate">
                  {state.statusLabel || 'തയ്യാറാണ്'}
                </span>
                {state.isRunning && (
                  <span className="browser-light-muted text-[10px] font-mono text-rose-200/85 shrink-0">
                    {state.progress}%
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleTakeOver}
                  title="Take Over Browser (Full Mobile Chrome)"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600/90 hover:bg-emerald-500 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Smartphone className="h-2.5 w-2.5" />
                  <span>Take Over</span>
                </button>
                {state.isRunning &&
                  isUserHandoff &&
                  !state.pendingApproval &&
                  !state.pendingClarification && (
                    <button
                      type="button"
                      onClick={handleFaseenaControl}
                      title="Return Control to AI"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-600 hover:bg-teal-500 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                      Faseena Control
                    </button>
                  )}
              </div>
            </div>

            {/* Real-Time Progress Bar */}
            {state.isRunning && (
              <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden mx-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 via-red-400 to-amber-400 transition-all duration-300"
                  style={{ width: `${Math.max(4, Math.min(100, state.progress || 0))}%` }}
                />
              </div>
            )}

            {/* Security / Phishing / Prompt-Injection Warning Banner */}
            {state.securityAlert &&
              (state.securityAlert.riskLevel !== 'safe' ||
                state.securityAlert.promptInjectionDetected) && (
                <div
                  role="alert"
                  className={`flex items-start gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] leading-snug ${
                    state.securityAlert.riskLevel === 'high' ||
                    state.securityAlert.promptInjectionDetected
                      ? 'bg-red-950/90 border-red-400/70 text-red-100'
                      : 'bg-amber-950/80 border-amber-400/55 text-amber-100'
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold">
                      {state.securityAlert.promptInjectionDetected
                        ? 'Prompt Injection Blocked'
                        : state.securityAlert.riskLevel === 'high'
                          ? 'Phishing / High-Risk Website'
                          : 'Website Safety Caution'}
                      {state.securityAlert.domain ? ` (${state.securityAlert.domain})` : ''}:
                    </span>{' '}
                    <span>
                      {state.securityAlert.reasons.join(' · ') ||
                        'Suspicious hidden instructions ignored safely.'}
                    </span>
                  </div>
                </div>
              )}

            {/* Open Tabs Indicator Strip (only when >1 tab) */}
            {state.tabs && state.tabs.length > 1 && (
              <div className="flex items-center gap-1 overflow-x-auto px-0.5 pb-0.5">
                {state.tabs.map((t) => (
                  <span
                    key={t.index}
                    className={`max-w-[130px] truncate rounded-md px-2 py-0.5 text-[9px] border shrink-0 ${
                      t.active
                        ? 'bg-rose-600/35 border-rose-400/55 text-white font-semibold'
                        : 'bg-black/45 border-white/10 text-rose-200/70'
                    }`}
                  >
                    {t.title || t.url || `Tab ${t.index + 1}`}
                  </span>
                ))}
              </div>
            )}

            {/* Last Verification Micro-Status Pill */}
            {state.lastVerification && !state.pendingInputRequest && (
              <div className="flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 px-2 py-0.5 text-[9px] min-w-0">
                <span
                  className={`font-semibold shrink-0 ${
                    state.lastVerification.succeeded ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {state.lastVerification.succeeded ? '✓ Verified' : 'Check'}
                </span>
                <span className="text-rose-100/80 truncate">{state.lastVerification.summary}</span>
              </div>
            )}

            {/* Error Banner */}
            {wsError && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-950/85 border border-rose-500/45 px-2.5 py-1 text-[10px] text-rose-100">
                <span className="truncate">{wsError}</span>
                <button type="button" onClick={onDismissError} className="cursor-pointer shrink-0">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Tight Edge-to-Edge Live Preview Viewport — STRICTLY VIEW-ONLY */}
            <div
              aria-label="Browser live preview (view only)"
              className={`relative w-full rounded-[14px] overflow-hidden bg-[#140509] select-none flex items-center justify-center ${
                isExpanded ? 'flex-1 min-h-[260px]' : ''
              }`}
            >
              <div className="relative w-full aspect-[16/10] max-h-full overflow-hidden pointer-events-none">
                {state.screenshot ? (
                  <img
                    src={state.screenshot}
                    alt="Live AI Browser View"
                    draggable={false}
                    className="h-full w-full object-cover object-top pointer-events-none select-none"
                  />
                ) : (
                  <div className="h-full w-full flex flex-col items-center justify-center gap-2.5 p-4 text-center bg-gradient-to-br from-[#23070e] via-[#120408] to-[#1c060c]">
                    <div className="globe-orb-3d h-11 w-11">
                      <div className="globe-continents globe-continents-fast" />
                      <div className="globe-latitude-lines" />
                      <div className="globe-specular" />
                    </div>
                    <p className="text-[11px] text-rose-100/80 max-w-[230px] leading-snug">
                      സംസാരിച്ച് ഒരു ബ്രൗസർ ടാസ്ക് നൽകൂ — അല്ലെങ്കിൽ Home ടാബിൽ ഓട്ടോ ജോബ് സെറ്റ് ചെയ്യൂ.
                    </p>
                  </div>
                )}

                {/* Live Screen Annotation Overlay (circles, arrows, boxes, explanations) */}
                {state.annotations && state.annotations.length > 0 && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                  >
                    <defs>
                      <marker
                        id="farzana-ann-arrow"
                        markerWidth="6"
                        markerHeight="6"
                        refX="5"
                        refY="3"
                        orient="auto"
                      >
                        <path d="M0,0 L6,3 L0,6 Z" fill="#fb7185" />
                      </marker>
                    </defs>
                    {state.annotations.map((ann) => {
                      const stroke = ann.color || '#fb7185';
                      const cx = Math.max(2, Math.min(98, ann.x * 100));
                      const cy = Math.max(2, Math.min(98, ann.y * 100));
                      if (ann.type === 'circle') {
                        const r = Math.max(3, Math.min(22, (ann.r ?? 0.065) * 100));
                        return (
                          <g key={ann.id}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={r}
                              fill="rgba(251,113,133,0.14)"
                              stroke={stroke}
                              strokeWidth="0.9"
                              strokeDasharray="2.5 1.5"
                            >
                              <animate
                                attributeName="stroke-opacity"
                                values="1;0.45;1"
                                dur="1.5s"
                                repeatCount="indefinite"
                              />
                            </circle>
                          </g>
                        );
                      }
                      if (ann.type === 'box') {
                        const w = Math.max(4, Math.min(80, (ann.w ?? 0.14) * 100));
                        const h = Math.max(4, Math.min(60, (ann.h ?? 0.09) * 100));
                        return (
                          <rect
                            key={ann.id}
                            x={cx - w / 2}
                            y={cy - h / 2}
                            width={w}
                            height={h}
                            rx="1.5"
                            fill="rgba(251,113,133,0.12)"
                            stroke={stroke}
                            strokeWidth="0.85"
                          />
                        );
                      }
                      if (ann.type === 'arrow' && typeof ann.x2 === 'number' && typeof ann.y2 === 'number') {
                        const x2 = Math.max(2, Math.min(98, ann.x2 * 100));
                        const y2 = Math.max(2, Math.min(98, ann.y2 * 100));
                        return (
                          <line
                            key={ann.id}
                            x1={cx}
                            y1={cy}
                            x2={x2}
                            y2={y2}
                            stroke={stroke}
                            strokeWidth="1.05"
                            markerEnd="url(#farzana-ann-arrow)"
                          />
                        );
                      }
                      return null;
                    })}
                  </svg>
                )}
                {state.annotations &&
                  state.annotations
                    .filter((a) => Boolean(a.text))
                    .map((ann) => (
                      <div
                        key={`lbl-${ann.id}`}
                        className="pointer-events-none absolute z-10 max-w-[165px] -translate-x-1/2 rounded-lg border border-rose-400/70 bg-black/85 px-2 py-0.5 text-[9.5px] font-semibold leading-tight text-white shadow-[0_0_16px_rgba(244,63,94,0.45)] backdrop-blur-md"
                        style={{
                          left: `${Math.max(12, Math.min(88, ann.x * 100))}%`,
                          top: `${Math.max(4, Math.min(88, (ann.y + (ann.r ?? 0.05) + 0.02) * 100))}%`,
                        }}
                      >
                        {ann.text}
                      </div>
                    ))}

                {/* Animated AI Mouse Pointer & Click Ripple Effect */}
                {state.cursor && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-20 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      left: `${state.cursor.x * 100}%`,
                      top: `${state.cursor.y * 100}%`,
                    }}
                  >
                    {state.cursor.clicking && (
                      <span
                        key={`ripple-${state.cursor.seq}`}
                        className="animate-cursor-ripple absolute left-0 top-0 h-9 w-9 rounded-full border-2 border-rose-400 bg-rose-500/30 shadow-[0_0_20px_rgba(255,42,77,0.95)]"
                      />
                    )}
                    <div
                      className={`relative -translate-x-[3px] -translate-y-[2px] transition-transform duration-150 ${
                        state.cursor.clicking ? 'scale-75' : 'scale-100'
                      }`}
                    >
                      <MousePointer2
                        className="h-5 w-5 text-white drop-shadow-[0_2px_10px_rgba(255,42,77,1)]"
                        fill="#ff2a4d"
                      />
                      {state.cursor.label && (
                        <span className="absolute left-5 top-3 whitespace-nowrap rounded-full bg-black/85 border border-rose-400/60 px-2 py-0.5 text-[9px] font-medium text-white shadow-lg">
                          {state.cursor.label}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Compact Live Action Feed */}
            {recentSteps.length > 0 && state.isRunning && !state.pendingInputRequest && (
              <div className="rounded-xl bg-black/50 border border-white/10 px-2.5 py-1 space-y-0.5 browser-light-chip">
                {recentSteps.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center gap-1.5 text-[10px] text-rose-100/85 browser-light-text min-w-0"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        st.ok ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className="font-semibold text-rose-200 browser-light-muted shrink-0">
                      #{st.step}
                    </span>
                    <span className="truncate">{st.detail || st.statusLabel}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Text Command Mode Bar (Voice + Text Dual Control) */}
            {onSubmitTask && (
              <form onSubmit={(e) => void handleTaskSubmit(e)} className="flex items-center gap-1.5 pt-0.5">
                <input
                  type="text"
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                  placeholder="Type task (Malayalam / English / Manglish)..."
                  aria-label="Browser task command"
                  className="browser-light-input flex-1 min-w-0 rounded-xl bg-black/55 border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-rose-200/45 focus:outline-none focus:border-rose-300"
                />
                <button
                  type="submit"
                  disabled={!taskInput.trim() || taskSending}
                  aria-label="Run task"
                  title="Run immediately (stops any previous task)"
                  className="inline-flex h-7 items-center gap-1 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 px-2.5 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-45 shrink-0"
                >
                  {taskSending ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}
                  <span>Run</span>
                </button>
              </form>
            )}

            {/* Compact Sub-Panel Toolbar: Timeline, Shots, Docs, Export (Full Speed — no speed controls) */}
            <div className="flex flex-wrap items-center justify-between gap-1 px-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSubPanel((p) => (p === 'timeline' ? 'none' : 'timeline'))}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-semibold cursor-pointer browser-light-chip ${
                    subPanel === 'timeline'
                      ? 'bg-rose-600/45 border-rose-300/60 text-white'
                      : 'bg-black/45 border-white/10 text-rose-100/80 hover:text-white'
                  }`}
                >
                  <History className="h-2.5 w-2.5" />
                  Timeline ({state.steps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubPanel((p) => (p === 'shots' ? 'none' : 'shots'))}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-semibold cursor-pointer browser-light-chip ${
                    subPanel === 'shots'
                      ? 'bg-rose-600/45 border-rose-300/60 text-white'
                      : 'bg-black/45 border-white/10 text-rose-100/80 hover:text-white'
                  }`}
                >
                  <Camera className="h-2.5 w-2.5" />
                  Shots ({state.screenshots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubPanel((p) => (p === 'docs' ? 'none' : 'docs'))}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-semibold cursor-pointer browser-light-chip ${
                    subPanel === 'docs'
                      ? 'bg-rose-600/45 border-rose-300/60 text-white'
                      : 'bg-black/45 border-white/10 text-rose-100/80 hover:text-white'
                  }`}
                >
                  <FileText className="h-2.5 w-2.5" />
                  Docs
                </button>
                {canExport && (
                  <>
                    <a
                      href="/api/browser/export-findings?format=csv"
                      download="farzana-browser-findings.csv"
                      className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-400/30 bg-emerald-950/50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-100 hover:bg-emerald-900/60"
                      title="Export findings as CSV"
                    >
                      <Download className="h-2.5 w-2.5" />
                      CSV
                    </a>
                    <a
                      href="/api/browser/export-findings?format=json"
                      download="farzana-browser-findings.json"
                      className="inline-flex items-center gap-0.5 rounded-lg border border-sky-400/30 bg-sky-950/50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-100 hover:bg-sky-900/60"
                      title="Export findings as JSON"
                    >
                      JSON
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Expandable Timeline Panel */}
            {subPanel === 'timeline' && (
              <div className="rounded-xl border border-white/12 bg-black/55 p-2 max-h-40 overflow-y-auto space-y-1 browser-light-chip">
                {state.steps.length === 0 ? (
                  <p className="text-[10px] text-rose-200/60 browser-light-muted">
                    No activity recorded yet. Start a voice or text task above.
                  </p>
                ) : (
                  [...state.steps].reverse().map((st) => (
                    <div
                      key={st.id}
                      className="flex items-start justify-between gap-2 border-b border-white/5 pb-1 last:border-0 text-[9.5px]"
                    >
                      <div className="flex items-start gap-1.5 min-w-0">
                        <span
                          className={`mt-1 h-1.5 w-1.5 rounded-full shrink-0 ${
                            st.ok ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-white browser-light-text">
                            #{st.step} {st.action}
                          </span>{' '}
                          <span className="text-rose-100/80 browser-light-muted break-words">
                            {st.detail || st.statusLabel}
                          </span>
                          {st.url && (
                            <p className="truncate text-[8.5px] text-rose-200/50 browser-light-muted">
                              {st.url}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="text-[8.5px] font-mono text-rose-200/55 browser-light-muted shrink-0">
                        {new Date(st.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Expandable Screenshot History Strip */}
            {subPanel === 'shots' && (
              <div className="rounded-xl border border-white/12 bg-black/55 p-2 browser-light-chip">
                {state.screenshots.length === 0 ? (
                  <p className="text-[10px] text-rose-200/60 browser-light-muted">
                    Screenshots captured automatically during browser tasks will appear here.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {[...state.screenshots].reverse().map((shot, idx) => (
                      <button
                        key={`${shot.timestamp}-${idx}`}
                        type="button"
                        onClick={() => setPreviewShot(shot)}
                        className="group relative rounded-lg overflow-hidden border border-white/15 bg-black/60 aspect-[16/10] cursor-pointer"
                      >
                        <img
                          src={shot.dataUrl}
                          alt={shot.label}
                          className="h-full w-full object-cover object-top group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-black/75 px-1 py-0.5 text-[8px] font-medium text-white truncate">
                          {shot.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Expandable Real Document / PDF / Excel Reader Panel */}
            {subPanel === 'docs' && (
              <div className="rounded-xl border border-white/12 bg-black/55 p-2.5 space-y-2 browser-light-chip">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={docQuestion}
                    onChange={(e) => setDocQuestion(e.target.value)}
                    placeholder="Optional question about the file..."
                    className="browser-light-input flex-1 min-w-0 rounded-lg bg-black/60 border border-white/15 px-2 py-1 text-[10px] text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-300"
                  />
                  <input
                    ref={docFileRef}
                    type="file"
                    accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.json,image/*"
                    onChange={(e) => void handleDocUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={docLoading}
                    onClick={() => docFileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {docLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    Upload
                  </button>
                </div>
                <p className="text-[9px] text-rose-200/60 browser-light-muted">
                  Supports PDF, DOCX, XLSX, XLS, CSV, TXT, MD, JSON &amp; images (max 8 MB).
                </p>
                {docError && (
                  <p className="text-[10px] text-rose-300 font-medium">{docError}</p>
                )}
                {docResult && (
                  <div className="rounded-lg border border-emerald-400/30 bg-emerald-950/35 p-2 space-y-1 max-h-40 overflow-y-auto">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-semibold text-emerald-200 truncate">
                        {docResult.filename} ({docResult.fileType.toUpperCase()})
                      </span>
                      <span className="text-emerald-200/65 shrink-0">
                        {Math.max(1, Math.round(docResult.sizeBytes / 1024))} KB
                      </span>
                    </div>
                    <p className="text-[10px] text-white/90 leading-snug">{docResult.summary}</p>
                    {docResult.keyPoints.length > 0 && (
                      <ul className="space-y-0.5 border-t border-white/10 pt-1 text-[9.5px] text-emerald-100/90">
                        {docResult.keyPoints.map((pt, idx) => (
                          <li key={idx}>• {pt}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* CAPTCHA / Manual Pause Banner */}
            {isUserHandoff &&
              !state.pendingInputRequest &&
              !state.pendingApproval &&
              !state.pendingClarification && (
                <div className="rounded-2xl border border-amber-400/60 bg-amber-950/65 p-2.5 space-y-2 animate-card-float-in">
                  <div className="flex items-start gap-2">
                    <Hand className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-amber-100">
                        {state.userInteractionReason === 'captcha'
                          ? 'CAPTCHA പൂർത്തിയാക്കൂ'
                          : 'താൽക്കാലികമായി നിർത്തി'}
                      </p>
                      <p className="text-[10px] text-amber-100/85 leading-snug">
                        {state.detail || 'Tap Resume AI when ready to continue.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onResumeControl}
                    className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Faseena Control
                  </button>
                </div>
              )}

            {/* Clarification Card */}
            {state.pendingClarification && (
              <form
                onSubmit={handleClarificationSubmit}
                className="rounded-2xl border border-sky-400/55 bg-sky-950/70 p-3 space-y-2 animate-card-float-in"
              >
                <div className="flex items-start gap-2">
                  <HelpCircle className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-100">ഏത് വെബ്‌സൈറ്റാണ് വേണ്ടത്?</p>
                    <p className="text-[10px] text-sky-100/85 leading-snug">
                      {state.pendingClarification.question}
                    </p>
                  </div>
                </div>
                <input
                  type="text"
                  autoFocus
                  value={clarificationText}
                  onChange={(e) => setClarificationText(e.target.value)}
                  placeholder={state.pendingClarification.placeholder || 'e.g. HDFC Bank, Amazon...'}
                  className="w-full rounded-xl bg-black/60 border border-sky-400/35 px-3 py-1.5 text-xs text-white placeholder:text-sky-200/40 focus:outline-none focus:border-sky-300"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => onSubmitClarification(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-sky-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Automatic Site-Specific Login / Register / OTP / Input Card */}
            {state.pendingInputRequest && (
              <form
                onSubmit={handleApplyInput}
                className="rounded-2xl border border-rose-400/55 bg-gradient-to-br from-rose-950/92 via-black/92 to-red-950/88 p-3 space-y-2 shadow-[0_14px_34px_-8px_rgba(255,30,66,0.55)] animate-card-float-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-300 shrink-0">
                      <KeyRound className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {state.pendingInputRequest.title}
                      </p>
                      <p className="text-[10px] text-rose-100/75 leading-snug">
                        {state.pendingInputRequest.description}
                      </p>
                    </div>
                  </div>
                  {state.pendingInputRequest.intent &&
                    state.pendingInputRequest.intent !== 'form' && (
                      <span className="shrink-0 rounded-md bg-rose-500/25 border border-rose-400/40 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-rose-100">
                        {state.pendingInputRequest.intent}
                      </span>
                    )}
                </div>

                {/* Saved Account Quick-Fill Hint Chips (never exposes plaintext password) */}
                {state.pendingInputRequest.savedHint && (
                  <div className="rounded-xl bg-emerald-950/45 border border-emerald-400/30 p-2 space-y-1.5">
                    <p className="text-[10px] font-semibold text-emerald-200">
                      Saved account found for {state.pendingInputRequest.savedHint.domain}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {state.pendingInputRequest.savedHint.username && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = state.pendingInputRequest?.fields.find(
                              (f) => f.type === 'text' || f.label.toLowerCase().includes('user'),
                            );
                            if (target) {
                              setFieldValues((prev) => ({
                                ...prev,
                                [target.id]: state.pendingInputRequest!.savedHint!.username!,
                              }));
                            }
                          }}
                          className="rounded-lg bg-emerald-800/45 border border-emerald-400/30 px-2 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-700/55 cursor-pointer"
                        >
                          Use {state.pendingInputRequest.savedHint.username}
                        </button>
                      )}
                      {state.pendingInputRequest.savedHint.email && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = state.pendingInputRequest?.fields.find(
                              (f) => f.type === 'email' || f.label.toLowerCase().includes('mail'),
                            ) ?? state.pendingInputRequest?.fields.find((f) => f.type === 'text');
                            if (target) {
                              setFieldValues((prev) => ({
                                ...prev,
                                [target.id]: state.pendingInputRequest!.savedHint!.email!,
                              }));
                            }
                          }}
                          className="rounded-lg bg-emerald-800/45 border border-emerald-400/30 px-2 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-700/55 cursor-pointer"
                        >
                          Use {state.pendingInputRequest.savedHint.email}
                        </button>
                      )}
                      {state.pendingInputRequest.savedHint.phoneNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = state.pendingInputRequest?.fields.find(
                              (f) => f.type === 'tel' || f.label.toLowerCase().includes('phone') || f.label.toLowerCase().includes('mobile'),
                            ) ?? state.pendingInputRequest?.fields.find((f) => f.type === 'text');
                            if (target) {
                              setFieldValues((prev) => ({
                                ...prev,
                                [target.id]: state.pendingInputRequest!.savedHint!.phoneNumber!,
                              }));
                            }
                          }}
                          className="rounded-lg bg-emerald-800/45 border border-emerald-400/30 px-2 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-700/55 cursor-pointer"
                        >
                          Use {state.pendingInputRequest.savedHint.phoneNumber}
                        </button>
                      )}
                    </div>
                    {state.pendingInputRequest.savedHint.hasSavedPassword && (
                      <label className="flex items-center gap-1.5 text-[10px] text-emerald-100 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={useSavedPassword}
                          onChange={(e) => setUseSavedPassword(e.target.checked)}
                          className="h-3.5 w-3.5 accent-emerald-500"
                        />
                        <span>Use saved encrypted password (never shown)</span>
                      </label>
                    )}
                  </div>
                )}

                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {state.pendingInputRequest.fields.map((field) => {
                    const isPassword = field.type === 'password';
                    const skipPassword = isPassword && useSavedPassword;
                    const showPlain = Boolean(visiblePasswords[field.id]);
                    const inputType =
                      isPassword && !showPlain
                        ? 'password'
                        : field.type === 'email'
                          ? 'email'
                          : field.type === 'tel'
                            ? 'tel'
                            : field.type === 'number'
                              ? 'number'
                              : 'text';
                    return (
                      <label key={field.id} className="block space-y-0.5">
                        <span className="text-[10px] font-medium text-rose-200/85">
                          {field.label}
                        </span>
                        <div className="relative">
                          <input
                            type={inputType}
                            inputMode={
                              field.type === 'otp' || field.type === 'number'
                                ? 'numeric'
                                : field.type === 'tel'
                                  ? 'tel'
                                  : field.type === 'email'
                                    ? 'email'
                                    : undefined
                            }
                            autoComplete="off"
                            disabled={skipPassword}
                            required={field.required !== false && !skipPassword}
                            value={skipPassword ? '' : (fieldValues[field.id] ?? '')}
                            onChange={(e) =>
                              setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                            }
                            placeholder={
                              skipPassword
                                ? 'Using saved encrypted password'
                                : field.placeholder || field.label
                            }
                            className="w-full rounded-xl bg-black/60 border border-rose-400/35 px-3 py-1.5 text-xs text-white placeholder:text-rose-200/35 disabled:opacity-60 focus:outline-none focus:border-rose-300 pr-9"
                          />
                          {isPassword && !skipPassword && (
                            <button
                              type="button"
                              onClick={() =>
                                setVisiblePasswords((prev) => ({
                                  ...prev,
                                  [field.id]: !prev[field.id],
                                }))
                              }
                              aria-label={showPlain ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-rose-200/70 hover:text-white cursor-pointer"
                            >
                              {showPlain ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Opt-in Save securely checkbox */}
                {state.pendingInputRequest.allowSaveCredential !== false &&
                  state.pendingInputRequest.intent !== 'otp' && (
                    <label className="flex items-center gap-1.5 text-[10px] text-rose-100/85 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={saveCredential}
                        onChange={(e) => setSaveCredential(e.target.checked)}
                        className="h-3.5 w-3.5 accent-rose-500"
                      />
                      <span>Save securely for future logins (encrypted)</span>
                    </label>
                  )}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {state.pendingInputRequest.submitLabel || 'Apply'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelInput}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-medium text-rose-100 hover:bg-white/15 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Sensitive Action Approval Card */}
            {state.pendingApproval && !state.pendingInputRequest && (
              <div className="rounded-2xl border border-amber-400/55 bg-amber-950/65 p-3 space-y-2 animate-card-float-in">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-amber-100">അനുമതി ആവശ്യമാണ്</p>
                    <p className="text-[10px] text-amber-100/85 leading-snug">
                      {state.pendingApproval.reason} ({state.pendingApproval.targetLabel})
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRespondApproval(true)}
                    className="flex-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondApproval(false)}
                    className="flex-1 py-1.5 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-xs font-semibold text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Task Completion Result Card */}
            {!state.isRunning &&
              showResultBanner &&
              state.taskCompletedResult &&
              !state.pendingInputRequest &&
              !state.pendingApproval && (
                <div
                  className={`rounded-2xl border p-2.5 space-y-1 animate-card-float-in ${
                    state.taskCompletedResult.status === 'completed'
                      ? 'border-emerald-400/45 bg-emerald-950/55'
                      : 'border-rose-400/45 bg-rose-950/65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          state.taskCompletedResult.status === 'completed'
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      />
                      <p className="text-[11px] font-semibold text-white truncate">
                        {state.taskCompletedResult.status === 'completed'
                          ? 'ടാസ്ക് പൂർത്തിയായി'
                          : 'ടാസ്ക് നിർത്തി / പിശക്'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowResultBanner(false)}
                      className="text-white/70 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[10px] text-white/90 leading-snug">
                    {state.taskCompletedResult.summary}
                  </p>
                  {state.taskCompletedResult.findings.length > 0 && (
                    <ul className="space-y-0.5 pt-1 border-t border-white/10 text-[9px] text-emerald-100/90">
                      {state.taskCompletedResult.findings.map((item, idx) => (
                        <li key={idx} className="leading-snug">
                          • {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

            {/* Bottom Stop Task Button (always visible at the bottom when a browser task is running) */}
            {state.isRunning && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onStopTask}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 text-xs font-bold text-white inline-flex items-center justify-center gap-2 shadow-[0_6px_22px_-4px_rgba(244,63,94,0.65)] cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Task</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Screenshot Lightbox Preview */}
      {previewShot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewShot.label}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPreviewShot(null)}
        >
          <div
            className="relative max-w-3xl w-full rounded-2xl overflow-hidden border border-white/20 bg-[#120408] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{previewShot.label}</p>
                <p className="text-[10px] text-rose-200/70 truncate">{previewShot.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewShot(null)}
                aria-label="Close preview"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-rose-600 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewShot.dataUrl}
              alt={previewShot.label}
              className="w-full max-h-[75vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
