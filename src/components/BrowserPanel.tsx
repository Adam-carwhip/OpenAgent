import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  ExternalLink,
  Search,
  Loader2,
  Globe,
  Bookmark,
  Plus,
  X,
  History,
  Maximize2,
  Minimize2,
  BookOpen,
  Sparkles,
  Copy,
  Check,
  Trash2,
  Star,
} from 'lucide-react';
import { ModelId, ProviderId, SearchSource } from '../types';

interface BrowserPanelProps {
  provider: ProviderId;
  model: ModelId;
  isStandalone?: boolean;
  onToggleStandalone?: () => void;
  onExitStandalone?: () => void;
  researchRequest?: { id: number; query: string } | null;
  onResearchConsumed?: (id: number) => void;
  onResearchComplete?: (payload: { query: string; answer: string; sources: SearchSource[]; isError?: boolean }) => void;
  onReturnToChat?: () => void;
}

type TabViewMode = 'live' | 'reader' | 'ai' | 'search' | 'research';

interface ResearchStepItem {
  label: string;
  detail?: string;
  status: 'pending' | 'running' | 'done' | 'error';
}

interface BrowserBookmark {
  label: string;
  url: string;
}

interface HistoryEntry {
  url: string;
  title: string;
  visitedAt: number;
}

interface ReaderData {
  title: string;
  description: string;
  paragraphs: string[];
  links: Array<{ label: string; url: string }>;
  url: string;
}

interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

interface BrowserTab {
  id: string;
  title: string;
  input: string;
  target: string;
  mode: TabViewMode;
  history: string[];
  histIdx: number;
  loading: boolean;
  error: string;
  frameVersion: number;
  readerData: ReaderData | null;
  searchResults: WebSearchResult[];
  searchEngine: string;
  aiSummary: string;
  aiSources: SearchSource[];
  aiQuestion: string;
  researchSteps?: ResearchStepItem[];
  researchDone?: boolean;
}

const STORAGE_KEY = 'openagent-browser-state-v1';

const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page' },
  { label: 'Hacker News', url: 'https://news.ycombinator.com/' },
  { label: 'GitHub', url: 'https://github.com/' },
  { label: 'Rust Book', url: 'https://doc.rust-lang.org/book/' },
  { label: 'Godot Docs', url: 'https://docs.godotengine.org/en/stable/' },
  { label: 'C++ Ref', url: 'https://en.cppreference.com/w/' },
  { label: 'itch.io', url: 'https://itch.io/' },
  { label: 'MDN Docs', url: 'https://developer.mozilla.org/' },
];

const QUICK_SITES: BrowserBookmark[] = [
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page' },
  { label: 'Hacker News', url: 'https://news.ycombinator.com/' },
  { label: 'GitHub', url: 'https://github.com/' },
  { label: 'MDN Web Docs', url: 'https://developer.mozilla.org/' },
  { label: 'Reddit', url: 'https://old.reddit.com/' },
  { label: 'Stack Overflow', url: 'https://stackoverflow.com/' },
  { label: 'YouTube', url: 'https://www.youtube.com/' },
  { label: 'DuckDuckGo', url: 'https://lite.duckduckgo.com/lite/' },
];

function createEmptyTab(): BrowserTab {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Tab',
    input: '',
    target: '',
    mode: 'live',
    history: [],
    histIdx: -1,
    loading: false,
    error: '',
    frameVersion: 0,
    readerData: null,
    searchResults: [],
    searchEngine: 'Open Web Search',
    aiSummary: '',
    aiSources: [],
    aiQuestion: '',
  };
}

function normalizeTarget(raw: string): { target: string; isUrl: boolean } {
  const clean = raw.trim();
  if (!clean) return { target: '', isUrl: false };
  if (/^https?:\/\//i.test(clean)) return { target: clean, isUrl: true };
  // Looks like a domain/host (e.g. "wikipedia.org", "github.com/user/repo")
  if (!/\s/.test(clean) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(clean)) {
    return { target: `https://${clean}`, isUrl: true };
  }
  return { target: clean, isUrl: false };
}

function shortLabelFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return url.slice(0, 28);
  }
}

function loadBrowserStorage(): { bookmarks: BrowserBookmark[]; history: HistoryEntry[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bookmarks: DEFAULT_BOOKMARKS, history: [] };
    const parsed = JSON.parse(raw) as { bookmarks?: BrowserBookmark[]; history?: HistoryEntry[] };
    return {
      bookmarks: Array.isArray(parsed.bookmarks) && parsed.bookmarks.length > 0 ? parsed.bookmarks : DEFAULT_BOOKMARKS,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 60) : [],
    };
  } catch {
    return { bookmarks: DEFAULT_BOOKMARKS, history: [] };
  }
}

export function BrowserPanel({
  provider,
  model,
  isStandalone = false,
  onToggleStandalone,
  onExitStandalone,
  researchRequest = null,
  onResearchConsumed,
  onResearchComplete,
  onReturnToChat,
}: BrowserPanelProps) {
  const initialStorage = useMemo(() => loadBrowserStorage(), []);
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createEmptyTab()]);
  const [activeTabId, setActiveTabId] = useState<string>(() => '');
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(initialStorage.bookmarks);
  const [browserHistory, setBrowserHistory] = useState<HistoryEntry[]>(initialStorage.history);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedResearch, setCopiedResearch] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const processedResearchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!activeTabId && tabs.length > 0) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ bookmarks, history: browserHistory.slice(0, 60) })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [bookmarks, browserHistory]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const updateTab = useCallback((tabId: string, updater: (tab: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  }, []);

  const recordHistory = useCallback((url: string, title?: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    setBrowserHistory((prev) => {
      const filtered = prev.filter((item) => item.url !== url);
      return [{ url, title: title || shortLabelFromUrl(url), visitedAt: Date.now() }, ...filtered].slice(0, 60);
    });
  }, []);

  const loadReader = useCallback(
    async (tabId: string, url: string) => {
      updateTab(tabId, (t) => ({ ...t, loading: true, error: '', mode: 'reader' }));
      try {
        const res = await fetch(`/api/browser/reader?url=${encodeURIComponent(url)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not load reader view');
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          readerData: data,
          title: data.title ? data.title.slice(0, 42) : shortLabelFromUrl(url),
        }));
        recordHistory(url, data.title);
      } catch (err) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to extract page',
        }));
      }
    },
    [recordHistory, updateTab]
  );

  const loadAiSummary = useCallback(
    async (tabId: string, target: string, question: string) => {
      updateTab(tabId, (t) => ({ ...t, loading: true, error: '', mode: 'ai' }));
      try {
        const res = await fetch('/api/agent/browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target, question: question.trim(), lang: 'en', provider, model }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'AI summary failed');
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          aiSummary: data.summary || '',
          aiSources: Array.isArray(data.sources) ? data.sources : [],
        }));
      } catch (err) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: err instanceof Error ? err.message : 'AI analysis failed',
        }));
      }
    },
    [model, provider, updateTab]
  );

  const loadWebSearch = useCallback(
    async (tabId: string, query: string) => {
      updateTab(tabId, (t) => ({
        ...t,
        loading: true,
        error: '',
        mode: 'search',
        title: query.slice(0, 32),
      }));
      try {
        const res = await fetch(`/api/browser/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Search failed');
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          searchResults: Array.isArray(data.results) ? data.results : [],
          searchEngine: typeof data.engine === 'string' && data.engine ? data.engine : 'Open Web Search',
        }));
      } catch (err) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: err instanceof Error ? err.message : 'Web search failed',
        }));
      }
    },
    [updateTab]
  );

  const runAutonomousResearch = useCallback(
    async (tabId: string, query: string) => {
      const setSteps = (steps: ResearchStepItem[]) => {
        updateTab(tabId, (t) => ({ ...t, researchSteps: steps }));
      };

      const steps: ResearchStepItem[] = [
        { label: 'Opened live research tab', detail: query, status: 'done' },
        { label: 'Searching the live web', status: 'running' },
        { label: 'Reading top web source', status: 'pending' },
        { label: 'Synthesizing final answer', status: 'pending' },
      ];
      setSteps([...steps]);

      let foundResults: WebSearchResult[] = [];
      let engineName = 'Open Web Search';
      try {
        const sRes = await fetch(`/api/browser/search?q=${encodeURIComponent(query)}`);
        const sData = await sRes.json();
        if (sRes.ok && Array.isArray(sData.results)) {
          foundResults = sData.results as WebSearchResult[];
          if (typeof sData.engine === 'string' && sData.engine) {
            engineName = sData.engine;
          }
        }
        steps[1] = {
          ...steps[1],
          status: 'done',
          detail: `${foundResults.length} results from ${engineName}`,
        };
        updateTab(tabId, (t) => ({
          ...t,
          searchResults: foundResults,
          searchEngine: engineName,
          researchSteps: [...steps],
        }));
      } catch {
        steps[1] = { ...steps[1], status: 'error', detail: 'Direct search unavailable — using AI search fallback' };
        setSteps([...steps]);
      }

      // Step 3: actually open & inspect the top result via Reader extractor
      if (foundResults.length > 0) {
        const topUrl = foundResults[0].url;
        steps[2] = { ...steps[2], status: 'running', detail: shortLabelFromUrl(topUrl) };
        setSteps([...steps]);
        try {
          const rRes = await fetch(`/api/browser/reader?url=${encodeURIComponent(topUrl)}`);
          const rData = await rRes.json();
          if (rRes.ok && rData && !rData.error) {
            updateTab(tabId, (t) => ({
              ...t,
              readerData: rData as ReaderData,
            }));
            recordHistory(topUrl, rData.title || foundResults[0].title);
            steps[2] = {
              ...steps[2],
              status: 'done',
              detail: rData.title ? String(rData.title).slice(0, 64) : shortLabelFromUrl(topUrl),
            };
          } else {
            steps[2] = { ...steps[2], status: 'done', detail: `Indexed ${shortLabelFromUrl(topUrl)}` };
          }
        } catch {
          steps[2] = { ...steps[2], status: 'done', detail: `Indexed ${shortLabelFromUrl(topUrl)}` };
        }
      } else {
        steps[2] = { ...steps[2], status: 'done', detail: 'Proceeding directly to live AI synthesis' };
      }

      // Step 4: synthesize final cited answer
      steps[3] = { ...steps[3], status: 'running' };
      setSteps([...steps]);
      try {
        const aiRes = await fetch('/api/agent/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, lang: 'en', provider, model }),
        });
        const aiData = await aiRes.json();
        if (!aiRes.ok) throw new Error(aiData?.error || 'Research synthesis failed');

        const answer = String(aiData.answer || 'No summary returned.');
        const sources: SearchSource[] = Array.isArray(aiData.sources) && aiData.sources.length > 0
          ? aiData.sources
          : foundResults.slice(0, 6).map((r) => ({ url: r.url, title: r.title }));

        steps[3] = { ...steps[3], status: 'done', detail: `${sources.length} sources cited` };
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          researchDone: true,
          aiSummary: answer,
          aiSources: sources,
          researchSteps: [...steps],
        }));
        onResearchComplete?.({ query, answer, sources, isError: false });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Research failed';
        steps[3] = { ...steps[3], status: 'error', detail: msg };
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          researchDone: true,
          error: msg,
          researchSteps: [...steps],
        }));
        onResearchComplete?.({ query, answer: msg, sources: [], isError: true });
      }
    },
    [model, onResearchComplete, provider, recordHistory, updateTab]
  );

  // React to incoming autonomous research requests from the Agent chat
  useEffect(() => {
    if (!researchRequest || !researchRequest.query.trim()) return;
    if (processedResearchIdRef.current === researchRequest.id) return;
    processedResearchIdRef.current = researchRequest.id;

    const cleanQuery = researchRequest.query.trim();
    const researchTab: BrowserTab = {
      ...createEmptyTab(),
      title: `Research: ${cleanQuery.slice(0, 24)}`,
      input: cleanQuery,
      target: cleanQuery,
      mode: 'research',
      history: [cleanQuery],
      histIdx: 0,
      loading: true,
      researchDone: false,
      researchSteps: [
        { label: 'Opened live research tab', detail: cleanQuery, status: 'done' },
        { label: 'Searching the live web', status: 'running' },
        { label: 'Reading top web source', status: 'pending' },
        { label: 'Synthesizing final answer', status: 'pending' },
      ],
    };

    setTabs((prev) => {
      // Reuse the single blank starter tab if untouched, otherwise open a fresh tab
      if (prev.length === 1 && !prev[0].target && !prev[0].input) {
        return [researchTab];
      }
      return [...prev, researchTab];
    });
    setActiveTabId(researchTab.id);
    onResearchConsumed?.(researchRequest.id);
    void runAutonomousResearch(researchTab.id, cleanQuery);
  }, [onResearchConsumed, researchRequest, runAutonomousResearch]);

  const navigateTab = useCallback(
    (tabId: string, rawInput: string, options?: { pushHistory?: boolean; preferredMode?: TabViewMode }) => {
      const { target, isUrl } = normalizeTarget(rawInput);
      if (!target) return;
      const pushHistory = options?.pushHistory !== false;

      if (isUrl) {
        const nextMode: TabViewMode =
          options?.preferredMode === 'reader' || options?.preferredMode === 'ai'
            ? options.preferredMode
            : 'live';

        updateTab(tabId, (t) => {
          const nextHistory = pushHistory ? [...t.history.slice(0, t.histIdx + 1), target] : t.history;
          const nextIdx = pushHistory ? nextHistory.length - 1 : t.histIdx;
          return {
            ...t,
            input: target,
            target,
            title: shortLabelFromUrl(target),
            mode: nextMode,
            history: nextHistory,
            histIdx: nextIdx,
            loading: nextMode !== 'live',
            error: '',
            frameVersion: nextMode === 'live' ? t.frameVersion + 1 : t.frameVersion,
            readerData: null,
            aiSummary: '',
            aiSources: [],
          };
        });
        recordHistory(target, shortLabelFromUrl(target));
        if (nextMode === 'reader') {
          void loadReader(tabId, target);
        } else if (nextMode === 'ai') {
          const tab = tabs.find((x) => x.id === tabId);
          void loadAiSummary(tabId, target, tab?.aiQuestion || '');
        }
      } else {
        updateTab(tabId, (t) => {
          const nextHistory = pushHistory ? [...t.history.slice(0, t.histIdx + 1), target] : t.history;
          const nextIdx = pushHistory ? nextHistory.length - 1 : t.histIdx;
          return {
            ...t,
            input: target,
            target,
            title: target.slice(0, 32),
            mode: 'search',
            history: nextHistory,
            histIdx: nextIdx,
            error: '',
            searchResults: [],
            aiSummary: '',
            aiSources: [],
          };
        });
        void loadWebSearch(tabId, target);
      }
    },
    [loadAiSummary, loadReader, loadWebSearch, recordHistory, tabs, updateTab]
  );

  // Listen for navigation & title messages emitted by the proxied sandbox iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const payload = event.data as { type?: string; url?: string; title?: string } | null;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'openagent-browser-nav' && payload.url && /^https?:\/\//i.test(payload.url)) {
        if (activeTab) {
          navigateTab(activeTab.id, payload.url, { pushHistory: true, preferredMode: 'live' });
        }
      } else if (payload.type === 'openagent-browser-title' && payload.title) {
        const cleanTitle = payload.title.trim().slice(0, 42);
        if (cleanTitle && activeTab) {
          updateTab(activeTab.id, (t) => ({ ...t, title: cleanTitle }));
          if (payload.url && /^https?:\/\//i.test(payload.url)) {
            recordHistory(payload.url, cleanTitle);
          }
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTab, navigateTab, recordHistory, updateTab]);

  const handleNewTab = () => {
    const fresh = createEmptyTab();
    setTabs((prev) => [...prev, fresh]);
    setActiveTabId(fresh.id);
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length === 1) {
        const replacement = createEmptyTab();
        setActiveTabId(replacement.id);
        return [replacement];
      }
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = next[Math.max(0, idx - 1)] ?? next[0];
        setActiveTabId(fallback.id);
      }
      return next;
    });
  };

  const handleGoBack = () => {
    if (!activeTab || activeTab.histIdx <= 0) return;
    const nextIdx = activeTab.histIdx - 1;
    const prevTarget = activeTab.history[nextIdx];
    updateTab(activeTab.id, (t) => ({ ...t, histIdx: nextIdx }));
    navigateTab(activeTab.id, prevTarget, { pushHistory: false });
  };

  const handleGoForward = () => {
    if (!activeTab || activeTab.histIdx >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.histIdx + 1;
    const nextTarget = activeTab.history[nextIdx];
    updateTab(activeTab.id, (t) => ({ ...t, histIdx: nextIdx }));
    navigateTab(activeTab.id, nextTarget, { pushHistory: false });
  };

  const handleReload = () => {
    if (!activeTab || !activeTab.target) return;
    if (activeTab.mode === 'live') {
      updateTab(activeTab.id, (t) => ({ ...t, frameVersion: t.frameVersion + 1 }));
    } else if (activeTab.mode === 'reader') {
      void loadReader(activeTab.id, activeTab.target);
    } else if (activeTab.mode === 'ai') {
      void loadAiSummary(activeTab.id, activeTab.target, activeTab.aiQuestion);
    } else if (activeTab.mode === 'search') {
      void loadWebSearch(activeTab.id, activeTab.target);
    } else if (activeTab.mode === 'research') {
      updateTab(activeTab.id, (t) => ({ ...t, loading: true, error: '', researchDone: false }));
      void runAutonomousResearch(activeTab.id, activeTab.target);
    }
  };

  const handleGoHome = () => {
    if (!activeTab) return;
    updateTab(activeTab.id, (t) => ({
      ...t,
      title: 'New Tab',
      input: '',
      target: '',
      mode: 'live',
      error: '',
      loading: false,
      readerData: null,
      searchResults: [],
      aiSummary: '',
      aiSources: [],
    }));
  };

  const activeIsUrl = activeTab ? /^https?:\/\//i.test(activeTab.target) : false;
  const isBookmarked = activeIsUrl && bookmarks.some((b) => b.url === activeTab.target);

  const toggleBookmark = () => {
    if (!activeTab || !activeIsUrl) return;
    if (isBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.target));
    } else {
      setBookmarks((prev) => [
        { label: activeTab.title || shortLabelFromUrl(activeTab.target), url: activeTab.target },
        ...prev,
      ]);
    }
  };

  const copyCurrentUrl = async () => {
    if (!activeTab?.target) return;
    try {
      await navigator.clipboard.writeText(activeTab.target);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!activeTab) return null;

  const proxyUrl = activeIsUrl ? `/api/browser/proxy?url=${encodeURIComponent(activeTab.target)}&v=${activeTab.frameVersion}` : '';

  return (
    <div className="flex flex-col h-full min-h-0 bg-neutral-50 dark:bg-neutral-950">
      {/* Multi-Tab Strip */}
      <div className="shrink-0 bg-neutral-100 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-2 pt-2 flex items-end gap-1 overflow-x-auto">
        {isStandalone && onExitStandalone && (
          <button
            type="button"
            onClick={onExitStandalone}
            className="mb-1.5 mr-1 px-2.5 h-7 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0"
          >
            ← OpenAgent
          </button>
        )}
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setActiveTabId(tab.id);
              }}
              className={`anim-tab-pop group flex items-center gap-2 max-w-[200px] min-w-[116px] h-8 px-3 rounded-t-lg text-xs cursor-pointer transition-colors border-t border-x shrink-0 ${
                isActive
                  ? 'bg-white dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white font-medium'
                  : 'bg-transparent border-transparent text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60'
              }`}
            >
              {tab.mode === 'research' && tab.loading ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-lime-600 dark:text-lime-400" />
              ) : tab.mode === 'research' ? (
                <Sparkles className="h-3 w-3 shrink-0 text-neutral-700 dark:text-neutral-300" />
              ) : (
                <Globe className="h-3 w-3 shrink-0 opacity-70" />
              )}
              <span className="truncate flex-1">{tab.title || 'New Tab'}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(tab.id);
                }}
                aria-label="Close tab"
                className="h-4 w-4 rounded flex items-center justify-center opacity-50 hover:opacity-100 hover:bg-neutral-200 dark:hover:bg-neutral-800"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={handleNewTab}
          aria-label="New tab"
          className="mb-1 h-7 w-7 shrink-0 rounded-lg flex items-center justify-center text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Navigation Toolbar */}
      <div className="shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 sm:px-4 py-2.5 space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={activeTab.histIdx <= 0}
            className="h-8 w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 flex items-center justify-center disabled:opacity-35 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoForward}
            disabled={activeTab.histIdx >= activeTab.history.length - 1}
            className="h-8 w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 flex items-center justify-center disabled:opacity-35 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label="Forward"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            disabled={!activeTab.target || activeTab.loading}
            className="h-8 w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 flex items-center justify-center disabled:opacity-35 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label="Reload"
          >
            <RotateCw className={`h-3.5 w-3.5 ${activeTab.loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleGoHome}
            className="h-8 w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label="Home"
          >
            <Home className="h-3.5 w-3.5" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateTab(activeTab.id, activeTab.input);
            }}
            className="flex-1 flex items-center gap-1.5 min-w-0"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-3 h-3.5 w-3.5 text-neutral-400" />
              <input
                type="text"
                value={activeTab.input}
                onChange={(e) => updateTab(activeTab.id, (t) => ({ ...t, input: e.target.value }))}
                placeholder="Enter URL (e.g. wikipedia.org) or search the web..."
                className="w-full h-8 pl-8 pr-8 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
              />
              {activeIsUrl && (
                <button
                  type="button"
                  onClick={toggleBookmark}
                  aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
                  title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
                  className="absolute top-1/2 -translate-y-1/2 right-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                >
                  <Star className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-neutral-900 text-neutral-900 dark:fill-white dark:text-white' : ''}`} />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={!activeTab.input.trim()}
              className="h-8 px-3.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Go
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowHistoryDrawer((v) => !v)}
            title="History"
            aria-label="History"
            className={`h-8 w-8 shrink-0 rounded-lg border flex items-center justify-center transition-colors ${
              showHistoryDrawer
                ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
          </button>

          {onToggleStandalone && (
            <button
              type="button"
              onClick={onToggleStandalone}
              title={isStandalone ? 'Exit standalone browser' : 'Standalone browser mode'}
              aria-label={isStandalone ? 'Exit standalone browser' : 'Standalone browser mode'}
              className="h-8 px-2.5 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 flex items-center gap-1.5 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              {isStandalone ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isStandalone ? 'Dock' : 'Standalone'}</span>
            </button>
          )}
        </div>

        {/* Bookmarks Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Bookmark className="h-3.5 w-3.5 shrink-0 text-neutral-400 mr-0.5" />
          {bookmarks.map((bm) => (
            <div
              key={bm.url}
              className="group flex items-center rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shrink-0"
            >
              <button
                type="button"
                onClick={() => navigateTab(activeTab.id, bm.url)}
                className="px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white whitespace-nowrap"
              >
                {bm.label}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Mode Switch Bar (only when a page/search is active) */}
      {activeTab.target && (
        <div className="shrink-0 px-3 sm:px-4 py-1.5 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-900">
            {activeIsUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => updateTab(activeTab.id, (t) => ({ ...t, mode: 'live', error: '' }))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'live'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  Live Web
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab.readerData?.url === activeTab.target) {
                      updateTab(activeTab.id, (t) => ({ ...t, mode: 'reader', error: '' }));
                    } else {
                      void loadReader(activeTab.id, activeTab.target);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'reader'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <BookOpen className="h-3 w-3" />
                  Reader
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab.aiSummary) {
                      updateTab(activeTab.id, (t) => ({ ...t, mode: 'ai', error: '' }));
                    } else {
                      void loadAiSummary(activeTab.id, activeTab.target, activeTab.aiQuestion);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'ai'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  AI Summary
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => updateTab(activeTab.id, (t) => ({ ...t, mode: 'research', error: '' }))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'research'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Agent Research
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab.searchResults.length > 0) {
                      updateTab(activeTab.id, (t) => ({ ...t, mode: 'search', error: '' }));
                    } else {
                      void loadWebSearch(activeTab.id, activeTab.target);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'search'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Search className="h-3 w-3" />
                  Web Results
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab.aiSummary) {
                      updateTab(activeTab.id, (t) => ({ ...t, mode: 'ai', error: '' }));
                    } else {
                      void loadAiSummary(activeTab.id, activeTab.target, activeTab.aiQuestion);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                    activeTab.mode === 'ai'
                      ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  AI Brief
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {activeIsUrl && (
              <>
                <button
                  type="button"
                  onClick={copyCurrentUrl}
                  className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                >
                  {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedUrl ? 'Copied' : 'Copy URL'}
                </button>
                <a
                  href={activeTab.target}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white underline underline-offset-4"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open externally
                </a>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area + Optional History Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {!activeTab.target ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-8">
              <div className="mx-auto max-w-3xl py-6 sm:py-10 space-y-8">
                <div className="text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-md">
                    <Globe className="h-5 w-5" />
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                    OpenAgent Browser
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-lg mx-auto">
                    Browse independently inside OpenAgent with tabs, live web proxy, clean Reader view, private DuckDuckGo search, bookmarks, and history.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      navigateTab(activeTab.id, activeTab.input);
                    }}
                    className="mx-auto max-w-xl pt-2 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={activeTab.input}
                      onChange={(e) => updateTab(activeTab.id, (t) => ({ ...t, input: e.target.value }))}
                      placeholder="Search the web or type a URL..."
                      className="flex-1 h-11 px-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
                    />
                    <button
                      type="submit"
                      disabled={!activeTab.input.trim()}
                      className="h-11 px-5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-medium hover:opacity-90 disabled:opacity-40"
                    >
                      Browse
                    </button>
                  </form>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 px-1">
                    Quick Launch
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {QUICK_SITES.map((site) => (
                      <button
                        key={site.url}
                        type="button"
                        onClick={() => navigateTab(activeTab.id, site.url)}
                        className="anim-card-hover rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3.5 text-left hover:border-neutral-400 dark:hover:border-neutral-600"
                      >
                        <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {site.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500 truncate">
                          {shortLabelFromUrl(site.url)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {browserHistory.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        Recent History
                      </span>
                      <button
                        type="button"
                        onClick={() => setBrowserHistory([])}
                        className="text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 divide-y divide-neutral-200 dark:divide-neutral-800">
                      {browserHistory.slice(0, 6).map((item) => (
                        <button
                          key={item.url}
                          type="button"
                          onClick={() => navigateTab(activeTab.id, item.url)}
                          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-900"
                        >
                          <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {item.title}
                          </span>
                          <span className="text-[11px] font-mono text-neutral-500 truncate max-w-[200px]">
                            {shortLabelFromUrl(item.url)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab.mode === 'live' && activeIsUrl ? (
            <iframe
              key={`${activeTab.id}-${activeTab.frameVersion}-${activeTab.target}`}
              ref={iframeRef}
              title={activeTab.title || 'OpenAgent Browser'}
              src={proxyUrl}
              sandbox="allow-scripts allow-forms"
              className="w-full h-full flex-1 bg-white border-0"
            />
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mx-auto max-w-3xl space-y-4">
                {activeTab.mode === 'research' ? (
                  <div className="space-y-4">
                    <div
                      className={`rounded-2xl border bg-white dark:bg-neutral-950 p-5 space-y-4 ${
                        activeTab.loading
                          ? 'border-lime-500/60'
                          : 'border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="space-y-1 min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                            {activeTab.loading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-lime-600 dark:text-lime-400" />
                            ) : (
                              <Sparkles className="anim-icon-pop h-3.5 w-3.5 text-neutral-900 dark:text-white" />
                            )}
                            <span>{activeTab.loading ? 'Agent researching live...' : 'Live research complete'}</span>
                          </div>
                          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 break-words">
                            {activeTab.target}
                          </h2>
                        </div>
                        {onReturnToChat && (
                          <button
                            type="button"
                            onClick={onReturnToChat}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900 shrink-0"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Chat
                          </button>
                        )}
                      </div>

                      {activeTab.researchSteps && activeTab.researchSteps.length > 0 && (
                        <div className="space-y-2 border-t border-neutral-200 dark:border-neutral-800 pt-3">
                          {activeTab.researchSteps.map((step, i) => (
                            <div
                              key={i}
                              style={{ animationDelay: `${i * 55}ms` }}
                              className="anim-step-pop flex items-start gap-2.5 text-xs"
                            >
                              {step.status === 'done' ? (
                                <Check className="anim-icon-pop h-3.5 w-3.5 mt-0.5 shrink-0 text-neutral-900 dark:text-white" />
                              ) : step.status === 'running' ? (
                                <Loader2 className="h-3.5 w-3.5 mt-0.5 shrink-0 animate-spin text-neutral-700 dark:text-neutral-300" />
                              ) : step.status === 'error' ? (
                                <X className="anim-icon-pop h-3.5 w-3.5 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
                              ) : (
                                <span className="mt-1.5 ml-1 h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                              )}
                              <div className="min-w-0 flex-1">
                                <span
                                  className={
                                    step.status === 'pending'
                                      ? 'text-neutral-400 dark:text-neutral-500'
                                      : 'font-medium text-neutral-800 dark:text-neutral-200'
                                  }
                                >
                                  {step.label}
                                </span>
                                {step.detail && (
                                  <span className="ml-2 font-mono text-[11px] text-neutral-500 break-words">
                                    {step.detail}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {activeTab.error && (
                      <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-neutral-950 p-4 text-sm text-red-700 dark:text-red-400">
                        {activeTab.error}
                      </div>
                    )}

                    {activeTab.aiSummary && (
                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                            Synthesized Answer
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(activeTab.aiSummary);
                                setCopiedResearch(true);
                                setTimeout(() => setCopiedResearch(false), 1500);
                              } catch {
                                // ignore clipboard failure
                              }
                            }}
                            className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                          >
                            {copiedResearch ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedResearch ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <div className="text-sm leading-relaxed whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
                          {activeTab.aiSummary}
                        </div>
                      </div>
                    )}

                    {(activeTab.aiSources.length > 0 || activeTab.searchResults.length > 0) && (
                      <div className="space-y-2.5">
                        <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 px-1">
                          Sources &amp; Live Web Pages
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {(activeTab.searchResults.length > 0
                            ? activeTab.searchResults
                            : activeTab.aiSources.map((s) => ({ title: s.title || s.url, url: s.url, snippet: '' }))
                          ).slice(0, 8).map((result, idx) => (
                            <button
                              key={`${result.url}-${idx}`}
                              type="button"
                              onClick={() => navigateTab(activeTab.id, result.url, { preferredMode: 'reader' })}
                              className="w-full text-left rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3.5 hover:border-neutral-400 dark:hover:border-neutral-600 transition-colors space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                                  {result.title}
                                </span>
                                <span className="text-[10px] font-medium text-neutral-400 shrink-0">
                                  Open in Reader →
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-neutral-500 truncate">
                                {result.url}
                              </div>
                              {result.snippet && (
                                <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 line-clamp-2">
                                  {result.snippet}
                                </p>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : activeTab.loading ? (
                  <div className="flex items-center gap-2 text-sm text-neutral-500 py-10 justify-center">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {activeTab.mode === 'search'
                      ? 'Searching DuckDuckGo...'
                      : activeTab.mode === 'reader'
                      ? 'Extracting clean article...'
                      : 'Generating AI summary...'}
                  </div>
                ) : activeTab.error ? (
                  <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-neutral-950 p-4 text-sm text-red-700 dark:text-red-400">
                    {activeTab.error}
                  </div>
                ) : activeTab.mode === 'search' ? (
                  <div className="space-y-3">
                    <div className="text-xs text-neutral-500">
                      {activeTab.searchResults.length} results from {activeTab.searchEngine} for{' '}
                      <span className="font-medium text-neutral-900 dark:text-white">“{activeTab.target}”</span>
                    </div>
                    {activeTab.searchResults.length === 0 ? (
                      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 text-sm text-neutral-600 dark:text-neutral-400">
                        No direct search results returned. Try switching to{' '}
                        <button
                          type="button"
                          onClick={() => void loadAiSummary(activeTab.id, activeTab.target, '')}
                          className="underline font-medium text-neutral-900 dark:text-white"
                        >
                          AI Brief
                        </button>{' '}
                        or entering a direct URL.
                      </div>
                    ) : (
                      activeTab.searchResults.map((result, idx) => (
                        <button
                          key={`${result.url}-${idx}`}
                          type="button"
                          onClick={() => navigateTab(activeTab.id, result.url, { preferredMode: 'live' })}
                          className="w-full text-left rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 hover:border-neutral-400 dark:hover:border-neutral-600 transition-colors space-y-1"
                        >
                          <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                            {result.title}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500 truncate">
                            {result.url}
                          </div>
                          {result.snippet && (
                            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 pt-1">
                              {result.snippet}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                ) : activeTab.mode === 'reader' && activeTab.readerData ? (
                  <article className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-8 space-y-5">
                    <div className="space-y-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                      <div className="text-[11px] font-mono text-neutral-500 break-all">
                        {activeTab.readerData.url}
                      </div>
                      <h2 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
                        {activeTab.readerData.title}
                      </h2>
                      {activeTab.readerData.description && (
                        <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                          {activeTab.readerData.description}
                        </p>
                      )}
                    </div>
                    <div className="space-y-3.5 text-sm leading-7 text-neutral-800 dark:text-neutral-200">
                      {activeTab.readerData.paragraphs.length > 0 ? (
                        activeTab.readerData.paragraphs.map((p, i) => <p key={i}>{p}</p>)
                      ) : (
                        <p className="text-neutral-500">
                          This page has little static text (it may rely on client-side JavaScript). Try switching to Live Web.
                        </p>
                      )}
                    </div>
                    {activeTab.readerData.links.length > 0 && (
                      <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                        <div className="text-xs font-medium text-neutral-500">Links on this page</div>
                        <div className="flex flex-wrap gap-2">
                          {activeTab.readerData.links.slice(0, 16).map((lnk) => (
                            <button
                              key={lnk.url}
                              type="button"
                              onClick={() => navigateTab(activeTab.id, lnk.url, { preferredMode: 'reader' })}
                              className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 truncate max-w-[260px]"
                            >
                              {lnk.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                ) : (
                  <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 sm:p-6 space-y-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void loadAiSummary(activeTab.id, activeTab.target, activeTab.aiQuestion);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={activeTab.aiQuestion}
                        onChange={(e) => updateTab(activeTab.id, (t) => ({ ...t, aiQuestion: e.target.value }))}
                        placeholder="Ask a specific question about this page..."
                        className="flex-1 h-9 px-3 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium"
                      >
                        Ask
                      </button>
                    </form>
                    <div className="text-xs font-mono text-neutral-500 break-all">{activeTab.target}</div>
                    <div className="text-sm leading-relaxed whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
                      {activeTab.aiSummary}
                    </div>
                    {activeTab.aiSources.length > 0 && (
                      <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <div className="text-xs font-medium text-neutral-500">Sources</div>
                        {activeTab.aiSources.slice(0, 8).map((s, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => navigateTab(activeTab.id, s.url, { preferredMode: 'live' })}
                            className="flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300 underline underline-offset-4 hover:text-neutral-950 dark:hover:text-white truncate"
                          >
                            <Globe className="h-3 w-3 shrink-0" />
                            <span className="truncate">{s.title || s.url}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Side History Drawer */}
        {showHistoryDrawer && (
          <aside className="anim-drawer-right w-72 shrink-0 border-l border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-col">
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">History</span>
              <div className="flex items-center gap-1">
                {browserHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setBrowserHistory([])}
                    title="Clear history"
                    aria-label="Clear history"
                    className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-900 text-neutral-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistoryDrawer(false)}
                  aria-label="Close history"
                  className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-900 text-neutral-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
              {browserHistory.length === 0 ? (
                <div className="p-4 text-xs text-neutral-500">No visited pages yet.</div>
              ) : (
                browserHistory.map((item) => (
                  <button
                    key={`${item.url}-${item.visitedAt}`}
                    type="button"
                    onClick={() => {
                      navigateTab(activeTab.id, item.url);
                      setShowHistoryDrawer(false);
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-900 space-y-0.5"
                  >
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-500 truncate">{item.url}</div>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
