import { FilesetResolver, FaceLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  l2Normalize,
  type BiometricTemplateData,
  type FaceAngle,
  type LivenessChallengeType,
  type LivenessProofPayload,
} from './biometric-match.ts';

let cachedLandmarker: FaceLandmarker | null = null;
let loadPromise: Promise<FaceLandmarker> | null = null;

// Reusable singleton offscreen canvases (prevents per-frame GC stalls / browser hang)
let lightingCanvas: HTMLCanvasElement | null = null;
let lightingCtx: CanvasRenderingContext2D | null = null;
let appearanceCanvas: HTMLCanvasElement | null = null;
let appearanceCtx: CanvasRenderingContext2D | null = null;
let snapshotCanvas: HTMLCanvasElement | null = null;
let snapshotCtx: CanvasRenderingContext2D | null = null;

let lastLightingAt = 0;
let cachedLighting = { brightness: 120, glareRatio: 0, sharpness: 25 };

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (cachedLandmarker) return cachedLandmarker;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    try {
      cachedLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    } catch {
      cachedLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    }
    return cachedLandmarker;
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

export interface FaceFrameAnalysis {
  faceDetected: boolean;
  multipleFaces: boolean;
  yawDeg: number; // negative = head turned left (user's left), positive = right
  pitchDeg: number; // negative = looking down, positive = looking up
  rollDeg: number;
  blinkScore: number; // 0..1 average eye blink blendshape
  centerX: number; // 0..1
  centerY: number; // 0..1
  boxWidth: number; // 0..1
  boxHeight: number; // 0..1
  qualityScore: number; // 0..100
  brightness: number; // 0..255
  glareRatio: number; // 0..1
  depthRange: number; // Z-depth spread for 3D parallax check
  lightingHint: string | null;
  alignmentOk: boolean;
  poseMatches: (angle: FaceAngle) => boolean;
  landmarks: NormalizedLandmark[] | null;
  extractTemplate: () => BiometricTemplateData | null;
  captureSnapshot: (maxDim?: number, quality?: number) => string | null;
}

function matrixToEulerDeg(data: Float32Array | number[]): {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  // MediaPipe 4x4 column-major rotation matrix
  const r00 = data[0] ?? 1;
  const r10 = data[1] ?? 0;
  const r20 = data[2] ?? 0;
  const r21 = data[6] ?? 0;
  const r22 = data[10] ?? 1;

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-6;
  let pitchRad: number;
  let yawRad: number;
  let rollRad: number;
  if (!singular) {
    pitchRad = Math.atan2(r21, r22);
    yawRad = Math.atan2(-r20, sy);
    rollRad = Math.atan2(r10, r00);
  } else {
    pitchRad = Math.atan2(-(data[9] ?? 0), data[5] ?? 1);
    yawRad = Math.atan2(-r20, sy);
    rollRad = 0;
  }

  const radToDeg = 180 / Math.PI;
  // Invert pitch sign so positive = looking up, negative = looking down
  return {
    yawDeg: Number((yawRad * radToDeg).toFixed(2)),
    pitchDeg: Number((-pitchRad * radToDeg).toFixed(2)),
    rollDeg: Number((rollRad * radToDeg).toFixed(2)),
  };
}

function dist3D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Key anatomical bone-structure landmark pairs normalized by inter-ocular distance
const GEO_PAIRS: Array<[number, number]> = [
  [33, 133], [362, 263], [33, 263], [133, 362], // Eye widths & spacing
  [10, 152], [10, 1], [1, 152], [168, 1], [168, 152], // Vertical face thirds
  [234, 454], [93, 323], [132, 361], [58, 288], [172, 397], // Cheek & jaw widths
  [129, 358], [48, 278], [4, 19], [4, 168], [2, 164], // Nose proportions
  [61, 291], [0, 17], [13, 14], [61, 152], [291, 152], // Mouth proportions
  [70, 63], [63, 105], [105, 66], [300, 293], [293, 334], [334, 296], // Brow shapes
  [70, 33], [300, 263], [105, 159], [334, 386], // Brow-to-eye height
  [159, 145], [386, 374], [33, 61], [263, 291], // Eye height & eye-to-mouth
  [1, 61], [1, 291], [1, 234], [1, 454], [1, 172], [1, 397], // Nose tip to face anchors
  [168, 234], [168, 454], [10, 234], [10, 454], [152, 234], [152, 454], // Cranial frame
  [127, 356], [50, 280], [205, 425], [136, 365], [149, 378], [148, 377], // Cheekbone & chin contour
];

function computeGeoVector(lm: NormalizedLandmark[]): number[] {
  const leftEye = lm[33];
  const rightEye = lm[263];
  if (!leftEye || !rightEye) return [];
  const scale = Math.max(1e-5, dist3D(leftEye, rightEye));

  const features: number[] = [];
  for (const [i, j] of GEO_PAIRS) {
    const a = lm[i];
    const b = lm[j];
    if (!a || !b) {
      features.push(0);
      continue;
    }
    features.push(dist3D(a, b) / scale);
  }

  // Add subtle signed Z-depth ratios relative to nose bridge (landmark 168)
  const bridge = lm[168];
  const depthAnchors = [1, 10, 152, 234, 454, 61, 291, 133, 362];
  for (const idx of depthAnchors) {
    const p = lm[idx];
    features.push(p && bridge ? ((p.z ?? 0) - (bridge.z ?? 0)) / scale : 0);
  }

  return l2Normalize(features);
}

function computeAppearanceVector(
  video: HTMLVideoElement,
  box: { minX: number; minY: number; maxX: number; maxY: number },
): number[] {
  const size = 32;
  if (!appearanceCanvas) {
    appearanceCanvas = document.createElement('canvas');
    appearanceCanvas.width = size;
    appearanceCanvas.height = size;
    appearanceCtx = appearanceCanvas.getContext('2d', { willReadFrequently: true });
  }
  const ctx = appearanceCtx;
  if (!ctx) return [];

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const sx = Math.max(0, Math.floor(box.minX * vw));
  const sy = Math.max(0, Math.floor(box.minY * vh));
  const sw = Math.max(8, Math.floor((box.maxX - box.minX) * vw));
  const sh = Math.max(8, Math.floor((box.maxY - box.minY) * vh));

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  // Luminance grayscale + z-score normalization (makes vector resilient to lighting changes)
  const gray = new Float32Array(size * size);
  let mean = 0;
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4] ?? 0;
    const g = data[i * 4 + 1] ?? 0;
    const b = data[i * 4 + 2] ?? 0;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = l;
    mean += l;
  }
  mean /= size * size;
  let variance = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - mean;
    variance += d * d;
  }
  const std = Math.max(1e-3, Math.sqrt(variance / gray.length));
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (gray[i] - mean) / std;
  }

  // 4x4 grid cells x 4 features (mean intensity, horiz gradient, vert gradient, contrast) = 64-D
  const vec: number[] = [];
  const cellSize = size / 4;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      let sum = 0;
      let sumAbsDx = 0;
      let sumAbsDy = 0;
      let sumSq = 0;
      let count = 0;
      for (let y = gy * cellSize; y < (gy + 1) * cellSize; y++) {
        for (let x = gx * cellSize; x < (gx + 1) * cellSize; x++) {
          const idx = y * size + x;
          const v = gray[idx] ?? 0;
          sum += v;
          sumSq += v * v;
          const vx = x + 1 < size ? (gray[idx + 1] ?? v) : v;
          const vy = y + 1 < size ? (gray[idx + size] ?? v) : v;
          sumAbsDx += Math.abs(vx - v);
          sumAbsDy += Math.abs(vy - v);
          count++;
        }
      }
      const cMean = sum / count;
      const cContrast = Math.sqrt(Math.max(0, sumSq / count - cMean * cMean));
      vec.push(cMean, sumAbsDx / count, sumAbsDy / count, cContrast);
    }
  }
  return l2Normalize(vec);
}

function measureLightingAndGlare(
  video: HTMLVideoElement,
  box: { minX: number; minY: number; maxX: number; maxY: number },
  timestampMs: number,
): { brightness: number; glareRatio: number; sharpness: number } {
  // Throttle expensive GPU->CPU readback to ~2.6 Hz to eliminate frame hangs
  if (timestampMs - lastLightingAt < 380) {
    return cachedLighting;
  }
  lastLightingAt = timestampMs;

  const size = 24;
  if (!lightingCanvas) {
    lightingCanvas = document.createElement('canvas');
    lightingCanvas.width = size;
    lightingCanvas.height = size;
    lightingCtx = lightingCanvas.getContext('2d', { willReadFrequently: true });
  }
  const ctx = lightingCtx;
  if (!ctx) return cachedLighting;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const sx = Math.max(0, Math.floor(box.minX * vw));
  const sy = Math.max(0, Math.floor(box.minY * vh));
  const sw = Math.max(8, Math.floor((box.maxX - box.minX) * vw));
  const sh = Math.max(8, Math.floor((box.maxY - box.minY) * vh));

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  let brightSum = 0;
  let glareCount = 0;
  const gray = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4] ?? 0;
    const g = data[i * 4 + 1] ?? 0;
    const b = data[i * 4 + 2] ?? 0;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = l;
    brightSum += l;
    if (l > 246) glareCount++;
  }

  let edgeSum = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const lap =
        Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - size] - gray[i + size]);
      edgeSum += lap;
    }
  }

  const total = size * size;
  cachedLighting = {
    brightness: brightSum / total,
    glareRatio: glareCount / total,
    sharpness: edgeSum / ((size - 2) * (size - 2)),
  };
  return cachedLighting;
}

export function analyzeVideoFrame(
  landmarker: FaceLandmarker,
  video: HTMLVideoElement,
  timestampMs: number,
): FaceFrameAnalysis {
  const empty: FaceFrameAnalysis = {
    faceDetected: false,
    multipleFaces: false,
    yawDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    blinkScore: 0,
    centerX: 0.5,
    centerY: 0.5,
    boxWidth: 0,
    boxHeight: 0,
    qualityScore: 0,
    brightness: 0,
    glareRatio: 0,
    depthRange: 0,
    lightingHint: 'Position your face inside the glowing frame.',
    alignmentOk: false,
    poseMatches: () => false,
    landmarks: null,
    extractTemplate: () => null,
    captureSnapshot: () => null,
  };

  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return empty;

  const result = landmarker.detectForVideo(video, timestampMs);
  if (!result.faceLandmarks || result.faceLandmarks.length === 0) return empty;
  if (result.faceLandmarks.length > 1) {
    return {
      ...empty,
      faceDetected: true,
      multipleFaces: true,
      lightingHint: 'Only one face should be visible in the camera.',
    };
  }

  const lm = result.faceLandmarks[0]!;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  let minZ = 10;
  let maxZ = -10;
  for (const p of lm) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    const z = p.z ?? 0;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const boxWidth = maxX - minX;
  const boxHeight = maxY - minY;
  const depthRange = Math.max(0, maxZ - minZ);

  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  const pose = matrix ? matrixToEulerDeg(matrix) : { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };

  let blinkLeft = 0;
  let blinkRight = 0;
  const shapes = result.faceBlendshapes?.[0]?.categories;
  if (shapes) {
    for (const c of shapes) {
      if (c.categoryName === 'eyeBlinkLeft') blinkLeft = c.score;
      if (c.categoryName === 'eyeBlinkRight') blinkRight = c.score;
    }
  }
  const blinkScore = (blinkLeft + blinkRight) / 2;

  const { brightness, glareRatio, sharpness } = measureLightingAndGlare(
    video,
    { minX, minY, maxX, maxY },
    timestampMs,
  );

  const centeredOk =
    centerX >= 0.22 && centerX <= 0.78 && centerY >= 0.16 && centerY <= 0.84;
  const sizeOk = boxWidth >= 0.16 && boxHeight >= 0.2 && boxWidth <= 0.9;
  const brightnessOk = brightness >= 38 && brightness <= 236;
  const glareOk = glareRatio < 0.3;

  let qualityScore = 40;
  if (centeredOk) qualityScore += 20;
  if (sizeOk) qualityScore += 20;
  if (brightnessOk) qualityScore += 10;
  if (glareOk) qualityScore += 5;
  if (sharpness > 8) qualityScore += 5;
  qualityScore = Math.max(0, Math.min(100, Math.round(qualityScore)));

  let lightingHint: string | null = null;
  if (brightness < 38) lightingHint = 'Move closer to brighter light';
  else if (brightness > 236) lightingHint = 'Reduce bright backlight';
  else if (!sizeOk) lightingHint = boxWidth < 0.16 ? 'Move slightly closer' : 'Move slightly back';
  else if (!centeredOk) lightingHint = 'Center your face inside the ring';
  else if (!glareOk) lightingHint = 'Tilt gently away from glare';

  const alignmentOk = centeredOk && sizeOk && brightnessOk && glareOk;

  // Responsive head pose thresholds for smooth automatic capture
  const poseMatches = (angle: FaceAngle): boolean => {
    switch (angle) {
      case 'front':
        return Math.abs(pose.yawDeg) <= 14 && Math.abs(pose.pitchDeg) <= 13;
      case 'left':
        return pose.yawDeg <= -11;
      case 'right':
        return pose.yawDeg >= 11;
      case 'up':
        return pose.pitchDeg >= 8 && Math.abs(pose.yawDeg) <= 26;
      case 'down':
        return pose.pitchDeg <= -7 && Math.abs(pose.yawDeg) <= 26;
      default:
        return false;
    }
  };

  const extractTemplate = (): BiometricTemplateData | null => {
    const geoVector = computeGeoVector(lm);
    const appearanceVector = computeAppearanceVector(video, { minX, minY, maxX, maxY });
    if (geoVector.length === 0 || appearanceVector.length === 0) return null;
    const embedding = l2Normalize([...geoVector, ...appearanceVector]);
    return { embedding, geoVector, appearanceVector };
  };

  const captureSnapshot = (maxDim = 360, quality = 0.7): string | null => {
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    if (!snapshotCanvas) {
      snapshotCanvas = document.createElement('canvas');
      snapshotCtx = snapshotCanvas.getContext('2d');
    }
    if (!snapshotCtx) return null;
    if (snapshotCanvas.width !== w) snapshotCanvas.width = w;
    if (snapshotCanvas.height !== h) snapshotCanvas.height = h;
    snapshotCtx.drawImage(video, 0, 0, w, h);
    return snapshotCanvas.toDataURL('image/jpeg', quality);
  };

  return {
    faceDetected: true,
    multipleFaces: false,
    yawDeg: pose.yawDeg,
    pitchDeg: pose.pitchDeg,
    rollDeg: pose.rollDeg,
    blinkScore,
    centerX,
    centerY,
    boxWidth,
    boxHeight,
    qualityScore,
    brightness,
    glareRatio,
    depthRange,
    lightingHint,
    alignmentOk,
    poseMatches,
    landmarks: lm,
    extractTemplate,
    captureSnapshot,
  };
}

export class LivenessTracker {
  private samples: Array<{
    yawDeg: number;
    pitchDeg: number;
    blinkScore: number;
    centerX: number;
    centerY: number;
    depthRange: number;
    glareRatio: number;
  }> = [];

  reset() {
    this.samples = [];
  }

  push(frame: FaceFrameAnalysis) {
    if (!frame.faceDetected || frame.multipleFaces) return;
    this.samples.push({
      yawDeg: frame.yawDeg,
      pitchDeg: frame.pitchDeg,
      blinkScore: frame.blinkScore,
      centerX: frame.centerX,
      centerY: frame.centerY,
      depthRange: frame.depthRange,
      glareRatio: frame.glareRatio,
    });
    if (this.samples.length > 90) {
      this.samples.shift();
    }
  }

  buildProof(challenge: LivenessChallengeType): LivenessProofPayload {
    const n = this.samples.length;
    if (n === 0) {
      return {
        challenge,
        challengeCompleted: false,
        frameCount: 0,
        motionVariance: 0,
        depthParallaxRatio: 0,
        blinkDelta: 0,
        yawDeltaDeg: 0,
        pitchDeltaDeg: 0,
        glareSpikeRatio: 1,
        spoofRiskScore: 1,
      };
    }

    let minYaw = Infinity, maxYaw = -Infinity;
    let minPitch = Infinity, maxPitch = -Infinity;
    let minBlink = Infinity, maxBlink = -Infinity;
    let maxGlare = 0;
    let sumCx = 0, sumCy = 0, sumDepth = 0;

    for (const s of this.samples) {
      if (s.yawDeg < minYaw) minYaw = s.yawDeg;
      if (s.yawDeg > maxYaw) maxYaw = s.yawDeg;
      if (s.pitchDeg < minPitch) minPitch = s.pitchDeg;
      if (s.pitchDeg > maxPitch) maxPitch = s.pitchDeg;
      if (s.blinkScore < minBlink) minBlink = s.blinkScore;
      if (s.blinkScore > maxBlink) maxBlink = s.blinkScore;
      if (s.glareRatio > maxGlare) maxGlare = s.glareRatio;
      sumCx += s.centerX;
      sumCy += s.centerY;
      sumDepth += s.depthRange;
    }

    const meanCx = sumCx / n;
    const meanCy = sumCy / n;
    const meanDepth = sumDepth / n;
    let motionSum = 0;
    let depthVar = 0;
    for (const s of this.samples) {
      motionSum += (s.centerX - meanCx) ** 2 + (s.centerY - meanCy) ** 2;
      depthVar += (s.depthRange - meanDepth) ** 2;
    }

    const motionVariance = motionSum / n + (maxYaw - minYaw) * 0.0005 + (maxPitch - minPitch) * 0.0005;
    const depthParallaxRatio = Math.sqrt(depthVar / n) + meanDepth * 0.05;
    const blinkDelta = Math.max(0, maxBlink - minBlink);
    const yawDeltaDeg = maxYaw - minYaw;
    const pitchDeltaDeg = maxPitch - minPitch;

    let challengeCompleted = false;
    switch (challenge) {
      case 'blink':
        challengeCompleted = blinkDelta >= 0.18;
        break;
      case 'turn_left':
      case 'turn_right':
        challengeCompleted = yawDeltaDeg >= 9;
        break;
      case 'tilt_up':
      case 'tilt_down':
        challengeCompleted = pitchDeltaDeg >= 6;
        break;
    }

    // Combined spoof risk heuristic (0 = genuine live, 1 = likely spoof)
    let spoofRisk = 0.08;
    if (motionVariance < 0.0005) spoofRisk += 0.45;
    if (depthParallaxRatio < 0.004) spoofRisk += 0.35;
    if (maxGlare > 0.25) spoofRisk += 0.28;
    if (!challengeCompleted) spoofRisk += 0.4;
    spoofRisk = Math.max(0, Math.min(1, spoofRisk));

    return {
      challenge,
      challengeCompleted,
      frameCount: n,
      motionVariance: Number(motionVariance.toFixed(6)),
      depthParallaxRatio: Number(depthParallaxRatio.toFixed(6)),
      blinkDelta: Number(blinkDelta.toFixed(4)),
      yawDeltaDeg: Number(yawDeltaDeg.toFixed(2)),
      pitchDeltaDeg: Number(pitchDeltaDeg.toFixed(2)),
      glareSpikeRatio: Number(maxGlare.toFixed(4)),
      spoofRiskScore: Number(spoofRisk.toFixed(4)),
    };
  }
}
