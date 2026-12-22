import { useEffect, useRef, useState } from 'react';
import {
  Send,
  MousePointerClick,
  ArrowUp,
  ArrowDown,
  Smartphone,
  Terminal,
  Globe,
  Code2,
  FolderOpen,
  Check,
  Wifi,
  WifiOff,
  X,
  Mic,
  MicOff,
} from 'lucide-react';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface MobileRemoteViewProps {
  pairCode: string;
  onExit: () => void;
}

export function MobileRemoteView({ pairCode, onExit }: MobileRemoteViewProps) {
  const [connected, setConnected] = useState(false);
  const [desktopOnline, setDesktopOnline] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [command, setCommand] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [statusText, setStatusText] = useState('');
  const [sentFlash, setSentFlash] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [cursor, setCursor] = useState({ x: 50, y: 50 });
  const padRef = useRef<HTMLDivElement | null>(null);
  const lastMoveSent = useRef(0);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const url = `/api/pair/${encodeURIComponent(pairCode)}/stream?role=mobile`;
    const es = new EventSource(url);

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'status') {
          if (typeof msg.payload?.desktopCount === 'number') {
            setDesktopOnline(msg.payload.desktopCount > 0);
          }
          if (typeof msg.payload?.bridgeConnected === 'boolean') {
            setBridgeConnected(msg.payload.bridgeConnected);
          }
          if (msg.payload?.state) {
            if (typeof msg.payload.state.lastReply === 'string') setLastReply(msg.payload.state.lastReply);
            if (typeof msg.payload.state.status === 'string') setStatusText(msg.payload.state.status);
            if (typeof msg.payload.state.bridgeConnected === 'boolean') setBridgeConnected(msg.payload.state.bridgeConnected);
          }
          if (typeof msg.payload?.status === 'string') setStatusText(msg.payload.status);
        } else if (msg.type === 'reply' && typeof msg.payload?.text === 'string') {
          setLastReply(msg.payload.text);
        }
      } catch {
        // ignore malformed event
      }
    };

    fetch(`/api/pair/${encodeURIComponent(pairCode)}/state`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setDesktopOnline(data.desktopCount > 0);
        setBridgeConnected(Boolean(data.state?.bridgeConnected));
        if (data.state?.lastReply) setLastReply(data.state.lastReply);
        if (data.state?.status) setStatusText(data.state.status);
      })
      .catch(() => undefined);

    return () => es.close();
  }, [pairCode]);

  const send = async (type: 'cursor' | 'click' | 'scroll' | 'prompt' | 'action' | 'nav', payload: Record<string, unknown>) => {
    try {
      await fetch(`/api/pair/${encodeURIComponent(pairCode)}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: 'mobile', type, payload }),
      });
    } catch {
      // ignore network error
    }
  };

  const handlePadMove = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(2, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(4, Math.min(94, ((clientY - rect.top) / rect.height) * 100));
    setCursor({ x, y });
    const now = Date.now();
    if (now - lastMoveSent.current > 60) {
      lastMoveSent.current = now;
      send('cursor', { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });
    }
  };

  const submitCommand = (overrideText?: string) => {
    const text = (overrideText ?? command).trim();
    if (!text) return;
    setCommand('');
    send('prompt', { text });
    setSentFlash(true);
    setTimeout(() => setSentFlash(false), 1200);
  };

  const toggleVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceNote('Direct voice recognition unavailable here — use your keyboard microphone.');
      return;
    }
    setVoiceNote('');
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        submitCommand(transcript);
        setVoiceNote(`Sent voice command: "${transcript}"`);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setVoiceNote('Could not capture audio — check mic permission.');
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const quickApps = [
    { app: 'code', label: 'VS Code', icon: Code2 },
    { app: 'chrome', label: 'Chrome', icon: Globe },
    { app: 'terminal', label: 'Terminal', icon: Terminal },
    { app: 'explorer', label: 'Files', icon: FolderOpen },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      <header className="h-14 shrink-0 px-4 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="h-4 w-4 shrink-0" />
          <span className="font-semibold text-sm truncate">OpenAgent Remote</span>
          <span className="text-xs font-mono text-neutral-500">· {pairCode}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400">
            {connected && desktopOnline ? (
              <>
                <Wifi className="h-3.5 w-3.5" />
                Linked
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                Waiting
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onExit}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300"
            aria-label="Exit remote mode"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col gap-4 p-4 max-w-lg w-full mx-auto">
        <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 px-1">
          <span>
            {bridgeConnected
              ? 'PC bridge active — real apps ready'
              : 'Browser linked — run bridge for native OS apps'}
          </span>
          {statusText && <span className="font-mono">{statusText}</span>}
        </div>

        <div
          ref={padRef}
          onPointerMove={(e) => {
            if (e.buttons === 1 || e.pointerType === 'touch') {
              handlePadMove(e.clientX, e.clientY);
            }
          }}
          onPointerDown={(e) => {
            handlePadMove(e.clientX, e.clientY);
            send('click', { button: 'left' });
          }}
          className="relative flex-1 min-h-[240px] rounded-2xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 touch-none select-none flex items-center justify-center text-center p-4"
        >
          <span className="text-xs text-neutral-400 pointer-events-none">
            Drag here to move the desktop cursor, tap to click
          </span>
          <span
            className="pointer-events-none absolute h-4 w-4 rounded-full bg-neutral-900 dark:bg-white shadow"
            style={{ left: `${cursor.x}%`, top: `${cursor.y}%`, transform: 'translate(-50%, -50%)' }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => send('click', { button: 'left' })}
            className="h-12 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <MousePointerClick className="h-4 w-4" />
            Click
          </button>
          <button
            type="button"
            onClick={() => send('scroll', { dir: 'up' })}
            className="h-12 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <ArrowUp className="h-4 w-4" />
            Up
          </button>
          <button
            type="button"
            onClick={() => send('scroll', { dir: 'down' })}
            className="h-12 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <ArrowDown className="h-4 w-4" />
            Down
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {quickApps.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.app}
                type="button"
                onClick={() => send('action', { type: 'open_app', value: item.app, label: `Open ${item.label}` })}
                className="h-14 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col items-center justify-center gap-1 text-[11px] font-medium"
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {lastReply && (
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed max-h-28 overflow-y-auto">
            {lastReply}
          </div>
        )}

        {voiceNote && (
          <div className="text-xs text-neutral-600 dark:text-neutral-400 px-1">{voiceNote}</div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitCommand();
          }}
          className="flex items-center gap-2 pt-1"
        >
          <button
            type="button"
            onClick={toggleVoice}
            className={`h-12 w-12 shrink-0 rounded-xl border flex items-center justify-center transition-colors ${
              listening
                ? 'bg-neutral-900 border-neutral-900 text-white dark:bg-white dark:border-white dark:text-neutral-900'
                : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200'
            }`}
            aria-label="Voice command"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Speak or type a command..."
            className="flex-1 h-12 px-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
          />
          <button
            type="submit"
            className="h-12 w-12 shrink-0 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center"
            aria-label="Send"
          >
            {sentFlash ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </main>
    </div>
  );
}
