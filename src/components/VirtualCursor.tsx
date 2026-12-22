import { Keyboard, MousePointer2, Square } from 'lucide-react';

interface VirtualCursorProps {
  visible: boolean;
  xPercent: number;
  yPercent: number;
  label?: string;
  clicking?: boolean;
  skydiveActive?: boolean;
  liveText?: string;
  onStop?: () => void;
}

export function VirtualCursor({
  visible,
  xPercent,
  yPercent,
  label,
  clicking,
  skydiveActive = false,
  liveText,
  onStop,
}: VirtualCursorProps) {
  return (
    <>
      {visible && (
        <div
          className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="absolute transition-transform duration-300 ease-out will-change-transform"
            style={{
              transform: `translate(${xPercent}vw, ${yPercent}vh)`,
            }}
          >
            <div className={`relative transition-transform duration-150 ${clicking ? 'scale-90' : 'scale-100'}`}>
              {clicking && (
                <span className="anim-skydive-ripple absolute -left-3 -top-3 h-10 w-10 rounded-full border-2 border-neutral-900 dark:border-lime-400" />
              )}
              {skydiveActive && (
                <span className="absolute -left-2 -top-2 h-8 w-8 rounded-full bg-lime-400/20 blur-sm" />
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
                    skydiveActive
                      ? 'fill-lime-400 stroke-neutral-950'
                      : 'fill-neutral-900 stroke-white dark:fill-white dark:stroke-neutral-950'
                  }
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
              {label && (
                <div className="anim-hud-pop ms-5 -mt-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md dark:bg-neutral-100 dark:text-neutral-950">
                  {liveText ? (
                    <Keyboard className="h-3 w-3 shrink-0" />
                  ) : (
                    <MousePointer2 className="h-3 w-3 shrink-0" />
                  )}
                  <span className="max-w-[200px] truncate">{label}</span>
                </div>
              )}
              {liveText && (
                <div className="anim-hud-pop ms-5 mt-1.5 max-w-[240px] truncate rounded-lg border border-neutral-700 bg-neutral-950/95 px-2.5 py-1 font-mono text-[11px] text-lime-300 shadow-lg">
                  {liveText}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {skydiveActive && (
        <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 anim-hud-pop">
          <div className="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-950/95 px-4 py-2 text-xs text-white shadow-2xl backdrop-blur-md">
            <MousePointer2 className="h-3.5 w-3.5 text-lime-400 shrink-0" />
            <span className="whitespace-nowrap font-medium">
              Skydive active — driving keyboard &amp; mouse
            </span>
            <span className="text-neutral-500 hidden sm:inline">Esc to stop</span>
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
