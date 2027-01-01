import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export type AccordionAccent = 'rose' | 'emerald' | 'sky' | 'amber' | 'violet';

interface AdminAccordionCardProps {
  title: string;
  badge?: ReactNode;
  icon?: ReactNode;
  headerRight?: ReactNode;
  accent?: AccordionAccent;
  defaultOpen?: boolean;
  /** Optional controlled open state (e.g. auto-open when editing an item). */
  open?: boolean;
  onToggle?: (next: boolean) => void;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const ACCENT_ICON_MAP: Record<AccordionAccent, string> = {
  rose: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
  emerald: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  sky: 'border-sky-400/30 bg-sky-500/15 text-sky-300',
  amber: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  violet: 'border-violet-400/30 bg-violet-500/15 text-violet-300',
};

const ACCENT_OPEN_BORDER_MAP: Record<AccordionAccent, string> = {
  rose: 'border-rose-400/50 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_20px_-8px_rgba(255,30,66,0.35)]',
  emerald:
    'border-emerald-400/45 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_20px_-8px_rgba(16,185,129,0.3)]',
  sky: 'border-sky-400/45 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_20px_-8px_rgba(14,165,233,0.3)]',
  amber:
    'border-amber-400/45 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_20px_-8px_rgba(245,158,11,0.3)]',
  violet:
    'border-violet-400/45 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_20px_-8px_rgba(139,92,246,0.3)]',
};

const ACCENT_TITLE_OPEN_MAP: Record<AccordionAccent, string> = {
  rose: 'text-rose-100',
  emerald: 'text-emerald-100',
  sky: 'text-sky-100',
  amber: 'text-amber-100',
  violet: 'text-violet-100',
};

/**
 * Compact dark-ruby glassmorphic accordion box used across Admin Panel sections.
 * Displays only the highlighted option title and optional compact summary chip when collapsed,
 * then smoothly expands its content panel underneath when clicked.
 */
export function AdminAccordionCard({
  title,
  badge,
  icon,
  headerRight,
  accent = 'rose',
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
  className = '',
  bodyClassName = '',
  children,
}: AdminAccordionCardProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  useEffect(() => {
    if (isControlled) {
      setInternalOpen(controlledOpen);
    }
  }, [isControlled, controlledOpen]);

  const handleClick = () => {
    const next = !isOpen;
    if (!isControlled) setInternalOpen(next);
    onToggle?.(next);
  };

  return (
    <div
      className={`rounded-2xl border overflow-hidden transition-[border-color,box-shadow,background-color] duration-200 ${
        isOpen
          ? `bg-gradient-to-b from-[#24060d]/95 via-[#100307]/95 to-[#080305]/95 ${ACCENT_OPEN_BORDER_MAP[accent]}`
          : 'border-rose-500/20 bg-gradient-to-r from-[#1a0509]/88 via-[#0e0306]/92 to-[#090305]/92 hover:border-rose-400/40 shadow-[0_6px_18px_-12px_rgba(0,0,0,0.9)]'
      } ${className}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick();
          }
        }}
        className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 cursor-pointer select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-rose-400/60"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <span
              className={`h-7 w-7 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 ${
                ACCENT_ICON_MAP[accent]
              } ${isOpen ? 'scale-105' : ''}`}
            >
              {icon}
            </span>
          )}
          <span
            className={`text-[12.5px] font-semibold tracking-[0.01em] truncate transition-colors ${
              isOpen ? ACCENT_TITLE_OPEN_MAP[accent] : 'text-white'
            }`}
          >
            {title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {badge !== undefined && badge !== null && badge !== '' && (
            <span className="text-[10.5px] font-medium tabular-nums text-rose-100/85 bg-white/[0.06] border border-white/10 rounded-lg px-2 py-0.5 whitespace-nowrap">
              {badge}
            </span>
          )}
          {headerRight && (
            <div
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="flex items-center"
            >
              {headerRight}
            </div>
          )}
          <ChevronDown
            className={`h-4 w-4 text-rose-200/75 transition-transform duration-200 shrink-0 ${
              isOpen ? 'rotate-180 text-white' : ''
            }`}
          />
        </div>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className={`border-t border-white/10 p-3 space-y-2.5 ${bodyClassName}`}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface AdminStatItem {
  label: string;
  value: string | number;
  tone?: 'default' | 'emerald' | 'rose' | 'amber' | 'sky';
}

const STAT_TONE_MAP: Record<NonNullable<AdminStatItem['tone']>, string> = {
  default: 'text-white',
  emerald: 'text-emerald-300',
  rose: 'text-rose-300',
  amber: 'text-amber-300',
  sky: 'text-sky-300',
};

/**
 * Unified compact stat grid rendered inside ONE sleek glass container with hairline dividers
 * instead of scattered tall cards.
 */
export function AdminStatBox({
  items,
  colsClass = 'grid-cols-2 sm:grid-cols-4',
}: {
  items: AdminStatItem[];
  colsClass?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-white/10 bg-black/50 overflow-hidden grid ${colsClass}`}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="px-3 py-2 border-r border-b border-white/[0.07] -mr-px -mb-px flex flex-col justify-between gap-0.5 hover:bg-white/[0.03] transition-colors"
        >
          <span className="text-[10px] leading-tight text-rose-200/70 truncate">{item.label}</span>
          <span
            className={`text-sm font-semibold tabular-nums leading-snug ${
              STAT_TONE_MAP[item.tone ?? 'default']
            }`}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}
