import { z } from 'zod';

export type TextAnimationStyle = 'word_fade' | 'typewriter' | 'glow_rise';
export type VisualAnimationStyle = 'float_glow' | 'slide_smooth' | 'zoom_soft';

export interface AssistantUpgradeConfig {
  // Part 1: Voice Interruption & Continuous Listening
  interruptionEnabled: boolean;
  continuousListeningEnabled: boolean;
  vadSensitivity: number; // 10..95 (higher = easier to interrupt)
  interruptionSpeedMs: number; // 50..600
  echoCancellationEnabled: boolean;
  noiseSuppressionEnabled: boolean;

  // Part 2 & 3: Smart Speaker/Text Toggle & Volatile Auto-Expiry
  speakerToggleEnabled: boolean;
  textModeEnabled: boolean;
  textAnimationStyle: TextAnimationStyle;
  textEffectsEnabled: boolean;
  autoDeleteTempText: boolean;
  tempTextExpiryMinutes: number; // 1..60 (default 30)

  // Part 4, 5 & 6: Universal Visual Intelligence
  visualIntelligenceEnabled: boolean;
  autoGraphicsEnabled: boolean;
  chartsEnabled: boolean;
  diagramsEnabled: boolean;
  illustrationsEnabled: boolean;
  liveDataEnabled: boolean;
  visualAnimationStyle: VisualAnimationStyle;
  autoVisualReplace: boolean;
  autoVisualCleanup: boolean;
}

export const DEFAULT_ASSISTANT_UPGRADE_CONFIG: AssistantUpgradeConfig = {
  interruptionEnabled: true,
  continuousListeningEnabled: true,
  vadSensitivity: 55,
  interruptionSpeedMs: 180,
  echoCancellationEnabled: true,
  noiseSuppressionEnabled: true,

  speakerToggleEnabled: true,
  textModeEnabled: true,
  textAnimationStyle: 'word_fade',
  textEffectsEnabled: true,
  autoDeleteTempText: true,
  tempTextExpiryMinutes: 30,

  visualIntelligenceEnabled: true,
  autoGraphicsEnabled: true,
  chartsEnabled: true,
  diagramsEnabled: true,
  illustrationsEnabled: true,
  liveDataEnabled: true,
  visualAnimationStyle: 'float_glow',
  autoVisualReplace: true,
  autoVisualCleanup: true,
};

export const assistantUpgradeConfigPatchSchema = z.object({
  interruptionEnabled: z.boolean().optional(),
  continuousListeningEnabled: z.boolean().optional(),
  vadSensitivity: z.number().int().min(10).max(95).optional(),
  interruptionSpeedMs: z.number().int().min(50).max(600).optional(),
  echoCancellationEnabled: z.boolean().optional(),
  noiseSuppressionEnabled: z.boolean().optional(),

  speakerToggleEnabled: z.boolean().optional(),
  textModeEnabled: z.boolean().optional(),
  textAnimationStyle: z.enum(['word_fade', 'typewriter', 'glow_rise']).optional(),
  textEffectsEnabled: z.boolean().optional(),
  autoDeleteTempText: z.boolean().optional(),
  tempTextExpiryMinutes: z.number().int().min(1).max(60).optional(),

  visualIntelligenceEnabled: z.boolean().optional(),
  autoGraphicsEnabled: z.boolean().optional(),
  chartsEnabled: z.boolean().optional(),
  diagramsEnabled: z.boolean().optional(),
  illustrationsEnabled: z.boolean().optional(),
  liveDataEnabled: z.boolean().optional(),
  visualAnimationStyle: z.enum(['float_glow', 'slide_smooth', 'zoom_soft']).optional(),
  autoVisualReplace: z.boolean().optional(),
  autoVisualCleanup: z.boolean().optional(),
});

export function parseAssistantUpgradeConfig(rawJson: string | null | undefined): AssistantUpgradeConfig {
  if (!rawJson || !rawJson.trim()) {
    return { ...DEFAULT_ASSISTANT_UPGRADE_CONFIG };
  }
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    const validated = assistantUpgradeConfigPatchSchema.safeParse(parsed);
    if (!validated.success) {
      return { ...DEFAULT_ASSISTANT_UPGRADE_CONFIG };
    }
    return {
      ...DEFAULT_ASSISTANT_UPGRADE_CONFIG,
      ...validated.data,
    };
  } catch {
    return { ...DEFAULT_ASSISTANT_UPGRADE_CONFIG };
  }
}
