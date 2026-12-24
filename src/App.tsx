import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Globe,
  Plug,
  Settings,
  Code2,
  Terminal,
  Shield,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Search,
  Sun,
  Moon,
  History,
  Cpu,
} from 'lucide-react';
import {
  AgentPlanData,
  AgentPlanResponse,
  AgentPlugin,
  AgentSkill,
  AgentStep,
  AgentTool,
  AiModelProfile,
  AutoRouteEntry,
  ChatMessage,
  ConversationSummary,
  CursorTarget,
  CursorTrailPoint,
  EditorTab,
  FontId,
  LiveBackgroundId,
  LocalDbStatus,
  MediaProject,
  ModelId,
  OsAction,
  PermissionState,
  ProviderId,
  ProviderStatus,
  SearchSource,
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
import {
  clearLocalDatabase,
  createLocalConversation,
  deleteLocalConversation,
  exportLocalDatabase,
  getLocalDbStatus,
  importLocalDatabase,
  listLocalConversations,
  loadLocalConversationMessages,
  makeSafeId,
  renameLocalConversation,
  saveLocalMessage,
  updateLocalConversationSummary,
} from './lib/localDb';
import { PermissionsModal } from './components/PermissionsModal';
import { VirtualCursor } from './components/VirtualCursor';
import { ChatHub } from './components/ChatHub';
import { BrowserPanel } from './components/BrowserPanel';
import { SkillsPluginsPanel } from './components/SkillsPluginsPanel';
import { VibeHackPanel } from './components/VibeHackPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { ProvidersPanel } from './components/ProvidersPanel';
import { CyperIntroOverlay } from './components/CyperIntroOverlay';
import { TerminalPanel } from './components/TerminalPanel';
import { CommandPalette } from './components/CommandPalette';
import { ChatHistoryDrawer } from './components/ChatHistoryDrawer';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { SkydiveStudio, type CursorControlPayload } from './components/SkydiveStudio';
import { MouseSpotlight } from './components/MouseSpotlight';
import { StartupSplash } from './components/StartupSplash';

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
  autoRoute?: boolean;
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
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [cyperIntroKey, setCyperIntroKey] = useState<number | null>(null);
  const [showSplash, setShowSplash] = useState<boolean>(() => !initialStandaloneBrowser);
  const handleSplashDone = useCallback(() => setShowSplash(false), []);
  const VALID_PROVIDERS: ProviderId[] = ['nvidia', 'gemini', 'groq', 'openrouter'];
  const [provider, setProvider] = useState<ProviderId>(() =>
    saved.provider && VALID_PROVIDERS.includes(saved.provider) ? saved.provider : 'nvidia'
  );
  const [modelProfiles, setModelProfiles] = useState<AiModelProfile[]>(() => {
    if (!Array.isArray(saved.modelProfiles) || saved.modelProfiles.length === 0) {
      return DEFAULT_MODEL_PROFILES;
    }
    const existingIds = new Set(DEFAULT_MODEL_PROFILES.map((p) => p.id));
    const customSaved = saved.modelProfiles.filter(
      (p) => p.custom && VALID_PROVIDERS.includes(p.provider) && !existingIds.has(p.id)
    );
    return [...DEFAULT_MODEL_PROFILES, ...customSaved];
  });
  const [model, setModel] = useState<ModelId>(() => {
    if (saved.model && typeof saved.model === 'string' && saved.model.trim()) {
      return saved.model;
    }
    return 'moonshotai/kimi-k3.1-pro';
  });
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>(DEFAULT_PROVIDER_STATUSES);
  const [autoRoute, setAutoRoute] = useState<boolean>(saved.autoRoute ?? true);
  const [autoRouting, setAutoRouting] = useState<AutoRouteEntry[]>([]);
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
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);

  const [bridgeConnected, setBridgeConnected] = useState(false);

  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const [cursorLabel, setCursorLabel] = useState<string | undefined>(undefined);
  const [cursorClicking, setCursorClicking] = useState(false);
  const [cursorDrawing, setCursorDrawing] = useState(false);
  const [skydiveActive, setSkydiveActive] = useState(false);
  const [skydivePaused, setSkydivePaused] = useState(false);
  const [liveKeyText, setLiveKeyText] = useState('');
  const [activeKeyCombo, setActiveKeyCombo] = useState('');
  const [skydiveStepText, setSkydiveStepText] = useState('');
  const [cursorTrail, setCursorTrail] = useState<CursorTrailPoint[]>([]);
  const cursorPosRef = useRef({ x: 50, y: 50 });
  const skydiveAbortRef = useRef(false);
  const skydivePauseRef = useRef(false);

  const [dbStatus, setDbStatus] = useState<LocalDbStatus | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [browserMounted, setBrowserMounted] = useState<boolean>(false);
  const [browserResearchRequest, setBrowserResearchRequest] = useState<{ id: number; query: string } | null>(null);
  const [editorMounted, setEditorMounted] = useState<boolean>(false);
  const [editorTabs, setEditorTabs] = useState<EditorTab[]>([]);
  const [activeEditorTabId, setActiveEditorTabId] = useState<string | null>(null);
  const planPromptsRef = useRef<Record<string, string>>({});
  const activeConversationIdRef = useRef<string | null>(null);
  const messageCountRef = useRef<number>(saved.messages?.length ?? 0);
  const pendingResearchContextRef = useRef<{
    agentId: string;
    convId: string | null;
    baseCount: number;
    model: string;
    baseMsg: ChatMessage;
    persistReadyPromise: Promise<void>;
  } | null>(null);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    messageCountRef.current = messages.length;
  }, [messages.length]);

  const refreshLocalDb = useCallback(async () => {
    const [items, status] = await Promise.all([listLocalConversations(), getLocalDbStatus()]);
    setConversations(items);
    setDbStatus(status);
  }, []);

  useEffect(() => {
    void refreshLocalDb();
  }, [refreshLocalDb]);

  const viewOrder: ViewId[] = ['chat', 'browser', 'editor', 'skydive', 'providers', 'skills', 'terminal', 'hack', 'settings'];

  const handleSelectView = useCallback(
    (next: ViewId) => {
      const target: ViewId = next === 'media' ? 'skydive' : next;
      if (target === 'browser') setBrowserMounted(true);
      if (target === 'editor') setEditorMounted(true);
      setView((prev) => {
        if (target === prev) return prev;
        const prevIdx = viewOrder.indexOf(prev);
        const nextIdx = viewOrder.indexOf(target);
        setNavDirection(nextIdx >= prevIdx ? 'forward' : 'backward');
        setNavTick((k) => k + 1);
        return target;
      });
      setMobileMenuOpen(false);
    },
    []
  );

  const handleOpenCodeTab = useCallback(
    (tabId: string) => {
      setEditorMounted(true);
      setActiveEditorTabId(tabId);
      handleSelectView('editor');
    },
    [handleSelectView]
  );

  const handleNewEditorTab = useCallback((kind: 'code' | 'video') => {
    const id = `ed-${Date.now()}`;
    const starterFile = kind === 'video' ? 'video.js' : 'index.html';
    const newTab: EditorTab = {
      id,
      title: kind === 'video' ? 'Untitled Video' : 'Untitled App',
      kind,
      prompt: '',
      status: 'ready',
      currentAction: 'Ready — edit freely or ask Agent to build',
      files: [
        {
          name: starterFile,
          language: kind === 'video' ? 'javascript' : 'html',
          content:
            kind === 'video'
              ? '// Ask the Agent to create a video scene and it will write code here.\n'
              : '<!DOCTYPE html>\n<html>\n<head>\n  <meta charset="utf-8" />\n  <title>New App</title>\n</head>\n<body style="font-family:system-ui;padding:32px">\n  <h1>Hello from OpenAgent</h1>\n</body>\n</html>\n',
        },
      ],
      activeFile: starterFile,
      createdAt: Date.now(),
      aspectRatio: '16:9',
    };
    setEditorTabs((prev) => [...prev, newTab]);
    setActiveEditorTabId(id);
    setEditorMounted(true);
  }, []);

  const handleCloseEditorTab = useCallback((tabId: string) => {
    setEditorTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      setActiveEditorTabId((curr) => {
        if (curr !== tabId) return curr;
        if (next.length === 0) return null;
        return next[Math.min(idx, next.length - 1)].id;
      });
      return next;
    });
  }, []);

  const handleSelectEditorFile = useCallback((tabId: string, fileName: string) => {
    setEditorTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, activeFile: fileName } : t))
    );
  }, []);

  const handleUpdateEditorFile = useCallback((tabId: string, fileName: string, content: string) => {
    setEditorTabs((prev) =>
      prev.map((t) =>
        t.id === tabId
          ? {
              ...t,
              files: t.files.map((f) => (f.name === fileName ? { ...f, content } : f)),
            }
          : t
      )
    );
  }, []);

  const handleAddEditorFile = useCallback((tabId: string, fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    const language =
      ext === 'html' ? 'html' : ext === 'css' ? 'css' : ext === 'js' || ext === 'mjs' ? 'javascript' : ext === 'json' ? 'json' : 'text';
    setEditorTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId) return t;
        if (t.files.some((f) => f.name === fileName)) return { ...t, activeFile: fileName };
        return {
          ...t,
          files: [...t.files, { name: fileName, language, content: '' }],
          activeFile: fileName,
        };
      })
    );
  }, []);

  const handleUpdateEditorAspectRatio = useCallback(
    (tabId: string, ratio: '16:9' | '9:16' | '1:1') => {
      setEditorTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, aspectRatio: ratio } : t))
      );
    },
    []
  );

  const handleResearchConsumed = useCallback(() => {
    setBrowserResearchRequest(null);
  }, []);

  const handleResearchComplete = useCallback(
    (payload: { query: string; answer: string; sources: SearchSource[]; isError?: boolean }) => {
      const ctx = pendingResearchContextRef.current;
      if (!ctx) return;
      pendingResearchContextRef.current = null;

      const isKeyError = /API_KEY|HTTP 401|HTTP 403|Authorization failed/i.test(payload.answer);
      const updatedMsg: ChatMessage = {
        ...ctx.baseMsg,
        text: payload.answer,
        sources: payload.sources,
        liveBusy: false,
        liveStatus: payload.isError ? 'Research failed' : 'Research complete — results in Browser tab',
        isError: Boolean(payload.isError),
        actionLabel: isKeyError ? 'Open Providers' : 'View Research Tab',
        actionView: isKeyError ? 'providers' : 'browser',
      };

      setMessages((prev) => prev.map((m) => (m.id === ctx.agentId ? updatedMsg : m)));

      if (ctx.convId) {
        const convIdToSave = ctx.convId;
        void (async () => {
          try {
            await ctx.persistReadyPromise;
            await saveLocalMessage(convIdToSave, updatedMsg);
            await updateLocalConversationSummary({
              id: convIdToSave,
              preview: (updatedMsg.text || payload.query).trim().slice(0, 180),
              messageCount: ctx.baseCount + 2,
              model: ctx.model,
            });
            await refreshLocalDb();
          } catch (persistErr) {
            console.error('Failed to persist researched message:', persistErr);
          }
        })();
      }
    },
    [refreshLocalDb]
  );

  const handleNewChat = useCallback(() => {
    setMessages([]);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    handleSelectView('chat');
  }, [handleSelectView]);

  const handleSelectConversation = useCallback(
    async (conv: ConversationSummary) => {
      setLoadingHistory(true);
      try {
        const loaded = await loadLocalConversationMessages(conv.id);
        setActiveConversationId(conv.id);
        activeConversationIdRef.current = conv.id;
        setMessages(loaded);
        handleSelectView('chat');
      } finally {
        setLoadingHistory(false);
      }
    },
    [handleSelectView]
  );

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      await renameLocalConversation(id, title);
      await refreshLocalDb();
    },
    [refreshLocalDb]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      await deleteLocalConversation(id);
      if (activeConversationIdRef.current === id) {
        setMessages([]);
        setActiveConversationId(null);
        activeConversationIdRef.current = null;
      }
      await refreshLocalDb();
    },
    [refreshLocalDb]
  );

  const handleExportLocalDb = useCallback(() => {
    void exportLocalDatabase();
  }, []);

  const handleImportLocalDb = useCallback(
    async (rawJson: string) => {
      const result = await importLocalDatabase(rawJson);
      if (result.ok) {
        await refreshLocalDb();
      }
      return result;
    },
    [refreshLocalDb]
  );

  const handleClearLocalDb = useCallback(async () => {
    await clearLocalDatabase();
    setMessages([]);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    await refreshLocalDb();
  }, [refreshLocalDb]);

  const t = getCopy();
  const wallpaperClass = WALLPAPERS.find((w) => w.id === wallpaper)?.className ?? 'wp-doodle';
  const sendChatRef = useRef<(text: string) => void>(() => undefined);

  const stopSkydive = useCallback(() => {
    skydiveAbortRef.current = true;
    skydivePauseRef.current = false;
    setSkydiveActive(false);
    setSkydivePaused(false);
    setCursorVisible(false);
    setCursorClicking(false);
    setCursorDrawing(false);
    setLiveKeyText('');
    setActiveKeyCombo('');
    setSkydiveStepText('');
    setCursorTrail([]);
    setCursorLabel(undefined);
  }, []);

  const handleToggleSkydivePause = useCallback(() => {
    const next = !skydivePauseRef.current;
    skydivePauseRef.current = next;
    setSkydivePaused(next);
  }, []);

  const handleControlCursor = useCallback((patch: CursorControlPayload) => {
    if (patch.visible !== undefined) setCursorVisible(patch.visible);
    if (patch.xPercent !== undefined || patch.yPercent !== undefined) {
      const nextX = patch.xPercent ?? cursorPosRef.current.x;
      const nextY = patch.yPercent ?? cursorPosRef.current.y;
      cursorPosRef.current = { x: nextX, y: nextY };
      setCursorPos({ x: nextX, y: nextY });
      if (patch.pushTrail) {
        setCursorTrail((tr) => [...tr.slice(-28), { x: nextX, y: nextY, at: Date.now(), drawing: patch.drawing }]);
      }
    }
    if (patch.clearTrail) setCursorTrail([]);
    if (patch.label !== undefined) setCursorLabel(patch.label);
    if (patch.clicking !== undefined) setCursorClicking(patch.clicking);
    if (patch.drawing !== undefined) setCursorDrawing(patch.drawing);
    if (patch.liveText !== undefined) setLiveKeyText(patch.liveText);
    if (patch.activeKeyCombo !== undefined) setActiveKeyCombo(patch.activeKeyCombo);
    if (patch.stepText !== undefined) setSkydiveStepText(patch.stepText);
    if (patch.skydiveActive !== undefined) setSkydiveActive(patch.skydiveActive);
    if (patch.skydivePaused !== undefined) setSkydivePaused(patch.skydivePaused);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setMessages([]);
        setActiveConversationId(null);
        activeConversationIdRef.current = null;
        handleSelectView('chat');
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < 6) {
          e.preventDefault();
          handleSelectView(viewOrder[idx]);
          return;
        }
        if (e.key === ',') {
          e.preventDefault();
          handleSelectView('settings');
          return;
        }
      }
      if (e.key === 'Escape') {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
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
  }, [paletteOpen, skydiveActive, mobileMenuOpen, stopSkydive, handleSelectView]);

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
        autoRoute,
        modelProfiles,
        thinkingLevel,
        cursorSpeed,
        vibeMode,
        skydiveMode,
        sidebarCollapsed,
        permissions,
        permissionsAccepted: !showPermissions,
        mediaProject,
        messages: messages.slice(-40).map((m) =>
          m.osActions?.some((a) => a.imageDataUrl)
            ? { ...m, osActions: m.osActions.map(({ imageDataUrl: _omit, ...rest }) => rest) }
            : m
        ),
        skills,
        plugins,
        tools,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [theme, fontId, wallpaper, liveBackground, customWallpaper, wallpaperDim, provider, model, autoRoute, modelProfiles, thinkingLevel, cursorSpeed, vibeMode, skydiveMode, sidebarCollapsed, permissions, showPermissions, mediaProject, messages, skills, plugins, tools]);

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
      if (Array.isArray(data?.autoRouting)) {
        setAutoRouting(data.autoRouting as AutoRouteEntry[]);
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
    async (type: string, value: string, content?: string): Promise<{ ok: boolean; msg: string; imageDataUrl?: string }> => {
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
          imageDataUrl: typeof data.imageDataUrl === 'string' ? data.imageDataUrl : undefined,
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
      await moveCursorTo('timeline', 'Editing');
      try {
        const res = await fetch('/api/agent/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, durationSec, lang: 'en', provider, model, autoRoute }),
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
      }
    },
    [provider, model, autoRoute, moveCursorTo]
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
      if (action.type === 'type_text' || action.type === 'press_key') {
        setLiveKeyText(action.value.slice(0, 64));
      } else if (action.type === 'scroll') {
        setLiveKeyText(`scroll ${action.value || 'down:5'}`);
      } else if (action.type === 'clipboard_write') {
        setLiveKeyText(`copy: ${action.value.slice(0, 48)}`);
      } else if (action.type === 'screenshot') {
        setLiveKeyText('capturing screen...');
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
      } else if (action.type === 'drag_mouse') {
        const nums = action.value.match(/\d+/g);
        if (nums && nums.length >= 4) {
          const vw = Math.max(window.innerWidth || 1280, 1);
          const vh = Math.max(window.innerHeight || 720, 1);
          setCursorPos({
            x: Math.max(6, Math.min(92, (Number(nums[0]) / vw) * 100)),
            y: Math.max(8, Math.min(88, (Number(nums[1]) / vh) * 100)),
          });
          setCursorClicking(true);
          window.setTimeout(() => {
            setCursorPos({
              x: Math.max(6, Math.min(92, (Number(nums[2]) / vw) * 100)),
              y: Math.max(8, Math.min(88, (Number(nums[3]) / vh) * 100)),
            });
          }, 160);
          window.setTimeout(() => setCursorClicking(false), 480);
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
            body: JSON.stringify({ goal: action.label || action.value, mode: 'generate', lang: 'en', provider, model, autoRoute, thinkingLevel }),
          });
          const codeData = await codeRes.json();
          const matchFile = codeData?.files?.find((f: { name: string }) => f.name === action.value) || codeData?.files?.[0];
          if (matchFile?.content) content = matchFile.content;
        } catch {
          // continue
        }
      } else if (action.type === 'clipboard_write') {
        content = action.value;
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
                  i === actionIndex
                    ? {
                        ...a,
                        status: result.ok ? 'done' : 'error',
                        result: result.msg,
                        imageDataUrl: result.imageDataUrl,
                      }
                    : a
                ),
              }
        )
      );
    },
    [executeBridgeAction, provider, model, autoRoute, thinkingLevel]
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

      let finalAgentMsg: ChatMessage = { ...pendingMsg };
      const updateAgent = (patch: Partial<ChatMessage>) => {
        finalAgentMsg = { ...finalAgentMsg, ...patch };
        setMessages((prev) => prev.map((m) => (m.id === agentId ? { ...m, ...patch } : m)));
      };

      let persistConvId = activeConversationIdRef.current;
      const baseCount = messageCountRef.current;
      let persistReadyPromise: Promise<void> = Promise.resolve();
      if (!persistConvId) {
        persistConvId = makeSafeId('conv');
        activeConversationIdRef.current = persistConvId;
        setActiveConversationId(persistConvId);
        const createdConvId = persistConvId;
        persistReadyPromise = (async () => {
          try {
            await createLocalConversation({
              id: createdConvId,
              title: text.trim().slice(0, 80) || 'New chat',
              preview: text.trim().slice(0, 180),
              model,
            });
            await saveLocalMessage(createdConvId, userMsg);
          } catch (persistErr) {
            console.error('Failed to persist user message:', persistErr);
          }
        })();
      } else {
        const existingConvId = persistConvId;
        persistReadyPromise = saveLocalMessage(existingConvId, userMsg).catch((persistErr) => {
          console.error('Failed to persist user message:', persistErr);
        });
      }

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

      let deferredToBrowser = false;
      try {
        const planRes = await fetch('/api/agent/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: text, lang: 'en', provider, model, autoRoute, thinkingLevel, vibeMode, skydiveMode, activeSkills, activeTools }),
        });
        const plan = (await planRes.json()) as AgentPlanResponse & {
          error?: string;
          usedProvider?: ProviderId;
          usedModel?: string;
          autoRouted?: boolean;
        };
        if (!planRes.ok) throw new Error(plan.error || 'Planning failed');
        const autoLabel =
          plan.autoRouted && plan.usedModel
            ? `Auto: ${plan.usedProvider ?? provider} · ${plan.usedModel}`
            : undefined;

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
          ...(autoLabel ? { liveStatus: autoLabel } : {}),
        });

        for (let i = 0; i < steps.length; i++) {
          steps[i] = { ...steps[i], status: 'running' };
          updateAgent({ steps: [...steps] });
          await moveCursorTo(steps[i].target, steps[i].label);
          steps[i] = { ...steps[i], status: 'done' };
          updateAgent({ steps: [...steps] });
        }

        if (plan.category === 'code' || plan.category === 'video') {
          const kind: 'code' | 'video' = plan.category;
          updateAgent({
            category: kind,
            text: kind === 'video' ? 'Preparing your video plan...' : 'Preparing your build plan...',
            liveStatus: 'Creating build plan & quick questions...',
            liveBusy: true,
            steps: [...steps],
          });

          const wpRes = await fetch('/api/agent/workspace-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: text, kind, provider, model, autoRoute }),
          });
          const wpData = (await wpRes.json()) as AgentPlanData & { error?: string };
          if (!wpRes.ok) throw new Error(wpData.error || 'Failed to create build plan');

          planPromptsRef.current[agentId] = text;
          updateAgent({
            category: kind,
            text: wpData.summary,
            planData: wpData,
            planStatus: 'awaiting',
            liveBusy: false,
            liveStatus: 'Waiting for your choices to start building',
            steps: steps.map((s) => ({ ...s, status: 'done' as const })),
          });
        } else if (plan.category === 'search') {
          const researchQuery = (plan.actionQuery || text).trim();
          updateAgent({
            text: `Opened a live Browser tab to research “${researchQuery}”...`,
            actionLabel: 'View Research Tab',
            actionView: 'browser',
            liveStatus: `Searching live web for “${researchQuery}”...`,
            liveBusy: true,
            steps: [...steps],
          });
          pendingResearchContextRef.current = {
            agentId,
            convId: persistConvId,
            baseCount,
            model,
            baseMsg: { ...finalAgentMsg },
            persistReadyPromise,
          };
          deferredToBrowser = true;
          setBrowserMounted(true);
          setBrowserResearchRequest({ id: Date.now(), query: researchQuery });
          handleSelectView('browser');
        } else if (plan.category === 'media') {
          const wpRes = await fetch('/api/agent/workspace-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: text, kind: 'video', provider, model, autoRoute }),
          });
          const wpData = (await wpRes.json()) as AgentPlanData & { error?: string };
          if (!wpRes.ok) throw new Error(wpData.error || 'Failed to create video plan');

          planPromptsRef.current[agentId] = text;
          updateAgent({
            category: 'video',
            text: wpData.summary,
            planData: wpData,
            planStatus: 'awaiting',
            liveBusy: false,
            liveStatus: 'Waiting for your choices to start creating video',
            steps: steps.map((s) => ({ ...s, status: 'done' as const })),
          });
        } else {
          if ((bridgeConnected || skydiveMode) && osActions.length > 0) {
            updateAgent({ liveStatus: 'Running desktop actions...', liveBusy: true });
            await handleRunAllOsActions(agentId, osActions);
            updateAgent({ liveStatus: autoLabel ? `Desktop actions completed · ${autoLabel}` : 'Desktop actions completed', liveBusy: false });
          } else {
            updateAgent({ liveStatus: autoLabel || 'Done', liveBusy: false });
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Something went wrong';
        const isKeyError = /API_KEY|HTTP 401|HTTP 403|Authorization failed/i.test(message);
        updateAgent({
          text: message,
          isError: true,
          steps: undefined,
          actionLabel: isKeyError ? 'Open Providers' : undefined,
          actionView: isKeyError ? 'providers' : undefined,
        });
      } finally {
        if (!deferredToBrowser && persistConvId) {
          const convIdToSave = persistConvId;
          const msgToSave = { ...finalAgentMsg };
          const totalCount = baseCount + 2;
          void (async () => {
            try {
              await persistReadyPromise;
              await saveLocalMessage(convIdToSave, msgToSave);
              await updateLocalConversationSummary({
                id: convIdToSave,
                preview: (msgToSave.text || text).trim().slice(0, 180),
                messageCount: totalCount,
                model,
              });
              await refreshLocalDb();
            } catch (persistErr) {
              console.error('Failed to persist agent message:', persistErr);
            }
          })();
        }
        setCursorVisible(false);
        setIsBusy(false);
      }
    },
    [refreshLocalDb, provider, model, autoRoute, thinkingLevel, vibeMode, skydiveMode, skills, tools, bridgeConnected, moveCursorTo, handleGenerateMediaPlan, handleRunAllOsActions, handleSelectView]
  );

  const handleStartPlanBuild = useCallback(
    async (messageId: string, answers: Record<string, string>, skipped = false) => {
      const targetMsg = messages.find((m) => m.id === messageId);
      const plan = targetMsg?.planData;
      if (!targetMsg || !plan) return;

      const kind = plan.kind;
      const originalPrompt = planPromptsRef.current[messageId] || plan.title || targetMsg.text;
      const tabId = `ed-${Date.now()}`;
      const cleanAnswers: Record<string, string> = {};
      if (!skipped) {
        for (const [k, v] of Object.entries(answers)) {
          if (v && v.trim()) cleanAnswers[k] = v.trim();
        }
      }

      const initialTab: EditorTab = {
        id: tabId,
        title: plan.title || (kind === 'video' ? 'Video Build' : 'App Build'),
        kind,
        prompt: originalPrompt,
        status: 'writing',
        currentAction:
          kind === 'video' ? 'Opening video code studio & generating scenes...' : 'Generating project files...',
        files: plan.files.map((name) => {
          const ext = name.split('.').pop()?.toLowerCase() ?? '';
          return {
            name,
            language: ext === 'html' ? 'html' : ext === 'css' ? 'css' : 'javascript',
            content: '',
          };
        }),
        activeFile: plan.files[0] || 'index.html',
        createdAt: Date.now(),
        aspectRatio: cleanAnswers.aspect?.includes('9:16')
          ? '9:16'
          : cleanAnswers.aspect?.includes('1:1')
            ? '1:1'
            : '16:9',
        messageId,
      };

      setEditorTabs((prev) => [...prev, initialTab]);
      setActiveEditorTabId(tabId);
      setEditorMounted(true);
      handleSelectView('editor');

      const patchMsg = (patch: Partial<ChatMessage>) => {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, ...patch } : m)));
      };

      patchMsg({
        planStatus: skipped ? 'skipped' : 'building',
        planAnswers: cleanAnswers,
        codeTabId: tabId,
        codeTabKind: kind,
        liveBusy: true,
        liveStatus:
          kind === 'video'
            ? 'Generating video animation & player code...'
            : 'Generating app code...',
      });

      try {
        const res = await fetch('/api/agent/workspace-build', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: originalPrompt,
            kind,
            plan,
            answers: cleanAnswers,
            provider,
            model,
            autoRoute,
          }),
        });
        const data = (await res.json()) as {
          title?: string;
          summary?: string;
          aspectRatio?: '16:9' | '9:16' | '1:1';
          files?: Array<{ name: string; language: string; content: string }>;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Failed to generate code');

        const generatedFiles = data.files ?? [];
        const finalTitle = data.title || plan.title;

        // Stream each file visibly into the live editor tab so the user watches it type
        setEditorTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  title: finalTitle,
                  aspectRatio: data.aspectRatio ?? t.aspectRatio,
                  files: generatedFiles.map((f) => ({ ...f, content: '' })),
                  activeFile: generatedFiles[0]?.name || t.activeFile,
                }
              : t
          )
        );

        for (let fIdx = 0; fIdx < generatedFiles.length; fIdx++) {
          const file = generatedFiles[fIdx];
          const actionText = `Writing ${file.name} (${fIdx + 1}/${generatedFiles.length})...`;
          patchMsg({ liveStatus: actionText, liveBusy: true });
          setEditorTabs((prev) =>
            prev.map((t) =>
              t.id === tabId ? { ...t, activeFile: file.name, currentAction: actionText } : t
            )
          );

          const full = file.content;
          const chunkSize = Math.max(40, Math.ceil(full.length / 26));
          for (let pos = chunkSize; pos <= full.length + chunkSize; pos += chunkSize) {
            const slice = full.slice(0, Math.min(pos, full.length));
            setEditorTabs((prev) =>
              prev.map((t) =>
                t.id === tabId
                  ? {
                      ...t,
                      files: t.files.map((ef) =>
                        ef.name === file.name ? { ...ef, content: slice } : ef
                      ),
                    }
                  : t
              )
            );
            if (pos < full.length) {
              await new Promise((resolve) => window.setTimeout(resolve, 26));
            }
          }
        }

        const doneStatus =
          kind === 'video'
            ? 'Video & code ready — preview live in Video tab'
            : 'Build complete — ready to preview & edit';

        setEditorTabs((prev) =>
          prev.map((t) =>
            t.id === tabId ? { ...t, status: 'ready', currentAction: doneStatus } : t
          )
        );
        patchMsg({
          text: data.summary || targetMsg.text,
          planStatus: 'done',
          liveBusy: false,
          liveStatus: doneStatus,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Build failed';
        setEditorTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? { ...t, status: 'error', currentAction: message, error: message }
              : t
          )
        );
        patchMsg({
          isError: true,
          liveBusy: false,
          liveStatus: message,
          planStatus: 'awaiting',
        });
      }
    },
    [messages, provider, model, autoRoute, handleSelectView]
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
    { id: 'editor', label: 'Code', icon: Code2 },
    { id: 'skydive', label: 'Skydive', icon: MousePointer2 },
    { id: 'providers', label: 'Providers', icon: Cpu },
    { id: 'skills', label: 'Skills', icon: Plug },
    { id: 'terminal', label: 'Terminal', icon: Terminal },
    { id: 'hack', label: 'Security', icon: Shield },
  ];

  const mobileQuickItems: Array<{ id: ViewId; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: 'Agent', icon: MessageSquare },
    { id: 'browser', label: 'Browser', icon: Globe },
    { id: 'editor', label: 'Code', icon: Code2 },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const activeNavIdx = navItems.findIndex((item) => item.id === view);

  return (
    <div className="h-dvh flex flex-col md:flex-row overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <MouseSpotlight />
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
              className={`pointer-events-none absolute inset-x-0 top-0 h-9 rounded-lg bg-neutral-900 shadow-sm dark:bg-white transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activeNavIdx >= 0 ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                transform: `translateY(${Math.max(0, activeNavIdx) * 40}px)`,
              }}
            />
            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectView(item.id)}
                  title={`${item.label} (Alt+${idx + 1})`}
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
            onClick={() => setHistoryOpen(true)}
            title="Saved chat history"
            className={`w-full flex items-center gap-2.5 rounded-lg text-xs font-medium whitespace-nowrap border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 hover:bg-neutral-100 dark:hover:text-white dark:hover:bg-neutral-900 transition-all ${
              sidebarCollapsed ? 'justify-center h-9 px-0' : 'justify-between px-3 py-2'
            }`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <History className="h-3.5 w-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">History</span>}
            </span>
            {!sidebarCollapsed && (
              <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                {conversations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
            className={`w-full flex items-center gap-2.5 rounded-lg text-xs font-medium whitespace-nowrap border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 dark:hover:text-white dark:hover:bg-neutral-900 transition-all ${
              sidebarCollapsed ? 'justify-center h-9 px-0' : 'justify-between px-3 py-2'
            }`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Search className="h-3.5 w-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Search</span>}
            </span>
            {!sidebarCollapsed && (
              <kbd className="font-mono text-[10px] text-neutral-400 shrink-0">Ctrl+K</kbd>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSkydiveMode((s) => !s)}
            title="Skydive live keyboard & mouse control"
            className={`w-full flex items-center gap-2.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-all ${
              sidebarCollapsed ? 'justify-center h-9 px-0' : 'justify-between px-3 py-2'
            } ${
              skydiveMode
                ? 'bg-lime-400 text-neutral-950 border-lime-500 shadow-sm'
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

          <div className={`flex items-center gap-1.5 ${sidebarCollapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={() => handleSelectView('settings')}
              title={`${t.nav.settings} (Alt+,)`}
              className={`flex-1 flex items-center gap-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                sidebarCollapsed ? 'w-full justify-center h-9 px-0' : 'px-3 py-2'
              } ${
                view === 'settings'
                  ? 'bg-neutral-900 text-white shadow-sm dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-900'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{t.nav.settings}</span>}
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className={`h-9 rounded-lg inline-flex items-center justify-center border border-neutral-200 dark:border-neutral-800 text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-900 shrink-0 ${
                sidebarCollapsed ? 'w-full' : 'w-9'
              }`}
            >
              {theme === 'dark' ? (
                <Sun key="sun" className="anim-icon-pop h-4 w-4" />
              ) : (
                <Moon key="moon" className="anim-icon-pop h-4 w-4" />
              )}
            </button>
          </div>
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
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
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
        </div>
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
                onClick={() => {
                  setMobileMenuOpen(false);
                  setHistoryOpen(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
              >
                <span className="inline-flex items-center gap-2">
                  <History className="h-4 w-4" />
                  Chat History
                </span>
                <span className="font-mono text-[10px] text-neutral-400">
                  {conversations.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSkydiveMode((s) => !s)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border ${
                  skydiveMode
                    ? 'bg-lime-400 text-neutral-950 border-lime-500'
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
          className={
            view === 'browser' || view === 'editor'
              ? 'hidden'
              : `h-full ${navDirection === 'forward' ? 'anim-view-forward' : 'anim-view-backward'}`
          }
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
              modelLabel={
                autoRoute
                  ? `Auto · ${modelProfiles.find((p) => p.provider === provider && p.model === model)?.label ?? model}`
                  : modelProfiles.find((p) => p.provider === provider && p.model === model)?.label ?? model
              }
              onToggleVibeMode={() => setVibeMode((v) => !v)}
              onToggleSkydiveMode={() => setSkydiveMode((s) => !s)}
              onSend={handleSendChat}
              onClear={handleNewChat}
              onOpenHistory={() => setHistoryOpen(true)}
              historyCount={conversations.length}
              cloudSignedIn={true}
              onNavigate={handleSelectView}
              onOpenCodeTab={handleOpenCodeTab}
              onStartPlanBuild={handleStartPlanBuild}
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
          {view === 'skills' && (
            <SkillsPluginsPanel
              skills={skills}
              plugins={plugins}
              onChangeSkills={setSkills}
              onChangePlugins={setPlugins}
              onNavigate={handleSelectView}
            />
          )}
          {view === 'skydive' && (
            <SkydiveStudio
              provider={provider}
              model={model}
              autoRoute={autoRoute}
              bridgeConnected={bridgeConnected}
              mediaProject={mediaProject}
              onExecuteBridgeAction={executeBridgeAction}
              onControlCursor={handleControlCursor}
              abortRef={skydiveAbortRef}
              pauseRef={skydivePauseRef}
              onOpenProviders={() => handleSelectView('providers')}
              onReloadEnv={() => void refreshProviders(true)}
            />
          )}
          {view === 'providers' && (
            <ProvidersPanel
              provider={provider}
              model={model}
              modelProfiles={modelProfiles}
              providerStatuses={providerStatuses}
              autoRoute={autoRoute}
              autoRouting={autoRouting}
              thinkingLevel={thinkingLevel}
              dbStatus={dbStatus}
              onToggleAutoRoute={setAutoRoute}
              onRefreshProviders={refreshProviders}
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
              onThinkingChange={setThinkingLevel}
              onExportDb={handleExportLocalDb}
              onImportDb={handleImportLocalDb}
              onClearDb={() => void handleClearLocalDb()}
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
        {(browserMounted || view === 'browser') && (
          <div
            className={
              view === 'browser'
                ? `h-full ${navDirection === 'forward' ? 'anim-view-forward' : 'anim-view-backward'}`
                : 'hidden'
            }
          >
            <BrowserPanel
              provider={provider}
              model={model}
              isStandalone={false}
              researchRequest={browserResearchRequest}
              onResearchConsumed={handleResearchConsumed}
              onResearchComplete={handleResearchComplete}
              onReturnToChat={() => handleSelectView('chat')}
              onToggleStandalone={() => {
                setBrowserStandalone(true);
                window.history.replaceState({}, '', `${window.location.pathname}?mode=browser`);
              }}
            />
          </div>
        )}
        {(editorMounted || view === 'editor') && (
          <div
            className={
              view === 'editor'
                ? `h-full ${navDirection === 'forward' ? 'anim-view-forward' : 'anim-view-backward'}`
                : 'hidden'
            }
          >
            <CodeEditorPanel
              tabs={editorTabs}
              activeTabId={activeEditorTabId}
              onSelectTab={setActiveEditorTabId}
              onCloseTab={handleCloseEditorTab}
              onNewTab={handleNewEditorTab}
              onSelectFile={handleSelectEditorFile}
              onUpdateFile={handleUpdateEditorFile}
              onAddFile={handleAddEditorFile}
              onUpdateAspectRatio={handleUpdateEditorAspectRatio}
              onQuickBuildPrompt={(prompt) => {
                handleSelectView('chat');
                void handleSendChat(prompt);
              }}
              onReturnToChat={() => handleSelectView('chat')}
            />
          </div>
        )}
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
        drawing={cursorDrawing}
        skydiveActive={skydiveActive}
        skydivePaused={skydivePaused}
        liveText={liveKeyText}
        activeKeyCombo={activeKeyCombo}
        stepText={skydiveStepText}
        trail={cursorTrail}
        onTogglePause={handleToggleSkydivePause}
        onStop={stopSkydive}
      />

      {showSplash && <StartupSplash onDone={handleSplashDone} />}

      {!showSplash && showPermissions && (
        <PermissionsModal
          permissions={permissions}
          onChange={setPermissions}
          onComplete={() => setShowPermissions(false)}
        />
      )}

      {cyperIntroKey !== null && (
        <CyperIntroOverlay key={cyperIntroKey} onDone={() => setCyperIntroKey(null)} />
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        currentView={view}
        theme={theme}
        skydiveMode={skydiveMode}
        vibeMode={vibeMode}
        sidebarCollapsed={sidebarCollapsed}
        model={model}
        modelProfiles={modelProfiles}
        onNavigate={handleSelectView}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onToggleSkydive={() => setSkydiveMode((s) => !s)}
        onToggleVibeMode={() => setVibeMode((v) => !v)}
        onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
        onClearChat={handleNewChat}
        onSelectModel={(nextProvider, nextModel) => {
          setProvider(nextProvider);
          setModel(nextModel);
        }}
      />

      <ChatHistoryDrawer
        open={historyOpen}
        dbStatus={dbStatus}
        conversations={conversations}
        activeConversationId={activeConversationId}
        loadingMessages={loadingHistory}
        onClose={() => setHistoryOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onExportDb={handleExportLocalDb}
        onImportDb={handleImportLocalDb}
        onClearDb={() => void handleClearLocalDb()}
      />
    </div>
  );
}
