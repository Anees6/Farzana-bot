import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { chromium, type BrowserContext, type CDPSession, type Download, type Page } from 'playwright-core';
import type { BrowserTabInfo } from '../../types.ts';
import {
  enforceEnglishUrl,
  isPermittedDownloadFilename,
  isQuicklyBlockedUrl,
  normalizeUserUrlOrSearch,
  resolveSafeDownloadPath,
  resolveSafeSessionDir,
  validateSafeNavigationUrl,
} from './security.ts';
import type { SafeRecoveryStep } from './recovery-engine.ts';

export interface DomElementSummary {
  id: number;
  tag: string;
  type: string;
  role: string;
  label: string;
  value: string;
  checked?: boolean;
  href?: string;
  x: number;
  y: number;
}

export interface PageSnapshot {
  url: string;
  title: string;
  textExcerpt: string;
  elements: DomElementSummary[];
  hasCaptcha: boolean;
  hasPasswordField: boolean;
  hasPaymentHint: boolean;
  hasClosePopupButton: boolean;
  formIntentHint: 'login' | 'register' | 'otp' | 'none';
  screenshotBase64: string;
  screenshotDataUrl: string;
  tabs: BrowserTabInfo[];
}

export interface DownloadRecord {
  filename: string;
  sizeBytes: number;
  timestamp: string;
}

export const VIEWPORT_WIDTH = 1024;
export const VIEWPORT_HEIGHT = 640;

const BLOCKED_TRACKER_HOSTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'connect.facebook.net',
  'scorecardresearch.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'pubmatic.com',
  'rubiconproject.com',
  'hotjar.com',
  'clarity.ms',
  'amazon-adsystem.com',
  'adnxs.com',
  'moatads.com',
  'quantserve.com',
  'analytics.tiktok.com',
  'bat.bing.com',
];

function isBlockedTrackerHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return BLOCKED_TRACKER_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function discoverChromiumExecutable(): string | undefined {
  const candidates = [
    process.env['CHROMIUM_EXECUTABLE_PATH'],
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium-1247/chrome-linux64/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // continue checking next path
    }
  }
  return undefined;
}

export class CloudBrowserManager extends EventEmitter {
  private readonly sessionKey: string;
  private context: BrowserContext | null = null;
  private activePage: Page | null = null;
  private launching: Promise<Page> | null = null;
  private lastScreenshotDataUrl: string | null = null;
  private lastScreenshotBase64: string | null = null;
  private lastTextExcerpt = '';
  private lastTopElements: string[] = [];
  private isCapturingScreenshot = false;
  private lastUrl = 'about:blank';
  private lastTitle = 'New Tab';
  private downloads: DownloadRecord[] = [];
  private streamTimer: NodeJS.Timeout | null = null;
  private cdpSession: CDPSession | null = null;
  private cdpPage: Page | null = null;
  private screencastRunning = false;
  private lastScreencastEmitMs = 0;

  constructor(sessionKey = 'default') {
    super();
    this.sessionKey = sessionKey;
  }

  public isActive(): boolean {
    return this.context !== null;
  }

  public getLastState() {
    return {
      browserActive: this.isActive(),
      url: this.lastUrl,
      title: this.lastTitle,
      screenshot: this.lastScreenshotDataUrl,
      screenshotBase64: this.lastScreenshotBase64,
      textExcerpt: this.lastTextExcerpt,
      topElements: this.lastTopElements.slice(0, 18),
      downloads: this.downloads.slice(-10),
    };
  }

  public async warmUp(): Promise<void> {
    try {
      await this.ensureBrowser();
    } catch (error) {
      console.warn(
        '[BrowserAgent] Pre-warm skipped:',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  public async ensureBrowser(): Promise<Page> {
    if (this.context && this.activePage && !this.activePage.isClosed()) {
      return this.activePage;
    }
    if (this.launching) return this.launching;

    this.launching = this.launchContext();
    try {
      return await this.launching;
    } finally {
      this.launching = null;
    }
  }

  private async launchContext(): Promise<Page> {
    const profileDir = resolveSafeSessionDir(this.sessionKey);
    const downloadsDir = path.resolve(profileDir, 'downloads');
    fs.mkdirSync(downloadsDir, { recursive: true });

    const executablePath = discoverChromiumExecutable();
    console.log(
      `[BrowserAgent] Launching persistent Chromium (session=${this.sessionKey}, exec=${executablePath ?? 'playwright-default'})`,
    );

    const context = await chromium.launchPersistentContext(profileDir, {
      headless: true,
      executablePath,
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      deviceScaleFactor: 1,
      locale: 'en-US',
      timezoneId: 'America/New_York',
      extraHTTPHeaders: {
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-CH-UA': '"Chromium";v="155", "Google Chrome";v="155", "Not-A.Brand";v="99"',
        'Sec-CH-UA-Mobile': '?0',
        'Sec-CH-UA-Platform': '"Linux"',
      },
      acceptDownloads: true,
      ignoreHTTPSErrors: false,
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.8059.12 Safari/537.36',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-gpu-sandbox',
        '--disable-software-rasterizer',
        '--disable-ipc-flooding-protection',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        '--lang=en-US',
        '--accept-lang=en-US,en',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--disable-extensions',
        '--disable-component-update',
        '--disable-sync',
        '--metrics-recording-only',
        '--mute-audio',
        '--disk-cache-size=104857600',
        '--disable-features=Translate,OptimizationHints,MediaRouter,CalculateNativeWinOcclusion,InterestFeedContentSuggestions',
        '--enable-features=NetworkService,NetworkServiceInProcess',
      ],
    });

    // Enforce English navigator locale inside every frame & page
    await context.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'language', { get: () => 'en-US' });
        Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
      } catch {
        // ignore immutable navigator environments
      }
    });

    // Seed English UI preference cookies for Google & YouTube so Cloud Run region IPs never switch them to Japanese/etc.
    await context
      .addCookies([
        {
          name: 'PREF',
          value: 'hl=en&gl=US',
          domain: '.google.com',
          path: '/',
          secure: true,
          httpOnly: false,
          sameSite: 'Lax',
        },
        {
          name: 'PREF',
          value: 'hl=en&gl=US',
          domain: '.youtube.com',
          path: '/',
          secure: true,
          httpOnly: false,
          sameSite: 'Lax',
        },
      ])
      .catch(() => {});

    // Block unsafe schemes, private/loopback IPs, and slow heavy ad/tracker scripts
    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('about:') || reqUrl.startsWith('blob:')) {
        await route.continue();
        return;
      }
      if (reqUrl.startsWith('data:image/') || reqUrl.startsWith('data:font/')) {
        await route.continue();
        return;
      }
      const check = isQuicklyBlockedUrl(reqUrl);
      if (check.blocked || isBlockedTrackerHost(reqUrl)) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });

    context.on('page', (newPage) => {
      this.attachPageListeners(newPage);
      this.activePage = newPage;
      this.emitStateChange();
    });

    context.on('close', () => {
      this.context = null;
      this.activePage = null;
      this.stopLiveStream();
      this.emitStateChange();
    });

    this.context = context;
    const pages = context.pages();
    const page = pages[0] ?? (await context.newPage());
    this.attachPageListeners(page);
    this.activePage = page;
    this.lastUrl = page.url() || 'about:blank';
    this.lastTitle = (await page.title().catch(() => '')) || 'Cloud Browser';

    this.emit('browser_ready', { url: this.lastUrl, title: this.lastTitle });
    this.purgeExpiredTempDownloads();
    return page;
  }

  public purgeExpiredTempDownloads() {
    try {
      const profileDir = resolveSafeSessionDir(this.sessionKey);
      const downloadsDir = path.resolve(profileDir, 'downloads');
      if (!fs.existsSync(downloadsDir)) return;
      const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
      for (const entry of fs.readdirSync(downloadsDir)) {
        const full = path.resolve(downloadsDir, entry);
        if (!full.startsWith(downloadsDir + path.sep)) continue;
        const stat = fs.statSync(full);
        if (stat.isFile() && stat.mtimeMs < cutoffMs) {
          fs.unlinkSync(full);
        }
      }
      this.downloads = this.downloads.filter((d) => new Date(d.timestamp).getTime() >= cutoffMs);
    } catch {
      // ignore cleanup failures
    }
  }

  private attachPageListeners(page: Page) {
    page.setDefaultTimeout(9000);
    page.setDefaultNavigationTimeout(14000);

    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && page === this.activePage) {
        this.lastUrl = frame.url();
        this.emitStateChange();
      }
    });

    page.on('domcontentloaded', async () => {
      if (page === this.activePage && !page.isClosed()) {
        this.lastUrl = page.url();
        this.lastTitle = (await page.title().catch(() => '')) || this.lastUrl;
        void this.refreshQuickPageDigest();
        void this.captureAndEmitScreenshot();
      }
    });

    page.on('load', async () => {
      if (page === this.activePage && !page.isClosed()) {
        this.lastUrl = page.url();
        this.lastTitle = (await page.title().catch(() => '')) || this.lastUrl;
        void this.refreshQuickPageDigest();
        void this.captureAndEmitScreenshot();
      }
    });

    page.on('close', () => {
      if (this.context) {
        const remaining = this.context.pages().filter((p) => !p.isClosed());
        this.activePage = remaining[remaining.length - 1] ?? null;
        this.emitStateChange();
      }
    });

    page.on('download', (download) => {
      void this.handleDownload(download);
    });
  }

  private async handleDownload(download: Download) {
    try {
      const suggested = download.suggestedFilename() || 'download';
      if (!isPermittedDownloadFilename(suggested)) {
        await download.cancel();
        this.emit('notice', {
          type: 'download_blocked',
          message: `Blocked potentially unsafe download: ${suggested}`,
        });
        return;
      }
      const targetPath = resolveSafeDownloadPath(this.sessionKey, suggested);
      await download.saveAs(targetPath);
      const stat = fs.statSync(targetPath);
      const record: DownloadRecord = {
        filename: path.basename(targetPath),
        sizeBytes: stat.size,
        timestamp: new Date().toISOString(),
      };
      this.downloads.push(record);
      if (this.downloads.length > 20) this.downloads.shift();
      this.emit('download', record);
      this.emitStateChange();
    } catch (error) {
      console.error('[BrowserAgent] Download error:', error);
    }
  }

  private async ensureCdpSession(page: Page): Promise<CDPSession | null> {
    if (!this.context || page.isClosed()) return null;
    if (this.cdpSession && this.cdpPage === page) return this.cdpSession;
    if (this.cdpSession) {
      await this.cdpSession.detach().catch(() => {});
      this.cdpSession = null;
      this.cdpPage = null;
      this.screencastRunning = false;
    }
    try {
      const cdp = await this.context.newCDPSession(page);
      cdp.on('Page.screencastFrame', (payload: { data: string; sessionId: number }) => {
        void cdp.send('Page.screencastFrameAck', { sessionId: payload.sessionId }).catch(() => {});
        const now = Date.now();
        // Ultra-fast ~30 FPS cap for smooth full-speed live viewing
        if (now - this.lastScreencastEmitMs < 33) return;
        this.lastScreencastEmitMs = now;
        const base64 = payload.data;
        const dataUrl = `data:image/jpeg;base64,${base64}`;
        this.lastScreenshotBase64 = base64;
        this.lastScreenshotDataUrl = dataUrl;
        if (this.activePage && !this.activePage.isClosed()) {
          this.lastUrl = this.activePage.url() || this.lastUrl;
        }
        this.emit('screenshot', {
          screenshot: dataUrl,
          screenshotBase64: base64,
          url: this.lastUrl,
          title: this.lastTitle,
        });
      });
      this.cdpSession = cdp;
      this.cdpPage = page;
      return cdp;
    } catch {
      return null;
    }
  }

  public startLiveStream(intervalMs = 450) {
    if (this.activePage && !this.activePage.isClosed() && !this.screencastRunning) {
      this.screencastRunning = true;
      void (async () => {
        const page = this.activePage;
        if (!page || page.isClosed()) {
          this.screencastRunning = false;
          return;
        }
        const cdp = await this.ensureCdpSession(page);
        if (cdp) {
          await cdp
            .send('Page.startScreencast', {
              format: 'jpeg',
              quality: 46,
              maxWidth: VIEWPORT_WIDTH,
              maxHeight: VIEWPORT_HEIGHT,
              everyNthFrame: 1,
            })
            .catch(() => {
              this.screencastRunning = false;
            });
        } else {
          this.screencastRunning = false;
        }
      })();
    }

    // Light safety fallback timer only if screencast isn't emitting
    if (!this.streamTimer) {
      this.streamTimer = setInterval(() => {
        if (
          this.activePage &&
          !this.activePage.isClosed() &&
          Date.now() - this.lastScreencastEmitMs > 1200
        ) {
          void this.captureAndEmitScreenshot();
        }
      }, intervalMs);
      this.streamTimer.unref();
    }
  }

  public stopLiveStream() {
    if (this.streamTimer) {
      clearInterval(this.streamTimer);
      this.streamTimer = null;
    }
    if (this.cdpSession && this.screencastRunning) {
      void this.cdpSession.send('Page.stopScreencast').catch(() => {});
    }
    this.screencastRunning = false;
  }

  private emitStateChange() {
    this.emit('state_change');
  }

  public async refreshQuickPageDigest(): Promise<void> {
    if (!this.activePage || this.activePage.isClosed()) return;
    try {
      const digest = await this.activePage.evaluate(() => {
        const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
        const nodes = Array.from(
          document.querySelectorAll<HTMLElement>(
            'h1, h2, h3, a[href], button, input:not([type="hidden"])',
          ),
        );
        const summary: string[] = [];
        const seen = new Set<string>();
        for (const el of nodes) {
          if (summary.length >= 16) break;
          const rect = el.getBoundingClientRect();
          if (rect.width < 10 || rect.height < 10 || rect.bottom < 0 || rect.top > window.innerHeight + 80) {
            continue;
          }
          const raw =
            el.getAttribute('aria-label') ||
            el.getAttribute('placeholder') ||
            el.innerText ||
            '';
          const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
          if (!clean || clean.length < 2) continue;
          const tag = el.tagName.toLowerCase();
          const key = `${tag}:${clean.toLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          summary.push(`[${tag}] ${clean}`);
        }
        return {
          url: window.location.href,
          title: document.title || window.location.href,
          text,
          summary,
        };
      });
      this.lastUrl = digest.url;
      this.lastTitle = digest.title;
      this.lastTextExcerpt = digest.text;
      this.lastTopElements = digest.summary;
      this.emit('page_digest', {
        url: this.lastUrl,
        title: this.lastTitle,
        textExcerpt: this.lastTextExcerpt,
        topElements: this.lastTopElements,
      });
    } catch {
      // ignore transient navigation evaluation errors
    }
  }

  public async getTabs(): Promise<BrowserTabInfo[]> {
    if (!this.context) return [];
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const tabs: BrowserTabInfo[] = [];
    for (let i = 0; i < pages.length; i += 1) {
      const p = pages[i];
      const title = (await p.title().catch(() => '')) || p.url() || `Tab ${i + 1}`;
      tabs.push({
        index: i,
        title: title.slice(0, 60),
        url: p.url() || 'about:blank',
        active: p === this.activePage,
      });
    }
    return tabs;
  }

  private async fastCaptureJpegBase64(page: Page, quality = 44): Promise<string> {
    const cdp = await this.ensureCdpSession(page);
    if (cdp) {
      try {
        const res = (await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality,
          fromSurface: true,
        })) as { data?: string };
        if (res.data) return res.data;
      } catch {
        // fallback to Playwright screenshot
      }
    }
    const buf = await page.screenshot({
      type: 'jpeg',
      quality,
      animations: 'allow',
      timeout: 2500,
    });
    return buf.toString('base64');
  }

  public async captureAndEmitScreenshot(): Promise<string | null> {
    if (!this.activePage || this.activePage.isClosed()) return null;
    if (this.isCapturingScreenshot) return this.lastScreenshotDataUrl;
    this.isCapturingScreenshot = true;
    try {
      const base64 = await this.fastCaptureJpegBase64(this.activePage, 44);
      const dataUrl = `data:image/jpeg;base64,${base64}`;
      this.lastScreenshotBase64 = base64;
      this.lastScreenshotDataUrl = dataUrl;
      this.lastUrl = this.activePage.url() || this.lastUrl;
      this.lastTitle = (await this.activePage.title().catch(() => '')) || this.lastTitle;
      this.lastScreencastEmitMs = Date.now();
      this.emit('screenshot', {
        screenshot: dataUrl,
        screenshotBase64: base64,
        url: this.lastUrl,
        title: this.lastTitle,
      });
      return dataUrl;
    } catch {
      return this.lastScreenshotDataUrl;
    } finally {
      this.isCapturingScreenshot = false;
    }
  }

  public async captureSnapshot(): Promise<PageSnapshot> {
    const page = await this.ensureBrowser();
    await page.waitForLoadState('domcontentloaded', { timeout: 1200 }).catch(() => {});

    const domData = await page.evaluate(() => {
      const oldMarked = document.querySelectorAll('[data-farzana-id]');
      oldMarked.forEach((el) => el.removeAttribute('data-farzana-id'));

      const selectors = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'textarea',
        'select',
        '[role="button"]',
        '[role="link"]',
        '[role="checkbox"]',
        '[role="switch"]',
        '[role="tab"]',
        '[contenteditable="true"]',
        '[data-dismiss]',
        '[data-bs-dismiss]',
        '[aria-label*="close" i]',
        '[title*="close" i]',
        '[aria-label*="dismiss" i]',
      ].join(',');

      const modalContainerSelector =
        '[role="dialog"], [aria-modal="true"], dialog, [class*="modal" i], [class*="popup" i], [class*="overlay" i], [class*="cookie" i], [class*="consent" i]';

      const allNodes = Array.from(document.querySelectorAll<HTMLElement>(selectors));
      // Sort popup/modal/close/dialog controls FIRST so they are never cut off by the DOM cap
      const ranked = allNodes.map((el, idx) => {
        const insideModal = Boolean(el.closest(modalContainerSelector));
        const aria = (el.getAttribute('aria-label') || el.getAttribute('title') || '').toLowerCase();
        const txt = (el.innerText || '').trim().toLowerCase();
        const isCloseLike =
          /\b(close|dismiss|cancel|no thanks|skip|not now|got it|accept|decline|ok)\b/.test(
            `${aria} ${txt}`,
          ) || /^[×✕✖x]$/i.test(txt);
        const isFormControl =
          el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.getAttribute('type') === 'submit';
        const score = (insideModal ? 100 : 0) + (isCloseLike ? 50 : 0) + (isFormControl ? 30 : 0);
        return { el, score, idx };
      });
      ranked.sort((a, b) => b.score - a.score || a.idx - b.idx);

      const elements: Array<{
        id: number;
        tag: string;
        type: string;
        role: string;
        label: string;
        value: string;
        checked?: boolean;
        href?: string;
        x: number;
        y: number;
      }> = [];

      const seenEls = new Set<HTMLElement>();
      let nextId = 1;
      for (const { el } of ranked) {
        if (nextId > 110) break;
        if (seenEls.has(el)) continue;
        seenEls.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) continue;
        if (rect.bottom < 0 || rect.top > window.innerHeight + 160) continue;
        if (rect.right < 0 || rect.left > window.innerWidth) continue;

        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') {
          continue;
        }

        const tag = el.tagName.toLowerCase();
        const inputEl = el as HTMLInputElement;
        const associatedLabel =
          tag === 'input' || tag === 'textarea' || tag === 'select'
            ? inputEl.labels?.[0]?.innerText ||
              (el.id
                ? document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`)
                    ?.innerText
                : '') ||
              ''
            : '';
        const rawLabel =
          el.getAttribute('aria-label') ||
          el.getAttribute('title') ||
          associatedLabel ||
          el.getAttribute('placeholder') ||
          el.getAttribute('alt') ||
          el.innerText ||
          inputEl.value ||
          el.getAttribute('name') ||
          el.getAttribute('data-testid') ||
          '';
        const label = rawLabel.replace(/\s+/g, ' ').trim().slice(0, 90);
        const type = (el.getAttribute('type') || '').toLowerCase();
        const role = (el.getAttribute('role') || '').toLowerCase();
        const href = tag === 'a' ? (el as HTMLAnchorElement).href : undefined;
        const value =
          tag === 'input' || tag === 'textarea' || tag === 'select'
            ? (type === 'password' ? '***' : (inputEl.value || '')).slice(0, 60)
            : '';
        const checked =
          type === 'checkbox' || type === 'radio'
            ? Boolean(inputEl.checked)
            : role === 'switch' || role === 'checkbox'
              ? el.getAttribute('aria-checked') === 'true'
              : undefined;

        const id = nextId++;
        el.setAttribute('data-farzana-id', String(id));
        elements.push({
          id,
          tag,
          type,
          role,
          label: label || `${tag}${type ? `:${type}` : ''}`,
          value,
          ...(checked !== undefined ? { checked } : {}),
          ...(href ? { href: href.slice(0, 140) } : {}),
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
        });
      }

      const bodyText = (document.body?.innerText || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1800);

      const lowerText = bodyText.toLowerCase();
      const hasCaptcha = Boolean(
        document.querySelector(
          'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha, #challenge-form',
        ) ||
          /verify you are human|i'?m not a robot|unusual traffic from your computer|security check to continue/.test(
            lowerText,
          ),
      );
      const pwInputs = Array.from(document.querySelectorAll('input[type="password"]'));
      const hasPasswordField = pwInputs.length > 0;
      const hasPaymentHint =
        /credit card|card number|cvv|billing address|checkout|place your order|pay now/.test(
          lowerText,
        );
      const hasClosePopupButton = elements.some(
        (e) =>
          /\b(close|dismiss|no thanks|not now|skip)\b/i.test(e.label) || /^[×✕✖x]$/i.test(e.label),
      );

      let formIntentHint: 'login' | 'register' | 'otp' | 'none' = 'none';
      const hasOtp = elements.some(
        (e) =>
          (e.tag === 'input' || e.tag === 'textarea') &&
          /\b(otp|verification\s*code|2fa|security\s*code|passcode|one[- ]time)\b/i.test(e.label),
      );
      if (hasOtp && !hasPasswordField) {
        formIntentHint = 'otp';
      } else if (
        pwInputs.length >= 2 ||
        (hasPasswordField &&
          /\b(create account|sign\s*up|register|join now|new account|confirm password|repeat password)\b/i.test(
            lowerText,
          ))
      ) {
        formIntentHint = 'register';
      } else if (
        hasPasswordField ||
        /\b(sign\s*in|log\s*in|login|enter your email|enter your phone|enter your username)\b/i.test(
          lowerText,
        )
      ) {
        formIntentHint = 'login';
      }

      return {
        url: window.location.href,
        title: document.title || window.location.href,
        textExcerpt: bodyText,
        elements,
        hasCaptcha,
        hasPasswordField,
        hasPaymentHint,
        hasClosePopupButton,
        formIntentHint,
      };
    });

    const base64 = await this.fastCaptureJpegBase64(page, 44);
    const dataUrl = `data:image/jpeg;base64,${base64}`;
    this.lastScreencastEmitMs = Date.now();
    this.lastScreenshotBase64 = base64;
    this.lastScreenshotDataUrl = dataUrl;
    this.lastUrl = domData.url;
    this.lastTitle = domData.title;
    this.lastTextExcerpt = domData.textExcerpt.slice(0, 1200);
    this.lastTopElements = domData.elements
      .slice(0, 16)
      .map((el) => `[${el.tag}] ${el.label.slice(0, 55)}`);

    const tabs = await this.getTabs();
    this.emit('screenshot', {
      screenshot: dataUrl,
      screenshotBase64: base64,
      url: this.lastUrl,
      title: this.lastTitle,
    });
    this.emit('page_digest', {
      url: this.lastUrl,
      title: this.lastTitle,
      textExcerpt: this.lastTextExcerpt,
      topElements: this.lastTopElements,
    });

    return {
      ...domData,
      screenshotBase64: base64,
      screenshotDataUrl: dataUrl,
      tabs,
    };
  }

  public getBrowserVersion(): string {
    return 'Chromium 155 (2026)';
  }

  private buildUrlCandidates(rawInput: string): { candidates: string[]; searchQuery: string } {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { candidates: ['https://www.google.com/?hl=en&gl=US'], searchQuery: 'google' };
    }

    const candidates: string[] = [];
    const addUnique = (u: string) => {
      const normalized = enforceEnglishUrl(u);
      if (normalized && !candidates.includes(normalized)) {
        candidates.push(normalized);
      }
    };

    const toggleWww = (urlStr: string): string | null => {
      try {
        const p = new URL(urlStr);
        if (p.hostname.startsWith('www.')) {
          p.hostname = p.hostname.slice(4);
          return p.toString();
        }
        // Only add www. for apex-like domains (e.g. example.com, site.co.in)
        const parts = p.hostname.split('.');
        if (parts.length === 2 || (parts.length === 3 && parts[1] === 'co')) {
          p.hostname = `www.${p.hostname}`;
          return p.toString();
        }
      } catch {
        // ignore invalid URL
      }
      return null;
    };

    if (/^https?:\/\//i.test(trimmed)) {
      addUnique(trimmed);
      const alt = toggleWww(trimmed);
      if (alt) addUnique(alt);
      const host = (() => {
        try {
          return new URL(trimmed).hostname.replace(/^www\./i, '');
        } catch {
          return trimmed;
        }
      })();
      return { candidates, searchQuery: host };
    }

    // Bare domain like "example.com" or "bbc.co.uk/news"
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
      const withHttps = `https://${trimmed}`;
      addUnique(withHttps);
      const alt = toggleWww(withHttps);
      if (alt) addUnique(alt);
      return { candidates, searchQuery: trimmed };
    }

    // Single site keyword without spaces or dots (e.g. "flipkart", "wikipedia", "reddit")
    if (/^[a-z0-9-]{2,40}$/i.test(trimmed)) {
      addUnique(`https://www.${trimmed.toLowerCase()}.com`);
      addUnique(`https://${trimmed.toLowerCase()}.com`);
      return { candidates, searchQuery: trimmed };
    }

    // Search query
    addUnique(normalizeUserUrlOrSearch(trimmed));
    return { candidates, searchQuery: trimmed };
  }

  public async navigate(
    rawUrlOrQuery: string,
    onFallbackEvent?: (msg: string) => void,
  ): Promise<{ url: string; title: string; fallbackUsed?: string }> {
    const page = await this.ensureBrowser();
    const { candidates, searchQuery } = this.buildUrlCandidates(rawUrlOrQuery);
    let lastError = '';
    let fallbackUsed: string | undefined;

    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i];
      const check = await validateSafeNavigationUrl(candidate);
      if (!check.ok) {
        lastError = check.reason || 'Blocked URL.';
        continue;
      }
      const safeEnglishUrl = enforceEnglishUrl(check.url);
      if (i > 0) {
        fallbackUsed = `auto_www_retry:${safeEnglishUrl}`;
        onFallbackEvent?.(`Trying ${safeEnglishUrl}`);
      }
      try {
        const resp = await page.goto(safeEnglishUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 10000,
        });
        const status = resp?.status() ?? 200;
        const landedUrl = page.url();
        const isErrorPage =
          landedUrl.startsWith('chrome-error://') ||
          status === 404 ||
          status >= 500;
        if (!isErrorPage) {
          this.lastUrl = landedUrl;
          this.lastTitle = (await page.title().catch(() => '')) || this.lastUrl;
          void this.refreshQuickPageDigest();
          await this.captureAndEmitScreenshot();
          return { url: this.lastUrl, title: this.lastTitle, fallbackUsed };
        }
        lastError = `HTTP ${status} on ${safeEnglishUrl}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Navigation failed.';
      }
    }

    // Auto-fallback: search Google for the site & click the top matching link automatically!
    const searchUrl = `https://www.google.com/search?hl=en&gl=US&lr=lang_en&q=${encodeURIComponent(
      searchQuery,
    )}`;
    onFallbackEvent?.(`Searching "${searchQuery}" to open matching link`);
    try {
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 11000 });
      const landed = page.url();
      if (!landed.includes('/sorry')) {
        const firstLink = await page.evaluate(() => {
          const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
          for (const a of anchors) {
            const href = a.href || '';
            if (
              /google\.(com|co\.)|gstatic\.com|googleapis\.com|googleusercontent\.com|youtube\.com\/redirect/i.test(
                href,
              )
            ) {
              continue;
            }
            const hasHeading = Boolean(a.querySelector('h3'));
            const txt = (a.innerText || '').trim();
            if (hasHeading || txt.length >= 6) {
              return { href, text: txt.slice(0, 80) };
            }
          }
          return null;
        });

        if (firstLink?.href) {
          const safeNext = await validateSafeNavigationUrl(enforceEnglishUrl(firstLink.href));
          if (safeNext.ok) {
            await page.goto(enforceEnglishUrl(safeNext.url), {
              waitUntil: 'domcontentloaded',
              timeout: 11000,
            });
            this.lastUrl = page.url();
            this.lastTitle = (await page.title().catch(() => '')) || this.lastUrl;
            void this.refreshQuickPageDigest();
            await this.captureAndEmitScreenshot();
            return {
              url: this.lastUrl,
              title: this.lastTitle,
              fallbackUsed: `search_link_click:${firstLink.text}`,
            };
          }
        }
      }
      this.lastUrl = page.url();
      this.lastTitle = (await page.title().catch(() => '')) || this.lastUrl;
      void this.refreshQuickPageDigest();
      await this.captureAndEmitScreenshot();
      return {
        url: this.lastUrl,
        title: this.lastTitle,
        fallbackUsed: 'search_results_opened',
      };
    } catch {
      throw new Error(lastError || `Unable to open "${rawUrlOrQuery}".`);
    }
  }

  public async clickElement(id: number): Promise<string> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    const count = await locator.count();
    if (count === 0) {
      throw new Error(`Element #${id} is no longer visible on the page.`);
    }
    const desc =
      (await locator
        .evaluate((el) => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim())
        .catch(() => '')) || `Element #${id}`;
    await locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
    const box = await locator.boundingBox().catch(() => null);
    if (box) {
      await page.mouse
        .move(box.x + box.width / 2, box.y + box.height / 2, { steps: 1 })
        .catch(() => {});
    }
    await locator.click({ timeout: 3500 });
    await page.waitForTimeout(20);
    await page.waitForLoadState('domcontentloaded', { timeout: 1200 }).catch(() => {});
    void this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return desc.slice(0, 80);
  }

  public async pressEnterOnActive(): Promise<void> {
    const page = await this.ensureBrowser();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(25);
    await page.waitForLoadState('domcontentloaded', { timeout: 1200 }).catch(() => {});
    void this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async clickAtCoordinates(normX: number, normY: number): Promise<void> {
    const page = await this.ensureBrowser();
    const x = Math.max(2, Math.min(VIEWPORT_WIDTH - 2, Math.round(normX * VIEWPORT_WIDTH)));
    const y = Math.max(2, Math.min(VIEWPORT_HEIGHT - 2, Math.round(normY * VIEWPORT_HEIGHT)));
    await page.mouse.move(x, y, { steps: 1 });
    await page.mouse.click(x, y);
    await page.waitForTimeout(20);
    void this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async dragAndDrop(
    fromNormX: number,
    fromNormY: number,
    toNormX: number,
    toNormY: number,
    steps = 14,
  ): Promise<void> {
    const page = await this.ensureBrowser();
    const x1 = Math.max(2, Math.min(VIEWPORT_WIDTH - 2, Math.round(fromNormX * VIEWPORT_WIDTH)));
    const y1 = Math.max(2, Math.min(VIEWPORT_HEIGHT - 2, Math.round(fromNormY * VIEWPORT_HEIGHT)));
    const x2 = Math.max(2, Math.min(VIEWPORT_WIDTH - 2, Math.round(toNormX * VIEWPORT_WIDTH)));
    const y2 = Math.max(2, Math.min(VIEWPORT_HEIGHT - 2, Math.round(toNormY * VIEWPORT_HEIGHT)));
    await page.mouse.move(x1, y1, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: Math.max(4, Math.min(30, steps)) });
    await page.mouse.up();
    await page.waitForTimeout(35);
    void this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async typeIntoElement(id: number, text: string, pressEnter = false): Promise<string> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    if ((await locator.count()) === 0) {
      throw new Error(`Input #${id} not found.`);
    }
    await locator.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {});
    await locator.click({ timeout: 4000 });
    await locator.fill(text, { timeout: 5000 });
    if (pressEnter) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(35);
      await page.waitForLoadState('domcontentloaded', { timeout: 1800 }).catch(() => {});
      await this.refreshQuickPageDigest();
    } else {
      await page.waitForTimeout(15);
    }
    await this.captureAndEmitScreenshot();
    return text.slice(0, 60);
  }

  public async typeOnFocused(text: string, pressEnter = false): Promise<void> {
    const page = await this.ensureBrowser();
    await page.keyboard.type(text, { delay: 0 });
    if (pressEnter) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(35);
      await this.refreshQuickPageDigest();
    }
    await this.captureAndEmitScreenshot();
  }

  public async clearElementText(id: number): Promise<void> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    if ((await locator.count()) === 0) {
      throw new Error(`Input #${id} not found.`);
    }
    await locator.click({ timeout: 3000 });
    await locator.fill('', { timeout: 3000 });
    await page.waitForTimeout(15);
    await this.captureAndEmitScreenshot();
  }

  public async toggleElement(id: number): Promise<boolean | null> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    if ((await locator.count()) === 0) {
      throw new Error(`Toggle #${id} not found.`);
    }
    await locator.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
    await locator.click({ timeout: 3500 });
    await page.waitForTimeout(20);
    const nextState = await locator
      .evaluate((el) => {
        if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
          return el.checked;
        }
        const aria = el.getAttribute('aria-checked');
        return aria === 'true' ? true : aria === 'false' ? false : null;
      })
      .catch(() => null);
    await this.captureAndEmitScreenshot();
    return nextState;
  }

  public async selectOption(id: number, value: string): Promise<void> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    if ((await locator.count()) === 0) {
      throw new Error(`Dropdown #${id} not found.`);
    }
    await locator.selectOption({ label: value }).catch(async () => {
      await locator.selectOption(value);
    });
    await page.waitForTimeout(20);
    await this.captureAndEmitScreenshot();
  }

  public async scroll(direction: 'up' | 'down' | 'top' | 'bottom'): Promise<void> {
    const page = await this.ensureBrowser();
    await page.evaluate((dir) => {
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'auto' });
      else if (dir === 'bottom') {
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'auto' });
      } else if (dir === 'up') {
        window.scrollBy({ top: -480, behavior: 'auto' });
      } else {
        window.scrollBy({ top: 480, behavior: 'auto' });
      }
    }, direction);
    await page.waitForTimeout(25);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async goBack(): Promise<void> {
    const page = await this.ensureBrowser();
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(25);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async goForward(): Promise<void> {
    const page = await this.ensureBrowser();
    await page.goForward({ waitUntil: 'domcontentloaded', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(25);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async reload(): Promise<void> {
    const page = await this.ensureBrowser();
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 6500 }).catch(() => {});
    await page.waitForTimeout(25);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
  }

  public async goHome(): Promise<void> {
    const page = await this.ensureBrowser();
    // Reset cleanly back to blank home page and close stale extra tabs
    if (this.context) {
      const pages = this.context.pages().filter((p) => !p.isClosed());
      for (const p of pages) {
        if (p !== page) {
          await p.close().catch(() => {});
        }
      }
    }
    await page.goto('about:blank', { timeout: 4000 }).catch(() => {});
    this.lastUrl = 'about:blank';
    this.lastTitle = 'Home';
    this.lastTextExcerpt = '';
    this.lastTopElements = [];
    this.lastScreenshotDataUrl = null;
    this.lastScreenshotBase64 = null;
    this.emitStateChange();
    await this.captureAndEmitScreenshot();
  }

  public async newTab(rawUrl?: string): Promise<number> {
    await this.ensureBrowser();
    if (!this.context) throw new Error('Browser context unavailable.');
    const page = await this.context.newPage();
    this.attachPageListeners(page);
    this.activePage = page;
    if (rawUrl) {
      await this.navigate(rawUrl);
    } else {
      await this.captureAndEmitScreenshot();
    }
    const tabs = await this.getTabs();
    return tabs.length - 1;
  }

  public async switchTab(index: number): Promise<void> {
    if (!this.context) return;
    const pages = this.context.pages().filter((p) => !p.isClosed());
    if (index < 0 || index >= pages.length) return;
    this.activePage = pages[index];
    await this.activePage.bringToFront().catch(() => {});
    await this.captureAndEmitScreenshot();
  }

  public async closeTab(index: number): Promise<void> {
    if (!this.context) return;
    const pages = this.context.pages().filter((p) => !p.isClosed());
    if (index < 0 || index >= pages.length) return;
    const target = pages[index];
    if (pages.length === 1) {
      await target.goto('about:blank').catch(() => {});
      await this.captureAndEmitScreenshot();
      return;
    }
    await target.close().catch(() => {});
    const remaining = this.context.pages().filter((p) => !p.isClosed());
    this.activePage = remaining[remaining.length - 1] ?? null;
    await this.captureAndEmitScreenshot();
  }

  public async extractVisibleText(): Promise<string> {
    const page = await this.ensureBrowser();
    return await page.evaluate(() =>
      (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 3200),
    );
  }

  /**
   * Read real HTML/DOM code of the currently loaded website so Gemini can inspect
   * structure, meta tags, forms, links, JSON-LD, or full HTML safely (password values redacted).
   */
  public async extractHtmlCode(
    mode: 'full' | 'head' | 'forms' | 'links' | 'scripts' | 'main' = 'full',
  ): Promise<{
    url: string;
    title: string;
    mode: string;
    browserVersion: string;
    totalLength: number;
    truncated: boolean;
    html: string;
  }> {
    const page = await this.ensureBrowser();
    const MAX_CHARS = 16000;
    const result = await page.evaluate((requestedMode) => {
      let snippet = '';
      if (requestedMode === 'head') {
        snippet = document.head?.outerHTML || '';
      } else if (requestedMode === 'forms') {
        snippet = Array.from(document.querySelectorAll('form'))
          .map((f) => f.outerHTML)
          .join('\n\n');
        if (!snippet) {
          snippet = Array.from(document.querySelectorAll('input, select, textarea, button'))
            .slice(0, 40)
            .map((el) => el.outerHTML)
            .join('\n');
        }
      } else if (requestedMode === 'links') {
        snippet = Array.from(document.querySelectorAll('a[href]'))
          .slice(0, 80)
          .map((a) => `<a href="${a.getAttribute('href') || ''}">${(a.textContent || '').trim().slice(0, 80)}</a>`)
          .join('\n');
      } else if (requestedMode === 'scripts') {
        snippet = Array.from(document.querySelectorAll('script'))
          .slice(0, 30)
          .map((s) => {
            const src = s.getAttribute('src');
            if (src) return `<script src="${src}"></script>`;
            const type = s.getAttribute('type') || '';
            return `<script${type ? ` type="${type}"` : ''}>${(s.textContent || '').slice(0, 500)}</script>`;
          })
          .join('\n');
      } else if (requestedMode === 'main') {
        const mainEl =
          document.querySelector('main, article, [role="main"]') || document.body;
        snippet = mainEl?.outerHTML || '';
      } else {
        snippet = document.documentElement?.outerHTML || '';
      }

      return {
        url: window.location.href,
        title: document.title || window.location.href,
        snippet,
      };
    }, mode);

    // Redact passwords & CSRF/token values cleanly in Node.js (never expose live secrets)
    const cleaned = result.snippet
      .replace(/(<input[^>]*type=["']password["'][^>]*value=["'])[^"']*(["'])/gi, '$1[REDACTED]$2')
      .replace(
        /(<input[^>]*name=["'][^"']*(?:token|csrf|secret|password|apikey|api_key)[^"']*["'][^>]*value=["'])[^"']*(["'])/gi,
        '$1[REDACTED]$2',
      )
      .replace(/\s{2,}/g, ' ')
      .trim();

    const truncated = cleaned.length > MAX_CHARS;
    return {
      url: result.url,
      title: result.title,
      mode,
      browserVersion: this.getBrowserVersion(),
      totalLength: cleaned.length,
      truncated,
      html: cleaned.slice(0, MAX_CHARS),
    };
  }

  public async getElementNormalizedCenter(id: number): Promise<{ x: number; y: number } | null> {
    const page = await this.ensureBrowser();
    const locator = page.locator(`[data-farzana-id="${id}"]`).first();
    if ((await locator.count()) === 0) return null;
    await locator.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    const box = await locator.boundingBox().catch(() => null);
    if (!box) return null;
    return {
      x: Math.max(0.03, Math.min(0.97, (box.x + box.width / 2) / VIEWPORT_WIDTH)),
      y: Math.max(0.03, Math.min(0.97, (box.y + box.height / 2) / VIEWPORT_HEIGHT)),
    };
  }

  public async fillDynamicFields(
    entries: Array<{ elementId: number; value: string }>,
    submitElementId?: number,
    onBeforeInteract?: (elementId: number, actionLabel: string) => void,
    options?: { autoSubmit?: boolean },
  ): Promise<{ filledCount: number; verifiedElementIds: number[] }> {
    const page = await this.ensureBrowser();
    let filledCount = 0;
    const verifiedElementIds: number[] = [];

    for (const entry of entries) {
      if (!Number.isInteger(entry.elementId)) continue;
      const locator = page.locator(`[data-farzana-id="${entry.elementId}"]`).first();
      if ((await locator.count()) === 0) continue;
      onBeforeInteract?.(entry.elementId, 'typing');
      await locator.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {});
      const box = await locator.boundingBox().catch(() => null);
      if (box) {
        await page.mouse
          .move(box.x + box.width / 2, box.y + box.height / 2, { steps: 1 })
          .catch(() => {});
      }
      await locator.click({ timeout: 3000 });
      await locator.fill(entry.value, { timeout: 3500 });
      const actualLen = await locator
        .evaluate((el) => {
          const inp = el as HTMLInputElement | HTMLTextAreaElement;
          return typeof inp.value === 'string' ? inp.value.length : 0;
        })
        .catch(() => 0);
      if (actualLen > 0) {
        filledCount += 1;
        verifiedElementIds.push(entry.elementId);
      }
      await page.waitForTimeout(15);
    }

    // Only click submit when explicitly instructed by Gemini decision; never blindly press Enter
    if (options?.autoSubmit !== false && submitElementId && Number.isInteger(submitElementId)) {
      const btn = page.locator(`[data-farzana-id="${submitElementId}"]`).first();
      if ((await btn.count()) > 0) {
        onBeforeInteract?.(submitElementId, 'clicking');
        const box = await btn.boundingBox().catch(() => null);
        if (box) {
          await page.mouse
            .move(box.x + box.width / 2, box.y + box.height / 2, { steps: 1 })
            .catch(() => {});
        }
        await btn.click({ timeout: 4500 });
        await page.waitForTimeout(50);
        await page.waitForLoadState('domcontentloaded', { timeout: 2500 }).catch(() => {});
      }
    }

    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return { filledCount, verifiedElementIds };
  }

  public async pressKey(rawKey: string): Promise<string> {
    const allowed = new Set([
      'Enter',
      'Escape',
      'Tab',
      'Backspace',
      'Delete',
      'ArrowDown',
      'ArrowUp',
      'ArrowLeft',
      'ArrowRight',
      'PageDown',
      'PageUp',
      'Home',
      'End',
      'Space',
    ]);
    const key = allowed.has(rawKey) ? rawKey : 'Escape';
    const page = await this.ensureBrowser();
    await page.keyboard.press(key);
    await page.waitForTimeout(20);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return key;
  }

  public async closeExtraTabs(): Promise<number> {
    if (!this.context) return 0;
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const keep = this.activePage && !this.activePage.isClosed() ? this.activePage : pages[0];
    let closed = 0;
    for (const p of pages) {
      if (p !== keep) {
        await p.close().catch(() => {});
        closed += 1;
      }
    }
    this.activePage = keep ?? null;
    await this.captureAndEmitScreenshot();
    return closed;
  }

  public async exploreCurrentSiteStructure(): Promise<{
    url: string;
    title: string;
    mainPages: string[];
    navigation: string[];
    profileSections: string[];
    accountInfoLocations: string[];
    summary: string;
  }> {
    const page = await this.ensureBrowser();
    const data = await page.evaluate(() => {
      const clean = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 70);
      const uniqueAdd = (arr: string[], val: string, cap: number) => {
        if (!val || val.length < 2) return;
        const lower = val.toLowerCase();
        if (arr.some((x) => x.toLowerCase() === lower)) return;
        if (arr.length < cap) arr.push(val);
      };

      const navigation: string[] = [];
      const mainPages: string[] = [];
      const profileSections: string[] = [];
      const accountInfoLocations: string[] = [];

      const navEls = Array.from(document.querySelectorAll<HTMLElement>('nav a, header a, [role="navigation"] a, [role="tab"]'));
      for (const el of navEls) {
        uniqueAdd(navigation, clean(el.innerText || el.getAttribute('aria-label')), 20);
      }

      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'));
      for (const a of anchors) {
        const text = clean(a.innerText || a.getAttribute('aria-label'));
        const href = (a.getAttribute('href') || '').toLowerCase();
        if (/profile|account|settings|security|privacy|billing|subscription|orders|wallet|balance|dashboard|preferences/.test(`${text.toLowerCase()} ${href}`)) {
          uniqueAdd(profileSections, text || href.slice(0, 40), 16);
        }
        if (/home|explore|browse|feed|messages|notifications|orders|cart|saved|library|dashboard|analytics|help|support/.test(`${text.toLowerCase()} ${href}`)) {
          uniqueAdd(mainPages, text || href.slice(0, 40), 16);
        }
      }

      const headings = Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, [role="heading"]'));
      for (const h of headings) {
        const t = clean(h.innerText);
        if (/account|profile|balance|plan|order|membership|email|phone|subscription|dashboard|welcome/i.test(t)) {
          uniqueAdd(accountInfoLocations, t, 14);
        }
      }

      return {
        url: window.location.href,
        title: document.title || window.location.href,
        mainPages,
        navigation,
        profileSections,
        accountInfoLocations,
      };
    });

    const summary = `Explored "${data.title}": ${data.navigation.length} nav links, ${data.profileSections.length} account/settings sections, ${data.accountInfoLocations.length} account info headings.`;
    return { ...data, summary };
  }

  public async clickAtNormalized(
    nx: number,
    ny: number,
  ): Promise<{
    url: string;
    title: string;
    focusedInput: boolean;
    inputType: string;
    inputLabel: string;
  }> {
    const page = await this.ensureBrowser();
    const x = Math.max(2, Math.min(VIEWPORT_WIDTH - 2, Math.round(nx * VIEWPORT_WIDTH)));
    const y = Math.max(2, Math.min(VIEWPORT_HEIGHT - 2, Math.round(ny * VIEWPORT_HEIGHT)));
    await page.mouse.move(x, y, { steps: 1 }).catch(() => {});
    await page.mouse.click(x, y, { delay: 5 }).catch(() => {});
    await page.waitForTimeout(30);
    await page.waitForLoadState('domcontentloaded', { timeout: 1200 }).catch(() => {});

    const focusInfo = await page
      .evaluate(() => {
        const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
        if (!el) return { focusedInput: false, inputType: '', inputLabel: '' };
        const tag = el.tagName.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          el.isContentEditable ||
          el.getAttribute('role') === 'textbox' ||
          el.getAttribute('role') === 'searchbox';
        if (!isEditable) return { focusedInput: false, inputType: '', inputLabel: '' };
        const inputType = (el.getAttribute('type') || 'text').toLowerCase();
        const inputLabel = (
          el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('name') ||
          el.id ||
          'Input'
        ).slice(0, 60);
        return { focusedInput: true, inputType, inputLabel };
      })
      .catch(() => ({ focusedInput: false, inputType: '', inputLabel: '' }));

    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return {
      url: page.url(),
      title: await page.title().catch(() => page.url()),
      ...focusInfo,
    };
  }

  public async scrollByDelta(deltaY: number): Promise<{ url: string; title: string }> {
    const page = await this.ensureBrowser();
    const clamped = Math.max(-1200, Math.min(1200, Math.round(deltaY)));
    await page.mouse.wheel(0, clamped).catch(() => {});
    await page.waitForTimeout(20);
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return {
      url: page.url(),
      title: await page.title().catch(() => page.url()),
    };
  }

  public async typeActiveText(
    text: string,
    pressEnter = false,
  ): Promise<{ url: string; title: string }> {
    const page = await this.ensureBrowser();
    if (text.length > 0) {
      await page.keyboard.type(text, { delay: 0 }).catch(() => {});
    }
    if (pressEnter) {
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(40);
      await page.waitForLoadState('domcontentloaded', { timeout: 1800 }).catch(() => {});
    } else {
      await page.waitForTimeout(15);
    }
    await this.refreshQuickPageDigest();
    await this.captureAndEmitScreenshot();
    return {
      url: page.url(),
      title: await page.title().catch(() => page.url()),
    };
  }

  /**
   * Executes a single strictly validated declarative recovery step generated by Gemini.
   * Uses ONLY controlled Playwright actions and fixed safe DOM operations (zero arbitrary eval).
   */
  public async executeSafeRecoveryStep(step: SafeRecoveryStep): Promise<{
    ok: boolean;
    detail: string;
    extractedLinks?: Array<{ title: string; url: string }>;
  }> {
    const page = await this.ensureBrowser();
    try {
      switch (step.type) {
        case 'press_key': {
          const used = await this.pressKey(step.key || 'Escape');
          return { ok: true, detail: `Pressed ${used}` };
        }
        case 'wait_ms': {
          const ms = Math.max(50, Math.min(600, step.waitMs || 180));
          await page.waitForTimeout(ms);
          return { ok: true, detail: `Waited ${ms}ms` };
        }
        case 'scroll_to': {
          if (step.text) {
            const loc = page.getByText(step.text, { exact: false }).first();
            if ((await loc.count()) > 0) {
              await loc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
              await this.captureAndEmitScreenshot();
              return { ok: true, detail: `Scrolled "${step.text}" into view` };
            }
          }
          await this.scroll(step.direction || 'down');
          return { ok: true, detail: `Scrolled ${step.direction || 'down'}` };
        }
        case 'click_text': {
          const text = (step.text || '').trim();
          if (!text) return { ok: false, detail: 'Missing click_text value' };
          const roleBtn = page.getByRole('button', { name: text, exact: false }).first();
          if ((await roleBtn.count()) > 0 && (await roleBtn.isVisible().catch(() => false))) {
            await roleBtn.click({ timeout: 3000, force: false });
          } else {
            const roleLink = page.getByRole('link', { name: text, exact: false }).first();
            if ((await roleLink.count()) > 0 && (await roleLink.isVisible().catch(() => false))) {
              await roleLink.click({ timeout: 3000, force: false });
            } else {
              await page.getByText(text, { exact: false }).first().click({ timeout: 3000 });
            }
          }
          await page.waitForTimeout(45);
          await page.waitForLoadState('domcontentloaded', { timeout: 1800 }).catch(() => {});
          await this.refreshQuickPageDigest();
          await this.captureAndEmitScreenshot();
          return { ok: true, detail: `Clicked text "${text}"` };
        }
        case 'click_selector': {
          if (!step.selector) return { ok: false, detail: 'Missing selector' };
          const loc = page.locator(step.selector).first();
          await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
          await loc.click({ timeout: 3200 });
          await page.waitForTimeout(45);
          await page.waitForLoadState('domcontentloaded', { timeout: 1800 }).catch(() => {});
          await this.refreshQuickPageDigest();
          await this.captureAndEmitScreenshot();
          return { ok: true, detail: `Clicked selector "${step.selector}"` };
        }
        case 'click_coords': {
          if (typeof step.normX !== 'number' || typeof step.normY !== 'number') {
            return { ok: false, detail: 'Missing coordinates' };
          }
          await this.clickAtCoordinates(step.normX / 1000, step.normY / 1000);
          return { ok: true, detail: `Clicked screenshot (${step.normX}, ${step.normY})` };
        }
        case 'focus_and_type': {
          const val = step.text || '';
          if (step.selector) {
            const loc = page.locator(step.selector).first();
            await loc.click({ timeout: 2500 });
            await loc.fill(val, { timeout: 3000 });
            if (step.pressEnter) {
              await page.keyboard.press('Enter');
              await page.waitForLoadState('domcontentloaded', { timeout: 2000 }).catch(() => {});
            }
          } else {
            await this.typeActiveText(val, Boolean(step.pressEnter));
          }
          await this.refreshQuickPageDigest();
          await this.captureAndEmitScreenshot();
          return { ok: true, detail: `Typed recovery text${step.pressEnter ? ' + Enter' : ''}` };
        }
        case 'dom_repair': {
          const kind = step.domRepairKind;
          const matchText = (step.text || '').trim().toLowerCase();
          if (kind === 'extract_links_and_headings') {
            const links = await this.extractTopLinks();
            return {
              ok: links.length > 0,
              detail: `Extracted ${links.length} page links`,
              extractedLinks: links,
            };
          }
          const repaired = await page.evaluate(
            ({ op, txt }) => {
              if (op === 'dismiss_overlays') {
                const btns = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"], a'));
                for (const b of btns) {
                  const s = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.innerText || ''}`.toLowerCase();
                  if (/(\bclose\b|\bdismiss\b|no thanks|not now|\bskip\b|accept all|got it|^[×✕✖]$)/i.test(s.trim())) {
                    const rect = b.getBoundingClientRect();
                    if (rect.width >= 10 && rect.height >= 10) {
                      b.click();
                      return `Dismissed overlay via "${(b.innerText || b.getAttribute('aria-label') || 'close').slice(0, 30)}"`;
                    }
                  }
                }
                return '';
              }
              if (op === 'remove_fixed_backdrop') {
                let removed = 0;
                const nodes = Array.from(document.querySelectorAll<HTMLElement>('[class*="overlay" i], [class*="backdrop" i], [role="presentation"]'));
                for (const n of nodes) {
                  const st = window.getComputedStyle(n);
                  if ((st.position === 'fixed' || st.position === 'absolute') && Number(st.zIndex || 0) >= 100 && n.clientWidth >= window.innerWidth * 0.7 && n.clientHeight >= window.innerHeight * 0.7) {
                    n.style.pointerEvents = 'none';
                    removed += 1;
                  }
                }
                return removed > 0 ? `Cleared pointer-events on ${removed} blocking overlay(s)` : '';
              }
              if (op === 'click_visible_submit') {
                const btn = document.querySelector<HTMLElement>('button[type="submit"], input[type="submit"]');
                if (btn) {
                  btn.click();
                  return 'Clicked visible submit button';
                }
                return '';
              }
              if (op === 'click_matching_text' && txt) {
                const nodes = Array.from(document.querySelectorAll<HTMLElement>('a, button, [role="button"], [role="link"]'));
                for (const n of nodes) {
                  const t = (n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase();
                  if (t && t.includes(txt)) {
                    n.scrollIntoView({ behavior: 'auto', block: 'center' });
                    n.click();
                    return `DOM-clicked "${t.slice(0, 40)}"`;
                  }
                }
                return '';
              }
              if (op === 'scroll_element_into_view' && txt) {
                const nodes = Array.from(document.querySelectorAll<HTMLElement>('a, button, h1, h2, h3, input'));
                for (const n of nodes) {
                  const t = (n.innerText || n.getAttribute('aria-label') || n.getAttribute('placeholder') || '').trim().toLowerCase();
                  if (t && t.includes(txt)) {
                    n.scrollIntoView({ behavior: 'auto', block: 'center' });
                    return `Scrolled "${t.slice(0, 40)}" into view`;
                  }
                }
                return '';
              }
              return '';
            },
            { op: kind, txt: matchText },
          );
          await page.waitForTimeout(45);
          await this.refreshQuickPageDigest();
          await this.captureAndEmitScreenshot();
          return {
            ok: Boolean(repaired),
            detail: repaired || `DOM repair "${kind}" found no matching target`,
          };
        }
        case 'reload_page': {
          await this.reload();
          return { ok: true, detail: 'Reloaded page' };
        }
        case 'go_back': {
          await this.goBack();
          return { ok: true, detail: 'Went back' };
        }
        case 'navigate_fallback': {
          if (!step.url) return { ok: false, detail: 'Missing fallback URL' };
          const check = await validateSafeNavigationUrl(step.url);
          if (!check.ok) return { ok: false, detail: check.reason || 'Blocked URL' };
          const res = await this.navigate(check.url);
          return { ok: true, detail: `Navigated to ${res.title || res.url}` };
        }
        default:
          return { ok: false, detail: `Unsupported recovery step: ${step.type}` };
      }
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'Recovery step failed',
      };
    }
  }

  public async extractTopLinks(): Promise<Array<{ title: string; url: string }>> {
    if (!this.activePage || this.activePage.isClosed()) return [];
    try {
      return await this.activePage.evaluate(() => {
        const out: Array<{ title: string; url: string }> = [];
        const seen = new Set<string>();
        const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
        for (const a of anchors) {
          const url = a.href;
          if (!url || seen.has(url)) continue;
          const title = (a.innerText || a.getAttribute('aria-label') || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 90);
          if (title.length < 3) continue;
          seen.add(url);
          out.push({ title, url });
          if (out.length >= 10) break;
        }
        return out;
      });
    } catch {
      return [];
    }
  }

  public async closeBrowser(): Promise<void> {
    this.stopLiveStream();
    if (this.cdpSession) {
      await this.cdpSession.detach().catch(() => {});
      this.cdpSession = null;
      this.cdpPage = null;
    }
    if (this.context) {
      try {
        await this.context.close();
      } catch {
        // ignore close errors
      }
      this.context = null;
      this.activePage = null;
    }
    this.lastScreenshotDataUrl = null;
    this.lastScreenshotBase64 = null;
    this.lastTextExcerpt = '';
    this.lastTopElements = [];
    this.lastUrl = 'about:blank';
    this.lastTitle = 'Closed';
    this.emitStateChange();
  }
}
