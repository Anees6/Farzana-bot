import { useState } from 'react';
import { Loader2, ShieldOff } from 'lucide-react';
import { signInWithFacebook } from '../lib/firebase.ts';

function SparklingRedLoginButton({
  onClick,
  disabled,
  icon,
  label,
  delayOffset = 0,
}: {
  onClick: () => void;
  disabled?: boolean;
  icon: React.ReactNode;
  label: string;
  delayOffset?: number;
}) {
  return (
    <div className="relative py-0.5">
      <span aria-hidden="true" className="google-signin-aura" />
      <span
        aria-hidden="true"
        className="google-spark -top-0.5 left-4 h-1.5 w-1.5"
        style={{ animationDelay: `${delayOffset}s` }}
      />
      <span
        aria-hidden="true"
        className="google-spark google-spark-dark top-1/2 -left-1 h-2 w-2"
        style={{ animationDelay: `${delayOffset + 0.45}s` }}
      />
      <span
        aria-hidden="true"
        className="google-spark -bottom-0.5 left-12 h-1.5 w-1.5"
        style={{ animationDelay: `${delayOffset + 0.9}s` }}
      />
      <span
        aria-hidden="true"
        className="google-spark -top-1 right-10 h-2 w-2"
        style={{ animationDelay: `${delayOffset + 0.3}s` }}
      />
      <span
        aria-hidden="true"
        className="google-spark google-spark-dark top-1/3 -right-1 h-1.5 w-1.5"
        style={{ animationDelay: `${delayOffset + 1.15}s` }}
      />
      <span
        aria-hidden="true"
        className="google-spark -bottom-0.5 right-6 h-1.5 w-1.5"
        style={{ animationDelay: `${delayOffset + 0.65}s` }}
      />
      <div className="google-signin-ring">
        <button
          type="button"
          disabled={disabled}
          onClick={onClick}
          className="google-signin-white-btn group relative flex w-full items-center justify-center gap-2.5 overflow-hidden rounded-[13px] py-2.5 px-3 text-xs font-bold tracking-wide text-white transition-transform active:scale-[0.985] cursor-pointer disabled:opacity-70"
        >
          <span aria-hidden="true" className="google-signin-inner-sweep" />
          <span
            aria-hidden="true"
            className="google-spark top-1 left-2.5 h-1.5 w-1.5"
            style={{ animationDelay: `${delayOffset + 0.15}s` }}
          />
          <span
            aria-hidden="true"
            className="google-spark bottom-1.5 left-1/3 h-1 w-1"
            style={{ animationDelay: `${delayOffset + 0.55}s` }}
          />
          <span
            aria-hidden="true"
            className="google-spark top-1.5 right-1/4 h-1 w-1"
            style={{ animationDelay: `${delayOffset + 0.95}s` }}
          />
          <span
            aria-hidden="true"
            className="google-spark google-spark-dark bottom-1 right-3 h-1.5 w-1.5"
            style={{ animationDelay: `${delayOffset + 0.75}s` }}
          />
          <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.28)]">
            {icon}
          </span>
          <span className="relative z-10 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            {label}
          </span>
        </button>
      </div>
    </div>
  );
}

interface SocialLoginSectionProps {
  googleLoginEnabled?: boolean;
  facebookLoginEnabled?: boolean;
  onGoogleSignIn: () => void;
  onAuthSuccess: (label?: string | null) => void;
  onError: (msg: string | null) => void;
  onSuccess: (msg: string | null) => void;
}

export function SocialLoginSection({
  googleLoginEnabled = true,
  facebookLoginEnabled = true,
  onGoogleSignIn,
  onAuthSuccess,
  onError,
  onSuccess,
}: SocialLoginSectionProps) {
  const [fbBusy, setFbBusy] = useState(false);

  const handleFacebookClick = async () => {
    if (!facebookLoginEnabled) return;
    setFbBusy(true);
    onError(null);
    onSuccess(null);
    try {
      const cred = await signInWithFacebook();
      onAuthSuccess(cred.user.displayName || cred.user.email?.split('@')[0] || 'Facebook User');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        onError('Facebook ലോഗിൻ റദ്ദാക്കി.');
      } else if (code === 'auth/operation-not-allowed') {
        onError(
          'Facebook Login Firebase Console-ൽ enable ചെയ്തിട്ടില്ല (Authentication → Sign-in method → Facebook).',
        );
      } else if (code === 'auth/account-exists-with-different-credential') {
        onError('ഈ ഇമെയിൽ മറ്റൊരു ലോഗിൻ രീതിയുമായി ബന്ധിപ്പിച്ചിരിക്കുന്നു. Google വഴി ലോഗിൻ ചെയ്യുക.');
      } else {
        onError('Facebook ലോഗിൻ പരാജയപ്പെട്ടു. വീണ്ടും ശ്രമിക്കുക.');
      }
    } finally {
      setFbBusy(false);
    }
  };

  const hasAnyLogin = googleLoginEnabled || facebookLoginEnabled;

  if (!hasAnyLogin) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-black/50 p-3.5 text-center space-y-1.5">
        <ShieldOff className="h-5 w-5 text-rose-300 mx-auto" />
        <p className="text-xs font-semibold text-white">ലോഗിൻ താൽക്കാലികമായി ഓഫ് ചെയ്തിരിക്കുകയാണ്</p>
        <p className="text-[10.5px] text-rose-200/70 leading-relaxed">
          അഡ്മിൻ വീണ്ടും ഓൺ ആക്കുന്നത് വരെ പുതിയ ലോഗിൻ ലഭ്യമല്ല.
        </p>
      </div>
    );
  }

  const introLabel =
    googleLoginEnabled && facebookLoginEnabled
      ? 'Sign in with Google or Facebook to access your account and settings.'
      : googleLoginEnabled
        ? 'Sign in with Google to access your account and settings.'
        : 'Sign in with Facebook to access your account and settings.';

  return (
    <div className="space-y-3 py-1">
      <p className="text-[11px] text-rose-100/80 leading-relaxed">{introLabel}</p>

      {googleLoginEnabled && (
        <SparklingRedLoginButton
          onClick={onGoogleSignIn}
          delayOffset={0}
          label="Sign in with Google"
          icon={
            <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          }
        />
      )}

      {facebookLoginEnabled && (
        <SparklingRedLoginButton
          onClick={() => void handleFacebookClick()}
          disabled={fbBusy}
          delayOffset={0.38}
          label={fbBusy ? 'Connecting Facebook...' : 'Sign in with Facebook'}
          icon={
            fbBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1877F2]" />
            ) : (
              <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24">
                <path
                  fill="#1877F2"
                  d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.93-1.956 1.886v2.267h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"
                />
              </svg>
            )
          }
        />
      )}
    </div>
  );
}
