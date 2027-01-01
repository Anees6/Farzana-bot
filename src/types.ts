import type { AssistantUpgradeConfig } from './lib/upgrade-config.ts';
import type { UniversalVisualPayload } from './lib/visual-intelligence.ts';
import type { AppThemeConfig } from './lib/theme-config.ts';

export type { AssistantUpgradeConfig, UniversalVisualPayload, AppThemeConfig };
export type AppView = 'call' | 'admin';

export type CallState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speaking'
  | 'interrupted'
  | 'error';

export type VoiceConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'ready'
  | 'reconnecting'
  | 'disconnected'
  | 'failed';

export interface VisualInfoCard {
  title: string;
  subtitle: string;
  summary: string;
  imageUrl: string | null;
  facts: Array<{ label: string; value: string }>;
  sourceLabel: string;
  sourceUrl: string;
  timestamp: string;
}

export type CompanionMood =
  | 'neutral'
  | 'happy'
  | 'loving'
  | 'romantic'
  | 'shy'
  | 'playful'
  | 'funny'
  | 'laughing'
  | 'surprised'
  | 'curious'
  | 'thinking'
  | 'sad'
  | 'excited'
  | 'angry'
  | 'caring'
  | 'serious';

export interface AnimalShowcasePayload {
  id: string;
  animalKey: string;
  displayName: string;
  malayalamName: string;
  soundLabel: string;
  tagline: string;
  imageUrl: string | null;
  timestamp: string;
}

export interface PublicConfig {
  assistantName: string;
  creatorAttribution: string;
  greetingText: string;
  voiceName: string;
  voiceGender?: string;
  voiceStylePreset: string;
  voiceTone?: string;
  voiceSpeed?: number;
  voicePitch?: number;
  voiceVolume?: number;
  voiceEmotion?: string;
  voiceSweetness?: number;
  voiceEnergy?: number;
  voiceStability?: number;
  voiceClarity?: number;
  malayalamPronunciation?: string;
  keralaAccent?: string;
  arabicPronunciation?: string;
  arabicExpressionsEnabled?: boolean;
  speakingPauseMs?: number;
  responseLength?: string;
  speakingStyle?: string;
  defaultLanguage: string;
  defaultFreeMinutes: number;
  retentionDays: number;
  wikipediaEnabled: boolean;
  bargeInEnabled: boolean;
  couponsEnabled: boolean;
  liveVoiceEnabled: boolean;
  registrationEnabled?: boolean;
  guestAccessEnabled?: boolean;
  notificationsEnabled?: boolean;
  ipBlockingEnabled?: boolean;
  maintenanceMode?: boolean;
  headerCustomCss?: string | null;
  headerGraphicUrl?: string | null;
  upgradeConfig?: AssistantUpgradeConfig;
  themeConfig?: AppThemeConfig;
  themeStyleRequiresPlan?: boolean;
  browserRequiresPlan?: boolean;
  subscriptionsEnabled?: boolean;
  googleLoginEnabled?: boolean;
  facebookLoginEnabled?: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  phoneNumber: string | null;
  deviceLabel: string | null;
  preferredLanguage: string;
  consentMemory: boolean;
  consentDevice: boolean;
  role: string;
  accountStatus?: string;
  isBlocked: boolean;
  totalSecondsUsed: number;
  timeLimitSeconds: number;
  lastLoginAt?: string | null;
  lastLogoutAt?: string | null;
  lastIp?: string | null;
  lastCountry?: string | null;
  lastRegion?: string | null;
  lastCity?: string | null;
  lastBrowser?: string | null;
  lastOs?: string | null;
  lastDeviceType?: string | null;
  deletedAt?: string | null;
  lastSeenAt: string;
  retentionExpiresAt?: string | null;
  lifetimeConversations?: number;
  createdAt: string;
}

export interface CallSessionRecord {
  id: number;
  userId: number | null;
  guestSessionId: string | null;
  status: string;
  language: string;
  durationSeconds: number;
  startedAt: string;
  endedAt: string | null;
}

export interface ConversationRule {
  id: number;
  triggerPattern: string;
  matchMode: 'exact' | 'contains' | 'scenario';
  responseText: string;
  scenarioNote: string | null;
  category: 'identity' | 'greeting' | 'general' | 'scenario' | 'malayalam';
  priority: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CouponCardRecord {
  id: number;
  code: string;
  minutesGranted: number;
  maxUses: number;
  usedCount: number;
  discountType?: string;
  discountValue?: number;
  planId?: number | null;
  grantsThemeStyle?: boolean;
  grantsBrowserAccess?: boolean;
  accessDurationDays?: number;
  expiresAt?: string | null;
  assignedUserId?: number | null;
  assignedUserEmail?: string | null;
  isActive: boolean;
  note: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface FeaturePlanRecord {
  id: number;
  name: string;
  description: string;
  priceLabel: string;
  durationDays: number;
  grantsThemeStyle: boolean;
  grantsBrowserAccess: boolean;
  talkMinutesIncluded: number;
  badgeColor: 'rose' | 'emerald' | 'amber' | 'sky' | 'violet' | string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserEntitlementsDto {
  profileKey: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  themeStyleRequiresPlan: boolean;
  browserRequiresPlan: boolean;
  subscriptionsEnabled?: boolean;
  hasThemeAccess: boolean;
  hasBrowserAccess: boolean;
  hasPaidBrowserPlan?: boolean;
  browserFreeUsed?: number;
  browserFreeLimit?: number;
  browserFreeRemaining?: number;
  themeStyleUnlockedUntil: string | null;
  themeStylePermanent: boolean;
  browserAccessUnlockedUntil: string | null;
  browserAccessPermanent: boolean;
  activePlanId: number | null;
  activePlanName: string | null;
  availablePlans: Array<{
    id: number;
    name: string;
    description: string;
    priceLabel: string;
    durationDays: number;
    grantsThemeStyle: boolean;
    grantsBrowserAccess: boolean;
    talkMinutesIncluded: number;
    badgeColor: string;
  }>;
}

export interface KnownFaceRecord {
  id: number;
  name: string;
  imageDataUrl: string;
  mimeType: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiSettings {
  id: number;
  key: string;
  assistantName: string;
  creatorAttribution: string;
  greetingText: string;
  personalityPrompt: string;
  voiceName: string;
  voiceGender?: string;
  voiceStylePreset: string;
  voiceTone?: string;
  voiceSpeed?: number;
  voicePitch?: number;
  voiceVolume?: number;
  voiceEmotion?: string;
  voiceSweetness?: number;
  voiceEnergy?: number;
  voiceStability?: number;
  voiceClarity?: number;
  malayalamPronunciation?: string;
  keralaAccent?: string;
  arabicPronunciation?: string;
  arabicExpressionsEnabled?: boolean;
  speakingPauseMs?: number;
  responseLength?: string;
  speakingStyle?: string;
  defaultLanguage: string;
  defaultFreeMinutes: number;
  retentionDays: number;
  wikipediaEnabled: boolean;
  bargeInEnabled: boolean;
  couponsEnabled: boolean;
  liveVoiceEnabled: boolean;
  registrationEnabled?: boolean;
  guestAccessEnabled?: boolean;
  notificationsEnabled?: boolean;
  ipBlockingEnabled?: boolean;
  maintenanceMode?: boolean;
  explicitModerationEnabled: boolean;
  explicitStrikeLimit: number;
  headerCustomCss?: string | null;
  headerGraphicUrl?: string | null;
  themeStyleRequiresPlan?: boolean;
  browserRequiresPlan?: boolean;
  subscriptionsEnabled?: boolean;
  googleLoginEnabled?: boolean;
  facebookLoginEnabled?: boolean;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorEmail: string | null;
  action: string;
  details: string | null;
  ipHash: string | null;
  createdAt: string;
}

export interface VoicePresetOption {
  id: string;
  gender?: 'female' | 'male';
  label: string;
  malayalamLabel: string;
  region?: string;
  voiceName: string;
  description: string;
}

export interface VoiceToneOptionDto {
  id: 'natural' | 'calm' | 'playful' | 'energetic' | 'soft';
  label: string;
  malayalamLabel: string;
  description: string;
}

export interface AdminOverviewData {
  adminEmail: string;
  adminRole?: 'super_admin' | 'admin';
  stats: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    totalCalls: number;
    totalTalkSeconds: number;
    expiredRecordsPending: number;
    active24hMessages?: number;
    expiredMessagesPending?: number;
    intelligenceProfilesCount?: number;
    expiredAccountsPending?: number;
    totalRules: number;
    totalCoupons: number;
    totalKnownFaces: number;
  };
  settings: AiSettings;
  rules: ConversationRule[];
  voicePresets: VoicePresetOption[];
  voiceToneOptions?: VoiceToneOptionDto[];
  femaleVoiceNames: string[];
  users: UserProfile[];
  intelligenceProfiles?: UserIntelligenceProfileDto[];
  calls: CallSessionRecord[];
  coupons: CouponCardRecord[];
  knownFaces: KnownFaceRecord[];
  auditLogs: AuditLogRecord[];
  securityBlocks?: SecurityBlockRecord[];
  safetyViolations?: SafetyViolationRecord[];
  blockableCountries?: Array<{ code: string; name: string }>;
  accessSessions?: AccessSessionRecord[];
  voiceCommands?: AdminVoiceCommandRecord[];
  analytics?: AdminAnalyticsData;
  couponAnalytics?: CouponAnalyticsData;
  systemHealth?: SystemHealthData;
  upgradeConfig?: AssistantUpgradeConfig;
  themeConfig?: AppThemeConfig;
}

export interface SecurityBlockRecord {
  id: number;
  blockType: 'ip' | 'country';
  value: string;
  label: string | null;
  reason: string | null;
  isActive: boolean;
  expiresAt?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AccessSessionRecord {
  id: number;
  sessionKey: string;
  userId: number | null;
  guestSessionId: string | null;
  userEmail: string | null;
  displayName: string | null;
  role: string;
  ipAddress: string | null;
  countryCode: string | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  deviceType: string | null;
  userAgent: string | null;
  status: string;
  loginAt: string;
  logoutAt: string | null;
  lastActivityAt: string;
}

export interface AdminVoiceCommandRecord {
  id: number;
  actorEmail: string;
  actorRole: string;
  source: string;
  commandText: string;
  toolName: string | null;
  argsJson: string;
  status: string;
  resultSummary: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface SystemEventRecord {
  id: number;
  level: string;
  service: string;
  message: string;
  detailsJson: string;
  createdAt: string;
}

export interface AdminAnalyticsData {
  totalRegisteredUsers: number;
  currentlyLoggedInUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  guestUsersOnline: number;
  activeSessions: number;
  newRegistrationsToday: number;
  newRegistrationsWeek: number;
  newRegistrationsMonth: number;
  neverLoggedInUsers: number;
  suspendedUsers: number;
  deletedUsers: number;
  blockedUsers: number;
  countryBreakdown: Array<{ country: string; code: string; count: number }>;
  deviceBreakdown: Array<{ device: string; count: number }>;
  browserBreakdown: Array<{ browser: string; count: number }>;
  recentLogins: Array<{
    id: number;
    email: string;
    displayName: string | null;
    lastLoginAt: string | null;
    lastLogoutAt: string | null;
    lastSeenAt: string;
    lastCountry: string | null;
    lastDeviceType: string | null;
    lastBrowser: string | null;
    accountStatus: string;
  }>;
  dailyRegistrations: Array<{ date: string; count: number }>;
  timestamp: string;
}

export interface CouponAnalyticsData {
  totalCoupons: number;
  activeCoupons: number;
  inactiveCoupons: number;
  expiredCoupons: number;
  unusedCoupons: number;
  totalRedemptions: number;
  assignedCount: number;
  assignedTodayCount: number;
  redemptions: Array<{
    id: number;
    couponId: number;
    code: string;
    userId: number;
    userEmail: string;
    displayName: string | null;
    minutesAdded: number;
    redeemedAt: string;
  }>;
}

export interface SystemHealthData {
  websiteOnline: boolean;
  databaseConnected: boolean;
  databaseLatencyMs: number;
  voiceServiceConnected: boolean;
  geminiConfigured: boolean;
  activeLiveCalls: number;
  readyPresenceClients: number;
  registrationEnabled: boolean;
  guestAccessEnabled: boolean;
  couponsEnabled: boolean;
  ipBlockingEnabled: boolean;
  liveVoiceEnabled: boolean;
  maintenanceMode: boolean;
  arabicExpressionsEnabled: boolean;
  uptimeSeconds: number;
  memoryRssMb: number;
  recentErrors: SystemEventRecord[];
  timestamp: string;
}

export interface SafetyViolationRecord {
  id: number;
  userId: number | null;
  guestSessionId: string | null;
  userEmail: string | null;
  displayName: string | null;
  ipAddress: string | null;
  countryCode: string | null;
  transcriptExcerpt: string;
  matchedTerms: string;
  strikeCount: number;
  actionTaken: string;
  createdAt: string;
}

export type BrowserActivityPhase =
  | 'idle'
  | 'navigating'
  | 'searching'
  | 'reading'
  | 'clicking'
  | 'typing'
  | 'updating'
  | 'toggling'
  | 'deleting'
  | 'scrolling'
  | 'downloading'
  | 'approval'
  | 'captcha'
  | 'recovering'
  | 'done'
  | 'error';

export interface BrowserTabInfo {
  index: number;
  title: string;
  url: string;
  active: boolean;
}

export interface BrowserActionStep {
  id: string;
  step: number;
  action: string;
  phase: BrowserActivityPhase;
  statusLabel: string;
  detail: string;
  url: string;
  timestamp: string;
  ok: boolean;
}

export interface BrowserApprovalRequest {
  id: string;
  action: string;
  reason: string;
  targetLabel: string;
  url: string;
}

export interface BrowserCursorState {
  x: number;
  y: number;
  clicking: boolean;
  action: string;
  label: string;
  seq: number;
}

export interface BrowserInputField {
  id: string;
  elementId: number;
  label: string;
  type: 'text' | 'email' | 'password' | 'tel' | 'number' | 'otp' | 'search';
  placeholder?: string;
  required?: boolean;
}

export interface BrowserSavedCredentialHint {
  credentialId: number;
  domain: string;
  siteName: string;
  username: string | null;
  email: string | null;
  phoneNumber: string | null;
  hasSavedPassword: boolean;
  registrationStatus: string;
  loginStatus: string;
}

export interface BrowserInputRequest {
  id: string;
  title: string;
  description: string;
  url: string;
  domain?: string;
  intent?: 'login' | 'register' | 'otp' | 'form';
  submitElementId?: number;
  submitLabel?: string;
  fields: BrowserInputField[];
  savedHint?: BrowserSavedCredentialHint | null;
  allowSaveCredential?: boolean;
}

export interface BrowserTaskHistoryItem {
  id: number;
  goal: string;
  status: string;
  currentUrl: string | null;
  summary: string | null;
  stepsCount: number;
  screenshotDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BrowserConnectionMode = 'my_browser' | 'in_app_browser';

export type BrowserControlMode = 'idle' | 'autonomous' | 'user_interaction';

export type BrowserInteractionReason =
  | 'auth'
  | 'captcha'
  | 'approval'
  | 'manual_pause'
  | 'clarification'
  | null;

export interface BrowserClarificationRequest {
  id: string;
  question: string;
  placeholder?: string;
}

export interface BrowserCompletedResult {
  status: string;
  summary: string;
  findings: string[];
  links?: Array<{ title: string; url: string }>;
  failedActions?: string[];
  url: string;
  title: string;
  timestamp: string;
}

export interface BrowserAgentStateSnapshot {
  browserActive: boolean;
  browserMode: BrowserConnectionMode;
  controlMode: BrowserControlMode;
  canUserInteract: boolean;
  isPaused: boolean;
  userInteractionReason: BrowserInteractionReason;
  bridgeConnected: boolean;
  pairingCode: string;
  browserLabel: string;
  browserVersion: string;
  isRunning: boolean;
  goal: string | null;
  phase: BrowserActivityPhase;
  statusLabel: string;
  detail: string;
  progress: number;
  stepCount: number;
  maxSteps: number;
  url: string;
  title: string;
  screenshot: string | null;
  cursor: BrowserCursorState | null;
  tabs: BrowserTabInfo[];
  steps: BrowserActionStep[];
  screenshots: Array<{ label: string; url: string; dataUrl: string; timestamp: string }>;
  pendingApproval: BrowserApprovalRequest | null;
  pendingInputRequest: BrowserInputRequest | null;
  pendingClarification: BrowserClarificationRequest | null;
  collectedFindings: string[];
  taskCompletedResult: BrowserCompletedResult | null;
  lastSummary: string | null;
  downloads: Array<{ filename: string; sizeBytes: number; timestamp: string }>;
  windowState?: 'normal' | 'maximized' | 'minimized';
  taskQueue?: Array<{ id: string; goal: string; queuedAt: string }>;
  filledFields?: Array<{ label: string; type: string; verified: boolean }>;
  lastVerification?: {
    action: string;
    succeeded: boolean;
    urlChanged: boolean;
    pageChanged?: boolean;
    errorDetail?: string;
    summary: string;
    timestamp: string;
  } | null;
  loginStatus?: 'unknown' | 'logged_out' | 'logged_in';
  savedCredentialAvailable?: boolean;
  securityAlert?: {
    riskLevel: 'safe' | 'caution' | 'high';
    reasons: string[];
    promptInjectionDetected: boolean;
    domain: string;
  } | null;
  annotations?: BrowserScreenAnnotation[];
}

export interface BrowserScreenAnnotation {
  id: string;
  type: 'circle' | 'arrow' | 'box' | 'label';
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  x2?: number; // 0..1 normalized (for arrow end)
  y2?: number; // 0..1 normalized (for arrow end)
  r?: number; // 0..0.3 radius fraction (for circle)
  w?: number; // 0..1 width fraction (for box)
  h?: number; // 0..1 height fraction (for box)
  text?: string;
  color?: string;
  expiresAt?: string;
}

export interface UserWebsiteCredentialDto {
  id: number;
  domain: string;
  siteName: string;
  loginUrl: string | null;
  username: string | null;
  email: string | null;
  phoneNumber: string | null;
  hasPassword: boolean;
  registrationStatus: string;
  loginStatus: string;
  accountMetadata: Record<string, unknown>;
  lastVerifiedAt: string | null;
  updatedAt: string;
}

export interface WebsiteExplorationDto {
  id: number;
  domain: string;
  siteTitle: string | null;
  currentUrl: string | null;
  mainPages: string[];
  navigation: string[];
  profileSections: string[];
  accountInfoLocations: string[];
  summary: string;
  lastExploredAt: string;
}

export interface UserIntelligenceProfileDto {
  id: number;
  profileKey: string;
  userId: number | null;
  guestSessionId: string | null;
  isGuest: boolean;
  displayName: string | null;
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
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserBrowserSettingsDto {
  autoWorkEnabled: boolean;
  cookiesEnabled: boolean;
  locationEnabled: boolean;
  notificationsEnabled: boolean;
  autoFillEnabled: boolean;
  historyEnabled: boolean;
  popupBlockEnabled: boolean;
}

export interface ScheduledBrowserTaskDto {
  id: number;
  title: string;
  targetUrl: string;
  jobDescription: string;
  scheduledTime: string;
  username: string;
  hasPassword: boolean;
  enabled: boolean;
  lastRunDate: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastResultSummary: string | null;
  createdAt: string;
}

export interface UserBrowserHistoryDto {
  id: number;
  taskId: number | null;
  goal: string;
  targetUrl: string | null;
  status: string;
  summary: string;
  findings: string[];
  source: string;
  createdAt: string;
}

export interface UserBrowserCookieDto {
  id: number;
  domain: string;
  cookieCount: number;
  sessionLabel: string;
  lastSeenAt: string;
}

export interface BrowserClearSummaryDto {
  historyCount: number;
  cookieDomainCount: number;
  totalCookies: number;
  cookieDomains: string[];
  scheduledTaskCount: number;
  savedCredentialsCount: number;
}

export interface UserPreferencesDto {
  notifyCallComplete: boolean;
  notifyNewFeatures: boolean;
  notifySound: boolean;
  notifyVibration: boolean;
  dndMode: boolean;
  loginAlertEnabled: boolean;
  isTempLocked: boolean;
  twoFactorEnabled: boolean;
  chatHistoryEnabled: boolean;
  autoSaveEnabled: boolean;
  chatThemeId: number;
  chatFontSize: 'sm' | 'md' | 'lg';
}

export interface UserDeviceSessionDto {
  id: number;
  sessionKey: string;
  deviceLabel: string;
  userAgent: string;
  ipHash: string | null;
  isActive: boolean;
  isNewDeviceAlert: boolean;
  isCurrent?: boolean;
  lastActiveAt: string;
  createdAt: string;
}

export interface ChatThreadDto {
  id: number;
  title: string;
  isPinned: boolean;
  isArchived: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageDto {
  id: number;
  threadId: number;
  role: 'user' | 'assistant';
  content: string;
  replyToMessageId: number | null;
  replyToExcerpt: string | null;
  createdAt: string;
}

