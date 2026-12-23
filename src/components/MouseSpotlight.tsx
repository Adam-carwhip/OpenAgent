import { useEffect, useRef } from 'react';

/**
 * Ultra-smooth, zero-shake GPU-composited cursor glow & damped ring follower.
 * Automatically disabled on touch devices and when prefers-reduced-motion is enabled.
 */
export function MouseSpotlight() {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (coarse || reduced) return;

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let glowX = targetX;
    let glowY = targetY;
    let ringX = targetX;
    let ringY = targetY;
    let visible = false;
    let hovering = false;
    let pressing = false;
    let rafId = 0;

    const applyOpacity = () => {
      if (glowRef.current) {
        glowRef.current.style.opacity = visible ? '1' : '0';
      }
      if (ringRef.current) {
        ringRef.current.style.opacity = visible ? (pressing ? '0.9' : '0.65') : '0';
      }
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        glowX = targetX;
        glowY = targetY;
        ringX = targetX;
        ringY = targetY;
        visible = true;
      }
      const el = e.target as HTMLElement | null;
      hovering = Boolean(
        el?.closest('button, a, [role="button"], input, textarea, select')
      );
      applyOpacity();
    };

    const onDown = () => {
      pressing = true;
      applyOpacity();
    };

    const onUp = () => {
      pressing = false;
      applyOpacity();
    };

    const onLeave = () => {
      visible = false;
      applyOpacity();
    };

    const tick = () => {
      // Softly damped interpolation for silky lag-free motion (no snapping or jitter)
      glowX += (targetX - glowX) * 0.1;
      glowY += (targetY - glowY) * 0.1;
      ringX += (targetX - ringX) * 0.22;
      ringY += (targetY - ringY) * 0.22;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${glowX - 210}px, ${glowY - 210}px, 0)`;
      }
      if (ringRef.current) {
        const scale = pressing ? 0.8 : hovering ? 1.55 : 1;
        ringRef.current.style.transform = `translate3d(${ringX - 16}px, ${ringY - 16}px, 0) scale(${scale})`;
        ringRef.current.style.borderColor = hovering
          ? 'rgba(132, 204, 22, 0.7)'
          : 'rgba(163, 163, 163, 0.45)';
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <>
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[5] h-[420px] w-[420px] rounded-full opacity-0 transition-opacity duration-300"
        style={{
          background:
            'radial-gradient(circle, rgba(163, 230, 53, 0.11) 0%, rgba(16, 185, 129, 0.05) 38%, transparent 72%)',
        }}
      />
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[90] h-8 w-8 rounded-full border border-neutral-400/45 opacity-0 transition-[opacity,border-color] duration-200"
      />
    </>
  );
}
