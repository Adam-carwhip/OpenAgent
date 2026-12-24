import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';

dotenv.config(process.env.DOTENV_CONFIG_PATH ? { path: process.env.DOTENV_CONFIG_PATH } : undefined);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

type ProviderId = 'nvidia' | 'gemini' | 'groq' | 'openrouter';
type TaskKind = 'code' | 'video' | 'reasoning' | 'fast' | 'vision' | 'search' | 'hack' | 'media';

interface ProviderConfig {
  id: ProviderId;
  name: string;
  envVar: string;
  baseUrl: string;
  defaultModel: string;
  keyUrl: string;
  freeTierNote: string;
  rank: number;
  bestFor: string;
  strengths: string[];
}

const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.5-flash-lite',
    keyUrl: 'https://aistudio.google.com/apikey',
    freeTierNote: 'Free tier with huge 1M+ token context window & native multimodal vision.',
    rank: 1,
    bestFor: 'Best overall: huge context, vision/docs & reliable free tier',
    strengths: ['1M+ Context', 'Vision & Multimodal', 'Code & Apps', 'Free Tier'],
  },
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    envVar: 'NVIDIA_API_KEY',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'moonshotai/kimi-k3.1-pro',
    keyUrl: 'https://build.nvidia.com',
    freeTierNote: 'Free prototyping credits for Kimi K3.1 Pro, Nemotron 3 Ultra & Qwen.',
    rank: 2,
    bestFor: 'Deep reasoning, game/app building & enterprise open models',
    strengths: ['Deep Reasoning', 'App & Game Code', 'Vision (Kimi)', 'Large Models'],
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    envVar: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-120b',
    keyUrl: 'https://console.groq.com/keys',
    freeTierNote: 'Free ultra-fast LPU inference for gpt-oss-120b & gpt-oss-20b.',
    rank: 3,
    bestFor: 'Fastest speed: instant chat, quick commands & agent loops',
    strengths: ['Sub-Second Speed', 'Agent Loops', 'Open Weights', 'Free Tier'],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'nvidia/nemotron-3.5-lightning:free',
    keyUrl: 'https://openrouter.ai/keys',
    freeTierNote: 'Live :free open models (Nemotron 3.5 Lightning & Super VL vision) via one key.',
    rank: 4,
    bestFor: 'Widest free model variety & backup vision/reasoning models',
    strengths: ['Free Model Variety', 'Super VL Vision Free', 'Nemotron Free', 'Backup Route'],
  },
};

// Ordered best -> last
const PROVIDER_ORDER: ProviderId[] = ['gemini', 'nvidia', 'groq', 'openrouter'];

const TASK_ROUTE_PRIORITY: Record<TaskKind, Array<{ provider: ProviderId; model: string }>> = {
  code: [
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ],
  video: [
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ],
  reasoning: [
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ],
  hack: [
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'gemini', model: 'gemini-3.5-flash' },
  ],
  vision: [
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
  ],
  media: [
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'nvidia', model: 'moonshotai/kimi-k3.1-pro' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
  ],
  search: [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' },
  ],
  fast: [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' },
  ],
};

function inferTaskKindFromPrompt(prompt: string, hasImages: boolean): TaskKind {
  if (hasImages) return 'vision';
  const p = prompt.toLowerCase();
  if (/\b(video|reel|tiktok|short|promo|animation|motion graphic|فيديو|موشن|انيميشن|اعلان)\b/i.test(p)) return 'video';
  if (/\b(build|create|code|app|game|website|landing|html|css|js|python|react|rust|c\+\+|calculator|dashboard|لعبة|تطبيق|موقع|كود|برنامج|صفحة)\b/i.test(p)) return 'code';
  if (/\b(security|audit|harden|vuln|cve|exploit|defense|cyber|أمان|ثغرة|حماية)\b/i.test(p)) return 'hack';
  if (/\b(plan|architect|compare|analyze|debug|math|proof|solve|why|think|خطة|تحليل|حل|مقارنة|سبب|اشرح)\b/i.test(p)) return 'reasoning';
  if (/\b(search|find|news|latest|price|lookup|ابحث|اخبار|سعر)\b/i.test(p)) return 'search';
  return 'fast';
}

function getCandidateRoutes(opts: {
  requestedProvider: ProviderId;
  requestedModel: string;
  taskKind?: TaskKind;
  autoRoute?: boolean;
}): Array<{ provider: ProviderId; model: string }> {
  const { requestedProvider, requestedModel, taskKind = 'fast', autoRoute = false } = opts;
  if (!autoRoute) {
    return [{ provider: requestedProvider, model: requestedModel }];
  }

  const ordered: Array<{ provider: ProviderId; model: string }> = [];
  const seen = new Set<string>();
  const pushIfConfigured = (provider: ProviderId, model: string) => {
    if (!isProviderConfigured(provider)) return;
    const key = `${provider}:${model}`;
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push({ provider, model });
  };

  for (const cand of TASK_ROUTE_PRIORITY[taskKind] ?? TASK_ROUTE_PRIORITY.fast) {
    pushIfConfigured(cand.provider, cand.model);
  }
  // Ensure any other configured provider can act as a last-resort backup
  for (const p of PROVIDER_ORDER) {
    pushIfConfigured(p, PROVIDERS[p].defaultModel);
  }

  if (ordered.length === 0) {
    return [{ provider: requestedProvider, model: requestedModel }];
  }
  return ordered;
}

function buildAutoRoutingSummary() {
  const categories: Array<{ id: TaskKind; label: string; desc: string }> = [
    { id: 'code', label: 'Coding & Apps', desc: 'Games, websites, tools & multi-file projects' },
    { id: 'reasoning', label: 'Deep Reasoning', desc: 'Planning, architecture, debugging & hard logic' },
    { id: 'vision', label: 'Vision & Large Docs', desc: 'Images, screenshots & massive context windows' },
    { id: 'fast', label: 'Fast Chat & Search', desc: 'Instant replies, web research & agent steps' },
  ];
  return categories.map((cat) => {
    const candidates = TASK_ROUTE_PRIORITY[cat.id];
    const active = candidates.find((c) => isProviderConfigured(c.provider)) ?? null;
    return {
      task: cat.id,
      label: cat.label,
      description: cat.desc,
      activeProvider: active?.provider ?? null,
      activeProviderName: active ? PROVIDERS[active.provider].name : null,
      activeModel: active?.model ?? null,
      preferredChain: candidates.slice(0, 4).map((c) => ({
        provider: c.provider,
        providerName: PROVIDERS[c.provider].name,
        model: c.model,
        configured: isProviderConfigured(c.provider),
      })),
    };
  });
}

function normalizeProvider(raw?: unknown): ProviderId {
  const val = String(raw || '').toLowerCase().trim();
  if (val === 'gemini' || val === 'google') return 'gemini';
  if (val === 'groq') return 'groq';
  if (val === 'openrouter') return 'openrouter';
  return 'nvidia';
}

function normalizeReasoningEffort(raw?: unknown): 'low' | 'medium' | 'high' {
  const val = String(raw || '').toLowerCase().trim();
  if (val === 'high') return 'high';
  if (val === 'medium') return 'medium';
  return 'low';
}

function sanitizeModelId(raw: unknown, fallback: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.length > 100 || !/^[a-zA-Z0-9._:/-]+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function getModel(requested?: string, provider: ProviderId = 'nvidia'): string {
  return sanitizeModelId(requested, PROVIDERS[provider].defaultModel);
}

function getNormalizedProviderKey(provider: ProviderId): string {
  const envVar = PROVIDERS[provider].envVar;
  let value = (process.env[envVar] ?? '').trim();
  const assignRe = new RegExp(`^${envVar}\\s*=`, 'i');
  if (assignRe.test(value)) {
    value = value.replace(assignRe, '').trim();
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  if (/^Bearer\s+/i.test(value)) {
    value = value.replace(/^Bearer\s+/i, '').trim();
  }
  return value.replace(/\s+/g, '');
}

function isProviderConfigured(provider: ProviderId): boolean {
  const value = getNormalizedProviderKey(provider);
  return Boolean(value && !value.startsWith('MY_'));
}

function getProviderStatuses() {
  return PROVIDER_ORDER.map((id) => {
    const cfg = PROVIDERS[id];
    return {
      id: cfg.id,
      name: cfg.name,
      envVar: cfg.envVar,
      configured: isProviderConfigured(id),
      keyUrl: cfg.keyUrl,
      freeTierNote: cfg.freeTierNote,
      defaultModel: cfg.defaultModel,
      rank: cfg.rank,
      bestFor: cfg.bestFor,
      strengths: cfg.strengths,
    };
  });
}

function getProviderMissingError(provider: ProviderId): string {
  const cfg = PROVIDERS[provider];
  return `${cfg.envVar} is not configured. Add it in AI Studio Settings > Secrets or your local .env file on desktop (${cfg.name}).`;
}

async function callSingleProvider(opts: {
  provider: ProviderId;
  model: string;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
  reasoningEffort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  seed?: number;
  imageUrls?: string[];
}): Promise<string> {
  const { provider, model, systemInstruction, prompt, expectJson, reasoningEffort, maxTokens, seed, imageUrls } = opts;
  const cfg = PROVIDERS[provider];
  const apiKey = getNormalizedProviderKey(provider);
  if (!apiKey || apiKey.startsWith('MY_')) {
    throw Object.assign(new Error(getProviderMissingError(provider)), { statusCode: 503 });
  }
  const sys = expectJson
    ? `${systemInstruction}\n\nIMPORTANT: Respond with ONLY a valid raw JSON object. Do not wrap in markdown fences or add commentary.`
    : systemInstruction;

  const safeImages = Array.isArray(imageUrls)
    ? imageUrls
        .map((u) => String(u || '').trim())
        .filter((u) => /^https?:\/\//i.test(u) || /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(u))
        .slice(0, 6)
    : [];

  const userContent =
    safeImages.length > 0 && provider !== 'groq'
      ? [
          { type: 'text', text: prompt },
          ...safeImages.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        ]
      : prompt;

  const isKimiPro = provider === 'nvidia' && model.toLowerCase().includes('kimi-k3.1-pro');
  const bodyPayload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: userContent },
    ],
    stream: false,
  };

  if (isKimiPro) {
    bodyPayload.seed = seed ?? 0;
    bodyPayload.reasoning_effort = reasoningEffort ?? 'low';
  }
  if (typeof maxTokens === 'number') {
    bodyPayload.max_tokens = maxTokens;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
    headers['X-Title'] = 'OpenAgent';
  }

  const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyPayload),
  });
  const rawText = await resp.text();
  let json: {
    error?: { message?: string } | string;
    detail?: string;
    title?: string;
    message?: string;
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  } = {};
  try {
    json = JSON.parse(rawText);
  } catch {
    // non-JSON response
  }
  if (!resp.ok) {
    const errRoot = (Array.isArray(json) ? json[0] : json) as {
      error?: { message?: string } | string;
      detail?: string;
      title?: string;
      message?: string;
    };
    const providerMsg =
      (typeof errRoot?.error === 'string' ? errRoot.error : errRoot?.error?.message) ||
      errRoot?.detail ||
      errRoot?.message ||
      errRoot?.title ||
      '';
    const message =
      resp.status === 401 || resp.status === 403
        ? `${cfg.name} rejected your API key (HTTP ${resp.status})${providerMsg ? `: ${providerMsg}` : ''}. Update ${cfg.envVar} in Settings > Secrets (or your local .env file on desktop) with a valid active key.`
        : providerMsg || `${cfg.name} returned HTTP ${resp.status}`;
    throw Object.assign(new Error(message), { statusCode: resp.status });
  }
  const content = json?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
  }
  return String(content ?? '');
}

async function callAiProviderWithMeta(opts: {
  provider?: ProviderId;
  model: string;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
  reasoningEffort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  seed?: number;
  imageUrls?: string[];
  autoRoute?: boolean;
  taskKind?: TaskKind;
}): Promise<{ text: string; usedProvider: ProviderId; usedModel: string; autoRouted: boolean }> {
  const requestedProvider: ProviderId = opts.provider ? normalizeProvider(opts.provider) : 'gemini';
  const candidates = getCandidateRoutes({
    requestedProvider,
    requestedModel: opts.model,
    taskKind: opts.taskKind,
    autoRoute: Boolean(opts.autoRoute),
  });

  let lastErr: unknown = null;
  for (const cand of candidates) {
    try {
      const text = await callSingleProvider({
        ...opts,
        provider: cand.provider,
        model: cand.model,
      });
      return {
        text,
        usedProvider: cand.provider,
        usedModel: cand.model,
        autoRouted: Boolean(opts.autoRoute),
      };
    } catch (err) {
      lastErr = err;
      if (!opts.autoRoute || candidates.length <= 1) {
        throw err;
      }
      // Continue trying the next configured provider/model in ranked order
    }
  }
  throw lastErr ?? new Error('No configured AI provider could respond.');
}

async function callAiProvider(opts: Parameters<typeof callAiProviderWithMeta>[0]): Promise<string> {
  const res = await callAiProviderWithMeta(opts);
  return res.text;
}

// Local On-Device Database (atomic JSON file, no cloud/Google account required)
const LOCAL_DB_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

interface LocalConversation {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  model: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface LocalDatabase {
  version: number;
  updatedAtMs: number;
  conversations: LocalConversation[];
  messages: Record<string, Array<Record<string, unknown>>>;
}

function getLocalDbPath(): string {
  const configured = process.env.OPENAGENT_DB_PATH?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(process.cwd(), 'data', 'openagent-db.json');
}

function createEmptyLocalDb(): LocalDatabase {
  return {
    version: 1,
    updatedAtMs: Date.now(),
    conversations: [],
    messages: {},
  };
}

function readLocalDb(): LocalDatabase {
  const dbPath = getLocalDbPath();
  try {
    if (!fs.existsSync(dbPath)) return createEmptyLocalDb();
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
    const messages = parsed.messages && typeof parsed.messages === 'object' && !Array.isArray(parsed.messages)
      ? parsed.messages
      : {};
    return {
      version: 1,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
      conversations: conversations as LocalConversation[],
      messages: messages as Record<string, Array<Record<string, unknown>>>,
    };
  } catch {
    return createEmptyLocalDb();
  }
}

function writeLocalDb(db: LocalDatabase): void {
  const dbPath = getLocalDbPath();
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });
  db.updatedAtMs = Date.now();
  const tmpPath = `${dbPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, dbPath);
}

function clampLocalStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').slice(0, maxLen);
}

function sanitizeLocalMessage(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const msg = raw as Record<string, unknown>;
  const id = String(msg.id ?? '').trim();
  if (!LOCAL_DB_ID_RE.test(id)) return null;
  const cleaned: Record<string, unknown> = {
    id,
    role: msg.role === 'user' ? 'user' : 'agent',
    text: clampLocalStr(msg.text, 64000),
    time: clampLocalStr(msg.time || '00:00', 32),
  };
  const validCategories = new Set(['desktop', 'search', 'media', 'code', 'video', 'chat']);
  if (typeof msg.category === 'string' && validCategories.has(msg.category)) {
    cleaned.category = msg.category;
  }
  if (typeof msg.isError === 'boolean') cleaned.isError = msg.isError;
  if (typeof msg.actionLabel === 'string') cleaned.actionLabel = clampLocalStr(msg.actionLabel, 80);
  if (typeof msg.actionView === 'string') cleaned.actionView = clampLocalStr(msg.actionView, 32);
  if (typeof msg.codeTabId === 'string') cleaned.codeTabId = clampLocalStr(msg.codeTabId, 128);
  if (msg.codeTabKind === 'code' || msg.codeTabKind === 'video') cleaned.codeTabKind = msg.codeTabKind;
  if (Array.isArray(msg.steps)) {
    cleaned.steps = msg.steps.slice(0, 20).map((s) => {
      const step = (s ?? {}) as Record<string, unknown>;
      return {
        label: clampLocalStr(step.label, 200),
        target: clampLocalStr(step.target || 'chat', 32),
        status: clampLocalStr(step.status || 'done', 16),
      };
    });
  }
  if (Array.isArray(msg.osActions)) {
    cleaned.osActions = msg.osActions.slice(0, 20).map((a) => {
      const act = (a ?? {}) as Record<string, unknown>;
      const out: Record<string, unknown> = {
        type: clampLocalStr(act.type, 32),
        value: clampLocalStr(act.value, 2000),
        label: clampLocalStr(act.label, 200),
      };
      if (typeof act.status === 'string') out.status = clampLocalStr(act.status, 16);
      if (typeof act.result === 'string') out.result = clampLocalStr(act.result, 4000);
      if (typeof act.imageDataUrl === 'string' && act.imageDataUrl.length < 250_000 && act.imageDataUrl.startsWith('data:image/')) {
        out.imageDataUrl = act.imageDataUrl;
      }
      return out;
    });
  }
  if (Array.isArray(msg.sources)) {
    cleaned.sources = msg.sources.slice(0, 15).map((s) => {
      const src = (s ?? {}) as Record<string, unknown>;
      return {
        url: clampLocalStr(src.url, 500),
        title: clampLocalStr(src.title || src.url, 200),
      };
    });
  }
  return cleaned;
}

function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/local-db/status', (_req, res) => {
    const db = readLocalDb();
    const messageCount = Object.values(db.messages).reduce((acc, list) => acc + (Array.isArray(list) ? list.length : 0), 0);
    const dbPath = getLocalDbPath();
    res.json({
      ok: true,
      mode: 'local-file',
      fileName: path.basename(dbPath),
      conversationCount: db.conversations.length,
      messageCount,
      updatedAtMs: db.updatedAtMs,
    });
  });

  app.get('/api/local-db/conversations', (_req, res) => {
    const db = readLocalDb();
    const items = [...db.conversations].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    res.json({ conversations: items });
  });

  app.post('/api/local-db/conversations', (req, res) => {
    const id = String(req.body?.id ?? '').trim();
    if (!LOCAL_DB_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const db = readLocalDb();
    const now = Date.now();
    const title = clampLocalStr(String(req.body?.title ?? '').trim() || 'New chat', 120);
    const preview = clampLocalStr(String(req.body?.lastMessagePreview ?? req.body?.preview ?? '').trim(), 200);
    const model = clampLocalStr(req.body?.model ?? '', 120);
    const existingIdx = db.conversations.findIndex((c) => c.id === id);
    const record: LocalConversation = {
      id,
      ownerId: 'local',
      title,
      lastMessagePreview: preview,
      messageCount: typeof req.body?.messageCount === 'number' ? Math.max(0, Math.min(5000, Math.round(req.body.messageCount))) : 0,
      model,
      createdAtMs: existingIdx >= 0 ? db.conversations[existingIdx].createdAtMs : now,
      updatedAtMs: now,
    };
    if (existingIdx >= 0) {
      db.conversations[existingIdx] = record;
    } else {
      db.conversations.unshift(record);
      if (db.conversations.length > 2000) {
        const removed = db.conversations.splice(2000);
        for (const r of removed) delete db.messages[r.id];
      }
    }
    if (!Array.isArray(db.messages[id])) db.messages[id] = [];
    writeLocalDb(db);
    res.json({ ok: true, conversation: record });
  });

  app.patch('/api/local-db/conversations/:id', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!LOCAL_DB_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const db = readLocalDb();
    const idx = db.conversations.findIndex((c) => c.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const curr = db.conversations[idx];
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      curr.title = clampLocalStr(req.body.title.trim(), 120);
    }
    if (typeof req.body?.lastMessagePreview === 'string' || typeof req.body?.preview === 'string') {
      curr.lastMessagePreview = clampLocalStr((req.body.lastMessagePreview ?? req.body.preview).trim(), 200);
    }
    if (typeof req.body?.messageCount === 'number') {
      curr.messageCount = Math.max(0, Math.min(5000, Math.round(req.body.messageCount)));
    }
    if (typeof req.body?.model === 'string') {
      curr.model = clampLocalStr(req.body.model, 120);
    }
    curr.updatedAtMs = Date.now();
    db.conversations[idx] = curr;
    writeLocalDb(db);
    res.json({ ok: true, conversation: curr });
  });

  app.delete('/api/local-db/conversations/:id', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!LOCAL_DB_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const db = readLocalDb();
    db.conversations = db.conversations.filter((c) => c.id !== id);
    delete db.messages[id];
    writeLocalDb(db);
    res.json({ ok: true });
  });

  app.get('/api/local-db/conversations/:id/messages', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!LOCAL_DB_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const db = readLocalDb();
    res.json({ messages: Array.isArray(db.messages[id]) ? db.messages[id] : [] });
  });

  app.post('/api/local-db/conversations/:id/messages', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!LOCAL_DB_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const cleaned = sanitizeLocalMessage(req.body?.message ?? req.body);
    if (!cleaned) {
      res.status(400).json({ error: 'Invalid message payload.' });
      return;
    }
    const db = readLocalDb();
    const list = Array.isArray(db.messages[id]) ? db.messages[id] : [];
    const existingIdx = list.findIndex((m) => m.id === cleaned.id);
    if (existingIdx >= 0) {
      list[existingIdx] = cleaned;
    } else {
      list.push(cleaned);
      if (list.length > 1000) list.splice(0, list.length - 1000);
    }
    db.messages[id] = list;
    const convIdx = db.conversations.findIndex((c) => c.id === id);
    if (convIdx >= 0) {
      db.conversations[convIdx].messageCount = list.length;
      db.conversations[convIdx].updatedAtMs = Date.now();
      const previewText = String(cleaned.text || '').trim();
      if (previewText) db.conversations[convIdx].lastMessagePreview = clampLocalStr(previewText, 200);
    }
    writeLocalDb(db);
    res.json({ ok: true, count: list.length });
  });

  app.get('/api/local-db/export', (_req, res) => {
    const db = readLocalDb();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="openagent-local-backup.json"');
    res.send(JSON.stringify(db, null, 2));
  });

  app.post('/api/local-db/import', (req, res) => {
    const incoming = req.body as Partial<LocalDatabase>;
    if (!incoming || !Array.isArray(incoming.conversations) || !incoming.messages || typeof incoming.messages !== 'object') {
      res.status(400).json({ error: 'Invalid backup file format.' });
      return;
    }
    const db = createEmptyLocalDb();
    const seen = new Set<string>();
    for (const item of incoming.conversations.slice(0, 2000)) {
      if (!item || typeof item !== 'object') continue;
      const cid = String(item.id ?? '').trim();
      if (!LOCAL_DB_ID_RE.test(cid) || seen.has(cid)) continue;
      seen.add(cid);
      const rawMsgs = Array.isArray((incoming.messages as Record<string, unknown>)[cid])
        ? ((incoming.messages as Record<string, unknown[]>)[cid]).slice(-1000)
        : [];
      const msgs = rawMsgs.map(sanitizeLocalMessage).filter((m): m is Record<string, unknown> => m !== null);
      db.messages[cid] = msgs;
      db.conversations.push({
        id: cid,
        ownerId: 'local',
        title: clampLocalStr(String(item.title || 'Imported chat').trim(), 120),
        lastMessagePreview: clampLocalStr(String(item.lastMessagePreview || '').trim(), 200),
        messageCount: msgs.length,
        model: clampLocalStr(item.model || '', 120),
        createdAtMs: typeof item.createdAtMs === 'number' ? item.createdAtMs : Date.now(),
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : Date.now(),
      });
    }
    writeLocalDb(db);
    res.json({ ok: true, conversationCount: db.conversations.length });
  });

  app.post('/api/local-db/clear', (_req, res) => {
    writeLocalDb(createEmptyLocalDb());
    res.json({ ok: true });
  });

  app.get('/api/agent/models', (_req, res) => {
    const providers = getProviderStatuses();
    const firstConfigured = providers.find((p) => p.configured)?.id ?? 'gemini';
    res.json({
      configured: providers.some((p) => p.configured),
      defaultProvider: firstConfigured,
      defaultModel: PROVIDERS[firstConfigured as ProviderId].defaultModel,
      providers,
      autoRouting: buildAutoRoutingSummary(),
      models: [
        {
          id: 'moonshotai/kimi-k3.1-pro',
          provider: 'nvidia',
          name: 'Kimi K3.1 Pro (NVIDIA)',
          descriptionEn: 'Top multimodal vision, planning, and full-app coding model with adjustable reasoning.',
          rank: 1,
          bestFor: 'Best for apps, games, planning & vision',
          freeTier: true,
        },
        {
          id: 'gemini-3.1-pro-preview',
          provider: 'gemini',
          name: 'Gemini 3.1 Pro',
          descriptionEn: 'Frontier coding, architecture, and deep multi-step reasoning via Google AI Studio.',
          rank: 2,
          bestFor: 'Best for hardest coding & architecture',
          freeTier: false,
        },
        {
          id: 'gemini-3.5-flash',
          provider: 'gemini',
          name: 'Gemini 3.5 Flash',
          descriptionEn: 'Fast multimodal model with huge 1M+ token context via Google AI Studio free tier.',
          rank: 3,
          bestFor: 'Best free all-rounder & long docs',
          freeTier: true,
        },
        {
          id: 'nvidia/nemotron-3.5-super-vl:free',
          provider: 'openrouter',
          name: 'Nemotron 3.5 Super VL (Free)',
          descriptionEn: 'Free multimodal vision & reasoning model on OpenRouter.',
          rank: 4,
          bestFor: 'Best free vision & screenshot control',
          freeTier: true,
        },
        {
          id: 'nvidia/nemotron-3-ultra-550b-a55b',
          provider: 'nvidia',
          name: 'Nemotron 3 Ultra 550B',
          descriptionEn: 'Frontier large-scale reasoning and architecture model on NVIDIA NIM.',
          rank: 5,
          bestFor: 'Best for massive open reasoning',
          freeTier: true,
        },
        {
          id: 'openai/gpt-oss-120b',
          provider: 'groq',
          name: 'GPT-OSS 120B (Groq Free)',
          descriptionEn: 'Large open reasoning powerhouse served ultra-fast on Groq.',
          rank: 6,
          bestFor: 'Best fast heavy reasoning & coding',
          freeTier: true,
        },
        {
          id: 'nvidia/nemotron-3.5-lightning:free',
          provider: 'openrouter',
          name: 'Nemotron 3.5 Lightning (Free)',
          descriptionEn: 'Fast open coding & agent model on OpenRouter free tier.',
          rank: 7,
          bestFor: 'Best fast free coding & agents',
          freeTier: true,
        },
        {
          id: 'openai/gpt-oss-20b',
          provider: 'groq',
          name: 'GPT-OSS 20B (Groq Free)',
          descriptionEn: 'Ultra-fast assistant running at sub-second LPU speeds on Groq free tier.',
          rank: 8,
          bestFor: 'Best instant daily chat & search',
          freeTier: true,
        },
        {
          id: 'qwen/qwen4-35b-a3b',
          provider: 'nvidia',
          name: 'Qwen 4 35B (NVIDIA)',
          descriptionEn: 'High-accuracy multilingual and coding assistant on NVIDIA NIM.',
          rank: 9,
          bestFor: 'Best for Arabic & multilingual',
          freeTier: true,
        },
        {
          id: 'qwen/qwen3-coder:free',
          provider: 'openrouter',
          name: 'Qwen 3 Coder (OpenRouter)',
          descriptionEn: 'Dedicated coding & app-building model on OpenRouter.',
          rank: 10,
          bestFor: 'Dedicated code generation',
          freeTier: false,
        },
        {
          id: 'deepseek/deepseek-r1-0528:free',
          provider: 'openrouter',
          name: 'DeepSeek R1 (OpenRouter)',
          descriptionEn: 'Open-weight deep reasoning model on OpenRouter.',
          rank: 11,
          bestFor: 'Deep reasoning & logic',
          freeTier: false,
        },
        {
          id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
          provider: 'nvidia',
          name: 'Nemotron 3.5 Lightning 30B',
          descriptionEn: 'Fast general coding, agent loops, and reasoning hosted on NVIDIA NIM.',
          rank: 12,
          bestFor: 'Fast agent tool loops',
          freeTier: true,
        },
        {
          id: 'google/gemma-4-31b-it:free',
          provider: 'openrouter',
          name: 'Gemma 4 31B (OpenRouter Free)',
          descriptionEn: 'Open-weights instruction & multimodal model free on OpenRouter.',
          rank: 13,
          bestFor: 'Strong free open chat & vision',
          freeTier: true,
        },
        {
          id: 'gemini-3.5-flash-lite',
          provider: 'gemini',
          name: 'Gemini 3.5 Flash-Lite',
          descriptionEn: 'Lightweight, high-throughput free tier model for rapid agent steps.',
          rank: 14,
          bestFor: 'Ultra-high free quota & speed',
          freeTier: true,
        },
        {
          id: 'z-ai/glm-5.3:free',
          provider: 'openrouter',
          name: 'GLM 5.3 (OpenRouter Free)',
          descriptionEn: 'Capable multilingual & coding model on OpenRouter free tier.',
          rank: 15,
          bestFor: 'Free multilingual backup',
          freeTier: true,
        },
      ],
    });
  });

  app.post('/api/agent/reload-env', (_req, res) => {
    try {
      const envPath = process.env.DOTENV_CONFIG_PATH || path.resolve(process.cwd(), '.env');
      dotenv.config({ path: envPath, override: true });
      const providers = getProviderStatuses();
      res.json({
        reloaded: true,
        configured: providers.some((p) => p.configured),
        providers,
        autoRouting: buildAutoRoutingSummary(),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reload .env' });
    }
  });

  app.post('/api/agent/test-provider', async (req, res) => {
    const provider = normalizeProvider(req.body?.provider);
    const model = getModel(req.body?.model, provider);
    const started = Date.now();
    try {
      await callAiProvider({
        provider,
        model,
        systemInstruction: 'Reply with OK only.',
        prompt: 'ping',
        reasoningEffort: normalizeReasoningEffort(req.body?.thinkingLevel),
        maxTokens: 16,
      });
      res.json({ ok: true, provider, model, latencyMs: Date.now() - started });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 500;
      res.status(status).json({
        ok: false,
        provider,
        model,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : `${PROVIDERS[provider].name} test failed`,
      });
    }
  });

  app.post('/api/agent/plan', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const vibeMode = Boolean(req.body?.vibeMode);
      const skydiveMode = Boolean(req.body?.skydiveMode);
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);
      const activeSkills: Array<{ name?: string; instruction?: string }> = Array.isArray(req.body?.activeSkills)
        ? req.body.activeSkills.slice(0, 12)
        : [];
      const activeTools: Array<{ name?: string; description?: string; kind?: string; template?: string }> =
        Array.isArray(req.body?.activeTools) ? req.body.activeTools.slice(0, 20) : [];
      const skillBlock =
        activeSkills.length > 0
          ? `\n\nActive User Skills (follow these instructions closely):\n${activeSkills
              .map((s) => `- ${String(s.name || 'Skill')}: ${String(s.instruction || '')}`)
              .join('\n')}`
          : '';
      const toolsBlock =
        activeTools.length > 0
          ? `\n\nActive Custom User Tools (use these in osActions whenever relevant by substituting placeholders like {{query}} or {{target}}):\n${activeTools
              .map(
                (t) =>
                  `- [${String(t.kind || 'command')}] ${String(t.name || 'Tool')}: ${String(t.description || '')} | template: ${String(t.template || '')}`
              )
              .join('\n')}`
          : '';
      const vibeBlock = vibeMode
        ? `\n\nHACKING MODE IS ON:
Act as an elite, fast-moving systems hacker, game-dev prototyper, and defensive security engineer.
- Prefer direct, high-leverage terminal commands, compiler checks (cargo check, cmake, g++ -fsanitize=address, npm test), and crisp runnable file scaffolds.
- When asked about security, perform strictly defensive analysis, hardening, and authorized testing guidance (never provide malware, credential theft, or unauthorized exploit payloads).`
        : '';
      const skydiveBlock = skydiveMode
        ? `\n\nSKYDIVE LIVE CONTROL MODE IS ON:
The user wants you to actively drive their REAL mouse, keyboard, apps, and files step by step on their computer.
Include explicit "osActions" sequences (open_app, open_url, open_path, move_mouse, click, drag_mouse, scroll, type_text, press_key, read_file, write_file, list_dir, delete_file, clipboard_read, clipboard_write, screenshot, run_command) so every action executes visibly on their desktop.`
        : '';

      if (!prompt) {
        res.status(400).json({ error: 'Please enter a prompt first.' });
        return;
      }

      const systemInstruction = `You are OpenAgent, an autonomous AI agent with:
1. A built-in live Code & Video Studio Editor tab that writes real multi-file HTML/CSS/JS apps, games, websites, tools, and animated HTML5 Canvas/SVG videos with instant live preview.
2. A built-in live Browser tab that searches the web and reads sources.
3. Full access to the user's REAL computer via the local desktop bridge (when connected).

Classify the request into ONE primary category:
- "code": building, creating, coding, or making ANY app, game, website, landing page, calculator, dashboard, tool, animation, script, or software project. (Always prefer "code" when the user wants to build an app/game/site/code — OpenAgent will first create a Plan with multiple-choice questions, then open the live Code Editor tab and write the code in front of them!)
- "video": creating, generating, making, or animating a video, promo, reel, TikTok/Short clip, motion graphics, intro, explainer video, or slideshow video. (OpenAgent will plan + ask questions, then open a live Video + Code tab where the user watches it write the video code and play the rendered animation!)
- "search": searching the live web for news, facts, tutorials, prices, documentation, or research.
- "desktop": opening real OS apps/files/folders/websites, mouse/keyboard/scroll/drag/shortcuts, screenshots, clipboard, reading/writing/listing/deleting files on the PC, shell commands.
- "chat": general conversation, explanations, short answers that do not build code, make a video, search the web, or control the PC.

When the user asks to open or visit any website or social app (TikTok, Instagram, YouTube, X/Twitter, Reddit, Facebook, WhatsApp Web, Discord, Twitch, GitHub, Google, etc.) or search a site directly, classify as "desktop" and include an "open_url" action with the exact https:// URL.${vibeBlock}${skydiveBlock}${toolsBlock}

Provide 1 to 6 concrete "osActions" ONLY when category is "desktop" (otherwise return an empty array []):
- type "open_url": value is a full https:// URL (e.g. "https://www.tiktok.com", "https://www.youtube.com/results?search_query=...")
- type "open_app": value is the app name/command (e.g. "code", "chrome", "edge", "notepad", "calc", "paint", "settings", "taskmgr", "explorer", "desktop", "downloads", "documents", "powershell", "cmd")
- type "open_path": value is any file or folder path on the PC (supports absolute paths like "C:\\Users\\...", "~", "Desktop/...", "Downloads", "Documents", or workspace-relative paths)
- type "list_dir": value is any folder path to inspect (e.g. "Desktop", "Downloads", ".", "C:\\Projects")
- type "read_file": value is any text file path on the PC to read (e.g. "Desktop/notes.txt", "package.json")
- type "write_file": value is any file path on the PC to create/save (e.g. "Desktop/hello.txt", "src/Video.tsx", "app.js")
- type "delete_file": value is a file/folder path to safely move to the Recycle Bin (only when the user explicitly asks to delete)
- type "run_command": value is a shell command (PowerShell/cmd on Windows, bash on Linux/macOS)
- type "type_text": value is text to type into the active window
- type "press_key": value is a keyboard key or shortcut combo (e.g. "CTRL+S", "CTRL+SHIFT+P", "ALT+TAB", "WIN+R", "WIN+E", "ENTER", "ESC", "TAB", "F5")
- type "move_mouse": value is screen coordinates "x,y" (e.g. "640,360")
- type "click": value is "left", "right", or "double"
- type "scroll": value is "down:5" or "up:5" (wheel notches)
- type "drag_mouse": value is "x1,y1->x2,y2" (e.g. "200,200->600,400")
- type "clipboard_read": value is "" (reads current PC clipboard text)
- type "clipboard_write": value is the text to copy to the PC clipboard
- type "screenshot": value is "screen" (captures primary display PNG and shows preview)

Return JSON with keys: category, title, summary, actionQuery, appToOpen, steps (array of {label, target}), osActions (array of {type, value, label}).
Write all human-readable labels and summary in concise English.${skillBlock}`;

      const hasImages = Array.isArray(req.body?.imageUrls) && req.body.imageUrls.length > 0;
      const autoRoute = Boolean(req.body?.autoRoute);
      const taskKind = inferTaskKindFromPrompt(prompt, hasImages);
      const { text: outputText, usedProvider, usedModel, autoRouted } = await callAiProviderWithMeta({
        provider,
        model,
        systemInstruction,
        prompt,
        expectJson: true,
        reasoningEffort: normalizeReasoningEffort(req.body?.thinkingLevel),
        imageUrls: hasImages ? req.body.imageUrls : undefined,
        autoRoute,
        taskKind,
      });

      const data = parseJsonSafe(outputText, {
        category: 'chat' as const,
        title: 'Executing Task',
        summary: outputText,
        actionQuery: prompt,
        appToOpen: '',
        steps: [
          { label: 'Analyzing request', target: 'chat' as const },
        ],
        osActions: [],
      });

      res.json({ ...data, usedProvider, usedModel, autoRouted, taskKind });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Failed to plan task';
      if (status === 401 || status === 403 || status === 503) {
        console.warn(`/api/agent/plan auth/config (${status}): ${message}`);
      } else {
        console.error('/api/agent/plan error:', err);
      }
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/workspace-plan', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const kind: 'code' | 'video' = req.body?.kind === 'video' ? 'video' : 'code';
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const systemInstruction =
        kind === 'video'
          ? `You are OpenAgent's Video & Motion Graphics Planner.
Before writing the animated video code (HTML5 Canvas/CSS/JS playable scene), design a short, clear build plan and ask 3 crisp multiple-choice questions so the user can pick their preferences.
Return STRICT JSON with keys:
- "kind": "video"
- "title": short project title
- "summary": 1-2 sentence plan overview
- "steps": array of 4 concise build steps
- "files": ["index.html", "style.css", "video.js"]
- "questions": array of 3 objects, each with:
  - "id": short slug (e.g. "aspect", "style", "duration")
  - "question": short clear question in the SAME language as the user's prompt (e.g. Arabic if user wrote Arabic, English if English)
  - "options": array of 3 or 4 short button labels (2-5 words each) in the same language
  - "allowCustom": true
Keep everything concise and practical.`
          : `You are OpenAgent's Software & Game Architect.
Before writing code in the live Code Editor, design a short, clear build plan and ask 3 crisp multiple-choice questions so the user can pick their preferences (e.g. style/theme, key features, difficulty/layout).
Return STRICT JSON with keys:
- "kind": "code"
- "title": short project title
- "summary": 1-2 sentence plan overview
- "steps": array of 4 concise build steps
- "files": array of 2-3 filenames like ["index.html", "style.css", "app.js"]
- "questions": array of 3 objects, each with:
  - "id": short slug (e.g. "style", "features", "mode")
  - "question": short clear question in the SAME language as the user's prompt (e.g. Arabic if user wrote Arabic, English if English)
  - "options": array of 3 or 4 short button labels (2-5 words each) in the same language
  - "allowCustom": true
Keep everything concise and practical.`;

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt,
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: req.body?.kind === 'video' ? 'video' : 'reasoning',
      });

      const fallbackQuestions =
        kind === 'video'
          ? [
              { id: 'aspect', question: 'Aspect ratio?', options: ['16:9 YouTube', '9:16 Reels / TikTok', '1:1 Square'], allowCustom: false },
              { id: 'style', question: 'Visual style?', options: ['Bold Neon Dark', 'Clean Minimal Light', 'Editorial Warm'], allowCustom: true },
              { id: 'duration', question: 'Video length?', options: ['10 seconds', '20 seconds', '30 seconds'], allowCustom: false },
            ]
          : [
              { id: 'style', question: 'Visual theme?', options: ['Modern Dark', 'Clean Light', 'Retro Arcade'], allowCustom: true },
              { id: 'complexity', question: 'Scope?', options: ['Simple & fast', 'Rich with extras', 'Full-featured'], allowCustom: true },
              { id: 'controls', question: 'Interaction?', options: ['Mouse & Touch', 'Keyboard & Mouse', 'Auto / Demo mode'], allowCustom: true },
            ];

      const raw = parseJsonSafe<{
        title?: string;
        summary?: string;
        steps?: unknown[];
        files?: unknown[];
        questions?: Array<{ id?: string; question?: string; options?: unknown[]; allowCustom?: boolean }>;
      }>(outputText, {});

      const questions =
        Array.isArray(raw.questions) && raw.questions.length > 0
          ? raw.questions
              .slice(0, 4)
              .map((q, idx) => ({
                id: String(q.id || `q${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, ''),
                question: String(q.question || `Option ${idx + 1}`).trim(),
                options: Array.isArray(q.options)
                  ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5)
                  : [],
                allowCustom: q.allowCustom !== false,
              }))
              .filter((q) => q.question && q.options.length >= 2)
          : fallbackQuestions;

      const files =
        Array.isArray(raw.files) && raw.files.length > 0
          ? raw.files.map((f) => String(f).trim()).filter(Boolean).slice(0, 5)
          : kind === 'video'
            ? ['index.html', 'style.css', 'video.js']
            : ['index.html', 'style.css', 'app.js'];

      const steps =
        Array.isArray(raw.steps) && raw.steps.length > 0
          ? raw.steps.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
          : kind === 'video'
            ? ['Design storyboard & scenes', 'Write HTML stage & controls', 'Style typography & motion', 'Code animated timeline engine']
            : ['Scaffold HTML structure', 'Design responsive CSS layout', 'Implement core logic & state', 'Polish interactions & preview'];

      res.json({
        kind,
        title: String(raw.title || (kind === 'video' ? 'Video Project' : 'App Project')).trim().slice(0, 80),
        summary: String(
          raw.summary ||
            (kind === 'video'
              ? 'Plan ready — pick your preferred format and style before generating the animated video.'
              : 'Plan ready — choose your options below and I will open the live Code Editor and start building.')
        ).trim(),
        steps,
        files,
        questions: questions.length > 0 ? questions : fallbackQuestions,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Failed to create build plan';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/workspace-build', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const kind: 'code' | 'video' = req.body?.kind === 'video' ? 'video' : 'code';
      const plan = req.body?.plan as { title?: string; summary?: string; files?: string[] } | undefined;
      const answers = (req.body?.answers ?? {}) as Record<string, string>;
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const answerSummary = Object.entries(answers)
        .filter(([, v]) => String(v || '').trim().length > 0)
        .map(([k, v]) => `- ${k}: ${String(v).trim()}`)
        .join('\n');

      const systemInstruction =
        kind === 'video'
          ? `You are OpenAgent's expert Motion Graphics & Video Engineer.
Build a COMPLETE, STUNNING, self-contained animated video player in pure HTML5 Canvas + CSS + JavaScript that runs instantly inside an iframe srcDoc with NO external build tools or broken CDN links.

Required files:
1. "index.html": clean semantic HTML containing a responsive <canvas id="stage"> video stage, floating/bottom playback controls (Play/Pause, Replay, timeline progress scrubber bar, time readout 0:00 / 0:XX, scene label). Link style.css and video.js via <link rel="stylesheet" href="style.css"> and <script src="video.js"></script>.
2. "style.css": sleek cinematic layout filling 100vh with dark backdrop, centered aspect-ratio stage, crisp player controls, smooth progress bar.
3. "video.js": real 60fps requestAnimationFrame motion-graphics engine with:
   - Smooth animated scenes (kinetic typography, geometric/particle background motion, gradient lighting, smooth wipe/fade/slide transitions)
   - Synchronized subtitles/captions per scene
   - Accurate playback clock, Play/Pause toggle, Replay, and interactive timeline scrubbing
   - Automatic looping with clean reset
   - High-DPI canvas scaling (devicePixelRatio)

Return STRICT JSON ONLY with keys:
{
  "title": "short title",
  "summary": "1-2 sentence summary of what was built",
  "aspectRatio": "16:9" | "9:16" | "1:1",
  "files": [
    { "name": "index.html", "language": "html", "content": "..." },
    { "name": "style.css", "language": "css", "content": "..." },
    { "name": "video.js", "language": "javascript", "content": "..." }
  ]
}
Write complete, bug-free, production-quality code. Never leave placeholders or TODOs.`
          : `You are OpenAgent's senior Full-Stack & Game Engineer.
Build a COMPLETE, POLISHED, immediately playable/usable self-contained web app or game in pure HTML + CSS + JavaScript that runs instantly inside an iframe srcDoc with NO build step and NO broken external dependencies.

Required files:
1. "index.html": clean semantic HTML linking <link rel="stylesheet" href="style.css"> and <script src="app.js"></script>.
2. "style.css": polished, responsive, high-craft UI with crisp typography, balanced spacing, hover/active states, and strong contrast.
3. "app.js": complete, bug-free interactive logic (full game loop, scoring, restart, keyboard & mouse/touch controls for games; complete working state, validation, and UX for apps).

Return STRICT JSON ONLY with keys:
{
  "title": "short title",
  "summary": "1-2 sentence summary of what was built",
  "files": [
    { "name": "index.html", "language": "html", "content": "..." },
    { "name": "style.css", "language": "css", "content": "..." },
    { "name": "app.js", "language": "javascript", "content": "..." }
  ]
}
Write complete, bug-free, production-quality code. Never leave placeholders or TODOs.`;

      const fullPrompt = [
        `User request: ${prompt}`,
        plan?.title ? `Plan title: ${plan.title}` : '',
        plan?.summary ? `Plan overview: ${plan.summary}` : '',
        answerSummary ? `User choices:\n${answerSummary}` : 'User choices: use best sensible defaults.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt: fullPrompt,
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: req.body?.kind === 'video' ? 'video' : 'code',
      });

      const parsed = parseJsonSafe<{
        title?: string;
        summary?: string;
        aspectRatio?: '16:9' | '9:16' | '1:1';
        files?: Array<{ name?: string; language?: string; content?: string }>;
      }>(outputText, {});

      let files = Array.isArray(parsed.files)
        ? parsed.files
            .map((f) => ({
              name: String(f.name || '').trim() || 'index.html',
              language: String(f.language || '').trim() || 'text',
              content: String(f.content ?? ''),
            }))
            .filter((f) => f.content.trim().length > 0)
        : [];

      if (files.length === 0) {
        const htmlMatch = outputText.match(/```html\s*([\s\S]*?)```/i);
        const rawHtml = htmlMatch?.[1]?.trim() || outputText.trim();
        if (rawHtml.length > 20) {
          files = [{ name: 'index.html', language: 'html', content: rawHtml }];
        } else {
          throw new Error('Model returned empty code output. Try again with a more specific prompt.');
        }
      }

      const rawRatio = parsed.aspectRatio;
      const aspectRatio: '16:9' | '9:16' | '1:1' =
        rawRatio === '9:16' || rawRatio === '1:1' ? rawRatio : '16:9';

      res.json({
        title: String(parsed.title || plan?.title || (kind === 'video' ? 'Video Scene' : 'App Build')).trim().slice(0, 80),
        summary: String(parsed.summary || 'Built and ready to preview live in the editor.').trim(),
        aspectRatio,
        files,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Failed to generate code';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/browse', async (req, res) => {
    try {
      const target = String(req.body?.target ?? '').trim();
      const question = String(req.body?.question ?? '').trim();
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!target) {
        res.status(400).json({ error: 'Enter a URL or search query.' });
        return;
      }

      const isUrl = /^https?:\/\//i.test(target);
      const prompt = isUrl
        ? question
          ? `Read ${target} and answer this question clearly in English: ${question}`
          : `Summarize the key content, features, and actionable takeaways from ${target} clearly in English.`
        : `Search and provide a clean, structured browser briefing in English for: ${target}${question ? `\nFocus on: ${question}` : ''}`;
      const systemInstruction =
        'You are OpenAgent built-in AI Browser assistant. Return clear, scannable notes with concise headings and bullets.';

      const sources: Array<{ url: string; title?: string }> = [];
      const summary = await callAiProvider({
        provider,
        model,
        systemInstruction: `${systemInstruction} Note: Use the built-in Live Web / Reader / Search tabs for live page fetching and open-web results; provide your best structured briefing and flag anything that should be verified live.`,
        prompt,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'search',
      });

      res.json({
        mode: isUrl ? 'url' : 'search',
        target,
        summary,
        sources,
      });
    } catch (err: unknown) {
      console.error('/api/agent/browse error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Browser request failed' });
    }
  });

  app.post('/api/agent/search', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!query) {
        res.status(400).json({ error: 'Please enter a search query.' });
        return;
      }

      const sources: Array<{ url: string; title?: string }> = [];
      const answer = await callAiProvider({
        provider,
        model,
        systemInstruction:
          'You are OpenAgent Research Agent. Answer accurately, clearly, and concisely in clear English.',
        prompt: query,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'search',
      });

      res.json({ answer, sources });
    } catch (err: unknown) {
      console.error('/api/agent/search error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Search failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/code', async (req, res) => {
    try {
      const goal = String(req.body?.goal ?? '').trim();
      const mode = req.body?.mode === 'fix' ? 'fix' : 'generate';
      const currentFiles = Array.isArray(req.body?.files) ? req.body.files : [];
      const errorLog = String(req.body?.errorLog ?? '').trim();
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!goal && mode === 'generate') {
        res.status(400).json({ error: 'Please describe the app to build.' });
        return;
      }

      const userPrompt =
        mode === 'fix'
          ? `Fix all errors in the following web project.
Goal: ${goal || 'Make the app run cleanly without errors'}
Error log from terminal / browser preview:
${errorLog}

Current files:
${JSON.stringify(currentFiles)}

Return the complete updated files array (index.html, styles.css, app.js) with the bug completely fixed and clean monochrome styling.`
          : `Build a complete, polished, self-contained interactive web app for: "${goal}".
Return exactly 3 files:
1. "index.html" (valid HTML5, links styles.css and app.js via relative paths, supports clean layout)
2. "styles.css" (calm modern black & white minimalist aesthetic, responsive for mobile & desktop)
3. "app.js" (clean vanilla JavaScript with working event handlers, zero external CDN dependencies, zero syntax errors)

Ensure the app works immediately when inlined into a sandboxed iframe.`;

      const systemInstruction = `You are OpenAgent Autonomous Coder.
Always produce clean, complete, runnable code with zero placeholders or TODOs.
Do NOT include external scripts, CDNs, or network fetches inside generated code.
Return JSON with keys: explanation, terminalSummary, files (array of {name, language: "html"|"css"|"javascript", content}).
Write "explanation" and "terminalSummary" in concise English.`;

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt: userPrompt,
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'code',
      });

      const parsed = parseJsonSafe(outputText, {
        explanation: '',
        terminalSummary: 'Build complete.',
        files: [],
      });

      if (!Array.isArray(parsed.files) || parsed.files.length === 0) {
        res.status(502).json({
          error: 'Model did not return valid project files. Please try again.',
        });
        return;
      }

      res.json(parsed);
    } catch (err: unknown) {
      console.error('/api/agent/code error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Code generation failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/media', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const durationSec = Math.max(5, Math.min(180, Number(req.body?.durationSec) || 30));
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!prompt) {
        res.status(400).json({ error: 'Please describe the video edit.' });
        return;
      }

      const systemInstruction = `You are OpenAgent Video & Media Editor Agent.
Create a crisp, ready-to-apply editing timeline plan for a ${durationSec}-second video.
Keep captions punchy and readable. Choose filterPreset from: "original", "monochrome", "noir", "fade".
Return JSON with keys: title, aspectRatio ("16:9"|"9:16"|"1:1"), filterPreset, summary, clips (array of {label, startSec, endSec, caption, transition, audioCue}).
Write all labels, captions, transitions, and voiceover notes in English.`;

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt,
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'media',
      });

      const parsed = parseJsonSafe(outputText, {
        title: prompt.slice(0, 40),
        aspectRatio: '16:9' as const,
        filterPreset: 'monochrome' as const,
        summary: '',
        clips: [],
      });

      res.json(parsed);
    } catch (err: unknown) {
      console.error('/api/agent/media error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Media plan generation failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/hack', async (req, res) => {
    try {
      const mode = req.body?.mode === 'build' || req.body?.mode === 'harden' ? req.body.mode : 'audit';
      const language = sanitizeModelId(req.body?.language, 'auto');
      const inputText = String(req.body?.input ?? '').trim();
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!inputText) {
        res.status(400).json({ error: 'Enter a prompt or paste code to analyze.' });
        return;
      }

      const modeInstruction =
        mode === 'build'
          ? 'Build a complete, clean, runnable prototype or utility script (CLI, game-dev helper, automation tool, or defensive script). Provide working code, zero placeholders, and concise terminal run commands.'
          : mode === 'harden'
          ? 'Refactor and harden the provided code against common bugs and security issues (injection, XSS, unsafe memory, race conditions, input validation, error handling). Explain each improvement clearly and return the hardened code.'
          : 'Perform a thorough DEFENSIVE security audit and code review of the provided code or architecture. Identify concrete issues with severity (critical/high/medium/low), explain the risk, and provide hardened replacement code. Never generate offensive exploits, malware, or unauthorized attack payloads.';

      const systemInstruction = `You are OpenAgent Hacking Studio — an elite developer prototyping and defensive security workbench.
Language preference: ${language}.
${modeInstruction}
Return ONLY valid JSON with keys:
- "title": short headline
- "summary": 1-3 sentence executive summary
- "findings": array of { "severity": "critical"|"high"|"medium"|"low"|"info", "title": string, "detail": string, "fix": string }
- "code": complete runnable or hardened code block (string, empty only if purely conceptual)
- "commands": array of safe developer terminal commands to test/build/run (strings)
Keep copy crisp and technical.`;

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt: inputText.slice(0, 24000),
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'hack',
      });

      const parsed = parseJsonSafe(outputText, {
        title: mode === 'build' ? 'Prototype Ready' : 'Analysis Complete',
        summary: outputText.slice(0, 600),
        findings: [],
        code: '',
        commands: [],
      });

      res.json(parsed);
    } catch (err: unknown) {
      console.error('/api/agent/hack error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Hacking request failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/video', async (req, res) => {
    try {
      const engine = String(req.body?.engine || 'remotion').toLowerCase();
      const prompt = String(req.body?.prompt || '').trim();
      const aspectRatio = String(req.body?.aspectRatio || '16:9');
      const resolution = String(req.body?.resolution || '1080p');
      const fps = Number(req.body?.fps || 60) === 30 ? 30 : 60;
      const durationSec = Math.max(5, Math.min(180, Number(req.body?.durationSec || 20)));
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);

      if (!prompt) {
        res.status(400).json({ error: 'Describe the video you want to create first.' });
        return;
      }

      const dims =
        resolution === '4k'
          ? aspectRatio === '9:16' ? '2160x3840' : aspectRatio === '1:1' ? '2160x2160' : '3840x2160'
          : aspectRatio === '9:16' ? '1080x1920' : aspectRatio === '1:1' ? '1080x1080' : '1920x1080';
      const totalFrames = durationSec * fps;

      const engineSpec =
        engine === 'hyperframes'
          ? `Engine: Hyperframes (HTML/CSS/JS motion video).
Produce a complete, visually stunning single-file HTML/CSS/JS composition (e.g. index.html) with smooth CSS/WAAPI keyframes, crisp typographic hierarchy, cinematic gradients, depth, eased transitions, and full RTL/Arabic/Unicode font support (include Google Fonts Cairo/Outfit).`
          : engine === 'threejs'
          ? `Engine: Three.js (WebGL 3D animated scene/intro).
Produce a complete TypeScript file (src/scene.ts) using modern Three.js with studio lighting (ambient + directional + rim/point lights), PBR materials, particle field or layered hero geometry, smooth cinematic camera motion over ${durationSec}s, responsive resize handling, and requestAnimationFrame loop.`
          : engine === 'ffmpeg'
          ? `Engine: FFmpeg (cinema-grade CLI editing pipeline).
Produce a complete runnable shell script / FFmpeg command pipeline targeting ${dims} at ${fps}fps for ${durationSec}s: scaling & letterbox-free crop/pad, smooth fade in/out, subtle filmic color grading (eq/curves/unsharp), clean audio normalization (loudnorm) + AAC, and H.264 high-quality faststart MP4 output.`
          : `Engine: Remotion (React/TypeScript programmatic video).
Produce a complete, runnable Remotion component file (src/ProVideo.tsx) using AbsoluteFill, useCurrentFrame, useVideoConfig, spring, interpolate, and Sequence. Design ${totalFrames} frames (${durationSec}s @ ${fps}fps, ${dims}) with staggered kinetic typography (Unicode/Arabic safe), smooth spring physics, dynamic camera zoom/pan, rich lighting gradients, crisp scene transitions, and clean pacing with ZERO placeholders.`;

      const systemInstruction = `You are a senior motion graphics director, film editor, and rendering engineer.
Create a HIGH-PRODUCTION, broadcast-quality video deliverable based on the user's brief (which may be written in Arabic, English, or any language — support Unicode cleanly inside titles/captions).
${engineSpec}
Return ONLY valid JSON with keys:
- "title": short project title
- "summary": concise production summary (pacing, mood, scenes)
- "filename": recommended relative workspace filename (e.g. "src/ProVideo.tsx", "index.html", "src/scene.ts", "render.sh")
- "code": COMPLETE, runnable production code or FFmpeg pipeline script
- "installCommands": array of exact setup commands to run in the terminal (e.g. npm/npx/ffmpeg checks)
- "renderCommand": single command to preview or render the final MP4 output
- "cameraAndStyleNotes": array of 3-5 concise directing notes (typography, color palette, motion easing, audio cues)`;

      const outputText = await callAiProvider({
        provider,
        model,
        systemInstruction,
        prompt: `Video brief (${aspectRatio}, ${resolution} / ${dims}, ${fps}fps, ${durationSec}s):\n${prompt}`,
        expectJson: true,
        autoRoute: Boolean(req.body?.autoRoute),
        taskKind: 'video',
      });

      const parsed = parseJsonSafe(outputText, {
        title: 'Pro Video Project',
        summary: outputText.slice(0, 400),
        filename: engine === 'hyperframes' ? 'index.html' : engine === 'threejs' ? 'src/scene.ts' : engine === 'ffmpeg' ? 'render.sh' : 'src/ProVideo.tsx',
        code: outputText,
        installCommands: [],
        renderCommand: engine === 'remotion' ? 'npx remotion studio' : engine === 'hyperframes' ? 'npx hyperframes@latest render index.html -o out/video.mp4' : engine === 'threejs' ? 'npm run dev' : 'ffmpeg -version',
        cameraAndStyleNotes: [],
      });

      res.json(parsed);
    } catch (err: unknown) {
      console.error('/api/agent/video error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Pro video generation failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/cad', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);
      const autoRoute = req.body?.autoRoute !== false;
      const extrudeHeightMm = Math.max(1, Math.min(500, Number(req.body?.extrudeHeightMm) || 10));

      if (!prompt) {
        res.status(400).json({ error: 'Please describe the CAD part, floor plan, or mechanical drawing first.' });
        return;
      }

      const systemInstruction = `You are a senior mechanical & architectural CAD engineer.
Design an accurate, clean parametric 2D+3D CAD drawing in MILLIMETERS (origin 0,0 bottom-left).
Include real structural outlines, mounting holes / windows / slots, centerlines, and dimension callouts.
Return 6 to 22 clean entities. Allowed entity types:
- "rect": { "type":"rect", "layer":"OUTLINE"|"INNER"|"ROOM", "color":"#38bdf8", "x1":num, "y1":num, "w":num, "h":num, "extrudeMm":num }
- "circle": { "type":"circle", "layer":"HOLES"|"OUTLINE", "color":"#22c55e", "cx":num, "cy":num, "r":num, "extrudeMm":num }
- "line": { "type":"line", "layer":"CENTERLINE"|"WALL"|"DETAIL", "color":"#94a3b8", "x1":num, "y1":num, "x2":num, "y2":num }
- "polygon": { "type":"polygon", "layer":"OUTLINE", "color":"#38bdf8", "points":[[x,y],...], "extrudeMm":num }
- "polyline": { "type":"polyline", "layer":"DETAIL", "color":"#06b6d4", "points":[[x,y],...] }
- "dimension": { "type":"dimension", "layer":"DIMENSIONS", "color":"#facc15", "x1":num, "y1":num, "x2":num, "y2":num, "text":"120 mm" }
- "text": { "type":"text", "layer":"ANNOTATIONS", "color":"#e2e8f0", "x1":num, "y1":num, "text":"Label", "height":5 }

Keep coordinates cleanly within [0, widthMm] x [0, heightMm] (except dimension callouts slightly outside).
Return ONLY raw valid JSON:
{ "title": string, "summary": string, "widthMm": number, "heightMm": number, "extrudeHeightMm": number, "entities": [...] }.`;

      const { text, usedProvider, usedModel, autoRouted } = await callAiProviderWithMeta({
        provider,
        model,
        systemInstruction,
        prompt: `CAD Design Request (default extrusion ${extrudeHeightMm}mm):\n${prompt}`,
        expectJson: true,
        autoRoute,
        taskKind: 'code',
        reasoningEffort: normalizeReasoningEffort(req.body?.thinkingLevel),
      });

      const parsed = parseJsonSafe<{
        title?: string;
        summary?: string;
        widthMm?: number;
        heightMm?: number;
        extrudeHeightMm?: number;
        entities?: Array<Record<string, unknown>>;
      }>(text, {});

      const widthMm = Math.max(20, Math.min(50000, Number(parsed.widthMm) || 120));
      const heightMm = Math.max(20, Math.min(50000, Number(parsed.heightMm) || 80));
      const outExtrude = Math.max(1, Math.min(5000, Number(parsed.extrudeHeightMm) || extrudeHeightMm));
      const validTypes = new Set(['line', 'rect', 'circle', 'polygon', 'polyline', 'text', 'dimension']);

      const entities = (Array.isArray(parsed.entities) ? parsed.entities : [])
        .slice(0, 60)
        .filter((e) => e && validTypes.has(String(e.type ?? '')))
        .map((e, idx) => {
          const type = String(e.type) as string;
          const colorRaw = String(e.color ?? '#38bdf8').trim();
          const color = /^#[0-9a-fA-F]{3,8}$/.test(colorRaw) ? colorRaw : '#38bdf8';
          const pts = Array.isArray(e.points)
            ? e.points
                .slice(0, 60)
                .map((p) => {
                  if (Array.isArray(p) && p.length >= 2) {
                    const x = Number(p[0]), y = Number(p[1]);
                    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
                  }
                  if (p && typeof p === 'object') {
                    const o = p as Record<string, unknown>;
                    const x = Number(o.x), y = Number(o.y);
                    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
                  }
                  return null;
                })
                .filter((p): p is { x: number; y: number } => Boolean(p))
            : undefined;

          return {
            id: `cad-${idx + 1}`,
            type,
            layer: String(e.layer ?? 'OUTLINE').slice(0, 30),
            color,
            label: typeof e.label === 'string' ? e.label.slice(0, 60) : undefined,
            x1: Number.isFinite(Number(e.x1)) ? Number(e.x1) : undefined,
            y1: Number.isFinite(Number(e.y1)) ? Number(e.y1) : undefined,
            x2: Number.isFinite(Number(e.x2)) ? Number(e.x2) : undefined,
            y2: Number.isFinite(Number(e.y2)) ? Number(e.y2) : undefined,
            cx: Number.isFinite(Number(e.cx)) ? Number(e.cx) : undefined,
            cy: Number.isFinite(Number(e.cy)) ? Number(e.cy) : undefined,
            r: Number.isFinite(Number(e.r)) ? Math.max(0.2, Number(e.r)) : undefined,
            w: Number.isFinite(Number(e.w)) ? Math.max(0.2, Number(e.w)) : undefined,
            h: Number.isFinite(Number(e.h)) ? Math.max(0.2, Number(e.h)) : undefined,
            points: pts,
            text: typeof e.text === 'string' ? e.text.slice(0, 80) : undefined,
            height: Number.isFinite(Number(e.height)) ? Math.max(2, Number(e.height)) : undefined,
            extrudeMm: Number.isFinite(Number(e.extrudeMm)) ? Math.max(1, Number(e.extrudeMm)) : undefined,
          };
        });

      if (entities.length === 0) {
        res.status(502).json({ error: 'The model did not return valid CAD entities. Try specifying exact dimensions (e.g. 120x80mm plate with 4 holes).' });
        return;
      }

      res.json({
        title: String(parsed.title || prompt).slice(0, 80),
        summary: String(parsed.summary || `${entities.length} parametric CAD entities (${widthMm}×${heightMm}mm)`).slice(0, 240),
        units: 'mm',
        widthMm,
        heightMm,
        extrudeHeightMm: outExtrude,
        entities,
        usedProvider,
        usedModel,
        autoRouted,
      });
    } catch (err: unknown) {
      console.error('/api/agent/cad error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'CAD generation failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/skydive-plan', async (req, res) => {
    try {
      const goal = String(req.body?.goal ?? '').trim();
      const rawMode = String(req.body?.mode ?? 'desktop').toLowerCase();
      const targetApp = String(req.body?.targetApp ?? '').trim().slice(0, 64);
      const screenWidth = Math.max(640, Math.min(7680, Math.round(Number(req.body?.screenWidth) || 1920)));
      const screenHeight = Math.max(480, Math.min(4320, Math.round(Number(req.body?.screenHeight) || 1080)));
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);
      const autoRoute = req.body?.autoRoute !== false;

      if (!goal) {
        res.status(400).json({ error: 'Please enter a goal for Skydive first.' });
        return;
      }

      // Desktop autopilot plan (real external apps: video, draw, cad, general)
      const appPlaybooks: Record<string, string> = {
        capcut: "CapCut shortcuts: CTRL+I import media, SPACE play/pause, CTRL+B split clip at playhead, DELETE delete selected, CTRL+Z undo, CTRL+S save, CTRL+E export. Timeline is at bottom ~72% of screen, preview center ~42%, inspector right ~85%.",
        premiere: "Adobe Premiere Pro shortcuts: CTRL+I import, SPACE play/pause, CTRL+K split/add edit at playhead, V selection tool, C razor tool, SHIFT+DELETE ripple delete, CTRL+S save, CTRL+M export media. Timeline sits at bottom ~72% of screen.",
        davinci: "DaVinci Resolve shortcuts: CTRL+I import, SPACE play/pause, CTRL+B blade/split at playhead, A selection, B blade, BACKSPACE delete, SHIFT+DELETE ripple delete, CTRL+S save, SHIFT+8 Deliver page.",
        aftereffects: "Adobe After Effects shortcuts: CTRL+I import, CTRL+N new comp, SPACE preview, CTRL+SHIFT+D split layer at playhead, S scale, P position, R rotation, T opacity, U show keyframes, CTRL+M add to render queue.",
        shotcut: "Shotcut shortcuts: O open file, SPACE play/pause, S split at playhead, X cut, CTRL+S save, CTRL+SHIFT+E export.",
        obs: "OBS Studio: Click Start Recording / Start Streaming on bottom-right controls dock.",
        mspaint: "MS Paint shortcuts: CTRL+N new canvas, CTRL+Z undo, CTRL+S save. White canvas fills roughly x=12%..88%, y=20%..92% of screen. Use draw_path with real pixel coordinates inside that box!",
        paint: "MS Paint shortcuts: CTRL+N new canvas, CTRL+Z undo, CTRL+S save. White canvas fills roughly x=12%..88%, y=20%..92% of screen. Use draw_path with real pixel coordinates inside that box!",
        photoshop: "Adobe Photoshop shortcuts: CTRL+N new doc, B brush tool, E eraser, G fill/paint bucket, V move, M marquee, CTRL+J duplicate layer, CTRL+S save, CTRL+SHIFT+ALT+S export. Canvas fills center x=15%..80%, y=18%..90%.",
        krita: "Krita shortcuts: CTRL+N new canvas, B freehand brush, E toggle eraser, F fill, CTRL+SHIFT+N new layer, CTRL+S save. Canvas fills center x=18%..80%, y=15%..90%.",
        illustrator: "Adobe Illustrator shortcuts: CTRL+N new doc, P pen tool, V selection, M rectangle, L ellipse, CTRL+S save.",
        gimp: "GIMP shortcuts: CTRL+N new image, P paintbrush, N pencil, SHIFT+E eraser, SHIFT+B bucket fill, CTRL+S save.",
        autocad: "AutoCAD command-line workflow: focus_window AutoCAD, click command line at bottom (~x=50%, y=92%), type commands then press_key ENTER: e.g. LINE, RECTANG, CIRCLE, ZOOM E, CTRL+S save. Or use open_in_app to open a generated .dxf directly!",
        freecad: "FreeCAD workflow: use open_in_app to open a real .dxf or .stl directly inside FreeCAD, or CTRL+N new document, CTRL+S save, V then F fit all.",
        blender: "Blender shortcuts: A select all, X delete, SHIFT+A add mesh, G grab/move, R rotate, S scale, E extrude (Edit Mode), TAB toggle Edit Mode, CTRL+S save, F12 render.",
        librecad: "LibreCAD workflow: open generated .dxf directly via open_in_app, CTRL+S save, ZA zoom auto.",
      };
      const lowerApp = targetApp.toLowerCase();
      const matchedPlaybook =
        Object.entries(appPlaybooks).find(([k]) => lowerApp.includes(k))?.[1] ||
        "Use open_app, wait, focus_window, real shortcuts, and pixel coordinates appropriate for the app layout.";
      const drawLeft = Math.round(screenWidth * 0.22);
      const drawTop = Math.round(screenHeight * 0.24);
      const drawRight = Math.round(screenWidth * 0.78);
      const drawBottom = Math.round(screenHeight * 0.86);

      const systemInstruction = `You are Skydive, an autonomous senior PC operator that drives REAL EXTERNAL APPS directly (CapCut, Premiere Pro, DaVinci Resolve, Photoshop, MS Paint, Krita, AutoCAD, FreeCAD, Blender) using mouse, smooth draw_path strokes, and real keyboard shortcuts on a ${screenWidth}x${screenHeight} screen.
Do NOT tell the user to do it manually — emit concrete executable actions that actually drive ${targetApp || "the target external app"}.
App layout & shortcuts reference:
${matchedPlaybook}

For drawing goals in Paint/Photoshop/Krita, keep all draw_path points cleanly inside the app canvas area: x in ${drawLeft}..${drawRight}, y in ${drawTop}..${drawBottom} (use 4 to 10 layered draw_path strokes so it draws visibly with the real mouse!).
For video editing goals, start with open_app -> wait (1800) -> focus_window -> real editor shortcuts (split, play, import, save, export) or timeline clicks/drags near y=${Math.round(screenHeight * 0.76)}.
For CAD/3D goals, open_app -> wait (2000) -> focus_window -> command/shortcut sequence (or open generated DXF/STL file).

Allowed action types:
- "open_app" (e.g. "CapCut", "Premiere Pro", "DaVinci Resolve", "mspaint", "Photoshop", "Krita", "AutoCAD", "FreeCAD", "Blender", "LibreCAD")
- "open_in_app" ("appName|filePath" to open a specific file inside the external app)
- "open_url" (full https:// URL)
- "focus_window" (window title fragment e.g. "CapCut", "Paint", "Photoshop", "AutoCAD", "Blender")
- "wait" (milliseconds e.g. "1500")
- "move_mouse" ("x,y" within ${screenWidth}x${screenHeight})
- "click" ("left" | "right" | "double")
- "drag_mouse" ("x1,y1->x2,y2")
- "draw_path" ("x1,y1;x2,y2;x3,y3;...") for freehand real-mouse drawing inside external draw apps
- "scroll" ("down:5" | "up:5")
- "type_text" (exact text to type)
- "press_key" (real shortcut like "CTRL+B", "CTRL+K", "CTRL+S", "CTRL+M", "SPACE", "ENTER", "B", "E")
- "run_command" (shell command when CLI like ffmpeg is cleaner)
- "screenshot" ("screen")
Return ONLY valid JSON: { "title": string, "summary": string, "osActions": [{ "type": string, "value": string, "label": string }] }.`;

      const { text, usedProvider, usedModel, autoRouted } = await callAiProviderWithMeta({
        provider,
        model,
        systemInstruction,
        prompt: `Goal: ${goal}\nTarget app: ${targetApp || 'Auto-detect'}\nScreen: ${screenWidth}x${screenHeight}`,
        expectJson: true,
        autoRoute,
        taskKind: 'code',
        reasoningEffort: normalizeReasoningEffort(req.body?.thinkingLevel),
      });

      const parsed = parseJsonSafe<{
        title?: string;
        summary?: string;
        osActions?: Array<Record<string, unknown>>;
      }>(text, {});

      const osActions = (Array.isArray(parsed.osActions) ? parsed.osActions : [])
        .slice(0, 22)
        .map((a) => ({
          type: String(a.type ?? 'wait'),
          value: String(a.value ?? '').slice(0, 3000),
          label: String(a.label ?? a.type ?? 'Action').slice(0, 120),
        }));

      res.json({
        mode: 'desktop',
        title: String(parsed.title || `${targetApp || 'External App'} Plan`).slice(0, 80),
        summary: String(parsed.summary || `${osActions.length} real PC actions queued`).slice(0, 240),
        osActions,
        usedProvider,
        usedModel,
        autoRouted,
      });
    } catch (err: unknown) {
      console.error('/api/agent/skydive-plan error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Skydive planning failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/skydive-step', async (req, res) => {
    try {
      const goal = String(req.body?.goal ?? '').trim();
      const screenshotDataUrl = String(req.body?.screenshotDataUrl ?? '').trim();
      const screenWidth = Math.max(640, Math.min(7680, Math.round(Number(req.body?.screenWidth) || 1920)));
      const screenHeight = Math.max(480, Math.min(4320, Math.round(Number(req.body?.screenHeight) || 1080)));
      const stepIndex = Math.max(0, Math.min(100, Math.round(Number(req.body?.stepIndex) || 0)));
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);
      const autoRoute = req.body?.autoRoute !== false;

      if (!goal) {
        res.status(400).json({ error: 'Goal is required for vision autopilot.' });
        return;
      }

      const validShot = /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(screenshotDataUrl);
      const historyText = history.length > 0
        ? history.map((h: Record<string, unknown>, i: number) => `${i + 1}. ${String(h.label || h.type)} -> ${String(h.result || 'ok')}`).join('\n')
        : 'None yet.';

      const systemInstruction = `You are Skydive Vision Autopilot controlling a ${screenWidth}x${screenHeight} desktop screen.
Inspect the screenshot carefully and choose ONLY the single next concrete action to achieve the user's goal.
If the goal is visibly complete, return { "done": true, "thought": "concise completion note", "action": null }.
Otherwise return:
{
  "done": false,
  "thought": "1 short line explaining what you see and why you take this next step",
  "action": {
    "type": "move_mouse" | "click" | "drag_mouse" | "draw_path" | "type_text" | "press_key" | "scroll" | "focus_window" | "open_app" | "wait",
    "value": "exact value (pixel coords within ${screenWidth}x${screenHeight}, e.g. '640,360' for move_mouse, 'left'|'right'|'double' for click, 'x1,y1->x2,y2' for drag_mouse, 'CTRL+B' for press_key, '800' for wait)",
    "label": "short label (2-5 words)"
  }
}
Return ONLY valid JSON. Never loop on the exact same failed action twice.`;

      const { text, usedProvider, usedModel, autoRouted } = await callAiProviderWithMeta({
        provider,
        model,
        systemInstruction,
        prompt: `Goal: ${goal}\nStep: ${stepIndex + 1}\nScreen: ${screenWidth}x${screenHeight}\nRecent actions:\n${historyText}`,
        expectJson: true,
        imageUrls: validShot ? [screenshotDataUrl] : undefined,
        autoRoute,
        taskKind: 'vision',
        reasoningEffort: 'low',
      });

      const parsed = parseJsonSafe<{
        done?: boolean;
        thought?: string;
        action?: { type?: string; value?: string; label?: string } | null;
      }>(text, { done: true, thought: 'No further action proposed.', action: null });

      res.json({
        done: Boolean(parsed.done) || !parsed.action,
        thought: String(parsed.thought ?? '').slice(0, 220),
        action: parsed.action
          ? {
              type: String(parsed.action.type ?? 'wait'),
              value: String(parsed.action.value ?? '').slice(0, 1000),
              label: String(parsed.action.label ?? parsed.action.type ?? 'Step').slice(0, 100),
            }
          : null,
        usedProvider,
        usedModel,
        autoRouted,
      });
    } catch (err: unknown) {
      console.error('/api/agent/skydive-step error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Vision autopilot step failed';
      res.status(status).json({ error: message });
    }
  });

  const escapeAttr = (value: string): string =>
    value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const isPrivateIpv4 = (ip: string): boolean => {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  };

  const isBlockedIp = (rawIp: string): boolean => {
    const ip = rawIp.trim().toLowerCase();
    const version = net.isIP(ip);
    if (version === 4) return isPrivateIpv4(ip);
    if (version === 6) {
      if (ip === '::' || ip === '::1') return true;
      if (ip.startsWith('::ffff:')) {
        const mapped = ip.slice(7);
        if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
      }
      if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
        return true;
      }
      return false;
    }
    return true;
  };

  const assertSafePublicUrl = async (rawUrl: string): Promise<URL> => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw Object.assign(new Error('Only http:// and https:// URLs are allowed.'), { statusCode: 400 });
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
      throw Object.assign(new Error('Private or local network URLs are blocked.'), { statusCode: 403 });
    }
    if (net.isIP(hostname)) {
      if (isBlockedIp(hostname)) {
        throw Object.assign(new Error('Private IP addresses are blocked.'), { statusCode: 403 });
      }
      return parsed;
    }
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length || records.some((r) => isBlockedIp(r.address))) {
      throw Object.assign(new Error('Target resolves to a blocked or private network address.'), { statusCode: 403 });
    }
    return parsed;
  };

  const readTextLimited = async (res: Response, maxBytes = 2_500_000): Promise<string> => {
    const reader = res.body?.getReader();
    if (!reader) return await res.text();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  };

  const safeFetchPublic = async (initialUrl: string, maxRedirects = 5): Promise<{ response: Response; finalUrl: string }> => {
    let currentUrl = initialUrl;
    for (let i = 0; i <= maxRedirects; i++) {
      const parsed = await assertSafePublicUrl(currentUrl);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let response: Response;
      try {
        response = await fetch(parsed.toString(), {
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OpenAgentBrowser/1.0',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
            'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
          },
        });
      } finally {
        clearTimeout(timeout);
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        currentUrl = new URL(location, parsed).toString();
        continue;
      }
      return { response, finalUrl: parsed.toString() };
    }
    throw Object.assign(new Error('Too many redirects while loading page.'), { statusCode: 502 });
  };

  const decodeHtmlEntities = (text: string): string =>
    text
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));

  const extractReadablePage = (html: string, finalUrl: string) => {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : finalUrl;
    const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
    const description = descMatch ? decodeHtmlEntities(descMatch[1].trim()) : '';

    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ');

    const bodyMatch = cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i) || cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const contentHtml = bodyMatch ? bodyMatch[1] : cleaned;

    const links: Array<{ label: string; url: string }> = [];
    const seenLinks = new Set<string>();
    const linkRegex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let lMatch: RegExpExecArray | null;
    while ((lMatch = linkRegex.exec(contentHtml)) !== null && links.length < 24) {
      const label = decodeHtmlEntities(lMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      if (!label || label.length < 2 || label.length > 90) continue;
      try {
        const resolved = new URL(decodeHtmlEntities(lMatch[1]), finalUrl).toString();
        if (!/^https?:\/\//i.test(resolved) || seenLinks.has(resolved)) continue;
        seenLinks.add(resolved);
        links.push({ label, url: resolved });
      } catch {
        // Ignore malformed hrefs
      }
    }

    const blocks = contentHtml
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|section|header|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .split('\n')
      .map((line) => decodeHtmlEntities(line).replace(/\s+/g, ' ').trim())
      .filter((line) => line.length >= 24);

    const deduped: string[] = [];
    const seenLines = new Set<string>();
    for (const line of blocks) {
      if (seenLines.has(line)) continue;
      seenLines.add(line);
      deduped.push(line);
      if (deduped.length >= 90) break;
    }

    return {
      title,
      description,
      paragraphs: deduped,
      links,
      url: finalUrl,
    };
  };

  app.get('/api/browser/proxy', async (req, res) => {
    const rawUrl = String(req.query?.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).type('html').send('<p style="font-family:sans-serif;padding:24px;">Missing url parameter.</p>');
      return;
    }
    try {
      const { response, finalUrl } = await safeFetchPublic(rawUrl);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store');

      if (contentType.startsWith('image/')) {
        res
          .type('html')
          .send(
            `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#111;"><img src="${escapeAttr(finalUrl)}" style="max-width:100%;max-height:100vh;object-fit:contain;" /></body></html>`
          );
        return;
      }

      const rawText = await readTextLimited(response);

      if (!contentType.includes('html') && !contentType.includes('xml')) {
        res
          .type('html')
          .send(
            `<!doctype html><html><head><meta charset="utf-8"><title>${escapeAttr(finalUrl)}</title></head><body style="margin:0;padding:20px;font-family:ui-monospace,monospace;font-size:13px;line-height:1.5;white-space:pre-wrap;background:#fafafa;color:#111;">${escapeAttr(rawText)}</body></html>`
          );
        return;
      }

      const sanitized = rawText.replace(
        /<meta[^>]+http-equiv=["']?(?:content-security-policy|x-frame-options)["']?[^>]*>/gi,
        ''
      );

      const bridgeHead = `<base href="${escapeAttr(finalUrl)}" target="_self">
<script>
(function(){
  var send = function(type, payload){
    try { window.parent.postMessage(Object.assign({ type: type }, payload), '*'); } catch(e){}
  };
  var sendTitle = function(){ send('openagent-browser-title', { title: document.title || '', url: ${JSON.stringify(finalUrl)} }); };
  document.addEventListener('DOMContentLoaded', sendTitle);
  window.addEventListener('load', sendTitle);
  document.addEventListener('click', function(e){
    var el = e.target;
    if (!el || !el.closest) return;
    var a = el.closest('a[href]');
    if (!a) return;
    var raw = a.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return;
    if (/^(javascript|mailto|tel):/i.test(raw)) return;
    try {
      var targetUrl = new URL(a.href, document.baseURI).toString();
      if (/^https?:\\/\\//i.test(targetUrl)) {
        e.preventDefault();
        send('openagent-browser-nav', { url: targetUrl });
      }
    } catch(err){}
  }, true);
  document.addEventListener('submit', function(e){
    var form = e.target;
    if (!form || !form.tagName || form.tagName.toLowerCase() !== 'form') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') return;
    try {
      var action = form.getAttribute('action') || document.baseURI;
      var u = new URL(action, document.baseURI);
      var fd = new FormData(form);
      fd.forEach(function(v, k){ if (typeof v === 'string') u.searchParams.set(k, v); });
      if (/^https?:\\/\\//i.test(u.toString())) {
        e.preventDefault();
        send('openagent-browser-nav', { url: u.toString() });
      }
    } catch(err){}
  }, true);
})();
</script>`;

      let injected = sanitized;
      if (/<head[^>]*>/i.test(injected)) {
        injected = injected.replace(/<head[^>]*>/i, (m) => `${m}\n${bridgeHead}`);
      } else if (/<html[^>]*>/i.test(injected)) {
        injected = injected.replace(/<html[^>]*>/i, (m) => `${m}<head>${bridgeHead}</head>`);
      } else {
        injected = `<!doctype html><html><head><meta charset="utf-8">${bridgeHead}</head><body>${injected}</body></html>`;
      }

      res.type('html').send(injected);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 502;
      const msg = err instanceof Error ? err.message : 'Could not load webpage.';
      res
        .status(status)
        .type('html')
        .send(
          `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,-apple-system,sans-serif;padding:36px 24px;color:#171717;background:#fafafa;margin:0}h2{margin:0 0 8px;font-size:18px}p{margin:0;color:#525252;font-size:14px;line-height:1.5}.box{max-width:520px;margin:40px auto;padding:24px;border:1px solid #e5e5e5;border-radius:16px;background:#fff}</style></head><body><div class="box"><h2>Unable to render page</h2><p>${escapeAttr(msg)}</p></div></body></html>`
        );
    }
  });

  app.get('/api/browser/reader', async (req, res) => {
    const rawUrl = String(req.query?.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }
    try {
      const { response, finalUrl } = await safeFetchPublic(rawUrl);
      const html = await readTextLimited(response);
      const extracted = extractReadablePage(html, finalUrl);
      res.json(extracted);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 502;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Could not extract page.' });
    }
  });

  app.get('/api/browser/search', async (req, res) => {
    const query = String(req.query?.q ?? '').trim();
    if (!query) {
      res.status(400).json({ error: 'Enter a search query.' });
      return;
    }
    try {
      const results: Array<{ title: string; url: string; snippet: string }> = [];
      const seen = new Set<string>();
      const pushResult = (title: string, url: string, snippet: string) => {
        if (!title || !/^https?:\/\//i.test(url) || seen.has(url)) return;
        seen.add(url);
        results.push({ title: title.trim(), url, snippet: snippet.trim() });
      };

      // 1. Try DuckDuckGo Lite
      try {
        const ddgUrl = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
        const { response } = await safeFetchPublic(ddgUrl);
        const html = await readTextLimited(response, 1_500_000);
        const rowRegex = /<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
        const snippetRegex = /<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;
        const snippets: string[] = [];
        let sMatch: RegExpExecArray | null;
        while ((sMatch = snippetRegex.exec(html)) !== null) {
          snippets.push(decodeHtmlEntities(sMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()));
        }
        let match: RegExpExecArray | null;
        let idx = 0;
        while ((match = rowRegex.exec(html)) !== null && results.length < 15) {
          let href = decodeHtmlEntities(match[1]);
          if (href.includes('uddg=')) {
            try {
              const parsed = new URL(href, 'https://lite.duckduckgo.com');
              const real = parsed.searchParams.get('uddg');
              if (real) href = decodeURIComponent(real);
            } catch {
              // Keep original href
            }
          }
          const title = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
          pushResult(title, href, snippets[idx] || '');
          idx++;
        }
      } catch {
        // Fallback below
      }

      if (results.length > 0) {
        res.json({ query, engine: 'DuckDuckGo', results });
        return;
      }

      // 2. Reliable open-web fallback: DuckDuckGo Instant Answer + Wikipedia + Hacker News
      const [ddgApiRes, wikiRes, hnRes] = await Promise.allSettled([
        safeFetchPublic(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`),
        safeFetchPublic(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=6`
        ),
        safeFetchPublic(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=6`
        ),
      ]);

      if (ddgApiRes.status === 'fulfilled') {
        try {
          const data = JSON.parse(await readTextLimited(ddgApiRes.value.response, 500_000)) as {
            Heading?: string;
            AbstractText?: string;
            AbstractURL?: string;
            RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
          };
          if (data.AbstractURL && data.AbstractText) {
            pushResult(data.Heading || query, data.AbstractURL, data.AbstractText);
          }
          for (const topic of data.RelatedTopics ?? []) {
            if (topic.FirstURL && topic.Text && results.length < 4) {
              pushResult(topic.Text.split(' - ')[0].slice(0, 90), topic.FirstURL, topic.Text);
            }
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      if (wikiRes.status === 'fulfilled') {
        try {
          const data = JSON.parse(await readTextLimited(wikiRes.value.response, 500_000)) as {
            query?: { search?: Array<{ title?: string; snippet?: string }> };
          };
          for (const item of data.query?.search ?? []) {
            if (!item.title) continue;
            const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
            const snippet = decodeHtmlEntities((item.snippet || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
            pushResult(`${item.title} — Wikipedia`, url, snippet);
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      if (hnRes.status === 'fulfilled') {
        try {
          const data = JSON.parse(await readTextLimited(hnRes.value.response, 500_000)) as {
            hits?: Array<{ title?: string; url?: string; story_title?: string; story_url?: string; objectID?: string }>;
          };
          for (const hit of data.hits ?? []) {
            const title = hit.title || hit.story_title || '';
            const url = hit.url || hit.story_url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : '');
            if (title && url) {
              pushResult(title, url, 'Community discussion & resource via Hacker News');
            }
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      res.json({ query, engine: 'Open Web Search (Wikipedia & HN)', results: results.slice(0, 15) });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode || 502;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Web search failed.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`OpenAgent server running on http://localhost:${PORT}`);
  });
}

createServer();
