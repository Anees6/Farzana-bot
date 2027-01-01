import { useEffect, useState } from 'react';
import { Mic, Save, Sparkles, Volume2 } from 'lucide-react';
import {
  DEFAULT_ASSISTANT_UPGRADE_CONFIG,
  type AssistantUpgradeConfig,
  type TextAnimationStyle,
  type VisualAnimationStyle,
} from '../lib/upgrade-config.ts';

interface AdminAssistantUpgradeTabProps {
  adminToken: string;
  initialConfig?: AssistantUpgradeConfig;
  onUpdated: () => Promise<void> | void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminAssistantUpgradeTab({
  adminToken,
  initialConfig,
  onUpdated,
  onNotice,
  onError,
}: AdminAssistantUpgradeTabProps) {
  const [cfg, setCfg] = useState<AssistantUpgradeConfig>(
    initialConfig ?? DEFAULT_ASSISTANT_UPGRADE_CONFIG,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialConfig) {
      setCfg(initialConfig);
    }
  }, [initialConfig]);

  const toggle = (key: keyof AssistantUpgradeConfig) => {
    setCfg((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/upgrade-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(cfg),
      });
      const json = (await res.json().catch(() => ({}))) as {
        upgradeConfig?: AssistantUpgradeConfig;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Could not save upgrade controls.');
      }
      if (json.upgradeConfig) setCfg(json.upgradeConfig);
      onNotice('Assistant upgrade controls saved.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const renderSwitch = (label: string, hint: string, key: keyof AssistantUpgradeConfig) => (
    <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
      <div className="min-w-0">
        <p className="text-xs font-medium text-white">{label}</p>
        <p className="text-[10px] text-rose-200/65">{hint}</p>
      </div>
      <input
        type="checkbox"
        checked={Boolean(cfg[key])}
        onChange={() => toggle(key)}
        className="h-4 w-4 accent-rose-600 shrink-0"
      />
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100">
        Existing AI Voice, Tone, Pitch, Speed, Accent, Greeting, and Personality settings are kept completely untouched.
      </div>

      {/* 1. Voice Interruption & Continuous Listening */}
      <div className="glass-ruby rounded-2xl p-4 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Mic className="h-4 w-4 text-rose-400" />
          Voice Interruption &amp; Continuous Listening
        </h3>
        {renderSwitch('Voice Interruption (Barge-In)', 'Stop AI speech immediately when user starts talking.', 'interruptionEnabled')}
        {renderSwitch('Continuous Listening', 'Keep listening automatically during active calls.', 'continuousListeningEnabled')}
        {renderSwitch('Echo Cancellation', 'Prevent AI speaker audio from triggering mic input.', 'echoCancellationEnabled')}
        {renderSwitch('Background Noise Suppression', 'Filter ambient noise while capturing speech.', 'noiseSuppressionEnabled')}

        <div className="pt-2 border-t border-white/10 space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-rose-100">VAD Sensitivity</span>
            <span className="font-mono-tabular text-rose-300">{cfg.vadSensitivity}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={95}
            step={5}
            value={cfg.vadSensitivity}
            onChange={(e) => setCfg((p) => ({ ...p, vadSensitivity: Number(e.target.value) }))}
            className="w-full accent-rose-500 cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-rose-100">Interruption Response Speed</span>
            <span className="font-mono-tabular text-rose-300">{cfg.interruptionSpeedMs} ms</span>
          </div>
          <input
            type="range"
            min={50}
            max={600}
            step={25}
            value={cfg.interruptionSpeedMs}
            onChange={(e) => setCfg((p) => ({ ...p, interruptionSpeedMs: Number(e.target.value) }))}
            className="w-full accent-rose-500 cursor-pointer"
          />
        </div>
      </div>

      {/* 2. Smart Speaker / Text Toggle */}
      <div className="glass-ruby rounded-2xl p-4 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Volume2 className="h-4 w-4 text-rose-400" />
          Smart Speaker / Temporary Text Mode
        </h3>
        {renderSwitch('Speaker Toggle Enabled', 'Use the existing speaker icon to switch Voice ↔ Text Mode.', 'speakerToggleEnabled')}
        {renderSwitch('Text Mode Enabled', 'Show temporary animated AI response text when muted.', 'textModeEnabled')}
        {renderSwitch('Text Glow & Shadow Effects', 'Enable subtle theme-matching text glow.', 'textEffectsEnabled')}
        {renderSwitch('Automatic Temporary Text Deletion', 'Expire temporary AI text automatically with zero DB storage.', 'autoDeleteTempText')}

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
          <label className="space-y-1">
            <span className="text-[10.5px] text-rose-200/75">Text Animation Style</span>
            <select
              value={cfg.textAnimationStyle}
              onChange={(e) =>
                setCfg((p) => ({ ...p, textAnimationStyle: e.target.value as TextAnimationStyle }))
              }
              className="w-full rounded-lg bg-black/50 border border-rose-500/30 px-2 py-1.5 text-xs text-white"
            >
              <option value="word_fade">Word Fade</option>
              <option value="typewriter">Typewriter</option>
              <option value="glow_rise">Glow Rise</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10.5px] text-rose-200/75">Auto-Expiry (Minutes)</span>
            <input
              type="number"
              min={1}
              max={60}
              value={cfg.tempTextExpiryMinutes}
              onChange={(e) =>
                setCfg((p) => ({
                  ...p,
                  tempTextExpiryMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 30)),
                }))
              }
              className="w-full rounded-lg bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs font-mono-tabular text-white"
            />
          </label>
        </div>
      </div>

      {/* 3. Universal Visual Intelligence */}
      <div className="glass-ruby rounded-2xl p-4 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Sparkles className="h-4 w-4 text-rose-400" />
          Universal Visual Intelligence
        </h3>
        {renderSwitch('Visual Intelligence Enabled', 'Recognize topics and display helpful visual cards.', 'visualIntelligenceEnabled')}
        {renderSwitch('Automatic Graphics', 'Show graphics automatically when relevant to the question.', 'autoGraphicsEnabled')}
        {renderSwitch('Charts & Graphs', 'Enable bar, line, area, and pie visualizations.', 'chartsEnabled')}
        {renderSwitch('Scientific & Anatomy Diagrams', 'Show solar system, atom, cell, water cycle, and anatomy SVGs.', 'diagramsEnabled')}
        {renderSwitch('Educational Illustrations & Posters', 'Fetch reference images and posters for topics & movies.', 'illustrationsEnabled')}
        {renderSwitch('Live Data Integration', 'Use real APIs for currency rates, weather, and live flights.', 'liveDataEnabled')}
        {renderSwitch('Single Active Visual Replacement', 'Automatically replace old visuals so cards never stack.', 'autoVisualReplace')}
        {renderSwitch('Automatic Temporary Visual Cleanup', 'Clear temporary visual memory on replace, call end, or disconnect.', 'autoVisualCleanup')}

        <div className="pt-2 border-t border-white/10">
          <label className="block space-y-1">
            <span className="text-[10.5px] text-rose-200/75">Visual Animation Style</span>
            <select
              value={cfg.visualAnimationStyle}
              onChange={(e) =>
                setCfg((p) => ({ ...p, visualAnimationStyle: e.target.value as VisualAnimationStyle }))
              }
              className="w-full rounded-lg bg-black/50 border border-rose-500/30 px-2 py-1.5 text-xs text-white"
            >
              <option value="float_glow">Float &amp; Glow</option>
              <option value="slide_smooth">Smooth Slide</option>
              <option value="zoom_soft">Soft Zoom</option>
            </select>
          </label>
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="w-full py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
      >
        <Save className="h-3.5 w-3.5" />
        {saving ? 'Saving…' : 'Save Assistant Controls'}
      </button>
    </div>
  );
}
