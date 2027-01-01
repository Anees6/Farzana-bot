import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, getOptionalIdToken } from '../lib/firebase.ts';
import { getOrCreateDeviceSessionKey } from '../lib/client-api.ts';
import type {
  AnimalShowcasePayload,
  AssistantUpgradeConfig,
  CallState,
  CompanionMood,
  UniversalVisualPayload,
  VisualInfoCard,
  VoiceConnectionStatus,
} from '../types.ts';
import { DEFAULT_ASSISTANT_UPGRADE_CONFIG } from '../lib/upgrade-config.ts';

function getOrCreatePresenceSessionKey(): string {
  const key = 'farzana_presence_session_key';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const generated = `pres_${crypto.randomUUID()}`;
    sessionStorage.setItem(key, generated);
    return generated;
  } catch {
    return `pres_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }
}

function getInitialSpeechRate(): number {
  try {
    const raw = Number(localStorage.getItem('farzana_speech_rate'));
    if (Number.isFinite(raw) && raw >= 0.8 && raw <= 1.35) return raw;
  } catch {
    // ignore storage errors
  }
  return 1;
}

function getOrCreateGuestSessionId(): string {
  const key = 'farzana_guest_session_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const generated = `guest_${crypto.randomUUID()}`;
    localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `guest_${Date.now()}`;
  }
}

function downsampleTo16kHz(buffer: Float32Array, inputRate: number): Float32Array {
  const targetRate = 16000;
  if (!inputRate || Math.abs(inputRate - targetRate) < 100) return buffer;
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(buffer.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function floatToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(samples);
  for (let i = 0; i < samples; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

function computeRms(data: Float32Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) {
    sum += data[i] * data[i];
  }
  return Math.sqrt(sum / data.length);
}

interface UseVoiceCallOptions {
  bargeInEnabled: boolean;
  upgradeConfig?: AssistantUpgradeConfig;
  voiceSpeedPct?: number;
  voicePitchPct?: number;
  voiceVolumePct?: number;
  onConfigUpdated?: () => void;
  onVisualCard: (card: VisualInfoCard) => void;
  onUniversalVisual?: (visual: UniversalVisualPayload) => void;
  onClearVisual?: () => void;
  onBrowserActivity?: (goal: string) => void;
  onHideBrowser?: () => void;
  onCompanionMood?: (mood: CompanionMood) => void;
  onAnimalShowcase?: (animal: AnimalShowcasePayload) => void;
  onClearAnimal?: () => void;
  onCallEnded?: () => void;
  onLimitReached?: (message: string) => void;
}

export function useVoiceCall({
  bargeInEnabled,
  upgradeConfig,
  voiceSpeedPct = 98,
  voicePitchPct = 100,
  voiceVolumePct = 100,
  onConfigUpdated,
  onVisualCard,
  onUniversalVisual,
  onClearVisual,
  onBrowserActivity,
  onHideBrowser,
  onCompanionMood,
  onAnimalShowcase,
  onClearAnimal,
  onCallEnded,
  onLimitReached,
}: UseVoiceCallOptions) {
  const [callState, setCallState] = useState<CallState>('idle');
  const [connectionStatus, setConnectionStatus] = useState<VoiceConnectionStatus>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  // STRICT VOLATILE MEMORY ONLY: never stored in DB, localStorage, or sessionStorage!
  const [tempAiText, setTempAiText] = useState('');
  const [tempTextExpiresAtMs, setTempTextExpiresAtMs] = useState<number | null>(null);
  const tempTextExpiryTimerRef = useRef<number | null>(null);
  const tempTextTurnCompleteRef = useRef(true);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [aiLevel, setAiLevel] = useState(0);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [speechRate, setSpeechRateState] = useState<number>(getInitialSpeechRate);
  const voicePitchRef = useRef<number>(Math.max(0.7, Math.min(1.3, voicePitchPct / 100)));
  const voiceVolumeRef = useRef<number>(Math.max(0.3, Math.min(1.5, voiceVolumePct / 100)));
  const upgradeConfigRef = useRef<AssistantUpgradeConfig>(upgradeConfig ?? DEFAULT_ASSISTANT_UPGRADE_CONFIG);
  const presenceSessionKeyRef = useRef<string>(getOrCreatePresenceSessionKey());
  const onConfigUpdatedRef = useRef(onConfigUpdated);
  const startingCallRef = useRef(false);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraFacingRef = useRef<'user' | 'environment'>('user');
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraIntervalRef = useRef<number | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const warmOutputCtxRef = useRef<AudioContext | null>(null);
  const warmInputCtxRef = useRef<AudioContext | null>(null);
  const micPermissionWarmedRef = useRef(false);
  const outputGainRef = useRef<GainNode | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const mutedRef = useRef(false);
  const speakerRef = useRef(true);
  const aiSpeakingRef = useRef(false);
  const bargeInRef = useRef(bargeInEnabled);
  const onVisualCardRef = useRef(onVisualCard);
  const onUniversalVisualRef = useRef(onUniversalVisual);
  const onClearVisualRef = useRef(onClearVisual);
  const onBrowserActivityRef = useRef(onBrowserActivity);
  const onHideBrowserRef = useRef(onHideBrowser);
  const onCompanionMoodRef = useRef(onCompanionMood);
  const onAnimalShowcaseRef = useRef(onAnimalShowcase);
  const onClearAnimalRef = useRef(onClearAnimal);
  const onCallEndedRef = useRef(onCallEnded);
  const onLimitReachedRef = useRef(onLimitReached);
  const vadStreakRef = useRef(0);
  const lastMicLevelUiAtRef = useRef(0);
  const lastMicLevelValRef = useRef(0);
  const lastAiLevelUiAtRef = useRef(0);
  const lastAiLevelValRef = useRef(0);
  const speakEndTimeoutRef = useRef<number | null>(null);
  const guestSessionIdRef = useRef<string>(getOrCreateGuestSessionId());
  const speechRateRef = useRef<number>(speechRate);

  const setSpeechRate = useCallback((nextRate: number) => {
    const clamped = Math.max(0.8, Math.min(1.35, Number(nextRate.toFixed(2))));
    speechRateRef.current = clamped;
    setSpeechRateState(clamped);
    try {
      localStorage.setItem('farzana_speech_rate', String(clamped));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);

  useEffect(() => {
    const nextRate = Math.max(0.75, Math.min(1.35, voiceSpeedPct / 100));
    speechRateRef.current = nextRate;
    setSpeechRateState(Number(nextRate.toFixed(2)));
  }, [voiceSpeedPct]);

  useEffect(() => {
    voicePitchRef.current = Math.max(0.7, Math.min(1.3, voicePitchPct / 100));
  }, [voicePitchPct]);

  useEffect(() => {
    const nextVol = Math.max(0.3, Math.min(1.5, voiceVolumePct / 100));
    voiceVolumeRef.current = nextVol;
    if (outputGainRef.current && outputAudioCtxRef.current && speakerRef.current) {
      outputGainRef.current.gain.setTargetAtTime(nextVol, outputAudioCtxRef.current.currentTime, 0.03);
    }
  }, [voiceVolumePct]);

  useEffect(() => {
    onConfigUpdatedRef.current = onConfigUpdated;
  }, [onConfigUpdated]);

  // Early non-blocking Microphone permission warm-up (STRICTLY NEVER camera until user clicks Camera button!)
  useEffect(() => {
    if (micPermissionWarmedRef.current) return;
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;

    let cancelled = false;
    const warmMicPermission = async () => {
      if (cancelled || micPermissionWarmedRef.current || startingCallRef.current || wsRef.current) {
        return;
      }
      micPermissionWarmedRef.current = true;
      try {
        if (navigator.permissions?.query) {
          const status = await navigator.permissions
            .query({ name: 'microphone' as PermissionName })
            .catch(() => null);
          // Skip probing if already explicitly denied or already granted
          if (status?.state === 'denied' || status?.state === 'granted') {
            return;
          }
        }
        const cfgNow = upgradeConfigRef.current;
        const probeStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: cfgNow.echoCancellationEnabled,
            noiseSuppression: cfgNow.noiseSuppressionEnabled,
            autoGainControl: true,
          },
          video: false,
        });
        // Immediately stop probe tracks so the browser mic indicator never stays stuck ON while idle
        for (const track of probeStream.getTracks()) track.stop();
      } catch {
        // User dismissed or browser blocked auto-prompt; startCall will prompt cleanly on tap
      }
    };

    const timer = window.setTimeout(() => {
      void warmMicPermission();
    }, 350);

    // Also pre-warm AudioContexts on the first passive user touch/click for zero-lag voice startup
    const onFirstGesture = () => {
      try {
        if (!warmOutputCtxRef.current || warmOutputCtxRef.current.state === 'closed') {
          const out = new AudioContext({ sampleRate: 24000 });
          if (out.state === 'suspended') void out.resume().catch(() => {});
          warmOutputCtxRef.current = out;
        }
        if (!warmInputCtxRef.current || warmInputCtxRef.current.state === 'closed') {
          const inp = new AudioContext({ sampleRate: 16000 });
          if (inp.state === 'suspended') void inp.resume().catch(() => {});
          warmInputCtxRef.current = inp;
        }
      } catch {
        // Ignore if AudioContext cannot be created yet
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { once: true, passive: true });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };
  }, []);

  // Persistent auto-connecting presence WebSocket for instant readiness, auto-reconnect & live online status
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let socket: WebSocket | null = null;
    let attempts = 0;

    const connectPresence = () => {
      if (disposed) return;
      setConnectionStatus((prev) =>
        attempts > 0 ? 'reconnecting' : prev === 'ready' ? 'ready' : 'connecting',
      );
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/presence`);
      socket = ws;

      ws.onopen = () => {
        if (disposed) return;
        attempts = 0;
        setConnectionStatus('connected');
        void getOptionalIdToken()
          .catch(() => null)
          .then((tok) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'hello',
                  sessionKey: presenceSessionKeyRef.current,
                  idToken: tok || undefined,
                  guestSessionId: guestSessionIdRef.current,
                }),
              );
            }
          });
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 30_000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            ready?: boolean;
            voiceConfig?: { voiceSpeed?: number; voicePitch?: number; voiceVolume?: number };
          };
          if (msg.type === 'ready') {
            setConnectionStatus(msg.ready === false ? 'disconnected' : 'ready');
            if (msg.voiceConfig) {
              if (typeof msg.voiceConfig.voiceSpeed === 'number') {
                speechRateRef.current = Math.max(0.75, Math.min(1.35, msg.voiceConfig.voiceSpeed / 100));
              }
              if (typeof msg.voiceConfig.voicePitch === 'number') {
                voicePitchRef.current = Math.max(0.7, Math.min(1.3, msg.voiceConfig.voicePitch / 100));
              }
              if (typeof msg.voiceConfig.voiceVolume === 'number') {
                voiceVolumeRef.current = Math.max(0.3, Math.min(1.5, msg.voiceConfig.voiceVolume / 100));
              }
            }
          } else if (msg.type === 'blocked') {
            setConnectionStatus('failed');
          } else if (msg.type === 'config_updated') {
            onConfigUpdatedRef.current?.();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (disposed) return;
        setConnectionStatus('failed');
      };

      ws.onclose = (ev) => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed || ev.code === 4000) return;
        attempts += 1;
        setConnectionStatus(attempts >= 5 ? 'failed' : 'reconnecting');
        const delay = Math.min(8000, 1000 * Math.pow(1.6, Math.min(attempts, 5)));
        reconnectTimer = window.setTimeout(connectPresence, delay);
      };
    };

    connectPresence();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (socket) {
        try {
          socket.close();
        } catch {
          // ignore
        }
      }
      setConnectionStatus('disconnected');
    };
  }, []);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    speakerRef.current = isSpeakerOn;
    if (outputGainRef.current && outputAudioCtxRef.current) {
      outputGainRef.current.gain.setTargetAtTime(
        isSpeakerOn ? voiceVolumeRef.current : 0,
        outputAudioCtxRef.current.currentTime,
        0.03,
      );
    }
  }, [isSpeakerOn]);

  const clearTempAiText = useCallback(() => {
    if (tempTextExpiryTimerRef.current) {
      window.clearTimeout(tempTextExpiryTimerRef.current);
      tempTextExpiryTimerRef.current = null;
    }
    tempTextTurnCompleteRef.current = true;
    setTempAiText('');
    setTempTextExpiresAtMs(null);
  }, []);

  const scheduleTempTextExpiry = useCallback(
    (minutesOverride?: number, autoDeleteOverride?: boolean) => {
      if (tempTextExpiryTimerRef.current) {
        window.clearTimeout(tempTextExpiryTimerRef.current);
        tempTextExpiryTimerRef.current = null;
      }
      const cfg = upgradeConfigRef.current;
      const shouldAutoDelete = autoDeleteOverride ?? cfg.autoDeleteTempText;
      if (!shouldAutoDelete) {
        setTempTextExpiresAtMs(null);
        return;
      }
      const mins = Math.max(1, Math.min(60, minutesOverride ?? cfg.tempTextExpiryMinutes ?? 30));
      const ms = mins * 60_000;
      setTempTextExpiresAtMs(Date.now() + ms);
      tempTextExpiryTimerRef.current = window.setTimeout(() => {
        clearTempAiText();
      }, ms);
    },
    [clearTempAiText],
  );

  useEffect(() => {
    upgradeConfigRef.current = upgradeConfig ?? DEFAULT_ASSISTANT_UPGRADE_CONFIG;
  }, [upgradeConfig]);

  useEffect(() => {
    bargeInRef.current = bargeInEnabled;
  }, [bargeInEnabled]);

  useEffect(() => {
    onVisualCardRef.current = onVisualCard;
  }, [onVisualCard]);

  useEffect(() => {
    onUniversalVisualRef.current = onUniversalVisual;
  }, [onUniversalVisual]);

  useEffect(() => {
    onClearVisualRef.current = onClearVisual;
  }, [onClearVisual]);

  useEffect(() => {
    onBrowserActivityRef.current = onBrowserActivity;
  }, [onBrowserActivity]);

  useEffect(() => {
    onHideBrowserRef.current = onHideBrowser;
  }, [onHideBrowser]);

  useEffect(() => {
    onCompanionMoodRef.current = onCompanionMood;
  }, [onCompanionMood]);

  useEffect(() => {
    onAnimalShowcaseRef.current = onAnimalShowcase;
  }, [onAnimalShowcase]);

  useEffect(() => {
    onClearAnimalRef.current = onClearAnimal;
  }, [onClearAnimal]);

  useEffect(() => {
    onCallEndedRef.current = onCallEnded;
  }, [onCallEnded]);

  useEffect(() => {
    onLimitReachedRef.current = onLimitReached;
  }, [onLimitReached]);

  const stopAllPlayback = useCallback(() => {
    for (const node of sourceNodesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // already ended
      }
    }
    sourceNodesRef.current.clear();
    nextStartTimeRef.current = outputAudioCtxRef.current?.currentTime ?? 0;
    aiSpeakingRef.current = false;
    setAiLevel(0);
    if (speakEndTimeoutRef.current) {
      window.clearTimeout(speakEndTimeoutRef.current);
      speakEndTimeoutRef.current = null;
    }
  }, []);

  const scheduleAiChunk = useCallback((base64: string) => {
    let ctx = outputAudioCtxRef.current;
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: 24000 });
      outputAudioCtxRef.current = ctx;
      const gain = ctx.createGain();
      gain.gain.value = speakerRef.current ? 1 : 0;
      gain.connect(ctx.destination);
      outputGainRef.current = gain;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const samples = base64ToFloat32(base64);
    if (samples.length === 0) return;

    const rms = computeRms(samples);
    const nextAiLevel = Math.min(1, rms * 5.2);
    const nowMs = performance.now();
    if (
      nowMs - lastAiLevelUiAtRef.current >= 95 &&
      Math.abs(nextAiLevel - lastAiLevelValRef.current) > 0.045
    ) {
      lastAiLevelUiAtRef.current = nowMs;
      lastAiLevelValRef.current = nextAiLevel;
      setAiLevel(nextAiLevel);
    }
    if (!aiSpeakingRef.current) {
      aiSpeakingRef.current = true;
      setCallState((prev) => (prev === 'idle' || prev === 'error' ? prev : 'speaking'));
    }

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = speechRateRef.current || 1;
    const pitchRatio = voicePitchRef.current || 1;
    source.playbackRate.value = rate;
    // Apply real-time pitch shift cleanly in cents (1200 * log2(ratio))
    if (typeof source.detune !== 'undefined') {
      source.detune.value = Math.max(-600, Math.min(600, Math.round(1200 * Math.log2(pitchRatio))));
    }
    source.connect(outputGainRef.current || ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.01, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration / rate;

    sourceNodesRef.current.add(source);
    source.onended = () => {
      sourceNodesRef.current.delete(source);
      if (sourceNodesRef.current.size === 0) {
        if (speakEndTimeoutRef.current) window.clearTimeout(speakEndTimeoutRef.current);
        speakEndTimeoutRef.current = window.setTimeout(() => {
          if (sourceNodesRef.current.size === 0) {
            aiSpeakingRef.current = false;
            lastAiLevelValRef.current = 0;
            setAiLevel(0);
            setCallState((prev) =>
              prev === 'speaking' || prev === 'interrupted' ? 'listening' : prev,
            );
          }
        }, 80);
      }
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (cameraIntervalRef.current) {
      window.clearInterval(cameraIntervalRef.current);
      cameraIntervalRef.current = null;
    }
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) track.stop();
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
      cameraVideoRef.current = null;
    }
    setCameraStream(null);
    setIsCameraOn(false);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'video_off' }));
      } catch {
        // ignore
      }
    }
  }, []);

  const sendVideoFrame = useCallback(() => {
    const video = cameraVideoRef.current;
    const ws = wsRef.current;
    if (!video || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const targetW = Math.max(1, Math.round(video.videoWidth * scale));
    const targetH = Math.max(1, Math.round(video.videoHeight * scale));

    let canvas = cameraCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      cameraCanvasRef.current = canvas;
    }
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Always send raw unmirrored frame to Gemini so text, labels, and left/right read accurately
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return;
    const base64 = dataUrl.slice(commaIdx + 1);
    if (base64.length > 0 && base64.length < 600_000) {
      try {
        ws.send(
          JSON.stringify({
            type: 'video',
            data: base64,
            facingMode: cameraFacingRef.current,
          }),
        );
      } catch {
        // ignore transient socket errors
      }
    }
  }, []);

  const teardownMedia = useCallback(() => {
    stopAllPlayback();
    stopCamera();
    clearTempAiText();
    onClearVisualRef.current?.();
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputSourceRef.current) {
      try {
        inputSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      inputSourceRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close();
      outputAudioCtxRef.current = null;
      outputGainRef.current = null;
    }
    setMicLevel(0);
    setAiLevel(0);
  }, [clearTempAiText, stopAllPlayback, stopCamera]);

  const endCall = useCallback(() => {
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'end' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    teardownMedia();
    setCallState('idle');
    setIsMuted(false);
    isMutedRef.current = false;
    setIsSpeakerOn(true);
    speakerRef.current = true;
    setDurationSeconds(0);
    window.setTimeout(() => onCallEndedRef.current?.(), 450);
  }, [teardownMedia]);

  const startCall = useCallback(async () => {
    // Prevent duplicate concurrent voice sessions
    if (startingCallRef.current || (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)) {
      return;
    }
    startingCallRef.current = true;
    setErrorMessage(null);
    setCallState('connecting');
    setDurationSeconds(0);
    // Always reset mute state on a fresh call so mic input is never silently muted
    mutedRef.current = false;
    isMutedRef.current = false;
    setIsMuted(false);
    vadStreakRef.current = 0;

    try {
      // Reuse pre-warmed AudioContexts when available for zero-hitch audio start
      const outputCtx =
        warmOutputCtxRef.current && warmOutputCtxRef.current.state !== 'closed'
          ? warmOutputCtxRef.current
          : new AudioContext({ sampleRate: 24000 });
      warmOutputCtxRef.current = null;
      outputAudioCtxRef.current = outputCtx;
      if (outputCtx.state === 'suspended') {
        void outputCtx.resume().catch(() => {});
      }
      const gain = outputCtx.createGain();
      gain.gain.value = speakerRef.current ? voiceVolumeRef.current : 0;
      gain.connect(outputCtx.destination);
      outputGainRef.current = gain;
      nextStartTimeRef.current = outputCtx.currentTime;

      const inputCtx =
        warmInputCtxRef.current && warmInputCtxRef.current.state !== 'closed'
          ? warmInputCtxRef.current
          : new AudioContext({ sampleRate: 16000 });
      warmInputCtxRef.current = null;
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        void inputCtx.resume().catch(() => {});
      }

      // Launch WebSocket, Auth Token, and Mic acquisition IN PARALLEL for instant connection!
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      const isLikelySignedIn = Boolean(auth.currentUser);
      const tokenPromise = isLikelySignedIn
        ? getOptionalIdToken().catch(() => null)
        : Promise.resolve(null);
      const cfgNow = upgradeConfigRef.current;
      const micPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: cfgNow.echoCancellationEnabled,
          noiseSuppression: cfgNow.noiseSuppressionEnabled,
          autoGainControl: true,
        },
        video: false,
      });

      let initSent = false;
      const sendInitWhenReady = (tok: string | null) => {
        if (initSent || ws.readyState !== WebSocket.OPEN) return;
        initSent = true;
        ws.send(
          JSON.stringify({
            type: 'init',
            idToken: tok || undefined,
            guestSessionId: guestSessionIdRef.current,
            deviceId: getOrCreateDeviceSessionKey(),
            language: 'ml',
          }),
        );
      };

      let resolvedToken: string | null = null;
      let tokenDone = !isLikelySignedIn;
      if (isLikelySignedIn) {
        void tokenPromise.then((tok) => {
          resolvedToken = tok;
          tokenDone = true;
          sendInitWhenReady(resolvedToken);
        });
      }

      ws.onopen = () => {
        if (tokenDone) {
          sendInitWhenReady(resolvedToken);
        } else {
          // Wait briefly for cached auth token, then proceed fast without stalling
          window.setTimeout(() => {
            if (!initSent) sendInitWhenReady(resolvedToken);
          }, 60);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            card?: VisualInfoCard;
            goal?: string;
            mood?: CompanionMood;
            animal?: AnimalShowcasePayload;
            message?: string;
          };

          if (msg.type === 'ready') {
            startingCallRef.current = false;
            setCallState('connected');
            setConnectionStatus('connected');
            const vc = (msg as { voiceConfig?: { voiceSpeed?: number; voicePitch?: number; voiceVolume?: number } }).voiceConfig;
            if (vc) {
              if (typeof vc.voiceSpeed === 'number') speechRateRef.current = Math.max(0.75, Math.min(1.35, vc.voiceSpeed / 100));
              if (typeof vc.voicePitch === 'number') voicePitchRef.current = Math.max(0.7, Math.min(1.3, vc.voicePitch / 100));
              if (typeof vc.voiceVolume === 'number') {
                voiceVolumeRef.current = Math.max(0.3, Math.min(1.5, vc.voiceVolume / 100));
                if (outputGainRef.current && speakerRef.current) {
                  outputGainRef.current.gain.value = voiceVolumeRef.current;
                }
              }
            }
            if (timerRef.current) window.clearInterval(timerRef.current);
            timerRef.current = window.setInterval(() => {
              setDurationSeconds((s) => s + 1);
            }, 1000);
          } else if (msg.type === 'voice_config') {
            const vcMsg = msg as { setting?: string; value?: unknown };
            if (vcMsg.setting === 'voiceSpeed' && typeof vcMsg.value === 'number') {
              speechRateRef.current = Math.max(0.75, Math.min(1.35, vcMsg.value / 100));
            } else if (vcMsg.setting === 'voicePitch' && typeof vcMsg.value === 'number') {
              voicePitchRef.current = Math.max(0.7, Math.min(1.3, vcMsg.value / 100));
            } else if (vcMsg.setting === 'voiceVolume' && typeof vcMsg.value === 'number') {
              voiceVolumeRef.current = Math.max(0.3, Math.min(1.5, vcMsg.value / 100));
              if (outputGainRef.current && outputAudioCtxRef.current && speakerRef.current) {
                outputGainRef.current.gain.setTargetAtTime(voiceVolumeRef.current, outputAudioCtxRef.current.currentTime, 0.03);
              }
            }
            onConfigUpdatedRef.current?.();
          } else if (msg.type === 'audio' && msg.data) {
            if (!isMutedRef.current && speakerRef.current) {
              scheduleAiChunk(msg.data);
            }
          } else if (msg.type === 'temp_ai_text') {
            const tm = msg as {
              text?: string;
              mode?: 'chunk' | 'done' | 'clear';
              expiresInMinutes?: number;
              autoDelete?: boolean;
            };
            if (tm.mode === 'clear') {
              clearTempAiText();
            } else if (tm.mode === 'done') {
              tempTextTurnCompleteRef.current = true;
            } else if (tm.text && !speakerRef.current && upgradeConfigRef.current.textModeEnabled) {
              const chunk = tm.text;
              if (tempTextTurnCompleteRef.current) {
                tempTextTurnCompleteRef.current = false;
                setTempAiText(chunk);
              } else {
                setTempAiText((prev) => prev + chunk);
              }
              scheduleTempTextExpiry(tm.expiresInMinutes, tm.autoDelete);
            }
          } else if (msg.type === 'interrupted') {
            stopAllPlayback();
            lastAiLevelValRef.current = 0;
            setCallState('listening');
          } else if (msg.type === 'visual_card' && msg.card) {
            onVisualCardRef.current(msg.card);
          } else if (msg.type === 'universal_visual') {
            const uv = (msg as { visual?: UniversalVisualPayload }).visual;
            if (uv) onUniversalVisualRef.current?.(uv);
          } else if (msg.type === 'clear_visual') {
            onClearVisualRef.current?.();
          } else if (msg.type === 'companion_mood' && msg.mood) {
            onCompanionMoodRef.current?.(msg.mood);
          } else if (msg.type === 'animal_showcase' && msg.animal) {
            onAnimalShowcaseRef.current?.(msg.animal);
          } else if (msg.type === 'clear_animal') {
            onClearAnimalRef.current?.();
          } else if (msg.type === 'browser_activity' && msg.goal) {
            onBrowserActivityRef.current?.(msg.goal);
          } else if (msg.type === 'browser_hide') {
            onHideBrowserRef.current?.();
          } else if (msg.type === 'turn_complete') {
            if (sourceNodesRef.current.size === 0) {
              setCallState((prev) => (prev === 'speaking' ? 'listening' : prev));
            }
          } else if (msg.type === 'blocked') {
            setErrorMessage(msg.message || 'നിങ്ങളുടെ അക്കൗണ്ട് ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.');
            setCallState('error');
            teardownMedia();
          } else if (msg.type === 'maintenance') {
            setErrorMessage(
              msg.message || 'ലൈവ് വോയ്‌സ് ചാറ്റ് അഡ്മിൻ താൽക്കാലികമായി ഓഫ് ചെയ്തിരിക്കുകയാണ്.',
            );
            setCallState('idle');
            teardownMedia();
            onCallEndedRef.current?.();
          } else if (msg.type === 'limit_reached') {
            const m = msg.message || 'സംസാര സമയം കഴിഞ്ഞു. 4 അക്ക കൂപ്പൺ കോഡ് apply ചെയ്യൂ.';
            setErrorMessage(m);
            setCallState('idle');
            teardownMedia();
            onLimitReachedRef.current?.(m);
            onCallEndedRef.current?.();
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'കണക്ഷനിൽ തടസ്സം ഉണ്ടായി.');
            setCallState('error');
            teardownMedia();
          } else if (msg.type === 'closed') {
            if (wsRef.current === ws) {
              teardownMedia();
              setCallState('idle');
              onCallEndedRef.current?.();
            }
          }
        } catch (err) {
          console.error('Failed to parse live message:', err);
        }
      };

      ws.onerror = () => {
        setErrorMessage('കണക്ഷൻ സ്ഥാപിക്കാൻ കഴിഞ്ഞില്ല.');
        setCallState('error');
        teardownMedia();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          teardownMedia();
          setCallState((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };

      const stream = await micPromise;
      if (wsRef.current !== ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      mediaStreamRef.current = stream;
      if (inputCtx.state !== 'running') {
        await inputCtx.resume().catch(() => {});
      }
      const source = inputCtx.createMediaStreamSource(stream);
      inputSourceRef.current = source;
      const actualSampleRate = inputCtx.sampleRate || 16000;
      const processor = inputCtx.createScriptProcessor(1024, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (event) => {
        if (mutedRef.current) {
          if (lastMicLevelValRef.current !== 0) {
            lastMicLevelValRef.current = 0;
            setMicLevel(0);
          }
          vadStreakRef.current = 0;
          return;
        }
        const rawInput = event.inputBuffer.getChannelData(0);
        const input =
          Math.abs(actualSampleRate - 16000) < 100
            ? rawInput
            : downsampleTo16kHz(rawInput, actualSampleRate);
        const rms = computeRms(input);
        const nextMicLevel = Math.min(1, rms * 6);
        const nowMs = performance.now();
        if (
          nowMs - lastMicLevelUiAtRef.current >= 95 &&
          (Math.abs(nextMicLevel - lastMicLevelValRef.current) > 0.045 ||
            (nextMicLevel < 0.01 && lastMicLevelValRef.current > 0))
        ) {
          lastMicLevelUiAtRef.current = nowMs;
          lastMicLevelValRef.current = nextMicLevel < 0.01 ? 0 : nextMicLevel;
          setMicLevel(lastMicLevelValRef.current);
        }

        const uc = upgradeConfigRef.current;
        const sensitivity = Math.max(10, Math.min(95, uc.vadSensitivity ?? 55));
        // Balanced threshold so user can interrupt anytime without greeting echo triggering false barge-in
        const baseThreshold = 0.072 - (sensitivity / 100) * 0.044;
        const threshold = speakerRef.current
          ? Math.max(0.028, baseThreshold)
          : Math.max(0.018, baseThreshold * 0.78);
        const requiredFrames = Math.max(2, Math.min(3, Math.round((uc.interruptionSpeedMs ?? 140) / 70)));

        if (bargeInRef.current && uc.interruptionEnabled !== false && aiSpeakingRef.current && rms > threshold) {
          vadStreakRef.current += 1;
          if (vadStreakRef.current >= requiredFrames) {
            stopAllPlayback();
            lastAiLevelValRef.current = 0;
            setCallState('listening');
            vadStreakRef.current = 0;
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'barge_in' }));
            }
          }
        } else {
          vadStreakRef.current = 0;
        }

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'audio', data: floatToPcm16Base64(input) }));
        }
      };
    } catch (error) {
      startingCallRef.current = false;
      teardownMedia();
      const errMsg =
        error instanceof Error && error.name === 'NotAllowedError'
          ? 'സംസാരിക്കാൻ മൈക്രോഫോൺ പെർമിഷൻ നൽകുക.'
          : error instanceof Error
            ? error.message
            : 'കോൾ തുടങ്ങാൻ കഴിഞ്ഞില്ല.';
      setErrorMessage(errMsg);
      setCallState('error');
    } finally {
      startingCallRef.current = false;
    }
  }, [scheduleAiChunk, stopAllPlayback, teardownMedia]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getAudioTracks()) {
          track.enabled = !next;
        }
      }
      if (next) {
        stopAllPlayback();
        setCallState((st) => (st === 'speaking' ? 'listening' : st));
      }
      return next;
    });
  }, [stopAllPlayback]);

  const toggleSpeaker = useCallback(() => {
    const cfg = upgradeConfigRef.current;
    if (!cfg.speakerToggleEnabled) return;
    setIsSpeakerOn((prev) => {
      const next = !prev;
      speakerRef.current = next;
      if (!next) {
        // Switching to Text Mode: IMMEDIATELY mute/stop AI speaker playback while keeping MIC ACTIVE!
        stopAllPlayback();
        setCallState((st) => (st === 'speaking' ? 'listening' : st));
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'speaker_mode',
              mode: cfg.textModeEnabled ? 'text' : 'voice',
            }),
          );
        }
      } else {
        // Returning to Voice Mode: unmute speaker & immediately wipe temporary text from screen/memory
        clearTempAiText();
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'speaker_mode', mode: 'voice' }));
        }
      }
      return next;
    });
  }, [clearTempAiText, stopAllPlayback]);

  const openCameraWithFacing = useCallback(
    async (facing: 'user' | 'environment') => {
      // Cleanly release any prior track before switching lenses (required on mobile Safari/Chrome)
      if (cameraIntervalRef.current) {
        window.clearInterval(cameraIntervalRef.current);
        cameraIntervalRef.current = null;
      }
      if (cameraStreamRef.current) {
        for (const track of cameraStreamRef.current.getTracks()) track.stop();
        cameraStreamRef.current = null;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
        } catch {
          // Graceful fallback if device only exposes one camera
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        cameraFacingRef.current = facing;
        setCameraFacingMode(facing);
        cameraStreamRef.current = stream;

        const video = cameraVideoRef.current ?? document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();
        cameraVideoRef.current = video;

        setCameraStream(stream);
        setIsCameraOn(true);

        // Send an initial frame quickly once video dimensions settle, then stream at ~1 FPS
        window.setTimeout(() => sendVideoFrame(), 180);
        window.setTimeout(() => sendVideoFrame(), 520);
        cameraIntervalRef.current = window.setInterval(() => sendVideoFrame(), 1000);
      } catch (error) {
        stopCamera();
        const errMsg =
          error instanceof Error && error.name === 'NotAllowedError'
            ? 'ക്യാമറ കാണാൻ പെർമിഷൻ നൽകുക.'
            : 'ക്യാമറ തുറക്കാൻ കഴിഞ്ഞില്ല.';
        setErrorMessage(errMsg);
      }
    },
    [sendVideoFrame, stopCamera],
  );

  const toggleCamera = useCallback(async () => {
    if (cameraStreamRef.current) {
      stopCamera();
      return;
    }
    await openCameraWithFacing(cameraFacingRef.current);
  }, [openCameraWithFacing, stopCamera]);

  const flipCamera = useCallback(async () => {
    const nextFacing: 'user' | 'environment' =
      cameraFacingRef.current === 'user' ? 'environment' : 'user';
    cameraFacingRef.current = nextFacing;
    setCameraFacingMode(nextFacing);
    if (cameraStreamRef.current) {
      await openCameraWithFacing(nextFacing);
    }
  }, [openCameraWithFacing]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
      if (warmOutputCtxRef.current && warmOutputCtxRef.current.state !== 'closed') {
        void warmOutputCtxRef.current.close().catch(() => {});
        warmOutputCtxRef.current = null;
      }
      if (warmInputCtxRef.current && warmInputCtxRef.current.state !== 'closed') {
        void warmInputCtxRef.current.close().catch(() => {});
        warmInputCtxRef.current = null;
      }
      teardownMedia();
    };
  }, [teardownMedia]);

  return {
    callState,
    connectionStatus,
    isActive: callState !== 'idle' && callState !== 'error',
    isMuted,
    isSpeakerOn,
    tempAiText,
    tempTextExpiresAtMs,
    clearTempAiText,
    isCameraOn,
    cameraStream,
    cameraFacingMode,
    durationSeconds,
    errorMessage,
    setErrorMessage,
    micLevel,
    aiLevel,
    startCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
    stopCamera,
    speechRate,
    setSpeechRate,
    guestSessionId: guestSessionIdRef.current,
  };
}
