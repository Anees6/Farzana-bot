import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Copy,
  Eye,
  Loader2,
  ScanFace,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { userApiFetch } from '../lib/client-api.ts';
import {
  FACE_ANGLES,
  LIVENESS_CHALLENGE_LABELS,
  type BiometricTemplateData,
  type FaceAngle,
  type LivenessChallengeType,
} from '../lib/biometric-match.ts';
import {
  LivenessTracker,
  analyzeVideoFrame,
  getFaceLandmarker,
} from '../lib/face-biometrics-client.ts';
import { SuccessTickEffect } from './SuccessTickEffect.tsx';

interface FaceScannerModalProps {
  open: boolean;
  mode: 'register' | 'verify';
  partialToken?: string;
  onClose: () => void;
  onRegistered?: (recoveryCode: string | null) => void;
  onVerified?: (result: {
    unlocked: boolean;
    unlockToken?: string;
    partialToken?: string;
    requiresSecondFactor?: 'pattern' | 'face';
    confidencePct?: number;
    message?: string;
  }) => void;
}

interface AngleCapture {
  angle: FaceAngle;
  template: BiometricTemplateData;
  poseYaw: number;
  posePitch: number;
  qualityScore: number;
  photoDataUrl: string | null;
}

const STEP_SHORT_PROMPTS: Record<FaceAngle, string> = {
  front: 'Look straight ahead',
  left: 'Turn slowly left',
  right: 'Turn slowly right',
  up: 'Tilt gently up',
  down: 'Tilt gently down',
};

const ANGLE_ARC_SEGMENTS: Array<{ angle: FaceAngle; dashOffset: number }> = [
  { angle: 'front', dashOffset: 0 },
  { angle: 'left', dashOffset: -138 },
  { angle: 'right', dashOffset: -276 },
  { angle: 'up', dashOffset: -414 },
  { angle: 'down', dashOffset: -552 },
];

// Circular ring geometry for 5 sleek progress segments around the camera (r=110 -> C≈691.15)
const RING_RADIUS = 110;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SEGMENT_LENGTH = RING_CIRCUMFERENCE / 5 - 12;

function TopPromptBadge({
  mode,
  angle,
  challenge,
  aligned,
  detected,
  hint,
  stepSuccess,
}: {
  mode: 'register' | 'verify';
  angle: FaceAngle;
  challenge: LivenessChallengeType;
  aligned: boolean;
  detected: boolean;
  hint: string | null;
  stepSuccess: boolean;
}) {
  if (stepSuccess) {
    return (
      <div className="bio-prompt-swap flex items-center justify-center gap-2 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.35)]">
        <Sparkles className="h-4 w-4 text-emerald-300" />
        <span>Perfect! Moving to next…</span>
      </div>
    );
  }

  const arrowClass = `h-4 w-4 shrink-0 ${aligned ? 'text-emerald-300' : 'text-sky-300'} animate-pulse`;

  if (mode === 'verify') {
    return (
      <div
        key={`${challenge}-${detected ? 'd' : 'n'}-${hint ?? ''}`}
        className={`bio-prompt-swap flex items-center justify-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${
          aligned
            ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-100'
            : 'border-sky-400/40 bg-black/60 text-sky-100'
        }`}
      >
        <Eye className={arrowClass} />
        <span>{hint || LIVENESS_CHALLENGE_LABELS[challenge]}</span>
      </div>
    );
  }

  const label = !detected
    ? 'Align your face inside the ring'
    : hint || (aligned ? 'Hold still… capturing' : STEP_SHORT_PROMPTS[angle]);

  return (
    <div
      key={`${angle}-${label}`}
      className={`bio-prompt-swap flex items-center justify-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${
        aligned
          ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.28)]'
          : 'border-sky-400/40 bg-black/60 text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.18)]'
      }`}
    >
      {angle === 'front' && <ScanFace className={arrowClass} />}
      {angle === 'left' && <ArrowLeft className={arrowClass} />}
      {angle === 'right' && <ArrowRight className={arrowClass} />}
      {angle === 'up' && <ArrowUp className={arrowClass} />}
      {angle === 'down' && <ArrowDown className={arrowClass} />}
      <span>{label}</span>
    </div>
  );
}

export function FaceScannerModal({
  open,
  mode,
  partialToken,
  onClose,
  onRegistered,
  onVerified,
}: FaceScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastDetectAtRef = useRef<number>(0);
  const lastGeminiAtRef = useRef<number>(0);
  const misalignedSinceRef = useRef<number>(0);
  const stableHoldRef = useRef<number>(0);
  const stepPauseUntilRef = useRef<number>(0);
  const livenessRef = useRef<LivenessTracker>(new LivenessTracker());
  const capturesRef = useRef<AngleCapture[]>([]);
  const submittingRef = useRef(false);
  const challengeNonceRef = useRef<string | null>(null);
  const livenessChallengeRef = useRef<LivenessChallengeType>('blink');
  const retainPhotosRef = useRef(false);

  // Direct DOM refs for silky 60fps face-tracking graphics (zero React re-renders per frame!)
  const trackingGroupRef = useRef<SVGGElement | null>(null);
  const horizontalRailRef = useRef<SVGLineElement | null>(null);
  const verticalRailRef = useRef<SVGLineElement | null>(null);
  const dynamicArcRef = useRef<SVGPathElement | null>(null);
  const faceGlowDotRef = useRef<SVGCircleElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const trackCurrRef = useRef({ tx: 0, ty: 0, rot: 0 });
  const trackTargetRef = useRef({ tx: 0, ty: 0, rot: 0 });
  const lastUiHintRef = useRef<string | null>(null);
  const lastUiAlignedRef = useRef(false);
  const lastUiDetectedRef = useRef(false);

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [retainPhotos, setRetainPhotos] = useState(false);
  const [started, setStarted] = useState(mode === 'verify');
  const [stage, setStage] = useState<'loading' | 'scanning' | 'verifying' | 'success' | 'error'>(
    'loading',
  );
  const [angleIdx, setAngleIdx] = useState(0);
  const [capturedAngles, setCapturedAngles] = useState<FaceAngle[]>([]);
  const [stepTickKey, setStepTickKey] = useState(0);
  const [showStepTick, setShowStepTick] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [faceAligned, setFaceAligned] = useState(false);
  const [topHint, setTopHint] = useState<string | null>(null);
  const [geminiTip, setGeminiTip] = useState<string | null>(null);
  const [livenessChallenge, setLivenessChallenge] = useState<LivenessChallengeType>('blink');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  useEffect(() => {
    retainPhotosRef.current = retainPhotos;
  }, [retainPhotos]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Reset state whenever opened
  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    capturesRef.current = [];
    livenessRef.current.reset();
    stableHoldRef.current = 0;
    stepPauseUntilRef.current = 0;
    submittingRef.current = false;
    lastDetectAtRef.current = 0;
    misalignedSinceRef.current = 0;
    challengeNonceRef.current = null;
    livenessChallengeRef.current = 'blink';
    trackCurrRef.current = { tx: 0, ty: 0, rot: 0 };
    trackTargetRef.current = { tx: 0, ty: 0, rot: 0 };
    lastUiHintRef.current = null;
    lastUiAlignedRef.current = false;
    lastUiDetectedRef.current = false;
    setAngleIdx(0);
    setCapturedAngles([]);
    setShowStepTick(false);
    setFaceDetected(false);
    setFaceAligned(false);
    setTopHint(null);
    setErrorMsg(null);
    setGeminiTip(null);
    setRecoveryCode(null);
    setCopiedRecovery(false);
    setStarted(mode === 'verify');
    setStage('loading');
    return () => stopCamera();
  }, [open, mode, stopCamera]);

  const askGeminiCoach = useCallback(
    async (snapshot: string | null, expectedAngle: FaceAngle, clientIssue?: string) => {
      if (!snapshot) return;
      const now = Date.now();
      if (now - lastGeminiAtRef.current < 7000) return;
      lastGeminiAtRef.current = now;
      try {
        const res = await userApiFetch('/api/security/face/gemini-assist', {
          method: 'POST',
          body: JSON.stringify({ mode, expectedAngle, imageDataUrl: snapshot, clientIssue }),
        });
        if (res.ok) {
          const json = (await res.json()) as { guidance?: string };
          if (json.guidance) setGeminiTip(json.guidance);
        }
      } catch {
        // advisory only — non-fatal
      }
    },
    [mode],
  );

  // Smoothly update GPU-composited face-tracking graphic lines every animation frame
  const applyTrackingVisuals = useCallback(() => {
    const curr = trackCurrRef.current;
    const target = trackTargetRef.current;
    curr.tx += (target.tx - curr.tx) * 0.2;
    curr.ty += (target.ty - curr.ty) * 0.2;
    curr.rot += (target.rot - curr.rot) * 0.2;

    if (trackingGroupRef.current) {
      trackingGroupRef.current.style.transform = `translate3d(${curr.tx.toFixed(1)}px, ${curr.ty.toFixed(1)}px, 0) rotate(${curr.rot.toFixed(1)}deg)`;
    }
    if (horizontalRailRef.current) {
      const y = (100 + curr.ty * 0.85).toFixed(1);
      horizontalRailRef.current.setAttribute('y1', y);
      horizontalRailRef.current.setAttribute('y2', y);
    }
    if (verticalRailRef.current) {
      const x = (100 + curr.tx * 0.85).toFixed(1);
      verticalRailRef.current.setAttribute('x1', x);
      verticalRailRef.current.setAttribute('x2', x);
    }
    if (dynamicArcRef.current) {
      const cx = 100 + curr.tx * 0.9;
      const cy = 100 + curr.ty * 0.9;
      const arcStartX = (cx - 42).toFixed(1);
      const arcEndX = (cx + 42).toFixed(1);
      const ctrlY = (cy + 58 + curr.ty * 0.15).toFixed(1);
      dynamicArcRef.current.setAttribute(
        'd',
        `M ${arcStartX} ${(cy + 44).toFixed(1)} Q ${cx.toFixed(1)} ${ctrlY} ${arcEndX} ${(cy + 44).toFixed(1)}`,
      );
    }
    if (faceGlowDotRef.current) {
      faceGlowDotRef.current.setAttribute('cx', (100 + curr.tx).toFixed(1));
      faceGlowDotRef.current.setAttribute('cy', (100 + curr.ty).toFixed(1));
    }
  }, []);

  // Start camera + MediaPipe FaceLandmarker + backend challenge
  useEffect(() => {
    if (!open || !started) return;
    let cancelled = false;

    const boot = async () => {
      setStage('loading');
      setErrorMsg(null);
      try {
        if (mode === 'verify') {
          const chRes = await userApiFetch('/api/security/unlock/challenge', {
            method: 'POST',
            body: JSON.stringify({}),
          });
          const chJson = (await chRes.json()) as {
            nonce?: string;
            livenessChallenge?: LivenessChallengeType;
            error?: string;
          };
          if (!chRes.ok || !chJson.nonce || !chJson.livenessChallenge) {
            throw new Error(chJson.error || 'Could not start verification challenge.');
          }
          if (cancelled) return;
          challengeNonceRef.current = chJson.nonce;
          livenessChallengeRef.current = chJson.livenessChallenge;
          setLivenessChallenge(chJson.livenessChallenge);
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 480 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const landmarker = await getFaceLandmarker();
        if (cancelled) return;
        setStage('scanning');

        const loop = (rafNow: number) => {
          if (cancelled || submittingRef.current) return;

          // Keep the moving face-tracking SVG graphic lines silky-smooth at 60fps
          applyTrackingVisuals();

          const video = videoRef.current;
          if (!video || video.readyState < 2) {
            rafRef.current = requestAnimationFrame(loop);
            return;
          }

          // Throttle heavy ML inference to ~95ms (~10 Hz) so the browser NEVER hangs or freezes!
          if (rafNow - lastDetectAtRef.current < 95 || video.currentTime === lastVideoTimeRef.current) {
            rafRef.current = requestAnimationFrame(loop);
            return;
          }
          lastDetectAtRef.current = rafNow;
          lastVideoTimeRef.current = video.currentTime;

          // Brief smooth pause during each completed step's tick burst animation
          if (Date.now() < stepPauseUntilRef.current) {
            rafRef.current = requestAnimationFrame(loop);
            return;
          }

          const frame = analyzeVideoFrame(landmarker, video, rafNow);

          // Update target coordinates for the live left/right/up/down face-tracking lines
          if (frame.faceDetected && !frame.multipleFaces) {
            const mirroredX = 1 - frame.centerX;
            trackTargetRef.current = {
              tx: Math.max(-34, Math.min(34, (mirroredX - 0.5) * 96 + frame.yawDeg * 0.95)),
              ty: Math.max(-26, Math.min(26, (frame.centerY - 0.5) * 76 - frame.pitchDeg * 0.85)),
              rot: Math.max(-14, Math.min(14, -frame.rollDeg * 0.4)),
            };
          } else {
            trackTargetRef.current = { tx: 0, ty: 0, rot: 0 };
          }

          // Only update React UI state when discrete values actually change
          if (lastUiDetectedRef.current !== frame.faceDetected) {
            lastUiDetectedRef.current = frame.faceDetected;
            setFaceDetected(frame.faceDetected);
          }

          if (mode === 'register') {
            const currentAngle =
              FACE_ANGLES[Math.min(capturesRef.current.length, FACE_ANGLES.length - 1)]!;
            const poseOk =
              frame.faceDetected &&
              !frame.multipleFaces &&
              frame.alignmentOk &&
              frame.poseMatches(currentAngle);

            if (lastUiAlignedRef.current !== poseOk) {
              lastUiAlignedRef.current = poseOk;
              setFaceAligned(poseOk);
            }

            const nextHint = !frame.faceDetected
              ? null
              : frame.multipleFaces
                ? 'Only one person in frame'
                : frame.lightingHint;
            if (lastUiHintRef.current !== nextHint) {
              lastUiHintRef.current = nextHint;
              setTopHint(nextHint);
            }

            // Only invoke Gemini coaching if user stays stuck >6.5s (never blocks normal scanning)
            if (frame.faceDetected && !frame.alignmentOk) {
              if (!misalignedSinceRef.current) misalignedSinceRef.current = Date.now();
              else if (Date.now() - misalignedSinceRef.current > 6500) {
                void askGeminiCoach(
                  frame.captureSnapshot(280, 0.55),
                  currentAngle,
                  frame.lightingHint || undefined,
                );
              }
            } else {
              misalignedSinceRef.current = 0;
            }

            if (poseOk) {
              stableHoldRef.current = Math.min(100, stableHoldRef.current + 28);
            } else {
              stableHoldRef.current = Math.max(0, stableHoldRef.current - 12);
            }

            // Update bottom progress bar width directly via DOM ref (zero React re-render!)
            if (progressBarRef.current) {
              const overall = Math.min(
                100,
                ((capturesRef.current.length + stableHoldRef.current / 100) / FACE_ANGLES.length) *
                  100,
              );
              progressBarRef.current.style.width = `${overall.toFixed(1)}%`;
            }

            if (poseOk && stableHoldRef.current >= 100) {
              const template = frame.extractTemplate();
              if (template) {
                capturesRef.current.push({
                  angle: currentAngle,
                  template,
                  poseYaw: frame.yawDeg,
                  posePitch: frame.pitchDeg,
                  qualityScore: frame.qualityScore,
                  photoDataUrl: retainPhotosRef.current ? frame.captureSnapshot(320, 0.7) : null,
                });
                const nextAngles = capturesRef.current.map((c) => c.angle);
                setCapturedAngles(nextAngles);
                stableHoldRef.current = 0;
                setGeminiTip(null);
                setStepTickKey((k) => k + 1);
                setShowStepTick(true);

                if (capturesRef.current.length >= FACE_ANGLES.length) {
                  submittingRef.current = true;
                  if (progressBarRef.current) progressBarRef.current.style.width = '100%';
                  window.setTimeout(() => {
                    setShowStepTick(false);
                    setStage('verifying');
                    void (async () => {
                      try {
                        const res = await userApiFetch('/api/security/face/register', {
                          method: 'POST',
                          body: JSON.stringify({
                            consentAccepted: true,
                            retainPhotosConsent: retainPhotosRef.current,
                            captures: capturesRef.current,
                            enableImmediately: true,
                          }),
                        });
                        const json = (await res.json()) as {
                          ok?: boolean;
                          recoveryCode?: string | null;
                          error?: string;
                        };
                        if (!res.ok || !json.ok) {
                          throw new Error(json.error || 'Could not register face profile.');
                        }
                        stopCamera();
                        setStage('success');
                        if (json.recoveryCode) {
                          window.setTimeout(() => {
                            setRecoveryCode(json.recoveryCode!);
                          }, 1100);
                        } else {
                          window.setTimeout(() => {
                            onRegistered?.(null);
                            onClose();
                          }, 1350);
                        }
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
                        setStage('error');
                      }
                    })();
                  }, 520);
                  return;
                } else {
                  // Show celebratory tick briefly, then automatically prompt next angle above camera!
                  stepPauseUntilRef.current = Date.now() + 680;
                  const nextIdx = capturesRef.current.length;
                  window.setTimeout(() => {
                    if (!cancelled) {
                      setShowStepTick(false);
                      setAngleIdx(nextIdx);
                      lastUiAlignedRef.current = false;
                      setFaceAligned(false);
                    }
                  }, 640);
                }
              }
            }
          } else {
            // VERIFY MODE — automatic live liveness + independent backend biometric match
            const activeChallenge = livenessChallengeRef.current;
            const activeNonce = challengeNonceRef.current;
            livenessRef.current.push(frame);
            const proof = livenessRef.current.buildProof(activeChallenge);

            const ready = frame.faceDetected && !frame.multipleFaces && frame.alignmentOk;
            if (lastUiAlignedRef.current !== (ready || proof.challengeCompleted)) {
              lastUiAlignedRef.current = ready || proof.challengeCompleted;
              setFaceAligned(ready || proof.challengeCompleted);
            }

            const nextHint = !frame.faceDetected
              ? null
              : frame.multipleFaces
                ? 'Only one person allowed'
                : frame.lightingHint ||
                  (proof.challengeCompleted ? 'Verifying live match…' : null);
            if (lastUiHintRef.current !== nextHint) {
              lastUiHintRef.current = nextHint;
              setTopHint(nextHint);
            }

            if (progressBarRef.current) {
              const pct = proof.challengeCompleted
                ? 88
                : ready
                  ? Math.min(72, 22 + proof.frameCount * 5)
                  : frame.faceDetected
                    ? 18
                    : 6;
              progressBarRef.current.style.width = `${pct}%`;
            }

            if (
              ready &&
              proof.frameCount >= 6 &&
              proof.challengeCompleted &&
              activeNonce
            ) {
              const template = frame.extractTemplate();
              if (template) {
                submittingRef.current = true;
                setStage('verifying');
                void (async () => {
                  try {
                    const res = await userApiFetch('/api/security/unlock/face', {
                      method: 'POST',
                      body: JSON.stringify({
                        nonce: activeNonce,
                        template,
                        liveness: proof,
                        partialToken,
                      }),
                    });
                    const json = (await res.json()) as {
                      unlocked?: boolean;
                      unlockToken?: string;
                      partialToken?: string;
                      requiresSecondFactor?: 'pattern' | 'face';
                      confidencePct?: number;
                      message?: string;
                      error?: string;
                    };
                    if (!res.ok) {
                      throw new Error(json.error || 'Face verification failed.');
                    }
                    stopCamera();
                    if (progressBarRef.current) progressBarRef.current.style.width = '100%';
                    setStage('success');
                    window.setTimeout(() => {
                      onVerified?.({
                        unlocked: Boolean(json.unlocked),
                        unlockToken: json.unlockToken,
                        partialToken: json.partialToken,
                        requiresSecondFactor: json.requiresSecondFactor,
                        confidencePct: json.confidencePct,
                        message: json.message,
                      });
                    }, 480);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Face not recognized.');
                    setStage('error');
                  }
                })();
                return;
              }
            }
          }

          rafRef.current = requestAnimationFrame(loop);
        };

        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Camera access denied. Please allow camera permission and retry.',
        );
        setStage('error');
      }
    };

    void boot();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [
    open,
    started,
    mode,
    partialToken,
    applyTrackingVisuals,
    askGeminiCoach,
    stopCamera,
    onRegistered,
    onVerified,
    onClose,
  ]);

  if (!open) return null;

  const activeAngle: FaceAngle = FACE_ANGLES[Math.min(angleIdx, FACE_ANGLES.length - 1)]!;

  const handleRetry = () => {
    stopCamera();
    capturesRef.current = [];
    livenessRef.current.reset();
    stableHoldRef.current = 0;
    stepPauseUntilRef.current = 0;
    submittingRef.current = false;
    lastDetectAtRef.current = 0;
    lastUiHintRef.current = null;
    lastUiAlignedRef.current = false;
    lastUiDetectedRef.current = false;
    setAngleIdx(0);
    setCapturedAngles([]);
    setShowStepTick(false);
    setErrorMsg(null);
    setStarted(false);
    window.setTimeout(() => setStarted(true), 60);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-xl p-4"
      role="dialog"
      aria-modal="true"
      aria-label="3D Biometric Face Scanner"
    >
      <div className="relative w-full max-w-[386px] rounded-[30px] border border-sky-400/35 bg-gradient-to-b from-[#080e1d] via-[#0c050d] to-[#040307] p-5 shadow-[0_0_70px_rgba(56,189,248,0.2),0_0_45px_rgba(244,63,94,0.16)] space-y-4">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                {mode === 'register' ? 'Face Lock Setup' : 'Face Unlock'}
              </h2>
              <p className="text-[10px] text-sky-200/75">
                {mode === 'register' ? 'Automatic 3D Biometric Scan' : 'Live Anti-Spoof Scan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-rose-600/70 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Consent Step before starting Registration */}
        {mode === 'register' && !started && (
          <div className="space-y-3 py-2">
            <div className="rounded-2xl border border-sky-400/25 bg-sky-950/25 p-3.5 text-[11px] leading-relaxed text-sky-100 space-y-2">
              <p className="font-semibold text-white">Biometric Privacy &amp; Consent</p>
              <p>
                We automatically scan 5 head positions to build an AES-256-GCM encrypted biometric template strictly bound to your account.
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 cursor-pointer text-[11px] text-white">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-sky-500 shrink-0"
              />
              <span>I consent to registering my encrypted face profile for Face Lock.</span>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 cursor-pointer text-[10.5px] text-rose-100/85">
              <input
                type="checkbox"
                checked={retainPhotos}
                onChange={(e) => setRetainPhotos(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-500 shrink-0"
              />
              <span>Optional: Retain encrypted registration photos (deletable anytime).</span>
            </label>

            <button
              type="button"
              disabled={!consentAccepted}
              onClick={() => setStarted(true)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-600 to-rose-600 text-xs font-bold uppercase tracking-wider text-white cursor-pointer disabled:opacity-40"
            >
              <span className="inline-flex items-center gap-1.5">
                <Camera className="h-4 w-4" />
                Start 3D Face Scan
              </span>
            </button>
          </div>
        )}

        {/* Recovery Code Reveal after First Registration */}
        {recoveryCode && (
          <div className="space-y-3 py-2 text-center">
            <SuccessTickEffect variant="unlock" size={88} label="Face Lock Ready" />
            <p className="text-[11px] text-rose-100/80">
              Save this one-time Account Recovery Code safely.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-black/60 border border-emerald-400/40 px-3 py-2.5">
              <span className="font-mono-tabular text-sm font-bold tracking-wider text-emerald-300">
                {recoveryCode}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(recoveryCode);
                  setCopiedRecovery(true);
                }}
                className="rounded-lg bg-emerald-600/30 border border-emerald-400/40 px-2 py-1 text-[10px] font-semibold text-emerald-100 cursor-pointer inline-flex items-center gap-1"
              >
                <Copy className="h-3 w-3" />
                {copiedRecovery ? 'Copied' : 'Copy'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onRegistered?.(recoveryCode);
                onClose();
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
            >
              Done &amp; Save
            </button>
          </div>
        )}

        {/* Active Automatic 3D Circular Biometric Scanner */}
        {started && !recoveryCode && (
          <div className="flex flex-col items-center space-y-4">
            {/* Automatic Next-Step Prompt directly ABOVE the camera */}
            <div className="min-h-[34px] flex items-center justify-center w-full">
              {stage === 'error' ? (
                <div className="bio-prompt-swap rounded-full border border-red-400/55 bg-red-950/65 px-4 py-1.5 text-[11px] font-semibold text-red-100">
                  {errorMsg || 'Scan interrupted'}
                </div>
              ) : stage === 'success' ? (
                <div className="bio-prompt-swap rounded-full border border-emerald-400/60 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-200">
                  {mode === 'verify' ? 'Unlocked!' : 'Profile Saved!'}
                </div>
              ) : (
                <TopPromptBadge
                  mode={mode}
                  angle={activeAngle}
                  challenge={livenessChallenge}
                  aligned={faceAligned}
                  detected={faceDetected}
                  hint={topHint}
                  stepSuccess={showStepTick}
                />
              )}
            </div>

            {/* Circular 3D Frame with Live Face-Tracking Graphics Lines */}
            <div className="relative flex h-[252px] w-[252px] items-center justify-center">
              {/* Outer 5-segment automatic progress ring (replaces bottom text chips) */}
              {mode === 'register' && (
                <svg
                  viewBox="0 0 248 248"
                  className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
                >
                  {ANGLE_ARC_SEGMENTS.map(({ angle, dashOffset }) => {
                    const done = capturedAngles.includes(angle);
                    const isCurr = !done && activeAngle === angle;
                    return (
                      <circle
                        key={angle}
                        cx="124"
                        cy="124"
                        r={RING_RADIUS}
                        fill="none"
                        stroke={
                          done ? '#10b981' : isCurr ? '#38bdf8' : 'rgba(255,255,255,0.14)'
                        }
                        strokeWidth={done ? 5 : isCurr ? 4.5 : 3}
                        strokeLinecap="round"
                        strokeDasharray={`${SEGMENT_LENGTH.toFixed(1)} ${(RING_CIRCUMFERENCE - SEGMENT_LENGTH).toFixed(1)}`}
                        strokeDashoffset={dashOffset}
                        style={{
                          transition: 'stroke 260ms ease, stroke-width 220ms ease',
                          filter: done
                            ? 'drop-shadow(0 0 8px rgba(16,185,129,0.85))'
                            : isCurr
                              ? 'drop-shadow(0 0 7px rgba(56,189,248,0.8))'
                              : undefined,
                        }}
                      />
                    );
                  })}
                </svg>
              )}

              {/* Subtle spinning ambient biometric ring */}
              <svg
                viewBox="0 0 248 248"
                className="pointer-events-none absolute inset-1 h-[244px] w-[244px] bio-ring-spin-rev opacity-75"
              >
                <circle
                  cx="124"
                  cy="124"
                  r="101"
                  fill="none"
                  stroke={
                    stage === 'success' || showStepTick
                      ? '#10b981'
                      : stage === 'error'
                        ? '#ef4444'
                        : '#f43f5e'
                  }
                  strokeWidth="1.5"
                  strokeDasharray="18 28 6 24"
                  strokeOpacity="0.65"
                />
              </svg>

              {/* Glowing Directional Guidance Arcs on the Active Side */}
              {stage === 'scanning' && mode === 'register' && !showStepTick && (
                <svg
                  viewBox="0 0 248 248"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {activeAngle === 'left' && (
                    <path
                      d="M 28 96 L 14 124 L 28 152"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-pulse"
                      style={{ filter: 'drop-shadow(0 0 8px #38bdf8)' }}
                    />
                  )}
                  {activeAngle === 'right' && (
                    <path
                      d="M 220 96 L 234 124 L 220 152"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-pulse"
                      style={{ filter: 'drop-shadow(0 0 8px #38bdf8)' }}
                    />
                  )}
                  {activeAngle === 'up' && (
                    <path
                      d="M 96 28 L 124 14 L 152 28"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-pulse"
                      style={{ filter: 'drop-shadow(0 0 8px #38bdf8)' }}
                    />
                  )}
                  {activeAngle === 'down' && (
                    <path
                      d="M 96 220 L 124 234 L 152 220"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-pulse"
                      style={{ filter: 'drop-shadow(0 0 8px #38bdf8)' }}
                    />
                  )}
                </svg>
              )}

              {/* Circular Camera Viewport */}
              <div
                className={`relative h-[200px] w-[200px] rounded-full overflow-hidden border-2 transition-all duration-300 ${
                  stage === 'success' || showStepTick
                    ? 'border-emerald-400 shadow-[0_0_46px_rgba(16,185,129,0.75)]'
                    : stage === 'error'
                      ? 'border-red-500 shadow-[0_0_42px_rgba(239,68,68,0.68)] bio-error-shake'
                      : faceAligned
                        ? 'border-emerald-400/85 shadow-[0_0_32px_rgba(16,185,129,0.45)]'
                        : 'border-sky-400/75 bio-frame-dual-glow'
                }`}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover -scale-x-100 will-change-transform"
                />

                {/* Real-time 60fps Face-Tracking SVG Graphic Lines (moved left/right/up/down via direct DOM ref!) */}
                <svg
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {/* Dynamic Crosshair Guide Rails tracking face center */}
                  <line
                    ref={horizontalRailRef}
                    x1="8"
                    y1="100"
                    x2="192"
                    y2="100"
                    stroke={faceAligned ? '#34d399' : '#38bdf8'}
                    strokeWidth="0.9"
                    strokeOpacity="0.45"
                    strokeDasharray="4 6"
                  />
                  <line
                    ref={verticalRailRef}
                    x1="100"
                    y1="8"
                    x2="100"
                    y2="192"
                    stroke={faceAligned ? '#34d399' : '#f43f5e'}
                    strokeWidth="0.9"
                    strokeOpacity="0.45"
                    strokeDasharray="4 6"
                  />

                  {/* Moving glowing meridian arc underneath chin/jaw */}
                  <path
                    ref={dynamicArcRef}
                    d="M 58 144 Q 100 158 142 144"
                    fill="none"
                    stroke={faceAligned ? '#34d399' : '#38bdf8'}
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeOpacity="0.82"
                    style={{ filter: 'drop-shadow(0 0 5px #38bdf8)' }}
                  />

                  {/* GPU-accelerated Oval + Targeting Brackets group following face left/right/up/down */}
                  <g
                    ref={trackingGroupRef}
                    style={{ transformOrigin: '100px 100px', willChange: 'transform' }}
                  >
                    <ellipse
                      cx="100"
                      cy="98"
                      rx="52"
                      ry="66"
                      fill="none"
                      stroke={faceAligned ? '#34d399' : '#38bdf8'}
                      strokeWidth="1.8"
                      strokeDasharray={faceAligned ? 'none' : '8 6'}
                      strokeOpacity="0.88"
                    />
                    {/* Futuristic Corner Arcs */}
                    <path
                      d="M 46 60 Q 48 36 74 30"
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 154 60 Q 152 36 126 30"
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 46 136 Q 48 160 74 166"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 154 136 Q 152 160 126 166"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    {/* Side horizontal sensor ticks moving with face */}
                    <line x1="34" y1="98" x2="48" y2="98" stroke="#38bdf8" strokeWidth="2" />
                    <line x1="152" y1="98" x2="166" y2="98" stroke="#38bdf8" strokeWidth="2" />
                    <line x1="100" y1="20" x2="100" y2="33" stroke="#f43f5e" strokeWidth="2" />
                    <line x1="100" y1="163" x2="100" y2="176" stroke="#f43f5e" strokeWidth="2" />
                  </g>

                  {/* Tiny live tracking lock dot */}
                  <circle
                    ref={faceGlowDotRef}
                    cx="100"
                    cy="100"
                    r="2.4"
                    fill={faceAligned ? '#34d399' : '#38bdf8'}
                    fillOpacity="0.85"
                    style={{ filter: 'drop-shadow(0 0 6px #38bdf8)' }}
                  />
                </svg>

                {/* Sweeping Blue/Red Biometric Laser */}
                {stage === 'scanning' && !showStepTick && (
                  <div
                    aria-hidden="true"
                    className="bio-scan-beam pointer-events-none absolute inset-x-0 h-[2.5px]"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent 0%, #38bdf8 30%, #ffffff 50%, #f43f5e 70%, transparent 100%)',
                      boxShadow: '0 0 14px #38bdf8, 0 0 22px #f43f5e',
                    }}
                  />
                )}

                {stage === 'loading' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/65">
                    <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
                  </div>
                )}

                {stage === 'verifying' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                    <Loader2 className="h-9 w-9 animate-spin text-emerald-400" />
                  </div>
                )}

                {/* Per-Step Animated Glowing Tick Effect */}
                {showStepTick && stage === 'scanning' && (
                  <div
                    key={stepTickKey}
                    className="bio-unlock-overlay absolute inset-0 flex items-center justify-center bg-emerald-950/55"
                  >
                    <SuccessTickEffect variant="step" size={92} />
                  </div>
                )}

                {/* Final Completion / Unlock Celebratory Tick Burst Effect */}
                {stage === 'success' && (
                  <div className="bio-unlock-overlay absolute inset-0 flex items-center justify-center bg-emerald-950/65">
                    <SuccessTickEffect
                      variant="unlock"
                      size={112}
                      label={mode === 'verify' ? 'Unlocked' : 'Saved'}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Clean Minimal Progress Bar ONLY (no bottom FRONT/LEFT/RIGHT/BACK text!) */}
            <div className="w-full px-2">
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  ref={progressBarRef}
                  className="h-full rounded-full transition-[width] duration-200 ease-out"
                  style={{
                    width: stage === 'success' ? '100%' : '4%',
                    background:
                      stage === 'error'
                        ? '#ef4444'
                        : 'linear-gradient(90deg, #38bdf8, #a855f7, #10b981)',
                  }}
                />
              </div>
            </div>

            {geminiTip && !errorMsg && stage === 'scanning' && (
              <div className="w-full rounded-xl bg-indigo-950/45 border border-indigo-400/30 px-3 py-1.5 flex items-start gap-1.5 text-[10.5px] text-indigo-100">
                <Sparkles className="h-3.5 w-3.5 text-sky-300 shrink-0 mt-0.5" />
                <span>{geminiTip}</span>
              </div>
            )}

            {stage === 'error' && (
              <button
                type="button"
                onClick={handleRetry}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-rose-600 text-xs font-semibold text-white cursor-pointer"
              >
                Retry Scan
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
