import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  phoneNumber: text('phone_number'),
  deviceLabel: text('device_label'),
  preferredLanguage: text('preferred_language').notNull().default('ml'),
  preferredStyleId: integer('preferred_style_id').notNull().default(1),
  consentMemory: boolean('consent_memory').notNull().default(true),
  consentDevice: boolean('consent_device').notNull().default(false),
  role: text('role').notNull().default('user'), // super_admin | admin | user | guest
  accountStatus: text('account_status').notNull().default('active'), // active | suspended | deleted
  isBlocked: boolean('is_blocked').notNull().default(false),
  totalSecondsUsed: integer('total_seconds_used').notNull().default(0),
  timeLimitSeconds: integer('time_limit_seconds').notNull().default(600),
  lifetimeConversations: integer('lifetime_conversations').notNull().default(0),
  lastLoginAt: timestamp('last_login_at'),
  lastLogoutAt: timestamp('last_logout_at'),
  lastIp: text('last_ip'),
  lastCountry: text('last_country'),
  lastRegion: text('last_region'),
  lastCity: text('last_city'),
  lastBrowser: text('last_browser'),
  lastOs: text('last_os'),
  lastDeviceType: text('last_device_type'),
  deletedAt: timestamp('deleted_at'),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  retentionExpiresAt: timestamp('retention_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionTokenHash: text('session_token_hash').notNull(),
  userAgent: text('user_agent'),
  ipHash: text('ip_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const callSessions = pgTable(
  'call_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    status: text('status').notNull().default('connected'),
    language: text('language').notNull().default('ml'),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    endedAt: timestamp('ended_at'),
    expiresAt: timestamp('expires_at'),
  },
  (table) => [
    index('call_sessions_expires_idx').on(table.expiresAt),
    index('call_sessions_user_idx').on(table.userId),
    index('call_sessions_guest_idx').on(table.guestSessionId),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    callSessionId: integer('call_session_id').references(() => callSessions.id, {
      onDelete: 'cascade',
    }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    role: text('role').notNull(),
    content: text('content').notNull(),
    visualCardJson: text('visual_card_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
  },
  (table) => [
    index('conversations_expires_idx').on(table.expiresAt),
    index('conversations_user_idx').on(table.userId),
    index('conversations_guest_idx').on(table.guestSessionId),
  ],
);

// Long-term isolated AI personalization profiles (kept SEPARATE from 24-hour chat history)
export const userIntelligenceProfiles = pgTable(
  'user_intelligence_profiles',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull().unique(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    isGuest: boolean('is_guest').notNull().default(false),
    displayName: text('display_name'),
    interestsJson: text('interests_json').notNull().default('[]'),
    favouriteTopicsJson: text('favourite_topics_json').notNull().default('[]'),
    communicationStyle: text('communication_style').notNull().default('friendly'),
    preferredLanguage: text('preferred_language').notNull().default('ml'),
    personalityTraitsJson: text('personality_traits_json').notNull().default('[]'),
    favouriteActivitiesJson: text('favourite_activities_json').notNull().default('[]'),
    frequentlyDiscussedJson: text('frequently_discussed_json').notNull().default('[]'),
    preferredResponseStyle: text('preferred_response_style').notNull().default('balanced'),
    emotionalPreferencesJson: text('emotional_preferences_json').notNull().default('[]'),
    enjoyedTopicsJson: text('enjoyed_topics_json').notNull().default('[]'),
    flirtComfortLevel: text('flirt_comfort_level').notNull().default('playful'),
    personalizationSummary: text('personalization_summary').notNull().default(''),
    totalConversations: integer('total_conversations').notNull().default(0),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_intel_user_idx').on(table.userId),
    index('user_intel_guest_idx').on(table.guestSessionId),
    index('user_intel_active_idx').on(table.lastActiveAt),
  ],
);

// Per-user Browser Home settings, permissions & Auto-Work ON/OFF
export const userBrowserSettings = pgTable('user_browser_settings', {
  id: serial('id').primaryKey(),
  profileKey: text('profile_key').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  guestSessionId: text('guest_session_id'),
  autoWorkEnabled: boolean('auto_work_enabled').notNull().default(true),
  cookiesEnabled: boolean('cookies_enabled').notNull().default(true),
  locationEnabled: boolean('location_enabled').notNull().default(false),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  autoFillEnabled: boolean('auto_fill_enabled').notNull().default(true),
  historyEnabled: boolean('history_enabled').notNull().default(true),
  popupBlockEnabled: boolean('popup_block_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Per-user Scheduled Autonomous Browser Tasks (secrets encrypted AES-256-GCM at rest)
export const scheduledBrowserTasks = pgTable(
  'scheduled_browser_tasks',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    title: text('title').notNull(),
    targetUrl: text('target_url').notNull(),
    jobDescription: text('job_description').notNull(),
    scheduledTime: text('scheduled_time').notNull(), // HH:MM (24h)
    username: text('username'),
    secretCiphertext: text('secret_ciphertext'), // AES-256-GCM encrypted password (never returned!)
    enabled: boolean('enabled').notNull().default(true),
    lastRunDate: text('last_run_date'), // YYYY-MM-DD to run once per day
    lastRunAt: timestamp('last_run_at'),
    lastStatus: text('last_status'),
    lastResultSummary: text('last_result_summary'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('sched_tasks_profile_idx').on(table.profileKey),
    index('sched_tasks_enabled_idx').on(table.enabled),
  ],
);

// Per-user Browser Task History (what was checked & found)
export const userBrowserHistory = pgTable(
  'user_browser_history',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    taskId: integer('task_id').references(() => scheduledBrowserTasks.id, {
      onDelete: 'set null',
    }),
    goal: text('goal').notNull(),
    targetUrl: text('target_url'),
    status: text('status').notNull().default('completed'),
    summary: text('summary').notNull().default(''),
    findingsJson: text('findings_json').notNull().default('[]'),
    source: text('source').notNull().default('voice'), // voice | scheduled | manual
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('browser_history_profile_idx').on(table.profileKey)],
);

// Per-user Stored Site Cookie/Session Metadata (values NEVER stored in DB)
export const userBrowserCookies = pgTable(
  'user_browser_cookies',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    domain: text('domain').notNull(),
    cookieCount: integer('cookie_count').notNull().default(1),
    sessionLabel: text('session_label').notNull().default('Site session'),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('browser_cookies_profile_domain_idx').on(table.profileKey, table.domain),
  ],
);

export const conversationRules = pgTable('conversation_rules', {
  id: serial('id').primaryKey(),
  triggerPattern: text('trigger_pattern').notNull(),
  matchMode: text('match_mode').notNull().default('contains'),
  responseText: text('response_text').notNull(),
  scenarioNote: text('scenario_note'),
  category: text('category').notNull().default('general'),
  priority: integer('priority').notNull().default(10),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiSettings = pgTable('ai_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  assistantName: text('assistant_name').notNull().default('FARZANA'),
  creatorAttribution: text('creator_attribution').notNull().default('Aneesh Pallam'),
  greetingText: text('greeting_text').notNull().default('Assalamu Alaikum!'),
  personalityPrompt: text('personality_prompt').notNull(),
  voiceName: text('voice_name').notNull().default('Sulafat'),
  voiceGender: text('voice_gender').notNull().default('female'), // female | male
  voiceStylePreset: text('voice_style_preset').notNull().default('malabar_female'),
  voiceTone: text('voice_tone').notNull().default('natural'), // natural | calm | playful | energetic | soft
  voiceSpeed: integer('voice_speed').notNull().default(98), // 75..135 => 0.75x..1.35x
  voicePitch: integer('voice_pitch').notNull().default(100), // 70..130 => 0.70x..1.30x
  voiceVolume: integer('voice_volume').notNull().default(100), // 30..150 (%)
  voiceEmotion: text('voice_emotion').notNull().default('warm'),
  voiceSweetness: integer('voice_sweetness').notNull().default(82),
  voiceEnergy: integer('voice_energy').notNull().default(64),
  voiceStability: integer('voice_stability').notNull().default(78),
  voiceClarity: integer('voice_clarity').notNull().default(88),
  malayalamPronunciation: text('malayalam_pronunciation').notNull().default('casual_malabar'),
  keralaAccent: text('kerala_accent').notNull().default('malappuram_kozhikode'),
  arabicPronunciation: text('arabic_pronunciation').notNull().default('natural'),
  arabicExpressionsEnabled: boolean('arabic_expressions_enabled').notNull().default(true),
  speakingPauseMs: integer('speaking_pause_ms').notNull().default(420),
  responseLength: text('response_length').notNull().default('concise'),
  speakingStyle: text('speaking_style').notNull().default('close_friend'),
  defaultLanguage: text('default_language').notNull().default('ml'),
  defaultFreeMinutes: integer('default_free_minutes').notNull().default(10),
  retentionDays: integer('retention_days').notNull().default(180),
  wikipediaEnabled: boolean('wikipedia_enabled').notNull().default(true),
  bargeInEnabled: boolean('barge_in_enabled').notNull().default(true),
  couponsEnabled: boolean('coupons_enabled').notNull().default(true),
  liveVoiceEnabled: boolean('live_voice_enabled').notNull().default(true),
  registrationEnabled: boolean('registration_enabled').notNull().default(true),
  guestAccessEnabled: boolean('guest_access_enabled').notNull().default(true),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  ipBlockingEnabled: boolean('ip_blocking_enabled').notNull().default(true),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  explicitModerationEnabled: boolean('explicit_moderation_enabled').notNull().default(true),
  explicitStrikeLimit: integer('explicit_strike_limit').notNull().default(3),
  headerCustomCss: text('header_custom_css'),
  headerGraphicUrl: text('header_graphic_url'),
  upgradeConfigJson: text('upgrade_config_json').notNull().default('{}'),
  themeConfigJson: text('theme_config_json').notNull().default('{}'),
  themeStyleRequiresPlan: boolean('theme_style_requires_plan').notNull().default(false),
  browserRequiresPlan: boolean('browser_requires_plan').notNull().default(false),
  subscriptionsEnabled: boolean('subscriptions_enabled').notNull().default(true),
  googleLoginEnabled: boolean('google_login_enabled').notNull().default(true),
  facebookLoginEnabled: boolean('facebook_login_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Admin-managed Feature Plans granting Theme/Style customization and/or AI Browser access
export const featurePlans = pgTable('feature_plans', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceLabel: text('price_label').notNull().default('Coupon'),
  durationDays: integer('duration_days').notNull().default(30), // 0 = Lifetime / Permanent
  grantsThemeStyle: boolean('grants_theme_style').notNull().default(false),
  grantsBrowserAccess: boolean('grants_browser_access').notNull().default(false),
  talkMinutesIncluded: integer('talk_minutes_included').notNull().default(0),
  badgeColor: text('badge_color').notNull().default('rose'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const couponCards = pgTable('coupon_cards', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  minutesGranted: integer('minutes_granted').notNull(),
  maxUses: integer('max_uses').notNull().default(1),
  usedCount: integer('used_count').notNull().default(0),
  discountType: text('discount_type').notNull().default('minutes'), // minutes | percent | fixed
  discountValue: integer('discount_value').notNull().default(0),
  planId: integer('plan_id').references(() => featurePlans.id, { onDelete: 'set null' }),
  grantsThemeStyle: boolean('grants_theme_style').notNull().default(false),
  grantsBrowserAccess: boolean('grants_browser_access').notNull().default(false),
  accessDurationDays: integer('access_duration_days').notNull().default(30), // 0 = Lifetime
  expiresAt: timestamp('expires_at'),
  assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedUserEmail: text('assigned_user_email'),
  isActive: boolean('is_active').notNull().default(true),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: serial('id').primaryKey(),
    couponId: integer('coupon_id')
      .references(() => couponCards.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    minutesAdded: integer('minutes_added').notNull(),
    redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('coupon_user_unique_idx').on(table.couponId, table.userId)],
);

export const knownFaces = pgTable('known_faces', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  imageDataUrl: text('image_data_url').notNull(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminAuthState = pgTable('admin_auth_state', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email'),
  action: text('action').notNull(),
  details: text('details'),
  ipHash: text('ip_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const browserTasks = pgTable('browser_tasks', {
  id: serial('id').primaryKey(),
  sessionKey: text('session_key').notNull().default('default'),
  goal: text('goal').notNull(),
  status: text('status').notNull().default('running'),
  currentUrl: text('current_url'),
  summary: text('summary'),
  stepsJson: text('steps_json').notNull().default('[]'),
  screenshotDataUrl: text('screenshot_data_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Strictly isolated per-user encrypted website credential vault (AES-256-GCM at rest)
export const userWebsiteCredentials = pgTable(
  'user_website_credentials',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    domain: text('domain').notNull(),
    siteName: text('site_name').notNull(),
    loginUrl: text('login_url'),
    username: text('username'),
    email: text('email'),
    phoneNumber: text('phone_number'),
    passwordCiphertext: text('password_ciphertext'),
    accountMetadataJson: text('account_metadata_json').notNull().default('{}'),
    registrationStatus: text('registration_status').notNull().default('unknown'), // unknown | registered | pending
    loginStatus: text('login_status').notNull().default('logged_out'), // logged_out | logged_in
    lastVerifiedAt: timestamp('last_verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_web_creds_profile_domain_idx').on(table.profileKey, table.domain),
    index('user_web_creds_profile_idx').on(table.profileKey),
  ],
);

// Per-user explored website navigation & account location metadata
export const websiteExplorations = pgTable(
  'website_explorations',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    domain: text('domain').notNull(),
    siteTitle: text('site_title'),
    currentUrl: text('current_url'),
    mainPagesJson: text('main_pages_json').notNull().default('[]'),
    navigationJson: text('navigation_json').notNull().default('[]'),
    profileSectionsJson: text('profile_sections_json').notNull().default('[]'),
    accountInfoLocationsJson: text('account_info_locations_json').notNull().default('[]'),
    summary: text('summary').notNull().default(''),
    lastExploredAt: timestamp('last_explored_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('web_explore_profile_domain_idx').on(table.profileKey, table.domain),
    index('web_explore_profile_idx').on(table.profileKey),
  ],
);

// Admin-managed IP address & Country blocks
export const securityBlocks = pgTable(
  'security_blocks',
  {
    id: serial('id').primaryKey(),
    blockType: text('block_type').notNull(), // 'ip' | 'country'
    value: text('value').notNull(), // IP / prefix or ISO country code
    label: text('label'),
    reason: text('reason'),
    isActive: boolean('is_active').notNull().default(true),
    expiresAt: timestamp('expires_at'),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('security_blocks_type_val_idx').on(table.blockType, table.value),
  ],
);

// Explicit sexual content violation records visible ONLY to admin (includes speaker email ID)
export const safetyViolations = pgTable(
  'safety_violations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id'),
    userEmail: text('user_email'),
    displayName: text('display_name'),
    ipAddress: text('ip_address'),
    countryCode: text('country_code'),
    transcriptExcerpt: text('transcript_excerpt').notNull(),
    matchedTerms: text('matched_terms').notNull().default(''),
    strikeCount: integer('strike_count').notNull().default(1),
    actionTaken: text('action_taken').notNull().default('warned'), // warned | auto_blocked | reviewed
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('safety_violations_user_idx').on(table.userId),
    index('safety_violations_created_idx').on(table.createdAt),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(userSessions),
  calls: many(callSessions),
  messages: many(conversations),
  redemptions: many(couponRedemptions),
  intelligenceProfiles: many(userIntelligenceProfiles),
  browserSettings: many(userBrowserSettings),
  scheduledTasks: many(scheduledBrowserTasks),
  browserHistory: many(userBrowserHistory),
}));

export const couponCardsRelations = relations(couponCards, ({ many }) => ({
  redemptions: many(couponRedemptions),
}));

export const couponRedemptionsRelations = relations(couponRedemptions, ({ one }) => ({
  coupon: one(couponCards, {
    fields: [couponRedemptions.couponId],
    references: [couponCards.id],
  }),
  user: one(users, {
    fields: [couponRedemptions.userId],
    references: [users.id],
  }),
}));

export const callSessionsRelations = relations(callSessions, ({ one, many }) => ({
  user: one(users, {
    fields: [callSessions.userId],
    references: [users.id],
  }),
  messages: many(conversations),
}));

export const conversationsRelations = relations(conversations, ({ one }) => ({
  callSession: one(callSessions, {
    fields: [conversations.callSessionId],
    references: [callSessions.id],
  }),
  user: one(users, {
    fields: [conversations.userId],
    references: [users.id],
  }),
}));

// ============================================================
// 50-FEATURE ADVANCED AI AGENT WORKSPACE TABLES (USER-ISOLATED)
// ============================================================

export const agentProjects = pgTable(
  'agent_projects',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    instructions: text('instructions').notNull().default(''),
    status: text('status').notNull().default('active'), // active | paused | completed | archived
    progress: integer('progress').notNull().default(0),
    memorySummary: text('memory_summary').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('agent_projects_profile_idx').on(table.profileKey)],
);

export const agentTasks = pgTable(
  'agent_tasks',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    mode: text('mode').notNull().default('auto'), // auto | research | coding | data | writing | browser
    assignedAgent: text('assigned_agent').notNull().default('manager'),
    status: text('status').notNull().default('queued'), // queued | planning | running | awaiting_approval | completed | failed | cancelled
    planJson: text('plan_json').notNull().default('[]'),
    checkpointJson: text('checkpoint_json').notNull().default('{}'),
    approvalPayloadJson: text('approval_payload_json'),
    resultMarkdown: text('result_markdown').notNull().default(''),
    qaReportJson: text('qa_report_json'),
    citationsJson: text('citations_json').notNull().default('[]'),
    modelUsed: text('model_used'),
    tokensEstimate: integer('tokens_estimate').notNull().default(0),
    retryCount: integer('retry_count').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(2),
    idempotencyKey: text('idempotency_key'),
    errorMessage: text('error_message'),
    progress: integer('progress').notNull().default(0),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('agent_tasks_profile_idx').on(table.profileKey),
    index('agent_tasks_status_idx').on(table.status),
    index('agent_tasks_project_idx').on(table.projectId),
    uniqueIndex('agent_tasks_profile_idem_idx').on(table.profileKey, table.idempotencyKey),
  ],
);

export const agentTaskLogs = pgTable(
  'agent_task_logs',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => agentTasks.id, { onDelete: 'cascade' })
      .notNull(),
    profileKey: text('profile_key').notNull(),
    agentName: text('agent_name').notNull().default('manager'),
    stepIndex: integer('step_index').notNull().default(0),
    level: text('level').notNull().default('info'), // info | warn | error | success | approval
    message: text('message').notNull(),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('agent_task_logs_task_idx').on(table.taskId)],
);

export const agentChatMessages = pgTable(
  'agent_chat_messages',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    role: text('role').notNull(), // user | assistant | system
    content: text('content').notNull(),
    mode: text('mode').notNull().default('chat'), // chat | research | coding | data | image
    modelUsed: text('model_used'),
    agentUsed: text('agent_used'),
    citationsJson: text('citations_json').notNull().default('[]'),
    artifactsJson: text('artifacts_json').notNull().default('[]'),
    imageDataUrl: text('image_data_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('agent_chat_profile_idx').on(table.profileKey),
    index('agent_chat_project_idx').on(table.projectId),
  ],
);

export const agentDocuments = pgTable(
  'agent_documents',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    filename: text('filename').notNull(),
    fileType: text('file_type').notNull().default('text'),
    sizeBytes: integer('size_bytes').notNull().default(0),
    extractedText: text('extracted_text').notNull().default(''),
    summary: text('summary').notNull().default(''),
    keyPointsJson: text('key_points_json').notNull().default('[]'),
    keywordsJson: text('keywords_json').notNull().default('[]'),
    embeddingJson: text('embedding_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('agent_docs_profile_idx').on(table.profileKey)],
);

export const agentArtifacts = pgTable(
  'agent_artifacts',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    taskId: integer('task_id').references(() => agentTasks.id, { onDelete: 'set null' }),
    artifactType: text('artifact_type').notNull().default('markdown'), // report | code | csv | json | html | chart | markdown
    title: text('title').notNull(),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull().default('text/plain'),
    content: text('content').notNull(),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('agent_artifacts_profile_idx').on(table.profileKey)],
);

export const agentMemories = pgTable(
  'agent_memories',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    category: text('category').notNull().default('fact'), // preference | decision | fact | entity
    key: text('key').notNull(),
    value: text('value').notNull(),
    sourceTaskId: integer('source_task_id').references(() => agentTasks.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('agent_memories_profile_idx').on(table.profileKey)],
);

export const agentWorkflows = pgTable(
  'agent_workflows',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    nodesJson: text('nodes_json').notNull().default('[]'),
    enabled: boolean('enabled').notNull().default(true),
    lastRunAt: timestamp('last_run_at'),
    lastStatus: text('last_status'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('agent_workflows_profile_idx').on(table.profileKey)],
);

export const agentMonitors = pgTable(
  'agent_monitors',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    projectId: integer('project_id').references(() => agentProjects.id, { onDelete: 'set null' }),
    label: text('label').notNull(),
    targetUrl: text('target_url').notNull(),
    lastFingerprint: text('last_fingerprint'),
    lastTitle: text('last_title'),
    lastStatus: text('last_status').notNull().default('pending'), // pending | unchanged | changed | error
    lastSummary: text('last_summary'),
    changeCount: integer('change_count').notNull().default(0),
    enabled: boolean('enabled').notNull().default(true),
    lastCheckedAt: timestamp('last_checked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('agent_monitors_profile_idx').on(table.profileKey)],
);

export const agentSkills = pgTable('agent_skills', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  agentRole: text('agent_role').notNull(),
  description: text('description').notNull(),
  systemPrompt: text('system_prompt').notNull(),
  allowedToolsJson: text('allowed_tools_json').notNull().default('[]'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  isSystem: boolean('is_system').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agentModelConfigs = pgTable('agent_model_configs', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull(), // gemini | openai | anthropic
  modelId: text('model_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  taskCategory: text('task_category').notNull(), // general | reasoning | coding | research | image | embedding | voice
  isEnabled: boolean('is_enabled').notNull().default(true),
  requiresEnvKey: text('requires_env_key').notNull().default('GEMINI_API_KEY'),
  priority: integer('priority').notNull().default(10),
  capabilitiesJson: text('capabilities_json').notNull().default('[]'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agentUsageLogs = pgTable(
  'agent_usage_logs',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    taskId: integer('task_id').references(() => agentTasks.id, { onDelete: 'set null' }),
    category: text('category').notNull().default('chat'), // chat | research | coding | browser | document | image | workflow | monitor
    provider: text('provider').notNull().default('gemini'),
    modelId: text('model_id').notNull().default('gemini-helium'),
    estimatedTokens: integer('estimated_tokens').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    status: text('status').notNull().default('ok'), // ok | error | quota
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('agent_usage_profile_idx').on(table.profileKey),
    index('agent_usage_created_idx').on(table.createdAt),
  ],
);

export const agentQuotas = pgTable('agent_quotas', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  maxDailyTasks: integer('max_daily_tasks').notNull().default(40),
  maxDailyTokens: integer('max_daily_tokens').notNull().default(250000),
  maxDailyResearch: integer('max_daily_research').notNull().default(25),
  maxDailyImages: integer('max_daily_images').notNull().default(12),
  maxParallelTasks: integer('max_parallel_tasks').notNull().default(3),
  maxFileMb: integer('max_file_mb').notNull().default(8),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================
// USER PREFERENCES, SECURITY (2FA / TEMP LOCK), DEVICES & CHATS
// ============================================================

export const userPreferences = pgTable(
  'user_preferences',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull().unique(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    notifyCallComplete: boolean('notify_call_complete').notNull().default(true),
    notifyNewFeatures: boolean('notify_new_features').notNull().default(true),
    notifySound: boolean('notify_sound').notNull().default(true),
    notifyVibration: boolean('notify_vibration').notNull().default(true),
    dndMode: boolean('dnd_mode').notNull().default(false),
    loginAlertEnabled: boolean('login_alert_enabled').notNull().default(true),
    isTempLocked: boolean('is_temp_locked').notNull().default(false),
    twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
    totpSecretCiphertext: text('totp_secret_ciphertext'),
    chatHistoryEnabled: boolean('chat_history_enabled').notNull().default(true),
    autoSaveEnabled: boolean('auto_save_enabled').notNull().default(true),
    chatThemeId: integer('chat_theme_id').notNull().default(1),
    chatFontSize: text('chat_font_size').notNull().default('md'), // sm | md | lg
    // Strictly isolated per-user theme/style JSON (NEVER shared with other users!)
    themeConfigJson: text('theme_config_json').notNull().default('{}'),
    // Feature plan & coupon entitlements (Theme/Style + AI Browser Automation)
    activePlanId: integer('active_plan_id').references(() => featurePlans.id, { onDelete: 'set null' }),
    activePlanName: text('active_plan_name'),
    themeStyleUnlockedUntil: timestamp('theme_style_unlocked_until'),
    themeStylePermanent: boolean('theme_style_permanent').notNull().default(false),
    browserAccessUnlockedUntil: timestamp('browser_access_unlocked_until'),
    browserAccessPermanent: boolean('browser_access_permanent').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_prefs_user_idx').on(table.userId),
    index('user_prefs_guest_idx').on(table.guestSessionId),
  ],
);

export const userDevicesSessions = pgTable(
  'user_devices_sessions',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    sessionKey: text('session_key').notNull(),
    deviceLabel: text('device_label').notNull().default('Web Browser'),
    userAgent: text('user_agent').notNull().default(''),
    ipHash: text('ip_hash'),
    isActive: boolean('is_active').notNull().default(true),
    isNewDeviceAlert: boolean('is_new_device_alert').notNull().default(false),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_devices_profile_idx').on(table.profileKey),
    uniqueIndex('user_devices_profile_session_idx').on(table.profileKey, table.sessionKey),
  ],
);

export const userChatThreads = pgTable(
  'user_chat_threads',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: text('guest_session_id'),
    title: text('title').notNull().default('New Chat'),
    isPinned: boolean('is_pinned').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    lastMessagePreview: text('last_message_preview').notNull().default(''),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('chat_threads_profile_idx').on(table.profileKey),
    index('chat_threads_last_msg_idx').on(table.lastMessageAt),
  ],
);

export const userChatMessages = pgTable(
  'user_chat_messages',
  {
    id: serial('id').primaryKey(),
    threadId: integer('thread_id')
      .references(() => userChatThreads.id, { onDelete: 'cascade' })
      .notNull(),
    profileKey: text('profile_key').notNull(),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull(),
    replyToMessageId: integer('reply_to_message_id'),
    replyToExcerpt: text('reply_to_excerpt'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('chat_messages_thread_idx').on(table.threadId),
    index('chat_messages_profile_idx').on(table.profileKey),
  ],
);

// ============================================================
// REAL-TIME ACCESS SESSIONS, ADMIN VOICE COMMANDS & SYSTEM EVENTS
// ============================================================

export const accessSessions = pgTable(
  'access_sessions',
  {
    id: serial('id').primaryKey(),
    sessionKey: text('session_key').notNull().unique(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id'),
    userEmail: text('user_email'),
    displayName: text('display_name'),
    role: text('role').notNull().default('guest'), // super_admin | admin | user | guest
    ipAddress: text('ip_address'),
    countryCode: text('country_code'),
    countryName: text('country_name'),
    region: text('region'),
    city: text('city'),
    browser: text('browser'),
    os: text('os'),
    deviceType: text('device_type'),
    userAgent: text('user_agent'),
    status: text('status').notNull().default('online'), // online | offline | blocked
    loginAt: timestamp('login_at').defaultNow().notNull(),
    logoutAt: timestamp('logout_at'),
    lastActivityAt: timestamp('last_activity_at').defaultNow().notNull(),
  },
  (table) => [
    index('access_sessions_user_idx').on(table.userId),
    index('access_sessions_status_idx').on(table.status),
    index('access_sessions_country_idx').on(table.countryCode),
    index('access_sessions_active_idx').on(table.lastActivityAt),
  ],
);

export const adminVoiceCommands = pgTable(
  'admin_voice_commands',
  {
    id: serial('id').primaryKey(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull().default('super_admin'),
    source: text('source').notNull().default('voice'), // voice | dashboard
    commandText: text('command_text').notNull(),
    toolName: text('tool_name'),
    argsJson: text('args_json').notNull().default('{}'),
    status: text('status').notNull().default('executed'), // executed | needs_confirmation | denied | failed
    resultSummary: text('result_summary').notNull().default(''),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_voice_cmds_created_idx').on(table.createdAt)],
);

export const systemEvents = pgTable(
  'system_events',
  {
    id: serial('id').primaryKey(),
    level: text('level').notNull().default('info'), // info | warn | error | security
    service: text('service').notNull().default('server'),
    message: text('message').notNull(),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('system_events_created_idx').on(table.createdAt)],
);

// ============================================================
// ADVANCED FACE LOCK & PATTERN LOCK BIOMETRIC SECURITY SYSTEM
// Strictly isolated per authenticated user account (userId FK)
// ============================================================

export const userSecurityLockSettings = pgTable(
  'user_security_lock_settings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    profileKey: text('profile_key').notNull().unique(),
    faceLockEnabled: boolean('face_lock_enabled').notNull().default(false),
    patternLockEnabled: boolean('pattern_lock_enabled').notNull().default(false),
    requireBothLocks: boolean('require_both_locks').notNull().default(false),
    primaryMethod: text('primary_method').notNull().default('face'), // face | pattern
    faceSensitivity: text('face_sensitivity').notNull().default('medium'), // low | medium | high
    biometricConsentAt: timestamp('biometric_consent_at'),
    retainPhotosConsent: boolean('retain_photos_consent').notNull().default(false),
    patternHash: text('pattern_hash'), // Salted scrypt hash ONLY (never plaintext)
    recoveryCodeHash: text('recovery_code_hash'), // Salted scrypt hash ONLY
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockoutUntil: timestamp('lockout_until'),
    lastFaceSuccessAt: timestamp('last_face_success_at'),
    lastFaceFailureAt: timestamp('last_face_failure_at'),
    lastPatternSuccessAt: timestamp('last_pattern_success_at'),
    lastPatternFailureAt: timestamp('last_pattern_failure_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('sec_lock_settings_user_idx').on(table.userId)],
);

export const userFaceBiometrics = pgTable(
  'user_face_biometrics',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    profileKey: text('profile_key').notNull(),
    angle: text('angle').notNull(), // front | left | right | up | down
    templateCiphertext: text('template_ciphertext').notNull(), // AES-256-GCM encrypted embedding
    photoCiphertext: text('photo_ciphertext'), // AES-256-GCM encrypted photo (only with explicit consent)
    poseYaw: text('pose_yaw').notNull().default('0'),
    posePitch: text('pose_pitch').notNull().default('0'),
    qualityScore: integer('quality_score').notNull().default(0),
    verificationStatus: text('verification_status').notNull().default('verified'),
    registeredAt: timestamp('registered_at').defaultNow().notNull(),
  },
  (table) => [
    index('face_bio_user_idx').on(table.userId),
    uniqueIndex('face_bio_user_angle_idx').on(table.userId, table.angle),
  ],
);

export const userSecurityChallenges = pgTable(
  'user_security_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    nonceHash: text('nonce_hash').notNull().unique(),
    purpose: text('purpose').notNull().default('unlock'), // unlock | recovery
    livenessChallenge: text('liveness_challenge').notNull(), // blink | turn_left | turn_right | tilt_up | tilt_down
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('sec_challenges_user_idx').on(table.userId),
    index('sec_challenges_expires_idx').on(table.expiresAt),
  ],
);

export const userSecurityAuditLogs = pgTable(
  'user_security_audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    profileKey: text('profile_key').notNull(),
    eventType: text('event_type').notNull(),
    method: text('method').notNull().default('system'), // face | pattern | recovery | system
    success: boolean('success').notNull().default(true),
    confidencePct: integer('confidence_pct'),
    details: text('details').notNull().default(''),
    ipHash: text('ip_hash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('sec_audit_user_idx').on(table.userId),
    index('sec_audit_created_idx').on(table.createdAt),
  ],
);

// ============================================================
// IMAGE GENERATION, FILE DOWNLOAD, QUOTA, COUPON & 30-MIN CLEANUP
// ============================================================

export const mediaAdminConfig = pgTable('media_admin_config', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique().default('default'),
  imageGenEnabled: boolean('image_gen_enabled').notNull().default(true),
  imageEditEnabled: boolean('image_edit_enabled').notNull().default(true),
  pdfGenEnabled: boolean('pdf_gen_enabled').notNull().default(true),
  zipGenEnabled: boolean('zip_gen_enabled').notNull().default(true),
  fileGenEnabled: boolean('file_gen_enabled').notNull().default(true),
  freeDailyLimit: integer('free_daily_limit').notNull().default(2),
  freeMonthlyLimit: integer('free_monthly_limit').notNull().default(15),
  registeredDailyLimit: integer('registered_daily_limit').notNull().default(8),
  registeredMonthlyLimit: integer('registered_monthly_limit').notNull().default(80),
  premiumDailyLimit: integer('premium_daily_limit').notNull().default(30),
  premiumMonthlyLimit: integer('premium_monthly_limit').notNull().default(300),
  maxUploadMb: integer('max_upload_mb').notNull().default(10),
  allowedFormatsJson: text('allowed_formats_json')
    .notNull()
    .default('["png","jpg","jpeg","webp"]'),
  qualitySetting: text('quality_setting').notNull().default('standard'), // standard | high
  fileExpiryMinutes: integer('file_expiry_minutes').notNull().default(30),
  autoCleanupEnabled: boolean('auto_cleanup_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const imageCoupons = pgTable(
  'image_coupons',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    label: text('label').notNull().default('Image Bonus'),
    dailyLimit: integer('daily_limit').notNull().default(15),
    monthlyLimit: integer('monthly_limit').notNull().default(150),
    maxRedemptions: integer('max_redemptions').notNull().default(50),
    usedCount: integer('used_count').notNull().default(0),
    perUserLimit: integer('per_user_limit').notNull().default(1),
    validityDays: integer('validity_days').notNull().default(30),
    expiresAt: timestamp('expires_at'),
    isActive: boolean('is_active').notNull().default(true),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('image_coupons_active_idx').on(table.isActive)],
);

export const imageCouponRedemptions = pgTable(
  'image_coupon_redemptions',
  {
    id: serial('id').primaryKey(),
    couponId: integer('coupon_id')
      .references(() => imageCoupons.id, { onDelete: 'cascade' })
      .notNull(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id'),
    redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
  },
  (table) => [
    index('img_coupon_redemp_profile_idx').on(table.profileKey),
    index('img_coupon_redemp_coupon_idx').on(table.couponId),
  ],
);

export const generatedTempFiles = pgTable(
  'generated_temp_files',
  {
    id: text('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id'),
    conversationId: text('conversation_id'),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    format: text('format').notNull(),
    category: text('category').notNull(), // pdf | zip | image_gen | image_edit | upload | doc | csv | xlsx | txt | html | json
    sizeBytes: integer('size_bytes').notNull().default(0),
    pageCount: integer('page_count'),
    fileCount: integer('file_count'),
    storagePath: text('storage_path').notNull(),
    metadataJson: text('metadata_json').notNull().default('{}'),
    status: text('status').notNull().default('active'), // active | expired | deleted
    createdAt: timestamp('created_at').defaultNow().notNull(),
    leftConversationAt: timestamp('left_conversation_at'),
    expiresAt: timestamp('expires_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    index('gen_temp_files_profile_idx').on(table.profileKey),
    index('gen_temp_files_status_exp_idx').on(table.status, table.expiresAt),
  ],
);

export const imageGenerationLogs = pgTable(
  'image_generation_logs',
  {
    id: serial('id').primaryKey(),
    profileKey: text('profile_key').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    membershipTier: text('membership_tier').notNull().default('free'), // free | registered | premium | coupon
    couponId: integer('coupon_id').references(() => imageCoupons.id, { onDelete: 'set null' }),
    mode: text('mode').notNull().default('generate'), // generate | edit
    prompt: text('prompt').notNull(),
    modelUsed: text('model_used').notNull(),
    status: text('status').notNull().default('ok'), // ok | failed | quota_blocked
    errorMessage: text('error_message'),
    fileId: text('file_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('img_gen_logs_profile_created_idx').on(table.profileKey, table.createdAt),
    index('img_gen_logs_status_idx').on(table.status),
  ],
);

// Privacy-safe persistent counter for free-plan AI Browser usage (5 uses per IP OR device ID)
export const browserFreeUsage = pgTable(
  'browser_free_usage',
  {
    id: serial('id').primaryKey(),
    keyType: text('key_type').notNull(), // 'ip' | 'device'
    keyHash: text('key_hash').notNull(), // deterministic SHA-256 hash (no raw IP/device ID stored)
    usedCount: integer('used_count').notNull().default(0),
    lastUserId: integer('last_user_id').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('browser_free_usage_type_hash_idx').on(table.keyType, table.keyHash),
  ],
);

// Privacy-safe 24-hour cooldown tracker for Firebase Phone OTP requests (no raw phone numbers/IPs stored)
export const phoneOtpCooldowns = pgTable(
  'phone_otp_cooldowns',
  {
    id: serial('id').primaryKey(),
    keyType: text('key_type').notNull(), // 'phone' | 'ip' | 'device'
    keyHash: text('key_hash').notNull(), // deterministic SHA-256 hash
    requestCount: integer('request_count').notNull().default(1),
    lastRequestedAt: timestamp('last_requested_at').defaultNow().notNull(),
    nextAllowedAt: timestamp('next_allowed_at').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('phone_otp_cooldowns_type_hash_idx').on(table.keyType, table.keyHash),
  ],
);
