import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

type ProviderId =
  | 'gemini'
  | 'nvidia'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'deepseek'
  | 'openrouter'
  | 'mistral'
  | 'xai'
  | 'ollama';

const ALLOWED_PROVIDERS = new Set<ProviderId>([
  'gemini',
  'nvidia',
  'openai',
  'anthropic',
  'groq',
  'deepseek',
  'openrouter',
  'mistral',
  'xai',
  'ollama',
]);
const ALLOWED_GEMINI_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const ALLOWED_THINKING = new Set(['minimal', 'low', 'medium', 'high']);

const OPENAI_COMPAT_CONFIG: Record<
  Exclude<ProviderId, 'gemini' | 'anthropic' | 'ollama'>,
  { envVar: string; baseUrl: string; useEnvBaseUrl?: string; supportsJsonObject?: boolean }
> = {
  nvidia: { envVar: 'NVIDIA_API_KEY', baseUrl: 'https://integrate.api.nvidia.com/v1' },
  openai: {
    envVar: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    useEnvBaseUrl: 'OPENAI_BASE_URL',
    supportsJsonObject: true,
  },
  groq: { envVar: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1' },
  deepseek: { envVar: 'DEEPSEEK_API_KEY', baseUrl: 'https://api.deepseek.com' },
  openrouter: { envVar: 'OPENROUTER_API_KEY', baseUrl: 'https://openrouter.ai/api/v1' },
  mistral: { envVar: 'MISTRAL_API_KEY', baseUrl: 'https://api.mistral.ai/v1' },
  xai: { envVar: 'XAI_API_KEY', baseUrl: 'https://api.x.ai/v1' },
};

const DEFAULT_MODEL_BY_PROVIDER: Record<ProviderId, string> = {
  gemini: 'gemini-helium',
  nvidia: 'meta/llama-3.3-70b-instruct',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  groq: 'llama-3.3-70b-versatile',
  deepseek: 'deepseek-chat',
  openrouter: 'deepseek/deepseek-chat',
  mistral: 'mistral-large-latest',
  xai: 'grok-3-mini',
  ollama: 'llama3.2',
};

function normalizeProvider(raw?: unknown): ProviderId {
  const val = String(raw || 'gemini').toLowerCase().trim() as ProviderId;
  return ALLOWED_PROVIDERS.has(val) ? val : 'gemini';
}

function sanitizeModelId(raw: unknown, fallback: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.length > 80 || !/^[a-zA-Z0-9._:/-]+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function getModel(requested?: string, provider: ProviderId = 'gemini'): string {
  if (provider === 'gemini') {
    if (requested && ALLOWED_GEMINI_MODELS.has(requested)) return requested;
    return 'gemini-helium';
  }
  return sanitizeModelId(requested, DEFAULT_MODEL_BY_PROVIDER[provider]);
}

function getThinkingLevel(model: string, requested?: string): 'minimal' | 'low' | 'medium' | 'high' | undefined {
  if (!requested || !ALLOWED_THINKING.has(requested)) return undefined;
  if (model === 'gemini-3.5-flash-lite' && requested === 'high') return 'medium';
  return requested as 'minimal' | 'low' | 'medium' | 'high';
}

function isEnvConfigured(name: string): boolean {
  const value = process.env[name]?.trim();
  return Boolean(value && !value.startsWith('MY_'));
}

function getSafeBaseUrl(envVar: string, fallback: string): string {
  const raw = process.env[envVar]?.trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fallback;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

function getProviderStatuses() {
  return [
    { id: 'gemini', name: 'Google Gemini', envVar: 'GEMINI_API_KEY', configured: isEnvConfigured('GEMINI_API_KEY') },
    { id: 'nvidia', name: 'NVIDIA NIM', envVar: 'NVIDIA_API_KEY', configured: isEnvConfigured('NVIDIA_API_KEY') },
    { id: 'openai', name: 'OpenAI', envVar: 'OPENAI_API_KEY', configured: isEnvConfigured('OPENAI_API_KEY') },
    { id: 'anthropic', name: 'Anthropic Claude', envVar: 'ANTHROPIC_API_KEY', configured: isEnvConfigured('ANTHROPIC_API_KEY') },
    { id: 'groq', name: 'Groq', envVar: 'GROQ_API_KEY', configured: isEnvConfigured('GROQ_API_KEY') },
    { id: 'deepseek', name: 'DeepSeek', envVar: 'DEEPSEEK_API_KEY', configured: isEnvConfigured('DEEPSEEK_API_KEY') },
    { id: 'openrouter', name: 'OpenRouter', envVar: 'OPENROUTER_API_KEY', configured: isEnvConfigured('OPENROUTER_API_KEY') },
    { id: 'mistral', name: 'Mistral AI', envVar: 'MISTRAL_API_KEY', configured: isEnvConfigured('MISTRAL_API_KEY') },
    { id: 'xai', name: 'xAI Grok', envVar: 'XAI_API_KEY', configured: isEnvConfigured('XAI_API_KEY') },
    { id: 'ollama', name: 'Ollama (Local)', envVar: 'OLLAMA_BASE_URL', configured: isEnvConfigured('OLLAMA_BASE_URL'), localOnly: true },
  ];
}

function getProviderMissingError(provider: ProviderId): string {
  const status = getProviderStatuses().find((p) => p.id === provider);
  const envVar = status?.envVar ?? 'API_KEY';
  return `${envVar} is not configured. Add it in AI Studio Settings > Secrets (or switch to a configured provider).`;
}

function getGeminiClient(): GoogleGenAI | null {
  if (!isEnvConfigured('GEMINI_API_KEY')) return null;
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function callExternalProvider(opts: {
  provider: Exclude<ProviderId, 'gemini'>;
  model: string;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
}): Promise<string> {
  const { provider, model, systemInstruction, prompt, expectJson } = opts;
  const sys = expectJson
    ? `${systemInstruction}\n\nIMPORTANT: Respond with ONLY a valid raw JSON object. Do not wrap in markdown fences or add commentary.`
    : systemInstruction;

  if (provider !== 'anthropic' && provider !== 'ollama') {
    const cfg = OPENAI_COMPAT_CONFIG[provider];
    if (!isEnvConfigured(cfg.envVar)) {
      throw Object.assign(new Error(getProviderMissingError(provider)), { statusCode: 503 });
    }
    const baseUrl = cfg.useEnvBaseUrl ? getSafeBaseUrl(cfg.useEnvBaseUrl, cfg.baseUrl) : cfg.baseUrl;

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env[cfg.envVar]!.trim()}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: prompt },
        ],
        ...(expectJson && cfg.supportsJsonObject ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    if (!resp.ok) {
      throw new Error(json?.error?.message || `${provider} returned HTTP ${resp.status}`);
    }
    return String(json?.choices?.[0]?.message?.content ?? '');
  }

  if (provider === 'anthropic') {
    if (!isEnvConfigured('ANTHROPIC_API_KEY')) {
      throw Object.assign(new Error(getProviderMissingError('anthropic')), { statusCode: 503 });
    }
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY!.trim(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: sys,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
      content?: Array<{ type?: string; text?: string }>;
    };
    if (!resp.ok) {
      throw new Error(json?.error?.message || `anthropic returned HTTP ${resp.status}`);
    }
    return (json?.content ?? [])
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('\n');
  }

  // Ollama local HTTP endpoint
  const ollamaUrl = getSafeBaseUrl('OLLAMA_BASE_URL', 'http://127.0.0.1:11434');
  const resp = await fetch(`${ollamaUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      ...(expectJson ? { format: 'json' } : {}),
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: prompt },
      ],
    }),
  });
  const json = (await resp.json().catch(() => ({}))) as {
    error?: string;
    message?: { content?: string };
  };
  if (!resp.ok) {
    throw new Error(json?.error || `ollama returned HTTP ${resp.status}`);
  }
  return String(json?.message?.content ?? '');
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

interface PairEvent {
  id: string;
  sender: 'desktop' | 'mobile';
  type: 'cursor' | 'click' | 'scroll' | 'prompt' | 'action' | 'nav' | 'status' | 'reply';
  payload: Record<string, unknown>;
  ts: number;
}

interface PairSession {
  code: string;
  createdAt: number;
  lastActive: number;
  desktopClients: Set<express.Response>;
  mobileClients: Set<express.Response>;
  lastState: {
    status: string;
    lastReply: string;
    bridgeConnected: boolean;
    view: string;
  };
}

const pairSessions = new Map<string, PairSession>();

function generatePairCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function cleanupExpiredPairs() {
  const cutoff = Date.now() - 1000 * 60 * 60 * 2; // 2 hours
  for (const [code, session] of pairSessions.entries()) {
    if (session.lastActive < cutoff && session.desktopClients.size === 0 && session.mobileClients.size === 0) {
      pairSessions.delete(code);
    }
  }
}

function broadcastEvent(session: PairSession, event: PairEvent) {
  const frame = `data: ${JSON.stringify(event)}\n\n`;
  const targets = event.sender === 'mobile' ? session.desktopClients : session.mobileClients;
  for (const client of targets) {
    try {
      client.write(frame);
    } catch {
      targets.delete(client);
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  setInterval(cleanupExpiredPairs, 1000 * 60 * 10);

  app.post('/api/pair/create', (_req, res) => {
    let code = generatePairCode();
    while (pairSessions.has(code)) code = generatePairCode();
    const session: PairSession = {
      code,
      createdAt: Date.now(),
      lastActive: Date.now(),
      desktopClients: new Set(),
      mobileClients: new Set(),
      lastState: {
        status: 'ready',
        lastReply: '',
        bridgeConnected: false,
        view: 'chat',
      },
    };
    pairSessions.set(code, session);
    res.json({ code });
  });

  app.get('/api/pair/:code/state', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const session = pairSessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Pairing session not found or expired.' });
      return;
    }
    session.lastActive = Date.now();
    res.json({
      code: session.code,
      mobileCount: session.mobileClients.size,
      desktopCount: session.desktopClients.size,
      state: session.lastState,
    });
  });

  app.get('/api/pair/:code/stream', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const role = req.query.role === 'mobile' ? 'mobile' : 'desktop';
    const session = pairSessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Pairing session not found.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    session.lastActive = Date.now();
    const pool = role === 'mobile' ? session.mobileClients : session.desktopClients;
    pool.add(res);

    // Notify peer about live presence count
    const presenceFrame = `data: ${JSON.stringify({
      id: `presence-${Date.now()}`,
      sender: role,
      type: 'status',
      payload: {
        presence: true,
        mobileCount: session.mobileClients.size,
        desktopCount: session.desktopClients.size,
        state: session.lastState,
      },
      ts: Date.now(),
    })}\n\n`;
    for (const c of session.desktopClients) c.write(presenceFrame);
    for (const c of session.mobileClients) c.write(presenceFrame);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      pool.delete(res);
      const leaveFrame = `data: ${JSON.stringify({
        id: `leave-${Date.now()}`,
        sender: role,
        type: 'status',
        payload: {
          presence: true,
          mobileCount: session.mobileClients.size,
          desktopCount: session.desktopClients.size,
        },
        ts: Date.now(),
      })}\n\n`;
      for (const c of session.desktopClients) {
        try { c.write(leaveFrame); } catch { session.desktopClients.delete(c); }
      }
      for (const c of session.mobileClients) {
        try { c.write(leaveFrame); } catch { session.mobileClients.delete(c); }
      }
    });
  });

  app.post('/api/pair/:code/send', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const session = pairSessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Pairing session not found.' });
      return;
    }

    const sender = req.body?.sender === 'desktop' ? 'desktop' : 'mobile';
    const type = String(req.body?.type || 'status') as PairEvent['type'];
    const payload = (req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {}) as Record<string, unknown>;

    session.lastActive = Date.now();
    if (sender === 'desktop' && type === 'reply' && typeof payload.text === 'string') {
      session.lastState.lastReply = payload.text;
    }
    if (sender === 'desktop' && type === 'status') {
      if (typeof payload.status === 'string') session.lastState.status = payload.status;
      if (typeof payload.bridgeConnected === 'boolean') session.lastState.bridgeConnected = payload.bridgeConnected;
      if (typeof payload.view === 'string') session.lastState.view = payload.view;
    }

    const event: PairEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sender,
      type,
      payload,
      ts: Date.now(),
    };
    broadcastEvent(session, event);
    res.json({ ok: true, id: event.id });
  });

  app.get('/api/agent/models', (_req, res) => {
    const providers = getProviderStatuses();
    res.json({
      configured: providers.some((p) => p.configured),
      defaultProvider: 'gemini',
      defaultModel: 'gemini-helium',
      providers,
      models: [
        {
          id: 'gemini-helium',
          provider: 'gemini',
          name: 'Gemini Helium',
          descriptionEn: 'Balanced reasoning, coding, search grounding, and multimodal tasks.',
          defaultThinking: 'low',
        },
        {
          id: 'gemini-3.5-flash-lite',
          provider: 'gemini',
          name: 'Gemini Flash Lite',
          descriptionEn: 'Ultra-fast lightweight planning and quick edits.',
          defaultThinking: 'minimal',
        },
      ],
    });
  });

  app.post('/api/agent/plan', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const vibeMode = Boolean(req.body?.vibeMode);
      const provider = normalizeProvider(req.body?.provider);
      const model = getModel(req.body?.model, provider);
      const thinkingLevel = getThinkingLevel(model, req.body?.thinkingLevel ?? 'low');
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

      if (!prompt) {
        res.status(400).json({ error: 'Please enter a prompt first.' });
        return;
      }

      const systemInstruction = `You are OpenAgent, an autonomous computer-use AI agent connected to a user's REAL computer via a local desktop bridge (openagent-bridge.mjs).
Do NOT pretend to have an embedded fake editor. When the user mentions an app like VS Code, Chrome, Notepad, CapCut, DaVinci Resolve, Blender, Premiere, Terminal, Explorer, etc., plan REAL OS actions to launch and automate that actual app on their computer with mouse, clicks, typing, files, and shell commands.
For video editing, montage, motion graphics, and 3D scenes, prioritize REAL external workflows outside the app using:
- Remotion (npx create-video@latest, npx remotion studio, npx remotion render)
- Hyperframes (npx hyperframes@latest init, npx hyperframes@latest render)
- FFmpeg (ffmpeg -y -i ... for cutting, merging, resizing, captions, audio mixing, encoding)
- Three.js (npm create vite@latest, npm install three @types/three, WebGL 3D scenes/games)
When the user asks to open or visit any website or social app (TikTok, Instagram, YouTube, X/Twitter, Reddit, Facebook, WhatsApp Web, Discord, Twitch, GitHub, Google, etc.) or search a site directly, include an "open_url" action with the exact https:// URL (e.g. "https://www.tiktok.com", "https://www.instagram.com", "https://www.youtube.com/results?search_query=...").${vibeBlock}${toolsBlock}

Classify the request into one primary category:
- "desktop": opening real apps or websites (TikTok, Instagram, YouTube, etc.), Remotion/Hyperframes/FFmpeg/Three.js creation & rendering, moving mouse, clicking, typing, automating OS workflows, creating/editing/building/debugging projects directly on the user's computer
- "search": searching the live web for news, facts, tutorials, prices, or research
- "media": lightweight in-app storyboard/timeline plans when the user only wants a concept outline (NOT rendering or external montage)
- "chat": general questions, explanations, planning

Provide 1 to 6 concrete "osActions" that the local desktop bridge (or browser quick-open link) can execute:
- type "open_url": value is a full https:// URL (e.g. "https://www.tiktok.com", "https://www.instagram.com", "https://www.youtube.com", "https://www.google.com/search?q=...")
- type "open_app": value is the app name/command (e.g. "code", "chrome", "blender", "capcut", "resolve", "notepad", "explorer", "terminal")
- type "run_command": value is a safe shell command (e.g. "npx remotion studio", "npx hyperframes@latest render ...", "ffmpeg -y -i input.mp4 ...", "npm install three @types/three")
- type "write_file": value is the relative path inside the local workspace (e.g. "src/Video.tsx", "src/scene.ts", "app.js")
- type "type_text": value is text to type into the active window
- type "move_mouse": value is screen coordinates "x,y" (e.g. "640,360")
- type "click": value is "left", "right", or "double"

Return JSON with keys: category, title, summary, actionQuery, appToOpen, steps (array of {label, target}), osActions (array of {type, value, label}).
Write all human-readable labels and summary in concise English.${skillBlock}`;

      let outputText = '';
      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: prompt,
          generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                category: { type: 'string', enum: ['desktop', 'search', 'media', 'chat'] },
                title: { type: 'string' },
                summary: { type: 'string' },
                actionQuery: { type: 'string' },
                appToOpen: { type: 'string' },
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      target: { type: 'string', enum: ['chat', 'browser', 'timeline', 'desktop'] },
                    },
                    required: ['label', 'target'],
                  },
                },
                osActions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      type: { type: 'string', enum: ['open_url', 'open_app', 'run_command', 'write_file', 'type_text', 'move_mouse', 'click'] },
                      value: { type: 'string' },
                      label: { type: 'string' },
                    },
                    required: ['type', 'value', 'label'],
                  },
                },
              },
              required: ['category', 'title', 'summary', 'actionQuery', 'steps', 'osActions'],
            },
          },
        });
        outputText = interaction.output_text ?? '';
      } else {
        outputText = await callExternalProvider({
          provider,
          model,
          systemInstruction,
          prompt,
          expectJson: true,
        });
      }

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

      res.json(data);
    } catch (err: unknown) {
      console.error('/api/agent/plan error:', err);
      const status = (err as { statusCode?: number })?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Failed to plan task';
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
      let summary = '';

      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: prompt,
          tools: isUrl ? [{ type: 'url_context' }] : [{ type: 'google_search' }],
        });
        const seen = new Set<string>();
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                    seen.add(ann.url);
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
        summary = interaction.output_text ?? '';
      } else {
        summary = await callExternalProvider({
          provider,
          model,
          systemInstruction: `${systemInstruction} Note: Live web fetching/Google Search grounding is only active on Gemini, so provide your best structured guidance and note any uncertainty.`,
          prompt,
        });
      }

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
      let answer = '';

      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction:
            'You are OpenAgent Research Agent. Use Google Search to answer accurately, clearly, and concisely in clear English. Structure the answer with short paragraphs and bullet points when helpful.',
          input: query,
          tools: [{ type: 'google_search' }],
        });
        const seen = new Set<string>();
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                    seen.add(ann.url);
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
        answer = interaction.output_text ?? '';
      } else {
        answer = await callExternalProvider({
          provider,
          model,
          systemInstruction:
            'You are OpenAgent Research Agent. Answer accurately, clearly, and concisely in clear English. Note: live Google Search grounding is available when Gemini is selected.',
          prompt: query,
        });
      }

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
      const thinkingLevel = getThinkingLevel(model, req.body?.thinkingLevel ?? 'medium');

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

      let outputText = '';
      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: userPrompt,
          generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                explanation: { type: 'string' },
                terminalSummary: { type: 'string' },
                files: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      language: { type: 'string', enum: ['html', 'css', 'javascript'] },
                      content: { type: 'string' },
                    },
                    required: ['name', 'language', 'content'],
                  },
                },
              },
              required: ['explanation', 'terminalSummary', 'files'],
            },
          },
        });
        outputText = interaction.output_text ?? '';
      } else {
        outputText = await callExternalProvider({
          provider,
          model,
          systemInstruction,
          prompt: userPrompt,
          expectJson: true,
        });
      }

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

      let outputText = '';
      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1'] },
                filterPreset: { type: 'string', enum: ['original', 'monochrome', 'noir', 'fade'] },
                summary: { type: 'string' },
                clips: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      startSec: { type: 'number' },
                      endSec: { type: 'number' },
                      caption: { type: 'string' },
                      transition: { type: 'string' },
                      audioCue: { type: 'string' },
                    },
                    required: ['label', 'startSec', 'endSec', 'caption', 'transition', 'audioCue'],
                  },
                },
              },
              required: ['title', 'aspectRatio', 'filterPreset', 'summary', 'clips'],
            },
          },
        });
        outputText = interaction.output_text ?? '';
      } else {
        outputText = await callExternalProvider({
          provider,
          model,
          systemInstruction,
          prompt,
          expectJson: true,
        });
      }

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

      let outputText = '';
      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: inputText.slice(0, 24000),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                summary: { type: 'string' },
                findings: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] },
                      title: { type: 'string' },
                      detail: { type: 'string' },
                      fix: { type: 'string' },
                    },
                    required: ['severity', 'title', 'detail', 'fix'],
                  },
                },
                code: { type: 'string' },
                commands: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['title', 'summary', 'findings', 'code', 'commands'],
            },
          },
        });
        outputText = interaction.output_text ?? '';
      } else {
        outputText = await callExternalProvider({
          provider,
          model,
          systemInstruction,
          prompt: inputText.slice(0, 24000),
          expectJson: true,
        });
      }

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

      let outputText = '';
      if (provider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: getProviderMissingError('gemini') });
          return;
        }
        const interaction = await ai.interactions.create({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: `Video brief (${aspectRatio}, ${resolution} / ${dims}, ${fps}fps, ${durationSec}s):\n${prompt}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                summary: { type: 'string' },
                filename: { type: 'string' },
                code: { type: 'string' },
                installCommands: { type: 'array', items: { type: 'string' } },
                renderCommand: { type: 'string' },
                cameraAndStyleNotes: { type: 'array', items: { type: 'string' } },
              },
              required: ['title', 'summary', 'filename', 'code', 'installCommands', 'renderCommand', 'cameraAndStyleNotes'],
            },
          },
        });
        outputText = interaction.output_text ?? '';
      } else {
        outputText = await callExternalProvider({
          provider,
          model,
          systemInstruction,
          prompt: `Video brief (${aspectRatio}, ${resolution} / ${dims}, ${fps}fps, ${durationSec}s):\n${prompt}`,
          expectJson: true,
        });
      }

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
