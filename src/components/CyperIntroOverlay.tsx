import { useEffect } from 'react';

interface CyperIntroOverlayProps {
  onDone: () => void;
}

export function CyperIntroOverlay({ onDone }: CyperIntroOverlayProps) {
  useEffect(() => {
    const id = window.setTimeout(onDone, 3600);
    return () => window.clearTimeout(id);
  }, [onDone]);

  return (
    <button
      type="button"
      onClick={onDone}
      aria-label="Close Cyper intro"
      className="cyper-overlay fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none border-0 p-0"
    >
      {/* SVG liquid goo filter for smooth crimson dripping trails */}
      <svg className="absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id="cyper-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -8"
              result="goo"
            />
            <feBlend in="SourceGraphic" in2="goo" />
          </filter>
        </defs>
      </svg>

      {/* Top crimson bar bleeding down softly */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-red-950/90 via-red-900/35 to-transparent" />

      <div className="relative flex flex-col items-center px-6">
        <span className="cyper-wordmark text-6xl sm:text-8xl md:text-9xl tracking-[0.16em] leading-none">
          cyper
        </span>

        {/* Dripping liquid crimson trails directly under letters */}
        <div className="cyper-goo relative -mt-2 h-64 w-full min-w-[260px] sm:min-w-[420px] md:min-w-[540px] pointer-events-none">
          <span className="cyper-drip cyper-d1" />
          <span className="cyper-drip cyper-d2" />
          <span className="cyper-drip cyper-d3" />
          <span className="cyper-drip cyper-d4" />
          <span className="cyper-drip cyper-d5" />
          <span className="cyper-drip cyper-d6" />
          <span className="cyper-drip cyper-d7" />
          <span className="cyper-drip cyper-d8" />

          <span className="cyper-droplet cyper-drop-1" />
          <span className="cyper-droplet cyper-drop-2" />
          <span className="cyper-droplet cyper-drop-3" />
          <span className="cyper-droplet cyper-drop-4" />
        </div>
      </div>

      <span className="pointer-events-none absolute bottom-8 text-[11px] font-mono uppercase tracking-[0.3em] text-red-300/60">
        Cyper theme active · Tap to continue
      </span>
    </button>
  );
}
