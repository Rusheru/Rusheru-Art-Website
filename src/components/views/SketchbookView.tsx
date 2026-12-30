import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowsOutSimple,
  BookOpen,
  Books,
  DotsThree,
  Export,
  List,
  NoteBlank,
  Plus,
  SlidersHorizontal,
  SquaresFour,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import type { Sketchbook } from '../../types/cms';
import { supabase, uploadStudioAsset } from '../../lib/supabase';
import { SketchbookScanStudioModal } from './SketchbookScanStudioModal';
import {
  PAPER_JOURNAL_PRESETS,
  REST_TILT_DEG,
  clamp,
  computeAccordionFold,
  easeInOutCubic,
  easeOutQuart,
  isBlankPageUrl,
  lerp,
  resolveJournalPalette,
  stepSpring,
} from '../sketchbook/paperPhysics';
import { PaperSheetFace } from '../sketchbook/PaperSheetFace';
import {
  PaperBubblePopover,
  PaperDeskShadow,
  PaperOrigamiCrumple,
  PaperSpreadsGrid,
  type PaperBubbleItem,
  type SpreadPair,
} from '../sketchbook/PaperMicroOverlays';

interface SketchbookViewProps {
  sketchbooks: Sketchbook[];
  loading: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

type TurnDirection = 'none' | 'forward' | 'backward';
type ActivePopover = 'none' | 'more' | 'delete' | 'add';
type OpenSubView = 'book' | 'grid';

const MAX_VISIBLE_FAN = 5;

export function SketchbookView({ sketchbooks, loading, isAdmin, onRefresh }: SketchbookViewProps) {
  // Selected journal index (defaults to Graphite Journal or middle journal)
  const [selectedBookIdx, setSelectedBookIdx] = useState<number>(0);
  const [shelfPos, setShelfPos] = useState<number>(0);
  const shelfPosRef = useRef<number>(0);
  const shelfVelRef = useRef<number>(0);
  const shelfRafRef = useRef<number | null>(null);
  const initializedBookRef = useRef(false);

  const animateShelfTo = useCallback((targetIdx: number, initialVel = 0) => {
    setSelectedBookIdx(targetIdx);
    if (shelfRafRef.current) cancelAnimationFrame(shelfRafRef.current);

    let curr = shelfPosRef.current;
    let vel = clamp(initialVel, -12, 12);
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const next = stepSpring(curr, vel, targetIdx, dt, 300, 30);
      curr = next.value;
      vel = next.velocity;
      shelfPosRef.current = curr;
      shelfVelRef.current = vel;
      setShelfPos(curr);

      if (!next.settled) {
        shelfRafRef.current = requestAnimationFrame(step);
      } else {
        shelfRafRef.current = null;
        shelfPosRef.current = targetIdx;
        shelfVelRef.current = 0;
        setShelfPos(targetIdx);
      }
    };
    shelfRafRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    if (!initializedBookRef.current && sketchbooks.length > 0) {
      initializedBookRef.current = true;
      const graphiteIdx = sketchbooks.findIndex((b) => b.title.toLowerCase().includes('graphite'));
      const initialIdx = graphiteIdx >= 0 ? graphiteIdx : Math.floor(sketchbooks.length / 2);
      setSelectedBookIdx(initialIdx);
      shelfPosRef.current = initialIdx;
      shelfVelRef.current = 0;
      setShelfPos(initialIdx);
    } else if (selectedBookIdx >= sketchbooks.length && sketchbooks.length > 0) {
      animateShelfTo(sketchbooks.length - 1);
    }
  }, [sketchbooks, selectedBookIdx, animateShelfTo]);

  // Open/Close 2-Stage 3D Book state (0 = closed shelf, 0..0.36 = spine turn, 0.36..1 = butterfly unfold)
  const [isOpen, setIsOpen] = useState(false);
  const [openProgress, setOpenProgress] = useState(0);
  const openRafRef = useRef<number | null>(null);
  const [openSubView, setOpenSubView] = useState<OpenSubView>('book');

  // Remember last viewed spread per journal (matching Paper iOS behavior)
  const lastSpreadByBookRef = useRef<Map<string, number>>(new Map());

  // Active spread & continuous 3D accordion turn state
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [turnDir, setTurnDir] = useState<TurnDirection>('none');
  const [turnProgress, setTurnProgress] = useState(0);
  const turnRafRef = useRef<number | null>(null);
  const pendingFlipTargetRef = useRef<number | null>(null);

  // Paper micro-animation states
  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [crumplingPage, setCrumplingPage] = useState(false);
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Continuous 1:1 shelf drag refs
  const shelfWheelRef = useRef({ accum: 0, lastSwitch: 0 });
  const shelfDragRef = useRef<{
    active: boolean;
    captured: boolean;
    pointerId: number;
    startX: number;
    startShelfPos: number;
    lastX: number;
    lastTime: number;
    vx: number;
    moved: boolean;
  }>({
    active: false,
    captured: false,
    pointerId: -1,
    startX: 0,
    startShelfPos: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    moved: false,
  });

  // Responsive viewport-aware geometry (width + height so 1366x768 laptops have full breathing room!)
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const updateSize = () => {
      const containerW = stageContainerRef.current?.clientWidth;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight || 800;
      setViewportSize({
        w: containerW ? Math.min(containerW, vw) : vw,
        h: vh,
      });
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && stageContainerRef.current) ro.observe(stageContainerRef.current);
    window.addEventListener('resize', updateSize, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const { pageW, pageH, fanStep, coverW, coverH, shelfSpacing } = useMemo(() => {
    const { w: vw, h: vh } = viewportSize;
    const isDesktop = vw >= 960;
    const isTablet = vw >= 600 && vw < 960;

    // Reserve room for LiquidGlassDock + Paper header + floor shadow + white bottom dock
    const maxBookH = clamp(Math.floor(vh - (isDesktop ? 315 : 295)), 220, 395);
    const fan = isDesktop ? 28 : isTablet ? 18 : 10;
    const sideReserve = isDesktop ? 220 : isTablet ? 110 : 28;

    const maxWFromWidth = Math.floor((vw - sideReserve) / 2);
    const maxWFromHeight = Math.floor(maxBookH / 1.32);
    const pw = clamp(Math.min(maxWFromWidth, maxWFromHeight), isDesktop ? 210 : 148, 305);
    const ph = Math.round(pw * 1.32);

    const cw = clamp(
      Math.min(isDesktop ? 268 : isTablet ? 236 : 210, Math.floor(maxBookH / 1.34)),
      180,
      272,
    );
    const ch = Math.round(cw * 1.36);
    const spacing = Math.round(cw * (isDesktop ? 1.18 : 1.14));

    return { pageW: pw, pageH: ph, fanStep: fan, coverW: cw, coverH: ch, shelfSpacing: spacing };
  }, [viewportSize]);

  // Pointer drag tracking ref for 1:1 3D accordion turns
  const dragRef = useRef<{
    active: boolean;
    captured: boolean;
    pointerId: number;
    startX: number;
    lastX: number;
    lastTime: number;
    vx: number;
    dir: TurnDirection;
    progress: number;
    moved: boolean;
  }>({
    active: false,
    captured: false,
    pointerId: -1,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    dir: 'none',
    progress: 0,
    moved: false,
  });

  // Modals & sheets
  const [zoomSide, setZoomSide] = useState<'left' | 'right' | 'spread' | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [scanStudioOpen, setScanStudioOpen] = useState(false);
  const [addBookModalOpen, setAddBookModalOpen] = useState(false);
  const [editBookModalOpen, setEditBookModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [newBookForm, setNewBookForm] = useState({
    title: '',
    subtitle: '',
    cover_color: PAPER_JOURNAL_PRESETS[0].coverColor,
    cover_image_url: '',
    paper_tone: PAPER_JOURNAL_PRESETS[0].paperTone,
  });

  const [editBookForm, setEditBookForm] = useState({
    title: '',
    subtitle: '',
    cover_color: '#1E2028',
    cover_image_url: '',
    paper_tone: '#F0B429',
  });

  const activeBook = sketchbooks[selectedBookIdx] ?? sketchbooks[0] ?? null;
  const activePalette = useMemo(() => resolveJournalPalette(activeBook), [activeBook]);

  const spreads = useMemo<SpreadPair[]>(() => {
    const pages = [...(activeBook?.pages ?? [])].sort((a, b) => a.page_number - b.page_number);
    if (pages.length === 0) return [{ index: 0, left: null, right: null }];
    const result: SpreadPair[] = [];
    for (let i = 0; i < pages.length; i += 2) {
      result.push({
        index: result.length,
        left: pages[i] ?? null,
        right: pages[i + 1] ?? null,
      });
    }
    return result;
  }, [activeBook]);

  useEffect(() => {
    if (spreadIdx >= spreads.length) {
      setSpreadIdx(Math.max(0, spreads.length - 1));
    }
  }, [spreads.length, spreadIdx]);

  // Persist last viewed spread per book
  useEffect(() => {
    if (activeBook && isOpen) {
      lastSpreadByBookRef.current.set(activeBook.id, spreadIdx);
    }
  }, [activeBook, isOpen, spreadIdx]);

  // Cleanup animation frames on unmount
  useEffect(() => {
    return () => {
      if (openRafRef.current) cancelAnimationFrame(openRafRef.current);
      if (turnRafRef.current) cancelAnimationFrame(turnRafRef.current);
      if (shelfRafRef.current) cancelAnimationFrame(shelfRafRef.current);
    };
  }, []);

  const flashToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const isMobileBook = viewportSize.w < 768;
  const restTilt = isMobileBook ? 0 : REST_TILT_DEG;
  const lastTurnEndRef = useRef<number>(0);

  // Preload active sketchbook images so 3D page turns never flicker or stall on iOS Safari
  useEffect(() => {
    if (!activeBook?.pages?.length) return;
    const preloaded: HTMLImageElement[] = [];
    for (const p of activeBook.pages) {
      if (!p.image_url || isBlankPageUrl(p.image_url)) continue;
      const img = new Image();
      img.decoding = 'sync';
      img.src = p.image_url;
      preloaded.push(img);
    }
    return () => {
      preloaded.length = 0;
    };
  }, [activeBook]);

  // 2-Stage 3D Spine-Turn & Symmetric Butterfly Open Animation
  const triggerOpenBook = useCallback(
    (targetSpreadOverride?: number) => {
      if (!activeBook) return;
      if (openRafRef.current) cancelAnimationFrame(openRafRef.current);
      if (turnRafRef.current) cancelAnimationFrame(turnRafRef.current);

      const savedSpread =
        targetSpreadOverride !== undefined
          ? targetSpreadOverride
          : (lastSpreadByBookRef.current.get(activeBook.id) ?? 0);

      setSpreadIdx(clamp(savedSpread, 0, Math.max(0, spreads.length - 1)));
      setTurnDir('none');
      setTurnProgress(0);
      setActivePopover('none');
      setOpenSubView('book');
      setIsOpen(true);
      setOpenProgress(0);

      const start = performance.now();
      const duration = isMobileBook ? 420 : 540;
      const step = (now: number) => {
        const t = clamp((now - start) / duration, 0, 1);
        setOpenProgress(t);
        if (t < 1) {
          openRafRef.current = requestAnimationFrame(step);
        } else {
          openRafRef.current = null;
          setOpenProgress(1);
        }
      };
      openRafRef.current = requestAnimationFrame(step);
    },
    [activeBook, spreads.length, isMobileBook],
  );

  // Reverse 2-Stage 3D Butterfly-Close -> Spine-Turn back to Shelf
  const triggerCloseBook = useCallback(() => {
    if (openRafRef.current) cancelAnimationFrame(openRafRef.current);
    if (turnRafRef.current) cancelAnimationFrame(turnRafRef.current);
    setTurnDir('none');
    setTurnProgress(0);
    setActivePopover('none');
    setOpenSubView('book');

    const startVal = openProgress > 0.02 ? openProgress : 1;
    const start = performance.now();
    const duration = isMobileBook ? 360 : 440;
    const step = (now: number) => {
      const t = clamp((now - start) / duration, 0, 1);
      const val = startVal * (1 - t);
      if (t < 1) {
        setOpenProgress(val);
        openRafRef.current = requestAnimationFrame(step);
      } else {
        openRafRef.current = null;
        setOpenProgress(0);
        setIsOpen(false);
      }
    };
    openRafRef.current = requestAnimationFrame(step);
  }, [openProgress, isMobileBook]);

  // Critically-Damped Spring Turn Animator (zero overshoot / zero bounce-back!)
  const animateTurnWithSpring = useCallback(
    (
      dir: 'forward' | 'backward',
      fromProgress: number,
      complete: boolean,
      initialVelocity = 0,
      onComplete?: () => void,
    ) => {
      if (turnRafRef.current) cancelAnimationFrame(turnRafRef.current);
      const target = complete ? 1 : 0;
      let currVal = clamp(fromProgress, 0, 1);
      let currVel = clamp(initialVelocity, -4.5, 4.5);
      let lastTime = performance.now();

      setTurnDir(dir);
      setTurnProgress(currVal);

      const step = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        // Critically damped (damping=35 for stiffness=260) prevents bouncing back from 1.0
        const next = stepSpring(currVal, currVel, target, dt, 260, 35);
        currVal = clamp(next.value, 0, 1);
        currVel = next.velocity;

        const reachedTarget =
          next.settled ||
          (complete && currVal >= 0.992) ||
          (!complete && currVal <= 0.008);

        if (!reachedTarget) {
          setTurnProgress(currVal);
          turnRafRef.current = requestAnimationFrame(step);
        } else {
          turnRafRef.current = null;
          lastTurnEndRef.current = performance.now();
          if (complete) {
            setSpreadIdx((prev) =>
              dir === 'forward'
                ? Math.min(spreads.length - 1, prev + 1)
                : Math.max(0, prev - 1),
            );
          }
          setTurnDir('none');
          setTurnProgress(0);
          onComplete?.();
        }
      };
      turnRafRef.current = requestAnimationFrame(step);
    },
    [spreads.length],
  );

  // Chain multi-page flip if user clicks a deeper fanned sheet
  useEffect(() => {
    const target = pendingFlipTargetRef.current;
    if (target === null || turnDir !== 'none' || !isOpen || openProgress < 0.99) return;
    if (target === spreadIdx) {
      pendingFlipTargetRef.current = null;
      return;
    }
    const dir = target > spreadIdx ? 'forward' : 'backward';
    animateTurnWithSpring(dir, 0, true, 1.4);
  }, [spreadIdx, turnDir, isOpen, openProgress, animateTurnWithSpring]);

  const flipNext = useCallback(() => {
    if (!isOpen || openProgress < 0.98 || turnDir !== 'none' || turnRafRef.current !== null || openSubView !== 'book') return;
    if (performance.now() - lastTurnEndRef.current < 90) return;
    if (spreadIdx >= spreads.length - 1) return;
    setActivePopover('none');
    animateTurnWithSpring('forward', 0, true, 0.85);
  }, [isOpen, openProgress, turnDir, openSubView, spreadIdx, spreads.length, animateTurnWithSpring]);

  const flipPrev = useCallback(() => {
    if (!isOpen || openProgress < 0.98 || turnDir !== 'none' || turnRafRef.current !== null || openSubView !== 'book') return;
    if (performance.now() - lastTurnEndRef.current < 90) return;
    if (spreadIdx <= 0) return;
    setActivePopover('none');
    animateTurnWithSpring('backward', 0, true, 0.85);
  }, [isOpen, openProgress, turnDir, openSubView, spreadIdx, animateTurnWithSpring]);

  const flipToSpread = useCallback(
    (targetIdx: number) => {
      if (!isOpen || openProgress < 0.98 || turnDir !== 'none' || turnRafRef.current !== null) return;
      const clamped = clamp(targetIdx, 0, spreads.length - 1);
      if (clamped === spreadIdx) return;
      setActivePopover('none');
      pendingFlipTargetRef.current = clamped;
      const dir = clamped > spreadIdx ? 'forward' : 'backward';
      animateTurnWithSpring(dir, 0, true, 1.2);
    },
    [isOpen, openProgress, turnDir, spreadIdx, spreads.length, animateTurnWithSpring],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const modalOpen =
      zoomSide !== null || detailsOpen || scanStudioOpen || addBookModalOpen || editBookModalOpen;
    if (modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isOpen) {
        if (e.key === 'Escape') {
          if (activePopover !== 'none') setActivePopover('none');
          else if (openSubView === 'grid') setOpenSubView('book');
          else triggerCloseBook();
        }
        if (openSubView === 'book') {
          if (e.key === 'ArrowRight') flipNext();
          if (e.key === 'ArrowLeft') flipPrev();
        }
      } else {
        if (e.key === 'ArrowRight') {
          setActivePopover('none');
          animateShelfTo(Math.min(sketchbooks.length - 1, selectedBookIdx + 1));
        }
        if (e.key === 'ArrowLeft') {
          setActivePopover('none');
          animateShelfTo(Math.max(0, selectedBookIdx - 1));
        }
        if (e.key === 'Enter') triggerOpenBook();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    openSubView,
    activePopover,
    flipNext,
    flipPrev,
    triggerCloseBook,
    triggerOpenBook,
    animateShelfTo,
    selectedBookIdx,
    sketchbooks.length,
    zoomSide,
    detailsOpen,
    scanStudioOpen,
    addBookModalOpen,
    editBookModalOpen,
  ]);

  // Continuous 1:1 Pointer Drag on Closed Shelf (defer setPointerCapture until drag > 8px so clicks open covers!)
  const handleShelfPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isOpen || deletingBookId) return;
    if ((e.target as HTMLElement).closest('button[data-cover-badge="true"]')) return;
    setActivePopover('none');
    if (shelfRafRef.current) {
      cancelAnimationFrame(shelfRafRef.current);
      shelfRafRef.current = null;
    }
    shelfDragRef.current = {
      active: true,
      captured: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startShelfPos: shelfPosRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      vx: 0,
      moved: false,
    };
  };

  const handleShelfPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = shelfDragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instVx = (e.clientX - d.lastX) / dt;
    // Exponentially smoothed velocity avoids touchpad lift-off jitter cancelling swipes
    d.vx = d.vx * 0.55 + instVx * 0.45;
    d.lastX = e.clientX;
    d.lastTime = now;

    const rawDx = e.clientX - d.startX;
    if (Math.abs(rawDx) > 8) {
      d.moved = true;
      if (!d.captured) {
        d.captured = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }

    if (!d.moved) return;

    const maxIdx = Math.max(0, sketchbooks.length - 1);
    const rawPos = d.startShelfPos - rawDx / Math.max(1, shelfSpacing);
    let clampedPos = rawPos;
    if (rawPos < 0) clampedPos = rawPos * 0.25;
    else if (rawPos > maxIdx) clampedPos = maxIdx + (rawPos - maxIdx) * 0.25;

    shelfPosRef.current = clampedPos;
    setShelfPos(clampedPos);
  };

  const handleShelfPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = shelfDragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    if (d.captured) {
      d.captured = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    if (d.moved) {
      const dx = e.clientX - d.startX;
      const vx = performance.now() - d.lastTime > 80 ? 0 : d.vx;
      const maxIdx = Math.max(0, sketchbooks.length - 1);
      const safeSpacing = Math.max(1, shelfSpacing);
      const projectedPos = shelfPosRef.current - (vx * 110) / safeSpacing;
      let targetIdx = clamp(Math.round(projectedPos), 0, maxIdx);

      const commitThreshold = Math.min(48, safeSpacing * 0.16);
      if (targetIdx === selectedBookIdx && (Math.abs(dx) > commitThreshold || Math.abs(vx) > 0.25)) {
        const dir = dx < 0 || vx < -0.25 ? 1 : -1;
        targetIdx = clamp(selectedBookIdx + dir, 0, maxIdx);
      }
      const posVelocity = (-vx * 1000) / safeSpacing;
      animateShelfTo(targetIdx, posVelocity);
    } else if (Math.abs(shelfPosRef.current - selectedBookIdx) > 0.01) {
      animateShelfTo(selectedBookIdx);
    }
  };

  // Trackpad two-finger horizontal swipe (and Shift+Wheel) between journals on the shelf
  const handleShelfWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isOpen) return;
    const delta =
      Math.abs(e.deltaX) > Math.abs(e.deltaY)
        ? e.deltaX
        : e.shiftKey && Math.abs(e.deltaY) > 0
          ? e.deltaY
          : 0;
    if (delta === 0) return;

    const w = shelfWheelRef.current;
    const now = performance.now();
    if (now - w.lastSwitch < 360) return;
    w.accum += delta;
    if (Math.abs(w.accum) > 52) {
      const dir = w.accum > 0 ? 1 : -1;
      w.accum = 0;
      w.lastSwitch = now;
      setActivePopover('none');
      const nextIdx = clamp(selectedBookIdx + dir, 0, Math.max(0, sketchbooks.length - 1));
      if (nextIdx !== selectedBookIdx) animateShelfTo(nextIdx);
    }
  };

  // Live 1:1 Pointer Drag for Paper 3D Accordion Fold (defer capture until drag > 6px so fanned-sheet clicks work!)
  const handleBookPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (openProgress < 0.99 || openSubView !== 'book' || crumplingPage) return;
    if (turnRafRef.current) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('button') || targetEl.closest('[data-fan-sheet="true"]')) return;
    setActivePopover('none');
    pendingFlipTargetRef.current = null;

    dragRef.current = {
      active: true,
      captured: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      vx: 0,
      dir: 'none',
      progress: 0,
      moved: false,
    };
  };

  const handleBookPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instVx = (e.clientX - d.lastX) / dt;
    d.vx = d.vx * 0.55 + instVx * 0.45;
    d.lastX = e.clientX;
    d.lastTime = now;

    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 6) {
      d.moved = true;
      if (!d.captured) {
        d.captured = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }

    const dragSpan = pageW * 1.15;

    if (dx < -4 && spreadIdx < spreads.length - 1) {
      const p = clamp(-dx / dragSpan, 0, 0.995);
      d.dir = 'forward';
      d.progress = p;
      setTurnDir('forward');
      setTurnProgress(p);
    } else if (dx > 4 && spreadIdx > 0) {
      const p = clamp(dx / dragSpan, 0, 0.995);
      d.dir = 'backward';
      d.progress = p;
      setTurnDir('backward');
      setTurnProgress(p);
    } else if (d.dir !== 'none') {
      d.dir = 'none';
      d.progress = 0;
      setTurnDir('none');
      setTurnProgress(0);
    }
  };

  const handleBookPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    if (d.captured) {
      d.captured = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const dragSpan = Math.max(120, pageW * 1.15);
    const vx = performance.now() - d.lastTime > 90 ? 0 : d.vx;

    if (d.dir === 'forward') {
      const shouldCommit = d.progress > 0.16 || vx < -0.22;
      const progressVel = (-vx * 1000) / dragSpan;
      animateTurnWithSpring('forward', d.progress, shouldCommit, progressVel);
    } else if (d.dir === 'backward') {
      const shouldCommit = d.progress > 0.16 || vx > 0.22;
      const progressVel = (vx * 1000) / dragSpan;
      animateTurnWithSpring('backward', d.progress, shouldCommit, progressVel);
    } else if (!d.moved) {
      // Quick tap near outer edges turns page smoothly like Paper on iPad
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      if (relX > 0.68) flipNext();
      else if (relX < 0.32) flipPrev();
    }
  };

  // Trackpad two-finger horizontal scroll
  const wheelCooldownRef = useRef(0);
  const handleBookWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isOpen || openProgress < 0.99 || turnDir !== 'none' || openSubView !== 'book') return;
    if (Math.abs(e.deltaX) < 26 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = performance.now();
    if (now - wheelCooldownRef.current < 420) return;
    wheelCooldownRef.current = now;
    if (e.deltaX > 0) flipNext();
    else flipPrev();
  };

  // Admin: Insert fresh blank archival spread & immediately accordion-unfold onto it
  const handleAddBlankSpread = async () => {
    if (!activeBook || busyAction) return;
    setActivePopover('none');
    setBusyAction(true);
    setActionError(null);
    try {
      const existingPages = [...(activeBook.pages ?? [])].sort((a, b) => a.page_number - b.page_number);
      const maxPageNo = existingPages.reduce((m, p) => Math.max(m, p.page_number), 0);
      const nextOdd = maxPageNo % 2 === 0 ? maxPageNo + 1 : maxPageNo + 2;
      const spreadNum = Math.ceil(nextOdd / 2);

      const { error } = await supabase.from('sketchbook_pages').insert([
        {
          sketchbook_id: activeBook.id,
          page_number: nextOdd,
          image_url: 'blank:archival',
          title: `Blank Sheet ${spreadNum} (Left)`,
          medium: 'Archival Cold-Press Paper',
          page_bg: activePalette.paperStockColor,
          fit_mode: 'cover',
          layout_mode: 'single',
        },
        {
          sketchbook_id: activeBook.id,
          page_number: nextOdd + 1,
          image_url: 'blank:archival',
          title: `Blank Sheet ${spreadNum} (Right)`,
          medium: 'Archival Cold-Press Paper',
          page_bg: activePalette.paperStockColor,
          fit_mode: 'cover',
          layout_mode: 'single',
        },
      ]);
      if (error) throw error;
      const targetNewIdx = spreads.length;
      await onRefresh();
      // Smoothly accordion-unfold onto the newly created blank spread
      window.setTimeout(() => {
        pendingFlipTargetRef.current = targetNewIdx;
        if (targetNewIdx > spreadIdx) {
          animateTurnWithSpring('forward', 0, true, 1.1);
        }
      }, 60);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add blank page.');
    } finally {
      setBusyAction(false);
    }
  };

  // Admin: Delete active spread with Paper's 3D Low-Poly Origami Paper-Ball Crumple animation!
  const handleDeleteCurrentSpreadWithCrumple = async () => {
    const sp = spreads[spreadIdx];
    if (!activeBook || !sp || busyAction) return;
    const idsToDelete = [sp.left?.id, sp.right?.id].filter((id): id is string => Boolean(id));
    if (idsToDelete.length === 0) {
      setActivePopover('none');
      return;
    }

    setActivePopover('none');
    setBusyAction(true);
    setCrumplingPage(true);

    try {
      await new Promise((r) => window.setTimeout(r, 430));
      const { error } = await supabase.from('sketchbook_pages').delete().in('id', idsToDelete);
      if (error) throw error;
      await onRefresh();
      setSpreadIdx((prev) => Math.max(0, Math.min(prev, Math.max(0, spreads.length - 2))));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete page.');
    } finally {
      setCrumplingPage(false);
      setBusyAction(false);
    }
  };

  // Admin: Create new hardcover journal
  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookForm.title.trim()) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const { error } = await supabase.from('sketchbooks').insert({
        title: newBookForm.title.trim(),
        subtitle: newBookForm.subtitle.trim() || null,
        cover_color: newBookForm.cover_color,
        cover_image_url: newBookForm.cover_image_url.trim() || null,
        paper_tone: newBookForm.paper_tone,
        sort_order: sketchbooks.length + 1,
        is_published: true,
      });
      if (error) throw error;
      const newIdx = sketchbooks.length;
      setNewBookForm({
        title: '',
        subtitle: '',
        cover_color: PAPER_JOURNAL_PRESETS[0].coverColor,
        cover_image_url: '',
        paper_tone: PAPER_JOURNAL_PRESETS[0].paperTone,
      });
      setAddBookModalOpen(false);
      await onRefresh();
      animateShelfTo(newIdx);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create journal.');
    } finally {
      setBusyAction(false);
    }
  };

  // Admin: Duplicate active journal (matches Paper's ••• Duplicate action)
  const handleDuplicateBook = async () => {
    if (!activeBook || busyAction) return;
    setActivePopover('none');
    setBusyAction(true);
    try {
      const { error } = await supabase.from('sketchbooks').insert({
        title: `${activeBook.title} Copy`,
        subtitle: activeBook.subtitle,
        cover_color: activeBook.cover_color,
        cover_image_url: activeBook.cover_image_url,
        paper_tone: activeBook.paper_tone,
        sort_order: sketchbooks.length + 1,
        is_published: true,
      });
      if (error) throw error;
      await onRefresh();
      animateShelfTo(sketchbooks.length);
      flashToast(`Duplicated "${activeBook.title}"`);
    } finally {
      setBusyAction(false);
    }
  };

  const openEditBookModal = () => {
    if (!activeBook) return;
    setActivePopover('none');
    setEditBookForm({
      title: activeBook.title,
      subtitle: activeBook.subtitle || '',
      cover_color: activeBook.cover_color || '#1E2028',
      cover_image_url: activeBook.cover_image_url || '',
      paper_tone: activeBook.paper_tone || '#F7F4ED',
    });
    setEditBookModalOpen(true);
  };

  const handleUpdateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook || !editBookForm.title.trim()) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const { error } = await supabase
        .from('sketchbooks')
        .update({
          title: editBookForm.title.trim(),
          subtitle: editBookForm.subtitle.trim() || null,
          cover_color: editBookForm.cover_color,
          cover_image_url: editBookForm.cover_image_url.trim() || null,
          paper_tone: editBookForm.paper_tone,
        })
        .eq('id', activeBook.id);
      if (error) throw error;
      setEditBookModalOpen(false);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update journal.');
    } finally {
      setBusyAction(false);
    }
  };

  // Admin: Delete journal with Paper's Gravity Tilt-Drop Animation (ZERO window.confirm!)
  const handleDeleteBookWithGravityDrop = async () => {
    if (!activeBook || busyAction) return;
    setActivePopover('none');
    setBusyAction(true);
    const targetId = activeBook.id;
    setDeletingBookId(targetId);

    try {
      await new Promise((r) => window.setTimeout(r, 390));
      const { error } = await supabase.from('sketchbooks').delete().eq('id', targetId);
      if (error) throw error;
      const nextIdx = Math.max(0, selectedBookIdx - 1);
      await onRefresh();
      animateShelfTo(nextIdx);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete journal.');
    } finally {
      setDeletingBookId(null);
      setBusyAction(false);
    }
  };

  const handleShareSketchbook = async () => {
    setActivePopover('none');
    const url = `${window.location.origin}${window.location.pathname}#sketchbook`;
    try {
      await navigator.clipboard.writeText(url);
      flashToast('Sketchbook link copied');
    } catch {
      flashToast('Ready to share #sketchbook');
    }
  };

  // Canonical Active Accordion Pair (A, B) & Continuous Progress p in [0, 1]
  const currentSpread = spreads[spreadIdx] ?? { index: 0, left: null, right: null };
  const isTurning = turnDir !== 'none';
  const leftPairIdx = turnDir === 'backward' ? Math.max(0, spreadIdx - 1) : spreadIdx;
  const rightPairIdx = Math.min(spreads.length - 1, leftPairIdx + 1);
  const spreadA = spreads[leftPairIdx] ?? currentSpread;
  const spreadB = spreads[rightPairIdx] ?? null;

  const canonicalP =
    turnDir === 'forward' ? turnProgress : turnDir === 'backward' ? 1 - turnProgress : 0;

  const fold = useMemo(
    () => computeAccordionFold(isTurning ? canonicalP : 0, pageW, fanStep),
    [isTurning, canonicalP, pageW, fanStep],
  );

  // Stage 1 vs Stage 2 Open/Close decomposition
  const stage1T = openProgress < 0.36 ? easeInOutCubic(openProgress / 0.36) : 1;
  const stage2T = openProgress >= 0.36 ? easeOutQuart((openProgress - 0.36) / 0.64) : 0;
  const showButterflyBook = isOpen && openProgress >= 0.36;
  const fanBloom = showButterflyBook ? stage2T : 0;
  const wingOpenAngle = (1 - stage2T) * 84; // 84deg -> 0deg symmetric butterfly unfold

  const maxVisibleFan = viewportSize.w < 640 ? 3 : MAX_VISIBLE_FAN;

  // Fanned stack arrays — strictly C1 continuous at p=0 and p=1
  const leftFanSpreads = useMemo(() => {
    const arr: Array<{ spread: SpreadPair; depth: number }> = [];
    const maxIdx = isTurning ? leftPairIdx - 1 : spreadIdx - 1;
    const minIdx = Math.max(0, maxIdx - maxVisibleFan + 1);
    for (let s = minIdx; s <= maxIdx; s++) {
      const depth = isTurning ? leftPairIdx - s + canonicalP : spreadIdx - s;
      if (depth <= 0.01) continue;
      arr.push({ spread: spreads[s], depth });
    }
    return arr;
  }, [spreads, spreadIdx, isTurning, leftPairIdx, canonicalP, maxVisibleFan]);

  const rightFanSpreads = useMemo(() => {
    const arr: Array<{ spread: SpreadPair; depth: number }> = [];
    const minIdx = isTurning ? rightPairIdx + 1 : spreadIdx + 1;
    const maxIdx = Math.min(spreads.length - 1, minIdx + maxVisibleFan - 1);
    for (let s = maxIdx; s >= minIdx; s--) {
      const depth = isTurning ? s - leftPairIdx - canonicalP : s - spreadIdx;
      if (depth <= 0.01) continue;
      arr.push({ spread: spreads[s], depth });
    }
    return arr;
  }, [spreads, spreadIdx, isTurning, leftPairIdx, rightPairIdx, canonicalP, maxVisibleFan]);

  // Effective fanned count on each side for Board Rim visibility & Stepped Floor Shadow
  const leftEffectiveCount = isTurning ? leftPairIdx + canonicalP : spreadIdx;
  const rightEffectiveCount = isTurning
    ? spreads.length - 1 - leftPairIdx - canonicalP
    : spreads.length - 1 - spreadIdx;

  // Hardcover binding rim peeks out cleanly when on first/last spread (or 1-page journal)
  const leftRimOpacity = clamp(1 - Math.max(0, leftEffectiveCount - 0.15) * 1.4, 0, 1);
  const rightRimOpacity = clamp(1 - Math.max(0, rightEffectiveCount - 0.15) * 1.4, 0, 1);

  const paperStock = activePalette.paperStockColor;
  const pageCount = activeBook?.pages?.length ?? 0;
  const spreadCountLabel = `${pageCount} ${pageCount === 1 ? 'Page' : 'Pages'}`;

  // Popover items for Bottom Dock
  const morePopoverItems: PaperBubbleItem[] = !isOpen
    ? isAdmin
      ? [
          { label: 'Customize Cover', onClick: openEditBookModal },
          { label: 'Duplicate Journal', onClick: () => void handleDuplicateBook() },
          {
            label: 'Journal Info',
            onClick: () => {
              setActivePopover('none');
              setDetailsOpen(true);
            },
          },
        ]
      : [
          { label: 'Open Journal', onClick: () => triggerOpenBook() },
          {
            label: 'Journal Info',
            onClick: () => {
              setActivePopover('none');
              setDetailsOpen(true);
            },
          },
          { label: 'Copy Link', onClick: () => void handleShareSketchbook() },
        ]
    : [
        {
          label: 'Artwork Notes',
          onClick: () => {
            setActivePopover('none');
            setDetailsOpen(true);
          },
        },
        {
          label: 'Inspect Full Resolution',
          onClick: () => {
            setActivePopover('none');
            setZoomSide('spread');
          },
        },
        {
          label: openSubView === 'grid' ? '3D Book View' : 'Pages Grid Overview',
          onClick: () => {
            setActivePopover('none');
            setOpenSubView((v) => (v === 'grid' ? 'book' : 'grid'));
          },
        },
        ...(isAdmin
          ? [
              {
                label: 'Scan & Align Drawing',
                onClick: () => {
                  setActivePopover('none');
                  setScanStudioOpen(true);
                },
              },
            ]
          : []),
      ];

  const addPopoverItems: PaperBubbleItem[] = [
    {
      label: 'New Blank Page',
      disabled: busyAction,
      onClick: () => void handleAddBlankSpread(),
    },
    {
      label: 'Scan / Upload Drawing',
      onClick: () => {
        setActivePopover('none');
        setScanStudioOpen(true);
      },
    },
  ];

  return (
    <div
      ref={stageContainerRef}
      className="relative min-h-[calc(100svh-7rem)] flex flex-col items-center justify-between gap-2 pb-24 md:pb-6 select-none"
    >
      {/* Subtle Open-Book Focus Vignette over Native Rusheru Backdrop */}
      {openProgress > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 pointer-events-none"
          style={{
            opacity: openProgress * 0.22,
            background: 'radial-gradient(circle at 50% 45%, transparent 25%, rgba(0, 0, 0, 0.55) 100%)',
          }}
        />
      )}

      {/* Subtle Floating Toast Feedback */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-white text-[#1A1C24] text-xs font-semibold shadow-[0_12px_30px_rgba(8,10,22,0.35)]"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          CLEAN HEADER: Theme-Aware Centered Title & Page Count + Open Controls
          ===================================================================== */}
      <div className="relative z-20 w-full max-w-4xl grid grid-cols-[112px_1fr_112px] items-center px-1 pt-0.5">
        {/* Top-Left Circular Controls (Shown only when journal is open) */}
        <div className="flex items-center justify-start gap-2.5">
          {isOpen && (
            <>
              <button
                type="button"
                onClick={triggerCloseBook}
                aria-label="Close journal and return to shelf"
                title="Close to Shelf"
                className="paper-circle-chrome"
              >
                <Books size={18} weight="regular" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (openSubView === 'grid') setOpenSubView('book');
                  else triggerCloseBook();
                }}
                aria-label={openSubView === 'grid' ? 'Switch to 3D book view' : 'Close journal'}
                title={openSubView === 'grid' ? '3D Book View' : '3D Book View (Click to Close)'}
                className="paper-circle-chrome"
                data-active={openSubView === 'book' ? 'true' : 'false'}
              >
                <BookOpen size={18} weight="regular" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePopover('none');
                  setOpenSubView((v) => (v === 'grid' ? 'book' : 'grid'));
                }}
                aria-label="Toggle pages grid overview"
                title="Pages Grid Overview"
                className="paper-circle-chrome"
                data-active={openSubView === 'grid' ? 'true' : 'false'}
              >
                <SquaresFour size={18} weight="regular" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {/* Centered Cross-Fading Title & Page Count */}
        <div className="text-center min-w-0 px-2">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeBook ? activeBook.id : 'empty'}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.14 }}
              className="space-y-0.5"
            >
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)] truncate">
                {activeBook ? activeBook.title : 'Sketchbook'}
              </h1>
              <p className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-medium text-[var(--ink-secondary)] tabular-nums">
                <NoteBlank size={13} aria-hidden="true" />
                <span>{activeBook ? spreadCountLabel : 'No journals yet'}</span>
                {isOpen && openSubView === 'book' && spreads.length > 1 && (
                  <span className="opacity-65">· {spreadIdx + 1}/{spreads.length}</span>
                )}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Top-Right Circular Controls (Shown only when journal is open) */}
        <div className="flex items-center justify-end gap-2.5">
          {isOpen && activeBook && (
            <>
              <button
                type="button"
                onClick={() => setZoomSide('spread')}
                aria-label="Inspect spread in full resolution"
                title="Full-Resolution Zoom"
                className="paper-circle-chrome"
              >
                <ArrowsOutSimple size={18} weight="regular" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                aria-label="Spread artwork notes"
                title="Spread Notes & Medium"
                className="paper-circle-chrome"
              >
                <List size={18} weight="regular" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline error notice if any Supabase action fails */}
      {actionError && (
        <div
          role="alert"
          className="relative z-30 px-4 py-2 rounded-full bg-red-500/90 text-white text-xs font-medium shadow-lg"
        >
          {actionError}
        </div>
      )}

      {/* =====================================================================
          MAIN PAPER 3D STAGE (Shelf -> Spine-Turn -> Butterfly Open / Grid)
          ===================================================================== */}
      {loading ? (
        <div className="relative z-10 w-[260px] h-[350px] rounded-[20px] bg-white/10 animate-pulse my-auto" />
      ) : !activeBook ? (
        <div className="relative z-10 rounded-[28px] bg-white/10 backdrop-blur-md border border-white/15 p-10 text-center space-y-4 my-auto text-white">
          <p className="text-base font-medium">No sketchbooks published yet.</p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAddBookModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full bg-white text-[#1A1C24] font-semibold text-sm cursor-pointer"
            >
              <Plus size={18} aria-hidden="true" />
              <span>Create First Journal</span>
            </button>
          )}
        </div>
      ) : isOpen && openSubView === 'grid' ? (
        /* -------------------------------------------------------------------
           STATE C: PAPER SPREADS THUMBNAIL GRID OVERVIEW
           ------------------------------------------------------------------- */
        <div className="relative z-10 w-full flex-1 flex flex-col justify-center">
          <PaperSpreadsGrid
            spreads={spreads}
            activeSpreadIdx={spreadIdx}
            paperTone={paperStock}
            boardRimColor={activePalette.boardRimColor}
            onSelectSpread={(idx) => {
              setSpreadIdx(idx);
              setOpenSubView('book');
            }}
          />
        </div>
      ) : !showButterflyBook ? (
        /* -------------------------------------------------------------------
           STATE A & STAGE 1: 1:1 DRAGGABLE 3D HARDCOVER SHELF + SPINE-TURN
           ------------------------------------------------------------------- */
        <div
          className="paper-book-scene relative z-10 w-full flex-1 flex items-center justify-center py-2"
          style={{ minHeight: Math.max(coverH + 74, 340), touchAction: 'pan-y' }}
          onPointerDown={handleShelfPointerDown}
          onPointerMove={handleShelfPointerMove}
          onPointerUp={handleShelfPointerUp}
          onPointerCancel={handleShelfPointerUp}
          onWheel={handleShelfWheel}
          onDragStart={(e) => e.preventDefault()}
        >
          {/* Dynamic Desk Shadow during Stage 1 Spine-Turn */}
          {isOpen && (
            <PaperDeskShadow
              openProgress={openProgress}
              pageW={pageW}
              pageH={pageH}
              coverW={coverW}
              coverH={coverH}
              fanStep={fanStep}
              leftFanCount={0}
              rightFanCount={0}
              ridgePeakX={0}
              ridgeLiftRatio={0}
            />
          )}

          <div
            className="relative w-full flex items-center justify-center"
            style={{ height: coverH + 24, transformStyle: 'preserve-3d' }}
          >
            {sketchbooks.map((book, idx) => {
              // Continuous spring-driven shelf position (zero Framer Motion keyframe resets!)
              const pos = isOpen ? idx - selectedBookIdx : idx - shelfPos;
              const absPos = Math.abs(pos);
              if (absPos > 3.2) return null;

              const isCenter = idx === selectedBookIdx;
              const palette = resolveJournalPalette(book);
              const isDeleting = deletingBookId === book.id;
              const bookThickness = clamp(10 + Math.min(14, (book.pages?.length ?? 2) * 0.9), 10, 22);

              const restScale = 1 - 0.12 * Math.min(1, absPos);
              const restOpacity = (1 - 0.22 * Math.min(1, absPos)) * clamp(3 - absPos, 0, 1);

              // Neighboring covers glide cleanly offscreen during Stage 1 open
              const neighborSlide = !isCenter && isOpen ? Math.sign(pos) * stage1T * 380 : 0;
              const neighborOpacity = !isCenter && isOpen ? restOpacity * (1 - stage1T) : restOpacity;

              // Active center book performs true 3D spine-turn (0deg -> -86deg) while matching open height
              const centerRotateY = isCenter && isOpen ? -stage1T * 86 : 0;
              const centerScaleY = isCenter && isOpen ? lerp(1, pageH / coverH, stage1T) : restScale;
              const centerScaleX = isCenter && isOpen ? lerp(1, pageW / coverW, stage1T) : restScale;

              const targetX = pos * shelfSpacing + neighborSlide;
              const dynamicZ = isCenter && isOpen ? 35 : Math.round(30 - absPos * 10);

              return (
                <div
                  key={book.id}
                  className="absolute"
                  style={{
                    width: coverW,
                    height: coverH,
                    zIndex: dynamicZ,
                    opacity: isDeleting ? 0 : neighborOpacity,
                    transformStyle: isOpen ? 'preserve-3d' : 'flat',
                    transform: isDeleting
                      ? `translate3d(${(targetX + 36).toFixed(1)}px, 560px, 0) rotate(20deg) scale(0.94)`
                      : `translate3d(${targetX.toFixed(1)}px, 0, 0) scale(${centerScaleX.toFixed(4)}, ${centerScaleY.toFixed(4)})`,
                    transition: isDeleting
                      ? 'transform 380ms cubic-bezier(0.36, 0, 0.66, -0.56), opacity 340ms ease-in'
                      : 'none',
                    pointerEvents: absPos > 2.5 ? 'none' : 'auto',
                  }}
                >
                  {/* True 3D Hardcover Box (Side slabs shown during Stage 1 spine-turn; clean front cover on shelf!) */}
                  <div
                    role="button"
                    tabIndex={isCenter ? 0 : -1}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isCenter) triggerOpenBook();
                        else animateShelfTo(idx);
                      }
                    }}
                    onClick={() => {
                      if (shelfDragRef.current.moved || isOpen || isDeleting) return;
                      if (isCenter) triggerOpenBook();
                      else animateShelfTo(idx);
                    }}
                    aria-label={isCenter ? `Open ${book.title}` : `Select ${book.title}`}
                    className="relative w-full h-full cursor-pointer outline-none"
                    style={{
                      transformStyle: isOpen ? 'preserve-3d' : 'flat',
                      transform: isOpen ? `rotateY(${centerRotateY.toFixed(2)}deg)` : 'none',
                    }}
                  >
                    {/* 3D Side Slabs (only mounted during 3D Spine-Turn open/close so closed shelf covers stay crisp) */}
                    {isOpen && (
                      <>
                        {/* BACK HARDCOVER BOARD */}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            borderRadius: '5px 18px 18px 5px',
                            backgroundColor: palette.spineColor,
                            transform: `translateZ(${(-bookThickness / 2).toFixed(1)}px)`,
                          }}
                        />

                        {/* PAPER-BLOCK FORE-EDGE (seen edge-on during the spine-turn) */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-[5px] bottom-[5px]"
                          style={{
                            right: 0,
                            width: bookThickness,
                            transformOrigin: 'right center',
                            transform: `translateZ(${(bookThickness / 2 - 1).toFixed(1)}px) rotateY(-90deg)`,
                            background:
                              'repeating-linear-gradient(90deg, #F8F7F2 0px, #F8F7F2 2px, #DCD8CE 2px, #DCD8CE 3px)',
                            borderTop: `2.5px solid ${palette.spineColor}`,
                            borderBottom: `2.5px solid ${palette.spineColor}`,
                            borderRadius: '2px',
                          }}
                        />

                        {/* SPINE THICKNESS STRIP (exact cover_color) */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0"
                          style={{
                            width: bookThickness,
                            transformOrigin: 'left center',
                            transform: `translateZ(${(bookThickness / 2).toFixed(1)}px) rotateY(90deg)`,
                            backgroundColor: palette.spineColor,
                          }}
                        />
                      </>
                    )}

                    {/* FRONT COVER — original Rusheru style (no colored spine band) */}
                    <div
                      className="relative w-full h-full overflow-hidden"
                      style={{
                        borderRadius: '5px 18px 18px 5px',
                        backgroundColor: palette.coverColor,
                        transform: isOpen ? `translateZ(${(bookThickness / 2).toFixed(1)}px)` : 'none',
                        boxShadow: isCenter
                          ? '0 32px 60px -18px rgba(0,0,0,0.55), 0 10px 24px -10px rgba(0,0,0,0.34), inset 0 1px 0 rgba(255,255,255,0.16)'
                          : '0 18px 36px -14px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)',
                      }}
                    >
                      {book.cover_image_url && (
                        <img
                          src={book.cover_image_url}
                          alt=""
                          draggable={false}
                          data-pin-nopin="true"
                          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                        />
                      )}

                      {/* Subtle tonal vignette for legibility */}
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: book.cover_image_url
                            ? 'linear-gradient(180deg, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.02) 55%, rgba(0,0,0,0.62) 100%)'
                            : 'linear-gradient(160deg, rgba(255,255,255,0.07) 0%, rgba(0,0,0,0.22) 100%)',
                        }}
                      />

                      {/* Bound spine crease groove */}
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-5 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(255,255,255,0.2) 0%, rgba(0,0,0,0.36) 52%, rgba(255,255,255,0.14) 76%, transparent 100%)',
                        }}
                      />

                      {/* Minimal cover label (bottom left) */}
                      <span className="absolute inset-x-0 bottom-0 p-5 pl-7 text-white pointer-events-none">
                        <span className="block text-base sm:text-lg font-semibold leading-tight drop-shadow-sm">
                          {book.title}
                        </span>
                        {book.subtitle && (
                          <span className="block text-[11px] text-white/75 mt-0.5 truncate">
                            {book.subtitle}
                          </span>
                        )}
                      </span>

                      {/* Top-right circular cover settings badge (Admin only) */}
                      {isAdmin && isCenter && !isOpen && (
                        <button
                          type="button"
                          data-cover-badge="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditBookModal();
                          }}
                          aria-label={`Customize ${book.title} cover`}
                          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/55 backdrop-blur-md text-white/95 flex items-center justify-center border border-white/15 hover:bg-black/75 transition cursor-pointer z-30"
                        >
                          <SlidersHorizontal size={15} weight="bold" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : isMobileBook ? (
        /* -------------------------------------------------------------------
           MOBILE 3D PAGE-FLIP SKETCHBOOK
           Single 2-sided 3D turning leaf (0deg -> -180deg) over stable base pages:
           - Real 3D page turn on iPhone & Android
           - Zero mid-flip mount/unmount, zero z-fighting, zero center seam
           ------------------------------------------------------------------- */
        <div
          className="paper-book-scene relative z-10 w-full flex-1 flex items-center justify-center py-2"
          style={{ minHeight: pageH + 44, touchAction: 'none' }}
          onPointerDown={handleBookPointerDown}
          onPointerMove={handleBookPointerMove}
          onPointerUp={handleBookPointerUp}
          onPointerCancel={handleBookPointerUp}
        >
          {/* Hardcover outer frame + lightweight shadow */}
          <div
            className="relative"
            style={{
              width: pageW * 2,
              height: pageH,
              transformStyle: 'preserve-3d',
            }}
          >
            {/* Subtle page stack thickness cues on left & right */}
            {spreadIdx > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[4px] bottom-[4px] -left-[5px] w-[5px] rounded-l-[6px]"
                style={{
                  background: 'linear-gradient(90deg, #CFC9BA 0%, #ECE8DE 100%)',
                  boxShadow: '-2px 4px 10px rgba(10,12,24,0.2)',
                }}
              />
            )}
            {spreadIdx < spreads.length - 1 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[4px] bottom-[4px] -right-[5px] w-[5px] rounded-r-[6px]"
                style={{
                  background: 'linear-gradient(270deg, #CFC9BA 0%, #ECE8DE 100%)',
                  boxShadow: '2px 4px 10px rgba(10,12,24,0.2)',
                }}
              />
            )}

            {/* Base Left Page */}
            <div
              onDoubleClick={() => {
                if (!isTurning) setZoomSide('left');
              }}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: pageW + 0.5,
                height: pageH,
                transform: 'translate3d(0, 0, 0)',
              }}
            >
              <PaperSheetFace
                page={isTurning && spreadB ? spreadA.left : currentSpread.left}
                side="left"
                paperTone={paperStock}
                compact
              />
            </div>

            {/* Base Right Page */}
            <div
              onDoubleClick={() => {
                if (!isTurning) setZoomSide('right');
              }}
              style={{
                position: 'absolute',
                top: 0,
                left: pageW - 0.5,
                width: pageW + 0.5,
                height: pageH,
                transform: 'translate3d(0, 0, 0)',
              }}
            >
              <PaperSheetFace
                page={isTurning && spreadB ? spreadB.right : currentSpread.right}
                side="right"
                paperTone={paperStock}
                compact
              />
            </div>

            {/* Single 2-Sided 3D Turning Leaf (0deg -> -180deg around center spine) */}
            {isTurning && spreadB && (
              <div
                aria-hidden="true"
                className="pointer-events-none"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: pageW - 0.5,
                  width: pageW + 0.5,
                  height: pageH,
                  transformOrigin: 'left center',
                  transformStyle: 'preserve-3d',
                  transform: `translate3d(0, 0, 2px) rotateY(${(-canonicalP * 180).toFixed(2)}deg)`,
                }}
              >
                {/* Front Face (spreadA.right) */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    WebkitBackfaceVisibility: 'hidden',
                    backfaceVisibility: 'hidden',
                  }}
                >
                  <PaperSheetFace
                    page={spreadA.right}
                    side="right"
                    paperTone={paperStock}
                    slopeShade={Math.sin(canonicalP * Math.PI) * 0.22}
                    compact
                  />
                </div>

                {/* Back Face (spreadB.left, rotated 180deg) */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    WebkitBackfaceVisibility: 'hidden',
                    backfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                >
                  <PaperSheetFace
                    page={spreadB.left}
                    side="left"
                    paperTone={paperStock}
                    slopeShade={Math.sin(canonicalP * Math.PI) * 0.22}
                    compact
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* -------------------------------------------------------------------
           STATE B & STAGE 2: SYMMETRIC BUTTERFLY OPEN + 3D ACCORDION BOOK (/\)
           ------------------------------------------------------------------- */
        <div
          className="paper-book-scene relative z-10 w-full flex-1 flex items-center justify-center py-3 sm:py-4"
          style={{ minHeight: pageH + 74, touchAction: 'none' }}
          onPointerDown={handleBookPointerDown}
          onPointerMove={handleBookPointerMove}
          onPointerUp={handleBookPointerUp}
          onPointerCancel={handleBookPointerUp}
          onWheel={handleBookWheel}
        >
          {/* Dynamic 3D Floor Shadow (Lightweight on Mobile, Full Stepped SVG on Desktop) */}
          <PaperDeskShadow
            openProgress={openProgress}
            pageW={pageW}
            pageH={pageH}
            coverW={coverW}
            coverH={coverH}
            fanStep={fanStep}
            leftFanCount={Math.round(leftEffectiveCount)}
            rightFanCount={Math.round(rightEffectiveCount)}
            ridgePeakX={isTurning ? fold.ridgePeakX : 0}
            ridgeLiftRatio={isTurning ? fold.ridgeLiftRatio : 0}
            lightweight={isMobileBook}
          />

          {/* 3D Origami Paper-Ball Crumple Overlay on Page Delete */}
          <AnimatePresence>
            {crumplingPage && <PaperOrigamiCrumple size={Math.round(pageH * 0.72)} />}
          </AnimatePresence>

          {/* 3D Book Container — NO overflow:hidden, NO filter, NO opacity<1 so preserve-3d stays genuine! */}
          <div
            className="relative"
            style={{
              width: pageW * 2,
              height: pageH,
              transformStyle: 'preserve-3d',
              cursor: isTurning ? 'grabbing' : 'grab',
            }}
          >
            {/* ===============================================================
                LEFT BUTTERFLY WING (Hardcover Rim + Left Fan Stack + A.left)
                Flattened transform when fully open to avoid iOS Safari nested preserve-3d bugs
                =============================================================== */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: pageW,
                height: pageH,
                transformOrigin: 'right center',
                transformStyle: 'preserve-3d',
                transform: wingOpenAngle > 0.05 ? `rotateY(${wingOpenAngle.toFixed(2)}deg)` : 'none',
              }}
            >
              {/* LEFT HARDCOVER BINDING BOARD RIM (Visible on Spread 1, matching Paper!) */}
              {leftRimOpacity > 0.02 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none"
                  style={{
                    position: 'absolute',
                    top: -2.5,
                    bottom: -2.5,
                    left: -5,
                    right: 0,
                    borderRadius: '22px 0 0 22px',
                    backgroundColor: activePalette.boardRimColor,
                    opacity: leftRimOpacity,
                    transformOrigin: 'right center',
                    transform: `translate3d(${(isTurning ? fold.xA : 0).toFixed(1)}px, 0, -24px) rotateY(${restTilt}deg)`,
                    boxShadow:
                      'inset 2px 0 0 rgba(255,255,255,0.28), inset 0 -2px 0 rgba(0,0,0,0.22)',
                  }}
                />
              )}

              {/* LEFT FANNED STACK (Previously Turned Spreads — Bright Tactile Ivory Edges!) */}
              {leftFanSpreads.map(({ spread, depth }) => {
                const effDepth = depth * fanBloom;
                const scale = Math.max(0.86, 1 - Math.max(0, effDepth - 0.85) * 0.022);
                const shiftX = -effDepth * fanStep;
                const shiftZ = -16 - effDepth * 10;
                return (
                  <div
                    key={`left-fan-${spread.index}`}
                    data-fan-sheet="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      flipToSpread(spread.index);
                    }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: pageW + 1,
                      height: pageH,
                      transformOrigin: 'right center',
                      WebkitBackfaceVisibility: 'hidden',
                      backfaceVisibility: 'hidden',
                      transform: `translate3d(${shiftX.toFixed(1)}px, 0, ${shiftZ.toFixed(1)}px) scale(${scale.toFixed(4)}) rotateY(${restTilt}deg)`,
                      cursor: 'pointer',
                    }}
                  >
                    <PaperSheetFace
                      page={spread.left}
                      side="left"
                      paperTone={paperStock}
                      stackDim={Math.min(0.13, effDepth * 0.028)}
                      isFanned
                    />
                  </div>
                );
              })}

              {/* ACTIVE LEFT BASE PANEL (spreadA.left — Sealed center seam, level height!) */}
              <div
                onDoubleClick={() => setZoomSide('left')}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: pageW + 1,
                  height: pageH,
                  transformOrigin: 'right center',
                  WebkitBackfaceVisibility: 'hidden',
                  backfaceVisibility: 'hidden',
                  transform: `translate3d(${(isTurning ? fold.xA : 0).toFixed(1)}px, 0, ${(isTurning ? -4 - canonicalP * 6 : 0).toFixed(2)}px) rotateY(${restTilt}deg)`,
                }}
              >
                <PaperSheetFace
                  page={spreadA.left}
                  side="left"
                  paperTone={paperStock}
                  stackDim={isTurning ? canonicalP * 0.03 : 0}
                  castShadow={isTurning && fold.castOnLeft > 0.005 ? 'from-right' : 'none'}
                  castShadowOpacity={isTurning ? fold.castOnLeft : 0}
                />
              </div>
            </div>

            {/* ===============================================================
                RIGHT BUTTERFLY WING (Hardcover Rim + Right Fan Stack + B.right or A.right)
                Flattened transform when fully open to avoid iOS Safari nested preserve-3d bugs
                =============================================================== */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: pageW,
                width: pageW,
                height: pageH,
                transformOrigin: 'left center',
                transformStyle: 'preserve-3d',
                transform: wingOpenAngle > 0.05 ? `rotateY(${(-wingOpenAngle).toFixed(2)}deg)` : 'none',
              }}
            >
              {/* RIGHT HARDCOVER BINDING BOARD RIM (Visible on Last Spread, matching Paper!) */}
              {rightRimOpacity > 0.02 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none"
                  style={{
                    position: 'absolute',
                    top: -2.5,
                    bottom: -2.5,
                    left: 0,
                    right: -5,
                    borderRadius: '0 22px 22px 0',
                    backgroundColor: activePalette.boardRimColor,
                    opacity: rightRimOpacity,
                    transformOrigin: 'left center',
                    transform: `translate3d(${(isTurning ? fold.xB : 0).toFixed(1)}px, 0, -24px) rotateY(${-restTilt}deg)`,
                    boxShadow:
                      'inset -2px 0 0 rgba(255,255,255,0.28), inset 0 -2px 0 rgba(0,0,0,0.22)',
                  }}
                />
              )}

              {/* RIGHT FANNED STACK (Upcoming Spreads — Bright Tactile Ivory Edges!) */}
              {rightFanSpreads.map(({ spread, depth }) => {
                const effDepth = depth * fanBloom;
                const scale = Math.max(0.86, 1 - Math.max(0, effDepth - 0.85) * 0.022);
                const shiftX = effDepth * fanStep;
                const shiftZ = -16 - effDepth * 10;
                return (
                  <div
                    key={`right-fan-${spread.index}`}
                    data-fan-sheet="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      flipToSpread(spread.index);
                    }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: -0.5,
                      width: pageW + 1,
                      height: pageH,
                      transformOrigin: 'left center',
                      WebkitBackfaceVisibility: 'hidden',
                      backfaceVisibility: 'hidden',
                      transform: `translate3d(${shiftX.toFixed(1)}px, 0, ${shiftZ.toFixed(1)}px) scale(${scale.toFixed(4)}) rotateY(${-restTilt}deg)`,
                      cursor: 'pointer',
                    }}
                  >
                    <PaperSheetFace
                      page={spread.right}
                      side="right"
                      paperTone={paperStock}
                      stackDim={Math.min(0.13, effDepth * 0.028)}
                      isFanned
                    />
                  </div>
                );
              })}

              {/* STABLE RIGHT BASE PAGE (never unmounts on flip end -> zero Safari flicker!) */}
              <div
                onDoubleClick={() => {
                  if (!isTurning) setZoomSide('right');
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: -0.5,
                  width: pageW + 1,
                  height: pageH,
                  transformOrigin: 'left center',
                  WebkitBackfaceVisibility: 'hidden',
                  backfaceVisibility: 'hidden',
                  transform:
                    isTurning && spreadB
                      ? `translate3d(${fold.xB.toFixed(1)}px, 0, ${(-4 - (1 - canonicalP) * 6).toFixed(2)}px) rotateY(${-restTilt}deg)`
                      : `translate3d(0, 0, 0) rotateY(${-restTilt}deg)`,
                }}
              >
                <PaperSheetFace
                  page={isTurning && spreadB ? spreadB.right : currentSpread.right}
                  side="right"
                  paperTone={paperStock}
                  stackDim={isTurning && spreadB ? (1 - canonicalP) * 0.03 : 0}
                  castShadow={isTurning && spreadB && fold.castOnRight > 0.005 ? 'from-left' : 'none'}
                  castShadowOpacity={isTurning && spreadB ? fold.castOnRight : 0}
                />
              </div>
            </div>

            {/* ===============================================================
                COUPLED 3D ACCORDION TENT-FOLD RIDGE (/\) PANELS (Active Turning)
                - Clean +6px Z separation from base pages eliminates iOS Safari z-fighting
                =============================================================== */}
            {isTurning && spreadB && fold.showARight && (
              <div
                aria-hidden="true"
                className="pointer-events-none"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: pageW - 0.5,
                  width: pageW + 1,
                  height: pageH,
                  transformOrigin: 'left center',
                  transformStyle: isMobileBook ? 'flat' : 'preserve-3d',
                  WebkitBackfaceVisibility: 'hidden',
                  backfaceVisibility: 'hidden',
                  transform: `translate3d(${fold.xA.toFixed(1)}px, 0, 6px) rotateY(${(-fold.thetaA).toFixed(2)}deg)`,
                }}
              >
                <PaperSheetFace
                  page={spreadA.right}
                  side="right"
                  paperTone={paperStock}
                  slopeShade={fold.shadeARight}
                  showThicknessEdge={!isMobileBook}
                />
              </div>
            )}

            {isTurning && spreadB && fold.showBLeft && (
              <div
                aria-hidden="true"
                className="pointer-events-none"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: pageW + 1,
                  height: pageH,
                  transformOrigin: 'right center',
                  transformStyle: isMobileBook ? 'flat' : 'preserve-3d',
                  WebkitBackfaceVisibility: 'hidden',
                  backfaceVisibility: 'hidden',
                  transform: `translate3d(${fold.xB.toFixed(1)}px, 0, 6px) rotateY(${fold.thetaB.toFixed(2)}deg)`,
                }}
              >
                <PaperSheetFace
                  page={spreadB.left}
                  side="left"
                  paperTone={paperStock}
                  slopeShade={fold.shadeBLeft}
                  showThicknessEdge={!isMobileBook}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          PAPER iOS ICONIC WHITE CIRCULAR BOTTOM DOCK (With Pointer Popovers!)
          ===================================================================== */}
      {activeBook && (
        <div className="relative z-30 flex flex-col items-center gap-2 pt-1">
          <div className="flex items-center justify-center gap-3.5 sm:gap-4">
            {/* 1. MORE (•••) BUTTON + POPOVER */}
            <div className="relative">
              <AnimatePresence>
                {activePopover === 'more' && (
                  <PaperBubblePopover
                    items={morePopoverItems}
                    onClose={() => setActivePopover('none')}
                    minWidth={196}
                  />
                )}
              </AnimatePresence>
              <button
                type="button"
                onClick={() => setActivePopover((p) => (p === 'more' ? 'none' : 'more'))}
                aria-label="More options"
                title="More Options"
                className="paper-action-dot"
              >
                <DotsThree size={24} weight="bold" aria-hidden="true" />
              </button>
            </div>

            {/* 2. EXPORT / SHARE BUTTON (Paper's exact box-with-up-arrow icon!) */}
            <button
              type="button"
              onClick={() => {
                if (isOpen) setZoomSide('spread');
                else void handleShareSketchbook();
              }}
              aria-label={isOpen ? 'Inspect or export current spread' : 'Share sketchbook link'}
              title={isOpen ? 'Inspect Spread' : 'Share Sketchbook'}
              className="paper-action-dot"
            >
              <Export size={21} weight="regular" aria-hidden="true" />
            </button>

            {/* 3. DELETE BUTTON (Admin only) + RED POINTER POPOVER (NO window.confirm!) */}
            {isAdmin && (
              <div className="relative">
                <AnimatePresence>
                  {activePopover === 'delete' && (
                    <PaperBubblePopover
                      items={[
                        {
                          label: isOpen ? 'Delete Page' : 'Delete',
                          danger: true,
                          disabled: busyAction,
                          onClick: () => {
                            if (isOpen) void handleDeleteCurrentSpreadWithCrumple();
                            else void handleDeleteBookWithGravityDrop();
                          },
                        },
                      ]}
                      onClose={() => setActivePopover('none')}
                      minWidth={isOpen ? 168 : 148}
                    />
                  )}
                </AnimatePresence>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setActivePopover((p) => (p === 'delete' ? 'none' : 'delete'))}
                  aria-label={isOpen ? 'Delete current page' : `Delete ${activeBook.title}`}
                  title={isOpen ? 'Delete Page' : 'Delete Journal'}
                  className="paper-action-dot"
                >
                  <Trash size={20} weight="regular" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* 4. ADD (+) BUTTON (Admin) OR OPEN BOOK (Visitor on shelf) */}
            {isAdmin ? (
              <div className="relative">
                <AnimatePresence>
                  {activePopover === 'add' && isOpen && (
                    <PaperBubblePopover
                      items={addPopoverItems}
                      onClose={() => setActivePopover('none')}
                      minWidth={198}
                    />
                  )}
                </AnimatePresence>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    if (!isOpen) {
                      setActivePopover('none');
                      setAddBookModalOpen(true);
                    } else {
                      setActivePopover((p) => (p === 'add' ? 'none' : 'add'));
                    }
                  }}
                  aria-label={isOpen ? 'Add new page' : 'Create new journal'}
                  title={isOpen ? 'Add Page' : 'New Journal'}
                  className="paper-action-dot"
                >
                  <Plus size={22} weight="bold" aria-hidden="true" />
                </button>
              </div>
            ) : !isOpen ? (
              <button
                type="button"
                onClick={() => triggerOpenBook()}
                aria-label={`Open ${activeBook.title}`}
                title="Open Journal"
                className="paper-action-dot"
              >
                <BookOpen size={20} weight="regular" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* =====================================================================
          SPREAD DETAILS / NOTES SHEET
          ===================================================================== */}
      {detailsOpen && activeBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailsOpen(false)}
        >
          <div
            className="liquid-glass-strong rounded-[26px] max-w-lg w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
                {isOpen ? `Page ${spreadIdx + 1} Notes` : activeBook.title}
              </h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close details"
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer text-[var(--ink-primary)]"
              >
                <X size={19} />
              </button>
            </div>

            {isOpen ? (
              <div className="space-y-3">
                {([
                  ['Left Half', currentSpread.left],
                  ['Right Half', currentSpread.right],
                ] as const).map(([label, pg]) => (
                  <div
                    key={label}
                    className="rounded-[16px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-1"
                  >
                    <p className="text-xs font-medium text-[var(--ink-muted)]">
                      {label} {pg ? `· Sheet ${pg.page_number}` : ''}
                    </p>
                    {pg && !isBlankPageUrl(pg.image_url) ? (
                      <>
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {pg.title || `Study ${pg.page_number}`}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {[pg.medium, pg.date_sketched].filter(Boolean).join(' · ')}
                        </p>
                        {pg.notes && <p className="text-xs text-[var(--ink-secondary)] pt-1">{pg.notes}</p>}
                      </>
                    ) : (
                      <p className="text-xs text-[var(--ink-muted)]">Blank 300gsm cold-press sheet</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--ink-secondary)]">
                {activeBook.subtitle || 'Curated studio sketchbook.'} Contains {spreadCountLabel}.
              </p>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SEAMLESS FULL-RESOLUTION DRAWING ZOOM VIEWER (Spread / Left / Right)
          ===================================================================== */}
      {zoomSide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomSide(null)}
        >
          <div
            className="archival-mat rounded-[26px] max-w-4xl w-full max-h-[90svh] overflow-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const targetPage = zoomSide === 'left' ? currentSpread.left : currentSpread.right;
              const isFullSpreadView = zoomSide === 'spread';
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setZoomSide('spread')}
                        className="min-h-[36px] px-3.5 rounded-full text-xs font-medium cursor-pointer"
                        style={{
                          background: isFullSpreadView ? 'var(--pill-active-bg)' : 'var(--bg-ground)',
                          color: isFullSpreadView ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                        }}
                      >
                        Full Spread
                      </button>
                      {currentSpread.left && !isBlankPageUrl(currentSpread.left.image_url) && (
                        <button
                          type="button"
                          onClick={() => setZoomSide('left')}
                          className="min-h-[36px] px-3.5 rounded-full text-xs font-medium cursor-pointer"
                          style={{
                            background: zoomSide === 'left' ? 'var(--pill-active-bg)' : 'var(--bg-ground)',
                            color: zoomSide === 'left' ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                          }}
                        >
                          Left Page
                        </button>
                      )}
                      {currentSpread.right && !isBlankPageUrl(currentSpread.right.image_url) && (
                        <button
                          type="button"
                          onClick={() => setZoomSide('right')}
                          className="min-h-[36px] px-3.5 rounded-full text-xs font-medium cursor-pointer"
                          style={{
                            background: zoomSide === 'right' ? 'var(--pill-active-bg)' : 'var(--bg-ground)',
                            color: zoomSide === 'right' ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                          }}
                        >
                          Right Page
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setZoomSide(null)}
                      aria-label="Close zoom viewer"
                      className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-ground)] text-[var(--ink-primary)] cursor-pointer"
                    >
                      <X size={19} />
                    </button>
                  </div>

                  {isFullSpreadView ? (
                    <div className="rounded-[20px] overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.3)] aspect-[1.52/1] flex">
                      <div className="w-1/2 h-full">
                        <PaperSheetFace page={currentSpread.left} side="left" paperTone={paperStock} />
                      </div>
                      <div className="w-1/2 h-full -ml-[0.5px]">
                        <PaperSheetFace page={currentSpread.right} side="right" paperTone={paperStock} />
                      </div>
                    </div>
                  ) : targetPage && !isBlankPageUrl(targetPage.image_url) ? (
                    <>
                      <div className="rounded-[16px] overflow-hidden bg-[#121316] flex items-center justify-center">
                        <img
                          src={targetPage.image_url}
                          alt={targetPage.title || 'Sketchbook artwork'}
                          data-pin-nopin="true"
                          className="max-h-[65svh] w-auto object-contain"
                        />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
                          {targetPage.title || `Sketch Page ${targetPage.page_number}`}
                        </h2>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {[targetPage.medium, targetPage.date_sketched].filter(Boolean).join(' · ')}
                        </p>
                        {targetPage.notes && (
                          <p className="text-sm text-[var(--ink-secondary)] pt-1">{targetPage.notes}</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[var(--ink-muted)] py-8 text-center">Blank archival sheet.</p>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* =====================================================================
          ADMIN MODAL: SCAN & STRAIGHTEN DRAWING STUDIO
          ===================================================================== */}
      {scanStudioOpen && activeBook && (
        <SketchbookScanStudioModal
          book={activeBook}
          currentSpreadPages={currentSpread}
          onClose={() => setScanStudioOpen(false)}
          onSaved={async () => {
            const prevCount = spreads.length;
            await onRefresh();
            // If a new spread was appended, smoothly advance toward it
            window.setTimeout(() => {
              if (isOpen && prevCount >= 1) {
                pendingFlipTargetRef.current = prevCount;
              }
            }, 80);
          }}
        />
      )}

      {/* =====================================================================
          ADMIN MODAL: CREATE NEW HARDCOVER JOURNAL (With Paper Presets!)
          ===================================================================== */}
      {addBookModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setAddBookModalOpen(false)}
        >
          <form
            onSubmit={handleCreateBook}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-strong rounded-[28px] max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--ink-primary)]">Create Hardcover Journal</h2>
              <button
                type="button"
                onClick={() => setAddBookModalOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer text-[var(--ink-primary)]"
              >
                <X size={19} />
              </button>
            </div>
            <input
              type="text"
              placeholder="Journal Title"
              value={newBookForm.title}
              onChange={(e) => setNewBookForm((b) => ({ ...b, title: e.target.value }))}
              className="ios-input"
              required
            />
            <input
              type="text"
              placeholder="Short Subtitle"
              value={newBookForm.subtitle}
              onChange={(e) => setNewBookForm((b) => ({ ...b, subtitle: e.target.value }))}
              className="ios-input"
            />

            {/* Paper Signature Hardcover & Spine Presets */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--ink-secondary)]">Cover &amp; Paper Presets</p>
              <div className="grid grid-cols-6 gap-2">
                {PAPER_JOURNAL_PRESETS.map((preset) => {
                  const selected =
                    newBookForm.cover_color.toLowerCase() === preset.coverColor.toLowerCase() &&
                    newBookForm.paper_tone.toLowerCase() === preset.paperTone.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      onClick={() =>
                        setNewBookForm((b) => ({
                          ...b,
                          cover_color: preset.coverColor,
                          paper_tone: preset.paperTone,
                        }))
                      }
                      className={`h-11 rounded-[10px] overflow-hidden flex cursor-pointer transition-transform hover:scale-105 ${
                        selected ? 'ring-2 ring-[var(--accent-gold)] ring-offset-2 ring-offset-[var(--bg-paper)]' : 'border border-black/15'
                      }`}
                    >
                      <span className="w-3/5 h-full" style={{ backgroundColor: preset.coverColor }} />
                      <span className="w-2/5 h-full" style={{ backgroundColor: preset.paperTone }} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="ios-btn-glass w-full cursor-pointer">
                <UploadSimple size={16} aria-hidden="true" />
                <span>Optional Cover Artwork</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await uploadStudioAsset(f, 'sketchbook-covers');
                    setNewBookForm((b) => ({ ...b, cover_image_url: url }));
                  }}
                />
              </label>
              <input
                type="text"
                placeholder="Or paste cover image URL"
                value={newBookForm.cover_image_url}
                onChange={(e) => setNewBookForm((b) => ({ ...b, cover_image_url: e.target.value }))}
                className="ios-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Cover Color</span>
                <input
                  type="color"
                  value={newBookForm.cover_color}
                  onChange={(e) => setNewBookForm((b) => ({ ...b, cover_color: e.target.value }))}
                  className="w-full h-11 rounded-[12px] cursor-pointer"
                />
              </label>
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Paper Tone</span>
                <input
                  type="color"
                  value={newBookForm.paper_tone}
                  onChange={(e) => setNewBookForm((b) => ({ ...b, paper_tone: e.target.value }))}
                  className="w-full h-11 rounded-[12px] cursor-pointer"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddBookModalOpen(false)} className="ios-btn-glass">
                Cancel
              </button>
              <button type="submit" disabled={busyAction} className="ios-btn-primary">
                Create Journal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          ADMIN MODAL: CUSTOMIZE SELECTED JOURNAL COVER
          ===================================================================== */}
      {editBookModalOpen && activeBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditBookModalOpen(false)}
        >
          <form
            onSubmit={handleUpdateBook}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-strong rounded-[28px] max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--ink-primary)]">Customize Journal Cover</h2>
              <button
                type="button"
                onClick={() => setEditBookModalOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer text-[var(--ink-primary)]"
              >
                <X size={19} />
              </button>
            </div>
            <input
              type="text"
              placeholder="Journal Title"
              value={editBookForm.title}
              onChange={(e) => setEditBookForm((b) => ({ ...b, title: e.target.value }))}
              className="ios-input"
              required
            />
            <input
              type="text"
              placeholder="Subtitle"
              value={editBookForm.subtitle}
              onChange={(e) => setEditBookForm((b) => ({ ...b, subtitle: e.target.value }))}
              className="ios-input"
            />

            {/* Paper Signature Hardcover & Spine Presets */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--ink-secondary)]">Cover &amp; Paper Presets</p>
              <div className="grid grid-cols-6 gap-2">
                {PAPER_JOURNAL_PRESETS.map((preset) => {
                  const selected =
                    editBookForm.cover_color.toLowerCase() === preset.coverColor.toLowerCase() &&
                    editBookForm.paper_tone.toLowerCase() === preset.paperTone.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      onClick={() =>
                        setEditBookForm((b) => ({
                          ...b,
                          cover_color: preset.coverColor,
                          paper_tone: preset.paperTone,
                        }))
                      }
                      className={`h-11 rounded-[10px] overflow-hidden flex cursor-pointer transition-transform hover:scale-105 ${
                        selected ? 'ring-2 ring-[var(--accent-gold)] ring-offset-2 ring-offset-[var(--bg-paper)]' : 'border border-black/15'
                      }`}
                    >
                      <span className="w-3/5 h-full" style={{ backgroundColor: preset.coverColor }} />
                      <span className="w-2/5 h-full" style={{ backgroundColor: preset.paperTone }} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="ios-btn-glass w-full cursor-pointer">
                <UploadSimple size={16} aria-hidden="true" />
                <span>Upload New Cover Art</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await uploadStudioAsset(f, 'sketchbook-covers');
                    setEditBookForm((b) => ({ ...b, cover_image_url: url }));
                  }}
                />
              </label>
              <input
                type="text"
                placeholder="Cover image URL (leave blank for solid cloth cover)"
                value={editBookForm.cover_image_url}
                onChange={(e) => setEditBookForm((b) => ({ ...b, cover_image_url: e.target.value }))}
                className="ios-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Cover Color</span>
                <input
                  type="color"
                  value={editBookForm.cover_color}
                  onChange={(e) => setEditBookForm((b) => ({ ...b, cover_color: e.target.value }))}
                  className="w-full h-11 rounded-[12px] cursor-pointer"
                />
              </label>
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Paper Tone</span>
                <input
                  type="color"
                  value={editBookForm.paper_tone}
                  onChange={(e) => setEditBookForm((b) => ({ ...b, paper_tone: e.target.value }))}
                  className="w-full h-11 rounded-[12px] cursor-pointer"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditBookModalOpen(false)} className="ios-btn-glass">
                Cancel
              </button>
              <button type="submit" disabled={busyAction} className="ios-btn-primary">
                Save Cover
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
