import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Upload,
  Plus,
  Download,
  Loader2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { MediaClip, MediaProject } from '../types';
import { getCopy } from '../lib/i18n';
import { downloadTextFile } from '../lib/bridgeScript';

interface MediaStudioProps {
  project: MediaProject;
  isGenerating: boolean;
  onUpdateProject: (next: MediaProject) => void;
  onGeneratePlan: (prompt: string, durationSec: number) => void;
}

const FILTER_CSS: Record<MediaProject['filterPreset'], string> = {
  original: 'none',
  monochrome: 'grayscale(100%) contrast(1.06)',
  noir: 'grayscale(100%) contrast(1.38) brightness(0.92)',
  fade: 'grayscale(35%) contrast(0.9) brightness(1.05)',
};

export function MediaStudio({
  project,
  isGenerating,
  onUpdateProject,
  onGeneratePlan,
}: MediaStudioProps) {
  const t = getCopy();
  const [prompt, setPrompt] = useState('');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'video' | 'image' | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(project.clips[0]?.id ?? null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeClip =
    project.clips.find((c) => currentTime >= c.startSec && currentTime <= c.endSec) ??
    project.clips.find((c) => c.id === selectedClipId) ??
    project.clips[0];

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.1;
        if (next >= project.durationSec) {
          setPlaying(false);
          return 0;
        }
        return Number(next.toFixed(1));
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, project.durationSec]);

  useEffect(() => {
    if (videoRef.current) {
      if (playing) videoRef.current.play().catch(() => undefined);
      else videoRef.current.pause();
    }
  }, [playing]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  const handleUpload = (file: File | undefined) => {
    if (!file) return;
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    const url = URL.createObjectURL(file);
    setMediaUrl(url);
    setMediaType(file.type.startsWith('video/') ? 'video' : 'image');
    setCurrentTime(0);
    setPlaying(false);
  };

  const updateClip = (id: string, patch: Partial<MediaClip>) => {
    onUpdateProject({
      ...project,
      clips: project.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const addClip = () => {
    const lastEnd = project.clips.reduce((m, c) => Math.max(m, c.endSec), 0);
    const nextEnd = Math.min(lastEnd + 5, 180);
    const newClip: MediaClip = {
      id: `clip-${Date.now()}`,
      label: `Scene ${project.clips.length + 1}`,
      startSec: lastEnd,
      endSec: nextEnd,
      caption: 'New scene caption',
      transition: 'Soft fade',
      audioCue: 'Ambient bed',
    };
    onUpdateProject({
      ...project,
      durationSec: Math.max(project.durationSec, nextEnd),
      clips: [...project.clips, newClip],
    });
    setSelectedClipId(newClip.id);
  };

  const removeClip = (id: string) => {
    const nextClips = project.clips.filter((c) => c.id !== id);
    onUpdateProject({ ...project, clips: nextClips });
    if (selectedClipId === id) setSelectedClipId(nextClips[0]?.id ?? null);
  };

  const ratioClass =
    project.aspectRatio === '9:16'
      ? 'max-w-[280px] aspect-[9/16]'
      : project.aspectRatio === '1:1'
        ? 'max-w-[400px] aspect-square'
        : 'w-full max-w-2xl aspect-video';

  return (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              {t.media.title}
            </h1>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {project.title} · {project.durationSec}s · {project.clips.length} scenes
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="video/*,image/*"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 px-4 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              {t.media.upload}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${project.title.toLowerCase().replace(/\s+/g, '-') || 'edit-plan'}.json`,
                  JSON.stringify(project, null, 2),
                  'application/json'
                )
              }
              className="inline-flex h-10 items-center gap-2 px-4 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {t.media.exportJson}
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!prompt.trim() || isGenerating) return;
            onGeneratePlan(prompt.trim(), project.durationSec);
            setPrompt('');
          }}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t.media.aiPromptPlaceholder}
            disabled={isGenerating}
            className="flex-1 h-11 px-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
          />
          <button
            type="submit"
            disabled={isGenerating || !prompt.trim()}
            className="inline-flex h-11 items-center justify-center gap-2 px-5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {t.media.generatePlan}
          </button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-950 p-4 sm:p-6 flex flex-col items-center justify-center min-h-[280px]">
              <div
                className={`relative overflow-hidden rounded-xl bg-neutral-900 w-full flex items-center justify-center ${ratioClass}`}
              >
                {mediaUrl && mediaType === 'video' ? (
                  <video
                    ref={videoRef}
                    src={mediaUrl}
                    style={{ filter: FILTER_CSS[project.filterPreset] }}
                    className="h-full w-full object-cover"
                    muted
                    playsInline
                    loop
                  />
                ) : mediaUrl && mediaType === 'image' ? (
                  <img
                    src={mediaUrl}
                    alt={project.title}
                    style={{ filter: FILTER_CSS[project.filterPreset] }}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    style={{ filter: FILTER_CSS[project.filterPreset] }}
                    className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black text-white p-6 text-center"
                  >
                    <p className="text-xs text-neutral-400 font-mono tabular-nums mb-2">
                      {currentTime.toFixed(1)}s / {project.durationSec}s
                    </p>
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
                      {activeClip?.label || project.title}
                    </h2>
                    <p className="mt-2 text-xs text-neutral-400 max-w-sm">
                      {t.media.noMediaHint}
                    </p>
                  </div>
                )}

                {activeClip?.caption && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-4 text-center">
                    <span className="text-sm sm:text-base font-medium text-white drop-shadow">
                      {activeClip.caption}
                    </span>
                  </div>
                )}
              </div>

              <div className="w-full max-w-2xl mt-4 flex items-center gap-3 text-white">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-neutral-950 hover:opacity-90"
                  aria-label={playing ? t.media.pause : t.media.play}
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={project.durationSec}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setCurrentTime(val);
                    if (videoRef.current) videoRef.current.currentTime = val;
                  }}
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono tabular-nums text-neutral-300 w-20 text-right">
                  {currentTime.toFixed(1)}s / {project.durationSec}s
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  {project.title}
                </span>
                <button
                  type="button"
                  onClick={addClip}
                  className="inline-flex items-center gap-1 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:opacity-75"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.media.addClip}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {project.clips.map((clip) => {
                  const selected = selectedClipId === clip.id;
                  const widthPx = Math.max(120, (clip.endSec - clip.startSec) * 20);
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => {
                        setSelectedClipId(clip.id);
                        setCurrentTime(clip.startSec);
                      }}
                      style={{ minWidth: `${widthPx}px` }}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-neutral-900 border-neutral-900 text-white dark:bg-white dark:border-white dark:text-neutral-950'
                          : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      <div className="text-xs font-medium truncate">{clip.label}</div>
                      <div className="mt-1 text-[11px] font-mono tabular-nums opacity-70">
                        {clip.startSec}s - {clip.endSec}s
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                {t.media.filter}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['original', 'monochrome', 'noir', 'fade'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateProject({ ...project, filterPreset: preset })}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                      project.filterPreset === preset
                        ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    {t.media.filters[preset]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                {t.media.aspect}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onUpdateProject({ ...project, aspectRatio: ratio })}
                    className={`py-2 rounded-lg text-xs font-mono border transition-colors ${
                      project.aspectRatio === ratio
                        ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {activeClip && (
              <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {activeClip.label}
                  </span>
                  {project.clips.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeClip(activeClip.id)}
                      className="text-neutral-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      aria-label="Remove clip"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.media.caption}
                  </label>
                  <input
                    type="text"
                    value={activeClip.caption}
                    onChange={(e) => updateClip(activeClip.id, { caption: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.media.transition}
                  </label>
                  <input
                    type="text"
                    value={activeClip.transition}
                    onChange={(e) => updateClip(activeClip.id, { transition: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.media.audioCue}
                  </label>
                  <input
                    type="text"
                    value={activeClip.audioCue}
                    onChange={(e) => updateClip(activeClip.id, { audioCue: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
