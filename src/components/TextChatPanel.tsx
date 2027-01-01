import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  Loader2,
  Mic,
  MicOff,
  MoreVertical,
  Palette,
  Reply,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessageDto, ChatThreadDto } from '../types.ts';
import { CHAT_THEMES, getChatThemeById, type ChatThemeStyle } from '../data/chatThemes.ts';
import {
  formatIstDateDivider,
  formatIstTime12h,
  getIstDateKey,
} from '../lib/ist-format.ts';

interface TextChatPanelProps {
  open: boolean;
  isMutedCall: boolean;
  callActive: boolean;
  thread: ChatThreadDto | null;
  messages: ChatMessageDto[];
  loadingMessages: boolean;
  sending: boolean;
  error: string | null;
  themeId: number;
  fontSize: 'sm' | 'md' | 'lg';
  isTempLocked?: boolean;
  onClose: () => void;
  onUnmuteAndResume?: () => void;
  onSendMessage: (content: string, replyToMessageId: number | null) => Promise<boolean>;
  onDeleteMessage: (msgId: number) => void;
  onClearChat: () => void;
  onExportChat: (format: 'txt' | 'json') => void;
  onSelectTheme: (themeId: number) => void;
  onOpenSidebar: () => void;
}

const DRAFT_PREFIX = 'farzana_chat_draft_';

const CATEGORIES: Array<{ id: 'all' | ChatThemeStyle['category']; label: string }> = [
  { id: 'all', label: 'All (50)' },
  { id: 'malabar', label: 'Malabar' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'romantic', label: 'Romantic' },
  { id: 'glass', label: 'Glass' },
  { id: 'vibrant', label: 'Vibrant' },
  { id: 'minimal', label: 'Minimal' },
];

export function TextChatPanel({
  open,
  isMutedCall,
  callActive,
  thread,
  messages,
  loadingMessages,
  sending,
  error,
  themeId,
  fontSize,
  isTempLocked = false,
  onClose,
  onUnmuteAndResume,
  onSendMessage,
  onDeleteMessage,
  onClearChat,
  onExportChat,
  onSelectTheme,
  onOpenSidebar,
}: TextChatPanelProps) {
  const theme = useMemo(() => getChatThemeById(themeId), [themeId]);
  const draftKey = `${DRAFT_PREFIX}${thread?.id ?? 'default'}`;

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageDto | null>(null);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [themeCategory, setThemeCategory] = useState<'all' | ChatThemeStyle['category']>('all');
  const [showMenu, setShowMenu] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Restore draft from localStorage whenever active thread changes (persists across refreshes!)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      setDraft(saved ?? '');
    } catch {
      setDraft('');
    }
    setReplyTo(null);
    setConfirmClear(false);
  }, [draftKey]);

  // Persist draft on every change
  useEffect(() => {
    try {
      if (draft) {
        localStorage.setItem(draftKey, draft);
      } else {
        localStorage.removeItem(draftKey);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [draft, draftKey]);

  // Auto-scroll smoothly to latest message
  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, open, sending]);

  const filteredThemes = useMemo(
    () =>
      themeCategory === 'all'
        ? CHAT_THEMES
        : CHAT_THEMES.filter((t) => t.category === themeCategory),
    [themeCategory],
  );

  const textSizeClass =
    fontSize === 'sm' ? 'text-[12.5px]' : fontSize === 'lg' ? 'text-[15.5px]' : 'text-[13.5px]';

  const handleSubmit = async () => {
    const clean = draft.trim();
    if (!clean || sending || isTempLocked) return;
    const replyId = replyTo?.id && replyTo.id > 0 ? replyTo.id : null;
    const ok = await onSendMessage(clean, replyId);
    if (ok) {
      setDraft('');
      setReplyTo(null);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
      inputRef.current?.focus();
    }
  };

  if (!open) return null;

  return (
    <section
      aria-label="Silent text chat window"
      className="fixed inset-x-2 bottom-2 top-14 z-40 mx-auto flex max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 shadow-2xl transition-all duration-200"
      style={{ background: theme.wallpaperStyle }}
    >
      {/* Top Chat Header */}
      <div
        className="flex h-12 shrink-0 items-center justify-between border-b px-3 backdrop-blur-md"
        style={{
          background: theme.headerBg,
          borderColor: theme.dividerColor,
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="truncate max-w-[140px] text-left text-xs font-semibold cursor-pointer hover:underline"
            style={{ color: theme.isLight ? '#0f172a' : '#fff' }}
            title="Switch or manage chats"
          >
            {thread?.title || 'Silent Chat'}
          </button>
          {callActive && isMutedCall && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-600/25 border border-rose-400/40 px-2 py-0.5 text-[10px] font-medium text-rose-200">
              <MicOff className="h-2.5 w-2.5" />
              Silent
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {callActive && isMutedCall && onUnmuteAndResume && (
            <button
              type="button"
              onClick={onUnmuteAndResume}
              title="Unmute & resume voice"
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600/25 border border-emerald-400/40 px-2 py-1 text-[10px] font-medium text-emerald-100 hover:bg-emerald-600/40 cursor-pointer"
            >
              <Mic className="h-3 w-3" />
              Voice
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowThemePicker((v) => !v);
              setShowMenu(false);
            }}
            title="50 Chat Styles"
            aria-label="Choose chat style"
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
            style={{ color: theme.isLight ? '#0f172a' : '#fff' }}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMenu((v) => !v);
                setShowThemePicker(false);
                setConfirmClear(false);
              }}
              title="Chat menu"
              aria-label="Chat options"
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
              style={{ color: theme.isLight ? '#0f172a' : '#fff' }}
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>
            {showMenu && (
              <div className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-white/15 bg-[#16080d]/98 p-1.5 text-xs text-white shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    onExportChat('txt');
                    setShowMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-rose-300" />
                  Export TXT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportChat('json');
                    setShowMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-rose-300" />
                  Export JSON
                </button>
                {confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClearChat();
                      setConfirmClear(false);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg bg-red-600/80 px-2.5 py-1.5 text-left text-white hover:bg-red-600 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Eraser className="h-3.5 w-3.5 text-rose-300" />
                    Clear Chat
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Minimize chat"
            aria-label="Close chat panel"
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
            style={{ color: theme.isLight ? '#0f172a' : '#fff' }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 50-Style Theme Picker Overlay */}
      {showThemePicker && (
        <div className="border-b border-white/15 bg-[#12060a]/95 p-2.5 text-white backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-rose-200">
              50 Ready-Made Chat Styles · {theme.name}
            </span>
            <button
              type="button"
              onClick={() => setShowThemePicker(false)}
              className="text-[11px] text-white/60 hover:text-white cursor-pointer"
            >
              Done
            </button>
          </div>
          <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setThemeCategory(cat.id)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                  themeCategory === cat.id
                    ? 'bg-rose-600 text-white'
                    : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="grid max-h-40 grid-cols-5 gap-1.5 overflow-y-auto pr-1">
            {filteredThemes.map((t) => {
              const active = t.id === theme.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTheme(t.id)}
                  title={`${t.id}. ${t.name}`}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-1 transition-all cursor-pointer ${
                    active
                      ? 'border-rose-400 bg-white/15 scale-[1.03]'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/30'
                  }`}
                >
                  <span
                    className="h-6 w-full rounded-lg border border-white/15"
                    style={{ background: t.swatch }}
                  />
                  <span className="w-full truncate text-center text-[8px] text-white/80">
                    {t.id}. {t.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {loadingMessages ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: theme.accentHex }} />
          </div>
        ) : messages.length === 0 ? (
          <div
            className="flex h-full flex-col items-center justify-center px-6 text-center"
            style={{ color: theme.metaText }}
          >
            <p className="text-xs font-medium">
              {isMutedCall
                ? 'Microphone is muted — Farsana stays silent here.'
                : 'Send a silent message anytime.'}
            </p>
            <p className="mt-1 text-[11px] opacity-80">
              Your draft saves automatically even if you refresh.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const showDivider =
              !prev || getIstDateKey(prev.createdAt) !== getIstDateKey(msg.createdAt);
            const isUser = msg.role === 'user';

            return (
              <div key={msg.id}>
                {/* Subtle centered IST Date Divider Line */}
                {showDivider && (
                  <div className="my-3 flex items-center gap-2.5">
                    <span
                      className="h-px flex-1"
                      style={{ backgroundColor: theme.dividerColor }}
                    />
                    <span
                      className="shrink-0 text-[10px] font-medium tracking-wide"
                      style={{ color: theme.metaText }}
                    >
                      {formatIstDateDivider(msg.createdAt)}
                    </span>
                    <span
                      className="h-px flex-1"
                      style={{ backgroundColor: theme.dividerColor }}
                    />
                  </div>
                )}

                <div
                  className={`group flex items-end gap-1.5 ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {/* Individual delete button on user message */}
                  {isUser && msg.id > 0 && (
                    <button
                      type="button"
                      onClick={() => onDeleteMessage(msg.id)}
                      title="Delete message"
                      aria-label="Delete message"
                      className="mb-1 rounded-full p-1 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-red-500/20 cursor-pointer"
                      style={{ color: theme.metaText }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}

                  <div
                    className="max-w-[82%] rounded-2xl px-3 py-2 shadow-sm"
                    style={
                      isUser
                        ? {
                            background: theme.userBubbleBg,
                            color: theme.userBubbleText,
                            borderBottomRightRadius: '6px',
                          }
                        : {
                            background: theme.botBubbleBg,
                            color: theme.botBubbleText,
                            border: `1px solid ${theme.botBubbleBorder}`,
                            borderBottomLeftRadius: '6px',
                          }
                    }
                  >
                    {msg.replyToExcerpt && (
                      <div
                        className="mb-1.5 rounded-lg border-l-2 bg-black/20 px-2 py-1 text-[10px] opacity-90"
                        style={{ borderColor: theme.accentHex }}
                      >
                        {msg.replyToExcerpt}
                      </div>
                    )}
                    <p className={`whitespace-pre-wrap break-words leading-relaxed ${textSizeClass}`}>
                      {msg.content}
                    </p>
                    <p
                      className="mt-1 text-right text-[9.5px] opacity-75"
                      style={{
                        color: isUser ? 'rgba(255,255,255,0.82)' : theme.metaText,
                      }}
                    >
                      {formatIstTime12h(msg.createdAt)}
                    </p>
                  </div>

                  {/* Reply / Mention button on bot message */}
                  {!isUser && msg.id > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(msg);
                        inputRef.current?.focus();
                      }}
                      title="Reply to this message"
                      aria-label="Reply to message"
                      className="mb-1 rounded-full p-1 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-white/15 cursor-pointer"
                      style={{ color: theme.metaText }}
                    >
                      <Reply className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div
              className="inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs"
              style={{
                background: theme.botBubbleBg,
                color: theme.metaText,
                border: `1px solid ${theme.botBubbleBorder}`,
              }}
            >
              <Loader2 className="h-3 w-3 animate-spin" style={{ color: theme.accentHex }} />
              Typing silently…
            </div>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Inline error */}
      {error && (
        <div className="mx-3 mb-1.5 rounded-xl bg-red-600/25 border border-red-400/30 px-2.5 py-1.5 text-[11px] text-red-100">
          {error}
        </div>
      )}

      {/* Reply / Mention Preview Chip */}
      {replyTo && (
        <div
          className="mx-3 mb-1.5 flex items-center justify-between gap-2 rounded-xl border-l-2 bg-black/30 px-2.5 py-1.5 text-[11px]"
          style={{ borderColor: theme.accentHex, color: theme.isLight ? '#0f172a' : '#fff' }}
        >
          <span className="truncate">
            <strong className="opacity-75">Replying to: </strong>
            {replyTo.content.slice(0, 80)}
          </span>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Cancel reply"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Input Composer */}
      <div
        className="shrink-0 border-t p-2.5 backdrop-blur-md"
        style={{ background: theme.headerBg, borderColor: theme.dividerColor }}
      >
        <div
          className="flex items-end gap-2 rounded-2xl border px-3 py-1.5"
          style={{ background: theme.inputBg, borderColor: theme.inputBorder }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            disabled={isTempLocked}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={
              isTempLocked
                ? 'Account temporarily locked'
                : 'Type silently to Farsana…'
            }
            className="max-h-24 flex-1 resize-none bg-transparent py-1 text-xs outline-none placeholder:opacity-55"
            style={{ color: theme.isLight ? '#0f172a' : '#fff' }}
          />
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!draft.trim() || sending || isTempLocked}
            aria-label="Send message"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-transform active:scale-95 disabled:opacity-40 cursor-pointer"
            style={{ background: theme.userBubbleBg }}
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
