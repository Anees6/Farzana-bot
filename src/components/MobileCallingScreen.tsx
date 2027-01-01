import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ExternalLink,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AnimalShowcasePayload,
  AssistantUpgradeConfig,
  BrowserAgentStateSnapshot,
  CallState,
  CompanionMood,
  UniversalVisualPayload,
  VisualInfoCard,
  VoiceConnectionStatus,
} from '../types.ts';
import { COMPANION_MOOD_THEMES } from '../lib/companion-moods.ts';
import { getAnimalVisualTheme } from '../lib/animal-sounds.ts';
import { LiveBrowserPanel } from './LiveBrowserPanel.tsx';
import { AnimalShowcaseCard } from './AnimalShowcaseCard.tsx';
import { UniversalVisualCard } from './UniversalVisualCard.tsx';
import { TempVoiceTextOverlay } from './TempVoiceTextOverlay.tsx';
import { FestivalGraphics } from './FestivalGraphics.tsx';
import type { IndianFestival } from '../lib/indian-festivals.ts';

const AVATAR_SRC = '/assets/aistudio/screenshot_2026-12-21-18-27-58_998ead15.png';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface MobileCallingScreenProps {
  callState: CallState;
  connectionStatus?: VoiceConnectionStatus;
  isActive: boolean;
  isMuted: boolean;
  isSpeakerOn: boolean;
  durationSeconds: number;
  micLevel: number;
  aiLevel: number;
  errorMessage: string | null;
  onDismissError: () => void;
  visualCard: VisualInfoCard | null;
  onDismissCard: () => void;
  universalVisual?: UniversalVisualPayload | null;
  onDismissUniversalVisual?: () => void;
  tempAiText?: string;
  tempTextExpiresAtMs?: number | null;
  onTempTextExpired?: () => void;
  upgradeConfig?: AssistantUpgradeConfig;
  companionMood: CompanionMood;
  activeFestival?: IndianFestival | null;
  animalShowcase: AnimalShowcasePayload | null;
  animalPhase: 'enter' | 'exit';
  animalSoundLevel: number;
  isAnimalSoundPlaying: boolean;
  animalRemainingMs: number;
  animalTotalDurationMs: number;
  onReplayAnimal: () => void;
  onCloseAnimal: () => void;
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  isCameraOn: boolean;
  cameraStream: MediaStream | null;
  cameraFacingMode?: 'user' | 'environment';
  onToggleCamera: () => void;
  onFlipCamera?: () => void;
  browserState: BrowserAgentStateSnapshot;
  isBrowserOpen: boolean;
  isBrowserExpanded: boolean;
  browserError: string | null;
  guestSessionId: string;
  userKey: string;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  speechRate?: number;
  onChangeSpeechRate?: (rate: number) => void;
  onSubmitBrowserTask?: (goal: string) => Promise<void> | void;
  onDismissBrowserError: () => void;
  onOpenBrowser: () => void;
  onCloseBrowser: () => void;
  onToggleBrowserExpand: () => void;
  onStopBrowserTask: () => void;
  onTakeControlBrowser: () => void;
  onResumeBrowser: () => void;
  onSubmitBrowserClarification: (answer: string | null) => void;
  onRespondBrowserApproval: (approved: boolean) => void;
  onSubmitBrowserInput: (values: Record<string, string> | null) => void;
  onBrowserNavigate?: (url: string) => Promise<void> | void;
  onBrowserClick?: (
    x: number,
    y: number,
  ) => Promise<{ ok: boolean; focusedInput?: boolean; inputType?: string; inputLabel?: string } | null>;
  onBrowserScroll?: (deltaY: number) => void;
  onBrowserType?: (text: string, pressEnter: boolean) => Promise<void> | void;
  onBrowserKey?: (key: string) => Promise<void> | void;
  onBrowserBack?: () => Promise<void> | void;
  onBrowserForward?: () => Promise<void> | void;
  onBrowserReload?: () => Promise<void> | void;
  onBrowserHome?: () => Promise<void> | void;
}

const RIPPLE_DELAYS = [0, 0.55, 1.1, 1.65];

export function MobileCallingScreen({
  callState,
  connectionStatus = 'ready',
  isActive,
  isMuted,
  isSpeakerOn,
  durationSeconds,
  micLevel,
  aiLevel,
  errorMessage,
  onDismissError,
  visualCard,
  onDismissCard,
  universalVisual = null,
  onDismissUniversalVisual,
  tempAiText = '',
  tempTextExpiresAtMs = null,
  onTempTextExpired,
  upgradeConfig,
  companionMood,
  activeFestival = null,
  animalShowcase,
  animalPhase,
  animalSoundLevel,
  isAnimalSoundPlaying,
  animalRemainingMs,
  animalTotalDurationMs,
  onReplayAnimal,
  onCloseAnimal,
  onStartCall,
  onEndCall,
  onToggleMute,
  onToggleSpeaker,
  isCameraOn,
  cameraStream,
  cameraFacingMode = 'user',
  onToggleCamera,
  onFlipCamera,
  browserState,
  isBrowserOpen,
  isBrowserExpanded,
  browserError,
  guestSessionId,
  userKey,
  theme,
  onToggleTheme,
  speechRate,
  onChangeSpeechRate,
  onSubmitBrowserTask,
  onDismissBrowserError,
  onOpenBrowser,
  onCloseBrowser,
  onToggleBrowserExpand,
  onStopBrowserTask,
  onTakeControlBrowser,
  onResumeBrowser,
  onSubmitBrowserClarification,
  onRespondBrowserApproval,
  onSubmitBrowserInput,
  onBrowserNavigate,
  onBrowserClick,
  onBrowserScroll,
  onBrowserType,
  onBrowserKey,
  onBrowserBack,
  onBrowserForward,
  onBrowserReload,
  onBrowserHome,
}: MobileCallingScreenProps) {
  const [displayedCard, setDisplayedCard] = useState<VisualInfoCard | null>(visualCard);
  const [cardPhase, setCardPhase] = useState<'enter' | 'exit'>('enter');
  const [displayedUniversal, setDisplayedUniversal] = useState<UniversalVisualPayload | null>(
    universalVisual,
  );
  const [universalPhase, setUniversalPhase] = useState<'enter' | 'exit'>('enter');
  const [showBrowser, setShowBrowser] = useState(isBrowserOpen);
  const [browserPhase, setBrowserPhase] = useState<'enter' | 'exit'>('enter');
  const [imgFailed, setImgFailed] = useState(false);
  const timerRef = useRef<number | null>(null);
  const universalTimerRef = useRef<number | null>(null);
  const browserTimerRef = useRef<number | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const videoEl = previewVideoRef.current;
    if (!videoEl) return;
    if (isCameraOn && cameraStream) {
      videoEl.srcObject = cameraStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [isCameraOn, cameraStream]);

  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!visualCard && !displayedCard) return;

    if (!visualCard && displayedCard) {
      setCardPhase('exit');
      timerRef.current = window.setTimeout(() => {
        setDisplayedCard(null);
      }, 270);
      return;
    }

    if (visualCard && !displayedCard) {
      setImgFailed(false);
      setDisplayedCard(visualCard);
      setCardPhase('enter');
      return;
    }

    if (
      visualCard &&
      displayedCard &&
      (visualCard.title !== displayedCard.title ||
        visualCard.timestamp !== displayedCard.timestamp)
    ) {
      setCardPhase('exit');
      timerRef.current = window.setTimeout(() => {
        setImgFailed(false);
        setDisplayedCard(visualCard);
        setCardPhase('enter');
      }, 260);
    }
  }, [visualCard, displayedCard]);

  useEffect(() => {
    if (browserTimerRef.current) {
      window.clearTimeout(browserTimerRef.current);
      browserTimerRef.current = null;
    }
    if (isBrowserOpen) {
      setShowBrowser(true);
      setBrowserPhase('enter');
      return;
    }
    if (!isBrowserOpen && showBrowser) {
      setBrowserPhase('exit');
      browserTimerRef.current = window.setTimeout(() => {
        setShowBrowser(false);
      }, 270);
    }
  }, [isBrowserOpen, showBrowser]);

  useEffect(() => {
    if (universalTimerRef.current) {
      window.clearTimeout(universalTimerRef.current);
      universalTimerRef.current = null;
    }

    if (!universalVisual && !displayedUniversal) return;

    if (!universalVisual && displayedUniversal) {
      setUniversalPhase('exit');
      universalTimerRef.current = window.setTimeout(() => {
        setDisplayedUniversal(null);
      }, 270);
      return;
    }

    if (universalVisual && !displayedUniversal) {
      setDisplayedUniversal(universalVisual);
      setUniversalPhase('enter');
      return;
    }

    if (
      universalVisual &&
      displayedUniversal &&
      universalVisual.id !== displayedUniversal.id
    ) {
      setUniversalPhase('exit');
      universalTimerRef.current = window.setTimeout(() => {
        setDisplayedUniversal(universalVisual);
        setUniversalPhase('enter');
      }, 240);
    }
  }, [universalVisual, displayedUniversal]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (universalTimerRef.current) window.clearTimeout(universalTimerRef.current);
      if (browserTimerRef.current) window.clearTimeout(browserTimerRef.current);
    };
  }, []);

  const isBrowserDocked = Boolean(showBrowser && browserPhase === 'enter');
  const isAnimalDocked = Boolean(!showBrowser && animalShowcase && animalPhase === 'enter');
  const isUniversalDocked = Boolean(
    !showBrowser && !animalShowcase && displayedUniversal && universalPhase === 'enter',
  );
  const isCardDocked = Boolean(
    !showBrowser &&
      !animalShowcase &&
      !displayedUniversal &&
      displayedCard &&
      cardPhase === 'enter',
  );
  const isDocked = isBrowserDocked || isAnimalDocked || isUniversalDocked || isCardDocked;
  const isSpeaking = callState === 'speaking';
  const isConnected =
    callState === 'connected' ||
    callState === 'listening' ||
    callState === 'speaking' ||
    callState === 'interrupted';

  const voiceEnergy = isSpeaking
    ? Math.max(0.32, aiLevel)
    : callState === 'listening' || callState === 'interrupted'
      ? Math.max(0.14, micLevel)
      : 0;

  const activeMoodTheme = COMPANION_MOOD_THEMES[companionMood] ?? COMPANION_MOOD_THEMES.neutral;
  const activeAnimalTheme =
    !showBrowser && animalShowcase && animalPhase === 'enter'
      ? getAnimalVisualTheme(animalShowcase.animalKey)
      : null;

  const activeBeamGradient = activeAnimalTheme
    ? activeAnimalTheme.beamGradient
    : activeMoodTheme.beamGradient;
  const activeAuraColor = activeAnimalTheme ? activeAnimalTheme.glow : activeMoodTheme.auraColor;
  const activeAccent = activeAnimalTheme ? activeAnimalTheme.accent : activeMoodTheme.primary;
  const activeSecondary = activeAnimalTheme ? activeAnimalTheme.secondary : activeMoodTheme.secondary;
  const activeRingColor = activeAnimalTheme ? activeAnimalTheme.borderColor : activeMoodTheme.ringColor;
  const activeBorderGlow = activeAnimalTheme ? activeAnimalTheme.borderColor : activeMoodTheme.borderGlow;
  const activeEqGradient = activeAnimalTheme ? activeAnimalTheme.eqGradient : activeMoodTheme.eqGradient;
  const activeEffectEnergy = isAnimalSoundPlaying ? Math.max(voiceEnergy, animalSoundLevel) : voiceEnergy;

  return (
    <div
      className={`relative flex-1 flex flex-col justify-between pb-6 pt-1 overflow-hidden transition-[padding] duration-200 ${
        isBrowserDocked ? 'px-1.5 sm:px-2.5' : 'px-5'
      }`}
    >
      {/* Side-Edge Moving Light Rails — adapt smoothly to emotion & active animal sound */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed sm:absolute inset-y-0 left-0 w-[3px] overflow-hidden z-20"
      >
        <div
          className={`side-beam-up w-full h-48 rounded-full transition-all duration-500 ${
            isSpeaking || isAnimalSoundPlaying ? 'side-beam-speaking' : ''
          }`}
          style={{
            background: activeBeamGradient,
            boxShadow:
              isSpeaking || isAnimalSoundPlaying
                ? `0 0 ${18 + activeEffectEnergy * 28}px ${activeAccent}, 0 0 ${34 + activeEffectEnergy * 36}px ${activeAuraColor}`
                : `0 0 12px ${activeAuraColor}`,
            opacity: isSpeaking || isAnimalSoundPlaying ? 0.98 : isConnected ? 0.68 : 0.36,
          }}
        />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed sm:absolute inset-y-0 right-0 w-[3px] overflow-hidden z-20"
      >
        <div
          className={`side-beam-down w-full h-48 rounded-full transition-all duration-500 ${
            isSpeaking || isAnimalSoundPlaying ? 'side-beam-speaking' : ''
          }`}
          style={{
            background: activeBeamGradient,
            boxShadow:
              isSpeaking || isAnimalSoundPlaying
                ? `0 0 ${18 + activeEffectEnergy * 28}px ${activeAccent}, 0 0 ${34 + activeEffectEnergy * 36}px ${activeAuraColor}`
                : `0 0 12px ${activeAuraColor}`,
            opacity: isSpeaking || isAnimalSoundPlaying ? 0.98 : isConnected ? 0.68 : 0.36,
          }}
        />
      </div>

      {/* Side ambient colored aura glow pulsing with Farzana's speech & mood */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-12 -left-16 w-28 rounded-full blur-3xl transition-all duration-500"
        style={{
          background: `radial-gradient(circle, ${activeAccent}, transparent 70%)`,
          opacity: isSpeaking || isAnimalSoundPlaying ? 0.28 + activeEffectEnergy * 0.45 : isConnected ? 0.16 : 0.08,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-12 -right-16 w-28 rounded-full blur-3xl transition-all duration-500"
        style={{
          background: `radial-gradient(circle, ${activeSecondary}, transparent 70%)`,
          opacity: isSpeaking || isAnimalSoundPlaying ? 0.28 + activeEffectEnergy * 0.45 : isConnected ? 0.16 : 0.08,
        }}
      />

      {/* Error banner (for mic/camera denial, blocked user, or time limit) */}
      {errorMessage && (
        <div className="relative z-30 mb-2 flex items-center justify-between gap-3 rounded-2xl bg-rose-950/80 border border-rose-500/45 backdrop-blur-md px-4 py-2.5 text-xs text-rose-100">
          <span className="leading-snug">{errorMessage}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Close alert"
            className="text-rose-200 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Floating Compact Live Camera Preview (2-side Front/Back switch, mirrors front camera only) */}
      {isCameraOn && cameraStream && (
        <div className="absolute top-3 right-4 z-30 w-[108px] h-[142px] rounded-2xl overflow-hidden glass-ruby border border-rose-400/60 shadow-[0_12px_30px_-8px_rgba(255,30,66,0.55)]">
          <video
            ref={previewVideoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${cameraFacingMode === 'user' ? '-scale-x-100' : ''}`}
          />
          <span
            aria-hidden="true"
            className="absolute top-2 left-2 h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#ff2a4d] animate-pulse"
          />
          <button
            type="button"
            onClick={onToggleCamera}
            aria-label="Close camera"
            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 border border-white/20 text-white/90 hover:bg-rose-600/85 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
          <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
            <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/90">
              {cameraFacingMode === 'environment' ? 'Back' : 'Front'}
            </span>
            {onFlipCamera && (
              <button
                type="button"
                onClick={onFlipCamera}
                aria-label="Switch front and back camera"
                title={cameraFacingMode === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-black/75 border border-white/25 text-white hover:bg-rose-600/90 active:scale-95 transition cursor-pointer"
              >
                <SwitchCamera className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Center Stage: Avatar seamlessly docks on TOP CENTER of Browser box or Wikipedia card, then returns smoothly to center on close */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center py-2">
        {/* Call duration timer (shown only while call is connected) */}
        {isConnected && (
          <div className="mb-4 flex items-center justify-center transition-all duration-300">
            <div className="ist-clock-glass inline-flex items-center gap-2 rounded-2xl px-4 py-1.5">
              <span
                aria-hidden="true"
                className="relative z-10 h-2 w-2 rounded-full animate-pulse bg-red-500 shadow-[0_0_10px_#ff002b]"
              />
              <span className="ist-clock-font ist-clock-neon relative z-10 text-sm font-bold tracking-widest text-white">
                {formatDuration(durationSeconds)}
              </span>
            </div>
          </div>
        )}

        {/* Dynamic Avatar + Animal Showcase / Wikipedia Card Container */}
        <div className="relative w-full flex flex-col items-center">
          {/* Automatic Indian Special-Day animated emblems flanking the Avatar (strictly IST; clears after 11:59 PM IST) */}
          {!isDocked && <FestivalGraphics festival={activeFestival} slot="avatar-side" />}

          {/* Farzana Avatar: smoothly glides between large centered orb and top-center card medallion */}
          <div
            className={`relative z-20 flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isDocked
                ? 'h-[98px] w-[98px] -mb-[48px]'
                : 'h-[244px] w-[244px] mb-0'
            }`}
          >
            {/* Realistic concentric water-ripple rings expanding outward like a pebble in water while speaking */}
            {(isSpeaking || isAnimalSoundPlaying) &&
              RIPPLE_DELAYS.map((delay, idx) => {
                const rippleDuration = Math.max(1.25, 2.35 - activeEffectEnergy * 0.95);
                return (
                  <span
                    key={idx}
                    aria-hidden="true"
                    className={`water-ripple-ring ${isDocked ? 'water-ripple-ring-docked' : ''}`}
                    style={{
                      borderColor:
                        idx % 2 === 0 ? 'rgba(255, 240, 245, 0.78)' : activeRingColor,
                      boxShadow: `0 0 ${12 + activeEffectEnergy * 18}px ${activeAuraColor}, inset 0 0 12px rgba(255, 255, 255, 0.25)`,
                      animationDuration: `${rippleDuration}s`,
                      animationDelay: `${delay * (rippleDuration / 2.2)}s`,
                    }}
                  />
                );
              })}

            {/* Reactive soft water-surface glow halo */}
            <div
              aria-hidden="true"
              className="absolute inset-2 rounded-full transition-all duration-300"
              style={{
                boxShadow: `0 0 ${isDocked ? 24 : 44 + activeEffectEnergy * 48}px ${activeAuraColor}`,
                border: `1.5px solid ${activeBorderGlow}`,
                transform: `scale(${1 + activeEffectEnergy * (isDocked ? 0.08 : 0.1)})`,
              }}
            />

            {/* Circular portrait */}
            <div
              className={`avatar-ruby-3d relative overflow-hidden rounded-full border-2 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isDocked ? 'h-[82px] w-[82px] avatar-top-edge-glow' : 'h-[196px] w-[196px]'
              }`}
              style={{
                borderColor: isDocked ? '#ffb8c6' : activeRingColor,
              }}
            >
              <img
                src={AVATAR_SRC}
                alt="Farzana"
                className={`h-full w-full object-cover object-[50%_26%] transition-transform duration-200 ${
                  isSpeaking ? 'scale-[1.04]' : 'scale-100'
                }`}
              />
            </div>
          </div>

          {/* Live Autonomous Cloud Browser Panel (edge-to-edge chase border + full Mobile Chrome takeover) */}
          {showBrowser && (
            <LiveBrowserPanel
              state={browserState}
              phase={browserPhase}
              isExpanded={isBrowserExpanded}
              wsError={browserError}
              guestSessionId={guestSessionId}
              userKey={userKey}
              theme={theme}
              onToggleTheme={onToggleTheme}
              onSubmitTask={onSubmitBrowserTask}
              onDismissError={onDismissBrowserError}
              onMinimize={onCloseBrowser}
              onToggleExpand={onToggleBrowserExpand}
              onStopTask={onStopBrowserTask}
              onTakeControl={onTakeControlBrowser}
              onResumeControl={onResumeBrowser}
              onSubmitClarification={onSubmitBrowserClarification}
              onRespondApproval={onRespondBrowserApproval}
              onSubmitUserInput={onSubmitBrowserInput}
              onNavigateUrl={onBrowserNavigate}
              onClickViewport={onBrowserClick}
              onScrollViewport={onBrowserScroll}
              onTypeInViewport={onBrowserType}
              onPressKey={onBrowserKey}
              onGoBack={onBrowserBack}
              onGoForward={onBrowserForward}
              onReload={onBrowserReload}
              onGoHome={onBrowserHome}
            />
          )}

          {/* Animal Sound & Dynamic Visual Showcase Card (auto-clears after 10s inactivity) */}
          {!showBrowser && animalShowcase && (
            <AnimalShowcaseCard
              animal={animalShowcase}
              phase={animalPhase}
              soundLevel={animalSoundLevel}
              isSoundPlaying={isAnimalSoundPlaying}
              remainingMs={animalRemainingMs}
              totalDurationMs={animalTotalDurationMs}
              onReplay={onReplayAnimal}
              onClose={onCloseAnimal}
            />
          )}

          {/* Universal Visual Intelligence Card (single active visual, volatile memory only) */}
          {!showBrowser && !animalShowcase && displayedUniversal && (
            <UniversalVisualCard
              visual={displayedUniversal}
              phase={universalPhase}
              animationStyle={upgradeConfig?.visualAnimationStyle ?? 'float_glow'}
              onDismiss={() => onDismissUniversalVisual?.()}
            />
          )}

          {/* Wikipedia Visual Information Card (appears directly below docked avatar when browser, animal, and universal cards are closed) */}
          {!showBrowser && !animalShowcase && !displayedUniversal && displayedCard && (
            <article
              aria-label={displayedCard.title}
              className={`glass-ruby relative z-10 w-full rounded-[28px] overflow-hidden pt-14 ${
                cardPhase === 'enter' ? 'animate-card-float-in' : 'animate-card-float-out'
              }`}
            >
              <button
                type="button"
                onClick={onDismissCard}
                aria-label="Close Wikipedia card"
                className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white/85 hover:text-white hover:bg-rose-600/80 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="relative mx-4 rounded-2xl overflow-hidden aspect-[16/10] bg-black/50 border border-rose-500/20">
                {displayedCard.imageUrl && !imgFailed ? (
                  <img
                    src={displayedCard.imageUrl}
                    alt={displayedCard.title}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-end p-4 bg-gradient-to-br from-rose-950 via-black to-red-950">
                    <span className="font-display text-2xl font-semibold text-white">
                      {displayedCard.title}
                    </span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                <div className="absolute bottom-3 left-3.5 right-3.5">
                  <p className="text-[11px] text-rose-100/80 line-clamp-1">
                    {displayedCard.subtitle}
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-white leading-tight">
                    {displayedCard.title}
                  </h2>
                </div>
              </div>

              <div className="px-5 pt-3.5 pb-4 space-y-3">
                <p className="text-xs leading-relaxed text-rose-50/88 line-clamp-4">
                  {displayedCard.summary}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-rose-500/20 text-[11px] text-rose-200/75">
                  <span>{displayedCard.sourceLabel}</span>
                  <a
                    href={displayedCard.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-rose-200 hover:text-white transition-colors"
                  >
                    Article
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </article>
          )}

          {/* Volatile Temporary AI Text Mode Display (shown ONLY when Speaker is OFF / Text Mode) */}
          {isActive &&
            !isSpeakerOn &&
            upgradeConfig?.speakerToggleEnabled !== false &&
            upgradeConfig?.textModeEnabled !== false && (
              <TempVoiceTextOverlay
                text={tempAiText}
                expiresAtMs={tempTextExpiresAtMs}
                animationStyle={upgradeConfig?.textAnimationStyle ?? 'word_fade'}
                effectsEnabled={upgradeConfig?.textEffectsEnabled ?? true}
                autoDeleteEnabled={upgradeConfig?.autoDeleteTempText ?? true}
                onExpired={() => onTempTextExpired?.()}
              />
            )}
        </div>
      </div>

      {/* Bottom Calling Controls Dock */}
      <div className="relative z-20 flex flex-col items-center gap-2 pt-2">
        {/* Automatic Indian Special-Day bottom particle & greeting ribbon (strictly IST; clears after 11:59 PM IST) */}
        {!isBrowserDocked && <FestivalGraphics festival={activeFestival} slot="bottom" />}

        <div className="glass-ruby flex items-center justify-center gap-3.5 rounded-full px-5 py-3">
          {/* 3D Spinning Earth Globe — ONLY shown near Mute when a browser task is active or browser is open */}
          {(browserState.isRunning ||
            Boolean(browserState.pendingApproval) ||
            Boolean(browserState.pendingInputRequest) ||
            isBrowserOpen) && (
            <button
              type="button"
              onClick={() => {
                if (isBrowserOpen) {
                  onCloseBrowser();
                } else {
                  onCloseAnimal();
                  onDismissCard();
                  onDismissUniversalVisual?.();
                  onOpenBrowser();
                }
              }}
              aria-label={isBrowserOpen ? 'Minimize browser' : 'View live browser task'}
              title={browserState.statusLabel || 'Active browser task'}
              className="relative flex h-11 w-11 items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-105 active:scale-95 shrink-0"
            >
              {(browserState.isRunning ||
                browserState.pendingApproval ||
                browserState.pendingInputRequest) && (
                <span
                  aria-hidden="true"
                  className="globe-active-halo absolute -inset-1 rounded-full border border-emerald-300/75"
                  style={{ boxShadow: '0 0 18px rgba(16, 185, 129, 0.65)' }}
                />
              )}
              <div className="globe-orb-3d h-10 w-10">
                <div
                  className={`globe-continents ${
                    browserState.isRunning ? 'globe-continents-fast' : ''
                  }`}
                />
                <div className="globe-latitude-lines" />
                <div className="globe-specular" />
              </div>
            </button>
          )}

          {/* Mic Mute / Unmute — ONLY shown once call is connected */}
          {isConnected && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`control-ruby-3d flex h-11 w-11 items-center justify-center rounded-full border cursor-pointer ${
                isMuted
                  ? 'bg-rose-600 border-rose-300/60 text-white'
                  : 'theme-custom-control-btn bg-white/[0.08] border-rose-400/25 text-rose-100 hover:bg-rose-500/25'
              }`}
            >
              {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
          )}

          {/* Call / End Call: Green before & after call, Red while active / bot speaking */}
          <button
            type="button"
            onClick={isActive ? onEndCall : () => void onStartCall()}
            disabled={callState === 'connecting'}
            aria-label={isActive ? 'End call' : 'Start call'}
            className="control-ruby-3d flex h-[68px] w-[68px] items-center justify-center rounded-full text-white cursor-pointer disabled:opacity-75 transition-all duration-300"
            style={{
              background: isActive
                ? 'linear-gradient(145deg, #f43f5e 0%, #dc2626 55%, #991b1b 100%)'
                : 'linear-gradient(145deg, #22c55e 0%, #10b981 55%, #047857 100%)',
              boxShadow: isActive
                ? '0 18px 44px -8px rgba(244, 63, 94, 0.8), inset 0 1px 2px rgba(255, 220, 228, 0.4)'
                : '0 18px 44px -8px rgba(16, 185, 129, 0.78), inset 0 1px 2px rgba(209, 250, 229, 0.48)',
            }}
          >
            {isActive ? <PhoneOff className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
          </button>

          {/* Live Camera Toggle */}
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={!isActive}
            aria-label={isCameraOn ? 'Turn off camera' : 'Turn on live camera'}
            className={`control-ruby-3d flex h-11 w-11 items-center justify-center rounded-full border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isCameraOn
                ? 'bg-rose-600 border-rose-300/75 text-white shadow-[0_0_18px_rgba(255,30,66,0.65)]'
                : 'theme-custom-control-btn bg-white/[0.08] border-rose-400/25 text-rose-100 hover:bg-rose-500/25'
            }`}
          >
            {isCameraOn ? <Camera className="h-5 w-5" /> : <CameraOff className="h-5 w-5" />}
          </button>

          {/* Smart Speaker Toggle (Voice Mode ↔ Temporary Text Mode) */}
          <button
            type="button"
            onClick={onToggleSpeaker}
            aria-label={isSpeakerOn ? 'Switch to text mode' : 'Switch to voice mode'}
            title={isSpeakerOn ? 'Voice mode (tap for text mode)' : 'Text mode (tap for voice mode)'}
            className={`control-ruby-3d flex h-11 w-11 items-center justify-center rounded-full border cursor-pointer ${
              isSpeakerOn
                ? 'theme-custom-control-btn bg-white/[0.08] border-rose-400/25 text-rose-100 hover:bg-rose-500/25'
                : 'bg-rose-700/85 border-rose-300/50 text-white'
            }`}
          >
            {isSpeakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
