import { useMemo, useState } from 'react';
import {
  Moon,
  Sun,
  ShieldCheck,
  ArrowUpRight,
  Check,
  Plus,
  Trash2,
  Search,
  Cpu,
  Palette,
  SlidersHorizontal,
  Wrench,
  Terminal,
  Globe,
  Monitor,
  Upload,
  ImagePlus,
  X,
  Type,
  RefreshCw,
  Download,
  Copy,
  Activity,
  MousePointer2,
} from 'lucide-react';
import {
  AgentTool,
  AiModelProfile,
  FontId,
  LiveBackgroundId,
  ModelId,
  ProviderId,
  ProviderStatus,
  ThemeMode,
  ThinkingLevel,
  ViewId,
  WallpaperDim,
  WallpaperId,
} from '../types';
import { FONT_OPTIONS, getCopy, WALLPAPERS } from '../lib/i18n';
import { PROVIDER_BRANDS } from '../lib/providerTheme';
import { ProviderLogo } from './ProviderLogo';

interface SettingsPanelProps {
  theme: ThemeMode;
  fontId: FontId;
  wallpaper: WallpaperId;
  liveBackground: LiveBackgroundId;
  customWallpaper: string;
  wallpaperDim: WallpaperDim;
  provider: ProviderId;
  model: ModelId;
  modelProfiles: AiModelProfile[];
  providerStatuses: ProviderStatus[];
  tools: AgentTool[];
  thinkingLevel: ThinkingLevel;
  cursorSpeed: 'slow' | 'normal' | 'fast';
  skydiveMode: boolean;
  serverConfigured: boolean | null;
  onRefreshProviders: (reloadEnvFile?: boolean) => Promise<{ ok: boolean; count: number }>;
  onThemeChange: (theme: ThemeMode) => void;
  onFontChange: (font: FontId) => void;
  onWallpaperChange: (wallpaper: WallpaperId) => void;
  onLiveBackgroundChange: (bg: LiveBackgroundId) => void;
  onCustomWallpaperChange: (dataUrl: string) => void;
  onWallpaperDimChange: (dim: WallpaperDim) => void;
  onTriggerCyper?: () => void;
  onSelectModel: (provider: ProviderId, model: ModelId) => void;
  onAddModelProfile: (profile: AiModelProfile) => void;
  onRemoveModelProfile: (id: string) => void;
  onChangeTools: (tools: AgentTool[]) => void;
  onThinkingChange: (level: ThinkingLevel) => void;
  onCursorSpeedChange: (speed: 'slow' | 'normal' | 'fast') => void;
  onSkydiveModeChange: (enabled: boolean) => void;
  onTestSkydiveCursor: () => void;
  onOpenPermissions: () => void;
  onNavigate: (view: ViewId) => void;
}

type SettingsSection = 'models' | 'tools' | 'appearance' | 'controls';

const PROVIDER_LABELS: Record<ProviderId, string> = {
  nvidia: 'NVIDIA',
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
};

export function SettingsPanel({
  theme,
  fontId,
  wallpaper,
  liveBackground,
  customWallpaper,
  wallpaperDim,
  provider,
  model,
  modelProfiles,
  providerStatuses,
  tools,
  thinkingLevel,
  cursorSpeed,
  skydiveMode,
  serverConfigured,
  onRefreshProviders,
  onThemeChange,
  onFontChange,
  onWallpaperChange,
  onLiveBackgroundChange,
  onCustomWallpaperChange,
  onWallpaperDimChange,
  onTriggerCyper,
  onSelectModel,
  onAddModelProfile,
  onRemoveModelProfile,
  onChangeTools,
  onThinkingChange,
  onCursorSpeedChange,
  onSkydiveModeChange,
  onTestSkydiveCursor,
  onOpenPermissions,
  onNavigate,
}: SettingsPanelProps) {
  const t = getCopy();
  const [section, setSection] = useState<SettingsSection>('models');
  const [filterProvider, setFilterProvider] = useState<'all' | ProviderId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [newProvider, setNewProvider] = useState<ProviderId>('nvidia');
  const [newModelId, setNewModelId] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [formError, setFormError] = useState('');
  const [envReloading, setEnvReloading] = useState(false);
  const [envCopied, setEnvCopied] = useState(false);
  const [testState, setTestState] = useState<{ status: 'idle' | 'testing' | 'ok' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });

  const [toolName, setToolName] = useState('');
  const [toolKind, setToolKind] = useState<AgentTool['kind']>('command');
  const [toolDesc, setToolDesc] = useState('');
  const [toolTemplate, setToolTemplate] = useState('');
  const [toolError, setToolError] = useState('');

  const [wallpaperUrlInput, setWallpaperUrlInput] = useState('');
  const [wallpaperError, setWallpaperError] = useState('');

  const handleWallpaperFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setWallpaperError('Please choose an image file (PNG, JPG, WebP, or GIF).');
      return;
    }
    setWallpaperError('');
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxW = 1600;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onCustomWallpaperChange(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        onCustomWallpaperChange(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => setWallpaperError('Could not read that image file.');
      img.src = rawUrl;
    };
    reader.onerror = () => setWallpaperError('Failed to load the selected file.');
    reader.readAsDataURL(file);
  };

  const handleApplyWallpaperUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = wallpaperUrlInput.trim();
    if (!raw) return;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setWallpaperError('Image URL must start with https:// or http://');
        return;
      }
      setWallpaperError('');
      onCustomWallpaperChange(parsed.toString());
      setWallpaperUrlInput('');
    } catch {
      setWallpaperError('Please enter a valid image URL.');
    }
  };

  const configuredCount = providerStatuses.filter((p) => p.configured).length;
  const activeStatus = providerStatuses.find((p) => p.id === provider);
  const activeProfile = modelProfiles.find((m) => m.provider === provider && m.model === model);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modelProfiles.filter((m) => {
      if (filterProvider !== 'all' && m.provider !== filterProvider) return false;
      if (!q) return true;
      return (
        m.label.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        PROVIDER_LABELS[m.provider].toLowerCase().includes(q)
      );
    });
  }, [modelProfiles, filterProvider, searchQuery]);

  const handleAddModel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanModel = newModelId.trim();
    if (!cleanModel) {
      setFormError('Enter a model ID (for example: nvidia/nemotron-4-340b-instruct).');
      return;
    }
    if (!/^[a-zA-Z0-9._:/-]+$/.test(cleanModel) || cleanModel.length > 80) {
      setFormError('Model ID may only contain letters, numbers, and . _ : / - characters.');
      return;
    }
    const id = `${newProvider}:${cleanModel}`;
    if (modelProfiles.some((p) => p.id === id)) {
      setFormError('That model is already in your list.');
      return;
    }
    setFormError('');
    onAddModelProfile({
      id,
      provider: newProvider,
      model: cleanModel,
      label: newLabel.trim() || cleanModel,
      description: `Custom ${PROVIDER_LABELS[newProvider]} model (${cleanModel})`,
      custom: true,
    });
    onSelectModel(newProvider, cleanModel);
    setFilterProvider(newProvider);
    setNewModelId('');
    setNewLabel('');
  };

  const handleAddTool = (e: React.FormEvent) => {
    e.preventDefault();
    const name = toolName.trim();
    const template = toolTemplate.trim();
    if (!name || !template) {
      setToolError('Enter both a tool name and a command, URL, or app template.');
      return;
    }
    if (toolKind === 'url' && !/^https?:\/\//i.test(template)) {
      setToolError('URL tool templates must start with https:// or http://');
      return;
    }
    setToolError('');
    const nextTool: AgentTool = {
      id: `tool-${Date.now()}`,
      name,
      description: toolDesc.trim() || `Custom ${toolKind} tool`,
      kind: toolKind,
      template,
      enabled: true,
      builtIn: false,
    };
    onChangeTools([nextTool, ...tools]);
    setToolName('');
    setToolDesc('');
    setToolTemplate('');
  };

  const toggleTool = (id: string) => {
    onChangeTools(tools.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)));
  };

  const removeTool = (id: string) => {
    onChangeTools(tools.filter((item) => item.id !== id));
  };

  const tabs: Array<{ id: SettingsSection; label: string; icon: typeof Cpu }> = [
    { id: 'models', label: 'AI Models', icon: Cpu },
    { id: 'tools', label: 'Tools', icon: Wrench },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
  ];

  return (
    <div className="h-full overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              {t.settings.title}
            </h1>
            <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 flex-wrap">
              <span>Active model:</span>
              <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-medium ${PROVIDER_BRANDS[provider].borderSelected} ${PROVIDER_BRANDS[provider].softBg} ${PROVIDER_BRANDS[provider].text}`}>
                <ProviderLogo provider={provider} size="xs" />
                <span>{activeProfile?.label ?? model}</span>
                <span className="font-mono text-[10px] opacity-80">({PROVIDER_LABELS[provider]})</span>
              </span>
            </p>
          </div>

          {/* Dedicated Settings Sub-Navigation */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-900 self-start sm:self-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* DEDICATED AI MODELS SECTION */}
        {section === 'models' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    {t.settings.aiEngine}
                  </h2>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-3xl">
                    Powered exclusively by <strong>NVIDIA NIM</strong>. Add <code className="font-mono">NVIDIA_API_KEY</code> under <strong>Settings &gt; Secrets</strong> or in your local <code className="font-mono">.env</code> file next to <code className="font-mono">OpenAgent-Windows.exe</code>.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {serverConfigured !== null && (
                    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mr-1">
                      {configuredCount} / {providerStatuses.length} ready
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      setEnvReloading(true);
                      await onRefreshProviders(true);
                      setEnvReloading(false);
                    }}
                    disabled={envReloading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${envReloading ? 'animate-spin' : ''}`} />
                    Reload .env
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setTestState({ status: 'testing', message: 'Testing...' });
                      try {
                        const res = await fetch('/api/agent/test-provider', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ provider, model }),
                        });
                        const data = await res.json();
                        if (!res.ok || !data?.ok) {
                          setTestState({ status: 'error', message: data?.error || 'Test failed' });
                        } else {
                          setTestState({ status: 'ok', message: `Connected (${data.latencyMs}ms)` });
                        }
                      } catch (err) {
                        setTestState({
                          status: 'error',
                          message: err instanceof Error ? err.message : 'Test failed',
                        });
                      }
                    }}
                    disabled={testState.status === 'testing'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-50"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Test Active
                  </button>
                </div>
              </div>

              {/* Provider Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {providerStatuses.map((p) => {
                  const selected = filterProvider === p.id;
                  const brand = PROVIDER_BRANDS[p.id];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setFilterProvider(selected ? 'all' : p.id)}
                      className={`group relative overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-all ${
                        selected
                          ? `${brand.borderSelected} ${brand.softBg} ring-1 ${brand.ringSelected}`
                          : `border-neutral-200 dark:border-neutral-800 ${brand.chipBorder} hover:bg-neutral-50 dark:hover:bg-neutral-900/50`
                      }`}
                    >
                      <span
                        className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${brand.accentBar} transition-opacity ${
                          selected ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'
                        }`}
                      />
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <ProviderLogo provider={p.id} size="xs" />
                          <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {p.name}
                          </span>
                        </span>
                        <span
                          className={`text-[10px] font-medium shrink-0 ${
                            p.configured
                              ? brand.text
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {p.configured ? 'Ready' : 'Not set'}
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                        {p.envVar}
                      </div>
                    </button>
                  );
                })}
              </div>

              {testState.status !== 'idle' && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs ${
                    testState.status === 'ok'
                      ? 'border-emerald-300/70 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : testState.status === 'error'
                      ? 'border-red-300/70 bg-red-500/10 text-red-700 dark:text-red-300'
                      : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {testState.message}
                </div>
              )}

              {activeStatus && !activeStatus.configured && (
                <div className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${PROVIDER_BRANDS[activeStatus.id].borderSelected} ${PROVIDER_BRANDS[activeStatus.id].softBg} text-neutral-800 dark:text-neutral-200`}>
                  Active provider <strong className={PROVIDER_BRANDS[activeStatus.id].text}>{activeStatus.name}</strong> needs{' '}
                  <code className="font-mono">{activeStatus.envVar}</code> added under AI Studio{' '}
                  <strong>Settings &gt; Secrets</strong> (or in your local <code className="font-mono">.env</code> file next to <code className="font-mono">OpenAgent-Windows.exe</code>), then click <strong>Reload .env</strong>.
                </div>
              )}

              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Setup template for desktop &amp; self-hosting (.env)
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Download or copy the blank <code className="font-mono">.env</code> template, add your own provider key locally (or in <strong>Settings &gt; Secrets</strong>), and hit <strong>Reload .env</strong>.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const tpl = [
                        '# Add your AI provider API keys here (keep this file private)',
                        'NVIDIA_API_KEY=""',
                        'GEMINI_API_KEY=""',
                        'GROQ_API_KEY=""',
                        'OPENROUTER_API_KEY=""',
                      ].join('\n');
                      try {
                        await navigator.clipboard.writeText(tpl);
                        setEnvCopied(true);
                        setTimeout(() => setEnvCopied(false), 1800);
                      } catch {
                        // Ignore clipboard errors
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
                  >
                    {envCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {envCopied ? 'Copied' : 'Copy .env'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const tpl = [
                        '# Add your AI provider API keys here (keep this file private)',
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
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .env
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Models Catalog ({filteredModels.length} / {modelProfiles.length})
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search NVIDIA NIM models (Nemotron, Qwen, GLM...)"
                    className="w-full h-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 pl-9 pr-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                  />
                </div>
              </div>

              {/* Filter row */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setFilterProvider('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    filterProvider === 'all'
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                      : 'border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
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
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-all ${
                        active
                          ? brand.chipActive
                          : `border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 ${brand.chipBorder} hover:bg-neutral-100 dark:hover:bg-neutral-900`
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          active ? 'bg-current opacity-85' : brand.dot
                        }`}
                      />
                      {PROVIDER_LABELS[p.id]} ({count})
                    </button>
                  );
                })}
              </div>

              {filteredModels.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500">
                  No models match your search. Add a custom model below.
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
                        className={`group relative overflow-hidden rounded-xl border transition-all flex items-start gap-2 p-3.5 ${
                          isSelected
                            ? `${brand.borderSelected} ${brand.softBg} ring-1 ${brand.ringSelected}`
                            : `border-neutral-200 dark:border-neutral-800 ${brand.chipBorder} hover:bg-neutral-50 dark:hover:bg-neutral-900/50`
                        }`}
                      >
                        <span
                          className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${brand.accentBar} transition-opacity ${
                            isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => onSelectModel(m.provider, m.model)}
                          className="flex-1 min-w-0 text-left pl-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <ProviderLogo provider={m.provider} size="sm" />
                              <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                {m.label}
                              </span>
                            </span>
                            <span className={`shrink-0 text-[10px] font-semibold ${brand.text}`}>
                              {PROVIDER_LABELS[m.provider]}
                            </span>
                          </div>
                          <div className="mt-1.5 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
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
                                  ? 'Ready to use'
                                  : `Needs ${pStatus?.envVar ?? 'Secret'}`}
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

              {/* Add custom AI model form */}
              <form
                onSubmit={handleAddModel}
                className="pt-5 border-t border-neutral-200 dark:border-neutral-800 space-y-3"
              >
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Add custom AI model
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-3 flex items-center gap-2 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2.5">
                    <ProviderLogo provider={newProvider} size="xs" />
                    <select
                      value={newProvider}
                      onChange={(e) => setNewProvider(e.target.value as ProviderId)}
                      className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 outline-none"
                      aria-label="AI provider"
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
                    placeholder="Model ID (e.g. nvidia/nemotron-4-340b-instruct)"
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
                    className={`sm:col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold hover:opacity-90 whitespace-nowrap transition-opacity ${PROVIDER_BRANDS[newProvider].btnSolid}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
                {formError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
                )}
              </form>

              <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.settings.thinkingLabel}
                  </div>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 w-full sm:w-80">
                    {(['minimal', 'low', 'medium', 'high'] as ThinkingLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onThinkingChange(lvl)}
                        className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          thinkingLevel === lvl
                            ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                            : 'text-neutral-500'
                        }`}
                      >
                        {t.settings.thinking[lvl]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* DEDICATED CUSTOM TOOLS SECTION */}
        {section === 'tools' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    Custom Agent Tools
                  </h2>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-3xl">
                    Add your own terminal commands, URL templates, or desktop apps. Enabled tools are automatically passed to OpenAgent whenever it plans tasks or runs in Hacking Mode.
                  </p>
                </div>
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  {tools.filter((tItem) => tItem.enabled).length} / {tools.length} active
                </span>
              </div>

              <div className="space-y-2.5">
                {tools.map((item) => {
                  const Icon = item.kind === 'url' ? Globe : item.kind === 'app' ? Monitor : Terminal;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        item.enabled
                          ? 'border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900'
                          : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 opacity-70'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-950">
                          <Icon className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                              {item.name}
                            </span>
                            <span className="text-[10px] font-mono uppercase text-neutral-500 dark:text-neutral-400">
                              {item.kind}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                            {item.description}
                          </div>
                          <code className="block mt-1 text-[11px] font-mono text-neutral-700 dark:text-neutral-300 truncate">
                            {item.template}
                          </code>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => toggleTool(item.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            item.enabled
                              ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                              : 'border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {item.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        {!item.builtIn && (
                          <button
                            type="button"
                            onClick={() => removeTool(item.id)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-800"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleAddTool}
                className="pt-5 border-t border-neutral-200 dark:border-neutral-800 space-y-3"
              >
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Add custom tool for OpenAgent
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={toolName}
                    onChange={(e) => setToolName(e.target.value)}
                    placeholder="Tool name (e.g. Nmap Local Check / Rust Build)"
                    className="sm:col-span-5 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                  />
                  <select
                    value={toolKind}
                    onChange={(e) => setToolKind(e.target.value as AgentTool['kind'])}
                    className="sm:col-span-3 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs text-neutral-900 dark:text-neutral-100 outline-none"
                    aria-label="Tool kind"
                  >
                    <option value="command">Terminal command</option>
                    <option value="url">URL template</option>
                    <option value="app">Desktop app</option>
                  </select>
                  <input
                    type="text"
                    value={toolDesc}
                    onChange={(e) => setToolDesc(e.target.value)}
                    placeholder="When should the agent use it?"
                    className="sm:col-span-4 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={toolTemplate}
                    onChange={(e) => setToolTemplate(e.target.value)}
                    placeholder={
                      toolKind === 'url'
                        ? 'https://example.com/search?q={{query}}'
                        : toolKind === 'app'
                        ? 'App command (e.g. godot, blender, code)'
                        : 'Command template (e.g. cargo test {{target}})'
                    }
                    className="sm:col-span-10 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs font-mono text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Tool
                  </button>
                </div>
                {toolError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{toolError}</p>
                )}
              </form>

              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => onNavigate('hack')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:opacity-75"
                >
                  Open Hacking Toolkit
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('skills')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 underline underline-offset-4 hover:text-neutral-900 dark:hover:text-white"
                >
                  Manage Skills &amp; Plugins
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* APPEARANCE SECTION */}
        {section === 'appearance' && (
          <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-6">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              {t.settings.appearance}
            </h2>

            <div className="max-w-sm space-y-2">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                {t.settings.themeMode}
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900">
                <button
                  type="button"
                  onClick={() => onThemeChange('light')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition-colors ${
                    theme === 'light'
                      ? 'bg-white text-neutral-900 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  {t.common.light}
                </button>
                <button
                  type="button"
                  onClick={() => onThemeChange('dark')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition-colors ${
                    theme === 'dark'
                      ? 'bg-neutral-950 text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  {t.common.dark}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Type className="h-3.5 w-3.5" />
                Font family
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {FONT_OPTIONS.map((opt) => {
                  const active = fontId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onFontChange(opt.id)}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-neutral-900 dark:border-white bg-neutral-100 dark:bg-neutral-900 ring-1 ring-neutral-900 dark:ring-white'
                          : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-sm font-semibold text-neutral-900 dark:text-neutral-100 ${opt.previewClass}`}>
                          {opt.name}
                        </span>
                        {active && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shrink-0">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className={`mt-1 text-xs text-neutral-500 dark:text-neutral-400 ${opt.previewClass}`}>
                        {opt.sample}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                  <ImagePlus className="h-3.5 w-3.5" />
                  Custom theme image
                </div>
                {customWallpaper && (
                  <button
                    type="button"
                    onClick={() => onCustomWallpaperChange('')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove image
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <label className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-white dark:text-neutral-900 whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5" />
                  Upload image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleWallpaperFile}
                    className="hidden"
                  />
                </label>

                <form onSubmit={handleApplyWallpaperUrl} className="flex flex-1 gap-2 min-w-0">
                  <input
                    type="url"
                    value={wallpaperUrlInput}
                    onChange={(e) => setWallpaperUrlInput(e.target.value)}
                    placeholder="Or paste image URL (https://...)"
                    className="flex-1 min-w-0 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!wallpaperUrlInput.trim()}
                    className="h-10 shrink-0 rounded-xl border border-neutral-300 dark:border-neutral-700 px-4 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-40 whitespace-nowrap"
                  >
                    Apply URL
                  </button>
                </form>
              </div>

              {wallpaperError && (
                <p className="text-xs text-red-600 dark:text-red-400">{wallpaperError}</p>
              )}

              {customWallpaper && (
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="relative h-20 w-full sm:w-36 shrink-0 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
                    <img
                      src={customWallpaper}
                      alt="Custom theme preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      Overlay dim (for readable text)
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 max-w-xs">
                      {(['soft', 'medium', 'strong'] as WallpaperDim[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onWallpaperDimChange(d)}
                          className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                            wallpaperDim === d
                              ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                              : 'text-neutral-500'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 pt-2">
              {(['studio', 'classic'] as const).map((tier) => {
                const items = WALLPAPERS.filter((wp) => (wp.tier ?? 'classic') === tier);
                if (items.length === 0) return null;
                return (
                  <div key={tier} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                        {tier === 'studio' ? 'Studio Textures' : t.settings.wallpaper}
                      </div>
                      {tier === 'studio' && (
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                          Light &amp; dark tuned
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {items.map((wp) => {
                        const active = !customWallpaper && wallpaper === wp.id;
                        const isCyper = wp.id === 'cyper';
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onClick={() => {
                              onCustomWallpaperChange('');
                              onWallpaperChange(wp.id);
                              if (isCyper) onTriggerCyper?.();
                            }}
                            className={`anim-card-hover group rounded-xl border overflow-hidden text-left transition-colors ${
                              active && isCyper
                                ? 'border-red-600 ring-1 ring-red-600'
                                : active
                                  ? 'border-neutral-900 dark:border-white ring-1 ring-neutral-900 dark:ring-white'
                                  : isCyper
                                    ? 'border-red-900/60 hover:border-red-500'
                                    : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                            }`}
                          >
                            <div className={`h-20 w-full ${wp.className} relative overflow-hidden flex items-center justify-center`}>
                              {isCyper && (
                                <div className="relative flex flex-col items-center pointer-events-none">
                                  <span className="text-lg font-black tracking-[0.18em] lowercase bg-gradient-to-b from-red-400 via-red-600 to-red-950 bg-clip-text text-transparent drop-shadow-[0_2px_8px_rgba(220,38,38,0.8)]">
                                    cyper
                                  </span>
                                  <div className="relative -mt-1 flex items-start gap-2.5 h-4">
                                    <span className="cyper-wm-drip h-3 w-1 rounded-full bg-gradient-to-b from-red-500 to-red-900" />
                                    <span className="cyper-wm-drip-slow h-4 w-1.5 rounded-full bg-gradient-to-b from-red-500 to-red-950" />
                                    <span className="cyper-wm-drip-fast h-2.5 w-1 rounded-full bg-gradient-to-b from-red-500 to-red-900" />
                                  </div>
                                </div>
                              )}
                              {active && (
                                <span className={`absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full ${isCyper ? 'bg-red-600 text-white' : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'}`}>
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                            <div className={`px-2.5 py-2 ${isCyper ? 'bg-neutral-950 text-red-400' : 'text-neutral-800 dark:text-neutral-200 bg-white dark:bg-neutral-950'}`}>
                              <div className="text-xs font-medium truncate">
                                {isCyper ? 'cyper (cinematic)' : wp.name}
                              </div>
                              {wp.desc && (
                                <div className={`text-[10.5px] truncate ${isCyper ? 'text-red-400/70' : 'text-neutral-500 dark:text-neutral-400'}`}>
                                  {wp.desc}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* CONTROLS & PERMISSIONS SECTION */}
        {section === 'controls' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <MousePointer2 className="h-4 w-4 text-neutral-900 dark:text-lime-400" />
                    <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                      Skydive Mode (Live Keyboard &amp; Mouse)
                    </h2>
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    When enabled, OpenAgent automatically drives your real mouse and keyboard step by step through the local desktop bridge (built into OpenAgent-Windows.exe). Press Esc anytime to stop immediately.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onTestSkydiveCursor}
                    className="inline-flex h-10 items-center justify-center px-3.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
                  >
                    Test Cursor
                  </button>
                  <button
                    type="button"
                    onClick={() => onSkydiveModeChange(!skydiveMode)}
                    className={`inline-flex h-10 items-center justify-center px-4 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      skydiveMode
                        ? 'bg-lime-400 text-neutral-950 hover:bg-lime-300'
                        : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90'
                    }`}
                  >
                    {skydiveMode ? 'Skydive ON' : 'Enable Skydive'}
                  </button>
                </div>
              </div>

              <div className="max-w-sm space-y-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t.settings.cursorSpeed}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900">
                  {(['slow', 'normal', 'fast'] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => onCursorSpeedChange(sp)}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        cursorSpeed === sp
                          ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      {t.settings.speeds[sp]}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-neutral-900 dark:text-white" />
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    {t.settings.managePermissions}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Review microphone, screen capture, mouse control, and terminal permissions.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPermissions}
                className="inline-flex h-10 items-center justify-center px-4 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
              >
                {t.settings.openPermissionsModal}
              </button>
            </section>
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Keyboard Shortcuts
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Navigate OpenAgent without leaving your keyboard.
                </p>
              </div>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                {[
                  { action: 'Open Command Palette', keys: 'Ctrl + K' },
                  { action: 'Switch views (Agent, Browser, Skills, Media, Terminal, Security)', keys: 'Alt + 1 – 6' },
                  { action: 'Open Settings', keys: 'Alt + ,' },
                  { action: 'New chat (clear messages)', keys: 'Ctrl + Shift + O' },
                  { action: 'Insert new line in chat composer', keys: 'Shift + Enter' },
                  { action: 'Stop Skydive / close overlays', keys: 'Esc' },
                ].map((row) => (
                  <div key={row.action} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-neutral-700 dark:text-neutral-300">{row.action}</span>
                    <kbd className="font-mono tabular-nums text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
