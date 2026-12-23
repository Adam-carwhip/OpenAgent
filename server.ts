import express from 'express';
import dotenv from 'dotenv';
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

type ProviderId = 'nvidia';

const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_NVIDIA_MODEL = 'moonshotai/kimi-k3.1-pro';

function normalizeProvider(_raw?: unknown): ProviderId {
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
  if (!cleaned || cleaned.length > 80 || !/^[a-zA-Z0-9._:/-]+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function getModel(requested?: string, _provider: ProviderId = 'nvidia'): string {
  return sanitizeModelId(requested, DEFAULT_NVIDIA_MODEL);
}

function getNormalizedNvidiaKey(): string {
  let value = (process.env.NVIDIA_API_KEY ?? '').trim();
  if (/^NVIDIA_API_KEY\s*=/i.test(value)) {
    value = value.replace(/^NVIDIA_API_KEY\s*=/i, '').trim();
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

function isEnvConfigured(name: string): boolean {
  const value = name === 'NVIDIA_API_KEY' ? getNormalizedNvidiaKey() : process.env[name]?.trim() ?? '';
  return Boolean(value && !value.startsWith('MY_'));
}

function getProviderStatuses() {
  return [
    { id: 'nvidia', name: 'NVIDIA NIM', envVar: 'NVIDIA_API_KEY', configured: isEnvConfigured('NVIDIA_API_KEY') },
  ];
}

function getProviderMissingError(): string {
  return 'NVIDIA_API_KEY is not configured. Add it in AI Studio Settings > Secrets or your local .env file.';
}

async function callNvidia(opts: {
  model: string;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
  reasoningEffort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  seed?: number;
  imageUrls?: string[];
}): Promise<string> {
  const { model, systemInstruction, prompt, expectJson, reasoningEffort, maxTokens, seed, imageUrls } = opts;
  const apiKey = getNormalizedNvidiaKey();
  if (!apiKey || apiKey.startsWith('MY_')) {
    throw Object.assign(new Error(getProviderMissingError()), { statusCode: 503 });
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
    safeImages.length > 0
      ? [
          { type: 'text', text: prompt },
          ...safeImages.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        ]
      : prompt;

  const isKimiPro = model.toLowerCase().includes('kimi-k3.1-pro');
  const bodyPayload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: userContent },
    ],
    stream: false,
  };

  if (isKimiPro) {
    bodyPayload.max_tokens = maxTokens ?? 16384;
    bodyPayload.seed = seed ?? 0;
    bodyPayload.reasoning_effort = reasoningEffort ?? 'low';
  } else if (typeof maxTokens === 'number') {
    bodyPayload.max_tokens = maxTokens;
  }

  const resp = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(bodyPayload),
  });
  const rawText = await resp.text();
  let json: {
    error?: { message?: string } | string;
    detail?: string;
    title?: string;
    message?: string;
    choices?: Array<{ message?: { content?: string } }>;
  } = {};
  try {
    json = JSON.parse(rawText);
  } catch {
    // non-JSON response
  }
  if (!resp.ok) {
    const providerMsg =
      (typeof json?.error === 'string' ? json.error : json?.error?.message) ||
      json?.detail ||
      json?.message ||
      json?.title ||
      '';
    const message =
      resp.status === 401 || resp.status === 403
        ? `NVIDIA NIM rejected your API key (HTTP ${resp.status})${providerMsg ? `: ${providerMsg}` : ''}. Update NVIDIA_API_KEY in Settings > Secrets (or your local .env file on desktop) with a valid active key.`
        : providerMsg || `NVIDIA NIM returned HTTP ${resp.status}`;
    throw Object.assign(new Error(message), { statusCode: resp.status });
  }
  return String(json?.choices?.[0]?.message?.content ?? '');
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

  app.get('/api/agent/models', (_req, res) => {
    const providers = getProviderStatuses();
    res.json({
      configured: providers.some((p) => p.configured),
      defaultProvider: 'nvidia',
      defaultModel: DEFAULT_NVIDIA_MODEL,
      providers,
      models: [
        {
          id: 'moonshotai/kimi-k3.1-pro',
          provider: 'nvidia',
          name: 'Kimi K3.1 Pro (NVIDIA)',
          descriptionEn: 'Default multimodal vision, reasoning (low/medium/high), coding, and planning model on NVIDIA NIM.',
        },
        {
          id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
          provider: 'nvidia',
          name: 'Nemotron 3.5 Lightning 30B',
          descriptionEn: 'Fast general coding, agent loops, and reasoning hosted on NVIDIA NIM.',
        },
        {
          id: 'nvidia/nemotron-3-ultra-550b-a55b',
          provider: 'nvidia',
          name: 'Nemotron 3 Ultra 550B',
          descriptionEn: 'Frontier large-scale reasoning and architecture model on NVIDIA NIM.',
        },
        {
          id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
          provider: 'nvidia',
          name: 'Nemotron 3 Nano Reasoning',
          descriptionEn: 'Compact multi-step reasoning model hosted on NVIDIA NIM.',
        },
        {
          id: 'qwen/qwen4-35b-a3b',
          provider: 'nvidia',
          name: 'Qwen 4 35B (NVIDIA)',
          descriptionEn: 'High-accuracy multilingual and coding assistant on NVIDIA NIM.',
        },
        {
          id: 'z-ai/glm-5.3-flash',
          provider: 'nvidia',
          name: 'GLM 5.3 Flash (NVIDIA)',
          descriptionEn: 'Ultra-fast agentic & code generation model served via NVIDIA NIM.',
        },
        {
          id: 'minimaxai/minimax-m3.1-flash',
          provider: 'nvidia',
          name: 'MiniMax M3.1 Flash (NVIDIA)',
          descriptionEn: 'Fast balanced chat and tool-calling model hosted on NVIDIA NIM.',
        },
        {
          id: 'google/gemma-3-12b-it',
          provider: 'nvidia',
          name: 'Gemma 3 12B (NVIDIA)',
          descriptionEn: 'Lightweight open-weights instruction model served via NVIDIA NIM.',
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
      await callNvidia({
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
        error: err instanceof Error ? err.message : 'NVIDIA NIM test failed',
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt,
        expectJson: true,
        reasoningEffort: normalizeReasoningEffort(req.body?.thinkingLevel),
        imageUrls: Array.isArray(req.body?.imageUrls) ? req.body.imageUrls : undefined,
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

      res.json(data);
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt,
        expectJson: true,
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt: fullPrompt,
        expectJson: true,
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
      const summary = await callNvidia({
        model,
        systemInstruction: `${systemInstruction} Note: Use the built-in Live Web / Reader / Search tabs for live page fetching and open-web results; provide your best structured briefing and flag anything that should be verified live.`,
        prompt,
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
      const answer = await callNvidia({
        model,
        systemInstruction:
          'You are OpenAgent Research Agent powered by NVIDIA NIM. Answer accurately, clearly, and concisely in clear English.',
        prompt: query,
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt: userPrompt,
        expectJson: true,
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt,
        expectJson: true,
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt: inputText.slice(0, 24000),
        expectJson: true,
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

      const outputText = await callNvidia({
        model,
        systemInstruction,
        prompt: `Video brief (${aspectRatio}, ${resolution} / ${dims}, ${fps}fps, ${durationSec}s):\n${prompt}`,
        expectJson: true,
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
