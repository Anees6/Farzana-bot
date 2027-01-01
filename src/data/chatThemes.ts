export interface ChatThemeStyle {
  id: number;
  name: string;
  category: 'dark' | 'light' | 'malabar' | 'romantic' | 'glass' | 'vibrant' | 'minimal';
  isLight: boolean;
  swatch: string;
  wallpaperStyle: string;
  headerBg: string;
  userBubbleBg: string;
  userBubbleText: string;
  botBubbleBg: string;
  botBubbleText: string;
  botBubbleBorder: string;
  inputBg: string;
  inputBorder: string;
  accentHex: string;
  dividerColor: string;
  metaText: string;
}

type ThemeSeed = [
  name: string,
  category: ChatThemeStyle['category'],
  isLight: boolean,
  wallpaper: string,
  headerBg: string,
  userBg: string,
  botBg: string,
  accent: string,
  botBorder?: string,
];

const SEEDS: ThemeSeed[] = [
  // 1-10: Classic & Signature Malabar / Ruby
  ['Ruby Midnight', 'dark', false, 'linear-gradient(160deg,#1a060b 0%,#0f0407 55%,#1f0810 100%)', 'rgba(28,7,13,0.92)', 'linear-gradient(135deg,#be123c,#881337)', 'rgba(255,255,255,0.08)', '#fb7185'],
  ['Kozhikode Dusk', 'malabar', false, 'linear-gradient(160deg,#1b1024 0%,#2a1026 52%,#140b18 100%)', 'rgba(30,15,38,0.92)', 'linear-gradient(135deg,#a21caf,#6b21a8)', 'rgba(255,255,255,0.08)', '#f0abfc'],
  ['Malappuram Emerald', 'malabar', false, 'linear-gradient(160deg,#051a14 0%,#062c22 50%,#04120e 100%)', 'rgba(5,32,24,0.92)', 'linear-gradient(135deg,#059669,#047857)', 'rgba(255,255,255,0.08)', '#6ee7b7'],
  ['Wayanad Mist', 'malabar', false, 'linear-gradient(160deg,#0c1f1c 0%,#122b26 55%,#091513 100%)', 'rgba(12,31,28,0.92)', 'linear-gradient(135deg,#0d9488,#0f766e)', 'rgba(255,255,255,0.09)', '#5eead4'],
  ['Beypore Ocean', 'malabar', false, 'linear-gradient(160deg,#061321 0%,#0b2540 55%,#040c16 100%)', 'rgba(6,22,38,0.92)', 'linear-gradient(135deg,#0284c7,#0369a1)', 'rgba(255,255,255,0.08)', '#7dd3fc'],
  ['Monsoon Slate', 'dark', false, 'linear-gradient(160deg,#0f172a 0%,#1e293b 55%,#0b1120 100%)', 'rgba(15,23,42,0.92)', 'linear-gradient(135deg,#334155,#1e293b)', 'rgba(255,255,255,0.07)', '#94a3b8'],
  ['Jummah Serenity', 'malabar', false, 'linear-gradient(160deg,#071a16 0%,#0d2e26 50%,#061310 100%)', 'rgba(7,30,24,0.92)', 'linear-gradient(135deg,#10b981,#065f46)', 'rgba(236,253,245,0.09)', '#34d399'],
  ['Obsidian Noir', 'dark', false, 'linear-gradient(160deg,#09090b 0%,#18181b 60%,#050507 100%)', 'rgba(12,12,15,0.94)', 'linear-gradient(135deg,#3f3f46,#27272a)', 'rgba(255,255,255,0.07)', '#e4e4e7'],
  ['Velvet Plum', 'romantic', false, 'linear-gradient(160deg,#1d091f 0%,#351038 55%,#140616 100%)', 'rgba(34,11,36,0.92)', 'linear-gradient(135deg,#db2777,#9d174d)', 'rgba(255,255,255,0.08)', '#f472b6'],
  ['Rosewood Silk', 'romantic', false, 'linear-gradient(160deg,#230a12 0%,#3b101e 55%,#16060b 100%)', 'rgba(38,10,19,0.92)', 'linear-gradient(135deg,#e11d48,#9f1239)', 'rgba(255,241,242,0.08)', '#fda4af'],

  // 11-20: Soft Light & Airy
  ['Pearl Day', 'light', true, 'linear-gradient(160deg,#f8fafc 0%,#f1f5f9 60%,#e2e8f0 100%)', 'rgba(255,255,255,0.92)', 'linear-gradient(135deg,#be123c,#9f1239)', '#ffffff', '#be123c', '#e2e8f0'],
  ['Cotton Cloud', 'light', true, 'linear-gradient(160deg,#ffffff 0%,#f3f4f6 60%,#e5e7eb 100%)', 'rgba(255,255,255,0.94)', 'linear-gradient(135deg,#1d4ed8,#1e40af)', '#ffffff', '#1d4ed8', '#e5e7eb'],
  ['Blush Petal', 'light', true, 'linear-gradient(160deg,#fff1f2 0%,#ffe4e6 60%,#fecdd3 100%)', 'rgba(255,241,242,0.92)', 'linear-gradient(135deg,#e11d48,#be123c)', '#ffffff', '#e11d48', '#fecdd3'],
  ['Mint Breeze', 'light', true, 'linear-gradient(160deg,#ecfdf5 0%,#d1fae5 60%,#a7f3d0 100%)', 'rgba(236,253,245,0.92)', 'linear-gradient(135deg,#059669,#047857)', '#ffffff', '#059669', '#a7f3d0'],
  ['Sky Paper', 'light', true, 'linear-gradient(160deg,#f0f9ff 0%,#e0f2fe 60%,#bae6fd 100%)', 'rgba(240,249,255,0.92)', 'linear-gradient(135deg,#0284c7,#0369a1)', '#ffffff', '#0284c7', '#bae6fd'],
  ['Lavender Fog', 'light', true, 'linear-gradient(160deg,#faf5ff 0%,#f3e8ff 60%,#e9d5ff 100%)', 'rgba(250,245,255,0.92)', 'linear-gradient(135deg,#7c3aed,#6d28d9)', '#ffffff', '#7c3aed', '#e9d5ff'],
  ['Cream Linen', 'light', true, 'linear-gradient(160deg,#fafaf9 0%,#f5f5f4 60%,#e7e5e4 100%)', 'rgba(250,250,249,0.92)', 'linear-gradient(135deg,#44403c,#292524)', '#ffffff', '#57534e', '#d6d3d1'],
  ['Seafoam Calm', 'light', true, 'linear-gradient(160deg,#f0fdfa 0%,#ccfbf1 60%,#99f6e4 100%)', 'rgba(240,253,250,0.92)', 'linear-gradient(135deg,#0f766e,#115e59)', '#ffffff', '#0d9488', '#99f6e4'],
  ['Sakura Soft', 'light', true, 'linear-gradient(160deg,#fdf2f8 0%,#fce7f3 60%,#fbcfe8 100%)', 'rgba(253,242,248,0.92)', 'linear-gradient(135deg,#db2777,#be185d)', '#ffffff', '#db2777', '#fbcfe8'],
  ['Frost Minimal', 'minimal', true, 'linear-gradient(160deg,#eef2ff 0%,#e0e7ff 60%,#c7d2fe 100%)', 'rgba(238,242,255,0.92)', 'linear-gradient(135deg,#4338ca,#3730a3)', '#ffffff', '#4f46e5', '#c7d2fe'],

  // 21-30: Glass & Modern Gradients
  ['Crystal Indigo', 'glass', false, 'linear-gradient(145deg,#0f102b 0%,#1d1f52 50%,#0b0c21 100%)', 'rgba(20,22,58,0.86)', 'linear-gradient(135deg,#6366f1,#4f46e5)', 'rgba(255,255,255,0.1)', '#a5b4fc'],
  ['Aurora Teal', 'glass', false, 'linear-gradient(145deg,#051e22 0%,#0f3d44 50%,#082032 100%)', 'rgba(8,36,42,0.86)', 'linear-gradient(135deg,#06b6d4,#0891b2)', 'rgba(255,255,255,0.1)', '#67e8f9'],
  ['Glass Berry', 'glass', false, 'linear-gradient(145deg,#1d0d24 0%,#3a1340 52%,#160b24 100%)', 'rgba(35,14,42,0.86)', 'linear-gradient(135deg,#c026d3,#9333ea)', 'rgba(255,255,255,0.1)', '#e879f9'],
  ['Smoked Quartz', 'glass', false, 'linear-gradient(145deg,#18181b 0%,#27272a 55%,#111827 100%)', 'rgba(24,24,27,0.88)', 'linear-gradient(135deg,#52525b,#3f3f46)', 'rgba(255,255,255,0.09)', '#d4d4d8'],
  ['Midnight Sapphire', 'glass', false, 'linear-gradient(145deg,#08142e 0%,#102a61 52%,#060e20 100%)', 'rgba(10,24,54,0.88)', 'linear-gradient(135deg,#2563eb,#1d4ed8)', 'rgba(255,255,255,0.09)', '#93c5fd'],
  ['Cyan Mist', 'glass', false, 'linear-gradient(145deg,#061c24 0%,#0e3a4a 52%,#041218 100%)', 'rgba(8,32,42,0.88)', 'linear-gradient(135deg,#0ea5e9,#0284c7)', 'rgba(255,255,255,0.09)', '#38bdf8'],
  ['Deep Amethyst', 'glass', false, 'linear-gradient(145deg,#150b29 0%,#2b1654 52%,#0e071c 100%)', 'rgba(24,12,48,0.88)', 'linear-gradient(135deg,#8b5cf6,#6d28d9)', 'rgba(255,255,255,0.09)', '#c4b5fd'],
  ['Prism Forest', 'glass', false, 'linear-gradient(145deg,#071c12 0%,#13422b 52%,#05120c 100%)', 'rgba(10,36,24,0.88)', 'linear-gradient(135deg,#22c55e,#15803d)', 'rgba(255,255,255,0.09)', '#86efac'],
  ['Steel Violet', 'glass', false, 'linear-gradient(145deg,#151828 0%,#2a2447 52%,#0f111c 100%)', 'rgba(24,24,42,0.88)', 'linear-gradient(135deg,#7e22ce,#581c87)', 'rgba(255,255,255,0.09)', '#d8b4fe'],
  ['Opal Dark', 'glass', false, 'linear-gradient(145deg,#0d1b1e 0%,#1e2f38 52%,#161c2e 100%)', 'rgba(15,28,34,0.88)', 'linear-gradient(135deg,#14b8a6,#0f766e)', 'rgba(255,255,255,0.09)', '#5eead4'],

  // 31-40: Vibrant & Playful (No harsh yellow!)
  ['Electric Coral', 'vibrant', false, 'linear-gradient(150deg,#24090e 0%,#45121d 55%,#17060a 100%)', 'rgba(40,10,17,0.92)', 'linear-gradient(135deg,#f43f5e,#e11d48)', 'rgba(255,255,255,0.09)', '#fb7185'],
  ['Neon Magenta', 'vibrant', false, 'linear-gradient(150deg,#1f0721 0%,#3f0d44 55%,#140416 100%)', 'rgba(36,8,39,0.92)', 'linear-gradient(135deg,#ec4899,#db2777)', 'rgba(255,255,255,0.09)', '#f472b6'],
  ['Cyber Aqua', 'vibrant', false, 'linear-gradient(150deg,#031922 0%,#063547 55%,#021017 100%)', 'rgba(4,28,38,0.92)', 'linear-gradient(135deg,#06b6d4,#0284c7)', 'rgba(255,255,255,0.09)', '#22d3ee'],
  ['Royal Cobalt', 'vibrant', false, 'linear-gradient(150deg,#071333 0%,#10296e 55%,#040c21 100%)', 'rgba(8,22,58,0.92)', 'linear-gradient(135deg,#3b82f6,#1d4ed8)', 'rgba(255,255,255,0.09)', '#60a5fa'],
  ['Emerald Pulse', 'vibrant', false, 'linear-gradient(150deg,#041c13 0%,#0a402c 55%,#03120c 100%)', 'rgba(6,34,24,0.92)', 'linear-gradient(135deg,#10b981,#047857)', 'rgba(255,255,255,0.09)', '#34d399'],
  ['Violet Spark', 'vibrant', false, 'linear-gradient(150deg,#16092e 0%,#301266 55%,#0d051c 100%)', 'rgba(24,10,52,0.92)', 'linear-gradient(135deg,#9333ea,#6d28d9)', 'rgba(255,255,255,0.09)', '#c084fc'],
  ['Crimson Wave', 'vibrant', false, 'linear-gradient(150deg,#260509 0%,#4f0b14 55%,#170306 100%)', 'rgba(42,6,11,0.92)', 'linear-gradient(135deg,#dc2626,#991b1b)', 'rgba(255,255,255,0.09)', '#f87171'],
  ['Turquoise Lagoon', 'vibrant', false, 'linear-gradient(150deg,#041f1e 0%,#0a4744 55%,#031413 100%)', 'rgba(6,38,36,0.92)', 'linear-gradient(135deg,#14b8a6,#0d9488)', 'rgba(255,255,255,0.09)', '#2dd4bf'],
  ['Berry Fusion', 'vibrant', false, 'linear-gradient(150deg,#21081b 0%,#451238 55%,#140511 100%)', 'rgba(38,10,32,0.92)', 'linear-gradient(135deg,#e879f9,#a21caf)', 'rgba(255,255,255,0.09)', '#f0abfc'],
  ['Midnight Orchid', 'vibrant', false, 'linear-gradient(150deg,#1a0b24 0%,#38174d 55%,#100617 100%)', 'rgba(30,12,42,0.92)', 'linear-gradient(135deg,#a855f7,#7e22ce)', 'rgba(255,255,255,0.09)', '#d8b4fe'],

  // 41-50: Calm Minimal & Romantic Shades
  ['Carbon Clean', 'minimal', false, 'linear-gradient(160deg,#111111 0%,#1c1c1c 60%,#0a0a0a 100%)', 'rgba(18,18,18,0.94)', 'linear-gradient(135deg,#e11d48,#9f1239)', 'rgba(255,255,255,0.07)', '#fb7185'],
  ['Nordic Frost', 'minimal', false, 'linear-gradient(160deg,#171c26 0%,#232b3b 60%,#11151d 100%)', 'rgba(23,28,38,0.94)', 'linear-gradient(135deg,#5e81ac,#4c6a92)', 'rgba(255,255,255,0.08)', '#88c0d0'],
  ['Charcoal Rose', 'romantic', false, 'linear-gradient(160deg,#1a1417 0%,#2b1f25 60%,#120e10 100%)', 'rgba(28,20,24,0.94)', 'linear-gradient(135deg,#be185d,#831843)', 'rgba(255,255,255,0.08)', '#f472b6'],
  ['Soft Slate', 'minimal', false, 'linear-gradient(160deg,#1e232a 0%,#2c333d 60%,#161a1f 100%)', 'rgba(30,35,42,0.94)', 'linear-gradient(135deg,#475569,#334155)', 'rgba(255,255,255,0.08)', '#cbd5e1'],
  ['Deep Pine', 'malabar', false, 'linear-gradient(160deg,#091713 0%,#112b23 60%,#06100d 100%)', 'rgba(10,26,21,0.94)', 'linear-gradient(135deg,#15803d,#166534)', 'rgba(255,255,255,0.08)', '#4ade80'],
  ['Moonlit Blue', 'romantic', false, 'linear-gradient(160deg,#0a1224 0%,#142342 60%,#070d1a 100%)', 'rgba(11,19,38,0.94)', 'linear-gradient(135deg,#4f46e5,#3730a3)', 'rgba(255,255,255,0.08)', '#818cf8'],
  ['Velvet Cherry', 'romantic', false, 'linear-gradient(160deg,#1f070e 0%,#3d0d1c 60%,#140409 100%)', 'rgba(35,8,16,0.94)', 'linear-gradient(135deg,#be123c,#881337)', 'rgba(255,255,255,0.08)', '#fda4af'],
  ['Plum Twilight', 'romantic', false, 'linear-gradient(160deg,#190d1f 0%,#30183c 60%,#100814 100%)', 'rgba(28,14,35,0.94)', 'linear-gradient(135deg,#9d174d,#701a75)', 'rgba(255,255,255,0.08)', '#f9a8d4'],
  ['Pure Graphite', 'minimal', false, 'linear-gradient(160deg,#141417 0%,#222226 60%,#0c0c0e 100%)', 'rgba(20,20,23,0.94)', 'linear-gradient(135deg,#0f766e,#115e59)', 'rgba(255,255,255,0.07)', '#5eead4'],
  ['Starlight Ink', 'dark', false, 'linear-gradient(160deg,#090d1a 0%,#131c36 60%,#05070f 100%)', 'rgba(10,15,30,0.94)', 'linear-gradient(135deg,#be123c,#6d28d9)', 'rgba(255,255,255,0.08)', '#f472b6'],
];

export const CHAT_THEMES: ChatThemeStyle[] = SEEDS.map((seed, idx) => {
  const [name, category, isLight, wallpaperStyle, headerBg, userBubbleBg, botBubbleBg, accentHex, botBorder] = seed;
  return {
    id: idx + 1,
    name,
    category,
    isLight,
    swatch: userBubbleBg,
    wallpaperStyle,
    headerBg,
    userBubbleBg,
    userBubbleText: '#ffffff',
    botBubbleBg,
    botBubbleText: isLight ? '#0f172a' : '#f8fafc',
    botBubbleBorder: botBorder || (isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)'),
    inputBg: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.07)',
    inputBorder: isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.14)',
    accentHex,
    dividerColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)',
    metaText: isLight ? '#475569' : 'rgba(255,255,255,0.58)',
  };
});

export function getChatThemeById(id: number | null | undefined): ChatThemeStyle {
  return CHAT_THEMES.find((t) => t.id === id) ?? CHAT_THEMES[0]!;
}
