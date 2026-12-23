import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Film,
  Loader2,
  PanelLeft,
  Play,
  Plus,
  RotateCw,
  SplitSquareHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { EditorFile, EditorTab } from '../types';

interface CodeEditorPanelProps {
  tabs: EditorTab[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: (kind: 'code' | 'video') => void;
  onSelectFile: (tabId: string, fileName: string) => void;
  onUpdateFile: (tabId: string, fileName: string, content: string) => void;
  onAddFile: (tabId: string, fileName: string) => void;
  onUpdateAspectRatio: (tabId: string, ratio: '16:9' | '9:16' | '1:1') => void;
  onQuickBuildPrompt: (prompt: string) => void;
  onReturnToChat: () => void;
}

type LayoutMode = 'split' | 'code' | 'preview';

function buildPreviewHtml(files: EditorFile[]): string {
  const htmlFile =
    files.find((f) => f.name.toLowerCase().endsWith('.html')) ??
    files.find((f) => f.language.toLowerCase() === 'html');
  const cssFiles = files.filter(
    (f) => f.name.toLowerCase().endsWith('.css') || f.language.toLowerCase() === 'css'
  );
  const jsFiles = files.filter(
    (f) =>
      /\.(js|mjs)$/i.test(f.name) ||
      f.language.toLowerCase() === 'javascript' ||
      f.language.toLowerCase() === 'js'
  );

  const combinedCss = cssFiles.map((f) => `/* ${f.name} */\n${f.content}`).join('\n\n');
  const combinedJs = jsFiles
    .map((f) => `// ${f.name}\n${f.content.replace(/<\/script>/gi, '<\\/script>')}`)
    .join('\n\n');

  if (!htmlFile) {
    if (!combinedCss && !combinedJs) {
      return `<!DOCTYPE html><html><body style="font-family:system-ui;background:#0a0a0a;color:#a3a3a3;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px"><div>No previewable HTML file yet. Ask the agent to build an app, game, or video.</div></body></html>`;
    }
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${combinedCss}</style></head><body><script>${combinedJs}</script></body></html>`;
  }

  let doc = htmlFile.content;
  // Strip local stylesheet links that are inlined
  for (const cssFile of cssFiles) {
    const escaped = cssFile.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    doc = doc.replace(new RegExp(`<link[^>]*href=["']\\.?/?${escaped}["'][^>]*>`, 'gi'), '');
  }
  // Strip local script tags that are inlined
  for (const jsFile of jsFiles) {
    const escaped = jsFile.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    doc = doc.replace(
      new RegExp(`<script[^>]*src=["']\\.?/?${escaped}["'][^>]*>\\s*</script>`, 'gi'),
      ''
    );
  }

  if (combinedCss) {
    const styleTag = `<style>\n${combinedCss}\n</style>`;
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${styleTag}\n</head>`);
    } else {
      doc = `${styleTag}\n${doc}`;
    }
  }

  if (combinedJs) {
    const scriptTag = `<script>\n${combinedJs}\n</script>`;
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      doc = `${doc}\n${scriptTag}`;
    }
  }

  return doc;
}

function guessFileIconColor(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.html')) return 'text-orange-500';
  if (lower.endsWith('.css')) return 'text-sky-500';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'text-amber-500';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'text-blue-500';
  if (lower.endsWith('.json')) return 'text-emerald-500';
  return 'text-neutral-500';
}

const STARTERS = [
  {
    kind: 'code' as const,
    title: 'Neon Snake Game',
    desc: 'Classic arcade snake with score, speed levels & keyboard controls',
    prompt: 'Build a sleek Snake game with score tracking, high score, smooth controls, and restart button',
  },
  {
    kind: 'code' as const,
    title: 'Expense Tracker App',
    desc: 'Clean dashboard to add expenses, filter categories & view totals',
    prompt: 'Build a clean personal expense tracker web app with categories, balance summary, and charts',
  },
  {
    kind: 'video' as const,
    title: 'Product Launch Video',
    desc: 'Animated 60fps canvas promo with kinetic titles & scrubber controls',
    prompt: 'Make an animated product launch promo video for a futuristic AI workspace app',
  },
  {
    kind: 'video' as const,
    title: 'TikTok / Reels Intro',
    desc: 'Vertical 9:16 motion-graphics reel with bold captions & transitions',
    prompt: 'Make a 9:16 vertical motion graphics intro video about coding faster with AI',
  },
];

export function CodeEditorPanel({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onSelectFile,
  onUpdateFile,
  onAddFile,
  onUpdateAspectRatio,
  onQuickBuildPrompt,
  onReturnToChat,
}: CodeEditorPanelProps) {
  const [layout, setLayout] = useState<LayoutMode>('split');
  const [showFiles, setShowFiles] = useState(true);
  const [previewKey, setPreviewKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineGutterRef = useRef<HTMLDivElement | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  const activeFileObj = useMemo(() => {
    if (!activeTab) return null;
    return (
      activeTab.files.find((f) => f.name === activeTab.activeFile) ?? activeTab.files[0] ?? null
    );
  }, [activeTab]);

  // Auto-scroll editor while agent is actively typing
  useEffect(() => {
    if (activeTab?.status === 'writing' && textareaRef.current) {
      const el = textareaRef.current;
      el.scrollTop = el.scrollHeight;
      if (lineGutterRef.current) {
        lineGutterRef.current.scrollTop = el.scrollTop;
      }
    }
  }, [activeTab?.status, activeFileObj?.content]);

  // Build srcDoc once ready or manually refreshed (avoid hammering iframe mid-type)
  const previewSrcDoc = useMemo(() => {
    if (!activeTab) return '';
    if (activeTab.status === 'writing' || activeTab.status === 'planning') {
      const label =
        activeTab.kind === 'video'
          ? 'Writing animated video code...'
          : 'Writing live code...';
      return `<!DOCTYPE html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#e5e5e5;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px"><div><div style="font-size:13px;font-weight:600;color:#a3e635;margin-bottom:8px">${label}</div><div style="font-size:12px;color:#a3a3a3">${activeTab.currentAction.replace(/[<>]/g, '')}</div></div></body></html>`;
    }
    return buildPreviewHtml(activeTab.files);
  }, [activeTab, activeTab?.status, activeTab?.files, activeTab?.kind, activeTab?.currentAction, previewKey]);

  const lineCount = useMemo(() => {
    if (!activeFileObj?.content) return 1;
    return activeFileObj.content.split('\n').length;
  }, [activeFileObj?.content]);

  const handleCopy = async () => {
    if (!activeFileObj) return;
    try {
      await navigator.clipboard.writeText(activeFileObj.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadBundle = () => {
    if (!activeTab) return;
    const html = buildPreviewHtml(activeTab.files);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = activeTab.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'openagent-build';
    a.href = url;
    a.download = `${safeTitle}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAddFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    const clean = newFileName.trim().replace(/[^a-zA-Z0-9._-]/g, '');
    if (!clean) return;
    onAddFile(activeTab.id, clean);
    setNewFileName('');
    setAddingFile(false);
  };

  const aspectClass =
    activeTab?.kind === 'video'
      ? activeTab.aspectRatio === '9:16'
        ? 'w-full max-w-[360px] aspect-[9/16]'
        : activeTab.aspectRatio === '1:1'
          ? 'w-full max-w-[520px] aspect-square'
          : 'w-full max-w-[820px] aspect-video'
      : 'w-full h-full';

  return (
    <div className="flex h-full flex-col bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      {/* Tab strip */}
      <div className="flex items-end gap-1 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100/80 dark:bg-neutral-900/70 px-2 pt-2 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={onReturnToChat}
          className="mb-1 mr-1 inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/80 dark:hover:bg-neutral-800 hover:text-neutral-950 dark:hover:text-white shrink-0"
          title="Back to Agent Chat"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Chat</span>
        </button>

        {tabs.map((tab) => {
          const active = tab.id === activeTab?.id;
          const busy = tab.status === 'planning' || tab.status === 'writing';
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelectTab(tab.id);
              }}
              className={`anim-tab-pop group flex items-center gap-2 max-w-[220px] min-w-[126px] h-8 px-3 rounded-t-lg text-xs cursor-pointer border-t border-x shrink-0 ${
                active
                  ? 'bg-white dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white font-medium'
                  : 'bg-transparent border-transparent text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60'
              }`}
            >
              {busy ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-lime-600 dark:text-lime-400" />
              ) : tab.kind === 'video' ? (
                <Film className="h-3 w-3 shrink-0 text-neutral-600 dark:text-neutral-300" />
              ) : (
                <Code2 className="h-3 w-3 shrink-0 text-neutral-600 dark:text-neutral-300" />
              )}
              <span className="truncate flex-1">{tab.title}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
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
          onClick={() => onNewTab('code')}
          aria-label="New code tab"
          title="New blank code tab"
          className="mb-1 h-7 w-7 shrink-0 rounded-lg flex items-center justify-center text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Empty state */}
      {!activeTab ? (
        <div className="flex-1 overflow-y-auto p-6 sm:p-10">
          <div className="mx-auto max-w-3xl space-y-8 py-6">
            <div className="text-center space-y-2.5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-sm">
                <Code2 className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Live Code & Video Studio</h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                Ask the agent to build any app, game, or animated video. It will plan with you, ask quick questions, then open a tab here and write the code live.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTERS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onQuickBuildPrompt(item.prompt)}
                  className="anim-card-hover rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 text-left hover:border-neutral-400 dark:hover:border-neutral-600 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {item.kind === 'video' ? (
                      <Film className="h-3.5 w-3.5" />
                    ) : (
                      <Code2 className="h-3.5 w-3.5" />
                    )}
                    <span>{item.kind === 'video' ? 'Video + Code' : 'App / Game'}</span>
                  </div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    {item.title}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    {item.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowFiles((s) => !s)}
                title="Toggle file explorer"
                className={`h-7 w-7 rounded-lg inline-flex items-center justify-center border text-neutral-600 dark:text-neutral-300 ${
                  showFiles
                    ? 'border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900'
                    : 'border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5" />
              </button>

              <div className="inline-flex items-center gap-1.5 text-xs min-w-0">
                {activeTab.status === 'writing' || activeTab.status === 'planning' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-lime-600 dark:text-lime-400 shrink-0" />
                    <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                      {activeTab.currentAction}
                    </span>
                  </>
                ) : activeTab.status === 'error' ? (
                  <span className="truncate text-red-600 dark:text-red-400 font-medium">
                    {activeTab.error || 'Build failed'}
                  </span>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-lime-400 shrink-0" />
                    <span className="truncate text-neutral-600 dark:text-neutral-400">
                      {activeTab.currentAction || 'Ready'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {activeTab.kind === 'video' && (
                <div className="hidden sm:inline-flex items-center rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 text-[11px]">
                  {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onUpdateAspectRatio(activeTab.id, ratio)}
                      className={`rounded-md px-2 py-0.5 font-mono ${
                        (activeTab.aspectRatio ?? '16:9') === ratio
                          ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                          : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex items-center rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setLayout('code')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                    layout === 'code'
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-medium'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('split')}
                  className={`hidden md:inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                    layout === 'split'
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-medium'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <SplitSquareHorizontal className="h-3.5 w-3.5" />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('preview')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                    layout === 'preview'
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-medium'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {activeTab.kind === 'video' ? (
                    <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {activeTab.kind === 'video' ? 'Video' : 'Preview'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopy}
                disabled={!activeFileObj}
                title="Copy current file"
                className="h-7 px-2 rounded-lg inline-flex items-center gap-1 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-40"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span className="hidden lg:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewKey((k) => k + 1)}
                title="Reload preview"
                className="h-7 w-7 rounded-lg inline-flex items-center justify-center border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleDownloadBundle}
                disabled={activeTab.files.length === 0}
                title="Download runnable HTML file"
                className="h-7 px-2 rounded-lg inline-flex items-center gap-1 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Export</span>
              </button>
            </div>
          </div>

          {/* Main IDE body */}
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* File Explorer */}
            {showFiles && (
              <aside className="hidden sm:flex w-48 shrink-0 flex-col border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40">
                <div className="flex items-center justify-between px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  <span>Files</span>
                  <button
                    type="button"
                    onClick={() => setAddingFile((v) => !v)}
                    title="Add file"
                    className="h-5 w-5 rounded inline-flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {addingFile && (
                  <form onSubmit={handleAddFileSubmit} className="px-2 pb-2">
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder="script.js"
                      autoFocus
                      className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-neutral-900 dark:focus:ring-white"
                    />
                  </form>
                )}

                <div className="flex-1 overflow-y-auto px-1.5 space-y-0.5">
                  {activeTab.files.length === 0 ? (
                    <div className="px-2 py-3 text-[11px] text-neutral-400">
                      Waiting for files...
                    </div>
                  ) : (
                    activeTab.files.map((file) => {
                      const isActive = file.name === activeFileObj?.name;
                      const isWritingThis = activeTab.status === 'writing' && isActive;
                      return (
                        <button
                          key={file.name}
                          type="button"
                          onClick={() => onSelectFile(activeTab.id, file.name)}
                          className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-mono ${
                            isActive
                              ? 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-950 dark:text-white font-medium'
                              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/50'
                          }`}
                        >
                          <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${guessFileIconColor(file.name)}`} />
                          <span className="truncate flex-1">{file.name}</span>
                          {isWritingThis && (
                            <span className="h-1.5 w-1.5 rounded-full bg-lime-500 anim-live-pulse shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>
            )}

            {/* Editor Pane */}
            {layout !== 'preview' && (
              <div
                className={`flex flex-col min-w-0 min-h-0 bg-neutral-950 text-neutral-100 ${
                  layout === 'split'
                    ? 'flex-1 border-r border-neutral-200 dark:border-neutral-800'
                    : 'flex-1'
                }`}
              >
                {/* Mobile file pills */}
                <div className="sm:hidden flex items-center gap-1 overflow-x-auto border-b border-neutral-800 px-2 py-1.5 bg-neutral-900">
                  {activeTab.files.map((file) => (
                    <button
                      key={file.name}
                      type="button"
                      onClick={() => onSelectFile(activeTab.id, file.name)}
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-mono ${
                        file.name === activeFileObj?.name
                          ? 'bg-white text-neutral-950 font-medium'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      {file.name}
                    </button>
                  ))}
                </div>

                {/* Code area */}
                <div className="flex flex-1 min-h-0 overflow-hidden relative">
                  <div
                    ref={lineGutterRef}
                    aria-hidden="true"
                    className="select-none overflow-hidden py-3 pl-3 pr-2 text-right font-mono text-[12px] leading-6 text-neutral-600 bg-neutral-950 border-r border-neutral-800/80 min-w-[44px]"
                  >
                    {Array.from({ length: lineCount }).map((_, idx) => (
                      <div key={idx}>{idx + 1}</div>
                    ))}
                  </div>
                  <textarea
                    ref={textareaRef}
                    value={activeFileObj?.content ?? ''}
                    onChange={(e) => {
                      if (activeFileObj) {
                        onUpdateFile(activeTab.id, activeFileObj.name, e.target.value);
                      }
                    }}
                    onScroll={(e) => {
                      if (lineGutterRef.current) {
                        lineGutterRef.current.scrollTop = e.currentTarget.scrollTop;
                      }
                    }}
                    spellCheck={false}
                    readOnly={activeTab.status === 'writing'}
                    placeholder="// Code generated by OpenAgent will stream here live..."
                    className="flex-1 min-w-0 resize-none bg-neutral-950 py-3 px-4 font-mono text-[12.5px] leading-6 text-neutral-100 placeholder:text-neutral-600 focus:outline-none overflow-auto whitespace-pre"
                  />
                </div>
              </div>
            )}

            {/* Preview Pane */}
            {layout !== 'code' && (
              <div
                className={`flex flex-col min-w-0 min-h-0 ${
                  layout === 'split' ? 'hidden md:flex flex-1' : 'flex-1'
                } ${
                  activeTab.kind === 'video'
                    ? 'bg-neutral-900 items-center justify-center p-4 overflow-auto'
                    : 'bg-white'
                }`}
              >
                <div className={aspectClass}>
                  <iframe
                    key={`${activeTab.id}-${previewKey}-${activeTab.status}`}
                    title={`${activeTab.title} Preview`}
                    srcDoc={previewSrcDoc}
                    sandbox="allow-scripts allow-forms allow-modals"
                    className={`w-full h-full border-0 ${
                      activeTab.kind === 'video' ? 'rounded-xl shadow-2xl bg-neutral-950' : 'bg-white'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Status bar */}
          <div className="flex items-center justify-between gap-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 px-3 py-1.5 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="truncate font-medium text-neutral-700 dark:text-neutral-300">
                {activeFileObj?.name || 'No file'}
              </span>
              <span>{lineCount} lines</span>
              <span className="hidden sm:inline uppercase">{activeTab.kind}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  activeTab.status === 'writing' || activeTab.status === 'planning'
                    ? 'bg-lime-500 anim-live-pulse'
                    : activeTab.status === 'error'
                      ? 'bg-red-500'
                      : 'bg-emerald-500'
                }`}
              />
              <span>
                {activeTab.status === 'writing'
                  ? 'Writing live'
                  : activeTab.status === 'planning'
                    ? 'Planning'
                    : activeTab.status === 'error'
                      ? 'Error'
                      : 'Live preview ready'}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
