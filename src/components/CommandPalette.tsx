import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  MessageSquare,
  Globe,
  Plug,
  Code2,
  Terminal,
  Shield,
  Settings,
  Sun,
  Moon,
  MousePointer2,
  PanelLeft,
  Plus,
  Cpu,
  CornerDownLeft,
} from 'lucide-react';
import { AiModelProfile, ModelId, ProviderId, ThemeMode, ViewId } from '../types';

interface CommandItem {
  id: string;
  group: 'Navigate' | 'Actions' | 'Models';
  label: string;
  hint?: string;
  shortcut?: string;
  icon: typeof Search;
  active?: boolean;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  currentView: ViewId;
  theme: ThemeMode;
  skydiveMode: boolean;
  vibeMode: boolean;
  sidebarCollapsed: boolean;
  model: ModelId;
  modelProfiles: AiModelProfile[];
  onNavigate: (view: ViewId) => void;
  onToggleTheme: () => void;
  onToggleSkydive: () => void;
  onToggleVibeMode: () => void;
  onToggleSidebar: () => void;
  onClearChat: () => void;
  onSelectModel: (provider: ProviderId, model: ModelId) => void;
}

export function CommandPalette({
  open,
  onClose,
  currentView,
  theme,
  skydiveMode,
  vibeMode,
  sidebarCollapsed,
  model,
  modelProfiles,
  onNavigate,
  onToggleTheme,
  onToggleSkydive,
  onToggleVibeMode,
  onToggleSidebar,
  onClearChat,
  onSelectModel,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const items = useMemo<CommandItem[]>(() => {
    const nav: CommandItem[] = [
      { id: 'nav-chat', group: 'Navigate', label: 'Agent Chat', shortcut: 'Alt+1', icon: MessageSquare, active: currentView === 'chat', run: () => onNavigate('chat') },
      { id: 'nav-browser', group: 'Navigate', label: 'Browser', shortcut: 'Alt+2', icon: Globe, active: currentView === 'browser', run: () => onNavigate('browser') },
      { id: 'nav-editor', group: 'Navigate', label: 'Code Editor', shortcut: 'Alt+3', icon: Code2, active: currentView === 'editor', run: () => onNavigate('editor') },
      { id: 'nav-skills', group: 'Navigate', label: 'Skills & Plugins', shortcut: 'Alt+4', icon: Plug, active: currentView === 'skills', run: () => onNavigate('skills') },
      { id: 'nav-terminal', group: 'Navigate', label: 'Terminal', shortcut: 'Alt+5', icon: Terminal, active: currentView === 'terminal', run: () => onNavigate('terminal') },
      { id: 'nav-hack', group: 'Navigate', label: 'Security Toolkit', shortcut: 'Alt+6', icon: Shield, active: currentView === 'hack', run: () => onNavigate('hack') },
      { id: 'nav-settings', group: 'Navigate', label: 'Settings', shortcut: 'Alt+,', icon: Settings, active: currentView === 'settings', run: () => onNavigate('settings') },
    ];

    const actions: CommandItem[] = [
      {
        id: 'act-theme',
        group: 'Actions',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Appearance',
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      },
      {
        id: 'act-skydive',
        group: 'Actions',
        label: skydiveMode ? 'Turn Skydive Mode Off' : 'Turn Skydive Mode On',
        hint: 'Keyboard & mouse',
        icon: MousePointer2,
        run: onToggleSkydive,
      },
      {
        id: 'act-vibe',
        group: 'Actions',
        label: vibeMode ? 'Turn Hacking Mode Off' : 'Turn Hacking Mode On',
        hint: 'Systems & security',
        icon: Terminal,
        run: onToggleVibeMode,
      },
      {
        id: 'act-sidebar',
        group: 'Actions',
        label: sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar',
        hint: 'Layout',
        icon: PanelLeft,
        run: onToggleSidebar,
      },
      {
        id: 'act-clear',
        group: 'Actions',
        label: 'New Chat (Clear messages)',
        hint: 'Agent',
        shortcut: 'Ctrl+Shift+O',
        icon: Plus,
        run: () => {
          onClearChat();
          onNavigate('chat');
        },
      },
    ];

    const models: CommandItem[] = modelProfiles.map((mp) => ({
      id: `model-${mp.id}`,
      group: 'Models',
      label: mp.label,
      hint: mp.model,
      icon: Cpu,
      active: mp.model === model,
      run: () => onSelectModel(mp.provider, mp.model),
    }));

    return [...nav, ...actions, ...models];
  }, [
    currentView,
    theme,
    skydiveMode,
    vibeMode,
    sidebarCollapsed,
    model,
    modelProfiles,
    onNavigate,
    onToggleTheme,
    onToggleSkydive,
    onToggleVibeMode,
    onToggleSidebar,
    onClearChat,
    onSelectModel,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-idx="${selectedIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, open]);

  if (!open) return null;

  const execute = (item: CommandItem) => {
    item.run();
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      execute(filtered[selectedIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const groups: Array<CommandItem['group']> = ['Navigate', 'Actions', 'Models'];

  return (
    <div
      className="anim-backdrop-fade fixed inset-0 z-50 flex items-start justify-center bg-neutral-950/45 backdrop-blur-[2px] px-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="anim-modal-in w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3">
          <Search className="h-4 w-4 text-neutral-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, switch model, or run an action..."
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />
          <kbd className="font-mono text-[10px] text-neutral-400 shrink-0">Esc</kbd>
        </div>

        <div ref={listRef} className="max-h-[55vh] overflow-y-auto p-2 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500">
              No matching commands for “{query}”
            </div>
          ) : (
            groups.map((group) => {
              const groupItems = filtered
                .map((item, globalIdx) => ({ item, globalIdx }))
                .filter(({ item }) => item.group === group);
              if (groupItems.length === 0) return null;
              return (
                <div key={group} className="space-y-0.5">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                    {group}
                  </div>
                  {groupItems.map(({ item, globalIdx }) => {
                    const Icon = item.icon;
                    const highlighted = globalIdx === selectedIdx;
                    return (
                      <button
                        key={item.id}
                        data-idx={globalIdx}
                        type="button"
                        onMouseEnter={() => setSelectedIdx(globalIdx)}
                        onClick={() => execute(item)}
                        className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                          highlighted
                            ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-900 dark:text-white'
                            : 'text-neutral-700 dark:text-neutral-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
                          <span className="truncate font-medium">{item.label}</span>
                          {item.active && (
                            <span className="text-[11px] text-emerald-600 dark:text-lime-400 shrink-0">
                              Active
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          {item.hint && !item.shortcut && (
                            <span className="hidden sm:inline text-[11px] font-mono text-neutral-400 max-w-[140px] truncate">
                              {item.hint}
                            </span>
                          )}
                          {item.shortcut && (
                            <kbd className="font-mono tabular-nums text-[10px] text-neutral-400">
                              {item.shortcut}
                            </kbd>
                          )}
                          {highlighted && <CornerDownLeft className="h-3.5 w-3.5 text-neutral-400" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
