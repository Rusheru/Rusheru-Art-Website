import { useEffect, useRef } from 'react';
import type { SiteSettings } from '../../types/cms';

interface SketchBackdropProps {
  settings: SiteSettings;
}

export function SketchBackdrop({ settings }: SketchBackdropProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointerMq = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (reducedMq.matches || !finePointerMq.matches) return;

    let raf = 0;
    let targetX = 0;
    let targetY = 0;

    const flush = () => {
      if (layerRef.current) {
        layerRef.current.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0) scale(1.04)`;
      }
      raf = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * -14;
      targetY = (e.clientY / window.innerHeight - 0.5) * -10;
      if (!raf) raf = window.requestAnimationFrame(flush);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  const opacity = Math.max(0.08, Math.min(0.45, Number(settings.backdrop_opacity ?? 0.24)));

  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {/* Real Rusheru hand-drawn graphite sketch sitting behind the glass UI */}
      <div
        ref={layerRef}
        className="absolute -inset-6"
        style={{
          transform: 'translate3d(0, 0, 0) scale(1.04)',
        }}
      >
        <img
          src={settings.backdrop_sketch_url || './assets/sketch-backdrop.png'}
          alt=""
          decoding="async"
          className="w-full h-full object-cover object-center"
          style={{
            opacity,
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
