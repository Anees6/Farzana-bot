import { Type, type FunctionDeclaration } from '@google/genai';

export const adminUpdateSettingTool: FunctionDeclaration = {
  name: 'adminUpdateSetting',
  description:
    'VERIFIED SUPER ADMIN ONLY: Update or toggle website and AI voice settings (Arabic expressions, voice pitch, speed, volume, tone, emotion, sweetness, energy, stability, clarity, Kerala accent, Malayalam pronunciation, Arabic pronunciation, pause duration, response length, speaking style, registration, guest access, notifications, coupons, IP blocking, maintenance mode, live voice).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      setting: {
        type: Type.STRING,
        description:
          'One of: arabicExpressionsEnabled, liveVoiceEnabled, couponsEnabled, registrationEnabled, guestAccessEnabled, notificationsEnabled, ipBlockingEnabled, maintenanceMode, explicitModerationEnabled, bargeInEnabled, wikipediaEnabled, voiceGender, voiceTone, voiceEmotion, voiceSpeed, voicePitch, voiceVolume, voiceSweetness, voiceEnergy, voiceStability, voiceClarity, malayalamPronunciation, keralaAccent, arabicPronunciation, speakingPauseMs, responseLength, speakingStyle',
      },
      value: {
        type: Type.STRING,
        description:
          'New value as string (e.g. "true", "false", "105", "playful", "kozhikode", "concise").',
      },
      confirmed: {
        type: Type.BOOLEAN,
        description:
          'Required true for sensitive actions such as maintenanceMode=true, liveVoiceEnabled=false, registrationEnabled=false, guestAccessEnabled=false.',
      },
    },
    required: ['setting', 'value'],
  },
};

export const adminQueryAnalyticsTool: FunctionDeclaration = {
  name: 'adminQueryAnalytics',
  description:
    'VERIFIED SUPER ADMIN ONLY: Retrieve real-time user and website analytics directly from the PostgreSQL database (registered users, online/offline counts, active sessions, new today/week/month, never logged in, suspended, deleted, country breakdown, device/browser breakdown, recent logins).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      scope: {
        type: Type.STRING,
        description:
          'One of: summary, online_users, recent_logins, countries, devices, registrations',
      },
    },
    required: ['scope'],
  },
};

export const adminManageSecurityBlockTool: FunctionDeclaration = {
  name: 'adminManageSecurityBlock',
  description:
    'VERIFIED SUPER ADMIN ONLY: List, check, block, or unblock an IP address or 2-letter ISO country code. ALWAYS ask verbal confirmation from the admin before setting confirmed=true for block/unblock!',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: 'One of: list, check, block_ip, unblock_ip, block_country, unblock_country',
      },
      target: {
        type: Type.STRING,
        description: 'IP address/prefix (e.g. 203.0.113.4) or 2-letter country code (e.g. IN, US, RU).',
      },
      reason: {
        type: Type.STRING,
        description: 'Short reason for blocking or unblocking.',
      },
      confirmed: {
        type: Type.BOOLEAN,
        description: 'MUST be true only after the admin verbally confirmed the target IP/country.',
      },
    },
    required: ['action'],
  },
};

export const adminManageCouponsTool: FunctionDeclaration = {
  name: 'adminManageCoupons',
  description:
    'VERIFIED SUPER ADMIN ONLY: Manage coupons and read real redemption stats (list, stats, create, activate, deactivate, delete).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: 'One of: list, stats, create, activate, deactivate, delete',
      },
      code: {
        type: Type.STRING,
        description: 'Optional 4-digit coupon code.',
      },
      minutesGranted: {
        type: Type.NUMBER,
        description: 'Minutes granted for new coupon (default 15).',
      },
      maxUses: {
        type: Type.NUMBER,
        description: 'Max redemption uses (default 1).',
      },
      discountType: {
        type: Type.STRING,
        description: 'minutes, percent, or fixed.',
      },
      discountValue: {
        type: Type.NUMBER,
        description: 'Discount value for percent or fixed coupons.',
      },
      note: {
        type: Type.STRING,
        description: 'Optional admin note.',
      },
      assignedUserEmail: {
        type: Type.STRING,
        description: 'Optional recipient user email.',
      },
      confirmed: {
        type: Type.BOOLEAN,
        description: 'Set true for destructive delete action after confirmation.',
      },
    },
    required: ['action'],
  },
};

export const adminGetSystemHealthTool: FunctionDeclaration = {
  name: 'adminGetSystemHealth',
  description:
    'VERIFIED SUPER ADMIN ONLY: Check live website status, database connectivity & latency, voice service status, active calls, ready clients, feature flags, and recent errors.',
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

export const SUPER_ADMIN_LIVE_TOOLS: FunctionDeclaration[] = [
  adminUpdateSettingTool,
  adminQueryAnalyticsTool,
  adminManageSecurityBlockTool,
  adminManageCouponsTool,
  adminGetSystemHealthTool,
];

export const SENSITIVE_ADMIN_SETTINGS = new Set([
  'maintenanceMode',
  'liveVoiceEnabled',
  'registrationEnabled',
  'guestAccessEnabled',
  'ipBlockingEnabled',
]);
