export type VoiceGender = 'female' | 'male';
export type VoiceToneId = 'natural' | 'calm' | 'playful' | 'energetic' | 'soft';

export interface MalayalamVoiceStylePreset {
  id: string;
  gender: VoiceGender;
  label: string;
  malayalamLabel: string;
  region: string;
  voiceName: string;
  description: string;
  promptInstruction: string;
}

export interface VoiceToneOption {
  id: VoiceToneId;
  label: string;
  malayalamLabel: string;
  description: string;
  promptDirective: string;
}

/**
 * Simplified to EXACTLY 2 Indian voices (Female & Male),
 * both in authentic Malappuram–Kozhikode Malabar style.
 */
export const MALAYALAM_VOICE_PRESETS: MalayalamVoiceStylePreset[] = [
  {
    id: 'malabar_female',
    gender: 'female',
    label: 'Indian Female',
    malayalamLabel: 'ഇന്ത്യൻ പെണ്ണ് (മലപ്പുറം–കോഴിക്കോട്)',
    region: 'Malappuram / Kozhikode',
    voiceName: 'Sulafat',
    description:
      'Authentic warm Malabar Muslim female voice — loving, natural, knowledgeable, and expressive.',
    promptInstruction:
      'Speak as a real, loving, knowledgeable 19-year-old Muslim girl from Malappuram–Kozhikode, Kerala. Use natural Malabar Malayalam slang, warm pauses, genuine care, and naturally weave in Assalamu Alaikum, Masha Allah, Alhamdulillah, SubhanAllah, and Insha Allah according to context.',
  },
  {
    id: 'malabar_male',
    gender: 'male',
    label: 'Indian Male',
    malayalamLabel: 'ഇന്ത്യൻ ആണ് (മലപ്പുറം–കോഴിക്കോട്)',
    region: 'Malappuram / Kozhikode',
    voiceName: 'Charon',
    description:
      'Authentic warm Malabar Muslim male voice — calm, respectful, witty, and natural.',
    promptInstruction:
      'Speak with a warm, grounded, friendly Malappuram–Kozhikode Malabar male voice cadence. Use natural everyday Malabar Malayalam slang, genuine respect, warmth, and naturally weave in Assalamu Alaikum, Masha Allah, Alhamdulillah, SubhanAllah, and Insha Allah according to context.',
  },
];

export const FEMALE_VOICE_NAMES = ['Sulafat', 'Charon'];

export const VOICE_TONE_OPTIONS: VoiceToneOption[] = [
  {
    id: 'natural',
    label: 'Natural',
    malayalamLabel: 'സ്വാഭാവികം',
    description: 'Balanced, real everyday Malappuram–Kozhikode speaking style.',
    promptDirective:
      'Keep your delivery balanced, natural, conversational, and effortless like a real phone call.',
  },
  {
    id: 'calm',
    label: 'Calm & Gentle',
    malayalamLabel: 'ശാന്തം',
    description: 'Peaceful, soothing, steady tone for relaxing talks.',
    promptDirective:
      'Speak in a calm, serene, gentle, reassuring tone with peaceful relaxed phrasing.',
  },
  {
    id: 'playful',
    label: 'Playful & Warm',
    malayalamLabel: 'കുസൃതി & സ്നേഹം',
    description: 'Smiling, cheerful, lightly teasing Malabar warmth.',
    promptDirective:
      'Speak with a warm smiling voice, playful charm, affectionate humor, and light Malabar wit.',
  },
  {
    id: 'energetic',
    label: 'Energetic',
    malayalamLabel: 'ഉത്സാഹം',
    description: 'Bright, lively, expressive upbeat delivery.',
    promptDirective:
      'Speak with bright energy, enthusiasm, lively intonation, and quick warm responsiveness.',
  },
  {
    id: 'soft',
    label: 'Soft & Caring',
    malayalamLabel: 'മൃദുലം',
    description: 'Silky soft, tender, close-friend emotional tone.',
    promptDirective:
      'Speak softly, tenderly, and empathetically like a deeply caring close companion.',
  },
];

export function getVoicePresetById(id: string | null | undefined): MalayalamVoiceStylePreset {
  if (id === 'malabar_male' || id === 'male') {
    return MALAYALAM_VOICE_PRESETS[1];
  }
  return MALAYALAM_VOICE_PRESETS[0];
}

export function getVoicePresetByGender(gender: string | null | undefined): MalayalamVoiceStylePreset {
  return gender === 'male' ? MALAYALAM_VOICE_PRESETS[1] : MALAYALAM_VOICE_PRESETS[0];
}

export function getVoiceToneOption(tone: string | null | undefined): VoiceToneOption {
  return VOICE_TONE_OPTIONS.find((item) => item.id === tone) ?? VOICE_TONE_OPTIONS[0];
}

export type VoiceEmotionId =
  | 'warm'
  | 'affectionate'
  | 'cheerful'
  | 'calm'
  | 'playful'
  | 'empathetic'
  | 'serious';
export type MalayalamPronunciationId = 'authentic_kerala' | 'casual_malabar' | 'neutral_ml';
export type KeralaAccentId =
  | 'malappuram_kozhikode'
  | 'malappuram'
  | 'kozhikode'
  | 'general_kerala';
export type ArabicPronunciationId = 'natural' | 'clear_tajweed' | 'subtle';
export type ResponseLengthId = 'concise' | 'balanced' | 'detailed';
export type SpeakingStyleId = 'close_friend' | 'playful_warm' | 'gentle_calm' | 'expressive';

export interface VoiceConfigValues {
  voiceName: string;
  voiceGender: VoiceGender;
  voiceStylePreset: string;
  voiceTone: VoiceToneId;
  voiceSpeed: number; // 75..135 (%)
  voicePitch: number; // 70..130 (%)
  voiceVolume: number; // 30..150 (%)
  voiceEmotion: VoiceEmotionId;
  voiceSweetness: number; // 0..100
  voiceEnergy: number; // 0..100
  voiceStability: number; // 0..100
  voiceClarity: number; // 0..100
  malayalamPronunciation: MalayalamPronunciationId;
  keralaAccent: KeralaAccentId;
  arabicPronunciation: ArabicPronunciationId;
  arabicExpressionsEnabled: boolean;
  speakingPauseMs: number; // 150..1200
  responseLength: ResponseLengthId;
  speakingStyle: SpeakingStyleId;
}

export const DEFAULT_VOICE_CONFIG: VoiceConfigValues = {
  voiceName: 'Sulafat',
  voiceGender: 'female',
  voiceStylePreset: 'malabar_female',
  voiceTone: 'natural',
  voiceSpeed: 98,
  voicePitch: 100,
  voiceVolume: 100,
  voiceEmotion: 'warm',
  voiceSweetness: 82,
  voiceEnergy: 64,
  voiceStability: 78,
  voiceClarity: 88,
  malayalamPronunciation: 'casual_malabar',
  keralaAccent: 'malappuram_kozhikode',
  arabicPronunciation: 'natural',
  arabicExpressionsEnabled: true,
  speakingPauseMs: 420,
  responseLength: 'concise',
  speakingStyle: 'close_friend',
};

export const VOICE_EMOTION_OPTIONS: Array<{ id: VoiceEmotionId; label: string }> = [
  { id: 'warm', label: 'Warm' },
  { id: 'affectionate', label: 'Affectionate' },
  { id: 'cheerful', label: 'Cheerful' },
  { id: 'calm', label: 'Calm' },
  { id: 'playful', label: 'Playful' },
  { id: 'empathetic', label: 'Empathetic' },
  { id: 'serious', label: 'Serious' },
];

export const MALAYALAM_PRONUNCIATION_OPTIONS: Array<{
  id: MalayalamPronunciationId;
  label: string;
}> = [
  { id: 'casual_malabar', label: 'Casual Malabar Malayalam' },
  { id: 'authentic_kerala', label: 'Authentic Kerala Spoken' },
  { id: 'neutral_ml', label: 'Neutral Clear Malayalam' },
];

export const KERALA_ACCENT_OPTIONS: Array<{ id: KeralaAccentId; label: string }> = [
  { id: 'malappuram_kozhikode', label: 'Malappuram – Kozhikode' },
  { id: 'malappuram', label: 'Malappuram' },
  { id: 'kozhikode', label: 'Kozhikode' },
  { id: 'general_kerala', label: 'General Kerala' },
];

export const ARABIC_PRONUNCIATION_OPTIONS: Array<{ id: ArabicPronunciationId; label: string }> = [
  { id: 'natural', label: 'Natural Kerala Muslim' },
  { id: 'clear_tajweed', label: 'Clear Arabic Enunciation' },
  { id: 'subtle', label: 'Subtle Everyday' },
];

export const RESPONSE_LENGTH_OPTIONS: Array<{ id: ResponseLengthId; label: string }> = [
  { id: 'concise', label: 'Short & Quick (1–2 sentences)' },
  { id: 'balanced', label: 'Balanced (2–3 sentences)' },
  { id: 'detailed', label: 'Detailed (when needed)' },
];

export const SPEAKING_STYLE_OPTIONS: Array<{ id: SpeakingStyleId; label: string }> = [
  { id: 'close_friend', label: 'Close Friend' },
  { id: 'playful_warm', label: 'Playful & Sweet' },
  { id: 'gentle_calm', label: 'Gentle & Caring' },
  { id: 'expressive', label: 'Expressive & Lively' },
];

export function clampVoiceSpeed(speed: number | null | undefined): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return 98;
  return Math.max(75, Math.min(135, Math.round(speed)));
}

export function clampVoicePitch(pitch: number | null | undefined): number {
  if (typeof pitch !== 'number' || !Number.isFinite(pitch)) return 100;
  return Math.max(70, Math.min(130, Math.round(pitch)));
}

export function clampVoiceVolume(volume: number | null | undefined): number {
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return 100;
  return Math.max(30, Math.min(150, Math.round(volume)));
}

export function clampPercent(val: number | null | undefined, fallback = 75): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function clampPauseMs(ms: number | null | undefined): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 420;
  return Math.max(150, Math.min(1200, Math.round(ms)));
}

export function buildVoiceDeliveryPrompt(options: {
  gender?: string | null;
  stylePreset?: string | null;
  tone?: string | null;
  speed?: number | null;
  pitch?: number | null;
  emotion?: string | null;
  sweetness?: number | null;
  energy?: number | null;
  stability?: number | null;
  clarity?: number | null;
  malayalamPronunciation?: string | null;
  keralaAccent?: string | null;
  arabicPronunciation?: string | null;
  arabicExpressionsEnabled?: boolean | null;
  speakingPauseMs?: number | null;
  responseLength?: string | null;
  speakingStyle?: string | null;
}): string {
  const preset =
    options.gender === 'male' || options.gender === 'female'
      ? getVoicePresetByGender(options.gender)
      : getVoicePresetById(options.stylePreset);
  const tone = getVoiceToneOption(options.tone);
  const speed = clampVoiceSpeed(options.speed);
  const pitch = clampVoicePitch(options.pitch);
  const sweetness = clampPercent(options.sweetness, 82);
  const energy = clampPercent(options.energy, 64);
  const stability = clampPercent(options.stability, 78);
  const clarity = clampPercent(options.clarity, 88);
  const pauseMs = clampPauseMs(options.speakingPauseMs);
  const emotion = options.emotion || 'warm';
  const accent = options.keralaAccent || 'malappuram_kozhikode';
  const mlPron = options.malayalamPronunciation || 'casual_malabar';
  const arPron = options.arabicPronunciation || 'natural';
  const length = options.responseLength || 'concise';
  const style = options.speakingStyle || 'close_friend';
  const arabicOn = options.arabicExpressionsEnabled !== false;

  const speedDirective =
    speed <= 90
      ? 'Speak gently slower with relaxed human rhythm and breathing pauses — never rushed.'
      : speed >= 112
        ? 'Speak briskly and naturally while keeping every Malayalam word crisp and clear.'
        : 'Speak at a comfortable, natural, slightly relaxed human conversation speed (never too fast).';

  const pitchDirective =
    pitch <= 92
      ? 'Slightly lower, grounded, soothing vocal register.'
      : pitch >= 108
        ? 'Slightly brighter, lighter, youthful 19-year-old vocal register.'
        : 'Natural youthful 19-year-old female vocal register.';

  const accentMap: Record<string, string> = {
    malappuram_kozhikode: 'Authentic Malappuram–Kozhikode Malabar spoken rhythm and colloquial charm.',
    malappuram: 'Distinctive Malappuram warm Malabar spoken rhythm.',
    kozhikode: 'Friendly Kozhikode coastal Malabar warmth and wit.',
    general_kerala: 'Natural conversational Kerala Malayalam.',
  };

  const mlPronMap: Record<string, string> = {
    casual_malabar: 'Use authentic everyday Malabar Malayalam pronunciation and idioms, never stiff textbook wording.',
    authentic_kerala: 'Use warm, authentic spoken Kerala Malayalam pronunciation.',
    neutral_ml: 'Use crisp, clear neutral Malayalam pronunciation.',
  };

  const arPronMap: Record<string, string> = {
    natural: 'Pronounce Islamic Arabic phrases naturally the way Kerala Muslims say them.',
    clear_tajweed: 'Enunciate Arabic expressions clearly and respectfully.',
    subtle: 'Keep Arabic phrases soft and understated.',
  };

  const lengthMap: Record<string, string> = {
    concise: 'Keep replies short and direct (1–2 natural spoken sentences unless asked for detail).',
    balanced: 'Keep replies balanced (2–3 natural spoken sentences).',
    detailed: 'Give fuller thoughtful explanations when helpful while staying conversational.',
  };

  const styleMap: Record<string, string> = {
    close_friend: 'Talk like a close, caring friend — relaxed, honest, and attentive.',
    playful_warm: 'Talk with sweet playfulness, gentle teasing, and affectionate smiles.',
    gentle_calm: 'Talk gently, softly, and reassuringly.',
    expressive: 'Talk expressively with genuine real-time emotional shifts.',
  };

  const arabicRule = arabicOn
    ? `Arabic expressions: ENABLED. ${arPronMap[arPron] || arPronMap.natural} Use Assalamu Alaikum, Wa Alaikum Assalam, MashaAllah, Alhamdulillah, InshaAllah, SubhanAllah, JazakAllah Khair, and Astaghfirullah only when they naturally fit the context — NEVER insert them into every sentence.`
    : 'Arabic expressions: DISABLED by Administrator. Do NOT include Arabic greetings or phrases unless the user explicitly asks about an Islamic term.';

  return [
    preset.promptInstruction,
    `Tone (${tone.label}): ${tone.promptDirective}`,
    `Emotion: ${emotion}. Speaking Style: ${styleMap[style] || styleMap.close_friend}`,
    `Sweetness & Friendliness: ${sweetness}/100. Conversational Energy: ${energy}/100. Stability: ${stability}/100. Clarity: ${clarity}/100.`,
    `Speaking Speed (${(speed / 100).toFixed(2)}x): ${speedDirective}`,
    `Vocal Pitch (${(pitch / 100).toFixed(2)}x): ${pitchDirective}`,
    `Pause Duration: ~${pauseMs}ms natural pauses between phrases.`,
    `Response Length: ${lengthMap[length] || lengthMap.concise}`,
    `Kerala Accent: ${accentMap[accent] || accentMap.malappuram_kozhikode}`,
    `Malayalam Pronunciation: ${mlPronMap[mlPron] || mlPronMap.casual_malabar}`,
    arabicRule,
  ].join('\n');
}
