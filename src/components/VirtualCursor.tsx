import { Keyboard, MousePointer2, Pause, Paintbrush, Play, Square } from 'lucide-react';
import type { CursorTrailPoint } from '../types';

interface VirtualCursorProps {
  visible: boolean;
  xPercent: number;
  yPercent: number;
  label?: string;
  clicking?: boolean;
  drawing?: boolean;
  skydiveActive?: boolean;
  skydivePaused?: boolean;
  liveText?: string;
  activeKeyCombo?: string;
  stepText?: string;
  trail?: CursorTrailPoint[];
  onTogglePause?: () => void;
  onStop?: () => void;
}

export function VirtualCursor({
  visible,
  xPercent,
  yPercent,
  label,
  clicking,
  drawing = false,
  skydiveActive = false,
  skydivePaused = false,
  liveText,
  activeKeyCombo,
  stepText,
  trail = [],
  onTogglePause,
  onStop,
}: VirtualCursorProps) {
  const trailPath =
    trail.length >= 2
      ? trail
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
          .join(' ')
      : '';

  const keyParts = activeKeyCombo
    ? activeKeyCombo
        .split('+')
        .map((k) => k.trim().toUpperCase())
        .filter(Boolean)
    : [];

  return (
    <>
      {visible && trailPath && (
        <svg
          className="pointer-events-none fixed inset-0 z-[55] h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={trailPath}
            fill="none"
            stroke={drawing ? '#84cc16' : 'currentColor'}
            strokeWidth={drawing ? 0.28 : 0.16}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={drawing ? undefined : '0.8 0.8'}
            className={drawing ? 'opacity-65' : 'text-neutral-900/35 dark:text-lime-400/45'}
          />
        </svg>
      )}

      {visible && (
        <div
          className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
          aria-hidden="true"
        >
          <div
            className={`absolute will-change-transform ${
              drawing
                ? 'transition-transform duration-75 ease-linear'
                : 'transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]'
            }`}
            style={{
              transform: `translate(${xPercent}vw, ${yPercent}vh)`,
            }}
          >
            <div
              className={`relative transition-transform duration-150 ${
                clicking ? 'scale-90' : drawing ? 'scale-95' : 'scale-100'
              }`}
            >
              {clicking && (
                <span className="anim-skydive-ripple absolute -left-3.5 -top-3.5 h-11 w-11 rounded-full border-2 border-lime-500 dark:border-lime-400" />
              )}
              {drawing && (
                <span className="absolute -left-2 -top-2 h-6 w-6 rounded-full border border-lime-500/80 bg-lime-400/20" />
              )}
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                className="drop-shadow-lg"
              >
                <path
                  d="M5 3L19 11L12.5 13L10 19.5L5 3Z"
                  className={
                    skydiveActive || drawing
                      ? 'fill-lime-400 stroke-neutral-950'
                      : 'fill-neutral-900 stroke-white dark:fill-white dark:stroke-neutral-950'
                  }
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
              {label && (
                <div className="anim-hud-pop ms-5 -mt-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-950 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg dark:bg-white dark:text-neutral-950">
                  {drawing ? (
                    <Paintbrush className="h-3 w-3 shrink-0 text-lime-400 dark:text-lime-600" />
                  ) : liveText || keyParts.length > 0 ? (
                    <Keyboard className="h-3 w-3 shrink-0" />
                  ) : (
                    <MousePointer2 className="h-3 w-3 shrink-0" />
                  )}
                  <span className="max-w-[210px] truncate">{label}</span>
                </div>
              )}
              {liveText && (
                <div className="anim-hud-pop ms-5 mt-1.5 max-w-[260px] truncate rounded-lg border border-neutral-800 bg-neutral-950/95 px-2.5 py-1 font-mono text-[11px] text-lime-300 shadow-lg">
                  {liveText}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Keycap Shortcut Overlay */}
      {skydiveActive && keyParts.length > 0 && (
        <div className="pointer-events-none fixed bottom-28 md:bottom-20 left-1/2 -translate-x-1/2 z-[60] anim-hud-pop">
          <div className="flex items-center gap-1.5 rounded-xl border border-neutral-800 bg-neutral-950/95 px-3 py-2 shadow-2xl backdrop-blur-md">
            {keyParts.map((k, idx) => (
              <span key={`${k}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-xs text-neutral-500">+</span>}
                <kbd className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-0.5 font-mono text-xs font-semibold text-lime-300">
                  {k}
                </kbd>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Live Floating Control Bar */}
      {skydiveActive && (
        <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-[60] anim-hud-pop">
          <div className="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-950/95 px-4 py-2 text-xs text-white shadow-2xl backdrop-blur-md">
            <MousePointer2 className="h-3.5 w-3.5 text-lime-400 shrink-0" />
            <span className="whitespace-nowrap font-medium">
              {skydivePaused ? 'Skydive paused' : 'Skydive running'}
            </span>
            {stepText && (
              <span className="font-mono text-[11px] tabular-nums text-neutral-400 whitespace-nowrap">
                {stepText}
              </span>
            )}
            <span className="text-neutral-600 hidden sm:inline">Esc to stop</span>
            {onTogglePause && (
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-neutral-100 hover:bg-neutral-800 whitespace-nowrap"
              >
                {skydivePaused ? (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3 fill-current" />
                    Pause
                  </>
                )}
              </button>
            )}
            {onStop && (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500 whitespace-nowrap"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
