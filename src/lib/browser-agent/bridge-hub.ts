import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import type { BrowserTabInfo } from '../../types.ts';
import type { DomElementSummary, PageSnapshot } from './browser-manager.ts';

export interface BridgeHtmlResult {
  url: string;
  title: string;
  mode: 'full' | 'head' | 'forms' | 'links' | 'scripts' | 'main';
  totalLength: number;
  truncated: boolean;
  browserVersion: string;
  html: string;
}

export interface BridgeCommandResult {
  ok: boolean;
  error?: string;
  url?: string;
  title?: string;
  detail?: string;
  filledCount?: number;
  submitted?: boolean;
  htmlInfo?: BridgeHtmlResult;
  snapshot?: Partial<PageSnapshot>;
  center?: { x: number; y: number } | null;
}

interface PendingRpc {
  resolve: (res: BridgeCommandResult) => void;
  timer: NodeJS.Timeout;
}

export class UserBrowserBridgeHub extends EventEmitter {
  private pairingCode: string;
  private socket: WebSocket | null = null;
  private browserLabel = 'My Browser';
  private userAgent = '';
  private attachedTabId: number | null = null;
  private lastUrl = 'about:blank';
  private lastTitle = 'My Browser';
  private lastTextExcerpt = '';
  private lastElements: DomElementSummary[] = [];
  private lastHasCaptcha = false;
  private lastHasPasswordField = false;
  private lastHasPaymentHint = false;
  private lastHasClosePopupButton = false;
  private lastFormIntentHint: 'login' | 'register' | 'otp' | 'none' = 'none';
  private lastScreenshotBase64: string | null = null;
  private lastScreenshotDataUrl: string | null = null;
  private lastTabs: BrowserTabInfo[] = [];
  private lastUpdateAt = 0;
  private pendingRpcs = new Map<string, PendingRpc>();

  constructor() {
    super();
    this.pairingCode = this.generateCode();
  }

  private generateCode(): string {
    return String(crypto.randomInt(100000, 999999));
  }

  public getPairingCode(): string {
    return this.pairingCode;
  }

  public rotatePairingCode(): string {
    this.pairingCode = this.generateCode();
    return this.pairingCode;
  }

  public isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === 1;
  }

  public getInfo() {
    return {
      connected: this.isConnected(),
      pairingCode: this.pairingCode,
      browserLabel: this.browserLabel,
      browserVersion: this.parseBrowserVersion(this.userAgent),
      attachedTabId: this.attachedTabId,
      url: this.lastUrl,
      title: this.lastTitle,
      lastUpdateAt: this.lastUpdateAt,
    };
  }

  private parseBrowserVersion(ua: string): string {
    const m = ua.match(/(?:Edg|Chrome|Chromium)\/(\d+)/i);
    if (m?.[1]) {
      if (/Edg\//i.test(ua)) return `My Edge ${m[1]}`;
      return `My Chrome ${m[1]}`;
    }
    return this.isConnected() ? 'My Browser (Live)' : 'Not connected';
  }

  public getLastSnapshot(): PageSnapshot {
    return {
      url: this.lastUrl,
      title: this.lastTitle,
      textExcerpt: this.lastTextExcerpt,
      elements: this.lastElements,
      hasCaptcha: this.lastHasCaptcha,
      hasPasswordField: this.lastHasPasswordField,
      hasPaymentHint: this.lastHasPaymentHint,
      hasClosePopupButton: this.lastHasClosePopupButton,
      formIntentHint: this.lastFormIntentHint,
      screenshotBase64: this.lastScreenshotBase64 || '',
      screenshotDataUrl: this.lastScreenshotDataUrl || '',
      tabs: this.lastTabs,
    };
  }

  public getLastState() {
    return {
      browserActive: this.isConnected(),
      url: this.lastUrl,
      title: this.lastTitle,
      screenshot: this.lastScreenshotDataUrl,
      screenshotBase64: this.lastScreenshotBase64,
      textExcerpt: this.lastTextExcerpt,
      topElements: this.lastElements.slice(0, 18).map((el) => `${el.tag}: ${el.label}`),
      downloads: [] as Array<{ filename: string; sizeBytes: number; timestamp: string }>,
    };
  }

  public handleConnection(ws: WebSocket, codeParam: string | null) {
    if (!codeParam || codeParam.trim() !== this.pairingCode) {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid pairing code.' }));
      ws.close(4001, 'Invalid pairing code');
      return;
    }

    // Replace older extension connection cleanly
    if (this.socket && this.socket !== ws) {
      try {
        this.socket.close(1000, 'Replaced by newer browser connection');
      } catch {
        // ignore
      }
      this.rejectAllPending('Browser bridge reconnected.');
    }

    this.socket = ws;
    this.lastUpdateAt = Date.now();
    ws.send(JSON.stringify({ type: 'welcome', ok: true }));
    this.emit('connected', this.getInfo());
    this.emit('state_change');

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        this.handleMessage(msg);
      } catch {
        // ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (this.socket === ws) {
        this.socket = null;
        this.rejectAllPending('Your browser disconnected.');
        this.emit('disconnected');
        this.emit('state_change');
      }
    });

    ws.on('error', () => {
      if (this.socket === ws) {
        this.socket = null;
        this.rejectAllPending('Bridge connection error.');
        this.emit('disconnected');
        this.emit('state_change');
      }
    });
  }

  public disconnect() {
    if (this.socket) {
      try {
        this.socket.close(1000, 'Disconnected by user');
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.rejectAllPending('Disconnected by user.');
    this.emit('disconnected');
    this.emit('state_change');
  }

  private rejectAllPending(reason: string) {
    for (const [id, pending] of this.pendingRpcs.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: reason });
      this.pendingRpcs.delete(id);
    }
  }

  private handleMessage(msg: Record<string, unknown>) {
    const type = typeof msg['type'] === 'string' ? msg['type'] : '';

    if (type === 'hello') {
      if (typeof msg['browserLabel'] === 'string') {
        this.browserLabel = msg['browserLabel'].slice(0, 60);
      }
      if (typeof msg['userAgent'] === 'string') {
        this.userAgent = msg['userAgent'].slice(0, 240);
      }
      if (typeof msg['tabId'] === 'number') {
        this.attachedTabId = msg['tabId'];
      }
      this.lastUpdateAt = Date.now();
      this.emit('state_change');
      return;
    }

    if (type === 'rpc_result' && typeof msg['id'] === 'string') {
      const pending = this.pendingRpcs.get(msg['id']);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRpcs.delete(msg['id']);
        pending.resolve((msg['result'] || { ok: false, error: 'Empty response' }) as BridgeCommandResult);
      }
      return;
    }

    if (type === 'screenshot' && typeof msg['data'] === 'string') {
      const cleanB64 = msg['data'].replace(/^data:image\/[a-z+]+;base64,/i, '').slice(0, 1_500_000);
      if (cleanB64.length > 100) {
        this.lastScreenshotBase64 = cleanB64;
        this.lastScreenshotDataUrl = `data:image/jpeg;base64,${cleanB64}`;
        this.lastUpdateAt = Date.now();
        this.emit('screenshot', {
          dataUrl: this.lastScreenshotDataUrl,
          base64: this.lastScreenshotBase64,
        });
      }
      return;
    }

    if (type === 'page_state') {
      this.applyIncomingPageState(msg);
      this.emit('page_digest');
      this.emit('state_change');
    }
  }

  private applyIncomingPageState(msg: Record<string, unknown>) {
    const prevUrl = this.lastUrl;
    if (typeof msg['tabId'] === 'number') this.attachedTabId = msg['tabId'];
    if (typeof msg['url'] === 'string') this.lastUrl = msg['url'].slice(0, 1500);
    if (typeof msg['title'] === 'string') this.lastTitle = msg['title'].slice(0, 240);
    if (typeof msg['textExcerpt'] === 'string') {
      this.lastTextExcerpt = msg['textExcerpt'].slice(0, 3000);
    }
    if (Array.isArray(msg['elements'])) {
      this.lastElements = (msg['elements'] as DomElementSummary[]).slice(0, 120).map((el, i) => ({
        id: typeof el.id === 'number' ? el.id : i + 1,
        tag: String(el.tag || 'div').slice(0, 24),
        type: String(el.type || '').slice(0, 24),
        role: String(el.role || '').slice(0, 24),
        label: String(el.label || '').slice(0, 140),
        // Never accept password values into server memory/DOM snapshots
        value: el.type === 'password' ? '' : String(el.value || '').slice(0, 120),
        checked: typeof el.checked === 'boolean' ? el.checked : undefined,
        href: typeof el.href === 'string' ? el.href.slice(0, 300) : undefined,
        x: typeof el.x === 'number' ? el.x : 0.5,
        y: typeof el.y === 'number' ? el.y : 0.5,
      }));
    }
    this.lastHasCaptcha = Boolean(msg['hasCaptcha']);
    this.lastHasPasswordField = Boolean(msg['hasPasswordField']);
    this.lastHasPaymentHint = Boolean(msg['hasPaymentHint']);
    this.lastHasClosePopupButton = Boolean(msg['hasClosePopupButton']);
    const hint = msg['formIntentHint'];
    this.lastFormIntentHint =
      hint === 'login' || hint === 'register' || hint === 'otp' ? hint : 'none';

    if (Array.isArray(msg['tabs'])) {
      this.lastTabs = (msg['tabs'] as BrowserTabInfo[]).slice(0, 12);
    }

    this.lastUpdateAt = Date.now();

    // Emit proactive event when an auth/input form appears in the user's own tab
    if (
      this.lastHasPasswordField ||
      this.lastFormIntentHint === 'login' ||
      this.lastFormIntentHint === 'register' ||
      this.lastFormIntentHint === 'otp' ||
      this.lastUrl !== prevUrl
    ) {
      this.emit('auth_scan', this.getLastSnapshot());
    }
  }

  public sendCommand(
    cmd: Record<string, unknown>,
    timeoutMs = 12000,
  ): Promise<BridgeCommandResult> {
    if (!this.isConnected() || !this.socket) {
      return Promise.resolve({ ok: false, error: 'Your browser extension is not connected.' });
    }
    const id = crypto.randomUUID();
    return new Promise<BridgeCommandResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRpcs.delete(id);
        resolve({ ok: false, error: 'Browser bridge command timed out.' });
      }, timeoutMs);
      this.pendingRpcs.set(id, { resolve, timer });
      try {
        this.socket!.send(JSON.stringify({ type: 'rpc', id, cmd }));
      } catch (err) {
        clearTimeout(timer);
        this.pendingRpcs.delete(id);
        resolve({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to send command to your browser.',
        });
      }
    });
  }
}

export const sharedBrowserBridge = new UserBrowserBridgeHub();
