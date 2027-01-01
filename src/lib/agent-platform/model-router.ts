import { ai } from '../gemini.ts';
import type { CitationLink, TaskCategory } from './types.ts';

export interface ConfiguredModelRow {
  id?: number;
  provider: string;
  modelId: string;
  displayName: string;
  taskCategory: string;
  isEnabled: boolean;
  requiresEnvKey: string;
  priority: number;
  capabilitiesJson: string;
}

export interface ModelGenerationRequest {
  category: TaskCategory;
  prompt: string;
  systemInstruction?: string;
  preferredModelId?: string;
  jsonSchema?: Record<string, unknown>;
  thinkingLevel?: 'low' | 'medium' | 'high';
  useGoogleSearch?: boolean;
  maxRetries?: number;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
}

export interface ModelGenerationResult {
  text: string;
  provider: string;
  modelUsed: string;
  estimatedTokens: number;
  durationMs: number;
  citations: CitationLink[];
}

export interface ImageGenerationResult {
  dataUrl: string;
  mimeType: string;
  modelUsed: string;
  durationMs: number;
}

export function isProviderConfigured(requiresEnvKey: string): boolean {
  const val = process.env[requiresEnvKey];
  return typeof val === 'string' && val.trim().length > 0;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

export const DEFAULT_MODEL_CONFIGS: Omit<ConfiguredModelRow, 'id'>[] = [
  {
    provider: 'gemini',
    modelId: 'gemini-helium',
    displayName: 'Gemini Helium (Fast General)',
    taskCategory: 'general',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['chat', 'json', 'search', 'vision', 'documents']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash Lite (Fast Fallback)',
    taskCategory: 'general',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 2,
    capabilitiesJson: JSON.stringify(['chat', 'json', 'fast']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-4-neon',
    displayName: 'Gemini 4 Neon (Coding & Reasoning)',
    taskCategory: 'coding',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['coding', 'reasoning', 'json', 'search', 'architecture']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon (Deep Reasoning & Audit)',
    taskCategory: 'reasoning',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['deep_reasoning', 'debugging', 'security_audit', 'json']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.1-flash-lite-image',
    displayName: 'Gemini Flash Image Generator',
    taskCategory: 'image',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['image_generation']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-embedding-2',
    displayName: 'Gemini Embedding 2 (Semantic Search)',
    taskCategory: 'embedding',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['embeddings']),
  },
  {
    provider: 'gemini',
    modelId: 'gemini-4-live',
    displayName: 'Gemini 4 Live (Real-Time Voice)',
    taskCategory: 'voice',
    isEnabled: true,
    requiresEnvKey: 'GEMINI_API_KEY',
    priority: 1,
    capabilitiesJson: JSON.stringify(['live_audio', 'live_video']),
  },
  {
    provider: 'openai',
    modelId: 'openai-gpt-adapter',
    displayName: 'OpenAI GPT Adapter (Requires OPENAI_API_KEY)',
    taskCategory: 'general',
    isEnabled: false,
    requiresEnvKey: 'OPENAI_API_KEY',
    priority: 20,
    capabilitiesJson: JSON.stringify(['chat', 'coding', 'external_adapter']),
  },
  {
    provider: 'anthropic',
    modelId: 'anthropic-claude-adapter',
    displayName: 'Anthropic Claude Adapter (Requires ANTHROPIC_API_KEY)',
    taskCategory: 'reasoning',
    isEnabled: false,
    requiresEnvKey: 'ANTHROPIC_API_KEY',
    priority: 20,
    capabilitiesJson: JSON.stringify(['reasoning', 'coding', 'external_adapter']),
  },
];

function extractCitationsFromInteraction(raw: unknown): CitationLink[] {
  const citations: CitationLink[] = [];
  const seen = new Set<string>();
  const add = (title: unknown, url: unknown, snippet?: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
    if (seen.has(url)) return;
    seen.add(url);
    citations.push({
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : new URL(url).hostname,
      url,
      snippet: typeof snippet === 'string' ? snippet.slice(0, 220) : undefined,
    });
  };

  try {
    const obj = raw as Record<string, unknown>;
    const outputs = Array.isArray(obj?.outputs) ? obj.outputs : [];
    for (const out of outputs) {
      const o = out as Record<string, unknown>;
      const anns = Array.isArray(o?.annotations) ? o.annotations : [];
      for (const a of anns) {
        const ann = a as Record<string, unknown>;
        add(ann?.title, ann?.url, ann?.text);
      }
      const grounding = (o?.grounding_metadata || o?.groundingMetadata) as Record<string, unknown> | undefined;
      const chunks = Array.isArray(grounding?.grounding_chunks || grounding?.groundingChunks)
        ? ((grounding?.grounding_chunks || grounding?.groundingChunks) as Array<Record<string, unknown>>)
        : [];
      for (const c of chunks) {
        const web = c?.web as Record<string, unknown> | undefined;
        add(web?.title, web?.uri || web?.url);
      }
    }
    const topGrounding = (obj?.grounding_metadata || obj?.groundingMetadata) as Record<string, unknown> | undefined;
    const topChunks = Array.isArray(topGrounding?.grounding_chunks || topGrounding?.groundingChunks)
      ? ((topGrounding?.grounding_chunks || topGrounding?.groundingChunks) as Array<Record<string, unknown>>)
      : [];
    for (const c of topChunks) {
      const web = c?.web as Record<string, unknown> | undefined;
      add(web?.title, web?.uri || web?.url);
    }
  } catch {
    // ignore grounding extraction quirks
  }
  return citations.slice(0, 12);
}

function getCandidateGeminiModels(
  category: TaskCategory,
  preferredModelId: string | undefined,
  configuredModels: ConfiguredModelRow[],
): string[] {
  const candidates: string[] = [];
  const enabledGemini = configuredModels.filter(
    (m) => m.provider === 'gemini' && m.isEnabled && isProviderConfigured(m.requiresEnvKey),
  );
  const enabledIds = new Set(enabledGemini.map((m) => m.modelId));

  if (preferredModelId && enabledIds.has(preferredModelId) && !preferredModelId.includes('image') && !preferredModelId.includes('embedding') && !preferredModelId.includes('live')) {
    candidates.push(preferredModelId);
  }

  const categoryMatches = enabledGemini
    .filter((m) => m.taskCategory === category)
    .sort((a, b) => a.priority - b.priority)
    .map((m) => m.modelId);
  candidates.push(...categoryMatches);

  const defaultsByCategory: Record<TaskCategory, string[]> = {
    general: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
    research: ['gemini-helium', 'gemini-4-neon', 'gemini-3.5-flash-lite'],
    coding: ['gemini-4-neon', 'gemini-4-carbon', 'gemini-helium', 'gemini-3.5-flash-lite'],
    reasoning: ['gemini-4-carbon', 'gemini-4-neon', 'gemini-helium', 'gemini-3.5-flash-lite'],
    image: ['gemini-3.1-flash-lite-image'],
    embedding: ['gemini-embedding-2'],
    voice: ['gemini-4-live'],
  };

  for (const fallback of defaultsByCategory[category] || defaultsByCategory.general) {
    if (!candidates.includes(fallback)) {
      if (enabledIds.size === 0 || enabledIds.has(fallback)) {
        candidates.push(fallback);
      }
    }
  }

  // Always allow ultimate safe Gemini text fallback if GEMINI_API_KEY exists
  if (candidates.length === 0 && isProviderConfigured('GEMINI_API_KEY')) {
    candidates.push('gemini-helium', 'gemini-3.5-flash-lite');
  }

  return Array.from(new Set(candidates)).slice(0, 4);
}

export async function runRoutedGeneration(
  req: ModelGenerationRequest,
  configuredModels: ConfiguredModelRow[] = DEFAULT_MODEL_CONFIGS,
): Promise<ModelGenerationResult> {
  if (!isProviderConfigured('GEMINI_API_KEY')) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets to run AI Agent tasks.',
    );
  }

  const models = getCandidateGeminiModels(req.category, req.preferredModelId, configuredModels);
  const startAll = Date.now();
  let lastError: Error | null = null;

  for (const modelId of models) {
    if (req.abortSignal?.aborted) {
      throw new Error('Task cancelled by user.');
    }
    try {
      const payload: Record<string, unknown> = {
        model: modelId,
        input: [{ type: 'text', text: req.prompt }],
        store: false,
      };
      if (req.systemInstruction) {
        payload['system_instruction'] = req.systemInstruction;
      }
      if (req.jsonSchema) {
        payload['response_format'] = {
          type: 'text',
          mime_type: 'application/json',
          schema: req.jsonSchema,
        };
      }
      if (req.useGoogleSearch) {
        payload['tools'] = [{ type: 'google_search' }];
      }
      if (req.thinkingLevel && modelId !== 'gemini-3.5-flash-lite') {
        payload['generation_config'] = { thinking_level: req.thinkingLevel };
      }

      const timeoutMs = req.timeoutMs ?? 55_000;
      const interaction = await Promise.race([
        ai.interactions.create(payload as unknown as Parameters<typeof ai.interactions.create>[0]),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Model ${modelId} timed out after ${timeoutMs}ms`)), timeoutMs),
        ),
      ]);

      const rawText = (interaction as { output_text?: string }).output_text || '';
      const citations = req.useGoogleSearch ? extractCitationsFromInteraction(interaction) : [];
      const durationMs = Date.now() - startAll;

      return {
        text: rawText.trim(),
        provider: 'gemini',
        modelUsed: modelId,
        estimatedTokens: estimateTokens(req.prompt + (req.systemInstruction || '') + rawText),
        durationMs,
        citations,
      };
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      lastError = err;
      // Retry next model in router only for rate limits, unsupported tools, or transient unavailability
      const isRetryable =
        /429|quota|rate.?limit|503|500|timeout|not found|not supported|tools/i.test(err.message);
      if (!isRetryable) {
        throw err;
      }
      // If search grounding isn't supported on a fallback model, try again without search only if last resort?
      // Better: let the next model try cleanly with search first; below we retry last model without search only if needed.
    }
  }

  // If Google Search tool caused all failures, retry once cleanly without search so we still give an honest ungrounded answer marked with 0 citations.
  if (req.useGoogleSearch && lastError && /search|tool|ground/i.test(lastError.message)) {
    return runRoutedGeneration({ ...req, useGoogleSearch: false }, configuredModels);
  }

  throw lastError || new Error('All configured AI models failed to respond.');
}

export async function generateRoutedImage(prompt: string): Promise<ImageGenerationResult> {
  if (!isProviderConfigured('GEMINI_API_KEY')) {
    throw new Error('GEMINI_API_KEY is not configured for image generation.');
  }
  const start = Date.now();
  const interaction = await ai.interactions.create({
    model: 'gemini-3.1-flash-lite-image',
    input: prompt.slice(0, 1000),
    response_modalities: ['image'],
    store: false,
  } as unknown as Parameters<typeof ai.interactions.create>[0]);

  const outputs = ((interaction as unknown as { outputs?: Array<Record<string, unknown>> }).outputs) || [];
  for (const out of outputs) {
    if (out?.type === 'image' && typeof out?.data === 'string' && out.data.length > 0) {
      const mimeType = typeof out.mime_type === 'string' ? out.mime_type : 'image/png';
      return {
        dataUrl: `data:${mimeType};base64,${out.data}`,
        mimeType,
        modelUsed: 'gemini-3.1-flash-lite-image',
        durationMs: Date.now() - start,
      };
    }
  }
  throw new Error('Image model returned no image output.');
}

export async function embedTextWithGemini(text: string): Promise<number[] | null> {
  if (!isProviderConfigured('GEMINI_API_KEY')) return null;
  try {
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: text.slice(0, 6000),
    });
    const values = res.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return values.slice(0, 768);
    }
    return null;
  } catch {
    return null;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
