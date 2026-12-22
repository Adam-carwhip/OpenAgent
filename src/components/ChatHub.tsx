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
} from 'lucide-react';
import { ChatMessage, LiveBackgroundId, OsAction, ProviderId, ThemeMode, ViewId, WallpaperDim } from '../types';
import { getCopy } from '../lib/i18n';
import { PROVIDER_BRANDS } from '../lib/providerTheme';
import { ProviderLogo } from './ProviderLogo';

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
  onNavigate: (view: ViewId) => void;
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
  onNavigate,
  onRunOsAction,
  onRunAllOsActions,
  micAllowed,
}: ChatHubProps) {
  const t = getCopy();
  const brand = PROVIDER_BRANDS[provider];
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isBusy]);

  const submit = (text?: string) => {
    const clean = (text ?? input).trim();
    if (!clean || isBusy) return;
    setInput('');
    onSend(clean);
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
    if (category === 'media') return <Film className="h-3.5 w-3.5" />;
    return <Sparkles className="h-3.5 w-3.5" />;
  };

  const osActionIcon = (type: OsAction['type']) => {
    if (type === 'open_url') return <Globe className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'open_app') return <Monitor className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'run_command') return <Terminal className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'write_file') return <FileCode2 className="h-3.5 w-3.5 shrink-0" />;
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
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-neutral-200/70 dark:border-neutral-800/70 bg-white/65 dark:bg-neutral-950/60 backdrop-blur-md flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${brand.borderSelected} ${brand.softBg} ${brand.text} hover:opacity-90`}
            title="Switch AI model in Settings"
          >
            <ProviderLogo provider={provider} size="xs" />
            <span className="max-w-[140px] truncate">{modelLabel || brand.label}</span>
          </button>
          <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
            <span>{bridgeConnected ? 'PC bridge connected' : 'PC bridge offline'}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleSkydiveMode}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              skydiveMode
                ? 'anim-sheen bg-lime-400 text-neutral-950 shadow-sm hover:bg-lime-300'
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
          <button
            type="button"
            onClick={() => onNavigate('hack')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
          >
            Toolkit
          </button>
          <button
            type="button"
            onClick={() => onNavigate('terminal')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
          >
            <Terminal className="h-3 w-3" />
            Terminal
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap"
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
                    className="anim-msg-enter group p-4 rounded-xl bg-white/90 dark:bg-neutral-950/85 backdrop-blur-sm border border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 hover:-translate-y-0.5 transition-all text-sm text-neutral-800 dark:text-neutral-200 flex items-start justify-between gap-3"
                    style={{ animationDelay: `${idx * 55}ms` }}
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
                  className={`anim-msg-enter flex ${isUser ? 'justify-end' : 'justify-start'}`}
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

                    <div className="whitespace-pre-wrap">{msg.text}</div>

                    {msg.steps && msg.steps.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                        {msg.steps.map((step, i) => (
                          <div key={i} className="flex items-center gap-2.5 text-xs">
                            {step.status === 'done' ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-neutral-900 dark:text-white" />
                            ) : step.status === 'running' ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-neutral-700 dark:text-neutral-300" />
                            ) : step.status === 'error' ? (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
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
                                className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {osActionIcon(act.type)}
                                  <div className="min-w-0">
                                    <div className="font-medium truncate">{act.label}</div>
                                    <div className="font-mono text-[11px] text-neutral-500 truncate">
                                      {act.type}: {act.value}
                                    </div>
                                    {act.result && (
                                      <div
                                        className={`mt-0.5 text-[11px] ${
                                          act.status === 'error'
                                            ? 'text-red-600 dark:text-red-400'
                                            : 'text-neutral-600 dark:text-neutral-300'
                                        }`}
                                      >
                                        {act.result}
                                      </div>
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

                    {msg.actionView && msg.actionLabel && (
                      <button
                        type="button"
                        onClick={() => onNavigate(msg.actionView!)}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity"
                      >
                        {msg.actionLabel}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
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

      <div className="relative z-10 border-t border-neutral-200/80 dark:border-neutral-800/80 bg-white/90 dark:bg-neutral-950/90 backdrop-blur-sm px-4 sm:px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mx-auto flex w-full max-w-3xl items-center gap-2"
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
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.chat.placeholder}
            disabled={isBusy}
            className="flex-1 h-11 px-4 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white transition-shadow"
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
      </div>
    </div>
  );
}
