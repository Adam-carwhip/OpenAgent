import { useEffect, useRef, useState } from 'react';
import {
  Terminal,
  Play,
  Copy,
  Check,
  Trash2,
  Download,
  Film,
  Loader2,
  ArrowLeft,
  Save,
  Sparkles,
  Languages,
} from 'lucide-react';
import { ModelId, ProviderId, ViewId } from '../types';
import { downloadTextFile } from '../lib/bridgeScript';

interface TerminalPanelProps {
  provider: ProviderId;
  model: ModelId;
  bridgeConnected: boolean;
  onExecuteBridgeAction: (type: string, value: string, content?: string) => Promise<{ ok: boolean; msg: string }>;
  onNavigate: (view: ViewId) => void;
}

type TerminalTab = 'shell' | 'video';
type VideoEngine = 'remotion' | 'hyperframes' | 'threejs' | 'ffmpeg';

interface LogEntry {
  id: string;
  cmd: string;
  output: string;
  ok: boolean;
  time: string;
}

interface GeneratedVideo {
  title: string;
  summary: string;
  filename: string;
  code: string;
  installCommands: string[];
  renderCommand: string;
  cameraAndStyleNotes: string[];
}

const PRESET_COMMANDS: Array<{ label: string; cmd: string }> = [
  { label: 'UTF-8 Test', cmd: 'echo "UTF-8 OK — مرحبا بالعالم — 日本語 — 🚀"' },
  { label: 'Remotion Studio', cmd: 'npx remotion studio' },
  { label: 'Hyperframes', cmd: 'npx hyperframes@latest --help' },
  { label: 'FFmpeg Check', cmd: 'ffmpeg -version' },
  { label: 'Three.js Init', cmd: 'npm install three @types/three' },
  { label: 'Node Version', cmd: 'node -v' },
  { label: 'Rust Check', cmd: 'cargo check' },
  { label: 'Git Status', cmd: 'git status' },
];

export function TerminalPanel({
  provider,
  model,
  bridgeConnected,
  onExecuteBridgeAction,
  onNavigate,
}: TerminalPanelProps) {
  const [tab, setTab] = useState<TerminalTab>('shell');

  // Terminal state
  const [cmdInput, setCmdInput] = useState('');
  const [multiline, setMultiline] = useState(false);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 'welcome',
      cmd: 'openagent-utf8-terminal --ready',
      ok: true,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      output:
        'OpenAgent Multi-Language UTF-8 Terminal ready.\nSupports Arabic (العربية), English, CJK, emojis, and multi-line paste cleanly — unlike Windows CMD.\nConnect the local PC bridge (QR tab) to run commands directly on your computer.',
    },
  ]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  // Pro Video Studio state
  const [engine, setEngine] = useState<VideoEngine>('remotion');
  const [videoPrompt, setVideoPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [resolution, setResolution] = useState<'1080p' | '4k'>('1080p');
  const [fps, setFps] = useState<30 | 60>(60);
  const [durationSec, setDurationSec] = useState(20);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [videoResult, setVideoResult] = useState<GeneratedVideo | null>(null);
  const [saveFeedback, setSaveFeedback] = useState('');

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs, running]);

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const runCommand = async (raw?: string) => {
    const clean = (raw ?? cmdInput).trim();
    if (!clean || running) return;
    if (!raw) setCmdInput('');
    setHistory((prev) => [clean, ...prev.slice(0, 49)]);
    setHistIdx(-1);
    setRunning(true);

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (!bridgeConnected) {
      setLogs((prev) => [
        ...prev,
        {
          id: `l-${Date.now()}`,
          cmd: clean,
          ok: false,
          time,
          output:
            'Local PC bridge is offline. Open QR tab, download the updated openagent-bridge.mjs (UTF-8 enabled), and run: node openagent-bridge.mjs',
        },
      ]);
      setRunning(false);
      return;
    }

    const res = await onExecuteBridgeAction('run_command', clean);
    setLogs((prev) => [
      ...prev,
      {
        id: `l-${Date.now()}`,
        cmd: clean,
        ok: res.ok,
        time,
        output: res.msg || (res.ok ? '(completed with no output)' : 'Command failed'),
      },
    ]);
    setRunning(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (!multiline) {
      if (e.key === 'Enter') {
        e.preventDefault();
        runCommand();
      } else if (e.key === 'ArrowUp' && history.length > 0) {
        e.preventDefault();
        const next = Math.min(history.length - 1, histIdx + 1);
        setHistIdx(next);
        setCmdInput(history[next]);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (histIdx <= 0) {
          setHistIdx(-1);
          setCmdInput('');
        } else {
          const next = histIdx - 1;
          setHistIdx(next);
          setCmdInput(history[next]);
        }
      }
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      runCommand();
    }
  };

  const generateProVideo = async () => {
    const clean = videoPrompt.trim();
    if (!clean || videoBusy) return;
    setVideoBusy(true);
    setVideoError('');
    setSaveFeedback('');
    try {
      const res = await fetch('/api/agent/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          prompt: clean,
          aspectRatio,
          resolution,
          fps,
          durationSec,
          provider,
          model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Video generation failed');
      setVideoResult({
        title: String(data.title || 'Pro Video Project'),
        summary: String(data.summary || ''),
        filename: String(data.filename || 'src/ProVideo.tsx'),
        code: String(data.code || ''),
        installCommands: Array.isArray(data.installCommands) ? data.installCommands.map(String) : [],
        renderCommand: String(data.renderCommand || ''),
        cameraAndStyleNotes: Array.isArray(data.cameraAndStyleNotes) ? data.cameraAndStyleNotes.map(String) : [],
      });
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setVideoBusy(false);
    }
  };

  const saveVideoToPc = async () => {
    if (!videoResult) return;
    setSaveFeedback('Saving...');
    const res = await onExecuteBridgeAction('write_file', videoResult.filename, videoResult.code);
    setSaveFeedback(res.msg);
  };

  const sendCommandToTerminal = (cmd: string) => {
    setTab('shell');
    runCommand(cmd);
  };

  const exportLog = () => {
    const text = logs.map((l) => `[${l.time}] $ ${l.cmd}\n${l.output}\n`).join('\n---\n');
    downloadTextFile('openagent-terminal-log.txt', text);
  };

  return (
    <div className="h-full overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white mb-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Agent
            </button>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Terminal className="h-5 w-5" />
              Pro Terminal &amp; Video Studio
            </h1>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Full UTF-8 multi-language terminal (Arabic, English, any script) + AI generator for Remotion, Hyperframes, Three.js, and FFmpeg.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-900 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTab('shell')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tab === 'shell'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              UTF-8 Terminal
            </button>
            <button
              type="button"
              onClick={() => setTab('video')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tab === 'video'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Pro Video Builder
            </button>
          </div>
        </div>

        {/* TAB 1: FULL UTF-8 MULTI-LANGUAGE TERMINAL */}
        {tab === 'shell' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                <Languages className="h-3.5 w-3.5" />
                <span>{bridgeConnected ? 'Connected to local PC (UTF-8 / chcp 65001)' : 'PC bridge offline — open QR tab to connect'}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMultiline((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                    multiline
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {multiline ? 'Multi-line ON' : 'Multi-line'}
                </button>
                <button
                  type="button"
                  onClick={exportLog}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {PRESET_COMMANDS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => runCommand(p.cmd)}
                  disabled={running}
                  className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Terminal Output Window */}
            <div className="rounded-2xl border border-neutral-800 bg-neutral-950 text-neutral-100 overflow-hidden flex flex-col">
              <div className="h-9 px-4 border-b border-neutral-800 flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span>openagent-workspace · UTF-8 (All Languages)</span>
                <button
                  type="button"
                  onClick={() => copyText('all-logs', logs.map((l) => `$ ${l.cmd}\n${l.output}`).join('\n\n'))}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  {copiedId === 'all-logs' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedId === 'all-logs' ? 'Copied' : 'Copy all'}
                </button>
              </div>

              <div className="p-4 space-y-4 min-h-[300px] max-h-[460px] overflow-y-auto font-mono text-xs leading-relaxed">
                {logs.length === 0 ? (
                  <div className="text-neutral-500">Terminal cleared. Type or paste any command in any language below.</div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="space-y-1">
                      <div className="flex items-start justify-between gap-2 text-emerald-400">
                        <span dir="auto" className="break-words whitespace-pre-wrap">
                          <span className="text-neutral-500 mr-2">[{entry.time}]</span>$ {entry.cmd}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(entry.id, entry.output)}
                          className="shrink-0 text-neutral-500 hover:text-white"
                          aria-label="Copy output"
                        >
                          {copiedId === entry.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        </button>
                      </div>
                      <pre
                        dir="auto"
                        className={`whitespace-pre-wrap break-words pl-2 border-l-2 ${
                          entry.ok ? 'border-neutral-800 text-neutral-200' : 'border-red-700 text-red-300'
                        }`}
                      >
                        {entry.output}
                      </pre>
                    </div>
                  ))
                )}
                {running && (
                  <div className="inline-flex items-center gap-2 text-neutral-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Running command...
                  </div>
                )}
                <div ref={logEndRef} />
              </div>

              {/* Input Row */}
              <div className="border-t border-neutral-800 bg-neutral-900/70 p-3 flex items-end gap-2">
                {multiline ? (
                  <textarea
                    dir="auto"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={4}
                    placeholder="Type or paste multi-line commands in ANY language (Arabic, English, etc.) — press Ctrl+Enter to run..."
                    className="flex-1 rounded-xl bg-neutral-950 border border-neutral-700 px-3 py-2 text-xs font-mono text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-neutral-400 resize-y"
                  />
                ) : (
                  <input
                    type="text"
                    dir="auto"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type or paste command in any language (↑/↓ history, Enter to run)..."
                    className="flex-1 h-10 rounded-xl bg-neutral-950 border border-neutral-700 px-3 text-xs font-mono text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-neutral-400"
                  />
                )}
                <button
                  type="button"
                  onClick={() => runCommand()}
                  disabled={running || !cmdInput.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 px-4 rounded-xl bg-white text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-40"
                >
                  {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Run
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PRO VIDEO BUILDER */}
        {tab === 'video' && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { id: 'remotion', label: 'Remotion', desc: 'React TSX video' },
                  { id: 'hyperframes', label: 'Hyperframes', desc: 'HTML/CSS motion' },
                  { id: 'threejs', label: 'Three.js', desc: '3D WebGL scene' },
                  { id: 'ffmpeg', label: 'FFmpeg', desc: 'Cinema CLI pipeline' },
                ] as const).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEngine(item.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      engine === item.id
                        ? 'border-neutral-900 dark:border-white bg-neutral-100 dark:bg-neutral-900 ring-1 ring-neutral-900 dark:ring-white'
                        : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">{item.label}</div>
                    <div className="text-[11px] text-neutral-500">{item.desc}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16' | '1:1')}
                  className="h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs outline-none"
                  aria-label="Aspect ratio"
                >
                  <option value="16:9">16:9 (YouTube / Cinema)</option>
                  <option value="9:16">9:16 (Reels / TikTok)</option>
                  <option value="1:1">1:1 (Square)</option>
                </select>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as '1080p' | '4k')}
                  className="h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs outline-none"
                  aria-label="Resolution"
                >
                  <option value="1080p">1080p Full HD</option>
                  <option value="4k">4K Ultra HD</option>
                </select>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as 30 | 60)}
                  className="h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs outline-none"
                  aria-label="FPS"
                >
                  <option value={60}>60 FPS (Smooth)</option>
                  <option value={30}>30 FPS (Filmic)</option>
                </select>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Math.max(5, Math.min(180, Number(e.target.value) || 20)))}
                  className="h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs outline-none"
                  aria-label="Duration in seconds"
                  placeholder="Seconds"
                />
              </div>

              <textarea
                dir="auto"
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                rows={4}
                placeholder="Describe your video in Arabic, English, or any language (e.g. Cinematic 4K product launch intro with bold animated titles, smooth zoom, dark gold lighting, and rhythmic cuts)..."
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3.5 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none resize-y"
              />

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[11px] text-neutral-500">
                  Generates complete production code ready to save and render locally via bridge or Terminal.
                </span>
                <button
                  type="button"
                  onClick={generateProVideo}
                  disabled={videoBusy || !videoPrompt.trim()}
                  className="inline-flex h-10 items-center gap-2 px-5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40"
                >
                  {videoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Generate Pro Video
                </button>
              </div>
              {videoError && <div className="text-xs text-red-600 dark:text-red-400">{videoError}</div>}
            </section>

            {videoResult && (
              <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{videoResult.title}</h2>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">{videoResult.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => downloadTextFile(videoResult.filename.split('/').pop() || 'video-code.txt', videoResult.code)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={saveVideoToPc}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save to PC
                    </button>
                  </div>
                </div>
                {saveFeedback && (
                  <div className="text-xs font-mono text-neutral-600 dark:text-neutral-300">{saveFeedback}</div>
                )}

                {videoResult.cameraAndStyleNotes.length > 0 && (
                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3.5 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Directing &amp; Style Notes</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-neutral-700 dark:text-neutral-300">
                      {videoResult.cameraAndStyleNotes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-neutral-500">{videoResult.filename}</span>
                    <button
                      type="button"
                      onClick={() => copyText('video-code', videoResult.code)}
                      className="inline-flex items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white"
                    >
                      {copiedId === 'video-code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedId === 'video-code' ? 'Copied' : 'Copy code'}
                    </button>
                  </div>
                  <pre dir="ltr" className="rounded-xl bg-neutral-950 text-neutral-100 p-4 text-xs font-mono overflow-x-auto max-h-96">
                    <code>{videoResult.code}</code>
                  </pre>
                </div>

                {(videoResult.installCommands.length > 0 || videoResult.renderCommand) && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-neutral-500">Run in Built-in UTF-8 Terminal</div>
                    {videoResult.installCommands.map((cmd, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-950 px-3.5 py-2 text-xs font-mono text-neutral-100">
                        <code className="truncate">{cmd}</code>
                        <button
                          type="button"
                          onClick={() => sendCommandToTerminal(cmd)}
                          className="shrink-0 inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                        >
                          <Play className="h-3 w-3" />
                          Run
                        </button>
                      </div>
                    ))}
                    {videoResult.renderCommand && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-950 border border-emerald-800/60 px-3.5 py-2.5 text-xs font-mono text-emerald-300">
                        <code className="truncate">{videoResult.renderCommand}</code>
                        <button
                          type="button"
                          onClick={() => sendCommandToTerminal(videoResult.renderCommand)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-neutral-950 font-sans font-semibold text-[11px] hover:bg-emerald-400"
                        >
                          <Play className="h-3 w-3" />
                          Render
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
