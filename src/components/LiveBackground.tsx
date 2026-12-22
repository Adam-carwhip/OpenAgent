import { useEffect, useRef } from 'react';
import { LiveBackgroundId, ThemeMode } from '../types';

interface LiveBackgroundProps {
  mode: LiveBackgroundId;
  theme: ThemeMode;
  className?: string;
}

const SIGNAL_COLUMNS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${((i + 0.5) / 28) * 100}%`,
  duration: `${3.6 + ((i * 7) % 6) * 0.7}s`,
  delay: `-${((i * 1.1) % 5).toFixed(1)}s`,
  height: `${95 + ((i * 37) % 130)}px`,
  opacity: 0.45 + ((i * 13) % 5) * 0.12,
}));

export function LiveBackground({ mode, theme, className = '' }: LiveBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mode !== 'particles') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = (canvas.width = canvas.offsetWidth || window.innerWidth);
    let height = (canvas.height = canvas.offsetHeight || window.innerHeight);

    const mouse = { x: width * 0.5, y: height * 0.5, active: false };
    const count = Math.min(82, Math.max(36, Math.floor((width * height) / 16000)));
    const dots = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.72,
      vy: (Math.random() - 0.5) * 0.72,
      r: 1.6 + Math.random() * 2.2,
      phase: idx * 0.45,
    }));

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth || window.innerWidth;
      height = canvas.height = canvas.offsetHeight || window.innerHeight;
    };

    const handleMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.active = true;
    };

    const handleLeave = () => {
      mouse.active = false;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('mousemove', handleMove, { passive: true });
    window.addEventListener('mouseleave', handleLeave);

    let tick = 0;
    const draw = () => {
      tick += 0.02;
      ctx.clearRect(0, 0, width, height);
      const isDark = theme === 'dark';
      const dotRgb = isDark ? '163, 230, 53' : '16, 185, 129';
      const accentRgb = isDark ? '56, 189, 248' : '23, 23, 23';

      if (mouse.active) {
        const halo = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 170);
        halo.addColorStop(0, isDark ? 'rgba(163, 230, 53, 0.14)' : 'rgba(16, 185, 129, 0.12)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 170, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < dots.length; i++) {
        const p = dots[i];
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > width) p.vx *= -1;
          if (p.y < 0 || p.y > height) p.vy *= -1;

          if (mouse.active) {
            const dx = mouse.x - p.x;
            const dy = mouse.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 175 && dist > 1) {
              p.x -= (dx / dist) * 0.45;
              p.y -= (dy / dist) * 0.45;
            }
          }
        }

        const pulse = 0.72 + Math.sin(tick + p.phase) * 0.28;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.9 + pulse * 0.25), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${i % 3 === 0 ? accentRgb : dotRgb}, ${(isDark ? 0.75 : 0.58) * pulse})`;
        ctx.fill();

        for (let j = i + 1; j < dots.length; j++) {
          const q = dots[j];
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < 145) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${dotRgb}, ${(1 - d / 145) * (isDark ? 0.28 : 0.22)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        if (mouse.active) {
          const md = Math.hypot(p.x - mouse.x, p.y - mouse.y);
          if (md < 175) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(${isDark ? dotRgb : accentRgb}, ${(1 - md / 175) * (isDark ? 0.42 : 0.28)})`;
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
        }
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseleave', handleLeave);
    };
  }, [mode, theme]);

  if (mode === 'off') return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      aria-hidden="true"
    >
      {mode === 'aurora' && (
        <>
          <div className="live-aurora-a absolute -top-[20%] -left-[15%] h-[78%] w-[72%] rounded-full bg-gradient-to-br from-lime-400/45 via-emerald-400/32 to-transparent dark:from-lime-400/32 dark:via-emerald-500/26 blur-3xl" />
          <div className="live-aurora-b absolute -bottom-[22%] -right-[14%] h-[80%] w-[76%] rounded-full bg-gradient-to-tl from-sky-400/40 via-cyan-300/24 to-transparent dark:from-sky-500/28 dark:via-teal-500/22 blur-3xl" />
          <div className="live-aurora-c absolute top-[22%] left-[28%] h-[58%] w-[52%] rounded-full bg-gradient-to-tr from-violet-400/26 via-emerald-300/20 to-transparent dark:from-indigo-500/24 dark:via-lime-400/14 blur-3xl" />
        </>
      )}

      {mode === 'particles' && (
        <canvas ref={canvasRef} className="h-full w-full block opacity-100" />
      )}

      {mode === 'grid' && (
        <div className="absolute inset-0 overflow-hidden">
          <div className="live-aurora-c absolute left-1/2 top-[16%] -translate-x-1/2 h-[38%] w-[70%] rounded-full bg-emerald-400/25 dark:bg-lime-400/18 blur-3xl" />
          <div className="live-horizon-grid absolute inset-x-[-24%] bottom-[-24%] h-[92%]" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/90 via-white/35 to-transparent dark:from-neutral-950/90 dark:via-neutral-950/35 dark:to-transparent" />
        </div>
      )}

      {mode === 'matrix' && (
        <div className="absolute inset-0">
          <div className="live-aurora-a absolute -top-24 left-1/4 h-[50%] w-[55%] rounded-full bg-emerald-400/14 dark:bg-lime-500/12 blur-3xl" />
          {SIGNAL_COLUMNS.map((col) => (
            <span
              key={col.id}
              className="live-signal-streak absolute top-0 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-emerald-600/45 to-emerald-600/90 dark:via-lime-400/45 dark:to-lime-300"
              style={{
                left: col.left,
                height: col.height,
                opacity: col.opacity,
                animationDuration: col.duration,
                animationDelay: col.delay,
              }}
            >
              <span className="absolute bottom-0 -left-[1.5px] h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-lime-300 shadow-[0_0_10px_rgba(163,230,53,0.9)]" />
            </span>
          ))}
        </div>
      )}

      {mode === 'waves' && (
        <div className="absolute inset-0 flex items-end overflow-hidden">
          <div className="live-aurora-b absolute -top-20 right-0 h-[55%] w-[60%] rounded-full bg-sky-400/20 dark:bg-cyan-500/16 blur-3xl" />
          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="live-wave-a absolute -bottom-4 left-[-10%] w-[120%] h-[52%] text-emerald-500/[0.16] dark:text-lime-400/[0.14]"
          >
            <path
              fill="currentColor"
              d="M0,192L80,176C160,160,320,128,480,144C640,160,800,224,960,229.3C1120,235,1280,181,1360,154.7L1440,128L1440,320L1360,320C1280,320,1120,320,960,320C800,320,640,320,480,320C320,320,160,320,80,320L0,320Z"
            />
          </svg>
          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="live-wave-b absolute -bottom-6 left-[-10%] w-[120%] h-[42%] text-sky-500/[0.16] dark:text-emerald-400/[0.16]"
          >
            <path
              fill="currentColor"
              d="M0,256L60,240C120,224,240,192,360,197.3C480,203,600,245,720,245.3C840,245,960,203,1080,176C1200,149,1320,139,1380,133.3L1440,128L1440,320L1380,320C1320,320,1200,320,1080,320C960,320,840,320,720,320C600,320,480,320,360,320C240,320,120,320,60,320L0,320Z"
            />
          </svg>
          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="live-wave-c absolute -bottom-8 left-[-10%] w-[120%] h-[32%] text-neutral-900/[0.08] dark:text-sky-400/[0.13]"
          >
            <path
              fill="currentColor"
              d="M0,224L48,208C96,192,192,160,288,165.3C384,171,480,213,576,229.3C672,245,768,235,864,202.7C960,171,1056,117,1152,122.7C1248,128,1344,192,1392,224L1440,256L1440,320L0,320Z"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
