import { useMemo, useState } from 'react';
import {
  Box,
  Compass,
  Download,
  FileCode2,
  FolderOutput,
  Layers,
  Loader2,
  Play,
  Ruler,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProviderId } from '../types';
import {
  buildCadSvgFile,
  buildDxfFile,
  buildStlFile,
  downloadCadArtifact,
  type CadDocument,
} from '../lib/cadExport';
import { ErrorBanner } from './ErrorBanner';

interface CadPanelProps {
  provider: ProviderId;
  model: string;
  autoRoute: boolean;
  bridgeConnected: boolean;
  prompt: string;
  onPromptChange: (val: string) => void;
  onExecuteBridgeAction: (
    type: string,
    value: string,
    content?: string
  ) => Promise<{ ok: boolean; msg: string; imageDataUrl?: string }>;
  onLog: (entry: {
    label: string;
    detail: string;
    status: 'pending' | 'running' | 'done' | 'error';
    kind: 'move' | 'draw' | 'click' | 'type' | 'key' | 'wait' | 'vision' | 'edit';
  }) => void;
  onOpenProviders?: () => void;
  onReloadEnv?: () => void;
  runRef?: React.MutableRefObject<(() => void) | null>;
  targetExternalApp?: string;
}

const CAD_PRESETS = [
  '120x80mm mounting plate with 4 corner M6 holes and a 24mm center shaft hole',
  '2-room apartment floor plan 12000x8000mm with walls, doors, and windows',
  'Hexagonal mechanical flange 100mm diameter with 6 bolt holes and center bore',
  'Aluminum L-bracket 90x60mm with mounting slots and dimension labels',
];

function safeSlug(title: string): string {
  return (
    String(title || 'openagent-cad')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'openagent-cad'
  );
}

export function CadPanel({
  provider,
  model,
  autoRoute,
  bridgeConnected,
  prompt,
  onPromptChange,
  onExecuteBridgeAction,
  onLog,
  onOpenProviders,
  onReloadEnv,
  runRef,
  targetExternalApp,
}: CadPanelProps) {
  const [extrudeHeightMm, setExtrudeHeightMm] = useState(10);
  const [generating, setGenerating] = useState(false);
  const [cadDoc, setCadDoc] = useState<CadDocument | null>(null);
  const [metaModel, setMetaModel] = useState('');
  const [errorMsg, setErrorMsg] = useState<unknown>('');
  const [zoom, setZoom] = useState(1);
  const [savingPc, setSavingPc] = useState(false);

  const svgContent = useMemo(() => (cadDoc ? buildCadSvgFile(cadDoc) : ''), [cadDoc]);
  const svgDataUrl = useMemo(() => {
    if (!svgContent) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgContent)}`;
  }, [svgContent]);

  const layerSummary = useMemo(() => {
    if (!cadDoc) return [];
    const counts = new Map<string, number>();
    for (const e of cadDoc.entities) {
      const k = e.layer || 'OUTLINE';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [cadDoc]);

  const handleGenerate = async (overridePrompt?: string) => {
    const clean = (overridePrompt ?? prompt).trim();
    if (!clean || generating) return;
    setErrorMsg('');
    setGenerating(true);
    onLog({
      label: 'Generating CAD blueprint',
      detail: clean.slice(0, 64),
      status: 'running',
      kind: 'draw',
    });
    try {
      const res = await fetch('/api/agent/cad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          extrudeHeightMm: Math.max(1, Math.min(500, extrudeHeightMm || 10)),
          provider,
          model,
          autoRoute,
        }),
      });
      const rawText = await res.text();
      let data: Partial<CadDocument> & {
        cad?: CadDocument;
        usedModel?: string;
        usedProvider?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.ok
            ? 'Server returned invalid CAD response.'
            : `Server error (${res.status}): ${rawText.slice(0, 140)}`
        );
      }
      const doc: CadDocument | null = data.cad
        ? data.cad
        : Array.isArray(data.entities) && data.entities.length > 0
        ? {
            title: String(data.title || 'CAD Blueprint'),
            summary: String(data.summary || ''),
            units: 'mm',
            widthMm: Number(data.widthMm) || 100,
            heightMm: Number(data.heightMm) || 100,
            extrudeHeightMm: Number(data.extrudeHeightMm) || extrudeHeightMm || 10,
            entities: data.entities,
          }
        : null;
      if (!res.ok || !doc || doc.entities.length === 0) {
        throw new Error(data.error || `CAD generation failed (HTTP ${res.status}).`);
      }
      setCadDoc(doc);
      setMetaModel(data.usedModel ? `${data.usedProvider || provider} · ${data.usedModel}` : model);
      setZoom(1);
      onLog({
        label: `CAD ready: ${doc.title}`,
        detail: `${doc.entities.length} entities · ${doc.widthMm}×${doc.heightMm}×${doc.extrudeHeightMm} mm`,
        status: 'done',
        kind: 'draw',
      });
    } catch (err) {
      setErrorMsg(err);
      onLog({
        label: 'CAD generation failed',
        detail: err instanceof Error ? err.message : 'Unknown CAD error',
        status: 'error',
        kind: 'draw',
      });
    } finally {
      setGenerating(false);
    }
  };

  if (runRef) {
    runRef.current = () => {
      void handleGenerate();
    };
  }

  const handleDownloadDxf = () => {
    if (!cadDoc) return;
    try {
      const content = buildDxfFile(cadDoc);
      downloadCadArtifact(`${safeSlug(cadDoc.title)}.dxf`, content, 'application/dxf');
      onLog({
        label: 'Exported DXF file',
        detail: `${safeSlug(cadDoc.title)}.dxf (${Math.round(content.length / 1024) || 1} KB)`,
        status: 'done',
        kind: 'edit',
      });
    } catch (err) {
      setErrorMsg(err);
    }
  };

  const handleDownloadSvg = () => {
    if (!cadDoc || !svgContent) return;
    try {
      downloadCadArtifact(`${safeSlug(cadDoc.title)}.svg`, svgContent, 'image/svg+xml');
      onLog({
        label: 'Exported SVG blueprint',
        detail: `${safeSlug(cadDoc.title)}.svg`,
        status: 'done',
        kind: 'edit',
      });
    } catch (err) {
      setErrorMsg(err);
    }
  };

  const handleDownloadStl = () => {
    if (!cadDoc) return;
    try {
      const content = buildStlFile(cadDoc);
      downloadCadArtifact(`${safeSlug(cadDoc.title)}.stl`, content, 'model/stl');
      onLog({
        label: 'Exported 3D STL mesh',
        detail: `${safeSlug(cadDoc.title)}.stl (${Math.round(content.length / 1024) || 1} KB)`,
        status: 'done',
        kind: 'edit',
      });
    } catch (err) {
      setErrorMsg(err);
    }
  };

  const handleSaveToPc = async (openInExternal = false) => {
    if (!cadDoc || !bridgeConnected || savingPc) return;
    setSavingPc(true);
    setErrorMsg('');
    try {
      const slug = safeSlug(cadDoc.title);
      const dxfContent = buildDxfFile(cadDoc);
      const stlContent = buildStlFile(cadDoc);
      const dxfPath = `cad/${slug}.dxf`;
      const stlPath = `cad/${slug}.stl`;

      const r1 = await onExecuteBridgeAction('write_file', dxfPath, dxfContent);
      if (!r1.ok) throw new Error(r1.msg || 'Could not write DXF file to PC workspace.');
      const r2 = await onExecuteBridgeAction('write_file', stlPath, stlContent);
      if (!r2.ok) throw new Error(r2.msg || 'Could not write STL file to PC workspace.');

      if (openInExternal && targetExternalApp) {
        const lower = targetExternalApp.toLowerCase();
        const preferStl = lower.includes('blender') || lower.includes('solidworks') || lower.includes('fusion');
        const fileToOpen = preferStl ? stlPath : dxfPath;
        const r3 = await onExecuteBridgeAction('open_in_app', `${targetExternalApp}|${fileToOpen}`);
        if (!r3.ok) {
          throw new Error(r3.msg || `Saved files, but could not launch ${targetExternalApp}.`);
        }
        onLog({
          label: `Opened in ${targetExternalApp}`,
          detail: fileToOpen,
          status: 'done',
          kind: 'click',
        });
      } else {
        onLog({
          label: 'Saved CAD files to PC',
          detail: `${dxfPath} & ${stlPath}`,
          status: 'done',
          kind: 'edit',
        });
      }
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setSavingPc(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Parametric CAD Controls */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            <Compass className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Parametric CAD Generator (mm)</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span>Extrude (mm)</span>
              <input
                type="number"
                min={1}
                max={500}
                value={extrudeHeightMm}
                onChange={(e) => setExtrudeHeightMm(Math.max(1, Math.min(500, Number(e.target.value) || 10)))}
                className="w-20 h-8 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 outline-none focus:border-neutral-900 dark:focus:border-lime-400"
              />
            </label>
            <button
              type="button"
              disabled={!prompt.trim() || generating}
              onClick={() => void handleGenerate()}
              className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-lime-400 dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {generating ? 'Building...' : 'Generate CAD'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px]">
          <span className="text-neutral-400 shrink-0">Presets:</span>
          {CAD_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                onPromptChange(preset);
                void handleGenerate(preset);
              }}
              className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-2 whitespace-nowrap shrink-0"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {Boolean(errorMsg) && (
        <ErrorBanner
          error={errorMsg}
          onRetry={() => void handleGenerate()}
          onOpenProviders={onOpenProviders}
          onReloadEnv={onReloadEnv}
          onDismiss={() => setErrorMsg('')}
        />
      )}

      {/* Blueprint Preview & Exports */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-950 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300">
          <div className="flex items-center gap-2 min-w-0">
            <Ruler className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <span className="font-medium truncate">
              {cadDoc
                ? `${cadDoc.title} · ${cadDoc.widthMm}×${cadDoc.heightMm}×${cadDoc.extrudeHeightMm} mm`
                : 'Blueprint Viewport (1 mm grid)'}
            </span>
            {metaModel && (
              <span className="hidden sm:inline font-mono text-[10px] text-neutral-500">
                {metaModel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-neutral-800 hover:bg-neutral-800"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-[11px] tabular-nums w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-neutral-800 hover:bg-neutral-800"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="min-h-[340px] max-h-[460px] overflow-auto flex items-center justify-center p-4 bg-[#0b1120]">
          {svgDataUrl ? (
            <img
              src={svgDataUrl}
              alt={cadDoc?.title || 'CAD blueprint preview'}
              referrerPolicy="no-referrer"
              style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }}
              className="rounded-lg border border-slate-800 select-none"
            />
          ) : (
            <div className="text-center space-y-2 text-xs text-neutral-500 py-14">
              <Compass className="h-8 w-8 mx-auto opacity-40" />
              <p>Describe a mechanical part, bracket, flange, or floor plan to generate real DXF, SVG, and 3D STL files.</p>
            </div>
          )}
        </div>

        {/* Real File Export Actions */}
        <div className="px-4 py-3 border-t border-neutral-800 bg-neutral-900/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!cadDoc}
              onClick={handleDownloadDxf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-neutral-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download .DXF
            </button>
            <button
              type="button"
              disabled={!cadDoc}
              onClick={handleDownloadStl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-lime-400 text-neutral-950 text-xs font-semibold hover:bg-lime-300 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Box className="h-3.5 w-3.5" />
              Download .STL (3D)
            </button>
            <button
              type="button"
              disabled={!cadDoc}
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-100 text-xs font-medium hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Download .SVG
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!cadDoc || !bridgeConnected || savingPc}
              onClick={() => void handleSaveToPc(false)}
              title={bridgeConnected ? 'Save DXF and STL into ~/OpenAgent-Workspace/cad/' : 'Connect Desktop Bridge (.exe) to save directly to your PC'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-200 text-xs font-medium hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {savingPc ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOutput className="h-3.5 w-3.5" />}
              {bridgeConnected ? 'Save to PC' : 'PC Bridge Offline'}
            </button>
            {targetExternalApp && (
              <button
                type="button"
                disabled={!cadDoc || !bridgeConnected || savingPc}
                onClick={() => void handleSaveToPc(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-neutral-950 text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3 fill-current" />
                Open in {targetExternalApp}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Specs & Entity Inspector */}
      {cadDoc && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Layers className="h-3.5 w-3.5 text-neutral-500" />
              <span>Summary &amp; Layers</span>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {cadDoc.summary}
            </p>
            <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
              {layerSummary.map(([layer, count]) => (
                <span key={layer}>
                  {layer}: {count}
                </span>
              ))}
            </div>
          </div>

          <div className="md:col-span-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs font-semibold">
              <span>Geometry Entities</span>
              <span className="font-mono text-[11px] font-normal tabular-nums text-neutral-500">
                {cadDoc.entities.length} objects
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70">
              {cadDoc.entities.map((e, i) => (
                <div
                  key={e.id || i}
                  className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase text-sky-600 dark:text-sky-400 w-16 shrink-0">
                      {e.type}
                    </span>
                    <span className="truncate text-neutral-800 dark:text-neutral-200">
                      {e.label || e.text || e.layer}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-neutral-500 shrink-0">
                    {e.type === 'rect'
                      ? `${e.w ?? 0}×${e.h ?? 0}`
                      : e.type === 'circle'
                      ? `r=${e.r ?? 0}`
                      : e.type === 'line' || e.type === 'dimension'
                      ? `(${e.x1 ?? 0},${e.y1 ?? 0})→(${e.x2 ?? 0},${e.y2 ?? 0})`
                      : e.type === 'polygon' || e.type === 'polyline'
                      ? `${e.points?.length ?? 0} pts`
                      : 'mm'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
