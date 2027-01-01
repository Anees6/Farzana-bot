import { useMemo } from 'react';
import { LogOut, MicOff, User } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { buildScopedHeaderCss, sanitizeHeaderGraphicUrl } from '../lib/header-css.ts';
import type { IndianFestival } from '../lib/indian-festivals.ts';
import { FestivalGraphics } from './FestivalGraphics.tsx';

interface MobileHeaderProps {
  firebaseUser: FirebaseUser | null;
  liveVoiceLocked?: boolean;
  isMuted?: boolean;
  profileDrawerOpen?: boolean;
  headerCustomCss?: string | null;
  headerGraphicUrl?: string | null;
  activeFestival?: IndianFestival | null;
  scopeId?: string;
  previewMode?: boolean;
  onOpenUserSheet: () => void;
  onSignOut?: () => void;
}

export function MobileHeader({
  firebaseUser,
  liveVoiceLocked = false,
  isMuted = false,
  profileDrawerOpen = false,
  headerCustomCss = null,
  headerGraphicUrl = null,
  activeFestival = null,
  scopeId = 'app-main-header',
  previewMode = false,
  onOpenUserSheet,
  onSignOut,
}: MobileHeaderProps) {
  const userInitial =
    firebaseUser?.displayName?.trim().charAt(0).toUpperCase() ||
    firebaseUser?.email?.trim().charAt(0).toUpperCase() ||
    'U';

  const safeGraphicUrl = useMemo(() => {
    try {
      return sanitizeHeaderGraphicUrl(headerGraphicUrl);
    } catch {
      return null;
    }
  }, [headerGraphicUrl]);

  const scopedCss = useMemo(
    () => buildScopedHeaderCss(headerCustomCss, scopeId),
    [headerCustomCss, scopeId],
  );

  const hasGraphic = Boolean(safeGraphicUrl);

  return (
    <>
      {scopedCss ? <style data-header-custom-css={scopeId}>{scopedCss}</style> : null}
      <header
        id={scopeId}
        className={`app-header relative z-50 flex h-12 shrink-0 items-center justify-between px-3.5 overflow-hidden transition-colors duration-300 ${
          hasGraphic ? 'has-header-graphic' : ''
        } ${
          profileDrawerOpen
            ? 'bg-[rgba(28,6,13,0.96)] border-b border-transparent'
            : ''
        }`}
      >
        {/* Animated graphics photo layer — ONLY rendered when Admin uploads/sets a graphic photo */}
        {safeGraphicUrl && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden -z-10">
            <img
              src={safeGraphicUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="header-graphic-animated h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/20 to-black/45" />
            <div className="header-graphic-sheen absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          </div>
        )}

        {/* Automatic Indian Special-Day animated header graphics (strictly IST; clears after 11:59 PM IST) */}
        {!previewMode && <FestivalGraphics festival={activeFestival} slot="header" />}

        {/* Left side intentionally clean (no 3-line menu, no Admin shield) */}
        <div className="relative z-10 flex items-center gap-1.5">
          {isMuted && !previewMode && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/25 border border-rose-400/40 px-2 py-0.5 text-[10px] font-medium text-rose-200">
              <MicOff className="h-2.5 w-2.5" />
              Muted
            </span>
          )}
        </div>

        {/* Center: Bold 3D extruded uppercase FARSANA brand title */}
        <div
          aria-label="FARSANA"
          className="pointer-events-none select-none absolute left-1/2 -translate-x-1/2 z-10 flex items-center justify-center"
        >
          <span className="farsana-header-3d text-[19px] leading-none whitespace-nowrap">
            FARSANA
          </span>
        </div>

        {/* Right: Avatar only (opens compact left-docked profile drawer including Sign in & Admin Login) */}
        <div className="relative z-10 flex items-center gap-1.5">
          {firebaseUser && liveVoiceLocked && onSignOut && (
            <button
              type="button"
              onClick={previewMode ? undefined : onSignOut}
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.1] border border-white/25 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3 w-3" />
              Sign out
            </button>
          )}
          <button
            type="button"
            onClick={
              previewMode
                ? undefined
                : liveVoiceLocked && onSignOut
                  ? onSignOut
                  : onOpenUserSheet
            }
            aria-label={
              liveVoiceLocked
                ? 'Sign out'
                : firebaseUser
                  ? 'Open profile drawer'
                  : 'Open profile and sign in'
            }
            className={`theme-custom-menu-btn relative h-8 w-8 rounded-full overflow-hidden ring-2 transition-all cursor-pointer avatar-ruby-3d flex items-center justify-center bg-gradient-to-br from-rose-600 to-red-950 text-xs font-semibold text-white shrink-0 ${
              profileDrawerOpen
                ? 'ring-rose-300 scale-95'
                : 'ring-rose-500/65 hover:ring-rose-400'
            }`}
          >
            {firebaseUser?.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : firebaseUser ? (
              <span>{userInitial}</span>
            ) : (
              <User className="h-4 w-4 text-rose-100" />
            )}
          </button>
        </div>
      </header>
    </>
  );
}
