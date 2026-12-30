import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import type { SketchbookPage } from '../../types/cms';
import { clamp, easeInOutCubic, easeOutQuart, lerp } from './paperPhysics';
import { PaperSheetFace } from './PaperSheetFace';

export interface SpreadPair {
  index: number;
  left: SketchbookPage | null;
  right: SketchbookPage | null;
}

/* ============================================================================
   1. DYNAMIC 3D ARCHITECTURAL FLOOR SHADOW (Strictly outside preserve-3d!)
   ============================================================================ */
interface PaperDeskShadowProps {
  openProgress: number;
  pageW: number;
  pageH: number;
  coverW: number;
  coverH: number;
  fanStep: number;
  leftFanCount: number;
  rightFanCount: number;
  ridgePeakX: number;
  ridgeLiftRatio: number;
  lightweight?: boolean;
}

export function PaperDeskShadow({
  openProgress,
  pageW,
  pageH,
  coverW,
  coverH,
  fanStep,
  leftFanCount,
  rightFanCount,
  ridgePeakX,
  ridgeLiftRatio,
  lightweight = false,
}: PaperDeskShadowProps) {
  const totalW = pageW * 2;

  // Lightweight GPU-friendly desk shadow for mobile (avoids heavy SVG feGaussianBlur)
  if (lightweight && openProgress >= 0.995) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2"
        style={{
          width: totalW + Math.min(3, leftFanCount + rightFanCount) * Math.max(6, fanStep * 0.6),
          height: pageH - 8,
          transform: 'translate(-50%, -50%) translate3d(0, 18px, 0)',
          borderRadius: '20px',
          background: 'rgba(10, 12, 24, 0.34)',
          boxShadow: '0 18px 34px rgba(10, 12, 24, 0.36)',
        }}
      />
    );
  }

  // Stage 1 & Stage 2 Opening/Closing Shadow Morph
  if (openProgress < 0.995) {
    let shadowW = coverW;
    let shadowH = coverH;
    let offsetX = 22;
    let offsetY = 30;
    let skewX = 0;
    let opacity = 0.42;

    if (openProgress <= 0.36) {
      const s1 = easeInOutCubic(openProgress / 0.36);
      shadowW = lerp(coverW, 34, s1);
      shadowH = lerp(coverH, pageH * 1.04, s1);
      offsetX = lerp(22, 34, s1);
      offsetY = lerp(30, 38, s1);
      skewX = lerp(0, 6, s1);
      opacity = lerp(0.42, 0.38, s1);
    } else {
      const s2 = easeOutQuart((openProgress - 0.36) / 0.64);
      shadowW = lerp(34, totalW, s2);
      shadowH = lerp(pageH * 1.04, pageH, s2);
      offsetX = lerp(34, 24, s2);
      offsetY = lerp(38, 36, s2);
      skewX = lerp(6, 0, s2);
      opacity = lerp(0.38, 0.44, s2);
    }

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2"
        style={{
          width: shadowW,
          height: shadowH,
          transform: `translate(-50%, -50%) translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0) skewX(${skewX.toFixed(1)}deg)`,
          borderRadius: openProgress <= 0.36 ? '16px' : '22px',
          background: `rgba(11, 14, 28, ${opacity.toFixed(3)})`,
          filter: 'blur(16px)',
        }}
      />
    );
  }

  // Open Accordion State: Stepped Fan Stack Stairs + Dihedral Book Shadow + Live Triangular Ridge Spike!
  const padX = 160;
  const padTop = 30;
  const padBottom = 110;
  const svgW = totalW + padX * 2;
  const svgH = pageH + padTop + padBottom;
  const ox = padX + 24;
  const oy = padTop + 36;

  const visibleLeft = Math.min(5, Math.max(0, leftFanCount));
  const visibleRight = Math.min(5, Math.max(0, rightFanCount));

  // Moving triangular ridge shadow peak synchronized with ridgePeakX and ridgeLiftRatio
  const spikeDepth = clamp(ridgeLiftRatio, 0, 1) * 44;
  const spikeBaseHalfW = 46 + spikeDepth * 0.65;
  const spikeCenterX = ox + pageW + ridgePeakX;
  const baseBottomY = oy + pageH;

  return (
    <svg
      aria-hidden="true"
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible"
      style={{
        transform: 'translate(-50%, -50%)',
        marginTop: (padBottom - padTop) / 2,
      }}
    >
      <defs>
        <filter id="paper-desk-shadow-blur" x="-25%" y="-25%" width="150%" height="160%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>

      <g filter="url(#paper-desk-shadow-blur)">
        {/* Stepped Left Fanned Stack Shadows */}
        {Array.from({ length: visibleLeft }).map((_, idx) => {
          const depth = visibleLeft - idx;
          const shift = depth * fanStep;
          const shrinkY = depth * 3.5;
          const stepOpacity = Math.max(0.11, 0.28 - depth * 0.04);
          return (
            <rect
              key={`ls-${depth}`}
              x={ox - shift}
              y={oy + shrinkY + depth * 3}
              width={pageW}
              height={pageH - shrinkY * 2}
              rx={20}
              fill={`rgba(11, 14, 28, ${stepOpacity.toFixed(3)})`}
            />
          );
        })}

        {/* Stepped Right Fanned Stack Shadows */}
        {Array.from({ length: visibleRight }).map((_, idx) => {
          const depth = visibleRight - idx;
          const shift = depth * fanStep;
          const shrinkY = depth * 3.5;
          const stepOpacity = Math.max(0.11, 0.28 - depth * 0.04);
          return (
            <rect
              key={`rs-${depth}`}
              x={ox + pageW + shift}
              y={oy + shrinkY + depth * 3}
              width={pageW}
              height={pageH - shrinkY * 2}
              rx={20}
              fill={`rgba(11, 14, 28, ${stepOpacity.toFixed(3)})`}
            />
          );
        })}

        {/* Main Dihedral Open Spread Shadow */}
        <path
          d={`
            M ${ox + 20} ${oy}
            L ${ox + pageW} ${oy + 6}
            L ${ox + totalW - 20} ${oy}
            Q ${ox + totalW} ${oy} ${ox + totalW} ${oy + 20}
            L ${ox + totalW} ${baseBottomY - 20}
            Q ${ox + totalW} ${baseBottomY} ${ox + totalW - 20} ${baseBottomY}
            L ${ox + pageW} ${baseBottomY - 5}
            L ${ox + 20} ${baseBottomY}
            Q ${ox} ${baseBottomY} ${ox} ${baseBottomY - 20}
            L ${ox} ${oy + 20}
            Q ${ox} ${oy} ${ox + 20} ${oy}
            Z
          `}
          fill="rgba(11, 14, 28, 0.44)"
        />

        {/* Dynamic Triangular Ridge Shadow Spike Protruding Below Active Accordion Fold */}
        {spikeDepth > 1.5 && (
          <polygon
            points={`
              ${(spikeCenterX - spikeBaseHalfW).toFixed(1)},${(baseBottomY - 12).toFixed(1)}
              ${(spikeCenterX + 10).toFixed(1)},${(baseBottomY + spikeDepth).toFixed(1)}
              ${(spikeCenterX + spikeBaseHalfW + 14).toFixed(1)},${(baseBottomY - 12).toFixed(1)}
            `}
            fill={`rgba(11, 14, 28, ${(0.24 + clamp(ridgeLiftRatio, 0, 1) * 0.24).toFixed(3)})`}
          />
        )}
      </g>
    </svg>
  );
}

/* ============================================================================
   2. PAPER FLOATING WHITE iOS POINTER POPOVER BUBBLE
   ============================================================================ */
export interface PaperBubbleItem {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

interface PaperBubblePopoverProps {
  items: PaperBubbleItem[];
  onClose: () => void;
  minWidth?: number;
}

export function PaperBubblePopover({ items, onClose, minWidth = 176 }: PaperBubblePopoverProps) {
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <motion.div
      ref={popRef}
      initial={{ opacity: 0, scale: 0.78, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.84, y: 8 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      style={{ minWidth, transformOrigin: 'bottom center' }}
      className="absolute bottom-[60px] left-1/2 -translate-x-1/2 z-50"
    >
      <div className="relative rounded-[16px] bg-white text-[#1A1C24] shadow-[0_20px_48px_rgba(8,10,22,0.42)] overflow-hidden">
        <div className="divide-y divide-black/10">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={item.disabled}
              onClick={() => {
                item.onClick();
              }}
              className={`w-full px-5 py-3.5 text-center text-[15px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 ${
                item.danger
                  ? 'text-[#D92D20] hover:bg-red-50 active:bg-red-100 font-semibold'
                  : 'text-[#1C1E26] hover:bg-black/[0.045] active:bg-black/[0.08]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {/* Centered Bottom Pointer Triangle */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[6px] left-1/2 -translate-x-1/2 w-3.5 h-3.5 bg-white rotate-45 rounded-[2px] shadow-[3px_3px_8px_rgba(8,10,22,0.16)]"
      />
    </motion.div>
  );
}

/* ============================================================================
   3. PAPER 3D LOW-POLY ORIGAMI PAPER-BALL CRUMPLE ANIMATION
   ============================================================================ */
interface PaperOrigamiCrumpleProps {
  size?: number;
}

export function PaperOrigamiCrumple({ size = 210 }: PaperOrigamiCrumpleProps) {
  return (
    <motion.div
      aria-hidden="true"
      initial={{ scale: 1.15, rotate: -12, opacity: 0.92 }}
      animate={{
        scale: [1.15, 0.78, 0.56, 0.05],
        rotate: [-12, 8, 22, 34],
        opacity: [0.95, 1, 0.92, 0],
      }}
      transition={{ duration: 0.44, times: [0, 0.36, 0.72, 1], ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 200 200"
        className="w-full h-full"
        style={{ filter: 'drop-shadow(0 18px 26px rgba(10,12,24,0.38))' }}
      >
        {/* 14 Shaded Interlocking Low-Poly Paper Facets matching Paper iOS delete crumple */}
        <polygon points="100,14 148,34 114,68" fill="#F7F6F0" />
        <polygon points="100,14 54,32 78,66" fill="#E9E7E0" />
        <polygon points="100,14 114,68 78,66" fill="#DCDAD2" />
        <polygon points="54,32 22,76 62,92" fill="#F4F2EC" />
        <polygon points="54,32 78,66 62,92" fill="#C4C2BB" />
        <polygon points="148,34 182,78 136,88" fill="#ECEAE3" />
        <polygon points="148,34 114,68 136,88" fill="#B9B7B0" />
        <polygon points="22,76 34,136 74,124" fill="#D5D3CC" />
        <polygon points="22,76 62,92 74,124" fill="#9E9C96" />
        <polygon points="78,66 114,68 106,118" fill="#F5F4EE" />
        <polygon points="78,66 62,92 106,118" fill="#B0AEA7" />
        <polygon points="114,68 136,88 106,118" fill="#D8D6CF" />
        <polygon points="182,78 166,142 126,128" fill="#C2C0B9" />
        <polygon points="136,88 182,78 126,128" fill="#94928C" />
        <polygon points="34,136 86,184 74,124" fill="#AEACA5" />
        <polygon points="74,124 106,118 86,184" fill="#85837D" />
        <polygon points="106,118 126,128 86,184" fill="#CFCBC2" />
        <polygon points="126,128 166,142 86,184" fill="#7D7B75" />
      </svg>
    </motion.div>
  );
}

/* ============================================================================
   4. PAPER SPREADS THUMBNAIL GRID OVERVIEW (SquaresFour Toggle)
   ============================================================================ */
interface PaperSpreadsGridProps {
  spreads: SpreadPair[];
  activeSpreadIdx: number;
  paperTone: string;
  boardRimColor: string;
  onSelectSpread: (idx: number) => void;
}

export function PaperSpreadsGrid({
  spreads,
  activeSpreadIdx,
  paperTone,
  boardRimColor,
  onSelectSpread,
}: PaperSpreadsGridProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-4xl mx-auto px-2 sm:px-4 py-4 flex-1 overflow-y-auto"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
        {spreads.map((sp) => {
          const isCurrent = sp.index === activeSpreadIdx;
          const label =
            sp.left?.title?.replace(/\s*\(Left\)|\s*\(Full Spread\s*—\s*Left\)/gi, '') ||
            sp.right?.title?.replace(/\s*\(Right\)|\s*\(Full Spread\s*—\s*Right\)/gi, '') ||
            `Page ${sp.index + 1}`;
          const isFirst = sp.index === 0;
          const isLast = sp.index === spreads.length - 1;

          return (
            <motion.button
              key={sp.index}
              type="button"
              whileHover={{ y: -4, scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSelectSpread(sp.index)}
              className="group text-left flex flex-col items-center gap-2.5 cursor-pointer focus-visible:outline-none"
            >
              <div
                className={`relative w-full aspect-[1.52/1] p-[3px] rounded-[13px] transition-all ${
                  isCurrent
                    ? 'ring-2 ring-white shadow-[0_18px_36px_rgba(8,10,22,0.5)]'
                    : 'ring-1 ring-white/15 group-hover:ring-white/55 shadow-[0_14px_28px_rgba(8,10,22,0.38)]'
                }`}
                style={{
                  background: `linear-gradient(90deg, ${isFirst ? boardRimColor : 'transparent'} 0%, transparent 14%, transparent 86%, ${isLast ? boardRimColor : 'transparent'} 100%)`,
                }}
              >
                <div className="relative w-full h-full flex rounded-[10px] overflow-hidden">
                  <div className="w-1/2 h-full">
                    <PaperSheetFace page={sp.left} side="left" paperTone={paperTone} compact />
                  </div>
                  <div className="w-1/2 h-full -ml-[0.5px]">
                    <PaperSheetFace page={sp.right} side="right" paperTone={paperTone} compact />
                  </div>
                </div>
              </div>

              <div className="w-full flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-medium text-white/90 truncate">{label}</span>
                <span className="text-[11px] font-medium text-white/55 tabular-nums shrink-0">
                  {sp.index + 1}
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
