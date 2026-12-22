import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Globe,
  Plug,
  Settings,
  Film,
  Terminal,
  Shield,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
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
  LiveBackgroundId,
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
import { VibeHackPanel } from './components/VibeHackPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { CyperIntroOverlay } from './components/CyperIntroOverlay';
import { TerminalPanel } from './components/TerminalPanel';

const STORAGE_KEY = 'openagent-workspace-v1';
const BRIDGE_URL = 'http://127.0.0.1:4747';

interface PersistedState {
  theme: ThemeMode;
  fontId: FontId;
  wallpaper: WallpaperId;
  liveBackground: LiveBackgroundId;
  customWallpaper: string;
  wallpaperDim: WallpaperDim;
  provider: ProviderId;
  model: ModelId;
  modelProfiles: AiModelProfile[];
  thinkingLevel: ThinkingLevel;
  cursorSpeed: 'slow' | 'normal' | 'fast';
  vibeMode: boolean;
  skydiveMode: boolean;
  sidebarCollapsed?: boolean;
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
  const initialStandaloneBrowser = new URLSearchParams(window.location.search).get('mode') === 'browser';
  const saved = loadState();

  const [browserStandalone, setBrowserStandalone] = useState<boolean>(initialStandaloneBrowser);
  const [theme, setTheme] = useState<ThemeMode>(saved.theme ?? 'light');
  const [fontId, setFontId] = useState<FontId>(saved.fontId ?? 'outfit');
  const [wallpaper, setWallpaper] = useState<WallpaperId>(saved.wallpaper ?? 'doodle');
  const [liveBackground, setLiveBackground] = useState<LiveBackgroundId>('off');
  const [customWallpaper, setCustomWallpaper] = useState<string>(saved.customWallpaper ?? '');
  const [wallpaperDim, setWallpaperDim] = useState<WallpaperDim>(saved.wallpaperDim ?? 'medium');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(saved.sidebarCollapsed ?? false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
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
  const [skydiveMode, setSkydiveMode] = useState<boolean>(saved.skydiveMode ?? false);
  const [permissions, setPermissions] = useState<PermissionState>(saved.permissions ?? DEFAULT_PERMISSIONS);
  const [showPermissions, setShowPermissions] = useState<boolean>(
    !initialStandaloneBrowser && !saved.permissionsAccepted
  );

  const [view, setView] = useState<ViewId>(initialStandaloneBrowser ? 'browser' : 'chat');
  const [navDirection, setNavDirection] = useState<'forward' | 'backward'>('forward');
  const [navTick, setNavTick] = useState<number>(0);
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

  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const [cursorLabel, setCursorLabel] = useState<string | undefined>(undefined);
  const [cursorClicking, setCursorClicking] = useState(false);
  const [skydiveActive, setSkydiveActive] = useState(false);
  const [liveKeyText, setLiveKeyText] = useState('');
  const skydiveAbortRef = useRef(false);

  const t = getCopy();
  const wallpaperClass = WALLPAPERS.find((w) => w.id === wallpaper)?.className ?? 'wp-doodle';
  const sendChatRef = useRef<(text: string) => void>(() => undefined);

  const stopSkydive = useCallback(() => {
    skydiveAbortRef.current = true;
    setSkydiveActive(false);
    setCursorVisible(false);
    setCursorClicking(false);
    setLiveKeyText('');
    setCursorLabel(undefined);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (skydiveActive) {
          stopSkydive();
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skydiveActive, mobileMenuOpen, stopSkydive]);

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
    try {
      const payload: PersistedState = {
        theme,
        fontId,
        wallpaper,
        liveBackground,
        customWallpaper,
        wallpaperDim,
        provider,
        model,
        modelProfiles,
        thinkingLevel,
        cursorSpeed,
        vibeMode,
        skydiveMode,
        sidebarCollapsed,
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
  }, [theme, fontId, wallpaper, liveBackground, customWallpaper, wallpaperDim, provider, model, modelProfiles, thinkingLevel, cursorSpeed, vibeMode, skydiveMode, sidebarCollapsed, permissions, showPermissions, mediaProject, messages, skills, plugins, tools]);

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
      setBridgeConnected(true);
    } catch {
      setBridgeConnected(false);
    }
  }, []);

  useEffect(() => {
    checkBridge();
    const id = window.setInterval(checkBridge, 12000);
    return () => window.clearInterval(id);
  }, [checkBridge]);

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
          msg: 'Local PC bridge is offline. Run the latest OpenAgent-Windows.exe to start it automatically.',
        };
      }
    },
    []
  );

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

  const handleTestSkydiveCursor = useCallback(async () => {
    skydiveAbortRef.current = false;
    setSkydiveActive(true);
    setLiveKeyText('');
    const stops = [
      { x: 30, y: 34, label: 'Skydive cursor check', click: true, text: '' },
      { x: 64, y: 42, label: 'Keyboard preview', click: false, text: 'hello openagent' },
      { x: 50, y: 66, label: 'Ready to drive PC', click: true, text: '' },
    ];
    for (const stop of stops) {
      if (skydiveAbortRef.current) break;
      setCursorVisible(true);
      setCursorLabel(stop.label);
      setLiveKeyText(stop.text);
      setCursorPos({ x: stop.x, y: stop.y });
      await new Promise((r) => setTimeout(r, 560));
      if (skydiveAbortRef.current) break;
      if (stop.click) {
        setCursorClicking(true);
        await new Promise((r) => setTimeout(r, 200));
        setCursorClicking(false);
      }
      await new Promise((r) => setTimeout(r, 260));
    }
    setSkydiveActive(false);
    setCursorVisible(false);
    setCursorClicking(false);
    setLiveKeyText('');
    setCursorLabel(undefined);
  }, []);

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
      if (skydiveAbortRef.current) return;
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

      setCursorVisible(true);
      setCursorLabel(action.label || action.type);
      if (action.type === 'type_text') {
        setLiveKeyText(action.value.slice(0, 64));
      } else {
        setLiveKeyText('');
      }
      if (action.type === 'move_mouse') {
        const match = action.value.match(/(\d+)\s*[,x ]\s*(\d+)/i);
        if (match) {
          const vw = Math.max(window.innerWidth || 1280, 1);
          const vh = Math.max(window.innerHeight || 720, 1);
          setCursorPos({
            x: Math.max(6, Math.min(92, (Number(match[1]) / vw) * 100)),
            y: Math.max(8, Math.min(88, (Number(match[2]) / vh) * 100)),
          });
        }
      } else if (action.type === 'click') {
        setCursorClicking(true);
        window.setTimeout(() => setCursorClicking(false), 220);
      } else {
        setCursorPos({
          x: Math.max(12, Math.min(86, 36 + (actionIndex * 11) % 44)),
          y: Math.max(16, Math.min(78, 30 + (actionIndex * 9) % 38)),
        });
      }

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

      if (skydiveAbortRef.current) return;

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
    },
    [executeBridgeAction, provider, model, thinkingLevel]
  );

  const handleRunAllOsActions = useCallback(
    async (messageId: string, actions: OsAction[]) => {
      skydiveAbortRef.current = false;
      setSkydiveActive(true);
      setCursorVisible(true);
      try {
        for (let i = 0; i < actions.length; i++) {
          if (skydiveAbortRef.current) break;
          await handleRunOsAction(messageId, i, actions[i]);
        }
      } finally {
        setSkydiveActive(false);
        setCursorVisible(false);
        setCursorClicking(false);
        setLiveKeyText('');
        setCursorLabel(undefined);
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
          body: JSON.stringify({ prompt: text, lang: 'en', provider, model, thinkingLevel, vibeMode, skydiveMode, activeSkills, activeTools }),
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
        } else if (plan.category === 'media') {
          const mediaResult = await handleGenerateMediaPlan(plan.actionQuery || text, 30);
          updateAgent({
            text: mediaResult.summary,
            isError: !mediaResult.ok,
            actionLabel: mediaResult.ok ? 'Open Media Studio' : undefined,
            actionView: mediaResult.ok ? 'media' : undefined,
            steps: [...steps],
          });
        } else {
          if ((bridgeConnected || skydiveMode) && osActions.length > 0) {
            await handleRunAllOsActions(agentId, osActions);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Something went wrong';
        const isKeyError = /NVIDIA_API_KEY|HTTP 401|HTTP 403|Authorization failed/i.test(message);
        updateAgent({
          text: message,
          isError: true,
          steps: undefined,
          actionLabel: isKeyError ? 'Open Settings' : undefined,
          actionView: isKeyError ? 'settings' : undefined,
        });
      } finally {
        setCursorVisible(false);
        setIsBusy(false);
      }
    },
    [provider, model, thinkingLevel, vibeMode, skydiveMode, skills, tools, bridgeConnected, moveCursorTo, handleGenerateMediaPlan, handleRunAllOsActions]
  );

  useEffect(() => {
    sendChatRef.current = handleSendChat;
  }, [handleSendChat]);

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
    { id: 'media', label: 'Media', icon: Film },
    { id: 'terminal', label: 'Terminal', icon: Terminal },
    { id: 'hack', label: 'Security', icon: Shield },
  ];

  const mobileQuickItems: Array<{ id: ViewId; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: 'Agent', icon: MessageSquare },
    { id: 'browser', label: 'Browser', icon: Globe },
    { id: 'skills', label: 'Skills', icon: Plug },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const viewOrder: ViewId[] = ['chat', 'browser', 'skills', 'media', 'terminal', 'hack', 'settings'];
  const activeNavIdx = navItems.findIndex((item) => item.id === view);

  const handleSelectView = (next: ViewId) => {
    if (next !== view) {
      const prevIdx = viewOrder.indexOf(view);
      const nextIdx = viewOrder.indexOf(next);
      setNavDirection(nextIdx >= prevIdx ? 'forward' : 'backward');
      setNavTick((k) => k + 1);
      setView(next);
    }
    setMobileMenuOpen(false);
  };

  return (
    <div className="h-dvh flex flex-col md:flex-row overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Desktop collapsible left sidebar */}
      <aside
        className={`relative z-20 hidden md:flex flex-col shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        <div
          className={`h-14 shrink-0 border-b border-neutral-200 dark:border-neutral-800 flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => handleSelectView('chat')}
              className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0 hover:opacity-80"
            >
              {t.brand}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-900 shrink-0"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3">
          <div className="relative flex flex-col gap-1">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 top-0 h-9 rounded-lg bg-neutral-900 shadow-sm dark:bg-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activeNavIdx >= 0 ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                transform: `translateY(${Math.max(0, activeNavIdx) * 40}px)`,
              }}
            />
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectView(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`relative z-10 w-full h-9 flex items-center gap-3 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                    sidebarCollapsed ? 'justify-center px-0' : 'px-3'
                  } ${
                    active
                      ? 'text-white dark:text-neutral-950'
                      : 'text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100/80 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-900/80'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="shrink-0 border-t border-neutral-200 dark:border-neutral-800 p-2.5 space-y-1.5">
          <button
            type="button"
            onClick={() => setSkydiveMode((s) => !s)}
            title="Skydive live keyboard & mouse control"
            className={`w-full flex items-center gap-2.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-all ${
              sidebarCollapsed ? 'justify-center h-10 px-0' : 'justify-between px-3 py-2'
            } ${
              skydiveMode
                ? 'anim-sheen bg-lime-400 text-neutral-950 border-lime-500 shadow-sm'
                : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <MousePointer2 className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Skydive</span>}
            </span>
            {!sidebarCollapsed && (
              <span className="text-[10px] font-semibold uppercase tracking-wider shrink-0">
                {skydiveMode ? 'ON' : 'OFF'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelectView('settings')}
            title={sidebarCollapsed ? t.nav.settings : undefined}
            className={`w-full flex items-center gap-3 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
              sidebarCollapsed ? 'justify-center h-10 px-0' : 'px-3 py-2'
            } ${
              view === 'settings'
                ? 'bg-neutral-900 text-white shadow-sm dark:bg-white dark:text-neutral-950'
                : 'text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-900'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span className="truncate">{t.nav.settings}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile slim header */}
      <header className="relative z-20 md:hidden h-12 shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open menu"
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900 shrink-0"
        >
          <Menu className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => handleSelectView('chat')}
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0"
        >
          {t.brand}
        </button>
        <button
          type="button"
          onClick={() => setSkydiveMode((s) => !s)}
          title="Toggle Skydive mode"
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 border ${
            skydiveMode
              ? 'bg-lime-400 text-neutral-950 border-lime-500'
              : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
          {skydiveMode ? 'ON' : 'OFF'}
        </button>
      </header>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="anim-backdrop-fade fixed inset-0 bg-neutral-950/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="anim-sidebar-in relative w-64 max-w-[80vw] h-full bg-white/95 dark:bg-neutral-950/95 backdrop-blur-md border-r border-neutral-200 dark:border-neutral-800 flex flex-col z-10 shadow-2xl">
            <div className="h-12 shrink-0 border-b border-neutral-200 dark:border-neutral-800 px-4 flex items-center justify-between">
              <span className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white">
                {t.brand}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectView(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap ${
                      active
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                        : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="shrink-0 border-t border-neutral-200 dark:border-neutral-800 p-3 space-y-2">
              <button
                type="button"
                onClick={() => setSkydiveMode((s) => !s)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border ${
                  skydiveMode
                    ? 'anim-sheen bg-lime-400 text-neutral-950 border-lime-500'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <MousePointer2 className="h-4 w-4" />
                  Skydive Mode
                </span>
                <span className="font-semibold">{skydiveMode ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectView('settings')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                  view === 'settings'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>{t.nav.settings}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main animated viewport */}
      <main className="relative z-10 flex-1 min-w-0 min-h-0 overflow-hidden">
        {navTick > 0 && (
          <div
            key={`bar-${navTick}`}
            aria-hidden="true"
            className="anim-nav-progress pointer-events-none absolute inset-x-0 top-0 z-30 h-[2px] bg-neutral-900 dark:bg-lime-400"
          />
        )}
        <div
          key={view}
          className={`h-full ${navDirection === 'forward' ? 'anim-view-forward' : 'anim-view-backward'}`}
        >
          {view === 'chat' && (
            <ChatHub
              wallpaperClass={wallpaperClass}
              customWallpaper={customWallpaper}
              wallpaperDim={wallpaperDim}
              liveBackground={liveBackground}
              theme={theme}
              isCyper={!customWallpaper && wallpaper === 'cyper'}
              messages={messages}
              isBusy={isBusy}
              bridgeConnected={bridgeConnected}
              vibeMode={vibeMode}
              skydiveMode={skydiveMode}
              provider={provider}
              modelLabel={modelProfiles.find((p) => p.provider === provider && p.model === model)?.label ?? model}
              onToggleVibeMode={() => setVibeMode((v) => !v)}
              onToggleSkydiveMode={() => setSkydiveMode((s) => !s)}
              onSend={handleSendChat}
              onClear={() => setMessages([])}
              onNavigate={handleSelectView}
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
              onNavigate={handleSelectView}
            />
          )}
          {view === 'terminal' && (
            <TerminalPanel
              provider={provider}
              model={model}
              bridgeConnected={bridgeConnected}
              onExecuteBridgeAction={executeBridgeAction}
              onNavigate={handleSelectView}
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
              onNavigate={handleSelectView}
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
          {view === 'settings' && (
            <SettingsPanel
              theme={theme}
              fontId={fontId}
              wallpaper={wallpaper}
              liveBackground={liveBackground}
              customWallpaper={customWallpaper}
              wallpaperDim={wallpaperDim}
              provider={provider}
              model={model}
              modelProfiles={modelProfiles}
              providerStatuses={providerStatuses}
              tools={tools}
              thinkingLevel={thinkingLevel}
              cursorSpeed={cursorSpeed}
              skydiveMode={skydiveMode}
              serverConfigured={serverConfigured}
              onRefreshProviders={refreshProviders}
              onThemeChange={setTheme}
              onFontChange={setFontId}
              onWallpaperChange={setWallpaper}
              onLiveBackgroundChange={setLiveBackground}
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
              onSkydiveModeChange={setSkydiveMode}
              onTestSkydiveCursor={handleTestSkydiveCursor}
              onOpenPermissions={() => setShowPermissions(true)}
              onNavigate={handleSelectView}
            />
          )}
        </div>
      </main>

      {/* Mobile bottom bar */}
      <nav className="relative z-20 md:hidden h-14 shrink-0 border-t border-neutral-200/70 dark:border-neutral-800/70 bg-white/80 dark:bg-neutral-950/75 backdrop-blur-md grid grid-cols-4">
        {mobileQuickItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-neutral-950 dark:text-white' : 'text-neutral-400 dark:text-neutral-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[68px]">{item.label}</span>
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
        skydiveActive={skydiveActive}
        liveText={liveKeyText}
        onStop={stopSkydive}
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
