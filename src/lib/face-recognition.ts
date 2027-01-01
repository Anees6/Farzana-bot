import { ai } from './gemini.ts';

export interface StoredFaceRef {
  id: number;
  name: string;
  imageDataUrl: string;
  mimeType: string;
}

export interface FaceRecognitionResult {
  matched: boolean;
  personName: string | null;
  expression: string;
  confidence: 'high' | 'medium' | 'low';
  note: string;
}

function extractBase64(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  return { mimeType, data: match[2] };
}

export async function recognizeFaceFromLiveFrame(
  liveFrameBase64: string,
  liveMimeType: string,
  storedFaces: StoredFaceRef[],
): Promise<FaceRecognitionResult> {
  if (!liveFrameBase64) {
    return {
      matched: false,
      personName: null,
      expression: 'unknown',
      confidence: 'low',
      note: 'No live camera frame is available yet.',
    };
  }

  // Build multimodal input: reference photos first, then the live camera frame
  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (storedFaces.length === 0) {
    contentBlocks.push({
      type: 'text',
      text: 'There are no saved reference face photos yet. Describe ONLY the person’s visible facial expression/mood in the live camera frame briefly in English.',
    });
  } else {
    contentBlocks.push({
      type: 'text',
      text: 'Below are the authorized saved reference photos with exact person names. Compare the face and facial features carefully against the FINAL live camera photo (ignore background differences, clothing, or lighting changes).',
    });

    for (const ref of storedFaces.slice(0, 20)) {
      const parsed = extractBase64(ref.imageDataUrl);
      if (!parsed) continue;
      contentBlocks.push({
        type: 'text',
        text: `Reference photo for name: "${ref.name}"`,
      });
      contentBlocks.push({
        type: 'image',
        mime_type: parsed.mimeType,
        data: parsed.data,
      });
    }

    contentBlocks.push({
      type: 'text',
      text: 'Now inspect the LIVE CAMERA PHOTO below. Determine: (1) Whether the person’s face clearly matches any saved reference name above (return exact saved name if matched, otherwise null). (2) Their current visible facial expression / mood (e.g., smiling, happy, calm, surprised, serious, sleepy, thoughtful). (3) Match confidence (high, medium, or low). Return JSON strictly matching the schema.',
    });
  }

  contentBlocks.push({
    type: 'image',
    mime_type: liveMimeType || 'image/jpeg',
    data: liveFrameBase64,
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: contentBlocks,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            matched: { type: 'boolean' },
            personName: { type: ['string', 'null'] },
            expression: { type: 'string' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            note: { type: 'string' },
          },
          required: ['matched', 'personName', 'expression', 'confidence', 'note'],
        },
      },
    });

    const raw = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(raw) as Partial<FaceRecognitionResult>;

    // Ensure returned name actually exists in the saved list (case-insensitive guard)
    let matchedName: string | null = null;
    if (parsed.matched && typeof parsed.personName === 'string' && parsed.personName.trim()) {
      const lower = parsed.personName.trim().toLowerCase();
      const hit = storedFaces.find((f) => f.name.trim().toLowerCase() === lower);
      if (hit) {
        matchedName = hit.name;
      }
    }

    return {
      matched: Boolean(matchedName),
      personName: matchedName,
      expression: typeof parsed.expression === 'string' ? parsed.expression : 'neutral',
      confidence:
        parsed.confidence === 'high' ||
        parsed.confidence === 'medium' ||
        parsed.confidence === 'low'
          ? parsed.confidence
          : 'low',
      note: typeof parsed.note === 'string' ? parsed.note : '',
    };
  } catch (error) {
    console.error('Face recognition comparison error:', error);
    return {
      matched: false,
      personName: null,
      expression: 'neutral',
      confidence: 'low',
      note: 'Unable to analyze camera frame right now.',
    };
  }
}

export async function describeLiveCameraScene(
  liveFrameBase64: string,
  liveMimeType: string,
  question: string,
  facingMode: 'user' | 'environment' = 'user',
): Promise<{ ok: boolean; description: string; facingMode: 'user' | 'environment' }> {
  if (!liveFrameBase64) {
    return {
      ok: false,
      description: 'No live camera frame is available yet.',
      facingMode,
    };
  }
  const cameraSideLabel = facingMode === 'environment' ? 'back/rear camera' : 'front/selfie camera';
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      generation_config: { thinking_level: 'low' },
      input: [
        {
          type: 'text',
          text: `You are looking directly through the user's ${cameraSideLabel} during a live call. Answer accurately and concisely based ONLY on what is visibly clear in this photo (objects, text, signs, people, clothing, colors, surroundings, facial expression if a face is shown). Do NOT guess or invent details that are not visible. If text is visible, read it accurately. User question: "${question || 'What do you see in the camera right now?'}"`,
        },
        {
          type: 'image',
          mime_type: liveMimeType || 'image/jpeg',
          data: liveFrameBase64,
        },
      ],
    });
    const description =
      interaction.output_text?.trim() ||
      'I can see the camera feed, though the details are slightly unclear.';
    return { ok: true, description, facingMode };
  } catch (error) {
    console.error('Live camera scene inspection error:', error);
    return {
      ok: false,
      description: 'Could not inspect the live camera image right now. Please try again.',
      facingMode,
    };
  }
}
