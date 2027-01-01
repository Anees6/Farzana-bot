import { Type } from '@google/genai';
import { ai } from './gemini.ts';
import { mergeIntelligenceProfile } from '../db/repository.ts';

export interface LearnedProfilePatch {
  interests?: string[];
  favouriteTopics?: string[];
  communicationStyle?: string;
  preferredLanguage?: string;
  personalityTraits?: string[];
  favouriteActivities?: string[];
  frequentlyDiscussedSubjects?: string[];
  preferredResponseStyle?: string;
  emotionalPreferences?: string[];
  enjoyedTopics?: string[];
  flirtComfortLevel?: 'low' | 'playful' | 'romantic';
  personalizationSummary?: string;
}

const LEARNING_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    interests: { type: Type.ARRAY, items: { type: Type.STRING } },
    favouriteTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
    communicationStyle: {
      type: Type.STRING,
      description: 'One of: friendly, humorous, professional, casual, romantic, warm, caring',
    },
    preferredLanguage: {
      type: Type.STRING,
      description: 'e.g. ml, en, manglish',
    },
    personalityTraits: { type: Type.ARRAY, items: { type: Type.STRING } },
    favouriteActivities: { type: Type.ARRAY, items: { type: Type.STRING } },
    frequentlyDiscussedSubjects: { type: Type.ARRAY, items: { type: Type.STRING } },
    preferredResponseStyle: {
      type: Type.STRING,
      description: 'One of: concise, balanced, detailed, playful',
    },
    emotionalPreferences: { type: Type.ARRAY, items: { type: Type.STRING } },
    enjoyedTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
    flirtComfortLevel: {
      type: Type.STRING,
      description: 'One of: low, playful, romantic',
    },
    personalizationSummary: {
      type: Type.STRING,
      description: '1-2 short neutral sentences describing how the AI should adapt to this user.',
    },
  },
};

export function makeProfileKey(params: {
  userId?: number | null;
  guestSessionId?: string | null;
}): string {
  if (params.userId && Number.isInteger(params.userId) && params.userId > 0) {
    return `user:${params.userId}`;
  }
  const cleanGuest = (params.guestSessionId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return `guest:${cleanGuest || 'anon'}`;
}

export async function learnFromConversationAsync(params: {
  userId?: number | null;
  guestSessionId?: string | null;
  displayName?: string | null;
  messages: Array<{ role: string; content: string }>;
  incrementConversation?: boolean;
}): Promise<void> {
  const cleanMsgs = params.messages
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 400),
    }))
    .filter((m) => m.content.length >= 2)
    .slice(-14);

  if (cleanMsgs.length === 0) return;

  const profileKey = makeProfileKey({
    userId: params.userId,
    guestSessionId: params.guestSessionId,
  });

  // Never extract or store passwords, OTPs, phone numbers, or sensitive secrets in memory
  const transcript = cleanMsgs
    .map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.content}`)
    .join('\n');

  let patch: LearnedProfilePatch = {};
  try {
    const resp = await ai.models.generateContent({
      model: 'gemini-helium',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyze ONLY this single user's conversation snippets and extract useful long-term personalization preferences.
Rules:
- NEVER store passwords, OTPs, credit card numbers, private tokens, or secret credentials.
- Only include facts or styles genuinely evidenced by the conversation.
- Return empty arrays when unsure.
- Keep each item short (1-4 words).
- If the user clearly enjoys playful/flirty/romantic banter, set flirtComfortLevel to "playful" or "romantic"; if formal/serious, set "low".

Conversation:
${transcript}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: LEARNING_SCHEMA,
        temperature: 0.2,
      },
    });
    const raw = (resp.text || '').trim();
    if (raw) {
      const parsed = JSON.parse(raw) as LearnedProfilePatch;
      patch = parsed;
    }
  } catch (err) {
    console.warn('User learning extraction skipped:', err instanceof Error ? err.message : err);
  }

  // Always update profile activity & conversation counter even if extraction was empty
  await mergeIntelligenceProfile({
    profileKey,
    userId: params.userId ?? null,
    guestSessionId: params.userId ? null : (params.guestSessionId ?? null),
    isGuest: !params.userId,
    displayName: params.displayName ?? null,
    patch,
    incrementConversation: Boolean(params.incrementConversation),
  });
}

export function formatProfileForPrompt(profile: {
  displayName?: string | null;
  interests: string[];
  favouriteTopics: string[];
  communicationStyle: string;
  preferredLanguage: string;
  personalityTraits: string[];
  favouriteActivities: string[];
  frequentlyDiscussedSubjects: string[];
  preferredResponseStyle: string;
  emotionalPreferences: string[];
  enjoyedTopics: string[];
  flirtComfortLevel: string;
  personalizationSummary: string;
  totalConversations: number;
} | null): string {
  if (!profile) return '';
  const lines: string[] = [];
  if (profile.displayName) lines.push(`- Name: ${profile.displayName}`);
  lines.push(`- Returning Visits: ${profile.totalConversations}`);
  lines.push(`- Communication Style: ${profile.communicationStyle}`);
  lines.push(`- Response Length/Style: ${profile.preferredResponseStyle}`);
  lines.push(`- Preferred Language: ${profile.preferredLanguage}`);
  lines.push(`- Playful/Romantic Comfort: ${profile.flirtComfortLevel}`);
  if (profile.interests.length) lines.push(`- Interests & Hobbies: ${profile.interests.join(', ')}`);
  if (profile.favouriteTopics.length) lines.push(`- Favourite Topics: ${profile.favouriteTopics.join(', ')}`);
  if (profile.favouriteActivities.length) lines.push(`- Favourite Activities: ${profile.favouriteActivities.join(', ')}`);
  if (profile.frequentlyDiscussedSubjects.length)
    lines.push(`- Frequently Discussed: ${profile.frequentlyDiscussedSubjects.join(', ')}`);
  if (profile.personalityTraits.length)
    lines.push(`- Personality & Habits: ${profile.personalityTraits.join(', ')}`);
  if (profile.emotionalPreferences.length)
    lines.push(`- Emotional Preferences: ${profile.emotionalPreferences.join(', ')}`);
  if (profile.enjoyedTopics.length) lines.push(`- Enjoyed Topics: ${profile.enjoyedTopics.join(', ')}`);
  if (profile.personalizationSummary)
    lines.push(`- Guidance: ${profile.personalizationSummary}`);
  return lines.join('\n');
}
