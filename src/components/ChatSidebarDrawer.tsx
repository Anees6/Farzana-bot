import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Download,
  History,
  Lock,
  MessageSquarePlus,
  Pencil,
  Pin,
  PinOff,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Type,
  User,
  X,
} from 'lucide-react';
import type { ChatThreadDto, UserPreferencesDto } from '../types.ts';
import { formatIstTime12h } from '../lib/ist-format.ts';

interface ChatSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  threads: ChatThreadDto[];
  activeThreadId: number | null;
  preferences: UserPreferencesDto;
  onSelectThread: (threadId: number) => void;
  onNewChat: () => void;
  onRenameThread: (threadId: number, title: string) => void;
  onTogglePin: (threadId: number, isPinned: boolean) => void;
  onToggleArchive: (threadId: number, isArchived: boolean) => void;
  onDeleteThread: (threadId: number) => void;
  onExportThread: (threadId: number, format: 'txt' | 'json') => void;
  onUpdatePrefs: (patch: Partial<UserPreferencesDto>) => void;
  onOpenSettingsTab: (tab: 'account' | 'security' | 'memory') => void;
  isSignedIn?: boolean;
}

export function ChatSidebarDrawer({
  open,
  onClose,
  threads,
  activeThreadId,
  preferences,
  onSelectThread,
  onNewChat,
  onRenameThread,
  onTogglePin,
  onToggleArchive,
  onDeleteThread,
  onExportThread,
  onUpdatePrefs,
  onOpenSettingsTab,
  isSignedIn = false,
}: ChatSidebarDrawerProps) {
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (showArchived ? !t.isArchived : t.isArchived) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q)
      );
    });
  }, [threads, search, showArchived]);

  const pinned = filtered.filter((t) => t.isPinned);
  const regular = filtered.filter((t) => !t.isPinned);

  if (!open) return null;

  const commitRename = (id: number) => {
    const trimmed = editTitle.trim();
    if (trimmed) onRenameThread(id, trimmed);
    setEditingId(null);
  };

  const renderThreadRow = (thread: ChatThreadDto) => {
    const isActive = thread.id === activeThreadId;
    const isEditing = editingId === thread.id;
    return (
      <div
        key={thread.id}
        className={`group rounded-xl border px-2.5 py-2 transition-colors ${
          isActive
            ? 'bg-rose-600/20 border-rose-400/40'
            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          {isEditing ? (
            <div className="flex flex-1 items-center gap-1">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(thread.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                autoFocus
                className="flex-1 rounded-lg bg-black/40 border border-rose-400/50 px-2 py-1 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => commitRename(thread.id)}
                className="rounded-lg bg-rose-600 p-1 text-white cursor-pointer"
                aria-label="Save title"
              >
                <Check className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onSelectThread(thread.id);
                onClose();
              }}
              className="flex-1 min-w-0 text-left cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                {thread.isPinned && <Pin className="h-3 w-3 shrink-0 text-rose-300" />}
                <p className="truncate text-xs font-medium text-white">{thread.title}</p>
              </div>
              {thread.lastMessagePreview && (
                <p className="mt-0.5 truncate text-[11px] text-white/55">
                  {thread.lastMessagePreview}
                </p>
              )}
              <p className="mt-0.5 text-[10px] text-white/40">
                {formatIstTime12h(thread.lastMessageAt)}
              </p>
            </button>
          )}
        </div>

        {!isEditing && (
          <div className="mt-1.5 flex items-center justify-end gap-1 border-t border-white/5 pt-1.5">
            <button
              type="button"
              onClick={() => {
                setEditingId(thread.id);
                setEditTitle(thread.title);
              }}
              title="Rename"
              className="rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onTogglePin(thread.id, !thread.isPinned)}
              title={thread.isPinned ? 'Unpin' : 'Pin'}
              className="rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-rose-200 cursor-pointer"
            >
              {thread.isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleArchive(thread.id, !thread.isArchived)}
              title={thread.isArchived ? 'Unarchive' : 'Archive'}
              className="rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              {thread.isArchived ? (
                <ArchiveRestore className="h-3 w-3" />
              ) : (
                <Archive className="h-3 w-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onExportThread(thread.id, 'txt')}
              title="Export TXT"
              className="rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Download className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteThread(thread.id)}
              title="Delete chat"
              className="rounded-md p-1 text-white/55 hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="relative z-10 flex h-full w-[82%] max-w-xs flex-col border-r border-rose-500/25 bg-[#12060a]/98 text-white shadow-2xl"
        aria-label="Chat sidebar menu"
      >
        {/* Top Brand Row */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-3.5">
          <span className="text-sm font-semibold tracking-wide text-rose-100">
            FARZANA · Chats
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* New Chat + Search */}
        <div className="space-y-2 border-b border-white/10 p-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 py-2 text-xs font-semibold text-white shadow-md hover:brightness-110 transition-all cursor-pointer"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-white/40" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-xl bg-white/[0.06] border border-white/10 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-white/40 outline-none focus:border-rose-400/50"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`flex-1 rounded-md py-1 font-medium cursor-pointer transition-colors ${
                !showArchived ? 'bg-rose-600/35 text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              Chats
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`flex-1 rounded-md py-1 font-medium cursor-pointer transition-colors ${
                showArchived ? 'bg-rose-600/35 text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              Archived
            </button>
          </div>
        </div>

        {/* Thread List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {pinned.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-rose-300/80">
                Pinned
              </p>
              {pinned.map(renderThreadRow)}
            </div>
          )}

          {regular.length > 0 && (
            <div className="space-y-1.5">
              {pinned.length > 0 && (
                <p className="px-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  Recent
                </p>
              )}
              {regular.map(renderThreadRow)}
            </div>
          )}

          {filtered.length === 0 && (
            <p className="py-8 text-center text-xs text-white/45">
              {showArchived ? 'No archived chats.' : 'No chats yet. Tap + New Chat!'}
            </p>
          )}
        </div>

        {/* Quick Chat Toggles */}
        <div className="space-y-2 border-t border-white/10 bg-black/25 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/80">
              <History className="h-3.5 w-3.5 text-rose-300" />
              Chat History
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdatePrefs({ chatHistoryEnabled: !preferences.chatHistoryEnabled })
              }
              className={`h-5 w-9 rounded-full transition-colors cursor-pointer relative ${
                preferences.chatHistoryEnabled ? 'bg-rose-600' : 'bg-white/20'
              }`}
              aria-label="Toggle chat history"
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                  preferences.chatHistoryEnabled ? 'left-4' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/80">
              <Lock className="h-3.5 w-3.5 text-rose-300" />
              Auto Save Chats
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdatePrefs({ autoSaveEnabled: !preferences.autoSaveEnabled })
              }
              className={`h-5 w-9 rounded-full transition-colors cursor-pointer relative ${
                preferences.autoSaveEnabled ? 'bg-rose-600' : 'bg-white/20'
              }`}
              aria-label="Toggle auto chat save"
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                  preferences.autoSaveEnabled ? 'left-4' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/80">
              <Type className="h-3.5 w-3.5 text-rose-300" />
              Text Size
            </span>
            <div className="flex items-center gap-1">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onUpdatePrefs({ chatFontSize: sz })}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase cursor-pointer ${
                    preferences.chatFontSize === sz
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/10 text-white/65 hover:text-white'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Account / Security / Notifications / AI Memory shortcuts */}
          <div className={`grid gap-1.5 pt-2 border-t border-white/10 ${isSignedIn ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettingsTab('account');
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1.5 text-[11px] text-white/85 hover:bg-rose-600/25 cursor-pointer"
            >
              <User className="h-3.5 w-3.5 text-rose-300" />
              Account
            </button>
            {isSignedIn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettingsTab('security');
                }}
                className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1.5 text-[11px] text-white/85 hover:bg-rose-600/25 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-rose-300" />
                Security
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettingsTab('memory');
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1.5 text-[11px] text-white/85 hover:bg-rose-600/25 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-rose-300" />
              Memory
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
