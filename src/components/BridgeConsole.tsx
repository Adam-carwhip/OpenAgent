import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  Download,
  Copy,
  Check,
  MousePointerClick,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Code2,
  Globe,
  Terminal,
  FolderOpen,
  Wifi,
  WifiOff,
  ExternalLink,
} from 'lucide-react';
import { getCopy } from '../lib/i18n';
import {
  COMPANION_BRIDGE_SCRIPT,
  COMPANION_ENV_EXAMPLE,
  downloadTextFile,
} from '../lib/bridgeScript';
import {
  CPP_CMAKE_LISTS,
  CPP_NATIVE_CORE,
  RUST_CARGO_TOML,
  RUST_MAIN_RS,
} from '../lib/nativeCoreFiles';

interface BridgeConsoleProps {
  pairCode: string;
  mobileCount: number;
  bridgeConnected: boolean;
  bridgeInfo: string;
  cursorX: number;
  cursorY: number;
  onRefreshPair: () => void;
  onCheckBridge: () => void;
  onExecuteBridgeAction: (type: string, value: string) => Promise<{ ok: boolean; msg: string }>;
  onMoveCursor: (x: number, y: number, label?: string) => void;
  onPulseClick: () => void;
}

export function BridgeConsole({
  pairCode,
  mobileCount,
  bridgeConnected,
  bridgeInfo,
  cursorX,
  cursorY,
  onRefreshPair,
  onCheckBridge,
  onExecuteBridgeAction,
  onMoveCursor,
  onPulseClick,
}: BridgeConsoleProps) {
  const t = getCopy();
  const padRef = useRef<HTMLDivElement | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState('');

  const pairUrl = pairCode ? `${window.location.origin}/?pair=${pairCode}` : window.location.origin;

  const handlePointer = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = Math.max(2, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(4, Math.min(94, ((clientY - rect.top) / rect.height) * 100));
    onMoveCursor(Number(xPct.toFixed(1)), Number(yPct.toFixed(1)), 'Remote');
  };

  const copyCommand = () => {
    navigator.clipboard?.writeText('node openagent-bridge.mjs').catch(() => undefined);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const copyUrl = () => {
    navigator.clipboard?.writeText(pairUrl).catch(() => undefined);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const launchRealApp = async (app: string, label: string) => {
    setLaunchFeedback(`Launching ${label}...`);
    const res = await onExecuteBridgeAction('open_app', app);
    setLaunchFeedback(res.msg);
  };

  return (
    <div className="h-full overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-6">
        <div className="border-b border-neutral-200 dark:border-neutral-800 pb-5">
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
            {t.bridge.title}
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
            {t.bridge.subtitle}
          </p>
        </div>

        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6">
          <div className="flex flex-col md:flex-row items-center gap-6">
            <div className="shrink-0 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white p-4">
              {pairCode ? (
                <QRCodeSVG
                  value={pairUrl}
                  size={176}
                  bgColor="#ffffff"
                  fgColor="#111111"
                  level="M"
                  includeMargin={false}
                />
              ) : (
                <div className="h-[176px] w-[176px] flex items-center justify-center text-xs text-neutral-400">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-4 text-center md:text-left">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>
                    {mobileCount > 0 ? `Phone connected (${mobileCount})` : 'Waiting for phone scan'}
                  </span>
                  {pairCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-neutral-900 dark:text-white">
                        {pairCode}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                  Scan QR to control from your phone
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
                  Scan with your phone camera to open the live remote trackpad, voice/text command bar, and real app launcher right inside your mobile browser.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                <button
                  type="button"
                  onClick={copyUrl}
                  className="inline-flex h-10 items-center gap-1.5 px-4 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? t.common.copied : 'Copy mobile link'}
                </button>
                <a
                  href={pairUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 px-4 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview remote
                </a>
                <button
                  type="button"
                  onClick={onRefreshPair}
                  className="inline-flex h-10 items-center gap-1.5 px-3 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  New code
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {t.bridge.localTitle}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                {bridgeConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {bridgeConnected ? 'Connected' : 'Offline'}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {t.bridge.localNote}
            </p>

            {bridgeInfo && (
              <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate">
                {bridgeInfo}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-950 px-3.5 py-2.5 text-xs font-mono text-neutral-100">
              <code>node openagent-bridge.mjs</code>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex items-center gap-1 text-neutral-300 hover:text-white"
              >
                {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCmd ? t.common.copied : t.common.copy}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadTextFile('openagent-bridge.mjs', COMPANION_BRIDGE_SCRIPT, 'text/javascript')}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                {t.bridge.downloadScript}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('.env.example', COMPANION_ENV_EXAMPLE)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <Download className="h-3.5 w-3.5" />
                {t.bridge.downloadEnv}
              </button>
            </div>

            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-neutral-500 dark:text-neutral-400">
                  Test launching a real app
                </span>
                <button
                  type="button"
                  onClick={onCheckBridge}
                  className="underline underline-offset-4 text-neutral-700 dark:text-neutral-300"
                >
                  Recheck
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { app: 'code', label: 'VS Code', icon: Code2 },
                  { app: 'chrome', label: 'Chrome', icon: Globe },
                  { app: 'terminal', label: 'Terminal', icon: Terminal },
                  { app: 'explorer', label: 'Files', icon: FolderOpen },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.app}
                      type="button"
                      onClick={() => launchRealApp(item.app, item.label)}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {launchFeedback && (
                <div className="text-xs text-neutral-600 dark:text-neutral-400">{launchFeedback}</div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {t.bridge.trackpadTitle}
              </div>
              <span className="text-xs font-mono tabular-nums text-neutral-500">
                {Math.round(cursorX)}% · {Math.round(cursorY)}%
              </span>
            </div>

            <div
              ref={padRef}
              onPointerMove={(e) => {
                if (e.buttons === 1 || e.pointerType === 'touch') {
                  handlePointer(e.clientX, e.clientY);
                }
              }}
              onPointerDown={(e) => {
                handlePointer(e.clientX, e.clientY);
                onPulseClick();
              }}
              className="relative h-56 w-full rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-900/70 touch-none select-none cursor-crosshair flex items-center justify-center p-4 text-center"
            >
              <span className="text-xs text-neutral-500 dark:text-neutral-400 pointer-events-none">
                {t.bridge.trackpadHint}
              </span>
              <span
                className="pointer-events-none absolute h-3.5 w-3.5 rounded-full bg-neutral-900 dark:bg-white shadow"
                style={{ left: `${cursorX}%`, top: `${cursorY}%`, transform: 'translate(-50%, -50%)' }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onPulseClick}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90"
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                {t.bridge.clickBtn}
              </button>
              <button
                type="button"
                onClick={() => onMoveCursor(cursorX, Math.max(8, cursorY - 12), 'Scroll')}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <ArrowUp className="h-3.5 w-3.5" />
                {t.bridge.scrollUp}
              </button>
              <button
                type="button"
                onClick={() => onMoveCursor(cursorX, Math.min(88, cursorY + 12), 'Scroll')}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                {t.bridge.scrollDown}
              </button>
            </div>
          </div>
        </div>

        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Native Rust & C++ Desktop Core
            </h2>
            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-3xl">
              This web UI connects directly to port 4747. Download the native Rust (axum + enigo) and C++20 starter files below to compile a fast desktop core on Windows, macOS, or Linux using this exact same calm UI.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => downloadTextFile('Cargo.toml', RUST_CARGO_TOML)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-mono hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Cargo.toml
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('main.rs', RUST_MAIN_RS)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-mono hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              main.rs
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('CMakeLists.txt', CPP_CMAKE_LISTS)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-mono hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <Download className="h-3.5 w-3.5" />
              CMakeLists.txt
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('native_core.cpp', CPP_NATIVE_CORE)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-mono hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <Download className="h-3.5 w-3.5" />
              native_core.cpp
            </button>
          </div>
          <div className="text-[11px] font-mono text-neutral-500">
            cargo run --release &nbsp;·&nbsp; cmake -B build && cmake --build build
          </div>
        </section>
      </div>
    </div>
  );
}
