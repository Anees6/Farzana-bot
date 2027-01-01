import lionImg from '../assets/images/animal_lion_1798116866374.jpg';
import elephantImg from '../assets/images/animal_elephant_1798116866899.jpg';
import parrotImg from '../assets/images/animal_parrot_1798116866789.jpg';
import dogImg from '../assets/images/animal_dog_1798116867750.jpg';
import catImg from '../assets/images/animal_cat_1798116867687.jpg';
import cowImg from '../assets/images/animal_cow_1798116867825.jpg';

export interface AnimalVisualTheme {
  accent: string;
  secondary: string;
  glow: string;
  cardBg: string;
  shellBg: string;
  beamGradient: string;
  borderColor: string;
  textMuted: string;
  eqGradient: string;
}

const LOCAL_ANIMAL_IMAGES: Record<string, string> = {
  lion: lionImg,
  elephant: elephantImg,
  parrot: parrotImg,
  dog: dogImg,
  cat: catImg,
  cow: cowImg,
};

export function getLocalAnimalImage(animalKey: string): string | null {
  return LOCAL_ANIMAL_IMAGES[animalKey.toLowerCase()] ?? null;
}

const ANIMAL_THEMES: Record<string, AnimalVisualTheme> = {
  lion: {
    accent: '#f59e0b',
    secondary: '#d97706',
    glow: 'rgba(245, 158, 11, 0.65)',
    cardBg: 'linear-gradient(155deg, rgba(42, 23, 3, 0.94) 0%, rgba(15, 8, 1, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 20%, rgba(217, 119, 6, 0.34) 0%, transparent 52%), radial-gradient(circle at 12% 84%, rgba(180, 83, 9, 0.25) 0%, transparent 45%), linear-gradient(180deg, #1a0f02 0%, #090501 52%, #140b02 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fde68a 26%, #f59e0b 52%, #92400e 76%, transparent 100%)',
    borderColor: 'rgba(251, 191, 36, 0.5)',
    textMuted: '#fde68a',
    eqGradient: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 60%, #92400e 100%)',
  },
  elephant: {
    accent: '#cbd5e1',
    secondary: '#94a3b8',
    glow: 'rgba(203, 213, 225, 0.48)',
    cardBg: 'linear-gradient(155deg, rgba(30, 41, 59, 0.94) 0%, rgba(11, 15, 24, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 20%, rgba(148, 163, 184, 0.28) 0%, transparent 52%), radial-gradient(circle at 86% 80%, rgba(100, 116, 139, 0.24) 0%, transparent 45%), linear-gradient(180deg, #10151e 0%, #06090e 52%, #0e131b 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #f1f5f9 28%, #94a3b8 52%, #475569 76%, transparent 100%)',
    borderColor: 'rgba(203, 213, 225, 0.42)',
    textMuted: '#e2e8f0',
    eqGradient: 'linear-gradient(180deg, #f8fafc 0%, #94a3b8 60%, #475569 100%)',
  },
  parrot: {
    accent: '#22c55e',
    secondary: '#10b981',
    glow: 'rgba(34, 197, 94, 0.58)',
    cardBg: 'linear-gradient(155deg, rgba(6, 46, 24, 0.94) 0%, rgba(3, 18, 10, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(34, 197, 94, 0.3) 0%, transparent 52%), radial-gradient(circle at 14% 84%, rgba(16, 185, 129, 0.22) 0%, transparent 45%), linear-gradient(180deg, #041d10 0%, #010b06 52%, #04190e 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #bbf7d0 28%, #22c55e 52%, #047857 76%, transparent 100%)',
    borderColor: 'rgba(74, 222, 128, 0.48)',
    textMuted: '#bbf7d0',
    eqGradient: 'linear-gradient(180deg, #bbf7d0 0%, #22c55e 60%, #047857 100%)',
  },
  dog: {
    accent: '#fb923c',
    secondary: '#f59e0b',
    glow: 'rgba(251, 146, 60, 0.58)',
    cardBg: 'linear-gradient(155deg, rgba(58, 28, 8, 0.94) 0%, rgba(22, 10, 3, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(251, 146, 60, 0.3) 0%, transparent 52%), radial-gradient(circle at 86% 80%, rgba(245, 158, 11, 0.22) 0%, transparent 45%), linear-gradient(180deg, #1d0e04 0%, #0a0502 52%, #190c04 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fed7aa 28%, #fb923c 52%, #c2410c 76%, transparent 100%)',
    borderColor: 'rgba(253, 186, 116, 0.48)',
    textMuted: '#fed7aa',
    eqGradient: 'linear-gradient(180deg, #fef08a 0%, #fb923c 60%, #c2410c 100%)',
  },
  cat: {
    accent: '#c084fc',
    secondary: '#9333ea',
    glow: 'rgba(192, 132, 252, 0.58)',
    cardBg: 'linear-gradient(155deg, rgba(44, 15, 68, 0.94) 0%, rgba(16, 5, 28, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(168, 85, 247, 0.32) 0%, transparent 52%), radial-gradient(circle at 14% 84%, rgba(147, 51, 234, 0.24) 0%, transparent 45%), linear-gradient(180deg, #160624 0%, #07020d 52%, #12051d 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #f3e8ff 28%, #c084fc 52%, #7e22ce 76%, transparent 100%)',
    borderColor: 'rgba(216, 180, 254, 0.48)',
    textMuted: '#e9d5ff',
    eqGradient: 'linear-gradient(180deg, #f3e8ff 0%, #c084fc 60%, #7e22ce 100%)',
  },
  cow: {
    accent: '#84cc16',
    secondary: '#eab308',
    glow: 'rgba(132, 204, 22, 0.48)',
    cardBg: 'linear-gradient(155deg, rgba(32, 46, 18, 0.94) 0%, rgba(12, 18, 7, 0.97) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(132, 204, 22, 0.22) 0%, transparent 52%), radial-gradient(circle at 86% 80%, rgba(234, 179, 8, 0.18) 0%, transparent 45%), linear-gradient(180deg, #111808 0%, #060903 52%, #0e1407 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #ecfccb 28%, #84cc16 52%, #4d7c0f 76%, transparent 100%)',
    borderColor: 'rgba(190, 242, 100, 0.42)',
    textMuted: '#d9f99d',
    eqGradient: 'linear-gradient(180deg, #fef08a 0%, #84cc16 60%, #3f6212 100%)',
  },
  tiger: {
    accent: '#f97316',
    secondary: '#b45309',
    glow: 'rgba(249, 115, 22, 0.62)',
    cardBg: 'linear-gradient(155deg, rgba(48, 19, 4, 0.95) 0%, rgba(14, 5, 1, 0.98) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(234, 88, 12, 0.34) 0%, transparent 52%), linear-gradient(180deg, #1c0902 0%, #080301 52%, #150702 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fed7aa 26%, #f97316 52%, #9a3412 76%, transparent 100%)',
    borderColor: 'rgba(251, 146, 60, 0.5)',
    textMuted: '#fed7aa',
    eqGradient: 'linear-gradient(180deg, #fde68a 0%, #f97316 60%, #9a3412 100%)',
  },
  wolf: {
    accent: '#38bdf8',
    secondary: '#64748b',
    glow: 'rgba(56, 189, 248, 0.5)',
    cardBg: 'linear-gradient(155deg, rgba(15, 28, 48, 0.95) 0%, rgba(6, 11, 20, 0.98) 100%)',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(56, 189, 248, 0.24) 0%, transparent 52%), linear-gradient(180deg, #07101f 0%, #02050b 52%, #060e1a 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #e0f2fe 28%, #38bdf8 52%, #334155 76%, transparent 100%)',
    borderColor: 'rgba(125, 211, 252, 0.44)',
    textMuted: '#bae6fd',
    eqGradient: 'linear-gradient(180deg, #e0f2fe 0%, #38bdf8 60%, #334155 100%)',
  },
};

const DEFAULT_ANIMAL_THEME: AnimalVisualTheme = {
  accent: '#14b8a6',
  secondary: '#0ea5e9',
  glow: 'rgba(20, 184, 166, 0.54)',
  cardBg: 'linear-gradient(155deg, rgba(8, 40, 38, 0.94) 0%, rgba(3, 14, 15, 0.97) 100%)',
  shellBg:
    'radial-gradient(circle at 50% 18%, rgba(20, 184, 166, 0.28) 0%, transparent 52%), radial-gradient(circle at 86% 80%, rgba(14, 165, 233, 0.2) 0%, transparent 45%), linear-gradient(180deg, #041918 0%, #01090a 52%, #041416 100%)',
  beamGradient: 'linear-gradient(180deg, transparent 0%, #99f6e4 28%, #14b8a6 52%, #0369a1 76%, transparent 100%)',
  borderColor: 'rgba(94, 234, 212, 0.46)',
  textMuted: '#99f6e4',
  eqGradient: 'linear-gradient(180deg, #99f6e4 0%, #14b8a6 60%, #0369a1 100%)',
};

export function getAnimalVisualTheme(animalKey: string): AnimalVisualTheme {
  return ANIMAL_THEMES[animalKey.toLowerCase()] ?? DEFAULT_ANIMAL_THEME;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export interface AnimalPlaybackHandle {
  stop: () => void;
}

export function playAnimalSound(
  animalKey: string,
  callbacks: { onLevel?: (level: number) => void; onEnd?: () => void } = {},
): AnimalPlaybackHandle {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    callbacks.onEnd?.();
    return { stop: () => {} };
  }

  const ctx = new AudioCtx();
  const master = ctx.createGain();
  master.gain.value = 0.72;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  master.connect(analyser);
  analyser.connect(ctx.destination);

  if (ctx.state === 'suspended') {
    void ctx.resume();
  }

  const now = ctx.currentTime + 0.04;
  let durationSec = 2.0;

  const scheduleTone = (
    type: OscillatorType,
    points: Array<[number, number]>,
    gainPoints: Array<[number, number]>,
    filterFreq?: number,
    filterType: BiquadFilterType = 'lowpass',
  ) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    const g = ctx.createGain();
    points.forEach(([t, freq], idx) => {
      if (idx === 0) osc.frequency.setValueAtTime(freq, now + t);
      else osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq), now + t);
    });
    gainPoints.forEach(([t, val], idx) => {
      if (idx === 0) g.gain.setValueAtTime(Math.max(0.0001, val), now + t);
      else g.gain.linearRampToValueAtTime(Math.max(0.0001, val), now + t);
    });
    if (filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(filterFreq, now);
      osc.connect(f);
      f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(master);
    const startT = now + points[0][0];
    const endT = now + Math.max(points[points.length - 1][0], gainPoints[gainPoints.length - 1][0]) + 0.08;
    osc.start(startT);
    osc.stop(endT);
  };

  const scheduleNoise = (
    startOffset: number,
    len: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    peakGain: number,
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, len);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, now + startOffset);
    filter.frequency.setValueAtTime(freqStart, now + startOffset);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + startOffset + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + startOffset);
    g.gain.linearRampToValueAtTime(peakGain, now + startOffset + len * 0.18);
    g.gain.linearRampToValueAtTime(peakGain * 0.72, now + startOffset + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + len);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now + startOffset);
    src.stop(now + startOffset + len + 0.05);
  };

  switch (animalKey.toLowerCase()) {
    case 'lion':
    case 'tiger': {
      durationSec = 2.6;
      // Deep resonant growl + roaring breath sweep
      scheduleTone('sawtooth', [[0, 145], [0.4, 185], [1.4, 118], [2.4, 68]], [[0, 0.01], [0.3, 0.42], [1.5, 0.34], [2.45, 0.001]], 520, 'lowpass');
      scheduleTone('triangle', [[0, 72], [0.45, 92], [1.6, 58], [2.4, 42]], [[0, 0.01], [0.35, 0.4], [1.7, 0.3], [2.45, 0.001]], 280, 'lowpass');
      scheduleNoise(0.05, 2.35, 'bandpass', 460, 190, 2.2, 0.42);
      scheduleNoise(0.25, 1.9, 'bandpass', 980, 380, 3.0, 0.18);
      break;
    }
    case 'elephant': {
      durationSec = 2.2;
      // Iconic brassy rising-and-falling trumpet sweep
      scheduleTone('sawtooth', [[0, 260], [0.32, 640], [0.95, 760], [1.5, 590], [2.05, 340]], [[0, 0.005], [0.22, 0.38], [1.1, 0.34], [1.65, 0.22], [2.08, 0.001]], 1600, 'bandpass');
      scheduleTone('square', [[0, 520], [0.35, 1280], [0.95, 1520], [2.05, 680]], [[0, 0.005], [0.25, 0.16], [1.1, 0.13], [2.08, 0.001]], 2200, 'lowpass');
      scheduleNoise(0.05, 1.95, 'bandpass', 1400, 900, 4.0, 0.22);
      break;
    }
    case 'dog': {
      durationSec = 1.45;
      // Energetic double bark ("woof! woof!")
      for (const offset of [0.02, 0.58]) {
        scheduleTone(
          'sawtooth',
          [[offset, 480], [offset + 0.08, 320], [offset + 0.2, 165]],
          [[offset, 0.005], [offset + 0.04, 0.42], [offset + 0.18, 0.12], [offset + 0.27, 0.001]],
          950,
          'bandpass',
        );
        scheduleNoise(offset, 0.22, 'bandpass', 720, 340, 2.0, 0.26);
      }
      break;
    }
    case 'cat': {
      durationSec = 1.6;
      // Sweet melodic rising-then-falling meow
      scheduleTone(
        'triangle',
        [[0, 520], [0.25, 760], [0.68, 860], [1.1, 610], [1.45, 420]],
        [[0, 0.001], [0.18, 0.34], [0.75, 0.36], [1.22, 0.18], [1.5, 0.001]],
        1400,
        'bandpass',
      );
      scheduleTone(
        'sine',
        [[0, 1040], [0.25, 1520], [0.68, 1720], [1.45, 840]],
        [[0, 0.001], [0.2, 0.18], [0.75, 0.16], [1.5, 0.001]],
      );
      break;
    }
    case 'cow': {
      durationSec = 2.4;
      // Warm resonant moo
      scheduleTone(
        'sawtooth',
        [[0, 128], [0.35, 162], [1.2, 156], [1.8, 142], [2.25, 118]],
        [[0, 0.001], [0.28, 0.36], [1.45, 0.32], [2.28, 0.001]],
        420,
        'lowpass',
      );
      scheduleTone(
        'triangle',
        [[0, 256], [0.35, 324], [1.8, 284], [2.25, 236]],
        [[0, 0.001], [0.3, 0.2], [1.5, 0.16], [2.28, 0.001]],
        650,
        'bandpass',
      );
      break;
    }
    case 'parrot':
    case 'bird': {
      durationSec = 1.65;
      // Bright tropical double squawk / melodic chirps
      for (const [offset, base] of [[0.02, 1450], [0.42, 1750], [0.88, 1550]] as Array<[number, number]>) {
        scheduleTone(
          'triangle',
          [[offset, base], [offset + 0.09, base * 1.48], [offset + 0.22, base * 0.92]],
          [[offset, 0.001], [offset + 0.04, 0.3], [offset + 0.18, 0.18], [offset + 0.28, 0.001]],
          3200,
          'bandpass',
        );
        scheduleNoise(offset, 0.18, 'bandpass', 2400, 1800, 6.0, 0.08);
      }
      break;
    }
    case 'rooster': {
      durationSec = 2.1;
      scheduleTone('sawtooth', [[0, 680], [0.18, 920], [0.32, 920]], [[0, 0.001], [0.05, 0.28], [0.3, 0.001]], 1800, 'bandpass');
      scheduleTone('sawtooth', [[0.38, 900], [0.54, 1120], [0.68, 980]], [[0.38, 0.001], [0.42, 0.26], [0.68, 0.001]], 1900, 'bandpass');
      scheduleTone('sawtooth', [[0.78, 960], [1.05, 1320], [1.75, 1120], [1.98, 760]], [[0.78, 0.001], [0.85, 0.32], [1.65, 0.24], [2.02, 0.001]], 2000, 'bandpass');
      break;
    }
    case 'duck': {
      durationSec = 1.3;
      for (const offset of [0.04, 0.48]) {
        scheduleTone(
          'square',
          [[offset, 640], [offset + 0.08, 490], [offset + 0.22, 410]],
          [[offset, 0.001], [offset + 0.03, 0.22], [offset + 0.18, 0.16], [offset + 0.26, 0.001]],
          1100,
          'bandpass',
        );
      }
      break;
    }
    case 'wolf': {
      durationSec = 2.8;
      scheduleTone(
        'sine',
        [[0, 290], [0.55, 580], [1.6, 560], [2.35, 360], [2.7, 260]],
        [[0, 0.001], [0.45, 0.36], [1.7, 0.32], [2.72, 0.001]],
      );
      scheduleNoise(0.1, 2.5, 'bandpass', 620, 480, 5.0, 0.09);
      break;
    }
    case 'owl': {
      durationSec = 1.85;
      for (const offset of [0.05, 0.72]) {
        scheduleTone(
          'sine',
          [[offset, 390], [offset + 0.18, 365], [offset + 0.45, 330]],
          [[offset, 0.001], [offset + 0.12, 0.34], [offset + 0.48, 0.001]],
        );
      }
      break;
    }
    case 'frog': {
      durationSec = 1.5;
      for (const offset of [0.04, 0.6]) {
        scheduleTone(
          'sawtooth',
          [[offset, 145], [offset + 0.12, 260], [offset + 0.26, 175]],
          [[offset, 0.001], [offset + 0.06, 0.3], [offset + 0.26, 0.001]],
          540,
          'bandpass',
        );
      }
      break;
    }
    case 'horse': {
      durationSec = 1.9;
      scheduleTone(
        'sawtooth',
        [[0, 1280], [0.22, 1080], [0.45, 920], [0.85, 760], [1.3, 610], [1.75, 420]],
        [[0, 0.001], [0.1, 0.32], [0.9, 0.25], [1.8, 0.001]],
        1600,
        'bandpass',
      );
      break;
    }
    case 'goat':
    case 'sheep': {
      durationSec = 1.55;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 14; i += 1) {
        const t = i * 0.095;
        pts.push([t, 420 + (i % 2 === 0 ? 55 : -45)]);
      }
      scheduleTone('sawtooth', pts, [[0, 0.001], [0.12, 0.28], [1.1, 0.24], [1.4, 0.001]], 1150, 'bandpass');
      break;
    }
    case 'monkey': {
      durationSec = 1.5;
      for (let i = 0; i < 5; i += 1) {
        const offset = i * 0.24;
        scheduleTone(
          'triangle',
          [[offset, 920 + i * 70], [offset + 0.08, 1520 + i * 60], [offset + 0.16, 1050]],
          [[offset, 0.001], [offset + 0.04, 0.28], [offset + 0.18, 0.001]],
        );
      }
      break;
    }
    case 'crow': {
      durationSec = 1.45;
      for (const offset of [0.05, 0.65]) {
        scheduleTone(
          'sawtooth',
          [[offset, 760], [offset + 0.18, 620], [offset + 0.36, 510]],
          [[offset, 0.001], [offset + 0.08, 0.26], [offset + 0.4, 0.001]],
          1350,
          'bandpass',
        );
        scheduleNoise(offset, 0.32, 'bandpass', 1100, 750, 2.5, 0.16);
      }
      break;
    }
    case 'snake': {
      durationSec = 1.8;
      scheduleNoise(0.05, 1.65, 'highpass', 3600, 2800, 1.6, 0.34);
      break;
    }
    default: {
      durationSec = 1.3;
      scheduleTone('triangle', [[0, 660], [0.22, 990], [0.55, 780], [0.95, 1120]], [[0, 0.001], [0.1, 0.24], [0.95, 0.001]]);
      break;
    }
  }

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  let rafId = 0;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    callbacks.onLevel?.(0);
    void ctx.close().catch(() => {});
  };

  const pump = () => {
    if (stopped) return;
    analyser.getByteFrequencyData(freqData);
    let sum = 0;
    for (let i = 0; i < freqData.length; i += 1) sum += freqData[i];
    const avg = sum / Math.max(1, freqData.length) / 255;
    callbacks.onLevel?.(Math.min(1, avg * 2.8));
    rafId = requestAnimationFrame(pump);
  };
  rafId = requestAnimationFrame(pump);

  const timer = window.setTimeout(() => {
    stop();
    callbacks.onEnd?.();
  }, Math.round(durationSec * 1000) + 120);

  return {
    stop: () => {
      window.clearTimeout(timer);
      stop();
    },
  };
}
