import type { CompanionMood } from '../types.ts';

export interface MoodThemeConfig {
  mood: CompanionMood;
  label: string;
  malayalamLabel: string;
  primary: string;
  secondary: string;
  accent: string;
  shellBg: string;
  beamGradient: string;
  auraColor: string;
  ringColor: string;
  eqGradient: string;
  borderGlow: string;
  expressionSummary: string;
}

export const COMPANION_MOOD_THEMES: Record<CompanionMood, MoodThemeConfig> = {
  neutral: {
    mood: 'neutral',
    label: 'Natural',
    malayalamLabel: 'സ്വാഭാവികം',
    primary: '#ff2a4d',
    secondary: '#fb7185',
    accent: '#fda4af',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(225, 29, 72, 0.28) 0%, transparent 50%), radial-gradient(circle at 12% 84%, rgba(190, 18, 60, 0.24) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(244, 63, 94, 0.2) 0%, transparent 44%), linear-gradient(180deg, #160308 0%, #080103 52%, #130207 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fb7185 32%, #ff1e42 52%, #e11d48 72%, transparent 100%)',
    auraColor: 'rgba(255, 38, 74, 0.58)',
    ringColor: 'rgba(251, 113, 133, 0.45)',
    eqGradient: 'linear-gradient(180deg, #fda4af 0%, #ff1e42 60%, #9f1239 100%)',
    borderGlow: 'rgba(255, 92, 122, 0.42)',
    expressionSummary: 'Warm relaxed smile',
  },
  happy: {
    mood: 'happy',
    label: 'Happy',
    malayalamLabel: 'സന്തോഷം',
    primary: '#f43f5e',
    secondary: '#10b981',
    accent: '#fda4af',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(244, 63, 94, 0.28) 0%, transparent 50%), radial-gradient(circle at 14% 85%, rgba(16, 185, 129, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 76%, rgba(251, 113, 133, 0.22) 0%, transparent 44%), linear-gradient(180deg, #16040a 0%, #080104 52%, #110309 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fda4af 30%, #f43f5e 52%, #10b981 78%, transparent 100%)',
    auraColor: 'rgba(244, 63, 94, 0.56)',
    ringColor: 'rgba(251, 113, 133, 0.5)',
    eqGradient: 'linear-gradient(180deg, #fda4af 0%, #f43f5e 60%, #9f1239 100%)',
    borderGlow: 'rgba(251, 113, 133, 0.48)',
    expressionSummary: 'Bright cheerful smile',
  },
  loving: {
    mood: 'loving',
    label: 'Loving',
    malayalamLabel: 'സ്നേഹം',
    primary: '#ec4899',
    secondary: '#f472b6',
    accent: '#fbcfe8',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(236, 72, 153, 0.3) 0%, transparent 50%), radial-gradient(circle at 15% 84%, rgba(225, 29, 72, 0.24) 0%, transparent 44%), radial-gradient(circle at 86% 78%, rgba(244, 114, 182, 0.22) 0%, transparent 44%), linear-gradient(180deg, #1b0511 0%, #090106 52%, #17040e 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fbcfe8 28%, #ec4899 52%, #be185d 72%, transparent 100%)',
    auraColor: 'rgba(236, 72, 153, 0.6)',
    ringColor: 'rgba(244, 114, 182, 0.5)',
    eqGradient: 'linear-gradient(180deg, #fbcfe8 0%, #ec4899 60%, #9d174d 100%)',
    borderGlow: 'rgba(244, 114, 182, 0.5)',
    expressionSummary: 'Warm affectionate gaze',
  },
  romantic: {
    mood: 'romantic',
    label: 'Romantic',
    malayalamLabel: 'പ്രണയം',
    primary: '#e11d48',
    secondary: '#ec4899',
    accent: '#fecdd3',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(190, 18, 60, 0.32) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(157, 23, 77, 0.26) 0%, transparent 44%), radial-gradient(circle at 86% 78%, rgba(244, 63, 94, 0.22) 0%, transparent 44%), linear-gradient(180deg, #1a030c 0%, #090105 52%, #15030b 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fecdd3 28%, #e11d48 52%, #9d174d 72%, transparent 100%)',
    auraColor: 'rgba(225, 29, 72, 0.62)',
    ringColor: 'rgba(236, 72, 153, 0.52)',
    eqGradient: 'linear-gradient(180deg, #fecdd3 0%, #ec4899 55%, #9f1239 100%)',
    borderGlow: 'rgba(244, 63, 94, 0.52)',
    expressionSummary: 'Dreamy blushing smile',
  },
  shy: {
    mood: 'shy',
    label: 'Shy',
    malayalamLabel: 'നാണം',
    primary: '#fb7185',
    secondary: '#f9a8d4',
    accent: '#ffe4e6',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(251, 113, 133, 0.28) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(244, 114, 182, 0.22) 0%, transparent 44%), radial-gradient(circle at 88% 76%, rgba(253, 164, 175, 0.2) 0%, transparent 44%), linear-gradient(180deg, #1b060d 0%, #090205 52%, #16040b 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #ffe4e6 30%, #fb7185 52%, #ec4899 72%, transparent 100%)',
    auraColor: 'rgba(251, 113, 133, 0.58)',
    ringColor: 'rgba(249, 168, 212, 0.52)',
    eqGradient: 'linear-gradient(180deg, #ffe4e6 0%, #fb7185 60%, #be185d 100%)',
    borderGlow: 'rgba(251, 113, 133, 0.5)',
    expressionSummary: 'Cute blushing glance',
  },
  playful: {
    mood: 'playful',
    label: 'Playful',
    malayalamLabel: 'കുസൃതി',
    primary: '#a855f7',
    secondary: '#ec4899',
    accent: '#e9d5ff',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(168, 85, 247, 0.28) 0%, transparent 50%), radial-gradient(circle at 12% 84%, rgba(236, 72, 153, 0.22) 0%, transparent 44%), radial-gradient(circle at 88% 76%, rgba(192, 132, 252, 0.22) 0%, transparent 44%), linear-gradient(180deg, #130520 0%, #07010d 52%, #11041a 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #e9d5ff 28%, #a855f7 52%, #ec4899 74%, transparent 100%)',
    auraColor: 'rgba(168, 85, 247, 0.58)',
    ringColor: 'rgba(216, 180, 254, 0.5)',
    eqGradient: 'linear-gradient(180deg, #e9d5ff 0%, #a855f7 55%, #be185d 100%)',
    borderGlow: 'rgba(192, 132, 252, 0.5)',
    expressionSummary: 'Cheeky winking grin',
  },
  funny: {
    mood: 'funny',
    label: 'Funny',
    malayalamLabel: 'തമാശ',
    primary: '#14b8a6',
    secondary: '#38bdf8',
    accent: '#99f6e4',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(20, 184, 166, 0.26) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(56, 189, 248, 0.18) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(45, 212, 191, 0.2) 0%, transparent 44%), linear-gradient(180deg, #041816 0%, #010908 52%, #041412 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #99f6e4 30%, #14b8a6 52%, #0284c7 74%, transparent 100%)',
    auraColor: 'rgba(20, 184, 166, 0.55)',
    ringColor: 'rgba(94, 234, 212, 0.48)',
    eqGradient: 'linear-gradient(180deg, #bae6fd 0%, #14b8a6 60%, #0f766e 100%)',
    borderGlow: 'rgba(45, 212, 191, 0.48)',
    expressionSummary: 'Silly teasing smile',
  },
  laughing: {
    mood: 'laughing',
    label: 'Laughing',
    malayalamLabel: 'ചിരി',
    primary: '#fb7185',
    secondary: '#ec4899',
    accent: '#fecdd3',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(251, 113, 133, 0.28) 0%, transparent 50%), radial-gradient(circle at 12% 84%, rgba(236, 72, 153, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(244, 63, 94, 0.2) 0%, transparent 44%), linear-gradient(180deg, #1a040c 0%, #0a0105 52%, #15030a 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fecdd3 28%, #fb7185 52%, #be185d 72%, transparent 100%)',
    auraColor: 'rgba(251, 113, 133, 0.6)',
    ringColor: 'rgba(244, 114, 182, 0.5)',
    eqGradient: 'linear-gradient(180deg, #fecdd3 0%, #fb7185 60%, #be185d 100%)',
    borderGlow: 'rgba(251, 113, 133, 0.52)',
    expressionSummary: 'Joyful laughing face',
  },
  surprised: {
    mood: 'surprised',
    label: 'Surprised',
    malayalamLabel: 'ആശ്ചര്യം',
    primary: '#06b6d4',
    secondary: '#38bdf8',
    accent: '#cffafe',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(6, 182, 212, 0.28) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(56, 189, 248, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(14, 165, 233, 0.22) 0%, transparent 44%), linear-gradient(180deg, #03151b 0%, #01070a 52%, #031218 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #cffafe 28%, #06b6d4 52%, #0284c7 72%, transparent 100%)',
    auraColor: 'rgba(6, 182, 212, 0.58)',
    ringColor: 'rgba(103, 232, 249, 0.5)',
    eqGradient: 'linear-gradient(180deg, #cffafe 0%, #06b6d4 60%, #0369a1 100%)',
    borderGlow: 'rgba(34, 211, 238, 0.5)',
    expressionSummary: 'Wide-eyed surprise',
  },
  curious: {
    mood: 'curious',
    label: 'Curious',
    malayalamLabel: 'കൗതുകം',
    primary: '#3b82f6',
    secondary: '#22d3ee',
    accent: '#bfdbfe',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(59, 130, 246, 0.26) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(34, 211, 238, 0.18) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(99, 102, 241, 0.2) 0%, transparent 44%), linear-gradient(180deg, #040d1e 0%, #01040b 52%, #040a18 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #bfdbfe 28%, #3b82f6 52%, #0891b2 72%, transparent 100%)',
    auraColor: 'rgba(59, 130, 246, 0.56)',
    ringColor: 'rgba(147, 197, 253, 0.48)',
    eqGradient: 'linear-gradient(180deg, #bae6fd 0%, #3b82f6 60%, #1d4ed8 100%)',
    borderGlow: 'rgba(96, 165, 250, 0.48)',
    expressionSummary: 'Inquisitive bright eyes',
  },
  thinking: {
    mood: 'thinking',
    label: 'Thinking',
    malayalamLabel: 'ആലോചന',
    primary: '#6366f1',
    secondary: '#818cf8',
    accent: '#c7d2fe',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(99, 102, 241, 0.26) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(79, 70, 229, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(129, 140, 248, 0.2) 0%, transparent 44%), linear-gradient(180deg, #08071c 0%, #03020a 52%, #070618 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #c7d2fe 28%, #6366f1 52%, #4338ca 72%, transparent 100%)',
    auraColor: 'rgba(99, 102, 241, 0.54)',
    ringColor: 'rgba(165, 180, 252, 0.48)',
    eqGradient: 'linear-gradient(180deg, #c7d2fe 0%, #6366f1 60%, #3730a3 100%)',
    borderGlow: 'rgba(129, 140, 248, 0.46)',
    expressionSummary: 'Thoughtful side glance',
  },
  sad: {
    mood: 'sad',
    label: 'Gentle',
    malayalamLabel: 'സങ്കടം',
    primary: '#64748b',
    secondary: '#38bdf8',
    accent: '#cbd5e1',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(71, 85, 105, 0.3) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(30, 58, 138, 0.24) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(51, 65, 85, 0.22) 0%, transparent 44%), linear-gradient(180deg, #0b111c 0%, #04070d 52%, #090e17 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #cbd5e1 30%, #64748b 52%, #334155 72%, transparent 100%)',
    auraColor: 'rgba(100, 116, 139, 0.5)',
    ringColor: 'rgba(148, 163, 184, 0.4)',
    eqGradient: 'linear-gradient(180deg, #cbd5e1 0%, #64748b 60%, #334155 100%)',
    borderGlow: 'rgba(148, 163, 184, 0.42)',
    expressionSummary: 'Soft caring comfort',
  },
  excited: {
    mood: 'excited',
    label: 'Excited',
    malayalamLabel: 'ആവേശം',
    primary: '#f43f5e',
    secondary: '#ec4899',
    accent: '#fbcfe8',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(244, 63, 94, 0.32) 0%, transparent 48%), radial-gradient(circle at 14% 84%, rgba(236, 72, 153, 0.24) 0%, transparent 44%), radial-gradient(circle at 88% 76%, rgba(251, 113, 133, 0.24) 0%, transparent 44%), linear-gradient(180deg, #1d050c 0%, #0b0205 52%, #17040b 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fbcfe8 26%, #f43f5e 52%, #ec4899 76%, transparent 100%)',
    auraColor: 'rgba(244, 63, 94, 0.66)',
    ringColor: 'rgba(244, 114, 182, 0.56)',
    eqGradient: 'linear-gradient(180deg, #fbcfe8 0%, #f43f5e 55%, #9f1239 100%)',
    borderGlow: 'rgba(244, 63, 94, 0.56)',
    expressionSummary: 'Energetic wide smile',
  },
  angry: {
    mood: 'angry',
    label: 'Moody',
    malayalamLabel: 'പിണക്കം',
    primary: '#dc2626',
    secondary: '#991b1b',
    accent: '#fca5a5',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(185, 28, 28, 0.36) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(127, 29, 29, 0.3) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(220, 38, 38, 0.22) 0%, transparent 44%), linear-gradient(180deg, #1c0202 0%, #090101 52%, #160202 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #fca5a5 26%, #dc2626 52%, #7f1d1d 76%, transparent 100%)',
    auraColor: 'rgba(220, 38, 38, 0.68)',
    ringColor: 'rgba(248, 113, 113, 0.54)',
    eqGradient: 'linear-gradient(180deg, #fca5a5 0%, #dc2626 60%, #7f1d1d 100%)',
    borderGlow: 'rgba(239, 68, 68, 0.55)',
    expressionSummary: 'Stubborn pouty frown',
  },
  caring: {
    mood: 'caring',
    label: 'Caring',
    malayalamLabel: 'കരുതൽ',
    primary: '#10b981',
    secondary: '#34d399',
    accent: '#a7f3d0',
    shellBg:
      'radial-gradient(circle at 50% 16%, rgba(16, 185, 129, 0.24) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(5, 150, 105, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(52, 211, 153, 0.18) 0%, transparent 44%), linear-gradient(180deg, #041711 0%, #010806 52%, #03120d 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #a7f3d0 28%, #10b981 52%, #047857 72%, transparent 100%)',
    auraColor: 'rgba(16, 185, 129, 0.52)',
    ringColor: 'rgba(110, 231, 183, 0.45)',
    eqGradient: 'linear-gradient(180deg, #a7f3d0 0%, #10b981 60%, #065f46 100%)',
    borderGlow: 'rgba(52, 211, 153, 0.45)',
    expressionSummary: 'Kind reassuring smile',
  },
  serious: {
    mood: 'serious',
    label: 'Serious',
    malayalamLabel: 'ഗൗരവം',
    primary: '#94a3b8',
    secondary: '#475569',
    accent: '#e2e8f0',
    shellBg:
      'radial-gradient(circle at 50% 18%, rgba(100, 116, 139, 0.22) 0%, transparent 50%), radial-gradient(circle at 14% 84%, rgba(51, 65, 85, 0.2) 0%, transparent 44%), radial-gradient(circle at 88% 78%, rgba(71, 85, 105, 0.18) 0%, transparent 44%), linear-gradient(180deg, #0f1116 0%, #050608 52%, #0b0d12 100%)',
    beamGradient: 'linear-gradient(180deg, transparent 0%, #e2e8f0 30%, #94a3b8 52%, #475569 72%, transparent 100%)',
    auraColor: 'rgba(148, 163, 184, 0.44)',
    ringColor: 'rgba(203, 213, 225, 0.36)',
    eqGradient: 'linear-gradient(180deg, #e2e8f0 0%, #64748b 60%, #334155 100%)',
    borderGlow: 'rgba(148, 163, 184, 0.38)',
    expressionSummary: 'Focused calm gaze',
  },
};

export const VALID_COMPANION_MOODS = new Set<CompanionMood>(
  Object.keys(COMPANION_MOOD_THEMES) as CompanionMood[],
);

export function normalizeCompanionMood(raw: unknown): CompanionMood {
  if (typeof raw !== 'string') return 'neutral';
  const clean = raw.trim().toLowerCase() as CompanionMood;
  return VALID_COMPANION_MOODS.has(clean) ? clean : 'neutral';
}

export function detectMoodFromText(text: string): CompanionMood | null {
  const s = text.trim();
  if (!s) return null;

  // Laughing / jokes
  if (/(haha|hehe|lol|lmao|rofl|🤣|😂|ചിരി|പൊട്ടിച്ചിരി|തമാശ കേട്ടോ|comedy|chiri|chrich|funny joke)/i.test(s)) {
    return 'laughing';
  }
  // Funny / playful teasing
  if (/(joke|funny|troll|meme|prank|thamaasha|thamasha|തമാശ|കൗമഡി|കോമഡി|കളിയാക്ക|chali)/i.test(s)) {
    return 'funny';
  }
  // Angry / annoyed / stubborn
  if (/(shut up|stupid|idiot|hate you|annoying|angry|furious|poda|podi|thenga|pottan|madi|veruppik|ദേഷ്യം|പിണങ്ങ|പൊക്കോട്ടെ|വെറുപ്പിക്ക)/i.test(s)) {
    return 'angry';
  }
  // Shy / blushing compliments
  if (/(blush|shy|cute girl|pretty|gorgeous|beautiful|azhaku|sundari|സൗന്ദര്യം|സുന്ദരി|നാണം|നാണമാക)/i.test(s)) {
    return 'shy';
  }
  // Romantic / flirty
  if (/(love you|miss you|darling|sweetheart|jaan|habibi|baby|sexy|flirt|romance|kiss|hug|പ്രണയം|ഇഷ്ടമാണ്|ഉമ്മ|ചക്കര|മുത്തേ|kalyanam|pranayam|ishtam)/i.test(s)) {
    return 'romantic';
  }
  // Loving / warm affection
  if (/(dear|sweety|ponne|mone|mole|sneham|സ്നേഹം|പൊന്നേ|പാവം|അള്ളാഹു|masha allah|മാഷാ അള്ളാ)/i.test(s)) {
    return 'loving';
  }
  // Sad / emotional comfort
  if (/(sad|cry|crying|lonely|hurt|depressed|heartbreak|sorry|upset|miss home|സങ്കടം|കരച്ചിൽ|വിഷമം|ഒറ്റക്ക്|സോറി|sankadam|vishamam)/i.test(s)) {
    return 'sad';
  }
  // Surprised
  if (/(omg|wow|whoa|really\?|unbelievable|shocked|what?!|അയ്യോ|സത്യമാണോ|ശരിക്കും|എന്റെ പൊന്നോ|enthada|sathyam)/i.test(s)) {
    return 'surprised';
  }
  // Excited
  if (/(awesome|amazing|yay|woohoo|superb|fantastic|excited|mass|poli|pwoli|പൊളി|അടിപൊളി|കിടു|സൂപ്പർ|ആവേശം)/i.test(s)) {
    return 'excited';
  }
  // Confusing / thinking
  if (/(confus|how does|why does|explain|calculate|meaning|think|doubt|മനസ്സിലായില്ല|എങ്ങനെ|എന്തുകൊണ്ട്|സംശയം|ആലോചിക്ക)/i.test(s)) {
    return 'thinking';
  }
  // Curious / interesting
  if (/(interesting|tell me more|wonder|curious|know about|history of|കൗതുകം|പറയൂ|അറിയണം)/i.test(s)) {
    return 'curious';
  }
  // Caring / reassuring
  if (/(take care|rest well|drink water|health|pain|fever|sleep well|ശ്രദ്ധിക്ക|മരുന്ന്|വിശ്രമിക്ക|പനി|വേദന)/i.test(s)) {
    return 'caring';
  }
  // Happy
  if (/(happy|glad|good morning|assalamu alaikum|alhamdulillah|great|nice|smile|സന്തോഷം|നല്ല|അസ്സലാമു അലൈക്കും|അൽഹംദുലില്ലാഹ്)/i.test(s)) {
    return 'happy';
  }
  // Serious
  if (/(serious|important|urgent|problem|law|court|emergency|ഗൗരവം|പ്രധാനം|അത്യാവശ്യം)/i.test(s)) {
    return 'serious';
  }
  return null;
}

export interface AnimalCatalogMeta {
  animalKey: string;
  displayName: string;
  malayalamName: string;
  soundLabel: string;
  tagline: string;
}

export const ANIMAL_CATALOG: Record<string, AnimalCatalogMeta> = {
  lion: {
    animalKey: 'lion',
    displayName: 'Lion',
    malayalamName: 'സിംഹം',
    soundLabel: 'Roar',
    tagline: 'King of the golden savannah',
  },
  elephant: {
    animalKey: 'elephant',
    displayName: 'Elephant',
    malayalamName: 'ആന',
    soundLabel: 'Trumpet',
    tagline: 'Gentle giant of the misty forest',
  },
  parrot: {
    animalKey: 'parrot',
    displayName: 'Parrot',
    malayalamName: 'തത്ത',
    soundLabel: 'Squawk',
    tagline: 'Bright emerald voice of the canopy',
  },
  dog: {
    animalKey: 'dog',
    displayName: 'Dog',
    malayalamName: 'നായ',
    soundLabel: 'Bark',
    tagline: 'Warm loyal best friend',
  },
  cat: {
    animalKey: 'cat',
    displayName: 'Cat',
    malayalamName: 'പൂച്ച',
    soundLabel: 'Meow',
    tagline: 'Soft, stylish, and curious',
  },
  cow: {
    animalKey: 'cow',
    displayName: 'Cow',
    malayalamName: 'പശു',
    soundLabel: 'Moo',
    tagline: 'Peaceful Kerala morning charm',
  },
  tiger: {
    animalKey: 'tiger',
    displayName: 'Tiger',
    malayalamName: 'കടുവ',
    soundLabel: 'Growl',
    tagline: 'Fierce stripes in twilight',
  },
  wolf: {
    animalKey: 'wolf',
    displayName: 'Wolf',
    malayalamName: 'ചെന്നായ',
    soundLabel: 'Howl',
    tagline: 'Wild call under silver moonlight',
  },
  rooster: {
    animalKey: 'rooster',
    displayName: 'Rooster',
    malayalamName: 'പൂവൻകോഴി',
    soundLabel: 'Crow',
    tagline: 'Dawn alarm across the village',
  },
  duck: {
    animalKey: 'duck',
    displayName: 'Duck',
    malayalamName: 'താറാവ്',
    soundLabel: 'Quack',
    tagline: 'Splashy rhythm on the pond',
  },
  frog: {
    animalKey: 'frog',
    displayName: 'Frog',
    malayalamName: 'തവള',
    soundLabel: 'Croak',
    tagline: 'Monsoon night chorus in Kerala',
  },
  goat: {
    animalKey: 'goat',
    displayName: 'Goat',
    malayalamName: 'ആട്',
    soundLabel: 'Bleat',
    tagline: 'Playful chatter on the hills',
  },
  sheep: {
    animalKey: 'sheep',
    displayName: 'Sheep',
    malayalamName: 'ചെമ്മരിയാട്',
    soundLabel: 'Baa',
    tagline: 'Soft call from green pastures',
  },
  horse: {
    animalKey: 'horse',
    displayName: 'Horse',
    malayalamName: 'കുതിര',
    soundLabel: 'Neigh',
    tagline: 'Spirited gallop on open plains',
  },
  monkey: {
    animalKey: 'monkey',
    displayName: 'Monkey',
    malayalamName: 'കുരങ്ങൻ',
    soundLabel: 'Chatter',
    tagline: 'Cheeky acrobat in the treetops',
  },
  owl: {
    animalKey: 'owl',
    displayName: 'Owl',
    malayalamName: 'മൂങ്ങ',
    soundLabel: 'Hoot',
    tagline: 'Quiet midnight forest watcher',
  },
  crow: {
    animalKey: 'crow',
    displayName: 'Crow',
    malayalamName: 'കാക്ക',
    soundLabel: 'Caw',
    tagline: 'Clever visitor on the coconut palm',
  },
  snake: {
    animalKey: 'snake',
    displayName: 'Snake',
    malayalamName: 'പാമ്പ്',
    soundLabel: 'Hiss',
    tagline: 'Silent glide through tall grass',
  },
  bird: {
    animalKey: 'bird',
    displayName: 'Songbird',
    malayalamName: 'കിളി',
    soundLabel: 'Chirp',
    tagline: 'Sweet morning melody in the breeze',
  },
};

const ANIMAL_ALIASES: Array<[RegExp, string]> = [
  [/\b(lion|simham)\b|സിംഹം|സിംഹത്തിന്റെ/i, 'lion'],
  [/\b(elephant|aana)\b|ആന|ആനയുടെ/i, 'elephant'],
  [/\b(parrot|thatha|tatha)\b|തത്ത|തത്തയുടെ/i, 'parrot'],
  [/\b(dog|puppy|naya|patti)\b|നായ|പട്ടി|നായയുടെ|പട്ടിയുടെ/i, 'dog'],
  [/\b(cat|kitten|poocha)\b|പൂച്ച|പൂച്ചയുടെ/i, 'cat'],
  [/\b(cow|pashu|cattle)\b|പശു|പശുവിന്റെ/i, 'cow'],
  [/\b(tiger|kaduva)\b|കടുവ/i, 'tiger'],
  [/\b(wolf|chennaya)\b|ചെന്നായ/i, 'wolf'],
  [/\b(rooster|cock|kozhi|poovan)\b|കോഴി|പൂവൻകോഴി/i, 'rooster'],
  [/\b(duck|tharavu)\b|താറാവ്/i, 'duck'],
  [/\b(frog|thavala)\b|തവള/i, 'frog'],
  [/\b(goat|aadu)\b|ആട്/i, 'goat'],
  [/\b(sheep|chemmeri)\b|ചെമ്മരിയാട്/i, 'sheep'],
  [/\b(horse|kuthira)\b|കുതിര/i, 'horse'],
  [/\b(monkey|kurangan)\b|കുരങ്ങൻ|കുരങ്ങ്/i, 'monkey'],
  [/\b(owl|moonga)\b|മൂങ്ങ/i, 'owl'],
  [/\b(crow|kaakka|kakka)\b|കാക്ക/i, 'crow'],
  [/\b(snake|pambu|paambu)\b|പാമ്പ്/i, 'snake'],
  [/\b(bird|kili|sparrow|cuckoo|koel)\b|കിളി|പക്ഷി|കുയിൽ/i, 'bird'],
];

export function resolveAnimalKey(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (ANIMAL_CATALOG[clean]) return clean;
  for (const [re, key] of ANIMAL_ALIASES) {
    if (re.test(raw)) return key;
  }
  return clean.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'bird';
}

export function buildAnimalMeta(rawAnimal: string): AnimalCatalogMeta {
  const key = resolveAnimalKey(rawAnimal);
  if (ANIMAL_CATALOG[key]) {
    return ANIMAL_CATALOG[key];
  }
  const title = rawAnimal.trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40) || 'Animal';
  return {
    animalKey: key,
    displayName: title,
    malayalamName: title,
    soundLabel: 'Call',
    tagline: 'Wildlife sound & visual showcase',
  };
}
