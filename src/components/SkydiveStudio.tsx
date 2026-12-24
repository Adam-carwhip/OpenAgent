import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Film,
  Focus,
  Keyboard,
  ListChecks,
  Loader2,
  Monitor,
  MousePointer2,
  Paintbrush,
  Play,
  RefreshCw,
  Square,
  Wand2,
} from 'lucide-react';
import type {
  MediaProject,
  ProviderId,
  SkydiveLogItem,
  SkydiveSpeed,
} from '../types';
import { CadPanel } from './CadPanel';
import { ErrorBanner } from './ErrorBanner';
import {
  buildFfmpegMontageScript,
  buildRemotionComposition,
  downloadTextFile,
} from '../lib/montageExport';

export interface CursorControlPayload {
  visible?: boolean;
  xPercent?: number;
  yPercent?: number;
  label?: string;
  clicking?: boolean;
  drawing?: boolean;
  liveText?: string;
  activeKeyCombo?: string;
  stepText?: string;
  pushTrail?: boolean;
  clearTrail?: boolean;
  skydiveActive?: boolean;
  skydivePaused?: boolean;
}

interface SkydiveStudioProps {
  provider: ProviderId;
  model: string;
  autoRoute: boolean;
  bridgeConnected: boolean;
  mediaProject: MediaProject;
  onExecuteBridgeAction: (
    type: string,
    value: string,
    content?: string
  ) => Promise<{ ok: boolean; msg: string; imageDataUrl?: string }>;
  onControlCursor: (patch: CursorControlPayload) => void;
  abortRef: React.MutableRefObject<boolean>;
  pauseRef: React.MutableRefObject<boolean>;
  onOpenProviders?: () => void;
  onReloadEnv?: () => void;
}

type ExternalCategory = 'video' | 'draw' | 'cad' | 'general';

interface DetectedApp {
  id: string;
  name: string;
  category: ExternalCategory;
  windowTitle: string;
  installed: boolean;
  path?: string;
}

interface PlannedAction {
  type: string;
  value: string;
  label: string;
  status?: 'pending' | 'running' | 'done' | 'error';
  result?: string;
}

const DEFAULT_APPS: DetectedApp[] = [
  // Video editing external apps
  { id: 'capcut', name: 'CapCut', category: 'video', windowTitle: 'CapCut', installed: false },
  { id: 'premiere', name: 'Premiere Pro', category: 'video', windowTitle: 'Premiere Pro', installed: false },
  { id: 'davinci', name: 'DaVinci Resolve', category: 'video', windowTitle: 'DaVinci Resolve', installed: false },
  { id: 'aftereffects', name: 'After Effects', category: 'video', windowTitle: 'After Effects', installed: false },
  { id: 'shotcut', name: 'Shotcut', category: 'video', windowTitle: 'Shotcut', installed: false },
  { id: 'obs', name: 'OBS Studio', category: 'video', windowTitle: 'OBS', installed: false },
  // Drawing & design external apps
  { id: 'mspaint', name: 'MS Paint', category: 'draw', windowTitle: 'Paint', installed: false },
  { id: 'photoshop', name: 'Photoshop', category: 'draw', windowTitle: 'Photoshop', installed: false },
  { id: 'krita', name: 'Krita', category: 'draw', windowTitle: 'Krita', installed: false },
  { id: 'illustrator', name: 'Illustrator', category: 'draw', windowTitle: 'Illustrator', installed: false },
  { id: 'gimp', name: 'GIMP', category: 'draw', windowTitle: 'GIMP', installed: false },
  { id: 'figma', name: 'Figma', category: 'draw', windowTitle: 'Figma', installed: false },
  // CAD & 3D external apps
  { id: 'autocad', name: 'AutoCAD', category: 'cad', windowTitle: 'AutoCAD', installed: false },
  { id: 'freecad', name: 'FreeCAD', category: 'cad', windowTitle: 'FreeCAD', installed: false },
  { id: 'blender', name: 'Blender', category: 'cad', windowTitle: 'Blender', installed: false },
  { id: 'librecad', name: 'LibreCAD', category: 'cad', windowTitle: 'LibreCAD', installed: false },
  { id: 'fusion360', name: 'Fusion 360', category: 'cad', windowTitle: 'Fusion', installed: false },
  { id: 'solidworks', name: 'SolidWorks', category: 'cad', windowTitle: 'SOLIDWORKS', installed: false },
  // General external PC apps
  { id: 'vscode', name: 'VS Code', category: 'general', windowTitle: 'Visual Studio Code', installed: false },
  { id: 'chrome', name: 'Chrome', category: 'general', windowTitle: 'Chrome', installed: false },
  { id: 'notepad', name: 'Notepad', category: 'general', windowTitle: 'Notepad', installed: false },
];

const CATEGORY_PRESETS: Record<ExternalCategory, string[]> = {
  video: [
    'Open CapCut, play timeline, split at the current clip, save project, and open export',
    'Focus Premiere Pro, switch to Razor tool, cut the clip, undo if needed, and open Export Media',
    'Open DaVinci Resolve, blade the timeline clip, preview playback, and open the Deliver page',
  ],
  draw: [
    'Open MS Paint and draw a sunset city skyline with sun and building silhouettes using the real mouse',
    'Open Photoshop, create a new canvas, select Brush (B), and sketch a simple robot waving',
    'Open Krita, switch to Brush tool (B), and draw mountains with a sunrise over water',
  ],
  cad: [
    '120x80mm mounting plate with 4 corner M6 holes and a 24mm center shaft hole',
    'Open AutoCAD, draw a 120x80 rectangle, zoom extents, and save the drawing',
    'Open Blender, clear default cube, add a UV sphere, enter Edit Mode, and save',
  ],
  general: [
    'Focus Chrome and search for the latest FFmpeg 4K export settings',
    'Open VS Code and create a quick test script in the workspace',
    'Open Notepad and type a clean project checklist',
  ],
};

function nowStamp(): string {
  return new Date().toLocaleTimeString([], { hour12: false });
}

async function safeReadJson<T>(res: Response): Promise<T> {
  const raw = await res.text();
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'Invalid JSON response from server.'
        : `Server error (${res.status}): ${raw.slice(0, 140)}`
    );
  }
}

export function SkydiveStudio({
  provider,
  model,
  autoRoute,
  bridgeConnected,
  mediaProject,
  onExecuteBridgeAction,
  onControlCursor,
  abortRef,
  pauseRef,
  onOpenProviders,
  onReloadEnv,
}: SkydiveStudioProps) {
  const [category, setCategory] = useState<ExternalCategory>('video');
  const [detectedApps, setDetectedApps] = useState<DetectedApp[]>(DEFAULT_APPS);
  const [openWindows, setOpenWindows] = useState<string[]>([]);
  const [selectedAppName, setSelectedAppName] = useState('CapCut');
  const [customWindowTitle, setCustomWindowTitle] = useState('');
  const [runStrategy, setRunStrategy] = useState<'vision' | 'plan'>('plan');
  const [cadSubMode, setCadSubMode] = useState<'drive' | 'file'>('file');
  const [speed, setSpeed] = useState<SkydiveSpeed>('normal');
  const [maxVisionSteps, setMaxVisionSteps] = useState(14);
  const [goal, setGoal] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<unknown>('');
  const [planTitle, setPlanTitle] = useState('');
  const [planSummary, setPlanSummary] = useState('');
  const [plannedActions, setPlannedActions] = useState<PlannedAction[]>([]);
  const [logs, setLogs] = useState<SkydiveLogItem[]>([]);
  const [lastScreenshot, setLastScreenshot] = useState('');
  const [screenSize, setScreenSize] = useState({ width: 1920, height: 1080 });
  const [refreshingPc, setRefreshingPc] = useState(false);
  const cadRunRef = useRef<(() => void) | null>(null);

  const speedFactor = useMemo(
    () => (speed === 'slow' ? 1.8 : speed === 'fast' ? 0.45 : 1),
    [speed]
  );

  const categoryApps = useMemo(
    () => detectedApps.filter((a) => a.category === category),
    [detectedApps, category]
  );

  const activeTarget = customWindowTitle.trim() || selectedAppName;

  const pushLog = useCallback((entry: Omit<SkydiveLogItem, 'id' | 'time'>): string => {
    const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setLogs((prev) => [{ ...entry, id, time: nowStamp() }, ...prev].slice(0, 120));
    return id;
  }, []);

  const patchLog = useCallback((id: string, patch: Partial<SkydiveLogItem>) => {
    setLogs((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const sleep = useCallback(
    async (ms: number) => {
      const target = Math.max(20, Math.round(ms * speedFactor));
      let elapsed = 0;
      while (elapsed < target) {
        if (abortRef.current) return;
        while (pauseRef.current && !abortRef.current) {
          await new Promise((r) => window.setTimeout(r, 80));
        }
        const step = Math.min(60, target - elapsed);
        await new Promise((r) => window.setTimeout(r, step));
        elapsed += step;
      }
    },
    [speedFactor, abortRef, pauseRef]
  );

  const refreshPcState = useCallback(async () => {
    if (!bridgeConnected) return;
    setRefreshingPc(true);
    try {
      const [appsRes, winRes, scrRes] = await Promise.allSettled([
        fetch('http://127.0.0.1:4747/apps'),
        fetch('http://127.0.0.1:4747/windows'),
        fetch('http://127.0.0.1:4747/screen'),
      ]);
      if (appsRes.status === 'fulfilled' && appsRes.value.ok) {
        const d = (await appsRes.value.json()) as { apps?: DetectedApp[] };
        if (Array.isArray(d.apps) && d.apps.length > 0) {
          setDetectedApps(d.apps);
        }
      }
      if (winRes.status === 'fulfilled' && winRes.value.ok) {
        const d = (await winRes.value.json()) as { windows?: string[] };
        if (Array.isArray(d.windows)) setOpenWindows(d.windows);
      }
      if (scrRes.status === 'fulfilled' && scrRes.value.ok) {
        const d = (await scrRes.value.json()) as { width?: number; height?: number };
        if (d.width && d.height) setScreenSize({ width: Number(d.width), height: Number(d.height) });
      }
    } catch {
      // ignore transient bridge refresh errors
    } finally {
      setRefreshingPc(false);
    }
  }, [bridgeConnected]);

  useEffect(() => {
    if (bridgeConnected) void refreshPcState();
  }, [bridgeConnected, refreshPcState]);

  const handleSelectCategory = (next: ExternalCategory) => {
    setCategory(next);
    setErrorMsg('');
    setCustomWindowTitle('');
    const first = detectedApps.find((a) => a.category === next && a.installed) || detectedApps.find((a) => a.category === next);
    if (first) setSelectedAppName(first.name);
  };

  const handleLaunchApp = async (appName: string) => {
    if (!bridgeConnected) {
      setErrorMsg('Desktop bridge is offline. Run OpenAgent Desktop (.exe) to launch external PC apps.');
      return;
    }
    setErrorMsg('');
    const id = pushLog({ label: `Launch ${appName}`, detail: 'Opening external app on PC', status: 'running', kind: 'click' });
    const out = await onExecuteBridgeAction('open_app', appName);
    patchLog(id, { status: out.ok ? 'done' : 'error', detail: out.msg });
    if (!out.ok) setErrorMsg(out.msg || `Could not launch ${appName}.`);
    else {
      window.setTimeout(() => void refreshPcState(), 1200);
    }
  };

  const handleFocusApp = async (windowTitle: string) => {
    if (!bridgeConnected) {
      setErrorMsg('Desktop bridge is offline. Run OpenAgent Desktop (.exe) to focus external windows.');
      return;
    }
    setErrorMsg('');
    const id = pushLog({ label: `Focus ${windowTitle}`, detail: 'Bringing window to front & maximizing', status: 'running', kind: 'click' });
    const out = await onExecuteBridgeAction('focus_window', windowTitle);
    patchLog(id, { status: out.ok ? 'done' : 'error', detail: out.msg });
    if (!out.ok) setErrorMsg(out.msg || `Window "${windowTitle}" is not open yet.`);
  };

  const handleCaptureScreen = async () => {
    if (!bridgeConnected) {
      setErrorMsg('Desktop bridge is offline. Run OpenAgent Desktop (.exe) to capture your PC screen.');
      return;
    }
    const id = pushLog({ label: 'Capture PC screen', detail: `${screenSize.width}×${screenSize.height}`, status: 'running', kind: 'vision' });
    const shot = await onExecuteBridgeAction('screenshot', 'screen');
    if (shot.ok && shot.imageDataUrl) {
      setLastScreenshot(shot.imageDataUrl);
      patchLog(id, { status: 'done', detail: 'Captured live frame' });
    } else {
      patchLog(id, { status: 'error', detail: shot.msg });
      setErrorMsg(shot.msg || 'Could not capture desktop screen.');
    }
  };

  const executeSequenceOnPc = useCallback(
    async (actions: PlannedAction[]) => {
      for (let i = 0; i < actions.length; i++) {
        if (abortRef.current) break;
        while (pauseRef.current && !abortRef.current) {
          await new Promise((r) => window.setTimeout(r, 80));
        }
        const a = actions[i];
        setPlannedActions((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: 'running' } : item))
        );
        const logId = pushLog({
          label: a.label,
          detail: a.value,
          status: 'running',
          kind:
            a.type === 'press_key'
              ? 'key'
              : a.type === 'type_text'
              ? 'type'
              : a.type === 'draw_path'
              ? 'draw'
              : a.type === 'wait'
              ? 'wait'
              : 'click',
        });
        onControlCursor({
          skydiveActive: true,
          visible: true,
          stepText: `${i + 1} / ${actions.length}`,
          label: a.label,
          drawing: a.type === 'draw_path',
          liveText: a.type === 'type_text' ? a.value : '',
          activeKeyCombo: a.type === 'press_key' ? a.value : '',
        });

        const out = await onExecuteBridgeAction(a.type, a.value);
        setPlannedActions((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, status: out.ok ? 'done' : 'error', result: out.msg } : item
          )
        );
        patchLog(logId, { status: out.ok ? 'done' : 'error', detail: out.msg });
        await sleep(a.type === 'wait' ? 80 : 260);
      }
    },
    [abortRef, pauseRef, pushLog, patchLog, onControlCursor, onExecuteBridgeAction, sleep]
  );

  const runDirectPlan = useCallback(
    async (promptText: string) => {
      const logPlanId = pushLog({
        label: `Planning ${activeTarget} workflow`,
        detail: `${screenSize.width}×${screenSize.height} · ${category}`,
        status: 'running',
        kind: 'vision',
      });
      const res = await fetch('/api/agent/skydive-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: promptText,
          mode: 'desktop',
          targetApp: activeTarget,
          screenWidth: screenSize.width,
          screenHeight: screenSize.height,
          provider,
          model,
          autoRoute,
        }),
      });
      const data = await safeReadJson<{
        title?: string;
        summary?: string;
        osActions?: PlannedAction[];
        usedProvider?: string;
        usedModel?: string;
        error?: string;
      }>(res);
      if (!res.ok || !Array.isArray(data.osActions) || data.osActions.length === 0) {
        patchLog(logPlanId, { status: 'error', detail: data.error || 'No actions returned' });
        throw new Error(data.error || `Could not build action plan for ${activeTarget}.`);
      }

      const queue: PlannedAction[] = data.osActions.map((a) => ({
        type: a.type,
        value: a.value,
        label: a.label,
        status: 'pending',
      }));
      setPlanTitle(data.title || `${activeTarget} Plan`);
      setPlanSummary(data.summary || `${queue.length} real actions`);
      setPlannedActions(queue);
      patchLog(logPlanId, {
        status: 'done',
        detail: `${queue.length} steps · ${data.usedModel || model}`,
      });

      if (bridgeConnected) {
        await executeSequenceOnPc(queue);
      } else {
        pushLog({
          label: 'Plan ready (connect .exe to run live)',
          detail: `${queue.length} actions planned for ${activeTarget}`,
          status: 'done',
          kind: 'edit',
        });
      }
    },
    [activeTarget, category, screenSize, provider, model, autoRoute, bridgeConnected, pushLog, patchLog, executeSequenceOnPc]
  );

  const runVisionLoop = useCallback(
    async (promptText: string) => {
      if (!bridgeConnected) {
        throw new Error(
          'Desktop bridge is offline. Switch to Direct Plan to inspect actions, or run OpenAgent Desktop (.exe) for live Vision Loop control.'
        );
      }
      const history: Array<{ type: string; label: string; result: string }> = [];
      for (let step = 0; step < maxVisionSteps; step++) {
        if (abortRef.current) break;
        while (pauseRef.current && !abortRef.current) {
          await new Promise((r) => window.setTimeout(r, 80));
        }
        onControlCursor({ stepText: `Vision ${step + 1} / ${maxVisionSteps}` });

        const shotLogId = pushLog({
          label: `Inspect ${activeTarget} (${step + 1})`,
          detail: `${screenSize.width}×${screenSize.height}`,
          status: 'running',
          kind: 'vision',
        });
        const shot = await onExecuteBridgeAction('screenshot', 'screen');
        if (!shot.ok || !shot.imageDataUrl) {
          patchLog(shotLogId, { status: 'error', detail: shot.msg });
          throw new Error(shot.msg || 'Could not capture desktop screen.');
        }
        setLastScreenshot(shot.imageDataUrl);
        patchLog(shotLogId, { status: 'done', detail: 'Analyzing screenshot' });

        const stepRes = await fetch('/api/agent/skydive-step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            goal: `[Target external app: ${activeTarget}] ${promptText}`,
            screenshotDataUrl: shot.imageDataUrl,
            screenWidth: screenSize.width,
            screenHeight: screenSize.height,
            stepIndex: step,
            history,
            provider,
            model,
            autoRoute,
          }),
        });
        const next = await safeReadJson<{
          done?: boolean;
          thought?: string;
          action?: { type: string; value: string; label: string } | null;
          error?: string;
        }>(stepRes);
        if (!stepRes.ok) throw new Error(next.error || 'Vision step failed.');

        if (next.done || !next.action) {
          pushLog({
            label: 'Task finished',
            detail: next.thought || `${activeTarget} workflow completed.`,
            status: 'done',
            kind: 'vision',
          });
          break;
        }

        const act = next.action;
        const actLogId = pushLog({
          label: act.label,
          detail: next.thought || act.value,
          status: 'running',
          kind:
            act.type === 'press_key'
              ? 'key'
              : act.type === 'type_text'
              ? 'type'
              : act.type === 'draw_path'
              ? 'draw'
              : 'click',
        });
        onControlCursor({
          label: act.label,
          drawing: act.type === 'draw_path',
          liveText: act.type === 'type_text' ? act.value : '',
          activeKeyCombo: act.type === 'press_key' ? act.value : '',
        });
        const execOut = await onExecuteBridgeAction(act.type, act.value);
        patchLog(actLogId, { status: execOut.ok ? 'done' : 'error', detail: execOut.msg });
        history.push({ type: act.type, label: act.label, result: execOut.msg });
        setPlannedActions((prev) => [
          ...prev,
          { ...act, status: execOut.ok ? 'done' : 'error', result: execOut.msg },
        ]);
        await sleep(500);
      }
    },
    [bridgeConnected, maxVisionSteps, abortRef, pauseRef, onControlCursor, pushLog, patchLog, activeTarget, screenSize, onExecuteBridgeAction, provider, model, autoRoute, sleep]
  );

  const handleRun = useCallback(async () => {
    const clean = goal.trim();
    if (!clean || running) return;
    if (category === 'cad' && cadSubMode === 'file') {
      cadRunRef.current?.();
      return;
    }
    setErrorMsg('');
    setRunning(true);
    abortRef.current = false;
    pauseRef.current = false;
    if (runStrategy === 'vision') {
      setPlannedActions([]);
      setPlanTitle(`Vision Loop · ${activeTarget}`);
      setPlanSummary('Capturing real screen frames step-by-step');
    }
    onControlCursor({
      skydiveActive: true,
      skydivePaused: false,
      visible: true,
      clearTrail: true,
      liveText: '',
      activeKeyCombo: '',
    });
    try {
      if (runStrategy === 'vision') await runVisionLoop(clean);
      else await runDirectPlan(clean);
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setRunning(false);
      onControlCursor({
        skydiveActive: false,
        skydivePaused: false,
        visible: false,
        drawing: false,
        clicking: false,
        liveText: '',
        activeKeyCombo: '',
        stepText: '',
        label: undefined,
      });
    }
  }, [goal, running, category, cadSubMode, runStrategy, activeTarget, abortRef, pauseRef, onControlCursor, runVisionLoop, runDirectPlan]);

  const handleStop = () => {
    abortRef.current = true;
    pauseRef.current = false;
    setRunning(false);
    onControlCursor({
      skydiveActive: false,
      skydivePaused: false,
      visible: false,
      drawing: false,
      clicking: false,
      activeKeyCombo: '',
      liveText: '',
      stepText: '',
    });
  };

  const handleExportFfmpeg = () => {
    try {
      const script = buildFfmpegMontageScript(mediaProject, '1080p');
      downloadTextFile(`openagent-montage-${Date.now()}.sh`, script, 'text/x-shellscript');
      pushLog({ label: 'Exported FFmpeg script', detail: `${mediaProject.clips.length} clips`, status: 'done', kind: 'edit' });
    } catch (err) {
      setErrorMsg(err);
    }
  };

  const handleExportRemotion = () => {
    try {
      const tsx = buildRemotionComposition(mediaProject);
      downloadTextFile(`OpenAgentMontage-${Date.now()}.tsx`, tsx, 'text/typescript');
      pushLog({ label: 'Exported Remotion TSX', detail: `${mediaProject.clips.length} sequences`, status: 'done', kind: 'edit' });
    } catch (err) {
      setErrorMsg(err);
    }
  };

  const handleDownloadActionScript = () => {
    if (plannedActions.length === 0) return;
    const content = JSON.stringify(
      { targetApp: activeTarget, screen: screenSize, title: planTitle, actions: plannedActions },
      null,
      2
    );
    downloadTextFile(`skydive-${activeTarget.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, content, 'application/json');
  };

  const isCadFileMode = category === 'cad' && cadSubMode === 'file';

  return (
    <div className="h-full flex flex-col bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      {/* Header */}
      <div className="shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <MousePointer2 className="h-4 w-4 text-lime-600 dark:text-lime-400" />
            <h1 className="text-sm font-semibold tracking-tight whitespace-nowrap">
              Skydive · External Apps
            </h1>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 overflow-x-auto">
            {(
              [
                { id: 'video', label: 'Video Apps', icon: Film },
                { id: 'draw', label: 'Draw Apps', icon: Paintbrush },
                { id: 'cad', label: 'CAD & 3D Apps', icon: Compass },
                { id: 'general', label: 'Any PC App', icon: Monitor },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectCategory(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {bridgeConnected ? (
            <button
              type="button"
              onClick={() => void refreshPcState()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-300/70 dark:border-emerald-800 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap"
            >
              <RefreshCw className={`h-3 w-3 ${refreshingPc ? 'animate-spin' : ''}`} />
              PC Bridge Live · {screenSize.width}×{screenSize.height}
            </button>
          ) : (
            <span className="text-[11px] text-amber-700 dark:text-amber-400 whitespace-nowrap">
              Desktop bridge offline (plan mode)
            </span>
          )}

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            {(['slow', 'normal', 'fast'] as SkydiveSpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium capitalize whitespace-nowrap transition-colors ${
                  speed === sp
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {sp}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Prompt Command Bar */}
      <div className="shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-950 px-4 sm:px-6 py-3 space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRun();
          }}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Wand2 className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={
                isCadFileMode
                  ? `Describe a part or floor plan in mm to generate & open in ${activeTarget}...`
                  : `Tell Skydive what to do externally inside ${activeTarget}...`
              }
              className="w-full h-10 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-neutral-900 dark:focus:border-lime-400"
            />
          </div>

          {!isCadFileMode && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 shrink-0">
              <button
                type="button"
                onClick={() => setRunStrategy('plan')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  runStrategy === 'plan'
                    ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                Direct Plan
              </button>
              <button
                type="button"
                onClick={() => setRunStrategy('vision')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  runStrategy === 'vision'
                    ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Vision Loop
              </button>
            </div>
          )}

          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500 whitespace-nowrap shrink-0"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!goal.trim()}
              className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-lime-400 dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {isCadFileMode
                ? `Build for ${activeTarget}`
                : bridgeConnected
                ? `Run in ${activeTarget}`
                : `Plan for ${activeTarget}`}
            </button>
          )}
        </form>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px]">
          <span className="text-neutral-400 shrink-0">Examples:</span>
          {CATEGORY_PRESETS[category].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setGoal(preset)}
              className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-2 whitespace-nowrap shrink-0"
            >
              {preset}
            </button>
          ))}
        </div>

        {!bridgeConnected && (
          <div className="rounded-lg border border-amber-300/70 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/25 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="text-amber-900 dark:text-amber-200">
              To physically open and control <strong>{activeTarget}</strong> on your PC, run <strong>OpenAgent Desktop (.exe)</strong>. Web preview still builds full action plans, DXF/STL CAD files, and FFmpeg scripts.
            </span>
            <span dir="rtl" className="text-amber-900 dark:text-amber-200 text-right shrink-0">
              للتحكم الفعلي في البرامج الخارجية شغّل نسخة الكمبيوتر <strong>OpenAgent.exe</strong>
            </span>
          </div>
        )}

        {Boolean(errorMsg) && (
          <ErrorBanner
            error={errorMsg}
            onRetry={() => void handleRun()}
            onOpenProviders={onOpenProviders}
            onReloadEnv={onReloadEnv}
            onDismiss={() => setErrorMsg('')}
          />
        )}
      </div>

      {/* Workspace Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Main Area */}
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* External App Selector Strip */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                Select External App ({category === 'video' ? 'Video Editors' : category === 'draw' ? 'Drawing & Design' : category === 'cad' ? 'CAD & 3D' : 'Desktop Apps'})
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleLaunchApp(activeTarget)}
                  disabled={!bridgeConnected}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Launch
                </button>
                <button
                  type="button"
                  onClick={() => void handleFocusApp(activeTarget)}
                  disabled={!bridgeConnected}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <Focus className="h-3.5 w-3.5" />
                  Focus &amp; Maximize
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {categoryApps.map((app) => {
                const selected = !customWindowTitle.trim() && selectedAppName === app.name;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      setCustomWindowTitle('');
                      setSelectedAppName(app.name);
                    }}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'border-neutral-900 bg-neutral-900 text-white dark:border-lime-400 dark:bg-lime-400 dark:text-neutral-950'
                        : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold truncate">{app.name}</span>
                      {bridgeConnected && app.installed && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                            selected ? 'bg-lime-400 dark:bg-neutral-950' : 'bg-emerald-500'
                          }`}
                          title="Installed on PC"
                        />
                      )}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        selected ? 'text-neutral-300 dark:text-neutral-800' : 'text-neutral-500'
                      }`}
                    >
                      {bridgeConnected ? (app.installed ? 'Detected' : 'Not found') : 'External app'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional Open Window target + CAD submode + Video CLI helpers */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-neutral-100 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {openWindows.length > 0 && (
                  <select
                    value={customWindowTitle}
                    onChange={(e) => setCustomWindowTitle(e.target.value)}
                    className="h-8 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2 text-xs outline-none max-w-[240px]"
                  >
                    <option value="">Or pick open PC window...</option>
                    {openWindows.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                )}

                {runStrategy === 'vision' && !isCadFileMode && (
                  <label className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400">
                    <span>Max vision steps</span>
                    <input
                      type="number"
                      min={2}
                      max={40}
                      value={maxVisionSteps}
                      onChange={(e) => setMaxVisionSteps(Math.max(2, Math.min(40, Number(e.target.value) || 14)))}
                      className="w-16 h-8 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2 font-mono text-xs tabular-nums outline-none"
                    />
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {category === 'cad' && (
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950">
                    <button
                      type="button"
                      onClick={() => setCadSubMode('file')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                        cadSubMode === 'file'
                          ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      DXF / STL → Open in {activeTarget}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCadSubMode('drive')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                        cadSubMode === 'drive'
                          ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                          : 'text-neutral-500'
                      }`}
                    >
                      Drive {activeTarget} Live
                    </button>
                  </div>
                )}

                {category === 'video' && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportFfmpeg}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      FFmpeg 60fps
                    </button>
                    <button
                      type="button"
                      onClick={handleExportRemotion}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      Remotion TSX
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* CAD File + Open in External CAD App */}
          {isCadFileMode ? (
            <CadPanel
              provider={provider}
              model={model}
              autoRoute={autoRoute}
              bridgeConnected={bridgeConnected}
              prompt={goal}
              onPromptChange={setGoal}
              onExecuteBridgeAction={onExecuteBridgeAction}
              onLog={(entry) => {
                pushLog(entry);
              }}
              onOpenProviders={onOpenProviders}
              onReloadEnv={onReloadEnv}
              runRef={cadRunRef}
              targetExternalApp={activeTarget}
            />
          ) : (
            /* External Action Sequence Queue */
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-2">
                    <Keyboard className="h-3.5 w-3.5 text-neutral-500" />
                    <span>{planTitle || `External Action Queue · ${activeTarget}`}</span>
                  </div>
                  {planSummary && (
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {planSummary}
                    </div>
                  )}
                </div>

                {plannedActions.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadActionScript}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <Download className="h-3 w-3" />
                      Export JSON
                    </button>
                    {bridgeConnected && !running && (
                      <button
                        type="button"
                        onClick={async () => {
                          setRunning(true);
                          abortRef.current = false;
                          pauseRef.current = false;
                          try {
                            await executeSequenceOnPc(plannedActions);
                          } finally {
                            setRunning(false);
                            onControlCursor({ skydiveActive: false, visible: false, drawing: false, activeKeyCombo: '', stepText: '' });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-neutral-900 text-white dark:bg-lime-400 dark:text-neutral-950 text-[11px] font-semibold hover:opacity-90"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Replay on PC
                      </button>
                    )}
                  </div>
                )}
              </div>

              {plannedActions.length === 0 ? (
                <div className="p-8 text-center space-y-2 text-xs text-neutral-500">
                  <Monitor className="h-7 w-7 mx-auto opacity-35" />
                  <p>
                    Pick an external app above (<strong>CapCut</strong>, <strong>Premiere Pro</strong>, <strong>MS Paint</strong>, <strong>Photoshop</strong>, <strong>AutoCAD</strong>, <strong>Blender</strong>...) and describe what you want Skydive to do.
                  </p>
                  <p className="text-[11px] text-neutral-400">
                    Skydive launches the real app, focuses &amp; maximizes its window, and drives it directly with your mouse, drawing paths, and keyboard shortcuts.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70 max-h-[380px] overflow-y-auto">
                  {plannedActions.map((act, i) => (
                    <div key={`${act.type}-${i}`} className="px-4 py-2.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="font-mono text-[10px] tabular-nums text-neutral-400 mt-0.5 w-5 shrink-0">
                          {i + 1}.
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 flex flex-wrap items-center gap-2">
                            <span>{act.label}</span>
                            <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400 uppercase">
                              {act.type}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-[540px]">
                            {act.value}
                          </div>
                          {act.result && (
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {act.result}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono uppercase shrink-0 mt-0.5 ${
                          act.status === 'done'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : act.status === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : act.status === 'running'
                            ? 'text-lime-600 dark:text-lime-400'
                            : 'text-neutral-400'
                        }`}
                      >
                        {act.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin inline" />
                        ) : (
                          act.status || 'pending'
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Side: Live External Screen + Action Log */}
        <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-col max-h-96 lg:max-h-none">
          {/* Live External Screen */}
          <div className="shrink-0 border-b border-neutral-200 dark:border-neutral-800">
            <div className="px-4 py-2.5 flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900">
              <span className="text-xs font-semibold">Live PC Screen</span>
              <button
                type="button"
                disabled={!bridgeConnected}
                onClick={() => void handleCaptureScreen()}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white disabled:opacity-40"
              >
                <Camera className="h-3.5 w-3.5" />
                Capture
              </button>
            </div>
            <div className="bg-neutral-950 h-44 flex items-center justify-center overflow-hidden">
              {lastScreenshot ? (
                <img
                  src={lastScreenshot}
                  alt="External desktop screen capture"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="px-4 text-center text-[11px] text-neutral-500">
                  {bridgeConnected
                    ? 'Click Capture or start Vision Loop to stream your external app screen.'
                    : 'Connect OpenAgent Desktop (.exe) to stream live screenshots from your PC.'}
                </div>
              )}
            </div>
          </div>

          {/* Action Log */}
          <div className="shrink-0 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <span className="text-xs font-semibold">Live Action Log</span>
            <button
              type="button"
              onClick={() => setLogs([])}
              disabled={logs.length === 0}
              className="text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-white disabled:opacity-40"
            >
              Clear
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-900">
            {logs.length === 0 ? (
              <div className="p-4 text-xs text-neutral-500 leading-relaxed">
                Every app launch, window focus, mouse move, drawing stroke, shortcut, and CAD open command will log here live.
              </div>
            ) : (
              logs.map((item) => (
                <div key={item.id} className="px-4 py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate">{item.label}</span>
                    <span
                      className={`text-[10px] font-mono uppercase shrink-0 ${
                        item.status === 'done'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.status === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : item.status === 'running'
                          ? 'text-lime-600 dark:text-lime-400'
                          : 'text-neutral-400'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {item.detail}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-neutral-400">
                    {item.time}
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
