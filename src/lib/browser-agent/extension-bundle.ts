import { buildZipArchive } from './zip-builder.ts';

function buildManifestJson(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'FARZANA AI Browser Bridge',
      version: '1.0.0',
      description:
        'Connects your own Chrome/Edge browser tab directly to your FARZANA Gemini voice agent with live visibility, AI mouse actions, and automatic Login/Register cards.',
      permissions: ['activeTab', 'tabs', 'scripting', 'storage'],
      host_permissions: ['<all_urls>'],
      action: {
        default_popup: 'popup.html',
        default_title: 'FARZANA Bridge',
      },
      background: {
        service_worker: 'background.js',
      },
      content_scripts: [
        {
          matches: ['http://*/*', 'https://*/*'],
          js: ['content.js'],
          run_at: 'document_idle',
          all_frames: false,
        },
      ],
    },
    null,
    2,
  );
}

const BACKGROUND_JS = `
let ws = null;
let connected = false;
let attachedTabId = null;
let lastUrl = '';
let lastStatus = 'Disconnected';
let captureTimer = null;
let reconnectTimer = null;
let cfg = { serverUrl: '', pairingCode: '' };

async function loadConfig() {
  const stored = await chrome.storage.local.get(['serverUrl', 'pairingCode', 'autoConnect']);
  let defaultServer = '';
  try {
    const res = await fetch(chrome.runtime.getURL('config.json'));
    const json = await res.json();
    defaultServer = json.serverUrl || '';
    if (!stored.pairingCode && json.pairingCode) {
      cfg.pairingCode = json.pairingCode;
    }
  } catch {}
  cfg.serverUrl = stored.serverUrl || defaultServer;
  if (stored.pairingCode) cfg.pairingCode = stored.pairingCode;
  return stored.autoConnect === true;
}

function toWsUrl(base, code) {
  const clean = String(base || '').trim().replace(/\\/+$/, '');
  if (!clean) return '';
  const wsBase = clean.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return wsBase + '/api/browser/bridge-ws?code=' + encodeURIComponent(String(code || '').trim());
}

function sendJson(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

async function getTargetTab() {
  if (attachedTabId !== null) {
    try {
      return await chrome.tabs.get(attachedTabId);
    } catch {
      attachedTabId = null;
    }
  }
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs && tabs[0]) {
    attachedTabId = tabs[0].id;
    return tabs[0];
  }
  return null;
}

async function captureAndSendScreenshot() {
  if (!connected) return;
  const tab = await getTargetTab();
  if (!tab || !tab.id) return;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
      quality: 52,
    });
    if (dataUrl) {
      sendJson({ type: 'screenshot', tabId: tab.id, data: dataUrl });
    }
  } catch {
    // Restricted page (chrome://) or unfocused window — skip silently
  }
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'farzana_ping' });
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    } catch {}
  }
}

async function pushCurrentTabState() {
  if (!connected) return;
  const tab = await getTargetTab();
  if (!tab || !tab.id) return;
  lastUrl = tab.url || '';
  if (!/^https?:\\/\\//i.test(lastUrl)) {
    sendJson({
      type: 'page_state',
      tabId: tab.id,
      url: lastUrl,
      title: tab.title || 'New Tab',
      textExcerpt: '',
      elements: [],
      hasCaptcha: false,
      hasPasswordField: false,
      hasPaymentHint: false,
      hasClosePopupButton: false,
      formIntentHint: 'none',
    });
    return;
  }
  await ensureContentScript(tab.id);
  try {
    const state = await chrome.tabs.sendMessage(tab.id, { type: 'farzana_get_state' });
    if (state && typeof state === 'object') {
      sendJson({ type: 'page_state', tabId: tab.id, ...state });
    }
  } catch {}
}

function startCaptureLoop() {
  if (captureTimer) clearInterval(captureTimer);
  captureTimer = setInterval(() => {
    void pushCurrentTabState();
    void captureAndSendScreenshot();
  }, 1100);
}

function stopCaptureLoop() {
  if (captureTimer) {
    clearInterval(captureTimer);
    captureTimer = null;
  }
}

async function executeRpc(cmd) {
  const tab = await getTargetTab();
  const action = cmd && cmd.action;

  if (action === 'navigate') {
    const raw = String(cmd.url || '').trim();
    const target = /^https?:\\/\\//i.test(raw) ? raw : 'https://' + raw;
    if (tab && tab.id) {
      await chrome.tabs.update(tab.id, { url: target });
    } else {
      const created = await chrome.tabs.create({ url: target });
      attachedTabId = created.id;
    }
    await new Promise((r) => setTimeout(r, 900));
    await pushCurrentTabState();
    await captureAndSendScreenshot();
    const updated = await getTargetTab();
    return {
      ok: true,
      url: updated ? updated.url : target,
      title: updated ? updated.title : target,
      detail: 'Navigated your browser tab',
    };
  }

  if (!tab || !tab.id) {
    return { ok: false, error: 'No active browser tab attached.' };
  }

  if (action === 'back') {
    await chrome.tabs.goBack(tab.id);
    await new Promise((r) => setTimeout(r, 500));
    await pushCurrentTabState();
    await captureAndSendScreenshot();
    const t = await getTargetTab();
    return { ok: true, url: t?.url || '', title: t?.title || '' };
  }
  if (action === 'forward') {
    await chrome.tabs.goForward(tab.id);
    await new Promise((r) => setTimeout(r, 500));
    await pushCurrentTabState();
    await captureAndSendScreenshot();
    const t = await getTargetTab();
    return { ok: true, url: t?.url || '', title: t?.title || '' };
  }
  if (action === 'reload') {
    await chrome.tabs.reload(tab.id);
    await new Promise((r) => setTimeout(r, 700));
    await pushCurrentTabState();
    await captureAndSendScreenshot();
    const t = await getTargetTab();
    return { ok: true, url: t?.url || '', title: t?.title || '' };
  }

  await ensureContentScript(tab.id);
  const res = await chrome.tabs.sendMessage(tab.id, { type: 'farzana_cmd', cmd });
  if (action !== 'get_html' && action !== 'snapshot') {
    await new Promise((r) => setTimeout(r, 250));
    await pushCurrentTabState();
    await captureAndSendScreenshot();
  }
  return res || { ok: false, error: 'No response from active tab.' };
}

async function connectBridge(serverUrl, pairingCode) {
  cfg.serverUrl = String(serverUrl || cfg.serverUrl || '').trim();
  cfg.pairingCode = String(pairingCode || cfg.pairingCode || '').trim();
  await chrome.storage.local.set({
    serverUrl: cfg.serverUrl,
    pairingCode: cfg.pairingCode,
    autoConnect: true,
  });

  if (ws) {
    try { ws.close(); } catch {}
    ws = null;
  }
  const url = toWsUrl(cfg.serverUrl, cfg.pairingCode);
  if (!url) {
    lastStatus = 'Missing Server URL';
    return { ok: false, status: lastStatus };
  }

  lastStatus = 'Connecting...';
  return await new Promise((resolve) => {
    let settled = false;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      lastStatus = 'Invalid URL';
      resolve({ ok: false, status: lastStatus });
      return;
    }
    ws.onopen = async () => {
      connected = true;
      lastStatus = 'Connected to FARZANA';
      const tab = await getTargetTab();
      sendJson({
        type: 'hello',
        browserLabel: 'My Browser',
        userAgent: navigator.userAgent,
        tabId: tab ? tab.id : null,
      });
      startCaptureLoop();
      await pushCurrentTabState();
      await captureAndSendScreenshot();
      if (!settled) { settled = true; resolve({ ok: true, status: lastStatus }); }
    };
    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'rpc' && msg.id) {
          let result;
          try {
            result = await executeRpc(msg.cmd || {});
          } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : 'Action failed' };
          }
          sendJson({ type: 'rpc_result', id: msg.id, result });
        }
      } catch {}
    };
    ws.onclose = () => {
      connected = false;
      stopCaptureLoop();
      lastStatus = 'Disconnected';
      if (!settled) { settled = true; resolve({ ok: false, status: lastStatus }); }
      if (reconnectTimer) clearTimeout(reconnectTimer);
      chrome.storage.local.get(['autoConnect'], (s) => {
        if (s.autoConnect) {
          reconnectTimer = setTimeout(() => { void connectBridge(cfg.serverUrl, cfg.pairingCode); }, 3500);
        }
      });
    };
    ws.onerror = () => {
      lastStatus = 'Connection failed';
    };
  });
}

async function disconnectBridge() {
  await chrome.storage.local.set({ autoConnect: false });
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  stopCaptureLoop();
  connected = false;
  lastStatus = 'Disconnected';
  if (ws) {
    try { ws.close(); } catch {}
    ws = null;
  }
  return { ok: true, status: lastStatus };
}

chrome.tabs.onActivated.addListener((info) => {
  attachedTabId = info.tabId;
  if (connected) {
    void pushCurrentTabState();
    void captureAndSendScreenshot();
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (connected && tabId === attachedTabId && (changeInfo.status === 'complete' || changeInfo.url)) {
    void pushCurrentTabState();
    void captureAndSendScreenshot();
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'farzana_content_event' && connected) {
    if (sender.tab && sender.tab.id === attachedTabId && msg.state) {
      sendJson({ type: 'page_state', tabId: sender.tab.id, ...msg.state });
      void captureAndSendScreenshot();
    }
    return false;
  }
  if (msg.type === 'popup_status') {
    void loadConfig().then(() => {
      sendResponse({
        connected,
        status: lastStatus,
        serverUrl: cfg.serverUrl,
        pairingCode: cfg.pairingCode,
        attachedTabId,
        lastUrl,
      });
    });
    return true;
  }
  if (msg.type === 'popup_connect') {
    void connectBridge(msg.serverUrl, msg.pairingCode).then(sendResponse);
    return true;
  }
  if (msg.type === 'popup_disconnect') {
    void disconnectBridge().then(sendResponse);
    return true;
  }
  if (msg.type === 'popup_attach_tab') {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(async (tabs) => {
      if (tabs[0]) {
        attachedTabId = tabs[0].id;
        await pushCurrentTabState();
        await captureAndSendScreenshot();
        sendResponse({ ok: true, url: tabs[0].url || '' });
      } else {
        sendResponse({ ok: false });
      }
    });
    return true;
  }
  return false;
});

void loadConfig().then((auto) => {
  if (auto && cfg.serverUrl && cfg.pairingCode) {
    void connectBridge(cfg.serverUrl, cfg.pairingCode);
  }
});
`;

const CONTENT_JS = `
(() => {
  if (window.__FARZANA_BRIDGE_LOADED__) return;
  window.__FARZANA_BRIDGE_LOADED__ = true;

  let elMap = new Map();
  let lastPushMs = 0;

  function showCursorRipple(xPx, yPx, label) {
    try {
      let cur = document.getElementById('__farzana_ai_cursor__');
      if (!cur) {
        cur = document.createElement('div');
        cur.id = '__farzana_ai_cursor__';
        cur.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;transition:left 160ms ease,top 160ms ease;left:50%;top:50%;';
        cur.innerHTML = '<div style="width:18px;height:18px;border-radius:9999px;background:rgba(255,30,66,0.92);border:2px solid #fff;box-shadow:0 0 18px rgba(255,30,66,0.95);transform:translate(-50%,-50%);"></div>';
        document.documentElement.appendChild(cur);
      }
      cur.style.left = xPx + 'px';
      cur.style.top = yPx + 'px';
      const ripple = document.createElement('div');
      ripple.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;left:' + xPx + 'px;top:' + yPx + 'px;width:44px;height:44px;border-radius:9999px;border:2px solid #ff2a4d;background:rgba(255,30,66,0.22);transform:translate(-50%,-50%) scale(0.4);transition:all 420ms ease;opacity:1;';
      document.documentElement.appendChild(ripple);
      requestAnimationFrame(() => {
        ripple.style.transform = 'translate(-50%,-50%) scale(1.25)';
        ripple.style.opacity = '0';
      });
      setTimeout(() => { ripple.remove(); }, 460);
    } catch {}
  }

  function isVisible(el) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 2 && rect.height > 2;
  }

  function getLabel(el) {
    const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
    const ph = el.getAttribute('placeholder') || '';
    const nm = el.getAttribute('name') || el.id || '';
    let assocLabel = '';
    if (el.id) {
      try {
        const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (lbl) assocLabel = (lbl.textContent || '').trim();
      } catch {}
    }
    if (!assocLabel && el.closest('label')) {
      assocLabel = (el.closest('label').textContent || '').trim();
    }
    const text = (el.innerText || el.value || '').trim().replace(/\\s+/g, ' ');
    return (aria || assocLabel || ph || text || nm || '').slice(0, 110);
  }

  function scanState() {
    elMap = new Map();
    const selector = 'input, textarea, select, button, a[href], [role="button"], [role="textbox"], [role="searchbox"], [role="checkbox"], [role="switch"]';
    const rawEls = Array.from(document.querySelectorAll(selector)).filter(isVisible);
    const items = [];
    let hasPassword = false;
    let hasOtp = false;
    let hasClosePopup = false;
    let passwordCount = 0;

    for (const el of rawEls) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > window.innerHeight + 600) continue;
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'input' && type === 'hidden') continue;
      const role = (el.getAttribute('role') || '').toLowerCase();
      const label = getLabel(el);
      const isClose = /^[×✕✖x]$/i.test(label.trim()) || /\\b(close|dismiss|skip|not now|no thanks)\\b/i.test(label);
      if (isClose && (tag === 'button' || role === 'button')) hasClosePopup = true;
      if (tag === 'input' && type === 'password') {
        hasPassword = true;
        passwordCount += 1;
      }
      if (/\\b(otp|verification\\s*code|2fa|security\\s*code|passcode|one[- ]time)\\b/i.test(label + ' ' + (el.getAttribute('name') || ''))) {
        hasOtp = true;
      }
      items.push({
        el,
        priority: isClose ? 0 : type === 'password' ? 1 : tag === 'input' ? 2 : 3,
        tag,
        type,
        role,
        label,
        value: type === 'password' ? '' : String(el.value || '').slice(0, 100),
        checked: (type === 'checkbox' || type === 'radio') ? Boolean(el.checked) : undefined,
        href: el.getAttribute('href') || undefined,
        x: Math.max(0.02, Math.min(0.98, (rect.left + rect.width / 2) / Math.max(1, window.innerWidth))),
        y: Math.max(0.02, Math.min(0.98, (rect.top + rect.height / 2) / Math.max(1, window.innerHeight))),
      });
    }

    items.sort((a, b) => a.priority - b.priority);
    const elements = items.slice(0, 100).map((item, idx) => {
      const id = idx + 1;
      elMap.set(id, item.el);
      return {
        id,
        tag: item.tag,
        type: item.type,
        role: item.role,
        label: item.label,
        value: item.value,
        checked: item.checked,
        href: item.href,
        x: item.x,
        y: item.y,
      };
    });

    const bodyText = ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').trim();
    const lowerUrl = (location.href || '').toLowerCase();
    const lowerText = bodyText.slice(0, 1800).toLowerCase();
    const hasCaptcha = /recaptcha|hcaptcha|cf-turnstile|verify you are human/i.test(document.documentElement.innerHTML.slice(0, 30000));
    const hasPaymentHint = /\\b(checkout|credit card|card number|cvv|pay now|place order)\\b/i.test(lowerText);
    const isRegister = passwordCount >= 2 || /\\b(register|sign[- ]?up|create account|join now)\\b/i.test(lowerUrl + ' ' + document.title.toLowerCase());
    const formIntentHint = hasOtp && !hasPassword ? 'otp' : isRegister && (hasPassword || /email|phone|user/i.test(lowerText)) ? 'register' : (hasPassword || /\\b(login|sign[- ]?in|log[- ]?in)\\b/i.test(lowerUrl)) ? 'login' : 'none';

    return {
      url: location.href,
      title: document.title || 'Untitled',
      textExcerpt: bodyText.slice(0, 2200),
      elements,
      hasCaptcha,
      hasPasswordField: hasPassword,
      hasPaymentHint,
      hasClosePopupButton: hasClosePopup,
      formIntentHint,
    };
  }

  function setNativeValue(el, value) {
    try {
      const proto = el.tagName.toLowerCase() === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) {
        desc.set.call(el, value);
      } else {
        el.value = value;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } catch {
      el.value = value;
    }
  }

  function redactHtml(raw) {
    return String(raw || '')
      .replace(/(<input[^>]*type=["']password["'][^>]*value=["'])[^"']*(["'])/gi, '$1[REDACTED]$2')
      .replace(/(<input[^>]*name=["'][^"']*(?:token|csrf|secret|password|apikey|api_key)[^"']*["'][^>]*value=["'])[^"']*(["'])/gi, '$1[REDACTED]$2');
  }

  function readHtml(mode) {
    let raw = '';
    if (mode === 'head') raw = document.head ? document.head.outerHTML : '';
    else if (mode === 'forms') raw = Array.from(document.querySelectorAll('form')).map((f) => f.outerHTML).join('\\n<!-- form -->\\n');
    else if (mode === 'links') raw = Array.from(document.querySelectorAll('a[href]')).slice(0, 80).map((a) => a.outerHTML).join('\\n');
    else if (mode === 'scripts') raw = Array.from(document.querySelectorAll('script')).slice(0, 30).map((s) => s.outerHTML.slice(0, 600)).join('\\n');
    else if (mode === 'main') raw = (document.querySelector('main, article, [role="main"]') || document.body).outerHTML;
    else raw = document.documentElement.outerHTML;
    const clean = redactHtml(raw);
    const maxLen = 16000;
    return {
      url: location.href,
      title: document.title || '',
      mode: mode || 'full',
      totalLength: clean.length,
      truncated: clean.length > maxLen,
      browserVersion: 'My Browser (Live)',
      html: clean.slice(0, maxLen),
    };
  }

  async function handleCommand(cmd) {
    const action = cmd && cmd.action;
    if (action === 'snapshot') return { ok: true, snapshot: scanState() };
    if (action === 'get_html') return { ok: true, htmlInfo: readHtml(cmd.mode || 'full') };

    if (action === 'scroll') {
      const dir = cmd.direction || 'down';
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      else window.scrollBy({ top: dir === 'up' ? -480 : 480, behavior: 'smooth' });
      return { ok: true, url: location.href, title: document.title };
    }

    if (action === 'press_enter') {
      const act = document.activeElement || document.body;
      act.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      act.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      if (act && act.form && typeof act.form.requestSubmit === 'function') {
        act.form.requestSubmit();
      }
      return { ok: true, url: location.href, title: document.title };
    }

    if (action === 'fill_form_and_submit') {
      const entries = Array.isArray(cmd.entries) ? cmd.entries : [];
      let filledCount = 0;
      let lastInput = null;
      for (const item of entries) {
        const el = elMap.get(item.elementId);
        if (!el) continue;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        showCursorRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'Input');
        el.focus();
        setNativeValue(el, String(item.value || ''));
        filledCount += 1;
        lastInput = el;
      }
      let submitted = false;
      if (cmd.submitElementId && elMap.get(cmd.submitElementId)) {
        const btn = elMap.get(cmd.submitElementId);
        btn.scrollIntoView({ block: 'center', behavior: 'instant' });
        const rect = btn.getBoundingClientRect();
        showCursorRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, 'Submit');
        btn.click();
        submitted = true;
      } else if (lastInput && lastInput.form) {
        if (typeof lastInput.form.requestSubmit === 'function') {
          lastInput.form.requestSubmit();
        } else {
          lastInput.form.submit();
        }
        submitted = true;
      } else if (lastInput) {
        lastInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        submitted = true;
      }
      return { ok: filledCount > 0, filledCount, submitted, url: location.href, title: document.title };
    }

    const el = elMap.get(cmd.elementId);
    if (!el) {
      scanState();
    }
    const target = elMap.get(cmd.elementId);
    if (!target) return { ok: false, error: 'Element #' + cmd.elementId + ' not found on page.' };

    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = target.getBoundingClientRect();
    showCursorRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, action);

    if (action === 'click' || action === 'toggle') {
      target.click();
      return { ok: true, detail: getLabel(target), url: location.href, title: document.title };
    }
    if (action === 'clear_text') {
      target.focus();
      setNativeValue(target, '');
      return { ok: true, detail: getLabel(target), url: location.href, title: document.title };
    }
    if (action === 'type') {
      target.focus();
      setNativeValue(target, String(cmd.text || ''));
      if (cmd.pressEnter) {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        if (target.form && typeof target.form.requestSubmit === 'function') target.form.requestSubmit();
      }
      return { ok: true, detail: getLabel(target), url: location.href, title: document.title };
    }
    if (action === 'select') {
      setNativeValue(target, String(cmd.text || ''));
      return { ok: true, detail: getLabel(target), url: location.href, title: document.title };
    }
    if (action === 'get_center') {
      return {
        ok: true,
        center: {
          x: Math.max(0.03, Math.min(0.97, (rect.left + rect.width / 2) / Math.max(1, window.innerWidth))),
          y: Math.max(0.03, Math.min(0.97, (rect.top + rect.height / 2) / Math.max(1, window.innerHeight))),
        },
      };
    }
    return { ok: false, error: 'Unsupported command: ' + action };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'farzana_ping') {
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'farzana_get_state') {
      sendResponse(scanState());
      return false;
    }
    if (msg.type === 'farzana_cmd') {
      void handleCommand(msg.cmd || {}).then(sendResponse);
      return true;
    }
    return false;
  });

  // Notify FARZANA immediately whenever DOM inputs/forms or URL change in the user's real tab
  const observer = new MutationObserver(() => {
    const now = Date.now();
    if (now - lastPushMs < 900) return;
    lastPushMs = now;
    try {
      chrome.runtime.sendMessage({ type: 'farzana_content_event', state: scanState() });
    } catch {}
  });
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
`;

const POPUP_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { width: 280px; margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; background: #0f0507; color: #fff; }
    h1 { font-size: 14px; margin: 0 0 8px; color: #fda4af; }
    label { display: block; font-size: 11px; color: #fecdd3; margin: 8px 0 4px; }
    input { width: 100%; box-sizing: border-box; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(251,113,133,0.4); background: #1c080c; color: #fff; font-size: 12px; }
    .row { display: flex; gap: 6px; margin-top: 10px; }
    button { flex: 1; padding: 8px 10px; border-radius: 8px; border: none; font-size: 12px; font-weight: 600; cursor: pointer; }
    .primary { background: linear-gradient(135deg, #e11d48, #9f1239); color: #fff; }
    .secondary { background: rgba(255,255,255,0.1); color: #ffe4e6; border: 1px solid rgba(255,255,255,0.15); }
    .status { font-size: 11px; padding: 6px 8px; border-radius: 8px; background: rgba(255,255,255,0.06); margin-bottom: 8px; }
    .ok { color: #6ee7b7; }
  </style>
</head>
<body>
  <h1>FARZANA Browser Bridge</h1>
  <div id="status" class="status">Checking...</div>
  <label for="serverUrl">App Server URL</label>
  <input id="serverUrl" type="url" placeholder="https://..." />
  <label for="pairingCode">6-Digit Pairing Code</label>
  <input id="pairingCode" type="text" placeholder="123456" maxlength="10" />
  <div class="row">
    <button id="connectBtn" class="primary">Connect</button>
    <button id="attachBtn" class="secondary">Attach Tab</button>
  </div>
  <div class="row">
    <button id="disconnectBtn" class="secondary">Disconnect</button>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `
const statusEl = document.getElementById('status');
const serverEl = document.getElementById('serverUrl');
const codeEl = document.getElementById('pairingCode');
const connectBtn = document.getElementById('connectBtn');
const attachBtn = document.getElementById('attachBtn');
const disconnectBtn = document.getElementById('disconnectBtn');

function render(s) {
  statusEl.textContent = s.connected ? 'Live: ' + (s.lastUrl || 'Attached') : (s.status || 'Disconnected');
  statusEl.className = s.connected ? 'status ok' : 'status';
  if (s.serverUrl && !serverEl.value) serverEl.value = s.serverUrl;
  if (s.pairingCode && !codeEl.value) codeEl.value = s.pairingCode;
}

chrome.runtime.sendMessage({ type: 'popup_status' }, (res) => {
  if (res) render(res);
});

connectBtn.addEventListener('click', () => {
  statusEl.textContent = 'Connecting...';
  chrome.runtime.sendMessage(
    { type: 'popup_connect', serverUrl: serverEl.value.trim(), pairingCode: codeEl.value.trim() },
    (res) => render(res || { status: 'Failed' }),
  );
});

attachBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'popup_attach_tab' }, (res) => {
    if (res && res.ok) statusEl.textContent = 'Attached: ' + (res.url || 'Active tab');
  });
});

disconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'popup_disconnect' }, (res) => render(res || { status: 'Disconnected' }));
});
`;

export function buildCompanionExtensionZip(serverOrigin: string, pairingCode: string): Buffer {
  const configJson = JSON.stringify(
    {
      serverUrl: serverOrigin,
      pairingCode,
    },
    null,
    2,
  );

  return buildZipArchive([
    { name: 'manifest.json', content: buildManifestJson() },
    { name: 'config.json', content: configJson },
    { name: 'background.js', content: BACKGROUND_JS },
    { name: 'content.js', content: CONTENT_JS },
    { name: 'popup.html', content: POPUP_HTML },
    { name: 'popup.js', content: POPUP_JS },
  ]);
}
