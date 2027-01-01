export type FestivalMotif =
  | 'islamic'
  | 'tricolor'
  | 'christmas'
  | 'kerala'
  | 'onam'
  | 'diwali'
  | 'holi'
  | 'newyear'
  | 'celebration';

export interface IndianFestival {
  id: string;
  name: string;
  malayalamName: string;
  greeting: string;
  promptNote: string;
  motif: FestivalMotif;
  accentPrimary: string;
  accentSecondary: string;
  glowColor: string;
  headerGradient: string;
  symbols: string[];
}

export interface IstDateTimeInfo {
  dateKey: string; // YYYY-MM-DD in IST
  monthDay: string; // MM-DD in IST
  weekday: string; // e.g. 'Friday'
  hour: number; // 0-23 in IST
  minute: number; // 0-59 in IST
  formattedTime: string; // e.g. '1:24 PM IST'
  isFriday: boolean;
  isFridayJummahWindow: boolean; // Friday 1:00 PM - 2:00 PM IST (extended gently to 12:45-2:15? Keep exact 1:00-2:00 + note)
  msUntilNextIstMidnight: number;
}

const FIXED_ANNUAL_FESTIVALS: Record<string, IndianFestival> = {
  '01-01': {
    id: 'new_year',
    name: 'New Year',
    malayalamName: 'പുതുവത്സരം',
    greeting: 'Happy New Year! പുതുവത്സരാശംസകൾ',
    promptNote: 'Today is New Year’s Day in India. Wish them warmly for a blessed, healthy, peaceful new year.',
    motif: 'newyear',
    accentPrimary: '#f43f5e',
    accentSecondary: '#c084fc',
    glowColor: 'rgba(244, 63, 94, 0.45)',
    headerGradient: 'linear-gradient(90deg, rgba(136,19,55,0.45), rgba(88,28,135,0.4), rgba(136,19,55,0.45))',
    symbols: ['✨', '✦', '✧'],
  },
  '01-14': {
    id: 'pongal_sankranti',
    name: 'Pongal / Makar Sankranti',
    malayalamName: 'പൊങ്കൽ / മകര സംക്രാന്തി',
    greeting: 'Happy Pongal & Makar Sankranti!',
    promptNote: 'Today is Pongal / Makar Sankranti — a harvest festival celebrated warmly across South and North India.',
    motif: 'kerala',
    accentPrimary: '#10b981',
    accentSecondary: '#f43f5e',
    glowColor: 'rgba(16, 185, 129, 0.42)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.45), rgba(136,19,55,0.3), rgba(6,78,59,0.45))',
    symbols: ['🌾', '✨', '🌿'],
  },
  '01-26': {
    id: 'republic_day',
    name: 'Republic Day',
    malayalamName: 'റിപ്പബ്ലിക് ദിനം',
    greeting: 'Happy Republic Day! ജയ് ഹിന്ദ്',
    promptNote: 'Today is India’s Republic Day (Jan 26), celebrating the Constitution of India adopted in 1950.',
    motif: 'tricolor',
    accentPrimary: '#f97316',
    accentSecondary: '#16a34a',
    glowColor: 'rgba(249, 115, 22, 0.35)',
    headerGradient: 'linear-gradient(90deg, rgba(234,88,12,0.42), rgba(255,255,255,0.18), rgba(22,163,74,0.42))',
    symbols: ['✦', '❖', '✧'],
  },
  '03-08': {
    id: 'womens_day',
    name: "International Women's Day",
    malayalamName: 'വനിതാ ദിനം',
    greeting: "Happy Women's Day!",
    promptNote: "Today is International Women's Day — celebrate respect, strength, and kindness.",
    motif: 'celebration',
    accentPrimary: '#ec4899',
    accentSecondary: '#a855f7',
    glowColor: 'rgba(236, 72, 153, 0.42)',
    headerGradient: 'linear-gradient(90deg, rgba(157,23,77,0.45), rgba(107,33,168,0.4), rgba(157,23,77,0.45))',
    symbols: ['🌸', '✨', '💗'],
  },
  '04-14': {
    id: 'vishu',
    name: 'Vishu',
    malayalamName: 'വിഷു',
    greeting: 'Vishu Ashamsakal! വിഷു ആശംസകൾ',
    promptNote: 'Today is Vishu in Kerala — wish warmth, harmony, prosperity, and share Kerala cultural warmth respectfully.',
    motif: 'kerala',
    accentPrimary: '#10b981',
    accentSecondary: '#fb7185',
    glowColor: 'rgba(16, 185, 129, 0.45)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.45), rgba(190,18,60,0.3), rgba(6,78,59,0.45))',
    symbols: ['🌼', '✨', '🌿'],
  },
  '05-01': {
    id: 'may_day',
    name: 'May Day',
    malayalamName: 'തൊഴിലാളി ദിനം',
    greeting: 'May Day Wishes! തൊഴിലാളി ദിനാശംസകൾ',
    promptNote: 'Today is International Workers’ Day / May Day. Honor hard work and dignity of labor.',
    motif: 'celebration',
    accentPrimary: '#e11d48',
    accentSecondary: '#fb7185',
    glowColor: 'rgba(225, 29, 72, 0.42)',
    headerGradient: 'linear-gradient(90deg, rgba(159,18,57,0.48), rgba(127,29,29,0.4), rgba(159,18,57,0.48))',
    symbols: ['✦', '❤', '✧'],
  },
  '08-15': {
    id: 'independence_day',
    name: 'Independence Day',
    malayalamName: 'സ്വാതന്ത്ര്യ ദിനം',
    greeting: 'Happy Independence Day! സ്വാതന്ത്ര്യ ദിനാശംസകൾ',
    promptNote: 'Today is India’s Independence Day (Aug 15). Share warm patriotic pride and unity wishes.',
    motif: 'tricolor',
    accentPrimary: '#f97316',
    accentSecondary: '#16a34a',
    glowColor: 'rgba(22, 163, 74, 0.38)',
    headerGradient: 'linear-gradient(90deg, rgba(234,88,12,0.42), rgba(255,255,255,0.18), rgba(22,163,74,0.42))',
    symbols: ['✦', '❖', '✧'],
  },
  '09-05': {
    id: 'teachers_day',
    name: "Teachers' Day",
    malayalamName: 'അധ്യാപക ദിനം',
    greeting: "Happy Teachers' Day! അധ്യാപക ദിനാശംസകൾ",
    promptNote: "Today is Teachers' Day in India (birth anniversary of Dr. Sarvepalli Radhakrishnan).",
    motif: 'celebration',
    accentPrimary: '#38bdf8',
    accentSecondary: '#f43f5e',
    glowColor: 'rgba(56, 189, 248, 0.4)',
    headerGradient: 'linear-gradient(90deg, rgba(12,74,110,0.45), rgba(136,19,55,0.35), rgba(12,74,110,0.45))',
    symbols: ['📚', '✨', '✦'],
  },
  '10-02': {
    id: 'gandhi_jayanti',
    name: 'Gandhi Jayanti',
    malayalamName: 'ഗാന്ധി ജയന്തി',
    greeting: 'Gandhi Jayanti Wishes — സമാധാനവും സ്നേഹവും',
    promptNote: 'Today is Gandhi Jayanti (Oct 2), remembering peace, truth, and non-violence.',
    motif: 'tricolor',
    accentPrimary: '#f97316',
    accentSecondary: '#16a34a',
    glowColor: 'rgba(255, 255, 255, 0.3)',
    headerGradient: 'linear-gradient(90deg, rgba(234,88,12,0.34), rgba(255,255,255,0.18), rgba(22,163,74,0.34))',
    symbols: ['🕊️', '✦', '✧'],
  },
  '11-01': {
    id: 'kerala_piravi',
    name: 'Kerala Piravi',
    malayalamName: 'കേരള പിറവി',
    greeting: 'കേരള പിറവി ആശംസകൾ!',
    promptNote: 'Today is Kerala Piravi (Nov 1), celebrating the formation of Kerala in 1956! Speak proudly about Kerala’s unity, nature, and Malabar heritage.',
    motif: 'kerala',
    accentPrimary: '#10b981',
    accentSecondary: '#34d399',
    glowColor: 'rgba(16, 185, 129, 0.5)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.55), rgba(16,185,129,0.32), rgba(6,78,59,0.55))',
    symbols: ['🌴', '✨', '🌿'],
  },
  '11-14': {
    id: 'childrens_day',
    name: "Children's Day",
    malayalamName: 'ശിശുദിനം',
    greeting: "Happy Children's Day! ശിശുദിനാശംസകൾ",
    promptNote: "Today is Children's Day in India.",
    motif: 'celebration',
    accentPrimary: '#f43f5e',
    accentSecondary: '#38bdf8',
    glowColor: 'rgba(244, 63, 94, 0.42)',
    headerGradient: 'linear-gradient(90deg, rgba(190,18,60,0.42), rgba(14,116,144,0.35), rgba(190,18,60,0.42))',
    symbols: ['🌹', '✨', '✦'],
  },
  '12-25': {
    id: 'christmas',
    name: 'Christmas',
    malayalamName: 'ക്രിസ്മസ്',
    greeting: 'Merry Christmas! ക്രിസ്മസ് ആശംസകൾ',
    promptNote: 'Today is Christmas (Dec 25). Wish everyone warmth, peace, love, and joyful Christmas greetings respectfully.',
    motif: 'christmas',
    accentPrimary: '#ef4444',
    accentSecondary: '#10b981',
    glowColor: 'rgba(16, 185, 129, 0.48)',
    headerGradient: 'linear-gradient(90deg, rgba(153,27,27,0.52), rgba(6,78,59,0.48), rgba(153,27,27,0.52))',
    symbols: ['❄️', '🎄', '✨'],
  },
};

const LUNAR_FESTIVALS_BY_DATE: Record<string, IndianFestival> = {
  // Islamic & Indian Festivals (2025 - 2027, IST)
  '2025-03-01': ramadanStartFestival(),
  '2026-02-18': ramadanStartFestival(),
  '2027-02-08': ramadanStartFestival(),

  '2025-03-14': holiFestival(),
  '2026-03-04': holiFestival(),
  '2027-03-22': holiFestival(),

  '2025-03-31': eidUlFitrFestival(),
  '2026-03-20': eidUlFitrFestival(),
  '2027-03-10': eidUlFitrFestival(),

  '2025-06-07': eidUlAdhaFestival(),
  '2026-05-27': eidUlAdhaFestival(),
  '2027-05-16': eidUlAdhaFestival(),

  '2025-06-27': islamicNewYearFestival(),
  '2026-06-17': islamicNewYearFestival(),
  '2027-06-06': islamicNewYearFestival(),

  '2025-07-06': ashuraFestival(),
  '2026-06-26': ashuraFestival(),
  '2027-06-15': ashuraFestival(),

  '2025-09-05': onamFestival(),
  '2026-08-26': onamAndMiladFestival(),
  '2027-08-15': miladUnNabiFestival(),
  '2027-09-12': onamFestival(),

  '2025-10-20': diwaliFestival(),
  '2026-11-08': diwaliFestival(),
  '2027-10-29': diwaliFestival(),
};

function ramadanStartFestival(): IndianFestival {
  return {
    id: 'ramadan',
    name: 'Ramadan Mubarak',
    malayalamName: 'റമദാൻ മുബാറക്',
    greeting: 'Ramadan Mubarak! റമദാൻ മുബാറക്',
    promptNote: 'Today marks the blessed beginning of Ramadan. Greet warmly with Ramadan Mubarak, share short spiritual encouragement about patience, Quran, charity, and dua — respectfully stopping if the user prefers another topic.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#34d399',
    glowColor: 'rgba(16, 185, 129, 0.55)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.58), rgba(16,185,129,0.34), rgba(6,78,59,0.58))',
    symbols: ['🌙', '✨', '☪'],
  };
}

function eidUlFitrFestival(): IndianFestival {
  return {
    id: 'eid_ul_fitr',
    name: 'Eid al-Fitr',
    malayalamName: 'ചെറിയ പെരുന്നാൾ — ഈദ് മുബാറക്',
    greeting: 'Eid Mubarak! ഈദ് മുബാറക്',
    promptNote: 'Today is Eid al-Fitr (ചെറിയ പെരുന്നാൾ)! Celebrate warmly with Eid Mubarak, Alhamdulillah, joyful Malabar warmth, family love, and biryani/pathiri vibe.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#6ee7b7',
    glowColor: 'rgba(16, 185, 129, 0.6)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.62), rgba(5,150,105,0.4), rgba(6,78,59,0.62))',
    symbols: ['🌙', '✨', '⭐'],
  };
}

function eidUlAdhaFestival(): IndianFestival {
  return {
    id: 'eid_ul_adha',
    name: 'Eid al-Adha',
    malayalamName: 'ബലിപെരുന്നാൾ — ഈദ് മുബാറക്',
    greeting: 'Eid Mubarak! ബലിപെരുന്നാൾ ആശംസകൾ',
    promptNote: 'Today is Eid al-Adha (ബലിപെരുന്നാൾ)! Share heartfelt Eid Mubarak wishes highlighting sacrifice, charity, kindness, and gratitude to Allah.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#34d399',
    glowColor: 'rgba(16, 185, 129, 0.58)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.6), rgba(16,185,129,0.36), rgba(6,78,59,0.6))',
    symbols: ['🌙', '✨', '⭐'],
  };
}

function islamicNewYearFestival(): IndianFestival {
  return {
    id: 'islamic_new_year',
    name: 'Hijri New Year',
    malayalamName: 'ഹിജ്റ പുതുവത്സരം',
    greeting: 'Happy Hijri New Year!',
    promptNote: 'Today is Islamic (Hijri) New Year (Muharram 1). Offer warm prayers for peace, barakah, and guidance.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#38bdf8',
    glowColor: 'rgba(16, 185, 129, 0.48)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.52), rgba(12,74,110,0.42), rgba(6,78,59,0.52))',
    symbols: ['🌙', '✦', '✨'],
  };
}

function ashuraFestival(): IndianFestival {
  return {
    id: 'ashura',
    name: 'Day of Ashura',
    malayalamName: 'ആശൂറാഅ് ദിനം',
    greeting: 'Day of Ashura — സ്മരണയും പ്രാർത്ഥനയും',
    promptNote: 'Today is the Day of Ashura (Muharram 10). Keep the tone dignified, reflective, and knowledgeable.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#94a3b8',
    glowColor: 'rgba(16, 185, 129, 0.4)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.5), rgba(30,41,59,0.5), rgba(6,78,59,0.5))',
    symbols: ['🌙', '✧', '✦'],
  };
}

function miladUnNabiFestival(): IndianFestival {
  return {
    id: 'milad_un_nabi',
    name: 'Milad-un-Nabi',
    malayalamName: 'നബിദിനം',
    greeting: 'ഈദ് മിലാദ് ആശംസകൾ — നബിദിനം',
    promptNote: 'Today is Milad-un-Nabi (നബിദിനം). Speak with deep love, respect, and knowledge about Prophet Muhammad (peace be upon him), mercy, kindness, and character.',
    motif: 'islamic',
    accentPrimary: '#10b981',
    accentSecondary: '#6ee7b7',
    glowColor: 'rgba(16, 185, 129, 0.56)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.6), rgba(16,185,129,0.34), rgba(6,78,59,0.6))',
    symbols: ['🌙', '✨', '☪'],
  };
}

function onamAndMiladFestival(): IndianFestival {
  return {
    id: 'onam_milad',
    name: 'Onam & Milad-un-Nabi',
    malayalamName: 'തിരുവോണം & നബിദിനം',
    greeting: 'ഓണാശംസകളും നബിദിനാശംസകളും!',
    promptNote: 'Today is BOTH Thiruvonam (Onam) and Milad-un-Nabi (നബിദിനം) in Kerala! Celebrate Kerala’s beautiful harmony, unity, love, and kindness.',
    motif: 'onam',
    accentPrimary: '#10b981',
    accentSecondary: '#f43f5e',
    glowColor: 'rgba(16, 185, 129, 0.55)',
    headerGradient: 'linear-gradient(90deg, rgba(6,78,59,0.56), rgba(190,18,60,0.35), rgba(6,78,59,0.56))',
    symbols: ['🌙', '🌺', '✨'],
  };
}

function onamFestival(): IndianFestival {
  return {
    id: 'onam',
    name: 'Onam (Thiruvonam)',
    malayalamName: 'തിരുവോണം',
    greeting: 'Onashamsakal! ഓണാശംസകൾ',
    promptNote: 'Today is Thiruvonam (Onam) in Kerala! Share joyful Malabar harmony wishes, Kerala unity, sadya & pookkalam warmth.',
    motif: 'onam',
    accentPrimary: '#10b981',
    accentSecondary: '#ec4899',
    glowColor: 'rgba(236, 72, 153, 0.45)',
    headerGradient: 'linear-gradient(90deg, rgba(157,23,77,0.42), rgba(6,78,59,0.42), rgba(157,23,77,0.42))',
    symbols: ['🌺', '🌸', '✨'],
  };
}

function holiFestival(): IndianFestival {
  return {
    id: 'holi',
    name: 'Holi',
    malayalamName: 'ഹോളി',
    greeting: 'Happy Holi! ഹോളി ആശംസകൾ',
    promptNote: 'Today is Holi — India’s festival of colors and joy. Share respectful warm wishes.',
    motif: 'holi',
    accentPrimary: '#ec4899',
    accentSecondary: '#06b6d4',
    glowColor: 'rgba(236, 72, 153, 0.48)',
    headerGradient: 'linear-gradient(90deg, rgba(219,39,119,0.42), rgba(14,165,233,0.38), rgba(16,185,129,0.38))',
    symbols: ['🎨', '🌸', '✨'],
  };
}

function diwaliFestival(): IndianFestival {
  return {
    id: 'diwali',
    name: 'Diwali',
    malayalamName: 'ദീപാവലി',
    greeting: 'Happy Diwali! ദീപാവലി ആശംസകൾ',
    promptNote: 'Today is Diwali — India’s festival of lights. Share warm respectful wishes of light, peace, and happiness.',
    motif: 'diwali',
    accentPrimary: '#f43f5e',
    accentSecondary: '#ec4899',
    glowColor: 'rgba(244, 63, 94, 0.5)',
    headerGradient: 'linear-gradient(90deg, rgba(136,19,55,0.52), rgba(225,29,72,0.34), rgba(136,19,55,0.52))',
    symbols: ['🪔', '✨', '✦'],
  };
}

export function getIstDateTimeInfo(now: Date = new Date()): IstDateTimeInfo {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = map['year'] || '2026';
  const month = map['month'] || '01';
  const day = map['day'] || '01';
  const weekday = map['weekday'] || 'Monday';
  const hourRaw = Number(map['hour'] || '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(map['minute'] || '0');
  const second = Number(map['second'] || '0');

  const h12 = hour % 12 || 12;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const formattedTime = `${h12}:${String(minute).padStart(2, '0')} ${ampm} IST`;

  const secondsElapsedToday = hour * 3600 + minute * 60 + second;
  const msUntilNextIstMidnight = Math.max(1000, (86400 - secondsElapsedToday) * 1000);

  const isFriday = weekday === 'Friday';
  // Friday 1:00 PM - 2:00 PM IST (inclusive of 13:00 through 14:00)
  const isFridayJummahWindow = isFriday && (hour === 13 || (hour === 14 && minute === 0));

  return {
    dateKey: `${year}-${month}-${day}`,
    monthDay: `${month}-${day}`,
    weekday,
    hour,
    minute,
    formattedTime,
    isFriday,
    isFridayJummahWindow,
    msUntilNextIstMidnight,
  };
}

/**
 * Returns the active Indian special-day festival for the current IST calendar date.
 * Automatically returns null strictly after 11:59 PM IST when the next day has no festival.
 */
export function getActiveIndianFestival(now: Date = new Date()): IndianFestival | null {
  const ist = getIstDateTimeInfo(now);
  return LUNAR_FESTIVALS_BY_DATE[ist.dateKey] ?? FIXED_ANNUAL_FESTIVALS[ist.monthDay] ?? null;
}
