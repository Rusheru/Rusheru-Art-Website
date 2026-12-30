import { useEffect, useState } from 'react';
import type { SiteSettings } from '../../types/cms';

interface SketchBackdropProps {
  settings: SiteSettings;
}

export function SketchBackdrop({ settings }: SketchBackdropProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0, scrollY: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    let targetX = 0;
    let targetY = 0;
    let targetScroll = window.scrollY;

    const flush = () => {
      setOffset({ x: targetX, y: targetY, scrollY: targetScroll });
      raf = 0;
    };

    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(flush);
    };

    const onPointerMove = (e: PointerEvent) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * -18;
      targetY = (e.clientY / window.innerHeight - 0.5) * -14;
      schedule();
    };

    const onScroll = () => {
      targetScroll = Math.min(window.scrollY * 0.04, 48);
      schedule();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  const opacity = Math.max(0.08, Math.min(0.45, Number(settings.backdrop_opacity ?? 0.24)));

  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {/* Real Rusheru hand-drawn graphite sketch sitting behind the glass UI */}
      <div
        className="absolute -inset-8 will-change-transform transition-transform duration-300 ease-out"
        style={{
          transform: reducedMotion
            ? 'none'
            : `translate3d(${offset.x.toFixed(1)}px, ${(offset.y - offset.scrollY).toFixed(1)}px, 0) scale(1.06)`,
        }}
      >
        <img
          src={settings.backdrop_sketch_url || './assets/sketch-backdrop.png'}
          alt=""
          className="w-full h-full object-cover object-center"
          style={{
            opacity,
            filter: 'contrast(1.06) grayscale(18%)',
          }}
        />
      </div>

      {/* Soft optical veil ensuring foreground text contrast >= 4.5:1 */}
      <div
        className="absolute inset-0"
        style={{
          background: 'var(--backdrop-scrim)',
        }}
      />
    </div>
  );
}
