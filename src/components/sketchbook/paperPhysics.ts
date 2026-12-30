import type { Sketchbook } from '../../types/cms';

export const REST_TILT_DEG = 3.2;

const DEG = Math.PI / 180;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutQuart(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 4);
}

export interface SpringStepResult {
  value: number;
  velocity: number;
  settled: boolean;
}

/**
 * Critically/lightly damped spring integrator that preserves pointer release velocity.
 */
export function stepSpring(
  current: number,
  velocity: number,
  target: number,
  dtSeconds: number,
  stiffness = 340,
  damping = 32,
): SpringStepResult {
  const dt = clamp(dtSeconds, 0.001, 0.04);
  const displacement = current - target;
  const force = -stiffness * displacement - damping * velocity;
  const nextVelocity = velocity + force * dt;
  const nextValue = current + nextVelocity * dt;
  const settled = Math.abs(target - nextValue) < 0.0012 && Math.abs(nextVelocity) < 0.015;
  return {
    value: settled ? target : nextValue,
    velocity: settled ? 0 : nextVelocity,
    settled,
  };
}

export interface AccordionFoldState {
  xA: number;
  xB: number;
  thetaA: number;
  thetaB: number;
  showARight: boolean;
  showBLeft: boolean;
  shadeARight: number;
  shadeBLeft: number;
  castOnRight: number;
  castOnLeft: number;
  ridgePeakX: number;
  ridgeLiftRatio: number;
}

/**
 * Bound hardcover 3D page-turn kinematics between Spread A (left) and Spread B (right)
 * for continuous progress p in [0, 1].
 *
 * Pages stay firmly bound at the center spine (xA = 0, xB = 0) so the book never
 * splits apart in the middle while dragging or releasing.
 */
export function computeAccordionFold(
  rawP: number,
  pageW: number,
  _fanStep: number,
): AccordionFoldState {
  const p = clamp(rawP, 0, 1);
  const safePageW = Math.max(1, pageW);

  const xA = 0;
  const xB = 0;

  let thetaA = 90;
  let thetaB = 90;
  let showARight = false;
  let showBLeft = false;

  if (p < 0.5) {
    const t = p / 0.5;
    thetaA = lerp(REST_TILT_DEG, 90, t);
    thetaB = 90;
    showARight = true;
    showBLeft = false;
  } else {
    const t = (p - 0.5) / 0.5;
    thetaA = 90;
    thetaB = lerp(90, REST_TILT_DEG, t);
    showARight = false;
    showBLeft = true;
  }

  const shadeARight = clamp(Math.sin(Math.max(0, thetaA - REST_TILT_DEG) * DEG) * 0.32, 0, 0.32);
  const shadeBLeft = clamp(Math.sin(Math.max(0, thetaB - REST_TILT_DEG) * DEG) * 0.36, 0, 0.36);

  const castOnRight = showARight ? clamp(Math.sin(thetaA * DEG) * 0.28, 0, 0.28) : 0;
  const castOnLeft = showBLeft ? clamp(Math.sin(thetaB * DEG) * 0.26, 0, 0.26) : 0;

  const ridgePeakX = showARight
    ? safePageW * Math.cos(thetaA * DEG)
    : -safePageW * Math.cos(thetaB * DEG);

  const ridgeLiftRatio = Math.sin(Math.PI * p);

  return {
    xA,
    xB,
    thetaA,
    thetaB,
    showARight,
    showBLeft,
    shadeARight,
    shadeBLeft,
    castOnRight,
    castOnLeft,
    ridgePeakX,
    ridgeLiftRatio,
  };
}

export interface JournalPalette {
  coverColor: string;
  spineColor: string;
  boardRimColor: string;
  paperStockColor: string;
}

export interface PaperJournalPreset {
  id: string;
  label: string;
  coverColor: string;
  paperTone: string;
}

export const PAPER_JOURNAL_PRESETS: PaperJournalPreset[] = [
  { id: 'charcoal-vellum', label: 'Charcoal & Vellum', coverColor: '#1E1F24', paperTone: '#F7F4ED' },
  { id: 'kraft-ivory', label: 'Classic Kraft & Ivory', coverColor: '#8C7A5B', paperTone: '#FAF8F3' },
  { id: 'forest-cream', label: 'Forest & Cream', coverColor: '#2B3E35', paperTone: '#F4EFE4' },
  { id: 'burgundy-warm', label: 'Burgundy & Warm Vellum', coverColor: '#4A2628', paperTone: '#F5F1E8' },
  { id: 'navy-crisp', label: 'Midnight Navy & White', coverColor: '#1D2D44', paperTone: '#F8F9FA' },
  { id: 'noir-charcoal', label: 'Noir Black Sketchbook', coverColor: '#141518', paperTone: '#1C1D22' },
];

export function isDarkColor(hex?: string | null): boolean {
  if (!hex) return false;
  const cleaned = hex.trim().replace(/^#/, '');
  let full = cleaned;
  if (cleaned.length === 3) {
    full = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.32;
}

/**
 * Honors the user's exact custom cover_color and paper_tone with zero heuristic overrides.
 */
export function resolveJournalPalette(book: Sketchbook | null | undefined): JournalPalette {
  const coverColor = book?.cover_color?.trim() || '#1E1F24';
  const paperStockColor = book?.paper_tone?.trim() || '#F7F4ED';
  return {
    coverColor,
    spineColor: coverColor,
    boardRimColor: coverColor,
    paperStockColor,
  };
}

export function isBlankPageUrl(url?: string | null): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  return trimmed.length === 0 || trimmed.startsWith('blank:');
}
