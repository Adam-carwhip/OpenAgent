import { useEffect, useState } from 'react';
import { Code2, Globe, Terminal } from 'lucide-react';

interface StartupSplashProps {
  onDone: () => void;
}

const BOOT_PHASES = [
  { threshold: 0, label: 'Initializing workspace' },
  { threshold: 34, label: 'Preparing editor & browser tabs' },
  { threshold: 68, label: 'Connecting studio modules' },
  { threshold: 96, label: 'Your dream is real here' },
];

export function StartupSplash({ onDone }: StartupSplashProps) {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onDone();
      return;
    }

    const start = performance.now();
    const duration = 2350;
    let rafId = 0;
    let doneTimer: number | undefined;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Smooth ease-out cubic so it launches briskly and lands gently
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(Math.round(eased * 100));

      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        doneTimer = window.setTimeout(() => {
          setExiting(true);
          window.setTimeout(onDone, 420);
        }, 180);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        setExiting(true);
        window.setTimeout(onDone, 260);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (doneTimer) window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDone]);

  const activePhase =
    [...BOOT_PHASES].reverse().find((p) => progress >= p.threshold)?.label ??
    BOOT_PHASES[0].label;

  const dismiss = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onDone, 260);
  };

  return (
    <div
      role="status"
      aria-label="Loading OpenAgent"
      onClick={dismiss}
      className={`fixed inset-0 z-[130] flex flex-col items-center justify-center overflow-hidden bg-neutral-50 text-neutral-900 dark:bg-[#07080a] dark:text-neutral-100 select-none transition-opacity duration-400 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle architectural radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 45% at 50% 48%, rgba(163, 230, 53, 0.10), transparent 72%)',
        }}
      />

      {/* Animated geometric path tracks ("مسارات") converging toward center */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="oa-path-grad-a" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
            <stop offset="50%" stopColor="#84cc16" stopOpacity="0.85" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="oa-path-grad-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#a3e635" stopOpacity="0" />
            <stop offset="50%" stopColor="#22c55e" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#a3e635" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Faint base track lines */}
        <g fill="none" stroke="currentColor" strokeOpacity="0.09" strokeWidth="1.2">
          <path d="M-40 160 H260 C340 160, 380 260, 480 290 L600 360" />
          <path d="M-40 560 H240 C340 560, 390 450, 490 420 L600 360" />
          <path d="M1240 150 H950 C860 150, 820 260, 720 290 L600 360" />
          <path d="M1240 570 H940 C850 570, 800 450, 710 420 L600 360" />
          <path d="M600 -40 V210 C600 260, 600 300, 600 360" />
          <path d="M600 760 V510 C600 460, 600 420, 600 360" />
          <circle cx="600" cy="360" r="138" strokeDasharray="3 8" />
          <circle cx="600" cy="360" r="224" strokeOpacity="0.055" />
          <circle cx="600" cy="360" r="320" strokeOpacity="0.04" />
        </g>

        {/* Animated traveling light signals along each track */}
        <g fill="none" strokeWidth="2" strokeLinecap="round">
          <path
            d="M-40 160 H260 C340 160, 380 260, 480 290 L600 360"
            stroke="url(#oa-path-grad-a)"
            className="startup-trace-a"
          />
          <path
            d="M-40 560 H240 C340 560, 390 450, 490 420 L600 360"
            stroke="url(#oa-path-grad-b)"
            className="startup-trace-b"
          />
          <path
            d="M1240 150 H950 C860 150, 820 260, 720 290 L600 360"
            stroke="url(#oa-path-grad-a)"
            className="startup-trace-c"
          />
          <path
            d="M1240 570 H940 C850 570, 800 450, 710 420 L600 360"
            stroke="url(#oa-path-grad-b)"
            className="startup-trace-d"
          />
          <path
            d="M600 -40 V360"
            stroke="#84cc16"
            strokeOpacity="0.65"
            className="startup-trace-v"
          />
          <path
            d="M600 760 V360"
            stroke="#84cc16"
            strokeOpacity="0.55"
            className="startup-trace-v2"
          />
        </g>

        {/* Orbiting node ring */}
        <circle
          cx="600"
          cy="360"
          r="138"
          fill="none"
          stroke="#84cc16"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeDasharray="110 760"
          strokeLinecap="round"
          className="startup-orbit"
        />

        {/* Subtle waypoint nodes */}
        <g fill="#84cc16" opacity="0.65">
          <circle cx="260" cy="160" r="3" />
          <circle cx="240" cy="560" r="3" />
          <circle cx="950" cy="150" r="3" />
          <circle cx="940" cy="570" r="3" />
          <circle cx="600" cy="222" r="2.5" />
          <circle cx="600" cy="498" r="2.5" />
        </g>
      </svg>

      {/* Center brand core */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-6 text-center">
        <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl shadow-xl">
          <img
            src="/icon.png"
            alt="OpenAgent"
            className="h-20 w-20 rounded-2xl object-cover"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-3xl border border-lime-500/25"
          />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950 dark:text-white">
            OpenAgent
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            {activePhase}
          </p>
        </div>

        {/* Clean minimal progress bar */}
        <div className="w-60 sm:w-72 space-y-2">
          <div className="h-1 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <div
              className="h-full rounded-full bg-neutral-900 dark:bg-lime-400 transition-[width] duration-75 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500">
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="h-3 w-3" />
              <Globe className="h-3 w-3" />
              <Terminal className="h-3 w-3" />
            </span>
            <span>{progress}%</span>
          </div>
        </div>
      </div>

      {/* Quiet skip hint */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        className="absolute bottom-6 z-10 rounded-lg px-3 py-1 text-[11px] font-medium text-neutral-400 hover:text-neutral-800 dark:text-neutral-500 dark:hover:text-neutral-200"
      >
        Skip
      </button>
    </div>
  );
}
