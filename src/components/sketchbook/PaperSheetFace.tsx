import type { SketchbookPage } from '../../types/cms';
import { clamp, isBlankPageUrl, isDarkColor } from './paperPhysics';

export interface PaperSheetFaceProps {
  page: SketchbookPage | null;
  side: 'left' | 'right';
  paperTone: string;
  slopeShade?: number;
  stackDim?: number;
  castShadow?: 'from-left' | 'from-right' | 'none';
  castShadowOpacity?: number;
  showThicknessEdge?: boolean;
  isFanned?: boolean;
  compact?: boolean;
}

/**
 * Heavyweight 300gsm cold-press archival cardstock sheet face.
 * - Rounded outer corners (20px), zero spine seam border
 * - Multi-layered physical cardstock edge bevel & inter-sheet cast shadow
 * - Optional 3.5px 3D cut-paper edge strip visible when folding near 80-90deg
 * - Organic cold-press cotton grain & top-left directional studio lighting
 * - data-pin-nopin="true" to block browser extensions (e.g. Pinterest Save) on 3D pages
 */
export function PaperSheetFace({
  page,
  side,
  paperTone,
  slopeShade = 0,
  stackDim = 0,
  castShadow = 'none',
  castShadowOpacity = 0,
  showThicknessEdge = false,
  isFanned = false,
  compact = false,
}: PaperSheetFaceProps) {
  const cornerR = compact ? '10px' : '20px';
  const radius = side === 'left' ? `${cornerR} 0 0 ${cornerR}` : `0 ${cornerR} ${cornerR} 0`;
  const hasArtwork = !isBlankPageUrl(page?.image_url);
  const bg = page?.page_bg || paperTone || '#F6F5EF';
  const darkSheet = isDarkColor(bg);
  const fit = page?.fit_mode === 'contain' ? 'contain' : 'cover';
  const cropPos = page?.crop_position || '50% 50%';
  const layoutMode = page?.layout_mode || 'single';

  const safeStackDim = clamp(stackDim, 0, 0.14);
  const safeSlopeShade = clamp(slopeShade, 0, 0.45);
  const totalShade = clamp(safeSlopeShade + safeStackDim, 0, 0.52);

  // Heavyweight 300gsm physical cardstock edge bevel adapted cleanly to light vs dark paper stock
  const cardShadow = compact
    ? darkSheet
      ? side === 'left'
        ? 'inset 1px 0 0 rgba(255,255,255,0.14), -1px 0 0 #262830'
        : 'inset -1px 0 0 rgba(255,255,255,0.14), 1px 0 0 #262830'
      : side === 'left'
        ? 'inset 1px 0 0 rgba(255,255,255,0.85), -1px 0 0 #DDD8CC'
        : 'inset -1px 0 0 rgba(255,255,255,0.85), 1px 0 0 #DDD8CC'
    : darkSheet
      ? side === 'left'
        ? isFanned
          ? 'inset 1px 0 0 rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1.5px 0 rgba(0,0,0,0.5), -2px 0 0 #262830, -8px 4px 18px rgba(0,0,0,0.38)'
          : 'inset 1px 0 0 rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1.5px 0 rgba(0,0,0,0.5), -2px 0 0 #262830, -7px 3px 16px rgba(0,0,0,0.34)'
        : isFanned
          ? 'inset -1px 0 0 rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1.5px 0 rgba(0,0,0,0.5), 2px 0 0 #262830, 8px 4px 18px rgba(0,0,0,0.38)'
          : 'inset -1px 0 0 rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1.5px 0 rgba(0,0,0,0.5), 2px 0 0 #262830, 7px 3px 16px rgba(0,0,0,0.34)'
      : side === 'left'
        ? isFanned
          ? 'inset 1.5px 0 0 rgba(255,255,255,0.92), inset 0 1.5px 0 rgba(255,255,255,0.82), inset 0 -2px 0 rgba(176,170,158,0.52), -2px 0 0 #E2DDD2, -8px 4px 18px rgba(10,14,28,0.22)'
          : 'inset 1.5px 0 0 rgba(255,255,255,0.92), inset 0 1.5px 0 rgba(255,255,255,0.85), inset 0 -2px 0 rgba(176,170,158,0.55), -2px 0 0 #E2DDD2, -7px 3px 16px rgba(10,14,28,0.18)'
        : isFanned
          ? 'inset -1.5px 0 0 rgba(255,255,255,0.92), inset 0 1.5px 0 rgba(255,255,255,0.82), inset 0 -2px 0 rgba(176,170,158,0.52), 2px 0 0 #E2DDD2, 8px 4px 18px rgba(10,14,28,0.22)'
          : 'inset -1.5px 0 0 rgba(255,255,255,0.92), inset 0 1.5px 0 rgba(255,255,255,0.85), inset 0 -2px 0 rgba(176,170,158,0.55), 2px 0 0 #E2DDD2, 7px 3px 16px rgba(10,14,28,0.18)';

  // Subtle top-left studio lighting gradient on blank sheets adapted for dark vs light stock
  const blankStudioLight = darkSheet
    ? side === 'left'
      ? 'linear-gradient(125deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.015) 55%, rgba(0,0,0,0.22) 100%)'
      : 'linear-gradient(245deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 55%, rgba(0,0,0,0.26) 100%)'
    : side === 'left'
      ? 'linear-gradient(125deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.08) 58%, rgba(26,24,20,0.06) 100%)'
      : 'linear-gradient(245deg, rgba(255,255,255,0.24) 0%, rgba(242,240,234,0.06) 55%, rgba(22,20,18,0.08) 100%)';

  const faceContent = (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        borderRadius: radius,
        backgroundColor: bg,
        boxShadow: cardShadow,
        WebkitBackfaceVisibility: 'hidden',
        backfaceVisibility: 'hidden',
        transform: 'translateZ(0)',
      }}
    >
      {hasArtwork && page?.image_url ? (
        layoutMode === 'spread-left' || layoutMode === 'spread-right' ? (
          <img
            src={page.image_url}
            alt={page.title || `Sketchbook page ${page.page_number}`}
            draggable={false}
            decoding="sync"
            data-pin-nopin="true"
            className="absolute top-0 h-full object-cover pointer-events-none select-none"
            style={{
              width: '200%',
              maxWidth: 'none',
              left: layoutMode === 'spread-left' ? '0%' : '-100%',
              objectPosition: cropPos,
              WebkitBackfaceVisibility: 'hidden',
              backfaceVisibility: 'hidden',
              transform: 'translateZ(0)',
            }}
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center pointer-events-none select-none ${
              fit === 'contain' ? 'p-3 sm:p-5' : ''
            }`}
            style={{
              backgroundColor: bg,
              WebkitBackfaceVisibility: 'hidden',
              backfaceVisibility: 'hidden',
              transform: 'translateZ(0)',
            }}
          >
            <img
              src={page.image_url}
              alt={page.title || `Sketchbook page ${page.page_number}`}
              draggable={false}
              decoding="sync"
              data-pin-nopin="true"
              className="w-full h-full object-contain pointer-events-none select-none"
              style={{
                objectPosition: cropPos,
                WebkitBackfaceVisibility: 'hidden',
                backfaceVisibility: 'hidden',
                transform: 'translateZ(0)',
              }}
            />
          </div>
        )
      ) : (
        /* Tactile Cold-Press Cotton Paper Stock — no artificial polka dots */
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{ background: blankStudioLight }}
        />
      )}

      {/* Fine Organic Cold-Press Paper Fiber Grain */}
      <div
        aria-hidden="true"
        className="paper-fiber-grain absolute inset-0 pointer-events-none"
        style={{
          opacity: darkSheet ? 0.018 : hasArtwork ? 0.024 : 0.042,
        }}
      />

      {/* Soft Architectural Spine Fold Crease Shading — zero white gap */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none ${
          side === 'left' ? 'paper-spine-left' : 'paper-spine-right'
        }`}
      />

      {/* Directional Cast Shadow from adjacent lifting accordion panel */}
      {castShadow !== 'none' && castShadowOpacity > 0.005 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              castShadow === 'from-left'
                ? `linear-gradient(90deg, rgba(10,12,24,${castShadowOpacity.toFixed(3)}) 0%, rgba(10,12,24,${(castShadowOpacity * 0.38).toFixed(3)}) 42%, rgba(10,12,24,0) 82%)`
                : `linear-gradient(270deg, rgba(10,12,24,${castShadowOpacity.toFixed(3)}) 0%, rgba(10,12,24,${(castShadowOpacity * 0.38).toFixed(3)}) 42%, rgba(10,12,24,0) 82%)`,
          }}
        />
      )}

      {/* Lambertian 3D Slope Lighting & Subtle Fanned-Stack Depth Dimming */}
      {totalShade > 0.004 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundColor: `rgba(18, 20, 28, ${totalShade.toFixed(3)})`,
          }}
        />
      )}
    </div>
  );

  if (!showThicknessEdge) {
    return faceContent;
  }

  // Outer preserve-3d wrapper exposes the 3.5px physical cut-cardstock edge at the ridge peak (/\)
  return (
    <div className="relative w-full h-full" style={{ transformStyle: 'preserve-3d' }}>
      {faceContent}
      <div
        aria-hidden="true"
        className="pointer-events-none"
        style={{
          position: 'absolute',
          top: 2,
          bottom: 2,
          width: '3.5px',
          ...(side === 'right'
            ? {
                right: 0,
                transformOrigin: 'right center',
                transform: 'rotateY(90deg)',
              }
            : {
                left: 0,
                transformOrigin: 'left center',
                transform: 'rotateY(-90deg)',
              }),
          background: darkSheet
            ? 'linear-gradient(180deg, #434652 0%, #2E303A 50%, #1F2028 100%)'
            : 'linear-gradient(180deg, #FFFFFF 0%, #F4F1E8 48%, #DDD8CC 100%)',
          boxShadow: darkSheet ? '0 0 2px rgba(0,0,0,0.45)' : '0 0 2px rgba(255,255,255,0.65)',
          borderRadius: '2px',
        }}
      />
    </div>
  );
}
