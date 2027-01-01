import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Case A Quota Defense (Tier 1): surface Google Maps Platform quota/auth exhaustion events
// so the UI can show a single concise amber banner without fabricating data.
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const joined = args.map((a) => (typeof a === 'string' ? a : '')).join(' ');
  if (/OverQuotaMapError|QuotaExceededError|REQUEST_DENIED|OVER_QUERY_LIMIT/i.test(joined)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);
