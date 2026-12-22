import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Globe,
  Plug,
  QrCode,
  Settings,
} from 'lucide-react';
import {
  AgentPlanResponse,
  AgentPlugin,
  AgentSkill,
  AgentStep,
  AgentTool,
  AiModelProfile,
  ChatMessage,
  CursorTarget,
  FontId,
  MediaProject,
  ModelId,
  OsAction,
  PermissionState,
  ProviderId,
  ProviderStatus,
  ThemeMode,
  ThinkingLevel,
  ViewId,
  WallpaperDim,
  WallpaperId,
} from './types';
import { FONT_OPTIONS, getCopy, WALLPAPERS } from './lib/i18n';
import {
  DEFAULT_MEDIA_PROJECT,
  DEFAULT_MODEL_PROFILES,
  DEFAULT_PERMISSIONS,
  DEFAULT_PLUGINS,
  DEFAULT_PROVIDER_STATUSES,
  DEFAULT_SKILLS,
  DEFAULT_TOOLS,
} from './lib/defaults';
import { PermissionsModal } from './components/PermissionsModal';
import { VirtualCursor } from './components/VirtualCursor';
import { ChatHub } from './components/ChatHub';
import { BrowserPanel } from './components/BrowserPanel';
import { SkillsPluginsPanel } from './components/SkillsPluginsPanel';
import { MediaStudio } from './components/MediaStudio';
import { BridgeConsole } from './components/BridgeConsole';
import { VibeHackPanel } from './components/VibeHackPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { MobileRemoteView } from './components/MobileRemoteView';
import { CyperIntroOverlay } from './components/CyperIntroOverlay';
import { TerminalPanel } from './components/TerminalPanel';

const STORAGE_KEY = 'openagent-workspace-v1';
const BRIDGE_URL = 'http://127.0.0.1:4747';

interface PersistedState {
  theme: ThemeMode;
  fontId: FontId;
  wallpaper: WallpaperId;
  customWallpaper: string;
  wallpaperDim: WallpaperDim;
  provider: ProviderId;
  model: ModelId;
  modelProfiles: AiModelProfile[];
  thinkingLevel: ThinkingLevel;
  cursorSpeed: 'slow' | 'normal' | 'fast';
  vibeMode: boolean;
  permissions: PermissionState;
  permissionsAccepted: boolean;
  mediaProject: MediaProject;
  messages: ChatMessage[];
  skills: AgentSkill[];
  plugins: AgentPlugin[];
  tools: AgentTool[];
}

function loadState(): Partial<PersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PersistedState>;
  } catch {
    return {};
  }
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const CURSOR_COORDS: Record<CursorTarget, { x: number; y: number }> = {
  chat: { x: 48, y: 60 },
  browser: { x: 66, y: 36 },
  timeline: { x: 52, y: 74 },
  desktop: { x: 50, y: 46 },
};

export default function App() {
  const initialPair = new URLSearchParams(window.location.search).get('pair')?.toUpperCase() || null;
  const initialStandaloneBrowser = new URLSearchParams(window.location.search).get('mode') === 'browser';
  const saved = loadState();

  const [remotePairCode, setRemotePairCode] = useState<string | null>(initialPair);
  const [browserStandalone, setBrowserStandalone] = useState<boolean>(initialStandaloneBrowser);
  const [theme, setTheme] = useState<ThemeMode>(saved.theme ?? 'light');
  const [fontId, setFontId] = useState<FontId>(saved.fontId ?? 'outfit');
  const [wallpaper, setWallpaper] = useState<WallpaperId>(saved.wallpaper ?? 'doodle');
  const [customWallpaper, setCustomWallpaper] = useState<string>(saved.customWallpaper ?? '');
  const [wallpaperDim, setWallpaperDim] = useState<WallpaperDim>(saved.wallpaperDim ?? 'medium');
  const [cyperIntroKey, setCyperIntroKey] = useState<number | null>(null);
  const [provider, setProvider] = useState<ProviderId>('nvidia');
  const [model, setModel] = useState<ModelId>(() => {
    if (saved.provider === 'nvidia' && saved.model && DEFAULT_MODEL_PROFILES.some((p) => p.model === saved.model)) {
      return saved.model;
    }
    return 'nvidia/nemotron-3.5-lightning-30b-a3b';
  });
  const [modelProfiles, setModelProfiles] = useState<AiModelProfile[]>(() => {
    if (!Array.isArray(saved.modelProfiles) || saved.modelProfiles.length === 0) {
      return DEFAULT_MODEL_PROFILES;
    }
    const existingIds = new Set(DEFAULT_MODEL_PROFILES.map((p) => p.id));
    const customSaved = saved.modelProfiles.filter(
      (p) => p.custom && (p.provider as string) === 'nvidia' && !existingIds.has(p.id)
    );
    return [...DEFAULT_MODEL_PROFILES, ...customSaved];
  });
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>(DEFAULT_PROVIDER_STATUSES);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(saved.thinkingLevel ?? 'low');
  const [cursorSpeed, setCursorSpeed] = useState<'slow' | 'normal' | 'fast'>(saved.cursorSpeed ?? 'normal');
  const [vibeMode, setVibeMode] = useState<boolean>(saved.vibeMode ?? false);
  const [permissions, setPermissions] = useState<PermissionState>(saved.permissions ?? DEFAULT_PERMISSIONS);
  const [showPermissions, setShowPermissions] = useState<boolean>(
    !initialPair && !initialStandaloneBrowser && !saved.permissionsAccepted
  );

  const [view, setView] = useState<ViewId>(initialStandaloneBrowser ? 'browser' : 'chat');
  const [messages, setMessages] = useState<ChatMessage[]>(saved.messages ?? []);
  const [mediaProject, setMediaProject] = useState<MediaProject>(saved.mediaProject ?? DEFAULT_MEDIA_PROJECT);
  const [skills, setSkills] = useState<AgentSkill[]>(() => {
    if (!Array.isArray(saved.skills) || saved.skills.length === 0) return DEFAULT_SKILLS;
    const existingIds = new Set(saved.skills.map((s) => s.id));
    return [...saved.skills, ...DEFAULT_SKILLS.filter((s) => !existingIds.has(s.id))];
  });
  const [plugins, setPlugins] = useState<AgentPlugin[]>(() => {
    if (!Array.isArray(saved.plugins) || saved.plugins.length === 0) return DEFAULT_PLUGINS;
    const cleaned = saved.plugins.filter(
      (p) => p.id !== 'plugin-google' && (p as { kind: string }).kind !== 'google'
    );
    const existingIds = new Set(cleaned.map((p) => p.id));
    return [...cleaned, ...DEFAULT_PLUGINS.filter((p) => !existingIds.has(p.id))];
  });
  const [tools, setTools] = useState<AgentTool[]>(() => {
    if (!Array.isArray(saved.tools) || saved.tools.length === 0) return DEFAULT_TOOLS;
    const existingIds = new Set(saved.tools.map((tItem) => tItem.id));
    return [...saved.tools, ...DEFAULT_TOOLS.filter((tItem) => !existingIds.has(tItem.id))];
  });

  const [isBusy, setIsBusy] = useState(false);
  const [isMediaBusy, setIsMediaBusy] = useState(false);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);

  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [bridgeInfo, setBridgeInfo] = useState('');

  const [pairCode, setPairCode] = useState('');
  const [mobileCount, setMobileCount] = useState(0);

  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const [cursorLabel, setCursorLabel] = useState<string | undefined>(undefined);
  const [cursorClicking, setCursorClicking] = useState(false);

  const t = getCopy();
  const wallpaperClass = WALLPAPERS.find((w) => w.id === wallpaper)?.className ?? 'wp-doodle';
  const sendChatRef = useRef<(text: string) => void>(() => undefined);

  useEffect(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    FONT_OPTIONS.forEach((opt) => root.classList.remove(opt.rootClass));
    const current = FONT_OPTIONS.find((opt) => opt.id === fontId) ?? FONT_OPTIONS[0];
    root.classList.add(current.rootClass);
  }, [fontId]);

  useEffect(() => {
    if (remotePairCode) return;
    try {
      const payload: PersistedState = {
        theme,
        fontId,
        wallpaper,
        customWallpaper,
        wallpaperDim,
        provider,
        model,
        modelProfiles,
        thinkingLevel,
        cursorSpeed,
        vibeMode,
        permissions,
        permissionsAccepted: !showPermissions,
        mediaProject,
        messages: messages.slice(-40),
        skills,
        plugins,
        tools,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [remotePairCode, theme, fontId, wallpaper, customWallpaper, wallpaperDim, provider, model, modelProfiles, thinkingLevel, cursorSpeed, vibeMode, permissions, showPermissions, mediaProject, messages, skills, plugins, tools]);

  const refreshProviders = useCallback(async (reloadEnvFile = false) => {
    try {
      const res = reloadEnvFile
        ? await fetch('/api/agent/reload-env', { method: 'POST' })
        : await fetch('/api/agent/models');
      const data = await res.json();
      if (typeof data?.configured === 'boolean') {
        setServerConfigured(data.configured);
      }
      if (Array.isArray(data?.providers)) {
        setProviderStatuses(data.providers as ProviderStatus[]);
      }
      return { ok: res.ok, count: Array.isArray(data?.providers) ? data.providers.filter((p: ProviderStatus) => p.configured).length : 0 };
    } catch {
      setServerConfigured(false);
      return { ok: false, count: 0 };
    }
  }, []);

  useEffect(() => {
    void refreshProviders(false);
  }, [refreshProviders]);

  const checkBridge = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1400);
      const res = await fetch(`${BRIDGE_URL}/health`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      setBridgeConnected(true);
      setBridgeInfo(`${data.platform || data.engine || 'pc'} · ${data.provider || 'native'} · ${data.workspace || ''}`);
    } catch {
      setBridgeConnected(false);
      setBridgeInfo('');
    }
  }, []);

  useEffect(() => {
    if (remotePairCode) return;
    checkBridge();
    const id = window.setInterval(checkBridge, 12000);
    return () => window.clearInterval(id);
  }, [remotePairCode, checkBridge]);

  const executeBridgeAction = useCallback(
    async (type: string, value: string, content?: string): Promise<{ ok: boolean; msg: string }> => {
      try {
        const res = await fetch(`${BRIDGE_URL}/execute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, value, content }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return {
            ok: false,
            msg: data?.error || 'Failed to execute on PC',
          };
        }
        setBridgeConnected(true);
        return {
          ok: true,
          msg: data.output || data.stdout || 'Executed on your PC',
        };
      } catch {
        setBridgeConnected(false);
        return {
          ok: false,
          msg: 'Local PC bridge is offline. Open QR & Control, download openagent-bridge.mjs or the Rust/C++ core, and run it locally.',
        };
      }
    },
    []
  );

  const sendPairUpdate = useCallback(
    async (type: 'status' | 'reply', payload: Record<string, unknown>) => {
      if (!pairCode) return;
      try {
        await fetch(`/api/pair/${encodeURIComponent(pairCode)}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: 'desktop', type, payload }),
        });
      } catch {
        // ignore network hiccup
      }
    },
    [pairCode]
  );

  const createPairSession = useCallback(async () => {
    try {
      const res = await fetch('/api/pair/create', { method: 'POST' });
      const data = await res.json();
      if (data?.code) setPairCode(String(data.code));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (remotePairCode) return;
    createPairSession();
  }, [remotePairCode, createPairSession]);

  useEffect(() => {
    if (remotePairCode || !pairCode) return;
    const es = new EventSource(`/api/pair/${encodeURIComponent(pairCode)}/stream?role=desktop`);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'status' && typeof msg.payload?.mobileCount === 'number') {
          setMobileCount(msg.payload.mobileCount);
        } else if (msg.type === 'cursor' && typeof msg.payload?.x === 'number' && typeof msg.payload?.y === 'number') {
          setCursorVisible(true);
          setCursorPos({ x: msg.payload.x, y: msg.payload.y });
          setCursorLabel('Phone');
        } else if (msg.type === 'click') {
          setCursorVisible(true);
          setCursorClicking(true);
          setTimeout(() => setCursorClicking(false), 180);
        } else if (msg.type === 'scroll') {
          const delta = msg.payload?.dir === 'up' ? -12 : 12;
          setCursorVisible(true);
          setCursorPos((p) => ({ x: p.x, y: Math.max(8, Math.min(88, p.y + delta)) }));
        } else if (msg.type === 'prompt' && typeof msg.payload?.text === 'string') {
          setView('chat');
          sendChatRef.current(msg.payload.text);
        } else if (msg.type === 'action' && typeof msg.payload?.type === 'string' && typeof msg.payload?.value === 'string') {
          executeBridgeAction(msg.payload.type, msg.payload.value).then((res) => {
            sendPairUpdate('reply', { text: res.msg });
          });
        }
      } catch {
        // ignore
      }
    };
    return () => es.close();
  }, [remotePairCode, pairCode, executeBridgeAction, sendPairUpdate]);

  useEffect(() => {
    if (!pairCode || remotePairCode) return;
    sendPairUpdate('status', { bridgeConnected, view });
  }, [pairCode, remotePairCode, bridgeConnected, view, sendPairUpdate]);

  const moveCursorTo = useCallback(
    async (target: CursorTarget, label?: string) => {
      if (!permissions.mouseControl) return;
      const delayMs = cursorSpeed === 'slow' ? 700 : cursorSpeed === 'fast' ? 180 : 380;
      const coords = CURSOR_COORDS[target] ?? { x: 50, y: 50 };
      setCursorVisible(true);
      setCursorLabel(label);
      setCursorPos({
        x: Math.max(6, Math.min(92, coords.x + (Math.random() * 6 - 3))),
        y: Math.max(8, Math.min(88, coords.y + (Math.random() * 6 - 3))),
      });
      await new Promise((r) => setTimeout(r, delayMs));
      setCursorClicking(true);
      await new Promise((r) => setTimeout(r, 140));
      setCursorClicking(false);
    },
    [permissions.mouseControl, cursorSpeed]
  );

  const handleGenerateMediaPlan = useCallback(
    async (prompt: string, durationSec = 30) => {
      setIsMediaBusy(true);
      await moveCursorTo('timeline', 'Editing');
      try {
        const res = await fetch('/api/agent/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, durationSec, lang: 'en', provider, model }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Media plan failed');

        const clips = Array.isArray(data.clips)
          ? data.clips.map((c: Record<string, unknown>, idx: number) => ({
              id: `clip-${Date.now()}-${idx}`,
              label: String(c.label ?? `Scene ${idx + 1}`),
              startSec: Number(c.startSec ?? idx * 5),
              endSec: Number(c.endSec ?? (idx + 1) * 5),
              caption: String(c.caption ?? ''),
              transition: String(c.transition ?? 'Soft fade'),
              audioCue: String(c.audioCue ?? ''),
            }))
          : [];
        const maxEnd = clips.reduce((m: number, c: { endSec: number }) => Math.max(m, c.endSec), durationSec);

        setMediaProject({
          title: String(data.title || prompt.slice(0, 40)),
          aspectRatio: data.aspectRatio === '9:16' || data.aspectRatio === '1:1' ? data.aspectRatio : '16:9',
          filterPreset:
            data.filterPreset === 'original' || data.filterPreset === 'noir' || data.filterPreset === 'fade'
              ? data.filterPreset
              : 'monochrome',
          summary: String(data.summary || ''),
          durationSec: Math.max(10, maxEnd),
          clips: clips.length > 0 ? clips : DEFAULT_MEDIA_PROJECT.clips,
        });
        setCursorVisible(false);
        return { ok: true, summary: String(data.summary || data.title || 'Timeline ready') };
      } catch (err) {
        setCursorVisible(false);
        return { ok: false, summary: err instanceof Error ? err.message : 'Media plan failed' };
      } finally {
        setIsMediaBusy(false);
      }
    },
    [provider, model, moveCursorTo]
  );

  const handleRunOsAction = useCallback(
    async (messageId: string, actionIndex: number, action: OsAction) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id !== messageId || !m.osActions
            ? m
            : {
                ...m,
                osActions: m.osActions.map((a, i) => (i === actionIndex ? { ...a, status: 'running' } : a)),
              }
        )
      );

      let content: string | undefined;
      if (action.type === 'write_file') {
        try {
          const codeRes = await fetch('/api/agent/code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ goal: action.label || action.value, mode: 'generate', lang: 'en', provider, model, thinkingLevel }),
          });
          const codeData = await codeRes.json();
          const matchFile = codeData?.files?.find((f: { name: string }) => f.name === action.value) || codeData?.files?.[0];
          if (matchFile?.content) content = matchFile.content;
        } catch {
          // continue
        }
      }

      const result = await executeBridgeAction(action.type, action.value, content);
      setMessages((prev) =>
        prev.map((m) =>
          m.id !== messageId || !m.osActions
            ? m
            : {
                ...m,
                osActions: m.osActions.map((a, i) =>
                  i === actionIndex ? { ...a, status: result.ok ? 'done' : 'error', result: result.msg } : a
                ),
              }
        )
      );
      sendPairUpdate('reply', { text: `${action.label}: ${result.msg}` });
    },
    [executeBridgeAction, provider, model, thinkingLevel, sendPairUpdate]
  );

  const handleRunAllOsActions = useCallback(
    async (messageId: string, actions: OsAction[]) => {
      for (let i = 0; i < actions.length; i++) {
        await handleRunOsAction(messageId, i, actions[i]);
      }
    },
    [handleRunOsAction]
  );

  const handleSendChat = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text,
        time: nowTime(),
      };
      const agentId = `a-${Date.now() + 1}`;
      const pendingMsg: ChatMessage = {
        id: agentId,
        role: 'agent',
        text: 'Planning actions...',
        time: nowTime(),
        steps: [{ label: 'Applying active skills & planning', target: 'chat', status: 'running' }],
      };

      setMessages((prev) => [...prev, userMsg, pendingMsg]);
      setIsBusy(true);
      sendPairUpdate('status', { status: 'working' });

      const updateAgent = (patch: Partial<ChatMessage>) => {
        setMessages((prev) => prev.map((m) => (m.id === agentId ? { ...m, ...patch } : m)));
      };

      const activeSkills = skills
        .filter((s) => s.enabled)
        .map((s) => ({ name: s.name, instruction: s.instruction }));
      const activeTools = tools
        .filter((tItem) => tItem.enabled)
        .map((tItem) => ({
          name: tItem.name,
          description: tItem.description,
          kind: tItem.kind,
          template: tItem.template,
        }));

      try {
        const planRes = await fetch('/api/agent/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: text, lang: 'en', provider, model, thinkingLevel, vibeMode, activeSkills, activeTools }),
        });
        const plan = (await planRes.json()) as AgentPlanResponse & { error?: string };
        if (!planRes.ok) throw new Error(plan.error || 'Planning failed');

        const steps: AgentStep[] = (plan.steps ?? []).map((s, idx) => ({
          ...s,
          status: idx === 0 ? 'running' : 'pending',
        }));
        const osActions: OsAction[] = Array.isArray(plan.osActions)
          ? plan.osActions.map((a) => ({ ...a, status: 'pending' as const }))
          : [];

        updateAgent({
          category: plan.category,
          text: plan.summary || plan.title,
          steps,
          osActions,
        });

        for (let i = 0; i < steps.length; i++) {
          steps[i] = { ...steps[i], status: 'running' };
          updateAgent({ steps: [...steps] });
          await moveCursorTo(steps[i].target, steps[i].label);
          steps[i] = { ...steps[i], status: 'done' };
          updateAgent({ steps: [...steps] });
        }

        if (plan.category === 'search') {
          const sRes = await fetch('/api/agent/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: plan.actionQuery || text, lang: 'en', provider, model }),
          });
          const sData = await sRes.json();
          if (!sRes.ok) throw new Error(sData.error || 'Search failed');
          const answer = sData.answer || plan.summary;
          updateAgent({
            text: answer,
            sources: sData.sources || [],
            actionLabel: 'Open in Browser',
            actionView: 'browser',
            steps: [...steps],
          });
          sendPairUpdate('reply', { text: answer });
        } else if (plan.category === 'media') {
          const mediaResult = await handleGenerateMediaPlan(plan.actionQuery || text, 30);
          updateAgent({
            text: mediaResult.summary,
            isError: !mediaResult.ok,
            actionLabel: mediaResult.ok ? 'Open Media Studio' : undefined,
            actionView: mediaResult.ok ? 'media' : undefined,
            steps: [...steps],
          });
          sendPairUpdate('reply', { text: mediaResult.summary });
        } else {
          sendPairUpdate('reply', { text: plan.summary || plan.title });
          if (bridgeConnected && osActions.length > 0) {
            await handleRunAllOsActions(agentId, osActions);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Something went wrong';
        updateAgent({ text: message, isError: true, steps: undefined });
        sendPairUpdate('reply', { text: message });
      } finally {
        setCursorVisible(false);
        setIsBusy(false);
        sendPairUpdate('status', { status: 'ready' });
      }
    },
    [provider, model, thinkingLevel, vibeMode, skills, tools, bridgeConnected, moveCursorTo, handleGenerateMediaPlan, handleRunAllOsActions, sendPairUpdate]
  );

  useEffect(() => {
    sendChatRef.current = handleSendChat;
  }, [handleSendChat]);

  if (remotePairCode) {
    return (
      <MobileRemoteView
        pairCode={remotePairCode}
        onExit={() => {
          setRemotePairCode(null);
          window.history.replaceState({}, '', window.location.pathname);
        }}
      />
    );
  }

  if (browserStandalone) {
    return (
      <div className="h-dvh w-screen overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <BrowserPanel
          provider={provider}
          model={model}
          isStandalone
          onToggleStandalone={() => {
            setBrowserStandalone(false);
            window.history.replaceState({}, '', window.location.pathname);
          }}
          onExitStandalone={() => {
            setBrowserStandalone(false);
            setView('chat');
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      </div>
    );
  }

  const navItems: Array<{ id: ViewId; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: 'Agent', icon: MessageSquare },
    { id: 'browser', label: 'Browser', icon: Globe },
    { id: 'skills', label: 'Skills', icon: Plug },
    { id: 'bridge', label: 'QR', icon: QrCode },
  ];

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Top Bar Contract: Brand | 5 single-line nav links | 1 primary action */}
      <header className="h-14 shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 sm:px-6 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => setView('chat')}
          className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0"
        >
          {t.brand}
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'border-neutral-900 text-neutral-900 dark:border-white dark:text-white'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setView('settings')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              view === 'settings'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            {t.nav.settings}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-hidden">
        {view === 'chat' && (
          <ChatHub
            wallpaperClass={wallpaperClass}
            customWallpaper={customWallpaper}
            wallpaperDim={wallpaperDim}
            isCyper={!customWallpaper && wallpaper === 'cyper'}
            messages={messages}
            isBusy={isBusy}
            bridgeConnected={bridgeConnected}
            vibeMode={vibeMode}
            provider={provider}
            modelLabel={modelProfiles.find((p) => p.provider === provider && p.model === model)?.label ?? model}
            onToggleVibeMode={() => setVibeMode((v) => !v)}
            onSend={handleSendChat}
            onClear={() => setMessages([])}
            onNavigate={setView}
            onRunOsAction={handleRunOsAction}
            onRunAllOsActions={handleRunAllOsActions}
            micAllowed={permissions.microphone}
          />
        )}
        {view === 'hack' && (
          <VibeHackPanel
            provider={provider}
            model={model}
            bridgeConnected={bridgeConnected}
            onExecuteBridgeAction={executeBridgeAction}
            onNavigate={setView}
          />
        )}
        {view === 'terminal' && (
          <TerminalPanel
            provider={provider}
            model={model}
            bridgeConnected={bridgeConnected}
            onExecuteBridgeAction={executeBridgeAction}
            onNavigate={setView}
          />
        )}
        {view === 'browser' && (
          <BrowserPanel
            provider={provider}
            model={model}
            isStandalone={false}
            onToggleStandalone={() => {
              setBrowserStandalone(true);
              window.history.replaceState({}, '', `${window.location.pathname}?mode=browser`);
            }}
          />
        )}
        {view === 'skills' && (
          <SkillsPluginsPanel
            skills={skills}
            plugins={plugins}
            onChangeSkills={setSkills}
            onChangePlugins={setPlugins}
            onNavigate={setView}
          />
        )}
        {view === 'media' && (
          <MediaStudio
            project={mediaProject}
            isGenerating={isMediaBusy}
            onUpdateProject={setMediaProject}
            onGeneratePlan={handleGenerateMediaPlan}
          />
        )}
        {view === 'bridge' && (
          <BridgeConsole
            pairCode={pairCode}
            mobileCount={mobileCount}
            bridgeConnected={bridgeConnected}
            bridgeInfo={bridgeInfo}
            cursorX={cursorPos.x}
            cursorY={cursorPos.y}
            onRefreshPair={createPairSession}
            onCheckBridge={checkBridge}
            onExecuteBridgeAction={executeBridgeAction}
            onMoveCursor={(x, y, label) => {
              setCursorVisible(true);
              setCursorPos({ x, y });
              setCursorLabel(label);
            }}
            onPulseClick={() => {
              setCursorVisible(true);
              setCursorClicking(true);
              setTimeout(() => setCursorClicking(false), 180);
            }}
          />
        )}
        {view === 'settings' && (
          <SettingsPanel
            theme={theme}
            fontId={fontId}
            wallpaper={wallpaper}
            customWallpaper={customWallpaper}
            wallpaperDim={wallpaperDim}
            provider={provider}
            model={model}
            modelProfiles={modelProfiles}
            providerStatuses={providerStatuses}
            tools={tools}
            thinkingLevel={thinkingLevel}
            cursorSpeed={cursorSpeed}
            serverConfigured={serverConfigured}
            onRefreshProviders={refreshProviders}
            onThemeChange={setTheme}
            onFontChange={setFontId}
            onWallpaperChange={setWallpaper}
            onCustomWallpaperChange={setCustomWallpaper}
            onWallpaperDimChange={setWallpaperDim}
            onTriggerCyper={() => setCyperIntroKey(Date.now())}
            onSelectModel={(nextProvider, nextModel) => {
              setProvider(nextProvider);
              setModel(nextModel);
            }}
            onAddModelProfile={(profile) => {
              setModelProfiles((prev) => [...prev, profile]);
            }}
            onRemoveModelProfile={(id) => {
              setModelProfiles((prev) => {
                const next = prev.filter((p) => p.id !== id);
                if (next.length > 0 && `${provider}:${model}` === id) {
                  setProvider(next[0].provider);
                  setModel(next[0].model);
                }
                return next;
              });
            }}
            onChangeTools={setTools}
            onThinkingChange={setThinkingLevel}
            onCursorSpeedChange={setCursorSpeed}
            onOpenPermissions={() => setShowPermissions(true)}
            onNavigate={setView}
          />
        )}
      </main>

      {/* Mobile bottom bar */}
      <nav className="md:hidden h-14 shrink-0 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 grid grid-cols-5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-neutral-950 dark:text-white' : 'text-neutral-400 dark:text-neutral-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <VirtualCursor
        visible={cursorVisible}
        xPercent={cursorPos.x}
        yPercent={cursorPos.y}
        label={cursorLabel}
        clicking={cursorClicking}
      />

      {showPermissions && (
        <PermissionsModal
          permissions={permissions}
          onChange={setPermissions}
          onComplete={() => setShowPermissions(false)}
        />
      )}

      {cyperIntroKey !== null && (
        <CyperIntroOverlay key={cyperIntroKey} onDone={() => setCyperIntroKey(null)} />
      )}
    </div>
  );
}
