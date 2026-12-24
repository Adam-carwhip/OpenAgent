import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AiModelProfile,
  AutoRouteEntry,
  LocalDbStatus,
  ModelId,
  ProviderId,
  ProviderStatus,
  ThinkingLevel,
} from '../types';
import { PROVIDER_BRANDS } from '../lib/providerTheme';
import { ProviderLogo } from './ProviderLogo';
import { ErrorBanner } from './ErrorBanner';

interface ProvidersPanelProps {
  provider: ProviderId;
  model: ModelId;
  modelProfiles: AiModelProfile[];
  providerStatuses: ProviderStatus[];
  autoRoute: boolean;
  autoRouting: AutoRouteEntry[];
  thinkingLevel: ThinkingLevel;
  dbStatus: LocalDbStatus | null;
  onToggleAutoRoute: (enabled: boolean) => void;
  onRefreshProviders: (reloadEnvFile?: boolean) => Promise<{ ok: boolean; count: number }>;
  onSelectModel: (provider: ProviderId, model: ModelId) => void;
  onAddModelProfile: (profile: AiModelProfile) => void;
  onRemoveModelProfile: (id: string) => void;
  onThinkingChange: (level: ThinkingLevel) => void;
  onExportDb: () => void;
  onImportDb: (rawJson: string) => Promise<{ ok: boolean; count: number; error?: string }>;
  onClearDb: () => void;
}

const PROVIDER_META: Record<
  ProviderId,
  {
    name: string;
    envVar: string;
    keyUrl: string;
    exampleModel: string;
    freeTierNote: string;
  }
> = {
  nvidia: {
    name: 'NVIDIA NIM',
    envVar: 'NVIDIA_API_KEY',
    keyUrl: 'https://build.nvidia.com',
    exampleModel: 'moonshotai/kimi-k3.1-pro',
    freeTierNote: 'Free prototyping credits for Kimi, Nemotron & Qwen.',
  },
  gemini: {
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    keyUrl: 'https://aistudio.google.com/apikey',
    exampleModel: 'gemini-3.5-flash-lite',
    freeTierNote: 'Free tier with 1M+ context & multimodal input.',
  },
  groq: {
    name: 'Groq',
    envVar: 'GROQ_API_KEY',
    keyUrl: 'https://console.groq.com/keys',
    exampleModel: 'openai/gpt-oss-120b',
    freeTierNote: 'Free ultra-fast LPU inference for open-weight models.',
  },
  openrouter: {
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    keyUrl: 'https://openrouter.ai/keys',
    exampleModel: 'nvidia/nemotron-3.5-lightning:free',
    freeTierNote: 'Live :free models from one API key.',
  },
};

export function ProvidersPanel({
  provider,
  model,
  modelProfiles,
  providerStatuses,
  autoRoute,
  autoRouting,
  thinkingLevel,
  dbStatus,
  onToggleAutoRoute,
  onRefreshProviders,
  onSelectModel,
  onAddModelProfile,
  onRemoveModelProfile,
  onThinkingChange,
  onExportDb,
  onImportDb,
  onClearDb,
}: ProvidersPanelProps) {
  const [filterProvider, setFilterProvider] = useState<'all' | ProviderId>('all');
  const [onlyFree, setOnlyFree] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [newProvider, setNewProvider] = useState<ProviderId>(provider);
  const [newModelId, setNewModelId] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newIsFree, setNewIsFree] = useState(true);
  const [formError, setFormError] = useState('');

  const [reloading, setReloading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { status: 'testing' | 'ok' | 'error'; message: string }>
  >({});

  const [dbFeedback, setDbFeedback] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);

  const configuredCount = providerStatuses.filter((p) => p.configured).length;

  const rankedProviders = useMemo(() => {
    return [...providerStatuses].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  }, [providerStatuses]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...modelProfiles]
      .filter((m) => {
        if (filterProvider !== 'all' && m.provider !== filterProvider) return false;
        if (onlyFree && !m.freeTier) return false;
        if (!q) return true;
        return (
          m.label.toLowerCase().includes(q) ||
          m.model.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          (m.bestFor || '').toLowerCase().includes(q) ||
          PROVIDER_META[m.provider].name.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  }, [modelProfiles, filterProvider, onlyFree, searchQuery]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleDownloadEnv = () => {
    const tpl = [
      '# OpenAgent local AI provider keys (keep this file private)',
      'NVIDIA_API_KEY=""',
      'GEMINI_API_KEY=""',
      'GROQ_API_KEY=""',
      'OPENROUTER_API_KEY=""',
    ].join('\n');
    const blob = new Blob([tpl], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '.env';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTestProvider = async (targetProvider: ProviderId, targetModel?: string) => {
    const chosenModel =
      targetModel ||
      modelProfiles.find((m) => m.provider === targetProvider)?.model ||
      PROVIDER_META[targetProvider].exampleModel;
    setTestResults((prev) => ({
      ...prev,
      [targetProvider]: { status: 'testing', message: `Testing ${chosenModel}...` },
    }));
    try {
      const res = await fetch('/api/agent/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: targetProvider, model: chosenModel, thinkingLevel }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setTestResults((prev) => ({
          ...prev,
          [targetProvider]: { status: 'error', message: data?.error || 'Connection failed' },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [targetProvider]: { status: 'ok', message: `Connected (${data.latencyMs}ms)` },
        }));
      }
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [targetProvider]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Test request failed',
        },
      }));
    }
  };

  const handleAddModel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanModel = newModelId.trim();
    if (!cleanModel) {
      setFormError(`Enter a model ID (for example: ${PROVIDER_META[newProvider].exampleModel}).`);
      return;
    }
    if (!/^[a-zA-Z0-9._:/-]+$/.test(cleanModel) || cleanModel.length > 100) {
      setFormError('Model ID may only contain letters, numbers, and . _ : / - characters.');
      return;
    }
    const id = `${newProvider}:${cleanModel}`;
    if (modelProfiles.some((p) => p.id === id)) {
      setFormError('That model is already in your catalog.');
      return;
    }
    setFormError('');
    onAddModelProfile({
      id,
      provider: newProvider,
      model: cleanModel,
      label: newLabel.trim() || cleanModel,
      description: `Custom ${PROVIDER_META[newProvider].name} model (${cleanModel})`,
      custom: true,
      freeTier: newIsFree,
    });
    onSelectModel(newProvider, cleanModel);
    setFilterProvider(newProvider);
    setNewModelId('');
    setNewLabel('');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = await onImportDb(text);
      setDbFeedback(
        result.ok
          ? `Imported ${result.count} chat${result.count === 1 ? '' : 's'} into local database.`
          : result.error || 'Import failed.'
      );
    } catch {
      setDbFeedback('Could not read the selected JSON file.');
    }
    setTimeout(() => setDbFeedback(null), 4000);
  };

  return (
    <div className="h-full overflow-y-auto bg-neutral-50/70 dark:bg-neutral-950">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
              AI Providers &amp; Models
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Connect NVIDIA NIM, Google Gemini, Groq, and OpenRouter using server-side environment secrets, add custom models, and manage your on-device database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-700 dark:text-neutral-300">
              {configuredCount} / {providerStatuses.length} ready
            </span>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'all-env',
                  [
                    'NVIDIA_API_KEY=""',
                    'GEMINI_API_KEY=""',
                    'GROQ_API_KEY=""',
                    'OPENROUTER_API_KEY=""',
                  ].join('\n')
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {copiedKey === 'all-env' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'all-env' ? 'Copied' : 'Copy .env'}
            </button>
            <button
              type="button"
              onClick={handleDownloadEnv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Download className="h-3.5 w-3.5" />
              .env template
            </button>
            <button
              type="button"
              onClick={async () => {
                setReloading(true);
                await onRefreshProviders(true);
                setReloading(false);
              }}
              disabled={reloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reloading ? 'animate-spin' : ''}`} />
              Reload .env
            </button>
          </div>
        </div>

        {/* Smart Auto-Select Model Card */}
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/80 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                  autoRoute
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                }`}
              >
                <Wand2 className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Smart Auto-Select Model
                </h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-2xl">
                  When you add multiple API keys, OpenAgent automatically picks the strongest configured model for each task and seamlessly falls back to the next provider if one hits a limit or fails.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleAutoRoute(!autoRoute)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                autoRoute
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${autoRoute ? 'bg-white' : 'bg-neutral-400'}`} />
              {autoRoute ? 'Auto-Select ON' : 'Auto-Select OFF'}
            </button>
          </div>

          {autoRouting.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {autoRouting.map((route) => {
                const brand = route.activeProvider ? PROVIDER_BRANDS[route.activeProvider] : null;
                return (
                  <div
                    key={route.task}
                    className={`rounded-xl border p-3.5 space-y-1.5 ${
                      autoRoute && route.activeProvider
                        ? 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-950'
                        : 'border-neutral-200/70 dark:border-neutral-800/70 bg-neutral-50/40 dark:bg-neutral-950/50 opacity-75'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      {route.label}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {route.description}
                    </div>
                    {route.activeProvider && route.activeModel && brand ? (
                      <div className="pt-1 flex items-center gap-1.5 min-w-0">
                        <ProviderLogo provider={route.activeProvider} size="xs" />
                        <span className={`text-[11px] font-medium truncate ${brand.text}`}>
                          {route.activeModel}
                        </span>
                      </div>
                    ) : (
                      <div className="pt-1 text-[11px] text-neutral-400">No key configured</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Ranked Providers: #1 Best -> #4 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Providers Ranked (Best to Last)
            </h2>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Based on coding, reasoning, speed &amp; free tier
            </span>
          </div>
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rankedProviders.map((p, idx) => {
              const rank = p.rank ?? idx + 1;
              const meta = PROVIDER_META[p.id];
              const brand = PROVIDER_BRANDS[p.id];
              const isActiveProvider = provider === p.id;
              const test = testResults[p.id];
              const count = modelProfiles.filter((m) => m.provider === p.id).length;
              return (
                <div
                  key={p.id}
                  className={`relative overflow-hidden rounded-2xl border bg-white dark:bg-neutral-900/70 p-5 space-y-4 transition-colors ${
                    isActiveProvider
                      ? `${brand.borderSelected} ring-1 ${brand.ringSelected}`
                      : 'border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${brand.accentBar}`} />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <ProviderLogo provider={p.id} size="lg" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-bold text-neutral-900 dark:text-white">
                            #{rank}
                          </span>
                          <h3 className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                            {meta.name}
                          </h3>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                              p.configured ? brand.text : 'text-neutral-400 dark:text-neutral-500'
                            }`}
                          >
                            {p.configured ? 'Connected' : 'Needs key'}
                          </span>
                        </div>
                        {p.bestFor && (
                          <div className="mt-1 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                            {p.bestFor}
                          </div>
                        )}
                        <p className="mt-0.5 text-[11.5px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                          {p.freeTierNote || meta.freeTierNote}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-neutral-400 shrink-0">
                      {count} models
                    </span>
                  </div>

                  {Array.isArray(p.strengths) && p.strengths.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                      {p.strengths.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}

                <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-100/80 dark:bg-neutral-950 px-3 py-2 border border-neutral-200/70 dark:border-neutral-800">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                      Server secret / .env key
                    </div>
                    <code className="text-xs font-mono text-neutral-900 dark:text-neutral-100">
                      {meta.envVar}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(p.id, `${meta.envVar}=""`)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 shrink-0"
                  >
                    {copiedKey === p.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedKey === p.id ? 'Copied' : 'Copy'}
                  </button>
                </div>

                {test && (
                  test.status === 'error' ? (
                    <ErrorBanner
                      compact
                      error={test.message}
                      onRetry={() => void handleTestProvider(p.id, isActiveProvider ? model : undefined)}
                      onReloadEnv={() => void onRefreshProviders(true)}
                    />
                  ) : (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                        test.status === 'ok'
                          ? 'border-emerald-300/70 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {test.message}
                    </div>
                  )
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleTestProvider(p.id, isActiveProvider ? model : undefined)}
                    disabled={test?.status === 'testing'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fallback = modelProfiles.find((m) => m.provider === p.id)?.model || meta.exampleModel;
                      onSelectModel(p.id, fallback);
                      setFilterProvider(p.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-opacity hover:opacity-90 ${
                      isActiveProvider ? brand.btnSolid : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    }`}
                  >
                    {isActiveProvider ? 'Active provider' : 'Use provider'}
                  </button>
                  <a
                    href={p.keyUrl || meta.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                  >
                    Get free key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
          </section>
        </div>

        {/* How secrets stay safe note */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 px-5 py-3.5 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
          Keys are never stored in browser code or sent back to the UI. On AI Studio, add them in{' '}
          <strong className="text-neutral-900 dark:text-neutral-100">Settings &gt; Secrets</strong>. On Windows Desktop, use{' '}
          <strong className="text-neutral-900 dark:text-neutral-100">AI Providers &gt; Run API Key Setup Wizard</strong> or{' '}
          <strong className="text-neutral-900 dark:text-neutral-100">Open .env File</strong>, then press{' '}
          <strong className="text-neutral-900 dark:text-neutral-100">Reload .env</strong>.
        </div>

        {/* Add Custom Model Form */}
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                Add Custom Model
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Add any new model ID from NVIDIA NIM, Google Gemini, Groq, or OpenRouter (e.g. ending in <code className="font-mono">:free</code>).
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer">
              <input
                type="checkbox"
                checked={newIsFree}
                onChange={(e) => setNewIsFree(e.target.checked)}
                className="rounded border-neutral-300 dark:border-neutral-700"
              />
              Mark as free tier
            </label>
          </div>
          <form onSubmit={handleAddModel} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-3 flex items-center gap-2 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2.5">
              <ProviderLogo provider={newProvider} size="xs" />
              <select
                value={newProvider}
                onChange={(e) => setNewProvider(e.target.value as ProviderId)}
                className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 outline-none"
                aria-label="Provider"
              >
                <option value="nvidia">NVIDIA NIM</option>
                <option value="gemini">Google Gemini</option>
                <option value="groq">Groq</option>
                <option value="openrouter">OpenRouter</option>
              </select>
            </div>
            <input
              type="text"
              value={newModelId}
              onChange={(e) => setNewModelId(e.target.value)}
              placeholder={`Model ID (e.g. ${PROVIDER_META[newProvider].exampleModel})`}
              className="sm:col-span-4 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs font-mono text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Display name (optional)"
              className="sm:col-span-3 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
            />
            <button
              type="submit"
              className={`sm:col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold hover:opacity-90 whitespace-nowrap ${PROVIDER_BRANDS[newProvider].btnSolid}`}
            >
              <Plus className="h-3.5 w-3.5" />
              Add model
            </button>
          </form>
          {formError && <ErrorBanner error={formError} compact onDismiss={() => setFormError('')} />}
        </section>

        {/* Full Models Catalog */}
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
              Models Catalog ({filteredModels.length} / {modelProfiles.length})
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyFree((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-medium transition-colors ${
                  onlyFree
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Free only
              </button>
              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search models..."
                  className="w-full h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 pl-9 pr-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilterProvider('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                filterProvider === 'all'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              All ({modelProfiles.length})
            </button>
            {providerStatuses.map((p) => {
              const count = modelProfiles.filter((m) => m.provider === p.id).length;
              const active = filterProvider === p.id;
              const brand = PROVIDER_BRANDS[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setFilterProvider(p.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border ${
                    active
                      ? brand.chipActive
                      : `border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 ${brand.chipBorder} hover:bg-neutral-100 dark:hover:bg-neutral-800`
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${active ? 'bg-current opacity-85' : brand.dot}`} />
                  {PROVIDER_META[p.id].name} ({count})
                </button>
              );
            })}
          </div>

          {filteredModels.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500">
              No models match your filter. Add a custom model above.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredModels.map((m) => {
                const isSelected = provider === m.provider && model === m.model;
                const pStatus = providerStatuses.find((s) => s.id === m.provider);
                const brand = PROVIDER_BRANDS[m.provider];
                return (
                  <div
                    key={m.id}
                    className={`group relative overflow-hidden rounded-xl border flex items-start gap-2 p-3.5 transition-colors ${
                      isSelected
                        ? `${brand.borderSelected} ${brand.softBg} ring-1 ${brand.ringSelected}`
                        : `border-neutral-200 dark:border-neutral-800 ${brand.chipBorder} hover:bg-neutral-50 dark:hover:bg-neutral-900/80`
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectModel(m.provider, m.model)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          {m.rank && (
                            <span className="text-[11px] font-mono font-bold text-neutral-400 shrink-0">
                              #{m.rank}
                            </span>
                          )}
                          <ProviderLogo provider={m.provider} size="sm" />
                          <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {m.label}
                          </span>
                        </span>
                        {m.freeTier && (
                          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                            Free
                          </span>
                        )}
                      </div>
                      {m.bestFor && (
                        <div className="mt-1.5 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 truncate">
                          {m.bestFor}
                        </div>
                      )}
                      <div className="mt-1 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                        {m.model}
                      </div>
                      <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                        {m.description}
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5 text-[10px] font-medium">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected || pStatus?.configured ? brand.dot : 'bg-neutral-300 dark:bg-neutral-700'
                          }`}
                        />
                        <span
                          className={
                            isSelected
                              ? brand.text
                              : pStatus?.configured
                              ? 'text-neutral-700 dark:text-neutral-300'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }
                        >
                          {isSelected
                            ? 'Active model'
                            : pStatus?.configured
                            ? 'Ready'
                            : `Needs ${PROVIDER_META[m.provider].envVar}`}
                        </span>
                      </div>
                    </button>
                    {m.custom && (
                      <button
                        type="button"
                        onClick={() => onRemoveModelProfile(m.id)}
                        className="shrink-0 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-800"
                        aria-label={`Remove ${m.label}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Reasoning effort selector */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                Reasoning Effort (Kimi K3.1 Pro &amp; thinking models)
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Applies to planning and chat calls without limiting output tokens.
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-950 w-full sm:w-80 border border-neutral-200/70 dark:border-neutral-800">
              {(['minimal', 'low', 'medium', 'high'] as ThinkingLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onThinkingChange(lvl)}
                  className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    thinkingLevel === lvl
                      ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* On-Device Local Database Card */}
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/70 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Database className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                Local On-Device Database (No Google Sign-In)
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                All chats and history are stored directly on this device in{' '}
                <code className="font-mono">{dbStatus?.fileName ?? 'openagent-db.json'}</code> —{' '}
                <strong className="text-neutral-900 dark:text-neutral-100">
                  {dbStatus?.conversationCount ?? 0}
                </strong>{' '}
                conversations and{' '}
                <strong className="text-neutral-900 dark:text-neutral-100">
                  {dbStatus?.messageCount ?? 0}
                </strong>{' '}
                messages.
              </p>
              {dbFeedback && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 pt-1">{dbFeedback}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onExportDb}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </button>
            {confirmClear ? (
              <button
                type="button"
                onClick={() => {
                  onClearDb();
                  setConfirmClear(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:opacity-90"
              >
                Confirm wipe
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(true);
                  setTimeout(() => setConfirmClear(false), 4000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </button>
            )}
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
