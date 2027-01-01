export type FaceAngle = 'front' | 'left' | 'right' | 'up' | 'down';
export type FaceSensitivity = 'low' | 'medium' | 'high';
export type LivenessChallengeType =
  | 'blink'
  | 'turn_left'
  | 'turn_right'
  | 'tilt_up'
  | 'tilt_down';

export const FACE_ANGLES: FaceAngle[] = ['front', 'left', 'right', 'up', 'down'];

export const FACE_ANGLE_META: Record<
  FaceAngle,
  { label: string; instruction: string; shortHint: string }
> = {
  front: {
    label: 'Front View',
    instruction: 'Look straight at the camera.',
    shortHint: 'Center your face inside the ring',
  },
  left: {
    label: 'Left Side',
    instruction: 'Slowly turn your face to the left.',
    shortHint: 'Keep eyes visible while turning left',
  },
  right: {
    label: 'Right Side',
    instruction: 'Slowly turn your face to the right.',
    shortHint: 'Keep eyes visible while turning right',
  },
  up: {
    label: 'Slightly Up',
    instruction: 'Look slightly upward.',
    shortHint: 'Lift your chin gently',
  },
  down: {
    label: 'Slightly Down',
    instruction: 'Look slightly downward.',
    shortHint: 'Lower your chin gently',
  },
};

export const LIVENESS_CHALLENGE_LABELS: Record<LivenessChallengeType, string> = {
  blink: 'Blink both eyes naturally once',
  turn_left: 'Slowly turn your head slightly left',
  turn_right: 'Slowly turn your head slightly right',
  tilt_up: 'Tilt your head slightly upward',
  tilt_down: 'Tilt your head slightly downward',
};

export interface BiometricTemplateData {
  embedding: number[]; // Normalized 128-D..256-D combined geometric + appearance descriptor
  geoVector: number[]; // 3D landmark ratio sub-vector (lighting invariant)
  appearanceVector: number[]; // Luminance-normalized facial patch gradient/histogram vector
}

export interface LivenessProofPayload {
  challenge: LivenessChallengeType;
  challengeCompleted: boolean;
  frameCount: number;
  motionVariance: number;
  depthParallaxRatio: number;
  blinkDelta: number;
  yawDeltaDeg: number;
  pitchDeltaDeg: number;
  glareSpikeRatio: number;
  spoofRiskScore: number; // 0..1 (lower = more likely genuine live face)
}

export interface BiometricMatchResult {
  matched: boolean;
  confidencePct: number;
  bestAngle: FaceAngle | null;
  bestCosine: number;
  bestGeoCosine: number;
  bestAppearanceCosine: number;
  bestEuclidean: number;
  reason: string;
}

export interface SensitivityThresholds {
  combinedMin: number;
  geoMin: number;
  maxEuclidean: number;
  maxSpoofRisk: number;
}

export function getThresholdsForSensitivity(sensitivity: FaceSensitivity): SensitivityThresholds {
  switch (sensitivity) {
    case 'high':
      return { combinedMin: 0.90, geoMin: 0.92, maxEuclidean: 0.45, maxSpoofRisk: 0.38 };
    case 'low':
      return { combinedMin: 0.80, geoMin: 0.85, maxEuclidean: 0.63, maxSpoofRisk: 0.55 };
    case 'medium':
    default:
      return { combinedMin: 0.85, geoMin: 0.89, maxEuclidean: 0.54, maxSpoofRisk: 0.46 };
  }
}

export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm < 1e-8) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return -1;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!Number.isFinite(denom) || denom < 1e-8) return -1;
  return dot / denom;
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 999;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function isValidNumericVector(arr: unknown, minLen: number, maxLen: number): arr is number[] {
  if (!Array.isArray(arr) || arr.length < minLen || arr.length > maxLen) return false;
  for (let i = 0; i < arr.length; i++) {
    if (typeof arr[i] !== 'number' || !Number.isFinite(arr[i])) return false;
  }
  return true;
}

export function verifyLivenessProof(
  proof: LivenessProofPayload,
  expectedChallenge: LivenessChallengeType,
  sensitivity: FaceSensitivity,
): { ok: boolean; reason: string } {
  const thresholds = getThresholdsForSensitivity(sensitivity);

  if (proof.challenge !== expectedChallenge) {
    return { ok: false, reason: 'Challenge mismatch detected. Please retry the live scan.' };
  }
  if (!proof.challengeCompleted) {
    return { ok: false, reason: 'Liveness action was not completed. Please follow the on-screen cue.' };
  }
  if (proof.frameCount < 5) {
    return { ok: false, reason: 'Insufficient live video frames. Hold steady inside the frame.' };
  }
  if (proof.motionVariance < 0.0004) {
    return { ok: false, reason: 'Static image detected. Use your live face instead of a photo.' };
  }
  if (proof.depthParallaxRatio < 0.0025) {
    return { ok: false, reason: 'Flat 2D surface detected. Screen/photo spoofing blocked.' };
  }
  if (proof.glareSpikeRatio > 0.34) {
    return { ok: false, reason: 'Excessive screen glare detected. Remove bright reflections and retry.' };
  }
  if (proof.spoofRiskScore > thresholds.maxSpoofRisk) {
    return { ok: false, reason: 'Liveness check flagged possible photo or video spoof.' };
  }

  // Verify the actual numeric motion delta corresponds to the requested challenge
  switch (expectedChallenge) {
    case 'blink':
      if (proof.blinkDelta < 0.16) {
        return { ok: false, reason: 'Natural blink not detected. Please blink clearly once.' };
      }
      break;
    case 'turn_left':
    case 'turn_right':
      if (Math.abs(proof.yawDeltaDeg) < 7) {
        return { ok: false, reason: 'Head turn not detected. Slowly turn your head as requested.' };
      }
      break;
    case 'tilt_up':
    case 'tilt_down':
      if (Math.abs(proof.pitchDeltaDeg) < 5) {
        return { ok: false, reason: 'Head tilt not detected. Slowly tilt your head as requested.' };
      }
      break;
  }

  return { ok: true, reason: 'Live face verified.' };
}

export function matchFaceEmbeddingAgainstProfile(
  live: BiometricTemplateData,
  storedTemplates: Array<{ angle: FaceAngle; data: BiometricTemplateData }>,
  sensitivity: FaceSensitivity,
): BiometricMatchResult {
  if (storedTemplates.length === 0) {
    return {
      matched: false,
      confidencePct: 0,
      bestAngle: null,
      bestCosine: -1,
      bestGeoCosine: -1,
      bestAppearanceCosine: -1,
      bestEuclidean: 999,
      reason: 'No registered face biometric profile found for this account.',
    };
  }

  const thresholds = getThresholdsForSensitivity(sensitivity);
  const liveEmb = l2Normalize(live.embedding);
  const liveGeo = l2Normalize(live.geoVector);
  const liveApp = l2Normalize(live.appearanceVector);

  let bestAngle: FaceAngle | null = null;
  let bestCombined = -1;
  let bestGeo = -1;
  let bestApp = -1;
  let bestDist = 999;

  for (const item of storedTemplates) {
    const sEmb = l2Normalize(item.data.embedding);
    const sGeo = l2Normalize(item.data.geoVector);
    const sApp = l2Normalize(item.data.appearanceVector);

    if (sEmb.length !== liveEmb.length || sGeo.length !== liveGeo.length) continue;

    const fullCos = cosineSimilarity(liveEmb, sEmb);
    const geoCos = cosineSimilarity(liveGeo, sGeo);
    const appCos =
      sApp.length === liveApp.length && liveApp.length > 0
        ? cosineSimilarity(liveApp, sApp)
        : fullCos;
    const dist = euclideanDistance(liveEmb, sEmb);

    // Weight geometry higher than appearance so lighting & minor expressions tolerate well
    // while distinct bone structures are strictly rejected
    const combined = geoCos * 0.58 + appCos * 0.27 + fullCos * 0.15;

    if (combined > bestCombined) {
      bestCombined = combined;
      bestGeo = geoCos;
      bestApp = appCos;
      bestDist = dist;
      bestAngle = item.angle;
    }
  }

  // Front profile must also stay reasonably close to guard against single-angle edge false accepts
  const frontItem = storedTemplates.find((t) => t.angle === 'front');
  const frontGeoOk = frontItem
    ? cosineSimilarity(liveGeo, l2Normalize(frontItem.data.geoVector)) >= thresholds.geoMin - 0.04
    : true;

  const matched =
    bestCombined >= thresholds.combinedMin &&
    bestGeo >= thresholds.geoMin &&
    bestDist <= thresholds.maxEuclidean &&
    frontGeoOk;

  // Map similarity [-1..1] cleanly to user-friendly percentage [0..99]
  const rawPct = Math.round(Math.max(0, Math.min(1, (bestCombined - 0.45) / 0.52)) * 99);

  return {
    matched,
    confidencePct: rawPct,
    bestAngle,
    bestCosine: Number(bestCombined.toFixed(4)),
    bestGeoCosine: Number(bestGeo.toFixed(4)),
    bestAppearanceCosine: Number(bestApp.toFixed(4)),
    bestEuclidean: Number(bestDist.toFixed(4)),
    reason: matched
      ? `Face verified against your registered ${bestAngle ?? 'front'} biometric profile.`
      : 'Face did not match the registered account profile. Please try again in clear lighting.',
  };
}

/** Progressive lockout delay calculation (in seconds) */
export function computeLockoutSeconds(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  if (failedAttempts === 5) return 30;
  if (failedAttempts === 6) return 60;
  if (failedAttempts === 7) return 180;
  if (failedAttempts === 8) return 300;
  return 900; // Max 15 min temporary lockout — never permanently locks out!
}
