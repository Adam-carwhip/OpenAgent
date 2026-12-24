import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  ArrowUpRight,
  ExternalLink,
  Check,
  Loader2,
  AlertCircle,
  Plus,
  Monitor,
  Search,
  Film,
  Sparkles,
  Play,
  Terminal,
  MousePointer2,
  FileCode2,
  Globe,
  Copy,
  RotateCcw,
  FolderOpen,
  FileText,
  Trash2,
  Keyboard,
  ArrowUpDown,
  Clipboard,
  Camera,
  Move,
  History,
  Code2,
  ListChecks,
} from 'lucide-react';
import { ChatMessage, LiveBackgroundId, OsAction, ProviderId, ThemeMode, ViewId, WallpaperDim } from '../types';
import { getCopy } from '../lib/i18n';
import { PROVIDER_BRANDS } from '../lib/providerTheme';
import { ProviderLogo } from './ProviderLogo';
import { ErrorBanner } from './ErrorBanner';

function getSafeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface ChatHubProps {
  wallpaperClass: string;
  customWallpaper?: string;
  wallpaperDim?: WallpaperDim;
  liveBackground?: LiveBackgroundId;
  theme?: ThemeMode;
  isCyper?: boolean;
  messages: ChatMessage[];
  isBusy: boolean;
  bridgeConnected: boolean;
  vibeMode: boolean;
  skydiveMode: boolean;
  provider?: ProviderId;
  modelLabel?: string;
  onToggleVibeMode: () => void;
  onToggleSkydiveMode: () => void;
  onSend: (text: string) => void;
  onClear: () => void;
  onOpenHistory?: () => void;
  historyCount?: number;
  cloudSignedIn?: boolean;
  onNavigate: (view: ViewId) => void;
  onOpenCodeTab?: (tabId: string) => void;
  onStartPlanBuild?: (messageId: string, answers: Record<string, string>, skipped?: boolean) => void;
  onRunOsAction: (messageId: string, actionIndex: number, action: OsAction) => void;
  onRunAllOsActions: (messageId: string, actions: OsAction[]) => void;
  micAllowed: boolean;
}

const VIBE_PROMPTS = [
  'Scaffold a fast Rust CLI tool to inspect local open ports and HTTP headers',
  'Open VS Code and create a C++20 Raylib game loop with AddressSanitizer enabled',
  'Search the latest OWASP API security checklist and hardening best practices',
  'Open TikTok and YouTube to research indie game dev shaders and devlogs',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ChatHub({
  wallpaperClass,
  customWallpaper = '',
  wallpaperDim = 'medium',
  liveBackground = 'aurora',
  theme = 'light',
  isCyper = false,
  messages,
  isBusy,
  bridgeConnected,
  vibeMode,
  skydiveMode,
  provider = 'nvidia',
  modelLabel,
  onToggleVibeMode,
  onToggleSkydiveMode,
  onSend,
  onClear,
  onOpenHistory,
  historyCount = 0,
  cloudSignedIn = false,
  onNavigate,
  onOpenCodeTab,
  onStartPlanBuild,
  onRunOsAction,
  onRunAllOsActions,
  micAllowed,
}: ChatHubProps) {
  const t = getCopy();
  const brand = PROVIDER_BRANDS[provider];
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [planDrafts, setPlanDrafts] = useState<Record<string, Record<string, string>>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const selectPlanOption = (msgId: string, questionId: string, value: string) => {
    setPlanDrafts((prev) => ({
      ...prev,
      [msgId]: {
        ...(prev[msgId] ?? {}),
        [questionId]: value,
      },
    }));
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isBusy]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [messages.length === 0]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const submit = (text?: string) => {
    const clean = (text ?? input).trim();
    if (!clean || isBusy) return;
    setInput('');
    onSend(clean);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleVoice = () => {
    if (!micAllowed) return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const categoryIcon = (category?: ChatMessage['category']) => {
    if (category === 'desktop') return <Monitor className="h-3.5 w-3.5" />;
    if (category === 'search') return <Search className="h-3.5 w-3.5" />;
    if (category === 'code') return <Code2 className="h-3.5 w-3.5" />;
    if (category === 'video' || category === 'media') return <Film className="h-3.5 w-3.5" />;
    return <Sparkles className="h-3.5 w-3.5" />;
  };

  const osActionIcon = (type: OsAction['type']) => {
    if (type === 'open_url') return <Globe className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'open_app') return <Monitor className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'open_path' || type === 'list_dir') return <FolderOpen className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'read_file') return <FileText className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'write_file') return <FileCode2 className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'delete_file') return <Trash2 className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'run_command') return <Terminal className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'type_text' || type === 'press_key') return <Keyboard className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'scroll') return <ArrowUpDown className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'drag_mouse') return <Move className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'clipboard_read' || type === 'clipboard_write') return <Clipboard className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'screenshot') return <Camera className="h-3.5 w-3.5 shrink-0" />;
    return <MousePointer2 className="h-3.5 w-3.5 shrink-0" />;
  };

  const scrimClass =
    wallpaperDim === 'soft'
      ? 'bg-white/30 dark:bg-black/35'
      : wallpaperDim === 'strong'
        ? 'bg-white/75 dark:bg-black/75'
        : 'bg-white/55 dark:bg-black/55';

  return (
    <div className={`relative flex flex-col h-full min-h-0 overflow-hidden ${customWallpaper ? 'bg-neutral-950' : wallpaperClass}`}>
      {customWallpaper && (
        <>
          <img
            src={customWallpaper}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
          <div className={`pointer-events-none absolute inset-0 ${scrimClass}`} aria-hidden="true" />
        </>
      )}
      {isCyper && !customWallpaper && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center overflow-hidden select-none" aria-hidden="true">
          <div className="flex flex-col items-center opacity-25">
            <span className="text-7xl sm:text-9xl font-black tracking-[0.2em] lowercase bg-gradient-to-b from-red-500 via-red-700 to-red-950 bg-clip-text text-transparent">
              cyper
            </span>
            <div className="flex items-start gap-8 -mt-2 h-24">
              <span className="cyper-wm-drip h-14 w-2 rounded-full bg-gradient-to-b from-red-600 to-red-950" />
              <span className="cyper-wm-drip-slow h-20 w-2.5 rounded-full bg-gradient-to-b from-red-600 to-red-950" />
              <span className="cyper-wm-drip-fast h-12 w-1.5 rounded-full bg-gradient-to-b from-red-600 to-red-950" />
              <span className="cyper-wm-drip h-16 w-2 rounded-full bg-gradient-to-b from-red-600 to-red-950" />
            </div>
          </div>
        </div>
      )}
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-950/95 backdrop-blur-sm flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${brand.borderSelected} ${brand.softBg} ${brand.text} hover:opacity-90`}
            title="Switch AI model in Settings"
          >
            <ProviderLogo provider={provider} size="xs" />
            <span className="max-w-[160px] truncate">{modelLabel || brand.label}</span>
          </button>
          <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                bridgeConnected
                  ? 'bg-emerald-500 anim-live-pulse'
                  : 'bg-neutral-400 dark:bg-neutral-600'
              }`}
            />
            {bridgeConnected ? 'PC bridge connected' : 'PC bridge offline'}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleSkydiveMode}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              skydiveMode
                ? 'bg-lime-400 text-neutral-950 shadow-sm hover:bg-lime-300'
                : 'border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
            title="Automatically drive real mouse and keyboard actions via the local bridge"
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            Skydive {skydiveMode ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={onToggleVibeMode}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              vibeMode
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            Hacking {vibeMode ? 'ON' : 'OFF'}
          </button>
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              title="Open saved conversation history"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5" />
              <span>History</span>
              {historyCount > 0 && (
                <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                  {historyCount}
                </span>
              )}
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="New chat (Ctrl+Shift+O)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.chat.clearChat}
            </button>
          )}
        </div>
      </div>

      <div ref={scrollRef} className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="mx-auto w-full max-w-3xl space-y-5">
          {messages.length === 0 ? (
            <div className="py-12 sm:py-16 text-center space-y-6">
              <div className="mx-auto flex justify-center">
                <ProviderLogo provider={provider} size="lg" className="h-12 w-12 rounded-2xl shadow-md" />
              </div>
              <div className="space-y-2 max-w-lg mx-auto">
                <h1 className={`text-2xl sm:text-3xl font-semibold tracking-tight [text-wrap:balance] ${isCyper ? 'text-red-50' : 'text-neutral-900 dark:text-neutral-100'}`}>
                  {vibeMode ? 'Hacking Mode active' : t.chat.emptyTitle}
                </h1>
                <p className={`text-sm leading-relaxed ${isCyper ? 'text-red-200/80' : 'text-neutral-600 dark:text-neutral-400'}`}>
                  {vibeMode
                    ? 'Flow-state systems building, Rust/C++ prototyping, defensive security audits, and direct terminal workflows. Open Toolkit for offline JWT, Hash, Regex, and HTTP header tools.'
                    : t.chat.emptyDesc}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
                {(vibeMode ? VIBE_PROMPTS : t.chat.quickPrompts).map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => submit(prompt)}
                    className="anim-card-hover group p-4 rounded-xl bg-white/90 dark:bg-neutral-950/85 backdrop-blur-sm border border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 text-sm text-neutral-800 dark:text-neutral-200 flex items-start justify-between gap-3"
                  >
                    <span className="leading-relaxed">{prompt}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-white transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 mt-0.5" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`${isUser ? 'anim-msg-user justify-end' : 'anim-msg-agent justify-start'} flex`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 rounded-br-sm'
                        : msg.isError
                          ? 'bg-white dark:bg-neutral-950 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-bl-sm'
                          : 'bg-white/95 dark:bg-neutral-950/95 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800 rounded-bl-sm'
                    }`}
                  >
                    {!isUser && msg.category && (
                      <div className="mb-2 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        <ProviderLogo provider={provider} size="xs" />
                        {categoryIcon(msg.category)}
                        <span className={`capitalize font-medium ${brand.text}`}>{msg.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{msg.time}</span>
                      </div>
                    )}

                    {!isUser && msg.isError ? (
                      <ErrorBanner
                        error={msg.text}
                        onRetry={(() => {
                          const msgIndex = messages.findIndex((m) => m.id === msg.id);
                          const prevUser =
                            msgIndex > 0
                              ? [...messages.slice(0, msgIndex)].reverse().find((m) => m.role === 'user')
                              : undefined;
                          return prevUser && !isBusy ? () => submit(prevUser.text) : undefined;
                        })()}
                        onOpenProviders={() => onNavigate('providers')}
                      />
                    ) : (
                      <div className="whitespace-pre-wrap">{msg.text}</div>
                    )}

                    {msg.steps && msg.steps.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                        {msg.steps.map((step, i) => (
                          <div
                            key={i}
                            className="anim-step-pop flex items-center gap-2.5 text-xs"
                            style={{ animationDelay: `${i * 45}ms` }}
                          >
                            {step.status === 'done' ? (
                              <Check className="anim-icon-pop h-3.5 w-3.5 shrink-0 text-neutral-900 dark:text-white" />
                            ) : step.status === 'running' ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-neutral-700 dark:text-neutral-300" />
                            ) : step.status === 'error' ? (
                              <AlertCircle className="anim-icon-pop h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                            ) : (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-400 ml-1" />
                            )}
                            <span
                              className={
                                step.status === 'pending'
                                  ? 'text-neutral-400 dark:text-neutral-500'
                                  : 'text-neutral-800 dark:text-neutral-200'
                              }
                            >
                              {step.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.osActions && msg.osActions.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                            Real desktop actions
                          </span>
                          <button
                            type="button"
                            onClick={() => onRunAllOsActions(msg.id, msg.osActions!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[11px] font-medium hover:opacity-90"
                          >
                            <Play className="h-3 w-3" />
                            Run all
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {msg.osActions.map((act, idx) => {
                            const safeUrl = act.type === 'open_url' ? getSafeHttpUrl(act.value) : null;
                            return (
                              <div
                                key={idx}
                                style={{ animationDelay: `${idx * 55}ms` }}
                                className={`anim-step-pop flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                                  act.status === 'running'
                                    ? 'border-lime-500/60 bg-lime-50/40 dark:bg-lime-950/20'
                                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900'
                                }`}
                              >
                                <div className="flex items-start gap-2 min-w-0 flex-1">
                                  <span className="mt-0.5">{osActionIcon(act.type)}</span>
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium truncate">{act.label}</div>
                                    <div className="font-mono text-[11px] text-neutral-500 truncate">
                                      {act.type}: {act.value}
                                    </div>
                                    {act.result && (
                                      <pre
                                        className={`mt-1 max-h-40 overflow-y-auto rounded-md bg-neutral-100/80 dark:bg-neutral-950/70 px-2 py-1 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words ${
                                          act.status === 'error'
                                            ? 'text-red-600 dark:text-red-400'
                                            : 'text-neutral-700 dark:text-neutral-300'
                                        }`}
                                      >
                                        {act.result}
                                      </pre>
                                    )}
                                    {act.imageDataUrl && (
                                      <img
                                        src={act.imageDataUrl}
                                        alt={act.label || 'Desktop screenshot'}
                                        className="mt-1.5 max-h-48 w-auto rounded-lg border border-neutral-200 dark:border-neutral-700 object-contain"
                                      />
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {safeUrl && (
                                    <a
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[11px] font-medium hover:opacity-90 whitespace-nowrap"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      Open
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onRunOsAction(msg.id, idx, act)}
                                    disabled={act.status === 'running'}
                                    className="px-2.5 py-1 rounded-md border border-neutral-300 dark:border-neutral-700 text-[11px] font-medium hover:bg-neutral-200/70 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
                                    title={bridgeConnected ? 'Run on PC via local bridge' : 'Requires local PC bridge'}
                                  >
                                    {act.status === 'running' ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : act.status === 'done' ? (
                                      <Check className="h-3 w-3" />
                                    ) : safeUrl ? (
                                      'PC'
                                    ) : (
                                      'Run'
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          {t.chat.sources}
                        </div>
                        <div className="flex flex-col gap-1">
                          {msg.sources.slice(0, 6).map((src, i) => (
                            <a
                              key={i}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white underline underline-offset-4 truncate"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.title || src.url}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.planData && (
                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-900/60 p-3 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                                <ListChecks className="h-3.5 w-3.5" />
                                <span>{msg.planData.kind === 'video' ? 'Video Plan' : 'Build Plan'}</span>
                              </div>
                              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                                {msg.planData.title}
                              </div>
                            </div>
                            {msg.planStatus && msg.planStatus !== 'awaiting' && (
                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium ${
                                  msg.planStatus === 'done'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-lime-400'
                                    : msg.planStatus === 'building'
                                      ? 'bg-lime-400/25 text-neutral-900 dark:text-lime-300'
                                      : 'bg-neutral-200/80 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                                }`}
                              >
                                {msg.planStatus === 'done'
                                  ? 'Built'
                                  : msg.planStatus === 'building'
                                    ? 'Building...'
                                    : 'Skipped'}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {msg.planData.summary}
                          </p>

                          {msg.planData.files.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {msg.planData.files.map((fileName) => (
                                <span
                                  key={fileName}
                                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2 py-0.5 font-mono text-[10.5px] text-neutral-700 dark:text-neutral-300"
                                >
                                  <FileCode2 className="h-3 w-3 opacity-60" />
                                  {fileName}
                                </span>
                              ))}
                            </div>
                          )}

                          {msg.planData.steps.length > 0 && (
                            <ol className="space-y-1 pt-0.5 text-xs text-neutral-700 dark:text-neutral-300">
                              {msg.planData.steps.map((stepText, sIdx) => (
                                <li key={sIdx} className="flex items-start gap-2">
                                  <span className="font-mono text-[10.5px] text-neutral-400 mt-0.5 w-4 shrink-0">
                                    {sIdx + 1}.
                                  </span>
                                  <span>{stepText}</span>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>

                        {msg.planStatus === 'awaiting' && msg.planData.questions.length > 0 && (
                          <div className="space-y-3">
                            {msg.planData.questions.map((q) => {
                              const currentVal = planDrafts[msg.id]?.[q.id] ?? '';
                              return (
                                <div key={q.id} className="space-y-1.5">
                                  <div className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
                                    {q.question}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {q.options.map((opt) => {
                                      const selected = currentVal === opt;
                                      return (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() => selectPlanOption(msg.id, q.id, opt)}
                                          className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                            selected
                                              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-lime-400 dark:bg-lime-400 dark:text-neutral-950 font-medium'
                                              : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-500'
                                          }`}
                                        >
                                          {opt}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {q.allowCustom && (
                                    <input
                                      type="text"
                                      value={q.options.includes(currentVal) ? '' : currentVal}
                                      onChange={(e) => selectPlanOption(msg.id, q.id, e.target.value)}
                                      placeholder="Or type your own preference..."
                                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2.5 py-1.5 text-xs placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 dark:focus:border-neutral-600"
                                    />
                                  )}
                                </div>
                              );
                            })}

                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  onStartPlanBuild?.(msg.id, planDrafts[msg.id] ?? {}, false)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-lime-400 dark:text-neutral-950 px-3.5 py-1.5 text-xs font-semibold hover:opacity-90"
                              >
                                {msg.planData.kind === 'video' ? (
                                  <Film className="h-3.5 w-3.5" />
                                ) : (
                                  <Code2 className="h-3.5 w-3.5" />
                                )}
                                {msg.planData.kind === 'video'
                                  ? 'Start Creating Video'
                                  : 'Start Building'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onStartPlanBuild?.(msg.id, {}, true)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                              >
                                Skip & Build Now
                              </button>
                            </div>
                          </div>
                        )}

                        {msg.planStatus &&
                          msg.planStatus !== 'awaiting' &&
                          msg.planAnswers &&
                          Object.keys(msg.planAnswers).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {Object.entries(msg.planAnswers).map(([k, v]) => (
                                <span
                                  key={k}
                                  className="rounded-md bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 border border-neutral-200 dark:border-neutral-800"
                                >
                                  {k}:{' '}
                                  <span className="text-neutral-800 dark:text-neutral-200 font-medium">
                                    {v}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                      </div>
                    )}

                    {msg.actionView && msg.actionLabel && !msg.codeTabId && (
                      <button
                        type="button"
                        onClick={() => onNavigate(msg.actionView!)}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity"
                      >
                        {msg.actionLabel}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {!isUser && (msg.liveStatus || msg.codeTabId) && (
                      <div className="mt-3 pt-2.5 border-t border-neutral-200/80 dark:border-neutral-800/80 flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center gap-1.5 text-[11.5px] min-w-0 text-neutral-600 dark:text-neutral-400">
                          {msg.liveBusy ? (
                            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-lime-600 dark:text-lime-400" />
                          ) : msg.isError ? (
                            <AlertCircle className="h-3 w-3 shrink-0 text-red-500" />
                          ) : (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                          )}
                          <span className="truncate font-medium">
                            {msg.liveStatus ||
                              (msg.codeTabKind === 'video' ? 'Video & code ready' : 'Code ready')}
                          </span>
                        </div>

                        {msg.codeTabId && (
                          <button
                            type="button"
                            onClick={() => onOpenCodeTab?.(msg.codeTabId!)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-2.5 py-1 text-[11.5px] font-medium hover:opacity-90 shrink-0"
                          >
                            {msg.codeTabKind === 'video' ? (
                              <Film className="h-3.5 w-3.5" />
                            ) : (
                              <Code2 className="h-3.5 w-3.5" />
                            )}
                            {msg.codeTabKind === 'video'
                              ? msg.liveBusy
                                ? 'Watch Video Code'
                                : 'Open Video Tab'
                              : msg.liveBusy
                                ? 'Watch Code Live'
                                : 'View Code'}
                          </button>
                        )}
                      </div>
                    )}

                    {!isUser && (
                      <div className="mt-2 pt-2 border-t border-neutral-200/70 dark:border-neutral-800/70 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
                            title="Copy reply"
                          >
                            {copiedId === msg.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedId === msg.id ? 'Copied' : 'Copy'}
                          </button>
                          {(() => {
                            const msgIndex = messages.findIndex((m) => m.id === msg.id);
                            const prevUser = msgIndex > 0 ? [...messages.slice(0, msgIndex)].reverse().find((m) => m.role === 'user') : undefined;
                            if (!prevUser || !msg.isError) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => submit(prevUser.text)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white disabled:opacity-40"
                                title="Retry last prompt"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Retry
                              </button>
                            );
                          })()}
                        </div>
                        <span className="text-[11px] text-neutral-400 font-mono tabular-nums">
                          {msg.time}
                        </span>
                      </div>
                    )}

                    {isUser && (
                      <div className="mt-1 text-[11px] opacity-65 font-mono tabular-nums text-right">
                        {msg.time}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="relative z-10 border-t border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-950/95 backdrop-blur-sm px-4 sm:px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mx-auto flex w-full max-w-3xl items-end gap-2"
        >
          {micAllowed && (
            <button
              type="button"
              onClick={toggleVoice}
              title={listening ? t.chat.voiceStop : t.chat.voiceStart}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                listening
                  ? 'bg-neutral-900 border-neutral-900 text-white dark:bg-white dark:border-white dark:text-neutral-900'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={t.chat.placeholder}
            disabled={isBusy}
            className="flex-1 min-h-[44px] max-h-40 py-2.5 px-4 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-sm leading-relaxed text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white resize-none"
          />
          <button
            type="submit"
            disabled={isBusy || !input.trim()}
            className="inline-flex h-11 items-center justify-center gap-2 px-4 sm:px-5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">{t.chat.send}</span>
          </button>
        </form>
        <div className="mx-auto mt-1.5 w-full max-w-3xl text-center text-[11px] text-neutral-400 dark:text-neutral-500">
          Enter to send · Shift+Enter for new line · Ctrl+K for commands
        </div>
      </div>
    </div>
  );
}
