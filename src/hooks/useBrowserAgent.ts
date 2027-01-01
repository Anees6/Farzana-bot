import { useCallback, useEffect, useRef, useState } from 'react';
import type { BrowserAgentStateSnapshot } from '../types.ts';

const INITIAL_STATE: BrowserAgentStateSnapshot = {
  browserActive: false,
  browserMode: 'in_app_browser',
  controlMode: 'idle',
  canUserInteract: true,
  isPaused: false,
  userInteractionReason: null,
  bridgeConnected: false,
  pairingCode: '',
  browserLabel: 'In-App Browser',
  browserVersion: 'Chromium 155 (2026)',
  isRunning: false,
  goal: null,
  phase: 'idle',
  statusLabel: 'തയ്യാറാണ്',
  detail: '',
  progress: 0,
  stepCount: 0,
  maxSteps: 30,
  url: 'about:blank',
  title: 'My Browser',
  screenshot: null,
  cursor: null,
  tabs: [],
  steps: [],
  screenshots: [],
  pendingApproval: null,
  pendingInputRequest: null,
  pendingClarification: null,
  collectedFindings: [],
  taskCompletedResult: null,
  lastSummary: null,
  downloads: [],
};

const AUTO_HIDE_AFTER_TASK_MS = 2 * 60 * 1000;

export function useBrowserAgent() {
  const [state, setState] = useState<BrowserAgentStateSnapshot>(INITIAL_STATE);
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const prevIsRunningRef = useRef(false);
  const mountedRef = useRef(true);

  const clearAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearAutoHideTimer();
    autoHideTimerRef.current = window.setTimeout(() => {
      autoHideTimerRef.current = null;
      if (!mountedRef.current) return;
      setIsBrowserOpen(false);
      setIsExpanded(false);
    }, AUTO_HIDE_AFTER_TASK_MS);
  }, [clearAutoHideTimer]);

  const connectWs = useCallback(() => {
    if (!mountedRef.current) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/browser/ws`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          state?: BrowserAgentStateSnapshot;
          message?: string;
        };
        if (msg.type === 'state' && msg.state) {
          const next = msg.state;
          const wasRunning = prevIsRunningRef.current;
          prevIsRunningRef.current = next.isRunning;
          setState(next);
          setWsError(null);

          const needsAttention = Boolean(
            next.pendingApproval ||
              next.pendingInputRequest ||
              next.pendingClarification ||
              next.userInteractionReason === 'captcha',
          );

          // Automatically open full-screen when a new task starts or user input/approval/CAPTCHA is needed
          if ((!wasRunning && next.isRunning) || needsAttention) {
            clearAutoHideTimer();
            setIsBrowserOpen(true);
            setIsExpanded(true);
          } else if (wasRunning && !next.isRunning) {
            // Task just completed/stopped -> automatically hide browser window after 2 minutes
            scheduleAutoHide();
          }
        } else if (msg.type === 'error' && msg.message) {
          setWsError(msg.message);
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (mountedRef.current) {
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          connectWs();
        }, 2500);
      }
    };

    ws.onerror = () => {
      // reconnect handled by onclose
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    connectWs();
    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      clearAutoHideTimer();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [clearAutoHideTimer, connectWs]);

  const sendCommand = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const stopTask = useCallback(() => {
    if (!sendCommand({ type: 'stop' })) {
      void fetch('/api/browser/stop', { method: 'POST' });
    }
  }, [sendCommand]);

  const takeControl = useCallback(() => {
    if (!sendCommand({ type: 'take_control' })) {
      void fetch('/api/browser/take-control', { method: 'POST' });
    }
  }, [sendCommand]);

  const resumeControl = useCallback(() => {
    if (!sendCommand({ type: 'resume' })) {
      void fetch('/api/browser/resume', { method: 'POST' });
    }
  }, [sendCommand]);

  const submitClarification = useCallback(
    (answer: string | null) => {
      if (!sendCommand({ type: 'clarification', answer })) {
        void fetch('/api/browser/clarification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer }),
        });
      }
    },
    [sendCommand],
  );

  const respondApproval = useCallback(
    (approved: boolean) => {
      if (!sendCommand({ type: 'approval', approved })) {
        void fetch('/api/browser/approval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approved }),
        });
      }
    },
    [sendCommand],
  );

  const submitUserInput = useCallback(
    (values: Record<string, string> | null) => {
      if (!sendCommand({ type: 'submit_input', values })) {
        void fetch('/api/browser/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values }),
        });
      }
    },
    [sendCommand],
  );

  const navigateToUrl = useCallback(
    async (rawUrl: string) => {
      const clean = rawUrl.trim();
      if (!clean) return;
      try {
        const res = await fetch('/api/browser/navigate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: clean }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          setWsError(json.error || 'Could not open website.');
        } else {
          setWsError(null);
        }
      } catch {
        setWsError('Network error while opening website.');
      }
    },
    [],
  );

  const clickViewport = useCallback(
    async (x: number, y: number) => {
      try {
        const res = await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'click', x, y }),
        });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            focusedInput?: boolean;
            inputType?: string;
            inputLabel?: string;
          };
        }
      } catch {
        // ignore transient error
      }
      return null;
    },
    [],
  );

  const scrollViewport = useCallback((deltaY: number) => {
    sendCommand({ type: 'user_scroll', deltaY });
  }, [sendCommand]);

  const typeInViewport = useCallback(
    async (text: string, pressEnter: boolean) => {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'text', text, pressEnter }),
        });
      } catch {
        // ignore
      }
    },
    [],
  );

  const pressKeyInViewport = useCallback(async (key: string) => {
    if (!sendCommand({ type: 'user_key', key })) {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'key', key }),
        });
      } catch {
        // ignore
      }
    }
  }, [sendCommand]);

  const goBack = useCallback(async () => {
    if (!sendCommand({ type: 'user_back' })) {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'back' }),
        });
      } catch {
        // ignore
      }
    }
  }, [sendCommand]);

  const goForward = useCallback(async () => {
    if (!sendCommand({ type: 'user_forward' })) {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'forward' }),
        });
      } catch {
        // ignore
      }
    }
  }, [sendCommand]);

  const reloadPage = useCallback(async () => {
    if (!sendCommand({ type: 'user_reload' })) {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'reload' }),
        });
      } catch {
        // ignore
      }
    }
  }, [sendCommand]);

  const goHome = useCallback(async () => {
    if (!sendCommand({ type: 'user_home' })) {
      try {
        await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'home' }),
        });
      } catch {
        // ignore
      }
    }
  }, [sendCommand]);

  const rotatePairingCode = useCallback(async () => {
    try {
      await fetch('/api/browser/bridge-rotate', { method: 'POST' });
    } catch {
      // ignore
    }
  }, []);

  const disconnectMyBrowser = useCallback(async () => {
    try {
      await fetch('/api/browser/bridge-disconnect', { method: 'POST' });
    } catch {
      // ignore
    }
  }, []);

  const openBrowser = useCallback(() => {
    clearAutoHideTimer();
    setIsBrowserOpen(true);
    sendCommand({ type: 'screenshot' });
  }, [clearAutoHideTimer, sendCommand]);

  const openBrowserFullScreen = useCallback(() => {
    clearAutoHideTimer();
    setIsBrowserOpen(true);
    setIsExpanded(true);
    sendCommand({ type: 'screenshot' });
  }, [clearAutoHideTimer, sendCommand]);

  const closeBrowser = useCallback(() => {
    clearAutoHideTimer();
    setIsBrowserOpen(false);
    setIsExpanded(false);
  }, [clearAutoHideTimer]);

  const toggleExpanded = useCallback(() => {
    setIsExpanded((prev) => !prev);
  }, []);

  return {
    state,
    isBrowserOpen,
    isExpanded,
    wsError,
    setWsError,
    openBrowser,
    openBrowserFullScreen,
    closeBrowser,
    hideBrowser: closeBrowser,
    toggleExpanded,
    stopTask,
    takeControl,
    resumeControl,
    submitClarification,
    respondApproval,
    submitUserInput,
    navigateToUrl,
    clickViewport,
    scrollViewport,
    typeInViewport,
    pressKeyInViewport,
    goBack,
    goForward,
    reloadPage,
    goHome,
    rotatePairingCode,
    disconnectMyBrowser,
  };
}
