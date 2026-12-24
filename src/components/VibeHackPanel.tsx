import { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Terminal,
  Wrench,
  Copy,
  Check,
  Loader2,
  Play,
  Code2,
  Hash,
  KeyRound,
  Braces,
  Regex,
  Globe,
  ArrowLeft,
} from 'lucide-react';
import { ModelId, ProviderId, ViewId } from '../types';
import { ErrorBanner } from './ErrorBanner';

interface VibeHackPanelProps {
  provider: ProviderId;
  model: ModelId;
  bridgeConnected: boolean;
  onExecuteBridgeAction: (type: string, value: string, content?: string) => Promise<{ ok: boolean; msg: string }>;
  onNavigate: (view: ViewId) => void;
}

type HackTab = 'studio' | 'utils' | 'vault';
type StudioMode = 'audit' | 'build' | 'harden';
type UtilTool = 'encode' | 'jwt' | 'hash' | 'regex' | 'json' | 'headers';

interface Finding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  title: string;
  detail: string;
  fix: string;
}

interface HackResult {
  title: string;
  summary: string;
  findings: Finding[];
  code: string;
  commands: string[];
}

const COMMAND_VAULT: Array<{ group: string; items: Array<{ label: string; cmd: string; note: string }> }> = [
  {
    group: 'Rust Game & Systems',
    items: [
      { label: 'Fast type check', cmd: 'cargo check', note: 'Verify types & lifetimes without full binary link' },
      { label: 'Strict lint audit', cmd: 'cargo clippy --all-targets -- -D warnings', note: 'Catch bugs, panics, and non-idiomatic code' },
      { label: 'Run unit tests', cmd: 'cargo test -- --nocapture', note: 'Execute tests with stdout visible' },
      { label: 'Release build', cmd: 'cargo build --release', note: 'Compile optimized native binary' },
    ],
  },
  {
    group: 'C++20 / Native Safety',
    items: [
      { label: 'Compile with ASan', cmd: 'g++ -std=c++20 -Wall -Wextra -fsanitize=address,undefined main.cpp -o app', note: 'Detect memory leaks & undefined behavior' },
      { label: 'CMake configure', cmd: 'cmake -B build -DCMAKE_BUILD_TYPE=Debug', note: 'Generate debug build files' },
      { label: 'CMake build', cmd: 'cmake --build build -j', note: 'Parallel native compile' },
    ],
  },
  {
    group: 'Web & API Diagnostics',
    items: [
      { label: 'Inspect HTTP headers', cmd: 'curl -sSI https://example.com', note: 'Check CSP, HSTS, X-Frame-Options, CORS' },
      { label: 'Dependency audit', cmd: 'npm audit', note: 'Scan package lockfile for known CVEs' },
      { label: 'TypeScript check', cmd: 'npx tsc --noEmit', note: 'Validate all TS types strictly' },
      { label: 'Open ports (Linux)', cmd: 'ss -tulpn', note: 'Inspect local listening sockets' },
      { label: 'Open ports (Windows)', cmd: 'netstat -ano', note: 'Inspect local listening sockets & PIDs' },
    ],
  },
];

const HEADER_CHECKS = [
  { key: 'strict-transport-security', label: 'HSTS (Strict-Transport-Security)', tip: 'Enforce HTTPS connections.' },
  { key: 'content-security-policy', label: 'Content-Security-Policy', tip: 'Mitigate XSS and script injection.' },
  { key: 'x-content-type-options', label: 'X-Content-Type-Options', tip: 'Set to nosniff to block MIME sniffing.' },
  { key: 'x-frame-options', label: 'X-Frame-Options', tip: 'Prevent clickjacking in iframes (DENY / SAMEORIGIN).' },
  { key: 'referrer-policy', label: 'Referrer-Policy', tip: 'Limit leaked referrer data.' },
  { key: 'permissions-policy', label: 'Permissions-Policy', tip: 'Restrict camera, mic, geolocation APIs.' },
];

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return decodeURIComponent(
    Array.from(atob(padded + '='.repeat(padLen)))
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
}

export function VibeHackPanel({
  provider,
  model,
  bridgeConnected,
  onExecuteBridgeAction,
  onNavigate,
}: VibeHackPanelProps) {
  const [tab, setTab] = useState<HackTab>('studio');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cmdFeedback, setCmdFeedback] = useState<Record<string, string>>({});

  // AI Studio state
  const [studioMode, setStudioMode] = useState<StudioMode>('audit');
  const [language, setLanguage] = useState('auto');
  const [studioInput, setStudioInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [result, setResult] = useState<HackResult | null>(null);

  // Utilities state
  const [util, setUtil] = useState<UtilTool>('encode');
  const [encodeInput, setEncodeInput] = useState('');
  const [encodeOutput, setEncodeOutput] = useState('');
  const [jwtInput, setJwtInput] = useState('');
  const [hashInput, setHashInput] = useState('');
  const [sha256, setSha256] = useState('');
  const [sha1, setSha1] = useState('');
  const [regexPattern, setRegexPattern] = useState('\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Z|a-z]{2,}\\b');
  const [regexFlags, setRegexFlags] = useState('g');
  const [regexText, setRegexText] = useState('Reach us at dev@openagent.local or sec@example.com');
  const [jsonInput, setJsonInput] = useState('{"mode":"hacking","tools":["audit","jwt","regex"]}');
  const [jsonOutput, setJsonOutput] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [headersInput, setHeadersInput] = useState(
    'Content-Type: text/html\nX-Content-Type-Options: nosniff\nAccess-Control-Allow-Origin: *'
  );

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const runStudio = async () => {
    const clean = studioInput.trim();
    if (!clean || loading) return;
    setLoading(true);
    setStudioError('');
    try {
      const res = await fetch('/api/agent/hack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: studioMode, language, input: clean, provider, model }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Request failed');
      setResult({
        title: String(data.title || 'Done'),
        summary: String(data.summary || ''),
        findings: Array.isArray(data.findings) ? data.findings : [],
        code: String(data.code || ''),
        commands: Array.isArray(data.commands) ? data.commands.map(String) : [],
      });
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const runOnPc = async (id: string, cmd: string) => {
    setCmdFeedback((prev) => ({ ...prev, [id]: 'Running...' }));
    const res = await onExecuteBridgeAction('run_command', cmd);
    setCmdFeedback((prev) => ({ ...prev, [id]: res.msg.slice(0, 180) }));
  };

  const computeHashes = async (text: string) => {
    setHashInput(text);
    if (!text) {
      setSha256('');
      setSha1('');
      return;
    }
    try {
      const buf = new TextEncoder().encode(text);
      const [h256, h1] = await Promise.all([
        crypto.subtle.digest('SHA-256', buf),
        crypto.subtle.digest('SHA-1', buf),
      ]);
      const toHex = (ab: ArrayBuffer) =>
        Array.from(new Uint8Array(ab))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      setSha256(toHex(h256));
      setSha1(toHex(h1));
    } catch {
      setSha256('Web Crypto unavailable');
      setSha1('');
    }
  };

  const jwtDecoded = useMemo(() => {
    const raw = jwtInput.trim();
    if (!raw) return null;
    const parts = raw.split('.');
    if (parts.length < 2) return { error: 'Not a valid 3-part JWT token.' };
    try {
      const header = JSON.parse(decodeBase64Url(parts[0]));
      const payload = JSON.parse(decodeBase64Url(parts[1]));
      const exp = typeof payload.exp === 'number' ? new Date(payload.exp * 1000) : null;
      const expired = exp ? exp.getTime() < Date.now() : false;
      return { header, payload, exp, expired };
    } catch {
      return { error: 'Could not decode base64url JWT segments.' };
    }
  }, [jwtInput]);

  const regexResult = useMemo(() => {
    if (!regexPattern) return { matches: [] as string[], error: '' };
    try {
      const safeFlags = regexFlags.includes('g') ? regexFlags : regexFlags + 'g';
      const re = new RegExp(regexPattern, safeFlags);
      const matches: string[] = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = re.exec(regexText)) !== null && guard < 100) {
        matches.push(m[0]);
        if (m[0].length === 0) re.lastIndex++;
        guard++;
      }
      return { matches, error: '' };
    } catch (err) {
      return { matches: [] as string[], error: err instanceof Error ? err.message : 'Invalid regex' };
    }
  }, [regexPattern, regexFlags, regexText]);

  const headerReport = useMemo(() => {
    const map = new Map<string, string>();
    for (const line of headersInput.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        map.set(line.slice(0, idx).trim().toLowerCase(), line.slice(idx + 1).trim());
      }
    }
    const checks = HEADER_CHECKS.map((c) => ({
      ...c,
      present: map.has(c.key),
      value: map.get(c.key) ?? '',
    }));
    const corsWildcard = map.get('access-control-allow-origin') === '*';
    const score = Math.round((checks.filter((c) => c.present).length / checks.length) * 100);
    return { checks, corsWildcard, score };
  }, [headersInput]);

  const formatJson = (minify: boolean) => {
    try {
      const parsed = JSON.parse(jsonInput);
      setJsonOutput(JSON.stringify(parsed, null, minify ? 0 : 2));
      setJsonError('');
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
      setJsonOutput('');
    }
  };

  const severityLabel = (sev: Finding['severity']) => {
    if (sev === 'critical') return 'CRITICAL';
    if (sev === 'high') return 'HIGH';
    if (sev === 'medium') return 'MEDIUM';
    if (sev === 'low') return 'LOW';
    return 'INFO';
  };

  return (
    <div className="h-full overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-6">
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
              Hacking Toolkit
            </h1>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Rapid prototyping, defensive code audits, offline crypto/regex/JWT utilities, and runnable command vault.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-900 self-start sm:self-auto">
            {([
              { id: 'studio', label: 'AI Audit & Build', icon: ShieldAlert },
              { id: 'utils', label: 'Live Utilities', icon: Wrench },
              { id: 'vault', label: 'Command Vault', icon: Terminal },
            ] as const).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: AI AUDIT, BUILD & HARDEN */}
        {tab === 'studio' && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900">
                  {([
                    { id: 'audit', label: 'Security Audit' },
                    { id: 'build', label: 'Vibe Build' },
                    { id: 'harden', label: 'Fix & Harden' },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setStudioMode(m.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        studioMode === m.id
                          ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs font-mono text-neutral-900 dark:text-neutral-100 outline-none"
                  aria-label="Language"
                >
                  <option value="auto">Auto-detect</option>
                  <option value="rust">Rust</option>
                  <option value="cpp">C++20</option>
                  <option value="python">Python</option>
                  <option value="typescript">TypeScript</option>
                  <option value="javascript">JavaScript</option>
                  <option value="sql">SQL</option>
                  <option value="bash">Bash / PowerShell</option>
                </select>
              </div>

              <textarea
                value={studioInput}
                onChange={(e) => setStudioInput(e.target.value)}
                rows={7}
                placeholder={
                  studioMode === 'build'
                    ? 'Describe a prototype or tool to scaffold (e.g. fast Rust port/health checker CLI for localhost services, or C++ SDL2 game loop)...'
                    : 'Paste code, config, or SQL to audit for bugs, unsafe memory, XSS/SQLi, or hardening improvements...'
                }
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3.5 text-xs font-mono text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none resize-y"
              />

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Strictly defensive &amp; developer-authorized workflows.
                </span>
                <button
                  type="button"
                  onClick={runStudio}
                  disabled={loading || !studioInput.trim()}
                  className="inline-flex h-10 items-center gap-2 px-5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
                  {studioMode === 'build' ? 'Generate Prototype' : studioMode === 'harden' ? 'Harden Code' : 'Run Security Audit'}
                </button>
              </div>

              {studioError && (
                <ErrorBanner
                  error={studioError}
                  compact
                  onOpenProviders={() => onNavigate('providers')}
                />
              )}
            </section>

            {result && (
              <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    {result.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {result.summary}
                  </p>
                </div>

                {result.findings.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      Findings ({result.findings.length})
                    </div>
                    {result.findings.map((f, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3.5 space-y-1"
                      >
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-neutral-900 dark:text-white">
                            [{severityLabel(f.severity)}]
                          </span>
                          <span className="font-medium text-neutral-900 dark:text-neutral-100">
                            {f.title}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                          {f.detail}
                        </p>
                        {f.fix && (
                          <p className="text-xs text-neutral-800 dark:text-neutral-200">
                            <span className="font-medium">Fix:</span> {f.fix}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {result.code && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                        Code Output
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText('result-code', result.code)}
                        className="inline-flex items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white"
                      >
                        {copiedId === 'result-code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === 'result-code' ? 'Copied' : 'Copy code'}
                      </button>
                    </div>
                    <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-4 text-xs font-mono overflow-x-auto max-h-96">
                      <code>{result.code}</code>
                    </pre>
                  </div>
                )}

                {result.commands.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      Commands
                    </div>
                    {result.commands.map((cmd, idx) => {
                      const id = `rcmd-${idx}`;
                      return (
                        <div key={id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-950 px-3.5 py-2.5 text-xs font-mono text-neutral-100">
                            <code className="truncate">{cmd}</code>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => copyText(id, cmd)}
                                className="text-neutral-300 hover:text-white inline-flex items-center gap-1"
                              >
                                {copiedId === id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                              {bridgeConnected && (
                                <button
                                  type="button"
                                  onClick={() => runOnPc(id, cmd)}
                                  className="text-neutral-300 hover:text-white inline-flex items-center gap-1"
                                  title="Run via local PC bridge"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          {cmdFeedback[id] && (
                            <div className="text-[11px] font-mono text-neutral-500 px-1 truncate">
                              {cmdFeedback[id]}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 2: OFFLINE DEV & SECURITY UTILITIES */}
        {tab === 'utils' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {([
                { id: 'encode', label: 'Base64 / URL', icon: Code2 },
                { id: 'jwt', label: 'JWT Decoder', icon: KeyRound },
                { id: 'hash', label: 'SHA Hasher', icon: Hash },
                { id: 'regex', label: 'Regex Tester', icon: Regex },
                { id: 'json', label: 'JSON Tool', icon: Braces },
                { id: 'headers', label: 'HTTP Headers', icon: Globe },
              ] as const).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setUtil(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      util === item.id
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                        : 'border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
              {util === 'encode' && (
                <>
                  <textarea
                    value={encodeInput}
                    onChange={(e) => setEncodeInput(e.target.value)}
                    rows={4}
                    placeholder="Paste text, Base64, or URL string..."
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { try { setEncodeOutput(btoa(unescape(encodeURIComponent(encodeInput)))); } catch { setEncodeOutput('Encode error'); } }} className="px-3 py-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium">Base64 Encode</button>
                    <button type="button" onClick={() => { try { setEncodeOutput(decodeURIComponent(escape(atob(encodeInput.trim())))); } catch { setEncodeOutput('Invalid Base64'); } }} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">Base64 Decode</button>
                    <button type="button" onClick={() => setEncodeOutput(encodeURIComponent(encodeInput))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">URL Encode</button>
                    <button type="button" onClick={() => { try { setEncodeOutput(decodeURIComponent(encodeInput)); } catch { setEncodeOutput('Invalid URL encoding'); } }} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">URL Decode</button>
                  </div>
                  {encodeOutput && (
                    <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3.5 text-xs font-mono whitespace-pre-wrap break-all">{encodeOutput}</pre>
                  )}
                </>
              )}

              {util === 'jwt' && (
                <>
                  <p className="text-xs text-neutral-500">Decoded strictly in your browser memory — tokens never leave your device.</p>
                  <textarea
                    value={jwtInput}
                    onChange={(e) => setJwtInput(e.target.value)}
                    rows={3}
                    placeholder="Paste JWT (eyJhbGci...)"
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  {jwtDecoded && ('error' in jwtDecoded ? (
                    <div className="text-xs text-red-600 dark:text-red-400">{jwtDecoded.error}</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-neutral-500">Header</div>
                        <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 text-xs font-mono overflow-x-auto">{JSON.stringify(jwtDecoded.header, null, 2)}</pre>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-neutral-500">
                          Payload {jwtDecoded.exp ? `· ${jwtDecoded.expired ? 'Expired' : 'Valid'} (${jwtDecoded.exp.toISOString()})` : ''}
                        </div>
                        <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 text-xs font-mono overflow-x-auto">{JSON.stringify(jwtDecoded.payload, null, 2)}</pre>
                      </div>
                    </div>
                  ))}
                </>
              )}

              {util === 'hash' && (
                <>
                  <textarea
                    value={hashInput}
                    onChange={(e) => computeHashes(e.target.value)}
                    rows={3}
                    placeholder="Type text to compute SHA-256 and SHA-1 digests locally..."
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  {sha256 && (
                    <div className="space-y-2.5 text-xs font-mono">
                      <div className="rounded-xl bg-neutral-950 text-neutral-100 p-3 flex items-center justify-between gap-2">
                        <span className="break-all"><strong className="text-neutral-400 mr-2">SHA-256</strong>{sha256}</span>
                        <button type="button" onClick={() => copyText('sha256', sha256)} className="shrink-0 text-neutral-300 hover:text-white">
                          {copiedId === 'sha256' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <div className="rounded-xl bg-neutral-950 text-neutral-100 p-3 flex items-center justify-between gap-2">
                        <span className="break-all"><strong className="text-neutral-400 mr-2">SHA-1</strong>{sha1}</span>
                        <button type="button" onClick={() => copyText('sha1', sha1)} className="shrink-0 text-neutral-300 hover:text-white">
                          {copiedId === 'sha1' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {util === 'regex' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input
                      type="text"
                      value={regexPattern}
                      onChange={(e) => setRegexPattern(e.target.value)}
                      placeholder="Regex pattern"
                      className="sm:col-span-9 h-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 text-xs font-mono outline-none"
                    />
                    <input
                      type="text"
                      value={regexFlags}
                      onChange={(e) => setRegexFlags(e.target.value)}
                      placeholder="Flags (gim)"
                      className="sm:col-span-3 h-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 text-xs font-mono outline-none"
                    />
                  </div>
                  <textarea
                    value={regexText}
                    onChange={(e) => setRegexText(e.target.value)}
                    rows={4}
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  {regexResult.error ? (
                    <div className="text-xs text-red-600 dark:text-red-400">{regexResult.error}</div>
                  ) : (
                    <div className="text-xs space-y-1.5">
                      <div className="text-neutral-500">Matches ({regexResult.matches.length})</div>
                      <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 font-mono whitespace-pre-wrap">
                        {regexResult.matches.length ? regexResult.matches.join('\n') : 'No matches'}
                      </pre>
                    </div>
                  )}
                </>
              )}

              {util === 'json' && (
                <>
                  <textarea
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                    rows={5}
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => formatJson(false)} className="px-3 py-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium">Format / Validate</button>
                    <button type="button" onClick={() => formatJson(true)} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">Minify</button>
                  </div>
                  {jsonError && <div className="text-xs text-red-600 dark:text-red-400">{jsonError}</div>}
                  {jsonOutput && <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 text-xs font-mono overflow-x-auto">{jsonOutput}</pre>}
                </>
              )}

              {util === 'headers' && (
                <>
                  <textarea
                    value={headersInput}
                    onChange={(e) => setHeadersInput(e.target.value)}
                    rows={5}
                    placeholder="Paste HTTP response headers (one per line: Header: value)..."
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs font-mono outline-none"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100">Hardening Score: {headerReport.score}%</span>
                    {headerReport.corsWildcard && (
                      <span className="text-red-600 dark:text-red-400 font-medium">Warning: CORS wildcard (*) detected</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {headerReport.checks.map((c) => (
                      <div key={c.key} className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate">{c.label}</span>
                          <span className={c.present ? 'text-neutral-900 dark:text-white font-semibold' : 'text-neutral-400'}>
                            {c.present ? 'Present' : 'Missing'}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500">{c.present ? c.value : c.tip}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: COMMAND VAULT */}
        {tab === 'vault' && (
          <div className="space-y-4">
            {COMMAND_VAULT.map((section) => (
              <section
                key={section.group}
                className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3"
              >
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {section.group}
                </h2>
                <div className="space-y-2">
                  {section.items.map((item, idx) => {
                    const id = `${section.group}-${idx}`;
                    return (
                      <div key={id} className="space-y-1">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                              {item.label} <span className="font-normal text-neutral-500">— {item.note}</span>
                            </div>
                            <code className="block mt-0.5 text-[11px] font-mono text-neutral-600 dark:text-neutral-300 truncate">
                              {item.cmd}
                            </code>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyText(id, item.cmd)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[11px] font-medium hover:bg-neutral-200/70 dark:hover:bg-neutral-800"
                            >
                              {copiedId === id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              Copy
                            </button>
                            {bridgeConnected && (
                              <button
                                type="button"
                                onClick={() => runOnPc(id, item.cmd)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[11px] font-medium hover:opacity-90"
                              >
                                <Play className="h-3 w-3" />
                                Run
                              </button>
                            )}
                          </div>
                        </div>
                        {cmdFeedback[id] && (
                          <div className="text-[11px] font-mono text-neutral-500 px-1 truncate">
                            {cmdFeedback[id]}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
