import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  History,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ConversationSummary, LocalDbStatus } from '../types';

interface ChatHistoryDrawerProps {
  open: boolean;
  dbStatus: LocalDbStatus | null;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  loadingMessages: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelectConversation: (conv: ConversationSummary) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onExportDb: () => void;
  onImportDb: (rawJson: string) => Promise<{ ok: boolean; count: number; error?: string }>;
  onClearDb: () => void;
}

function formatRelative(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function ChatHistoryDrawer({
  open,
  dbStatus,
  conversations,
  activeConversationId,
  loadingMessages,
  onClose,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onExportDb,
  onImportDb,
  onClearDb,
}: ChatHistoryDrawerProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [conversations, query]);

  if (!open) return null;

  const commitRename = (id: string) => {
    const clean = draftTitle.trim();
    if (clean) {
      onRenameConversation(id, clean);
    }
    setEditingId(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = await onImportDb(text);
      if (result.ok) {
        setStatusMsg(`Imported ${result.count} chat${result.count === 1 ? '' : 's'}.`);
      } else {
        setStatusMsg(result.error || 'Import failed.');
      }
    } catch {
      setStatusMsg('Could not read backup file.');
    }
    setTimeout(() => setStatusMsg(null), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="anim-backdrop-fade fixed inset-0 bg-neutral-950/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="anim-drawer-right relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-2xl">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 px-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <History className="h-4 w-4" />
            <span>Local History</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shrink-0 p-3 space-y-2 border-b border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:opacity-90 dark:bg-white dark:text-neutral-950"
          >
            <Plus className="h-3.5 w-3.5" />
            New conversation
          </button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search local chats..."
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
              {conversations.length === 0
                ? 'No saved chats yet. Every conversation saves automatically on this device.'
                : 'No chats match your search.'}
            </div>
          ) : (
            filtered.map((conv) => {
              const active = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group rounded-xl border px-3 py-2.5 ${
                    active
                      ? 'border-neutral-900 bg-neutral-100 dark:border-white dark:bg-neutral-900'
                      : 'border-transparent hover:bg-neutral-100/80 dark:hover:bg-neutral-900/70'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(conv.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        maxLength={120}
                        autoFocus
                        className="flex-1 min-w-0 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2 py-1 text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-6 w-6 rounded inline-flex items-center justify-center bg-neutral-900 text-white dark:bg-white dark:text-neutral-950"
                        title="Save title"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800"
                        title="Cancel"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        disabled={loadingMessages}
                        onClick={() => {
                          onSelectConversation(conv);
                          onClose();
                        }}
                        className="flex-1 min-w-0 text-left space-y-0.5"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-900 dark:text-neutral-100">
                          <MessageSquare className="h-3 w-3 shrink-0 text-neutral-400" />
                          <span className="truncate">{conv.title}</span>
                        </div>
                        {conv.lastMessagePreview && (
                          <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                            {conv.lastMessagePreview}
                          </div>
                        )}
                        <div className="flex items-center gap-2 text-[10px] text-neutral-400 font-mono tabular-nums pt-0.5">
                          <span>{conv.messageCount} msgs</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelative(conv.updatedAtMs)}</span>
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(conv.id);
                            setDraftTitle(conv.title);
                          }}
                          title="Rename"
                          className="h-6 w-6 rounded inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConversation(conv.id)}
                          title="Delete"
                          className="h-6 w-6 rounded inline-flex items-center justify-center text-neutral-500 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 border-t border-neutral-200 dark:border-neutral-800 p-3 space-y-2">
          <div className="flex items-center gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
            <Database className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0 flex-1">
              <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                On-Device Database
              </div>
              <div className="text-[10px] font-mono text-neutral-500 truncate">
                {dbStatus?.fileName ?? 'openagent-db.json'} · {conversations.length} chats
              </div>
            </div>
          </div>

          {statusMsg && (
            <div className="rounded-lg bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 text-[11px] text-neutral-700 dark:text-neutral-300">
              {statusMsg}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onExportDb}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1.5 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <Download className="h-3 w-3" />
              Export
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1.5 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <Upload className="h-3 w-3" />
              Import
            </button>
            {confirmClear ? (
              <button
                type="button"
                onClick={() => {
                  onClearDb();
                  setConfirmClear(false);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 text-white px-2 py-1.5 text-[11px] font-medium hover:opacity-90"
              >
                Confirm
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(true);
                  setTimeout(() => setConfirmClear(false), 4000);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
