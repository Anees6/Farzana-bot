import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Ban,
  BarChart3,
  BrainCircuit,
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Lock,
  LogOut,
  Mic2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  ShieldAlert,
  ShieldBan,
  SlidersHorizontal,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminOverviewData,
  AiSettings,
  ConversationRule,
  KnownFaceRecord,
  UserIntelligenceProfileDto,
  UserProfile,
} from '../types.ts';

import { AdminHeaderStyleTab } from './AdminHeaderStyleTab.tsx';
import { AdminAssistantUpgradeTab } from './AdminAssistantUpgradeTab.tsx';
import { AdminThemeTab } from './AdminThemeTab.tsx';
import {
  AdminAdvancedVoiceSection,
  AdminAnalyticsSection,
  AdminCouponAnalyticsCard,
  AdminLiveUsersSection,
  AdminSystemHealthSection,
  AdminVoiceCommandsSection,
} from './AdminAdvancedSections.tsx';
import { AdminMediaPanel } from './AdminMediaPanel.tsx';
import { AdminPlansTab } from './AdminPlansTab.tsx';
import { AdminAccordionCard, AdminStatBox } from './AdminAccordionCard.tsx';
import type { FeaturePlanRecord } from '../types.ts';

type AdminTab =
  | 'overview'
  | 'plans'
  | 'media_files'
  | 'assistant_upgrade'
  | 'theme'
  | 'voices'
  | 'voice_commands'
  | 'live_online'
  | 'login_history'
  | 'analytics'
  | 'coupons'
  | 'users'
  | 'security'
  | 'system_health'
  | 'header'
  | 'intelligence'
  | 'faces'
  | 'rules'
  | 'settings';

function compressImageFileToDataUrl(file: File, maxDim = 480, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function formatTalkTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

interface AdminStatusResponse {
  envPasswordConfigured: boolean;
  claimed: boolean;
}

interface AdminPanelProps {
  onBack: () => void;
  onConfigUpdated: () => void;
}

export function AdminPanel({ onBack, onConfigUpdated }: AdminPanelProps) {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Coupon generator state
  const [couponMinutes, setCouponMinutes] = useState(15);
  const [couponMaxUses, setCouponMaxUses] = useState(1);
  const [couponNote, setCouponNote] = useState('');
  const [couponCustomCode, setCouponCustomCode] = useState('');
  const [couponGrantsTheme, setCouponGrantsTheme] = useState(false);
  const [couponGrantsBrowser, setCouponGrantsBrowser] = useState(false);
  const [couponDurationDays, setCouponDurationDays] = useState(30);
  const [couponPlanId, setCouponPlanId] = useState<string>('');
  const [featurePlansList, setFeaturePlansList] = useState<FeaturePlanRecord[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Per-user time limit input buffer
  const [limitInputs, setLimitInputs] = useState<Record<number, string>>({});

  // Rule creator/editor state
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleTrigger, setRuleTrigger] = useState('');
  const [ruleResponse, setRuleResponse] = useState('');

  // Known faces shelf state
  const [editingFaceId, setEditingFaceId] = useState<number | null>(null);
  const [faceName, setFaceName] = useState('');
  const [facePreviewUrl, setFacePreviewUrl] = useState<string | null>(null);
  const [faceBusy, setFaceBusy] = useState(false);
  const faceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<Partial<AiSettings>>({});

  // Simplified 2-voice Indian Malappuram–Kozhikode test & tone state
  const [voiceGenderDraft, setVoiceGenderDraft] = useState<'female' | 'male'>('female');
  const [voiceToneDraft, setVoiceToneDraft] = useState<'natural' | 'calm' | 'playful' | 'energetic' | 'soft'>('natural');
  const [voiceSpeedDraft, setVoiceSpeedDraft] = useState<number>(100);
  const [voiceTestPhrase, setVoiceTestPhrase] = useState('');
  const [voiceTesting, setVoiceTesting] = useState(false);
  const [voiceTestAudioUrl, setVoiceTestAudioUrl] = useState<string | null>(null);
  const [voiceApplying, setVoiceApplying] = useState(false);

  // Security controls draft (IP & Country blocking)
  const [blockIpValue, setBlockIpValue] = useState('');
  const [blockIpReason, setBlockIpReason] = useState('');
  const [blockCountryCode, setBlockCountryCode] = useState('');
  const [blockCountryReason, setBlockCountryReason] = useState('');

  // User intelligence search & edit state
  const [intelQuery, setIntelQuery] = useState('');
  const [editingIntelId, setEditingIntelId] = useState<number | null>(null);
  const [intelDraft, setIntelDraft] = useState<{
    displayName: string;
    communicationStyle: string;
    preferredLanguage: string;
    preferredResponseStyle: string;
    flirtComfortLevel: 'low' | 'playful' | 'romantic';
    interestsText: string;
    topicsText: string;
    personalizationSummary: string;
  }>({
    displayName: '',
    communicationStyle: 'friendly',
    preferredLanguage: 'ml',
    preferredResponseStyle: 'balanced',
    flirtComfortLevel: 'playful',
    interestsText: '',
    topicsText: '',
    personalizationSummary: '',
  });

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/admin/status');
        if (res.ok) {
          const json = (await res.json()) as AdminStatusResponse;
          setStatus(json);
        }
      } catch {
        setAuthError('Unable to reach admin service.');
      }
    })();
  }, []);

  const fetchOverview = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? adminToken;
      if (!token) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json()) as AdminOverviewData & { error?: string };
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) setAdminToken(null);
          throw new Error(json.error || 'Could not load dashboard.');
        }
        setData(json);
        setSettingsDraft({
          assistantName: json.settings.assistantName,
          creatorAttribution: json.settings.creatorAttribution,
          greetingText: json.settings.greetingText,
          personalityPrompt: json.settings.personalityPrompt,
          voiceName: json.settings.voiceName,
          voiceGender: json.settings.voiceGender ?? 'female',
          voiceStylePreset: json.settings.voiceStylePreset,
          voiceTone: json.settings.voiceTone ?? 'natural',
          voiceSpeed: json.settings.voiceSpeed ?? 100,
          defaultLanguage: json.settings.defaultLanguage,
          defaultFreeMinutes: json.settings.defaultFreeMinutes,
          retentionDays: json.settings.retentionDays,
          wikipediaEnabled: json.settings.wikipediaEnabled,
          bargeInEnabled: json.settings.bargeInEnabled,
          couponsEnabled: json.settings.couponsEnabled ?? true,
          liveVoiceEnabled: json.settings.liveVoiceEnabled ?? true,
          explicitModerationEnabled: json.settings.explicitModerationEnabled ?? true,
          explicitStrikeLimit: json.settings.explicitStrikeLimit ?? 3,
          arabicExpressionsEnabled: json.settings.arabicExpressionsEnabled ?? true,
          registrationEnabled: json.settings.registrationEnabled ?? true,
          guestAccessEnabled: json.settings.guestAccessEnabled ?? true,
          notificationsEnabled: json.settings.notificationsEnabled ?? true,
          ipBlockingEnabled: json.settings.ipBlockingEnabled ?? true,
          maintenanceMode: json.settings.maintenanceMode ?? false,
          googleLoginEnabled: json.settings.googleLoginEnabled ?? true,
          facebookLoginEnabled: json.settings.facebookLoginEnabled ?? true,
        });
        setVoiceGenderDraft(json.settings.voiceGender === 'male' ? 'male' : 'female');
        const loadedTone = json.settings.voiceTone;
        setVoiceToneDraft(
          loadedTone === 'calm' ||
            loadedTone === 'playful' ||
            loadedTone === 'energetic' ||
            loadedTone === 'soft'
            ? loadedTone
            : 'natural',
        );
        setVoiceSpeedDraft(
          typeof json.settings.voiceSpeed === 'number' ? json.settings.voiceSpeed : 100,
        );
        const map: Record<number, string> = {};
        for (const u of json.users) {
          map[u.id] = String(Math.round(u.timeLimitSeconds / 60));
        }
        setLimitInputs(map);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Load failed.');
      } finally {
        setLoading(false);
      }
    },
    [adminToken],
  );

  useEffect(() => {
    if (adminToken) void fetchOverview(adminToken);
  }, [adminToken, fetchOverview]);

  const needsBootstrap = status ? !status.envPasswordConfigured && !status.claimed : false;

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !json.token) throw new Error(json.error || 'Sign-in failed.');
      setPassword('');
      setStatus((prev) => (prev ? { ...prev, claimed: true } : prev));
      setAdminToken(json.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const applyVoicePreset = async (
    gender: 'female' | 'male',
    tone: 'natural' | 'calm' | 'playful' | 'energetic' | 'soft',
    speed: number,
  ) => {
    if (!adminToken) return;
    setVoiceApplying(true);
    setNotice(null);
    setErrorMsg(null);
    const voiceName = gender === 'male' ? 'Charon' : 'Sulafat';
    const presetId = gender === 'male' ? 'malabar_male' : 'malabar_female';
    setData((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...prev.settings,
              voiceGender: gender,
              voiceStylePreset: presetId,
              voiceName,
              voiceTone: tone,
              voiceSpeed: speed,
            },
          }
        : prev,
    );
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          voiceGender: gender,
          voiceStylePreset: presetId,
          voiceName,
          voiceTone: tone,
          voiceSpeed: speed,
          defaultLanguage: 'ml',
        }),
      });
      if (!res.ok) throw new Error('Could not update voice.');
      setNotice(
        `Applied ${gender === 'male' ? 'Indian Male' : 'Indian Female'} voice (${voiceName}) · Tone: ${tone} · Speed: ${(speed / 100).toFixed(2)}x`,
      );
      onConfigUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
      await fetchOverview();
    } finally {
      setVoiceApplying(false);
    }
  };

  const handleTestVoiceAudio = async () => {
    if (!adminToken) return;
    setVoiceTesting(true);
    setErrorMsg(null);
    setNotice(null);
    setVoiceTestAudioUrl(null);
    try {
      const res = await fetch('/api/admin/voices/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          gender: voiceGenderDraft,
          tone: voiceToneDraft,
          speed: voiceSpeedDraft,
          phrase: voiceTestPhrase.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        audioDataUrl?: string;
        durationSec?: number;
        voiceName?: string;
        error?: string;
      };
      if (!res.ok || !json.audioDataUrl) {
        throw new Error(json.error || 'Could not generate test voice audio.');
      }
      setVoiceTestAudioUrl(json.audioDataUrl);
      setNotice(`Preview ready (${json.voiceName} · ${json.durationSec ?? 0}s). Tap Play below!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Voice test failed.');
    } finally {
      setVoiceTesting(false);
    }
  };

  useEffect(() => {
    if (!adminToken || (tab !== 'coupons' && tab !== 'plans')) return;
    void fetch('/api/admin/feature-plans', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { plans?: FeaturePlanRecord[] } | null) => {
        if (json?.plans) setFeaturePlansList(json.plans);
      })
      .catch(() => {});
  }, [adminToken, tab]);

  const handleGenerateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const parsedPlanId = couponPlanId ? Number(couponPlanId) : null;
      const res = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          minutesGranted: Math.max(0, Number(couponMinutes) || 0),
          maxUses: Number(couponMaxUses),
          note: couponNote.trim() || null,
          customCode: couponCustomCode.trim() || null,
          planId: parsedPlanId && Number.isInteger(parsedPlanId) ? parsedPlanId : null,
          grantsThemeStyle: couponGrantsTheme,
          grantsBrowserAccess: couponGrantsBrowser,
          accessDurationDays: Math.max(0, Number(couponDurationDays) || 0),
        }),
      });
      const json = (await res.json()) as {
        coupon?: {
          code: string;
          minutesGranted: number;
          grantsThemeStyle?: boolean;
          grantsBrowserAccess?: boolean;
        };
        error?: string;
      };
      if (!res.ok || !json.coupon) throw new Error(json.error || 'Could not generate coupon.');
      const extras: string[] = [];
      if (json.coupon.minutesGranted > 0) extras.push(`+${json.coupon.minutesGranted} min`);
      if (json.coupon.grantsThemeStyle) extras.push('Theme & Style');
      if (json.coupon.grantsBrowserAccess) extras.push('AI Browser');
      setNotice(`Generated 4-digit coupon ${json.coupon.code} (${extras.join(' + ') || 'Active'}).`);
      setCouponNote('');
      setCouponCustomCode('');
      setCouponGrantsTheme(false);
      setCouponGrantsBrowser(false);
      setCouponPlanId('');
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Coupon generation failed.');
    }
  };

  const handleToggleCoupon = async (id: number, isActive: boolean) => {
    if (!adminToken) return;
    await fetch(`/api/admin/coupons/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ isActive }),
    });
    await fetchOverview();
  };

  const handleDeleteCoupon = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/coupons/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetchOverview();
  };

  const handleUpdateUser = async (
    user: UserProfile,
    patch: { isBlocked?: boolean; timeLimitMinutes?: number; resetUsedTime?: boolean },
  ) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Could not update user.');
      setNotice(`Updated ${user.displayName || user.email}.`);
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !ruleTrigger.trim() || !ruleResponse.trim()) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const isEditing = editingRuleId !== null;
      const url = isEditing ? `/api/admin/rules/${editingRuleId}` : '/api/admin/rules';
      const method = isEditing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          triggerPattern: ruleTrigger.trim(),
          matchMode: 'contains',
          responseText: ruleResponse.trim(),
          category: 'malayalam',
          priority: 40,
          isActive: true,
        }),
      });
      if (!res.ok) throw new Error(isEditing ? 'Could not update rule.' : 'Could not save rule.');
      setEditingRuleId(null);
      setRuleTrigger('');
      setRuleResponse('');
      setNotice(isEditing ? 'Rule updated.' : 'Rule saved.');
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleStartEditRule = (rule: ConversationRule) => {
    setEditingRuleId(rule.id);
    setRuleTrigger(rule.triggerPattern);
    setRuleResponse(rule.responseText);
    setNotice(null);
    setErrorMsg(null);
  };

  const handleCancelEditRule = () => {
    setEditingRuleId(null);
    setRuleTrigger('');
    setRuleResponse('');
  };

  const handleDeleteRule = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/rules/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (editingRuleId === id) {
      handleCancelEditRule();
    }
    await fetchOverview();
  };

  const handleFaceFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid photo (JPG, PNG, or WebP).');
      return;
    }
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setFacePreviewUrl(compressed);
    } catch {
      setErrorMsg('Could not process selected photo.');
    }
  };

  const handleCancelEditFace = () => {
    setEditingFaceId(null);
    setFaceName('');
    setFacePreviewUrl(null);
    if (faceFileInputRef.current) faceFileInputRef.current.value = '';
  };

  const handleStartEditFace = (face: KnownFaceRecord) => {
    setEditingFaceId(face.id);
    setFaceName(face.name);
    setFacePreviewUrl(face.imageDataUrl);
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSaveFace = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const trimmed = faceName.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a person name.');
      return;
    }
    const isEditing = editingFaceId !== null;
    if (!isEditing && !facePreviewUrl) {
      setErrorMsg('Please upload a face photo.');
      return;
    }
    setFaceBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const url = isEditing ? `/api/admin/faces/${editingFaceId}` : '/api/admin/faces';
      const method = isEditing ? 'PATCH' : 'POST';
      const bodyPayload = isEditing
        ? {
            name: trimmed,
            ...(facePreviewUrl ? { imageDataUrl: facePreviewUrl } : {}),
          }
        : { name: trimmed, imageDataUrl: facePreviewUrl };

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(bodyPayload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save face photo.');
      handleCancelEditFace();
      setNotice(isEditing ? `Updated ${trimmed}.` : `Added ${trimmed} to face shelf.`);
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setFaceBusy(false);
    }
  };

  const handleDeleteFace = async (id: number) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch(`/api/admin/faces/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      if (editingFaceId === id) handleCancelEditFace();
      setNotice('Removed face from shelf.');
      await fetchOverview();
    } else {
      setErrorMsg('Could not delete face.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(settingsDraft),
    });
    if (res.ok) {
      setNotice('Settings saved.');
      onConfigUpdated();
      await fetchOverview();
    } else {
      setErrorMsg('Could not save settings.');
    }
  };

  const handleQuickSettingToggle = async (
    patch: Partial<
      Pick<
        AiSettings,
        | 'couponsEnabled'
        | 'liveVoiceEnabled'
        | 'explicitModerationEnabled'
        | 'explicitStrikeLimit'
        | 'arabicExpressionsEnabled'
        | 'registrationEnabled'
        | 'guestAccessEnabled'
        | 'notificationsEnabled'
        | 'ipBlockingEnabled'
        | 'maintenanceMode'
        | 'googleLoginEnabled'
        | 'facebookLoginEnabled'
      >
    >,
    label: string,
  ) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Could not update toggle.');
      setNotice(label);
      onConfigUpdated();
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveAdvancedVoiceSettings = async (patch: Partial<AiSettings>) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save voice configuration.');
      setNotice('20-control voice configuration saved and synced live.');
      onConfigUpdated();
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Voice save failed.');
    }
  };

  const handleResetVoiceSettings = async () => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/voice-settings/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not reset voice settings.');
      setNotice('Voice settings reset to Farzana defaults.');
      onConfigUpdated();
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  const handleRefreshSystemHealth = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/system-health', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Could not refresh system health.');
      const health = (await res.json()) as AdminOverviewData['systemHealth'];
      setData((prev) => (prev ? { ...prev, systemHealth: health } : prev));
      setNotice('System health refreshed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Health check failed.');
    }
  };

  const handleRunVoiceCommand = async (
    commandText: string,
    confirmed = false,
  ): Promise<Record<string, unknown>> => {
    if (!adminToken) return { ok: false, message: 'Admin session expired.' };
    try {
      const res = await fetch('/api/admin/voice-command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ commandText, confirmed }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok && !json.needsConfirmation) {
        return {
          ok: false,
          message: String(json.error || json.message || `Command failed (HTTP ${res.status}).`),
        };
      }
      if (json.ok) {
        onConfigUpdated();
      }
      await fetchOverview();
      return json;
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not execute command.',
      };
    }
  };

  const handleUpdateUserAccountStatus = async (
    userId: number,
    accountStatus: 'active' | 'suspended' | 'deleted',
  ) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ accountStatus }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update account status.');
      setNotice(`Account status updated to ${accountStatus}.`);
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleAddIpBlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !blockIpValue.trim()) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/security-blocks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          blockType: 'ip',
          value: blockIpValue.trim(),
          reason: blockIpReason.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not block IP.');
      setBlockIpValue('');
      setBlockIpReason('');
      setNotice('IP address blocked.');
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'IP block failed.');
    }
  };

  const handleAddCountryBlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !blockCountryCode) return;
    setNotice(null);
    setErrorMsg(null);
    const countryObj = (data?.blockableCountries ?? []).find((c) => c.code === blockCountryCode);
    try {
      const res = await fetch('/api/admin/security-blocks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          blockType: 'country',
          value: blockCountryCode,
          label: countryObj?.name ?? blockCountryCode,
          reason: blockCountryReason.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not block country.');
      setBlockCountryCode('');
      setBlockCountryReason('');
      setNotice(`Blocked country ${countryObj?.name ?? blockCountryCode}.`);
      await fetchOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Country block failed.');
    }
  };

  const handleToggleSecurityBlock = async (id: number, isActive: boolean) => {
    if (!adminToken) return;
    await fetch(`/api/admin/security-blocks/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ isActive }),
    });
    await fetchOverview();
  };

  const handleDeleteSecurityBlock = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/security-blocks/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetchOverview();
  };

  const handleMarkViolationReviewed = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/violations/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ actionTaken: 'reviewed' }),
    });
    await fetchOverview();
  };

  const handleDeleteViolation = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/violations/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetchOverview();
  };

  const handleCopyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const handleCleanup = async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/cleanup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        deletedMessages: number;
        deletedCalls: number;
        deletedInactiveUsers?: number;
        deletedBrowserTasks?: number;
      };
      setNotice(
        `Cleaned ${json.deletedMessages} messages, ${json.deletedCalls} calls, ${json.deletedInactiveUsers ?? 0} inactive accounts (6m+), and ${json.deletedBrowserTasks ?? 0} expired browser tasks (1d+). Global settings preserved.`,
      );
      await fetchOverview();
    }
  };

  const handleCleanup24h = async () => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/admin/cleanup-24h', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const json = (await res.json()) as { deletedMessages: number; deletedCalls: number };
      setNotice(
        `24-hour chat cleanup complete: removed ${json.deletedMessages} expired messages and ${json.deletedCalls} expired calls. Unexpired chats preserved.`,
      );
      await fetchOverview();
    } else {
      setErrorMsg('Could not run 24-hour chat cleanup.');
    }
  };

  const handleStartEditIntel = (profile: UserIntelligenceProfileDto) => {
    setEditingIntelId(profile.id);
    setIntelDraft({
      displayName: profile.displayName || '',
      communicationStyle: profile.communicationStyle || 'friendly',
      preferredLanguage: profile.preferredLanguage || 'ml',
      preferredResponseStyle: profile.preferredResponseStyle || 'balanced',
      flirtComfortLevel:
        profile.flirtComfortLevel === 'low' || profile.flirtComfortLevel === 'romantic'
          ? profile.flirtComfortLevel
          : 'playful',
      interestsText: profile.interests.join(', '),
      topicsText: profile.favouriteTopics.join(', '),
      personalizationSummary: profile.personalizationSummary || '',
    });
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSaveIntel = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || editingIntelId === null) return;
    setNotice(null);
    setErrorMsg(null);
    const parseCsv = (val: string) =>
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);
    const res = await fetch(`/api/admin/intelligence/${editingIntelId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        displayName: intelDraft.displayName.trim() || null,
        communicationStyle: intelDraft.communicationStyle.trim() || 'friendly',
        preferredLanguage: intelDraft.preferredLanguage.trim() || 'ml',
        preferredResponseStyle: intelDraft.preferredResponseStyle.trim() || 'balanced',
        flirtComfortLevel: intelDraft.flirtComfortLevel,
        interests: parseCsv(intelDraft.interestsText),
        favouriteTopics: parseCsv(intelDraft.topicsText),
        personalizationSummary: intelDraft.personalizationSummary.trim(),
      }),
    });
    if (res.ok) {
      setEditingIntelId(null);
      setNotice('User intelligence profile updated.');
      await fetchOverview();
    } else {
      setErrorMsg('Could not update user intelligence profile.');
    }
  };

  const handleDeleteIntel = async (id: number) => {
    if (!adminToken) return;
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch(`/api/admin/intelligence/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      if (editingIntelId === id) setEditingIntelId(null);
      setNotice('Deleted stored user intelligence profile.');
      await fetchOverview();
    } else {
      setErrorMsg('Could not delete user intelligence profile.');
    }
  };

  if (!adminToken) {
    return (
      <div className="flex-1 flex flex-col px-5 py-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-rose-200 hover:text-white mb-8 self-start cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="glass-ruby rounded-[28px] p-6 space-y-5 my-auto">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-600/25 border border-rose-400/35 text-rose-300">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-display text-3xl font-semibold text-white">
              {needsBootstrap ? 'Admin Setup' : 'Admin Login'}
            </h1>
            <p className="text-xs text-rose-200/75">
              {needsBootstrap
                ? 'Set your secure admin password for first-run access.'
                : 'Sign in to manage voices, users, time limits & coupons.'}
            </p>
          </div>

          {authError && (
            <p className="rounded-xl bg-rose-950/75 border border-rose-500/40 px-3 py-2 text-xs text-rose-100">
              {authError}
            </p>
          )}

          <form onSubmit={(e) => void handleAuthSubmit(e)} autoComplete="off" className="space-y-3.5">
            <input
              type="email"
              name="admin-email-entry"
              autoComplete="off"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter admin email"
              className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3.5 py-2.5 text-sm text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
            />
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="admin-password-entry"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsBootstrap ? 'Create password (min 6)' : 'Enter password'}
                className="w-full rounded-xl bg-black/45 border border-rose-500/30 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600/20 border border-rose-400/35 text-rose-200 hover:text-white hover:bg-rose-600/45 transition-all cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {authBusy ? 'Verifying...' : needsBootstrap ? 'Set Password & Enter' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col px-4 pb-6 pt-3 overflow-y-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-rose-200 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Call
        </button>
        <div className="flex items-center gap-2">
          {data?.adminRole && (
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                data.adminRole === 'super_admin'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
              }`}
            >
              {data.adminRole === 'super_admin' ? 'Super Admin' : 'Admin'}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchOverview()}
            aria-label="Refresh"
            className="p-2 rounded-full bg-white/[0.06] border border-white/10 text-rose-200 hover:text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken(null);
              setData(null);
            }}
            aria-label="Sign out"
            className="p-2 rounded-full bg-white/[0.06] border border-white/10 text-rose-300 hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Horizontal Admin Tab Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['overview', 'Overview'],
            ['assistant_upgrade', 'Assistant'],
            ['theme', 'Theme'],
            ['voices', 'Voices (20)'],
            ['voice_commands', 'Voice Cmds'],
            ['live_online', 'Live Online'],
            ['login_history', 'Login History'],
            ['analytics', 'Analytics'],
            ['users', 'Users'],
            ['coupons', 'Coupons'],
            ['plans', 'Plans & Access'],
            ['security', 'IP & Security'],
            ['system_health', 'Health'],
            ['header', 'Header'],
            ['intelligence', 'Intelligence'],
            ['media_files', 'Images & Files'],
            ['faces', 'Faces'],
            ['rules', 'Rules'],
            ['settings', 'Settings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === id
                ? 'bg-gradient-to-r from-rose-600 to-red-700 text-white'
                : 'bg-white/[0.05] text-rose-200/75 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/55 px-3 py-2 text-xs text-emerald-100">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/60 px-3 py-2 text-xs text-rose-100">
          {errorMsg}
        </div>
      )}

      {loading && !data ? (
        <div className="py-12 text-center text-xs text-rose-200/70">Loading...</div>
      ) : data ? (
        <>
          {tab === 'overview' && (
            <div className="space-y-2.5">
              {/* Quick Master Switches: Live Voice Chat & Coupon System */}
              <AdminAccordionCard
                title="Live Master Controls"
                badge={`Voice ${data.settings.liveVoiceEnabled !== false ? 'ON' : 'OFF'} · G:${data.settings.googleLoginEnabled !== false ? 'ON' : 'OFF'} · FB:${data.settings.facebookLoginEnabled !== false ? 'ON' : 'OFF'}`}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                accent="emerald"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Live Voice Chat</p>
                    <p className="text-[10px] text-rose-200/70">
                      {data.settings.liveVoiceEnabled !== false
                        ? 'ON — Users can call normally'
                        : 'OFF — Main screen is black & white locked (only Google Sign In/Out works)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickSettingToggle(
                        { liveVoiceEnabled: data.settings.liveVoiceEnabled === false },
                        data.settings.liveVoiceEnabled === false
                          ? 'Live Voice Chat turned ON.'
                          : 'Live Voice Chat turned OFF — active calls ended.',
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-colors ${
                      data.settings.liveVoiceEnabled !== false
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-neutral-700 text-neutral-200 hover:bg-neutral-600'
                    }`}
                  >
                    {data.settings.liveVoiceEnabled !== false ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Coupon System</p>
                    <p className="text-[10px] text-rose-200/70">
                      {data.settings.couponsEnabled !== false
                        ? 'ON — Time limits & 4-digit coupons active'
                        : 'OFF — Unlimited talk time for everyone; coupon UI hidden'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickSettingToggle(
                        { couponsEnabled: data.settings.couponsEnabled === false },
                        data.settings.couponsEnabled === false
                          ? 'Coupon system turned ON.'
                          : 'Coupon system turned OFF — everyone has unlimited talk time.',
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-colors ${
                      data.settings.couponsEnabled !== false
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-neutral-700 text-neutral-200 hover:bg-neutral-600'
                    }`}
                  >
                    {data.settings.couponsEnabled !== false ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Google Login</p>
                    <p className="text-[10px] text-rose-200/70">
                      {data.settings.googleLoginEnabled !== false
                        ? 'ON — Shown on login screen'
                        : 'OFF — Hidden after logout (active users stay logged in)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickSettingToggle(
                        { googleLoginEnabled: data.settings.googleLoginEnabled === false },
                        data.settings.googleLoginEnabled === false
                          ? 'Google Login turned ON.'
                          : 'Google Login turned OFF — logged-in users unaffected.',
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-colors ${
                      data.settings.googleLoginEnabled !== false
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-neutral-700 text-neutral-200 hover:bg-neutral-600'
                    }`}
                  >
                    {data.settings.googleLoginEnabled !== false ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Facebook Login</p>
                    <p className="text-[10px] text-rose-200/70">
                      {data.settings.facebookLoginEnabled !== false
                        ? 'ON — Shown on login screen'
                        : 'OFF — Hidden after logout (active users stay logged in)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickSettingToggle(
                        { facebookLoginEnabled: data.settings.facebookLoginEnabled === false },
                        data.settings.facebookLoginEnabled === false
                          ? 'Facebook Login turned ON.'
                          : 'Facebook Login turned OFF — logged-in users unaffected.',
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-colors ${
                      data.settings.facebookLoginEnabled !== false
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-neutral-700 text-neutral-200 hover:bg-neutral-600'
                    }`}
                  >
                    {data.settings.facebookLoginEnabled !== false ? 'ON' : 'OFF'}
                  </button>
                </div>
              </AdminAccordionCard>

              <AdminAccordionCard
                title="Overview Stats"
                badge={`${data.stats.totalUsers} Users · ${data.stats.totalCalls} Calls`}
                icon={<BarChart3 className="h-3.5 w-3.5" />}
                accent="rose"
              >
                <AdminStatBox
                  colsClass="grid-cols-2 sm:grid-cols-3"
                  items={[
                    { label: 'Total Users', value: data.stats.totalUsers },
                    { label: 'Blocked', value: data.stats.blockedUsers, tone: data.stats.blockedUsers > 0 ? 'rose' : 'default' },
                    { label: 'Total Calls', value: data.stats.totalCalls, tone: 'sky' },
                    { label: 'Total Talk Time', value: formatTalkTime(data.stats.totalTalkSeconds), tone: 'emerald' },
                    { label: 'Active 24h Chats', value: data.stats.active24hMessages ?? 0 },
                    { label: 'Safety Violations', value: data.safetyViolations?.length ?? 0, tone: (data.safetyViolations?.length ?? 0) > 0 ? 'amber' : 'default' },
                    { label: 'IP/Country Blocks', value: data.securityBlocks?.length ?? 0 },
                    { label: 'Coupon Cards', value: data.stats.totalCoupons, tone: 'amber' },
                    { label: 'Saved Faces', value: data.stats.totalKnownFaces },
                  ]}
                />
              </AdminAccordionCard>

              <AdminAccordionCard
                title="Maintenance Cleanup"
                badge={`${(data.stats.expiredMessagesPending ?? 0) + (data.stats.expiredAccountsPending ?? 0)} Pending`}
                icon={<Trash2 className="h-3.5 w-3.5" />}
                accent="amber"
              >
                <button
                  type="button"
                  onClick={() => void handleCleanup24h()}
                  className="w-full py-2.5 rounded-xl text-xs font-medium text-amber-100 border border-amber-400/35 bg-amber-950/35 hover:bg-amber-900/45 cursor-pointer"
                >
                  Run 24-Hour Chat Cleanup ({data.stats.expiredMessagesPending ?? 0} expired pending)
                </button>
                <button
                  type="button"
                  onClick={() => void handleCleanup()}
                  className="w-full py-2.5 rounded-xl text-xs font-medium text-rose-100 border border-rose-500/30 bg-rose-950/40 hover:bg-rose-900/50 cursor-pointer"
                >
                  Run 6-Month Account Cleanup ({data.stats.expiredAccountsPending ?? 0} accounts pending)
                </button>
              </AdminAccordionCard>
            </div>
          )}

          {tab === 'security' && (() => {
            const blocks = data.securityBlocks ?? [];
            const ipBlocks = blocks.filter((b) => b.blockType === 'ip');
            const countryBlocks = blocks.filter((b) => b.blockType === 'country');
            const violations = data.safetyViolations ?? [];
            const countries = data.blockableCountries ?? [];
            const usersById = new Map(data.users.map((u) => [u.id, u]));

            return (
              <div className="space-y-2.5">
                {/* Auto-Moderation Settings Card */}
                <AdminAccordionCard
                  title="Explicit Content Guard"
                  badge={`Limit ${data.settings.explicitStrikeLimit ?? 3}`}
                  icon={<ShieldAlert className="h-3.5 w-3.5" />}
                  accent="amber"
                  headerRight={
                    <button
                      type="button"
                      onClick={() =>
                        void handleQuickSettingToggle(
                          { explicitModerationEnabled: data.settings.explicitModerationEnabled === false },
                          data.settings.explicitModerationEnabled === false
                            ? 'Explicit content moderation enabled.'
                            : 'Explicit content moderation paused.',
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold cursor-pointer shrink-0 ${
                        data.settings.explicitModerationEnabled !== false
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-700 text-neutral-200'
                      }`}
                    >
                      {data.settings.explicitModerationEnabled !== false ? 'ON' : 'OFF'}
                    </button>
                  }
                >
                  <p className="text-[10.5px] text-rose-200/70">
                    Logs speaker name/email &amp; auto-blocks after strike limit.
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <span className="text-[11px] text-rose-100/85">Auto-Block Strike Limit</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={settingsDraft.explicitStrikeLimit ?? data.settings.explicitStrikeLimit ?? 3}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            explicitStrikeLimit: Math.max(1, Math.min(10, Number(e.target.value) || 3)),
                          }))
                        }
                        className="w-16 rounded-lg bg-black/50 border border-rose-500/30 px-2 py-1 text-xs tabular-nums text-white text-center"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleQuickSettingToggle(
                            { explicitStrikeLimit: settingsDraft.explicitStrikeLimit ?? 3 },
                            `Auto-block strike limit set to ${settingsDraft.explicitStrikeLimit ?? 3}.`,
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </AdminAccordionCard>

                {/* IP Address Block */}
                <AdminAccordionCard
                  title="IP Address Block"
                  badge={`${ipBlocks.length}`}
                  icon={<ShieldBan className="h-3.5 w-3.5" />}
                  accent="rose"
                >
                  <form onSubmit={(e) => void handleAddIpBlock(e)} className="space-y-2">
                    <input
                      type="text"
                      value={blockIpValue}
                      onChange={(e) => setBlockIpValue(e.target.value)}
                      placeholder="IP or prefix (e.g. 103.21.45.8 or 103.21.*)"
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-3 py-2 text-xs font-mono text-white placeholder:text-rose-200/40"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={blockIpReason}
                        onChange={(e) => setBlockIpReason(e.target.value)}
                        placeholder="Reason (optional)"
                        className="flex-1 rounded-xl bg-black/50 border border-rose-500/30 px-3 py-1.5 text-xs text-white placeholder:text-rose-200/40"
                      />
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                      >
                        Block IP
                      </button>
                    </div>
                  </form>
                  {ipBlocks.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {ipBlocks.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-semibold text-white truncate">{b.value}</p>
                            {b.reason && <p className="text-[10px] text-rose-200/65 truncate">{b.reason}</p>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleSecurityBlock(b.id, !b.isActive)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                b.isActive
                                  ? 'bg-emerald-700/40 text-emerald-100'
                                  : 'bg-neutral-700 text-neutral-300'
                              }`}
                            >
                              {b.isActive ? 'Active' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSecurityBlock(b.id)}
                              aria-label="Delete IP block"
                              className="text-rose-300 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </AdminAccordionCard>

                {/* Country Block Selector */}
                <AdminAccordionCard
                  title="Country Block Selector"
                  badge={`${countryBlocks.length}`}
                  icon={<Globe className="h-3.5 w-3.5" />}
                  accent="sky"
                >
                  <form onSubmit={(e) => void handleAddCountryBlock(e)} className="space-y-2">
                    <select
                      value={blockCountryCode}
                      onChange={(e) => setBlockCountryCode(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-3 py-2 text-xs text-white"
                    >
                      <option value="">Select country to block...</option>
                      {countries.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={blockCountryReason}
                        onChange={(e) => setBlockCountryReason(e.target.value)}
                        placeholder="Reason (optional)"
                        className="flex-1 rounded-xl bg-black/50 border border-rose-500/30 px-3 py-1.5 text-xs text-white placeholder:text-rose-200/40"
                      />
                      <button
                        type="submit"
                        disabled={!blockCountryCode}
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 disabled:opacity-45 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                      >
                        Block Country
                      </button>
                    </div>
                  </form>
                  {countryBlocks.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {countryBlocks.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">
                              {b.label || b.value} <span className="font-mono text-rose-300">({b.value})</span>
                            </p>
                            {b.reason && <p className="text-[10px] text-rose-200/65 truncate">{b.reason}</p>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleSecurityBlock(b.id, !b.isActive)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                b.isActive
                                  ? 'bg-emerald-700/40 text-emerald-100'
                                  : 'bg-neutral-700 text-neutral-300'
                              }`}
                            >
                              {b.isActive ? 'Active' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSecurityBlock(b.id)}
                              aria-label="Delete country block"
                              className="text-rose-300 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </AdminAccordionCard>

                {/* Explicit Sexual Content Violations Record Log */}
                <AdminAccordionCard
                  title="Violation Log"
                  badge={`${violations.length}`}
                  icon={<ShieldAlert className="h-3.5 w-3.5" />}
                  accent={violations.length > 0 ? 'rose' : 'emerald'}
                >
                  {violations.length === 0 ? (
                    <div className="glass-ruby rounded-2xl py-6 text-center text-xs text-rose-200/65">
                      No violations recorded.
                    </div>
                  ) : (
                    violations.map((v) => {
                      const linkedUser = v.userId ? usersById.get(v.userId) : undefined;
                      return (
                        <div
                          key={v.id}
                          className="glass-ruby rounded-2xl p-3.5 space-y-2 text-[11px]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                {v.displayName || linkedUser?.displayName || v.guestSessionId || 'Guest User'}
                              </p>
                              <p className="text-[10px] text-rose-200/80 truncate">
                                {v.userEmail || linkedUser?.email || 'No email (guest)'}
                              </p>
                              <p className="text-[10px] text-rose-200/55 font-mono truncate">
                                IP: {v.ipAddress || 'unknown'} · Country: {v.countryCode || '—'} · Strike #{v.strikeCount}
                              </p>
                            </div>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase shrink-0 ${
                                v.actionTaken === 'auto_blocked'
                                  ? 'bg-rose-600/35 text-rose-100 border border-rose-400/50'
                                  : v.actionTaken === 'reviewed'
                                    ? 'bg-emerald-600/25 text-emerald-100'
                                    : 'bg-amber-500/25 text-amber-100'
                              }`}
                            >
                              {v.actionTaken.replace('_', ' ')}
                            </span>
                          </div>

                          <p className="rounded-xl bg-black/50 border border-white/10 px-2.5 py-2 text-[11px] text-rose-50/90 leading-snug">
                            &ldquo;{v.transcriptExcerpt}&rdquo;
                          </p>
                          {v.matchedTerms && v.matchedTerms.trim().length > 0 && (
                            <p className="text-[10px] text-amber-200/80">
                              Flagged terms: {v.matchedTerms}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[10px] text-rose-200/50">
                              {new Date(v.createdAt).toLocaleString()}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {linkedUser && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateUser(linkedUser, {
                                      isBlocked: !linkedUser.isBlocked,
                                    })
                                  }
                                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                                    linkedUser.isBlocked
                                      ? 'bg-emerald-700/50 text-emerald-100'
                                      : 'bg-rose-700/60 text-white'
                                  }`}
                                >
                                  {linkedUser.isBlocked ? 'Unblock User' : 'Block User'}
                                </button>
                              )}
                              {v.actionTaken !== 'reviewed' && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkViolationReviewed(v.id)}
                                  className="px-2 py-1 rounded-lg text-[10px] bg-white/10 text-rose-100 cursor-pointer"
                                >
                                  Reviewed
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteViolation(v.id)}
                                aria-label="Delete violation"
                                className="p-1 text-rose-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </AdminAccordionCard>
              </div>
            );
          })()}

          {tab === 'intelligence' && (() => {
            const profiles = data.intelligenceProfiles ?? [];
            const usersById = new Map(data.users.map((u) => [u.id, u]));
            const q = intelQuery.trim().toLowerCase();
            const filtered = q
              ? profiles.filter((p) => {
                  const hay = [
                    p.displayName || '',
                    p.profileKey,
                    p.communicationStyle,
                    p.preferredLanguage,
                    ...p.interests,
                    ...p.favouriteTopics,
                    ...p.frequentlyDiscussedSubjects,
                  ]
                    .join(' ')
                    .toLowerCase();
                  return hay.includes(q);
                })
              : profiles;

            return (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-white uppercase">
                    <BrainCircuit className="h-4 w-4 text-rose-400 shrink-0" />
                    USER INTELLIGENCE &amp; PERSONALIZATION
                  </div>
                  <p className="text-[11px] text-rose-200/70">
                    Isolated AI learning profiles (separate from 24-hour chats). Passwords, tokens, and secrets are never displayed.
                  </p>
                </div>

                <AdminAccordionCard
                  title="Intelligence Summary"
                  badge={`${profiles.length} Profiles · ${data.stats.active24hMessages ?? 0} Msgs`}
                  icon={<BrainCircuit className="h-3.5 w-3.5" />}
                  accent="rose"
                >
                  <AdminStatBox
                    colsClass="grid-cols-3"
                    items={[
                      { label: 'Profiles', value: profiles.length },
                      { label: '24h Msgs', value: data.stats.active24hMessages ?? 0, tone: 'emerald' },
                      { label: '6m Pending', value: data.stats.expiredAccountsPending ?? 0, tone: 'amber' },
                    ]}
                  />
                </AdminAccordionCard>

                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-rose-200/50 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={intelQuery}
                    onChange={(e) => setIntelQuery(e.target.value)}
                    placeholder="Search user, interest, topic, or language..."
                    className="w-full rounded-xl bg-black/50 border border-rose-500/30 pl-8 pr-3 py-2 text-xs text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
                  />
                </div>

                {editingIntelId !== null && (
                  <form
                    onSubmit={(e) => void handleSaveIntel(e)}
                    className="glass-ruby rounded-2xl p-3.5 space-y-2 border border-rose-400/55"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-white">Edit Profile #{editingIntelId}</p>
                      <button
                        type="button"
                        onClick={() => setEditingIntelId(null)}
                        className="text-[11px] text-rose-200/80 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <input
                      type="text"
                      value={intelDraft.displayName}
                      onChange={(e) => setIntelDraft((d) => ({ ...d, displayName: e.target.value }))}
                      placeholder="Display name"
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={intelDraft.communicationStyle}
                        onChange={(e) =>
                          setIntelDraft((d) => ({ ...d, communicationStyle: e.target.value }))
                        }
                        placeholder="Communication style"
                        className="rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={intelDraft.preferredLanguage}
                        onChange={(e) =>
                          setIntelDraft((d) => ({ ...d, preferredLanguage: e.target.value }))
                        }
                        placeholder="Language (ml/en)"
                        className="rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={intelDraft.preferredResponseStyle}
                        onChange={(e) =>
                          setIntelDraft((d) => ({ ...d, preferredResponseStyle: e.target.value }))
                        }
                        placeholder="Response style"
                        className="rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                      />
                      <select
                        value={intelDraft.flirtComfortLevel}
                        onChange={(e) =>
                          setIntelDraft((d) => ({
                            ...d,
                            flirtComfortLevel: e.target.value as 'low' | 'playful' | 'romantic',
                          }))
                        }
                        className="rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="low">Tone: Formal/Low</option>
                        <option value="playful">Tone: Playful</option>
                        <option value="romantic">Tone: Romantic/Shy</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={intelDraft.interestsText}
                      onChange={(e) =>
                        setIntelDraft((d) => ({ ...d, interestsText: e.target.value }))
                      }
                      placeholder="Interests (comma separated)"
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={intelDraft.topicsText}
                      onChange={(e) => setIntelDraft((d) => ({ ...d, topicsText: e.target.value }))}
                      placeholder="Favourite topics (comma separated)"
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={intelDraft.personalizationSummary}
                      onChange={(e) =>
                        setIntelDraft((d) => ({ ...d, personalizationSummary: e.target.value }))
                      }
                      placeholder="AI personalization summary..."
                      className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      Save Intelligence Profile
                    </button>
                  </form>
                )}

                <AdminAccordionCard
                  title="Learned User Profiles"
                  badge={`${filtered.length}`}
                  icon={<Users className="h-3.5 w-3.5" />}
                  accent="sky"
                >
                {filtered.length === 0 ? (
                  <div className="rounded-xl bg-black/35 border border-white/10 py-6 text-center text-xs text-rose-200/65">
                    No learned user intelligence profiles yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filtered.map((p) => {
                      const linkedUser = p.userId ? usersById.get(p.userId) : undefined;
                      const regDate = linkedUser?.createdAt || p.createdAt;
                      return (
                        <div key={p.id} className="glass-ruby rounded-2xl p-3.5 space-y-2 text-[11px]">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-white truncate">
                                  {p.displayName || linkedUser?.displayName || p.profileKey}
                                </p>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase shrink-0 ${
                                    p.isGuest
                                      ? 'bg-amber-500/20 text-amber-200'
                                      : 'bg-emerald-500/20 text-emerald-200'
                                  }`}
                                >
                                  {p.isGuest ? 'Guest' : 'User'}
                                </span>
                              </div>
                              <p className="text-[10px] text-rose-200/65 truncate">{p.profileKey}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditIntel(p)}
                                aria-label="Edit intelligence profile"
                                className="p-1.5 rounded-lg bg-white/[0.06] border border-rose-500/25 text-rose-200 hover:text-white cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteIntel(p.id)}
                                aria-label="Delete intelligence profile"
                                className="p-1.5 rounded-lg bg-white/[0.06] border border-rose-500/25 text-rose-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/40 p-2 text-[10px]">
                            <div>
                              <span className="text-rose-200/60 block">Registered</span>
                              <span className="text-white">
                                {new Date(regDate).toLocaleDateString()}
                              </span>
                            </div>
                            <div>
                              <span className="text-rose-200/60 block">Last Active</span>
                              <span className="text-white">
                                {new Date(p.lastActiveAt).toLocaleDateString()}
                              </span>
                            </div>
                            <div>
                              <span className="text-rose-200/60 block">Chats</span>
                              <span className="font-mono text-rose-200">{p.totalConversations}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <p className="text-rose-100/85">
                              <span className="text-rose-200/60">Style:</span> {p.communicationStyle}
                            </p>
                            <p className="text-rose-100/85">
                              <span className="text-rose-200/60">Lang:</span> {p.preferredLanguage}
                            </p>
                            <p className="text-rose-100/85">
                              <span className="text-rose-200/60">Replies:</span>{' '}
                              {p.preferredResponseStyle}
                            </p>
                            <p className="text-rose-100/85">
                              <span className="text-rose-200/60">Vibe:</span> {p.flirtComfortLevel}
                            </p>
                          </div>

                          {p.interests.length > 0 && (
                            <p className="text-[10px] text-rose-100/85">
                              <span className="text-rose-300 font-medium">Interests:</span>{' '}
                              {p.interests.join(', ')}
                            </p>
                          )}
                          {p.favouriteTopics.length > 0 && (
                            <p className="text-[10px] text-rose-100/85">
                              <span className="text-rose-300 font-medium">Topics:</span>{' '}
                              {p.favouriteTopics.join(', ')}
                            </p>
                          )}
                          {p.frequentlyDiscussedSubjects.length > 0 && (
                            <p className="text-[10px] text-rose-100/85">
                              <span className="text-rose-300 font-medium">Frequent:</span>{' '}
                              {p.frequentlyDiscussedSubjects.join(', ')}
                            </p>
                          )}
                          {p.personalityTraits.length > 0 && (
                            <p className="text-[10px] text-rose-100/85">
                              <span className="text-rose-300 font-medium">Traits:</span>{' '}
                              {p.personalityTraits.join(', ')}
                            </p>
                          )}
                          {p.emotionalPreferences.length > 0 && (
                            <p className="text-[10px] text-rose-100/85">
                              <span className="text-rose-300 font-medium">Emotional prefs:</span>{' '}
                              {p.emotionalPreferences.join(', ')}
                            </p>
                          )}
                          {p.personalizationSummary && (
                            <p className="text-[10px] text-emerald-100/90 bg-emerald-950/35 rounded-lg px-2.5 py-1.5 leading-snug">
                              {p.personalizationSummary}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                </AdminAccordionCard>
              </div>
            );
          })()}

          {tab === 'voices' && (
            <div className="space-y-2.5">
              {/* Exactly 2 Voice Cards: Female & Male */}
              <AdminAccordionCard
                title="Voice Selection (2 Voices)"
                badge={voiceGenderDraft === 'male' ? 'Male' : 'Female'}
                icon={<Mic2 className="h-3.5 w-3.5" />}
                accent="rose"
              >
              <div className="grid grid-cols-1 gap-2">
                {data.voicePresets.slice(0, 2).map((preset) => {
                  const gender = preset.gender === 'male' ? 'male' : 'female';
                  const selected = voiceGenderDraft === gender;
                  const applied = (data.settings.voiceGender ?? 'female') === gender;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setVoiceGenderDraft(gender)}
                      className={`w-full text-left rounded-2xl p-3.5 border transition-all cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-rose-600/35 to-red-950/75 border-rose-400/80'
                          : 'bg-black/35 border-rose-500/20 hover:border-rose-400/45'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-white">
                            {preset.malayalamLabel}
                          </p>
                          <p className="text-[11px] text-rose-200/75">
                            {preset.label} · {preset.voiceName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {applied && (
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                              Active
                            </span>
                          )}
                          {selected && <Check className="h-4 w-4 text-rose-300 shrink-0" />}
                        </div>
                      </div>
                      <p className="text-[11px] text-rose-100/70 mt-1">{preset.description}</p>
                    </button>
                  );
                })}
              </div>
              </AdminAccordionCard>

              {/* Tone / Style Controls */}
              <AdminAccordionCard
                title="Tone & Style Controls"
                badge={voiceToneDraft}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                accent="amber"
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    data.voiceToneOptions ?? [
                      { id: 'natural', label: 'Natural', malayalamLabel: 'സ്വാഭാവികം', description: '' },
                      { id: 'calm', label: 'Calm & Gentle', malayalamLabel: 'ശാന്തം', description: '' },
                      { id: 'playful', label: 'Playful & Warm', malayalamLabel: 'കുസൃതി', description: '' },
                      { id: 'energetic', label: 'Energetic', malayalamLabel: 'ഉത്സാഹം', description: '' },
                      { id: 'soft', label: 'Soft & Caring', malayalamLabel: 'മൃദുലം', description: '' },
                    ]
                  ).map((opt) => {
                    const active = voiceToneDraft === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVoiceToneDraft(opt.id)}
                        className={`rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-rose-600/40 border-rose-400 text-white'
                            : 'bg-black/40 border-white/10 text-rose-100/80 hover:border-rose-400/45'
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[10px] text-rose-200/70">{opt.malayalamLabel}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Speaking Speed Slider */}
                <div className="pt-2 space-y-1.5 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white">Speaking Speed</span>
                    <span className="font-mono text-rose-300">
                      {(voiceSpeedDraft / 100).toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={85}
                    max={125}
                    step={5}
                    value={voiceSpeedDraft}
                    onChange={(e) => setVoiceSpeedDraft(Number(e.target.value))}
                    className="w-full accent-rose-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-white/45">
                    <span>0.85x Slow</span>
                    <span>1.00x Natural</span>
                    <span>1.25x Fast</span>
                  </div>
                </div>

                {/* Optional Test Phrase */}
                <div className="pt-2 space-y-1.5 border-t border-white/10">
                  <label className="text-xs font-medium text-white">
                    Test Phrase (Optional)
                  </label>
                  <input
                    type="text"
                    value={voiceTestPhrase}
                    onChange={(e) => setVoiceTestPhrase(e.target.value)}
                    placeholder="അസ്സലാമു അലൈക്കും! മാഷാ അള്ളാഹ്, എങ്ങനെയുണ്ട്?"
                    className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-white/35 outline-none focus:border-rose-400"
                  />
                </div>

                {/* Test Voice & Apply Buttons */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={voiceTesting}
                    onClick={() => void handleTestVoiceAudio()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/50 bg-white/[0.08] py-2.5 text-xs font-semibold text-white hover:bg-white/[0.14] disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 text-rose-300" />
                    {voiceTesting ? 'Generating…' : 'Test Voice'}
                  </button>
                  <button
                    type="button"
                    disabled={voiceApplying}
                    onClick={() =>
                      void applyVoicePreset(voiceGenderDraft, voiceToneDraft, voiceSpeedDraft)
                    }
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {voiceApplying ? 'Saving…' : 'Apply Voice'}
                  </button>
                </div>

                {/* Real playable WAV audio output from Gemini Live */}
                {voiceTestAudioUrl && (
                  <div className="rounded-xl bg-black/50 border border-emerald-400/35 p-2.5 space-y-1">
                    <p className="text-[10.5px] font-medium text-emerald-200">
                      Live Voice Preview Ready
                    </p>
                    <audio
                      controls
                      autoPlay
                      src={voiceTestAudioUrl}
                      className="w-full h-9"
                    />
                  </div>
                )}
              </AdminAccordionCard>

              <AdminAdvancedVoiceSection
                key={`${data.settings.voiceName}-${data.settings.voiceSpeed}-${data.settings.voicePitch}-${data.settings.voiceVolume}-${data.settings.voiceTone}-${data.settings.arabicExpressionsEnabled}`}
                settings={data.settings}
                onSaveSettings={handleSaveAdvancedVoiceSettings}
                onResetDefaults={handleResetVoiceSettings}
                onPreviewVoice={handleTestVoiceAudio}
              />
            </div>
          )}

          {tab === 'voice_commands' && (
            <AdminVoiceCommandsSection
              commands={data.voiceCommands ?? []}
              adminRole={data.adminRole}
              onRunCommand={handleRunVoiceCommand}
            />
          )}

          {tab === 'live_online' && (
            <AdminLiveUsersSection
              sessions={data.accessSessions ?? []}
              mode="online"
            />
          )}

          {tab === 'login_history' && (
            <AdminLiveUsersSection
              sessions={data.accessSessions ?? []}
              mode="history"
            />
          )}

          {tab === 'analytics' && (
            <AdminAnalyticsSection analytics={data.analytics} />
          )}

          {tab === 'system_health' && (
            <AdminSystemHealthSection
              health={data.systemHealth}
              onRefresh={handleRefreshSystemHealth}
            />
          )}

          {tab === 'faces' && (
            <div className="space-y-2.5">
              <AdminAccordionCard
                title={editingFaceId !== null ? 'Edit Saved Face' : 'Add Face to Shelf'}
                badge={editingFaceId !== null ? 'Editing' : 'New'}
                icon={<ScanFace className="h-3.5 w-3.5" />}
                accent="rose"
                open={editingFaceId !== null ? true : undefined}
              >
              <form
                onSubmit={(e) => void handleSaveFace(e)}
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  {editingFaceId !== null && (
                    <button
                      type="button"
                      onClick={handleCancelEditFace}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-200/80 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                      Cancel
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {/* Compact Photo Picker Preview */}
                  <button
                    type="button"
                    onClick={() => faceFileInputRef.current?.click()}
                    aria-label="Choose face photo"
                    className="relative h-16 w-16 shrink-0 rounded-xl overflow-hidden border border-dashed border-rose-400/55 bg-black/50 flex flex-col items-center justify-center text-rose-200/75 hover:border-rose-300 hover:text-white transition-colors cursor-pointer"
                  >
                    {facePreviewUrl ? (
                      <img
                        src={facePreviewUrl}
                        alt="Preview"
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <>
                        <Upload className="h-4 w-4 mb-0.5" />
                        <span className="text-[9px] tracking-wide">Photo</span>
                      </>
                    )}
                  </button>
                  <input
                    ref={faceFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFaceFileChange(e)}
                    className="hidden"
                  />

                  <div className="flex-1 space-y-2 min-w-0">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={faceName}
                      onChange={(e) => setFaceName(e.target.value)}
                      placeholder="Person name"
                      className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
                    />
                    <button
                      type="submit"
                      disabled={faceBusy}
                      className="w-full py-1.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 disabled:opacity-50 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {faceBusy
                        ? 'Saving...'
                        : editingFaceId !== null
                          ? 'Update Face'
                          : 'Add Face'}
                    </button>
                  </div>
                </div>
              </form>
              </AdminAccordionCard>

              {/* Stylish Compact 3-Column Ruby Glass Shelf */}
              <AdminAccordionCard
                title="Face Shelf"
                badge={`${data.knownFaces.length}`}
                icon={<ScanFace className="h-3.5 w-3.5" />}
                accent="sky"
              >

                {data.knownFaces.length === 0 ? (
                  <div className="glass-ruby rounded-2xl py-8 text-center text-xs text-rose-200/60">
                    No faces saved yet. Add a photo &amp; name above.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Array.from(
                      { length: Math.ceil(data.knownFaces.length / 3) },
                      (_, rowIdx) => data.knownFaces.slice(rowIdx * 3, rowIdx * 3 + 3),
                    ).map((row, rowIdx) => (
                      <div key={rowIdx} className="relative pt-1">
                        {/* Mini portrait frames standing on shelf */}
                        <div className="grid grid-cols-3 gap-2.5 px-2 pb-1">
                          {row.map((face) => {
                            const isSelected = editingFaceId === face.id;
                            return (
                              <div
                                key={face.id}
                                className="flex flex-col items-center group"
                              >
                                <div
                                  className={`relative w-full aspect-square max-w-[92px] rounded-xl overflow-hidden bg-black/60 border transition-all ${
                                    isSelected
                                      ? 'border-rose-300 shadow-[0_0_16px_rgba(255,42,77,0.75)] scale-[1.03]'
                                      : 'border-rose-400/40 shadow-[0_8px_16px_-4px_rgba(0,0,0,0.85),0_0_10px_-3px_rgba(255,30,66,0.35)]'
                                  }`}
                                >
                                  <img
                                    src={face.imageDataUrl}
                                    alt={face.name}
                                    className="h-full w-full object-cover object-top"
                                  />
                                  {/* Tiny ruby corner vignette */}
                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/75 to-transparent" />
                                </div>

                                <p className="mt-1.5 w-full text-center text-[11px] font-medium text-white truncate px-0.5 leading-tight">
                                  {face.name}
                                </p>

                                <div className="mt-1 flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditFace(face)}
                                    aria-label={`Edit ${face.name}`}
                                    title="Edit"
                                    className="p-1 rounded-md bg-white/[0.07] border border-rose-500/25 text-rose-200 hover:text-white hover:bg-rose-600/35 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="h-2.5 w-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteFace(face.id)}
                                    aria-label={`Delete ${face.name}`}
                                    title="Delete"
                                    className="p-1 rounded-md bg-white/[0.07] border border-rose-500/25 text-rose-300 hover:text-white hover:bg-rose-600/55 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="h-2.5 w-2.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {/* Illuminated 3D ruby glass shelf ledge */}
                        <div
                          aria-hidden="true"
                          className="h-[7px] w-full rounded-full bg-gradient-to-b from-rose-300/40 via-rose-700/45 to-black/80 border border-rose-400/35 shadow-[0_8px_18px_-3px_rgba(255,30,66,0.52)]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </AdminAccordionCard>
            </div>
          )}

          {tab === 'media_files' && adminToken && (
            <AdminMediaPanel adminToken={adminToken} />
          )}

          {tab === 'plans' && adminToken && (
            <AdminPlansTab adminToken={adminToken} onConfigUpdated={onConfigUpdated} />
          )}

          {tab === 'coupons' && (
            <div className="space-y-2.5">
              <div className="rounded-2xl border border-rose-500/25 bg-gradient-to-r from-[#1d050a]/90 to-[#0a0305]/95 px-3 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">Coupon System</p>
                  <p className="text-[10px] text-rose-200/65 truncate">
                    {data.settings.couponsEnabled !== false
                      ? 'Active — Users redeem 4-digit codes'
                      : 'OFF — Unlimited talk time active'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleQuickSettingToggle(
                      { couponsEnabled: data.settings.couponsEnabled === false },
                      data.settings.couponsEnabled === false
                        ? 'Coupon system turned ON.'
                        : 'Coupon system turned OFF — unlimited talk time active.',
                    )
                  }
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 ${
                    data.settings.couponsEnabled !== false
                      ? 'bg-emerald-600 text-white'
                      : 'bg-neutral-700 text-neutral-200'
                  }`}
                >
                  {data.settings.couponsEnabled !== false ? 'ON' : 'OFF'}
                </button>
              </div>

              <AdminCouponAnalyticsCard analytics={data.couponAnalytics} data={data} />

              <AdminAccordionCard
                title="Generate 4-Digit Coupon"
                badge="New"
                icon={<Plus className="h-3.5 w-3.5" />}
                accent="amber"
              >
              <form
                onSubmit={(e) => void handleGenerateCoupon(e)}
                className="space-y-3"
              >

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-rose-200/70">Time Limit (Minutes)</span>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      required
                      value={couponMinutes}
                      onChange={(e) => setCouponMinutes(Number(e.target.value))}
                      className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-sm tabular-nums text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-rose-200/70">Max Users</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      required
                      value={couponMaxUses}
                      onChange={(e) => setCouponMaxUses(Number(e.target.value))}
                      className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-sm tabular-nums text-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={couponCustomCode}
                    onChange={(e) =>
                      setCouponCustomCode(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="Optional 4-digit"
                    className="rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs font-mono-tabular text-white placeholder:text-rose-200/35"
                  />
                  <input
                    type="text"
                    value={couponNote}
                    onChange={(e) => setCouponNote(e.target.value)}
                    placeholder="Note (optional)"
                    className="rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white placeholder:text-rose-200/35"
                  />
                </div>

                {/* Feature Grants: Theme/Style & AI Browser Automation */}
                <div className="rounded-xl bg-black/35 border border-white/10 p-2.5 space-y-2">
                  <p className="text-[10.5px] font-semibold text-rose-200">
                    Optional Feature Unlocks on This Coupon
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={couponGrantsTheme}
                        onChange={(e) => setCouponGrantsTheme(e.target.checked)}
                        className="accent-rose-500"
                      />
                      Theme &amp; Style
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={couponGrantsBrowser}
                        onChange={(e) => setCouponGrantsBrowser(e.target.checked)}
                        className="accent-sky-500"
                      />
                      AI Browser
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={couponPlanId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCouponPlanId(val);
                        const found = featurePlansList.find((p) => String(p.id) === val);
                        if (found) {
                          setCouponGrantsTheme(found.grantsThemeStyle);
                          setCouponGrantsBrowser(found.grantsBrowserAccess);
                          setCouponDurationDays(found.durationDays);
                          if (found.talkMinutesIncluded > 0) {
                            setCouponMinutes(found.talkMinutesIncluded);
                          }
                        }
                      }}
                      className="rounded-lg bg-black/50 border border-white/15 px-2 py-1.5 text-[11px] text-white"
                    >
                      <option value="">No linked plan</option>
                      {featurePlansList.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      value={couponDurationDays}
                      onChange={(e) => setCouponDurationDays(Number(e.target.value))}
                      placeholder="Days (0=∞)"
                      title="Access duration in days (0 = Lifetime)"
                      className="rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-[11px] text-white tabular-nums"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Generate 4-Digit Coupon
                </button>
              </form>
              </AdminAccordionCard>

              <AdminAccordionCard
                title="Saved Coupon Cards"
                badge={`${data.coupons.length}`}
                icon={<Ticket className="h-3.5 w-3.5" />}
                accent="rose"
              >
                {data.coupons.length === 0 ? (
                  <p className="text-xs text-rose-200/65 text-center py-6">
                    No coupon cards generated yet.
                  </p>
                ) : (
                  data.coupons.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl p-4 border border-rose-400/30 bg-gradient-to-br from-rose-950/65 via-black/75 to-red-950/60 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-2xl font-semibold tracking-[0.22em] text-white">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(c.code)}
                            aria-label={`Copy coupon ${c.code}`}
                            className="text-rose-300 hover:text-white cursor-pointer"
                          >
                            {copiedCode === c.code ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="text-xs text-rose-200/80 tabular-nums">
                          +{c.minutesGranted} min · Used {c.usedCount}/{c.maxUses} ·{' '}
                          {c.isActive ? 'Active' : 'Paused'}
                        </p>
                        {(c.grantsThemeStyle || c.grantsBrowserAccess) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {c.grantsThemeStyle && (
                              <span className="rounded bg-rose-500/25 border border-rose-400/35 px-1.5 py-0.5 text-[9.5px] text-rose-100">
                                Theme &amp; Style
                              </span>
                            )}
                            {c.grantsBrowserAccess && (
                              <span className="rounded bg-sky-500/25 border border-sky-400/35 px-1.5 py-0.5 text-[9.5px] text-sky-100">
                                AI Browser
                              </span>
                            )}
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] text-neutral-200">
                              {c.accessDurationDays === 0 ? 'Lifetime' : `${c.accessDurationDays ?? 30}d`}
                            </span>
                          </div>
                        )}
                        {c.note && <p className="text-[11px] text-rose-200/55">{c.note}</p>}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleCoupon(c.id, !c.isActive)}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-medium border border-rose-400/30 text-rose-100 hover:bg-white/10 cursor-pointer"
                        >
                          {c.isActive ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCoupon(c.id)}
                          aria-label="Delete coupon"
                          className="text-rose-300 hover:text-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </AdminAccordionCard>
            </div>
          )}

          {tab === 'users' && (
            <AdminAccordionCard
              title="Users, Talk Time & Blocking"
              badge={`${data.users.length}`}
              icon={<Users className="h-3.5 w-3.5" />}
              accent="sky"
            >
              {data.users.length === 0 ? (
                <p className="text-xs text-rose-200/65 text-center py-6">
                  No signed-in users yet.
                </p>
              ) : (
                data.users.map((u) => {
                  const remaining = Math.max(0, u.timeLimitSeconds - u.totalSecondsUsed);
                  return (
                    <div
                      key={u.id}
                      className="glass-ruby rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {u.displayName || 'User'}
                          </p>
                          <p className="text-[11px] text-rose-200/70 truncate">{u.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateUser(u, { isBlocked: !u.isBlocked })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer shrink-0 ${
                            u.isBlocked
                              ? 'bg-emerald-700/40 border-emerald-400/40 text-emerald-100'
                              : 'bg-rose-700/35 border-rose-400/40 text-rose-100'
                          }`}
                        >
                          <Ban className="h-3 w-3" />
                          {u.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] border-t border-white/10 pt-2.5">
                        <div>
                          <span className="text-rose-200/60">Total Spoken</span>
                          <p className="font-mono-tabular text-xs font-semibold text-white">
                            {formatTalkTime(u.totalSecondsUsed)}
                          </p>
                        </div>
                        <div>
                          <span className="text-rose-200/60">Remaining</span>
                          <p className="font-mono-tabular text-xs font-semibold text-rose-300">
                            {formatTalkTime(remaining)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={limitInputs[u.id] ?? String(Math.round(u.timeLimitSeconds / 60))}
                          onChange={(e) =>
                            setLimitInputs((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          className="w-20 rounded-lg bg-black/45 border border-rose-500/30 px-2.5 py-1.5 text-xs tabular-nums text-white"
                        />
                        <span className="text-[11px] text-rose-200/70">min limit</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateUser(u, {
                              timeLimitMinutes: Number(limitInputs[u.id] || 0),
                            })
                          }
                          className="ml-auto px-3 py-1.5 rounded-lg text-[11px] font-medium bg-rose-600 text-white hover:brightness-110 cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdateUser(u, { resetUsedTime: true })}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 text-rose-200 hover:text-white cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>

                      {data.adminRole === 'super_admin' && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/5 text-[10px]">
                          <span className="text-rose-200/60 mr-1">
                            Status: <strong className="text-white">{u.accountStatus || 'active'}</strong>
                          </span>
                          {(['active', 'suspended', 'deleted'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleUpdateUserAccountStatus(u.id, st)}
                              className={`px-2 py-0.5 rounded border cursor-pointer capitalize ${
                                (u.accountStatus || 'active') === st
                                  ? 'border-emerald-400/50 bg-emerald-600/30 text-emerald-100'
                                  : 'border-white/15 text-rose-200/75 hover:bg-white/10'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </AdminAccordionCard>
          )}

          {tab === 'rules' && (
            <div className="space-y-2.5">
              <AdminAccordionCard
                title={editingRuleId !== null ? 'Edit Response Rule' : 'Add Response Rule'}
                badge={editingRuleId !== null ? 'Editing' : 'New'}
                icon={<Plus className="h-3.5 w-3.5" />}
                accent="amber"
                open={editingRuleId !== null ? true : undefined}
              >
              <form
                onSubmit={(e) => void handleSaveRule(e)}
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  {editingRuleId !== null && (
                    <button
                      type="button"
                      onClick={handleCancelEditRule}
                      className="text-[11px] text-rose-200/80 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={ruleTrigger}
                  onChange={(e) => setRuleTrigger(e.target.value)}
                  placeholder="When user says..."
                  className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-400"
                />
                <input
                  type="text"
                  required
                  value={ruleResponse}
                  onChange={(e) => setRuleResponse(e.target.value)}
                  placeholder="Farzana replies..."
                  className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-400"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 hover:brightness-110 transition-all cursor-pointer"
                >
                  {editingRuleId !== null ? 'Update Rule' : 'Save Rule'}
                </button>
              </form>
              </AdminAccordionCard>

              <AdminAccordionCard
                title="Saved Response Rules"
                badge={`${data.rules.length}`}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                accent="rose"
              >
                {data.rules.map((r: ConversationRule) => (
                  <div
                    key={r.id}
                    className={`rounded-xl p-3 bg-black/35 border flex items-start justify-between gap-2 transition-colors ${
                      editingRuleId === r.id
                        ? 'border-rose-400/70 bg-rose-950/35'
                        : 'border-rose-500/20'
                    }`}
                  >
                    <div className="text-xs space-y-0.5 min-w-0">
                      <p className="font-medium text-white">&ldquo;{r.triggerPattern}&rdquo;</p>
                      <p className="text-rose-200/75">→ {r.responseText}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditRule(r)}
                        aria-label="Edit rule"
                        title="Edit rule"
                        className="p-1.5 rounded-lg bg-white/[0.06] border border-rose-500/25 text-rose-200 hover:text-white hover:bg-rose-600/30 transition-colors cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRule(r.id)}
                        aria-label="Delete rule"
                        title="Delete rule"
                        className="p-1.5 rounded-lg bg-white/[0.06] border border-rose-500/25 text-rose-300 hover:text-white hover:bg-rose-600/45 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </AdminAccordionCard>
            </div>
          )}

          {tab === 'settings' && (
            <form
              onSubmit={(e) => void handleSaveSettings(e)}
              className="space-y-2.5"
            >
              <AdminAccordionCard
                title="Feature Toggles & Moderation"
                badge={`Voice ${settingsDraft.liveVoiceEnabled !== false ? 'ON' : 'OFF'}`}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                accent="emerald"
              >
                <div className="space-y-2.5">
                <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                  <span>Live Voice Chat Enabled</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.liveVoiceEnabled !== false}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, liveVoiceEnabled: e.target.checked }))
                    }
                    className="h-4 w-4 accent-rose-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                  <span>Coupon System Enabled (OFF = unlimited talk time)</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.couponsEnabled !== false}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, couponsEnabled: e.target.checked }))
                    }
                    className="h-4 w-4 accent-rose-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                  <span>Explicit Content Auto-Moderation</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.explicitModerationEnabled !== false}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        explicitModerationEnabled: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-rose-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs text-white">
                  <span>Auto-Block After Strikes</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={settingsDraft.explicitStrikeLimit ?? 3}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        explicitStrikeLimit: Number(e.target.value),
                      }))
                    }
                    className="w-16 rounded-lg bg-black/50 border border-rose-500/30 px-2 py-1 text-xs tabular-nums text-white text-center"
                  />
                </label>
                <div className="border-t border-white/10 pt-2.5 space-y-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>Natural Arabic Expressions (Ma sha Allah, Alhamdulillah)</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.arabicExpressionsEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          arabicExpressionsEnabled: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>New User Registration Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.registrationEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, registrationEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>Guest Voice Access Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.guestAccessEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, guestAccessEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>Google Login Button Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.googleLoginEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, googleLoginEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>Facebook Login Button Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.facebookLoginEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, facebookLoginEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>Notifications Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.notificationsEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, notificationsEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-white cursor-pointer">
                    <span>IP &amp; Country Blocking Enabled</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.ipBlockingEnabled !== false}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, ipBlockingEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-rose-600"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-amber-200 cursor-pointer">
                    <span>Maintenance Mode (Pause new calls for non-admins)</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.maintenanceMode === true}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, maintenanceMode: e.target.checked }))
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>
                </div>
              </AdminAccordionCard>

              <AdminAccordionCard
                title="Greeting, Free Limit & Prompt"
                badge={`${settingsDraft.defaultFreeMinutes ?? 10}m`}
                icon={<Pencil className="h-3.5 w-3.5" />}
                accent="rose"
              >
              <label className="block space-y-1">
                <span className="text-[11px] text-rose-200/70">Automatic Greeting</span>
                <input
                  type="text"
                  value={settingsDraft.greetingText || ''}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, greetingText: e.target.value }))
                  }
                  className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-rose-200/70">
                  Free Starter Time Limit (Minutes per new user)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={settingsDraft.defaultFreeMinutes ?? 10}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({
                      ...s,
                      defaultFreeMinutes: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs tabular-nums text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-rose-200/70">
                  Personality & Speaking Prompt
                </span>
                <textarea
                  rows={4}
                  value={settingsDraft.personalityPrompt || ''}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, personalityPrompt: e.target.value }))
                  }
                  className="w-full rounded-xl bg-black/45 border border-rose-500/30 px-3 py-2 text-xs text-white"
                />
              </label>
              </AdminAccordionCard>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-700 cursor-pointer"
              >
                Save Settings
              </button>
            </form>
          )}
          {tab === 'header' && adminToken && (
            <AdminHeaderStyleTab
              adminToken={adminToken}
              initialCss={data.settings.headerCustomCss}
              initialGraphicUrl={data.settings.headerGraphicUrl}
              onUpdated={async () => {
                onConfigUpdated();
                await fetchOverview();
              }}
              onNotice={setNotice}
              onError={setErrorMsg}
            />
          )}
          {tab === 'assistant_upgrade' && adminToken && (
            <AdminAssistantUpgradeTab
              adminToken={adminToken}
              initialConfig={data.upgradeConfig}
              onUpdated={async () => {
                onConfigUpdated();
                await fetchOverview();
              }}
              onNotice={setNotice}
              onError={setErrorMsg}
            />
          )}
          {tab === 'theme' && adminToken && (
            <AdminThemeTab
              adminToken={adminToken}
              initialTheme={data.themeConfig}
              onUpdated={async () => {
                onConfigUpdated();
                await fetchOverview();
              }}
              onNotice={setNotice}
              onError={setErrorMsg}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
