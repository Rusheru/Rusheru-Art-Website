import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  BookOpen,
  Camera,
  Check,
  FlipHorizontal,
  GridFour,
  ImageSquare,
  MagicWand,
  NoteBlank,
  SlidersHorizontal,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import type { Sketchbook, SketchbookPage } from '../../types/cms';
import { supabase, uploadStudioAsset } from '../../lib/supabase';

export type StudioLayoutChoice = 'full-spread' | 'independent-pair' | 'single-page';
export type ScanPreset = 'original' | 'clean-scan' | 'warm-vellum' | 'charcoal';

interface SheetTransform {
  src: string | null;
  zoom: number;
  rotation: number; // total degrees (includes 90deg steps + fine straighten)
  flipX: boolean;
  panX: number; // normalized -1..1 relative to canvas width
  panY: number; // normalized -1..1 relative to canvas height
  preset: ScanPreset;
  paperBg: string;
  title: string;
  medium: string;
  notes: string;
}

function makeEmptySheet(defaultBg: string): SheetTransform {
  return {
    src: null,
    zoom: 1,
    rotation: 0,
    flipX: false,
    panX: 0,
    panY: 0,
    preset: 'clean-scan',
    paperBg: defaultBg,
    title: '',
    medium: 'Graphite on Vellum',
    notes: '',
  };
}

const STUDIO_QUICK_PICKS = [
  { label: 'Family Portrait', url: './assets/works/rmc-2026-1125-01.png' },
  {
    label: 'Group Photo',
    url: 'https://hjueysbuefukzhgualvu.supabase.co/storage/v1/object/public/artworks/uploads/1798390700922-Untitled__Flyer__A4____5_.png',
  },
  { label: 'Vellum Sketch', url: './assets/sketch-backdrop.png' },
  { label: 'Atelier Mark', url: './assets/brand-avatar.png' },
];

const SCAN_PRESETS: Array<{ id: ScanPreset; label: string; filter: string }> = [
  { id: 'original', label: 'Original Photo', filter: 'none' },
  {
    id: 'clean-scan',
    label: 'Clean Paper Scan',
    filter: 'brightness(1.09) contrast(1.2) saturate(0.82)',
  },
  {
    id: 'warm-vellum',
    label: 'Warm Vellum',
    filter: 'brightness(1.06) contrast(1.16) sepia(0.14) saturate(0.88)',
  },
  {
    id: 'charcoal',
    label: 'Deep Charcoal',
    filter: 'grayscale(1) brightness(1.05) contrast(1.34)',
  },
];

function getCssFilter(preset: ScanPreset): string {
  return SCAN_PRESETS.find((p) => p.id === preset)?.filter ?? 'none';
}

function drawAlignedSheetToCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sheet: SheetTransform,
  targetW: number,
  targetH: number,
) {
  ctx.save();
  ctx.fillStyle = sheet.paperBg || '#F7F4ED';
  ctx.fillRect(0, 0, targetW, targetH);

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw > 0 && ih > 0) {
    // Base cover scale so zoom=1 nicely fills the paper frame
    const baseScale = Math.max(targetW / iw, targetH / ih);
    const drawW = iw * baseScale * sheet.zoom;
    const drawH = ih * baseScale * sheet.zoom;

    ctx.translate(targetW / 2 + sheet.panX * targetW, targetH / 2 + sheet.panY * targetH);
    ctx.rotate((sheet.rotation * Math.PI) / 180);
    if (sheet.flipX) ctx.scale(-1, 1);

    ctx.filter = getCssFilter(sheet.preset);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for alignment preview.'));
    img.src = src;
  });
}

function canvasToFile(canvas: HTMLCanvasElement, filename: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to render drawing image.'));
          return;
        }
        resolve(new File([blob], filename, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.92,
    );
  });
}

interface SketchbookScanStudioModalProps {
  book: Sketchbook;
  currentSpreadPages?: { left: SketchbookPage | null; right: SketchbookPage | null } | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function SketchbookScanStudioModal({
  book,
  currentSpreadPages,
  onClose,
  onSaved,
}: SketchbookScanStudioModalProps) {
  const defaultPaper = book.paper_tone || '#F7F4ED';
  const [layoutChoice, setLayoutChoice] = useState<StudioLayoutChoice>('full-spread');
  const [placement, setPlacement] = useState<'append' | 'replace'>('append');
  const [activeSide, setActiveSide] = useState<'left' | 'right'>('left');

  const [spreadSheet, setSpreadSheet] = useState<SheetTransform>(() => makeEmptySheet(defaultPaper));
  const [leftSheet, setLeftSheet] = useState<SheetTransform>(() => makeEmptySheet(defaultPaper));
  const [rightSheet, setRightSheet] = useState<SheetTransform>(() => makeEmptySheet(defaultPaper));

  const [showGrid, setShowGrid] = useState(true);
  const [isAdjustingAngle, setIsAdjustingAngle] = useState(false);

  // Live Camera Scanner State
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Canvas & Drag Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imgVersion, setImgVersion] = useState(0);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Determine currently edited SheetTransform
  const activeSheet =
    layoutChoice === 'full-spread'
      ? spreadSheet
      : layoutChoice === 'single-page'
        ? leftSheet
        : activeSide === 'left'
          ? leftSheet
          : rightSheet;

  const updateActiveSheet = useCallback(
    (updater: (prev: SheetTransform) => SheetTransform) => {
      if (layoutChoice === 'full-spread') {
        setSpreadSheet(updater);
      } else if (layoutChoice === 'single-page') {
        setLeftSheet(updater);
      } else if (activeSide === 'left') {
        setLeftSheet(updater);
      } else {
        setRightSheet(updater);
      }
    },
    [layoutChoice, activeSide],
  );

  // Preload image elements whenever src changes (skip blank: placeholder URLs)
  useEffect(() => {
    const urls = [spreadSheet.src, leftSheet.src, rightSheet.src].filter(
      (u): u is string => typeof u === 'string' && u.length > 0 && !u.startsWith('blank:'),
    );
    urls.forEach((url) => {
      if (loadedImgsRef.current.has(url)) return;
      loadImageElement(url)
        .then((img) => {
          loadedImgsRef.current.set(url, img);
          setImgVersion((v) => v + 1);
        })
        .catch(() => {
          // ignore
        });
    });
  }, [spreadSheet.src, leftSheet.src, rightSheet.src]);

  // Render live interactive preview onto <canvas>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isTwoPagePreview = layoutChoice !== 'single-page';
    const w = isTwoPagePreview ? 960 : 520;
    const h = isTwoPagePreview ? 624 : 676;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);

    if (layoutChoice === 'full-spread') {
      ctx.fillStyle = spreadSheet.paperBg || defaultPaper;
      ctx.fillRect(0, 0, w, h);
      if (spreadSheet.src) {
        const img = loadedImgsRef.current.get(spreadSheet.src);
        if (img) drawAlignedSheetToCanvas(ctx, img, spreadSheet, w, h);
      }
      // Subtle center spine fold line so user aligns the physical fold cleanly
      const grad = ctx.createLinearGradient(w / 2 - 22, 0, w / 2 + 22, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.48, 'rgba(0,0,0,0.14)');
      grad.addColorStop(0.52, 'rgba(255,255,255,0.2)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(w / 2 - 22, 0, 44, h);
    } else if (layoutChoice === 'independent-pair') {
      const half = w / 2;
      // Left half
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, half, h);
      ctx.clip();
      ctx.fillStyle = leftSheet.paperBg || defaultPaper;
      ctx.fillRect(0, 0, half, h);
      if (leftSheet.src) {
        const img = loadedImgsRef.current.get(leftSheet.src);
        if (img) drawAlignedSheetToCanvas(ctx, img, leftSheet, half, h);
      }
      ctx.restore();

      // Right half
      ctx.save();
      ctx.beginPath();
      ctx.rect(half, 0, half, h);
      ctx.clip();
      ctx.translate(half, 0);
      ctx.fillStyle = rightSheet.paperBg || defaultPaper;
      ctx.fillRect(0, 0, half, h);
      if (rightSheet.src) {
        const img = loadedImgsRef.current.get(rightSheet.src);
        if (img) drawAlignedSheetToCanvas(ctx, img, rightSheet, half, h);
      }
      ctx.restore();

      // Center crease & active half highlight
      const grad = ctx.createLinearGradient(half - 18, 0, half + 18, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.48, 'rgba(0,0,0,0.14)');
      grad.addColorStop(0.52, 'rgba(255,255,255,0.2)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(half - 18, 0, 36, h);

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(activeSide === 'left' ? 2 : half + 2, 2, half - 4, h - 4);
    } else {
      ctx.fillStyle = leftSheet.paperBg || defaultPaper;
      ctx.fillRect(0, 0, w, h);
      if (leftSheet.src) {
        const img = loadedImgsRef.current.get(leftSheet.src);
        if (img) drawAlignedSheetToCanvas(ctx, img, leftSheet, w, h);
      }
    }

    // Alignment leveling grid (for straightening crooked scans / photos)
    if (showGrid || isAdjustingAngle) {
      ctx.save();
      ctx.strokeStyle = isAdjustingAngle ? 'rgba(212, 175, 55, 0.55)' : 'rgba(20, 20, 22, 0.14)';
      ctx.lineWidth = 1;
      const cols = isTwoPagePreview ? 6 : 3;
      const rows = 4;
      for (let c = 1; c < cols; c++) {
        const x = (w / cols) * c;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let r = 1; r < rows; r++) {
        const y = (h / rows) * r;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      if (isTwoPagePreview) {
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.85)';
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [
    layoutChoice,
    spreadSheet,
    leftSheet,
    rightSheet,
    activeSide,
    showGrid,
    isAdjustingAngle,
    defaultPaper,
    imgVersion,
  ]);

  // Stop webcam cleanly whenever camera closes or modal unmounts
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCameraScanner = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera preview is unavailable on this browser. Use Upload or mobile Camera Capture below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraError('Camera permission was declined or no camera was detected. You can upload a photo directly instead.');
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const cap = document.createElement('canvas');
    cap.width = video.videoWidth;
    cap.height = video.videoHeight;
    const ctx = cap.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = cap.toDataURL('image/jpeg', 0.94);
    updateActiveSheet((prev) => ({
      ...prev,
      src: dataUrl,
      zoom: 1,
      rotation: 0,
      panX: 0,
      panY: 0,
    }));
    stopCamera();
  };

  const loadLocalFile = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateActiveSheet((prev) => ({
          ...prev,
          src: reader.result as string,
          zoom: 1,
          rotation: 0,
          panX: 0,
          panY: 0,
          title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  // Pointer drag to pan drawing directly on canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (layoutChoice === 'independent-pair') {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickedSide = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
      if (clickedSide !== activeSide) {
        setActiveSide(clickedSide);
        return;
      }
    }
    if (!activeSheet.src) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: activeSheet.panX,
      origPanY: activeSheet.panY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragStateRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const refW = layoutChoice === 'independent-pair' ? rect.width / 2 : rect.width;
    const dx = (e.clientX - d.startX) / refW;
    const dy = (e.clientY - d.startY) / rect.height;
    updateActiveSheet((prev) => ({
      ...prev,
      panX: Math.max(-1.2, Math.min(1.2, d.origPanX + dx)),
      panY: Math.max(-1.2, Math.min(1.2, d.origPanY + dy)),
    }));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!activeSheet.src) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    updateActiveSheet((prev) => ({
      ...prev,
      zoom: Math.max(0.4, Math.min(3, Number((prev.zoom + delta).toFixed(2)))),
    }));
  };

  // Fit whole drawing inside paper without cropping edges
  const applyFitInside = () => {
    if (!activeSheet.src) return;
    const img = loadedImgsRef.current.get(activeSheet.src);
    if (!img) return;
    const isTwoPage = layoutChoice === 'full-spread';
    const targetW = isTwoPage ? 960 : 520;
    const targetH = isTwoPage ? 624 : 676;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const coverScale = Math.max(targetW / iw, targetH / ih);
    const containScale = Math.min(targetW / iw, targetH / ih);
    const fitZoom = Math.max(0.4, Number((containScale / coverScale).toFixed(2)));
    updateActiveSheet((prev) => ({ ...prev, zoom: fitZoom, panX: 0, panY: 0 }));
  };

  // Split integer 90deg steps vs fine straighten (-45..+45)
  const baseQuarterTurn = Math.round(activeSheet.rotation / 90) * 90;
  const fineAngle = Number((activeSheet.rotation - baseQuarterTurn).toFixed(2));

  // Bake high-res canvas(es) & upload into Supabase Storage + sketchbook_pages
  const handleSaveToSketchbook = async () => {
    setErrorMsg(null);
    if (layoutChoice === 'full-spread' && !spreadSheet.src) {
      setErrorMsg('Please upload or scan a drawing first.');
      return;
    }
    if (layoutChoice === 'single-page' && !leftSheet.src) {
      setErrorMsg('Please upload or scan a drawing for this page.');
      return;
    }
    if (layoutChoice === 'independent-pair' && !leftSheet.src && !rightSheet.src) {
      setErrorMsg('Please upload or scan at least one drawing (Left or Right page).');
      return;
    }

    setSaving(true);
    try {
      const existingPages = [...(book.pages ?? [])].sort((a, b) => a.page_number - b.page_number);
      const maxPageNo = existingPages.reduce((m, p) => Math.max(m, p.page_number), 0);

      // Helper to ensure full-spread or paired insertion always starts on an ODD page number so Left & Right stay paired!
      const nextOddPageNo = maxPageNo % 2 === 0 ? maxPageNo + 1 : maxPageNo + 2;

      if (layoutChoice === 'full-spread') {
        const img = await loadImageElement(spreadSheet.src!);
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = 2200;
        fullCanvas.height = 1430;
        const fullCtx = fullCanvas.getContext('2d')!;
        drawAlignedSheetToCanvas(fullCtx, img, spreadSheet, 2200, 1430);

        // Slice cleanly at exact 50% spine into Left Half & Right Half (zero gap!)
        const leftCanvas = document.createElement('canvas');
        leftCanvas.width = 1100;
        leftCanvas.height = 1430;
        leftCanvas.getContext('2d')!.drawImage(fullCanvas, 0, 0, 1100, 1430, 0, 0, 1100, 1430);

        const rightCanvas = document.createElement('canvas');
        rightCanvas.width = 1100;
        rightCanvas.height = 1430;
        rightCanvas.getContext('2d')!.drawImage(fullCanvas, 1100, 0, 1100, 1430, 0, 0, 1100, 1430);

        const stamp = Date.now();
        const [leftFile, rightFile] = await Promise.all([
          canvasToFile(leftCanvas, `spread-${stamp}-left.jpg`),
          canvasToFile(rightCanvas, `spread-${stamp}-right.jpg`),
        ]);
        const [leftUrl, rightUrl] = await Promise.all([
          uploadStudioAsset(leftFile, 'sketchbook'),
          uploadStudioAsset(rightFile, 'sketchbook'),
        ]);

        const baseTitle = spreadSheet.title.trim() || `Full Spread ${Math.ceil(nextOddPageNo / 2)}`;
        const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

        if (placement === 'replace' && currentSpreadPages && (currentSpreadPages.left || currentSpreadPages.right)) {
          const leftNum = currentSpreadPages.left?.page_number ?? nextOddPageNo;
          const rightNum = currentSpreadPages.right?.page_number ?? leftNum + 1;
          if (currentSpreadPages.left) {
            await supabase
              .from('sketchbook_pages')
              .update({
                image_url: leftUrl,
                title: `${baseTitle} (Left)`,
                medium: spreadSheet.medium || 'Graphite on Vellum',
                notes: spreadSheet.notes || null,
                page_bg: spreadSheet.paperBg,
                fit_mode: 'cover',
                crop_position: '50% 50%',
                layout_mode: 'single',
              })
              .eq('id', currentSpreadPages.left.id);
          } else {
            await supabase.from('sketchbook_pages').insert({
              sketchbook_id: book.id,
              page_number: leftNum,
              image_url: leftUrl,
              title: `${baseTitle} (Left)`,
              medium: spreadSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: spreadSheet.notes || null,
              page_bg: spreadSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            });
          }

          if (currentSpreadPages.right) {
            await supabase
              .from('sketchbook_pages')
              .update({
                image_url: rightUrl,
                title: `${baseTitle} (Right)`,
                medium: spreadSheet.medium || 'Graphite on Vellum',
                notes: spreadSheet.notes || null,
                page_bg: spreadSheet.paperBg,
                fit_mode: 'cover',
                crop_position: '50% 50%',
                layout_mode: 'single',
              })
              .eq('id', currentSpreadPages.right.id);
          } else {
            await supabase.from('sketchbook_pages').insert({
              sketchbook_id: book.id,
              page_number: rightNum,
              image_url: rightUrl,
              title: `${baseTitle} (Right)`,
              medium: spreadSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: spreadSheet.notes || null,
              page_bg: spreadSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            });
          }
        } else {
          const { error } = await supabase.from('sketchbook_pages').insert([
            {
              sketchbook_id: book.id,
              page_number: nextOddPageNo,
              image_url: leftUrl,
              title: `${baseTitle} (Left)`,
              medium: spreadSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: spreadSheet.notes || null,
              page_bg: spreadSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            },
            {
              sketchbook_id: book.id,
              page_number: nextOddPageNo + 1,
              image_url: rightUrl,
              title: `${baseTitle} (Right)`,
              medium: spreadSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: spreadSheet.notes || null,
              page_bg: spreadSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            },
          ]);
          if (error) throw error;
        }
      } else if (layoutChoice === 'single-page') {
        const img = await loadImageElement(leftSheet.src!);
        const singleCanvas = document.createElement('canvas');
        singleCanvas.width = 1100;
        singleCanvas.height = 1430;
        drawAlignedSheetToCanvas(singleCanvas.getContext('2d')!, img, leftSheet, 1100, 1430);
        const file = await canvasToFile(singleCanvas, `page-${Date.now()}.jpg`);
        const url = await uploadStudioAsset(file, 'sketchbook');
        const nextNum = maxPageNo + 1;
        const { error } = await supabase.from('sketchbook_pages').insert({
          sketchbook_id: book.id,
          page_number: nextNum,
          image_url: url,
          title: leftSheet.title.trim() || `Study Page ${nextNum}`,
          medium: leftSheet.medium || 'Graphite on Vellum',
          date_sketched: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          notes: leftSheet.notes || null,
          page_bg: leftSheet.paperBg,
          fit_mode: 'cover',
          crop_position: '50% 50%',
          layout_mode: 'single',
        });
        if (error) throw error;
      } else {
        // Independent Left + Right Pair
        const rowsToInsert: Array<Record<string, unknown>> = [];
        const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        const stamp = Date.now();

        const bakeOne = async (sheet: SheetTransform, suffix: string) => {
          const img = await loadImageElement(sheet.src!);
          const c = document.createElement('canvas');
          c.width = 1100;
          c.height = 1430;
          drawAlignedSheetToCanvas(c.getContext('2d')!, img, sheet, 1100, 1430);
          const f = await canvasToFile(c, `indep-${stamp}-${suffix}.jpg`);
          return uploadStudioAsset(f, 'sketchbook');
        };

        if (leftSheet.src) {
          const leftUrl = await bakeOne(leftSheet, 'L');
          if (placement === 'replace' && currentSpreadPages?.left) {
            await supabase
              .from('sketchbook_pages')
              .update({
                image_url: leftUrl,
                title: leftSheet.title.trim() || currentSpreadPages.left.title,
                medium: leftSheet.medium || 'Graphite on Vellum',
                notes: leftSheet.notes || null,
                page_bg: leftSheet.paperBg,
                fit_mode: 'cover',
                layout_mode: 'single',
              })
              .eq('id', currentSpreadPages.left.id);
          } else {
            rowsToInsert.push({
              sketchbook_id: book.id,
              page_number: nextOddPageNo,
              image_url: leftUrl,
              title: leftSheet.title.trim() || `Study Page ${nextOddPageNo}`,
              medium: leftSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: leftSheet.notes || null,
              page_bg: leftSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            });
          }
        }

        if (rightSheet.src) {
          const rightUrl = await bakeOne(rightSheet, 'R');
          if (placement === 'replace' && currentSpreadPages?.right) {
            await supabase
              .from('sketchbook_pages')
              .update({
                image_url: rightUrl,
                title: rightSheet.title.trim() || currentSpreadPages.right.title,
                medium: rightSheet.medium || 'Graphite on Vellum',
                notes: rightSheet.notes || null,
                page_bg: rightSheet.paperBg,
                fit_mode: 'cover',
                layout_mode: 'single',
              })
              .eq('id', currentSpreadPages.right.id);
          } else {
            rowsToInsert.push({
              sketchbook_id: book.id,
              page_number: leftSheet.src ? nextOddPageNo + 1 : maxPageNo + 1,
              image_url: rightUrl,
              title: rightSheet.title.trim() || `Study Page ${leftSheet.src ? nextOddPageNo + 1 : maxPageNo + 1}`,
              medium: rightSheet.medium || 'Graphite on Vellum',
              date_sketched: dateLabel,
              notes: rightSheet.notes || null,
              page_bg: rightSheet.paperBg,
              fit_mode: 'cover',
              crop_position: '50% 50%',
              layout_mode: 'single',
            });
          }
        }

        if (rowsToInsert.length > 0) {
          const { error } = await supabase.from('sketchbook_pages').insert(rowsToInsert);
          if (error) throw error;
        }
      }

      await onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save drawing to sketchbook.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-studio-title"
      onClick={onClose}
    >
      <div
        className="liquid-glass-strong rounded-[28px] max-w-5xl w-full max-h-[94svh] overflow-y-auto p-4 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="scan-studio-title" className="text-lg sm:text-xl font-semibold text-[var(--ink-primary)]">
              Scan &amp; Align Drawing Studio — {book.title}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Scan via camera or upload a photo, straighten and align it across a full 2-page spread or independent pages.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner studio"
            className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-ground)] border border-[var(--border-hairline)] cursor-pointer"
          >
            <X size={19} />
          </button>
        </div>

        {/* Mode Switcher: Full 2-Page Spread vs Independent Pages */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            {(
              [
                ['full-spread', 'Full 2-Page Spread (Left + Right)', BookOpen],
                ['independent-pair', '2 Independent Drawings (Left & Right)', ImageSquare],
                ['single-page', 'Single Next Page', NoteBlank],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = layoutChoice === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLayoutChoice(id)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
                  style={{
                    background: active ? 'var(--pill-active-bg)' : 'transparent',
                    color: active ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {currentSpreadPages && layoutChoice !== 'single-page' && (
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setPlacement('append')}
                className="min-h-[34px] px-3 rounded-full cursor-pointer border border-[var(--border-hairline)]"
                style={{
                  background: placement === 'append' ? 'var(--accent-gold-soft)' : 'transparent',
                  color: 'var(--ink-primary)',
                }}
              >
                Add New Spread
              </button>
              <button
                type="button"
                onClick={() => setPlacement('replace')}
                className="min-h-[34px] px-3 rounded-full cursor-pointer border border-[var(--border-hairline)]"
                style={{
                  background: placement === 'replace' ? 'var(--accent-gold-soft)' : 'transparent',
                  color: 'var(--ink-primary)',
                }}
              >
                Replace Current Spread
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-[14px] p-3 text-xs bg-red-500/12 border border-red-500/30 text-[var(--status-danger)]">
            {errorMsg}
          </div>
        )}
        {cameraError && (
          <div className="rounded-[14px] p-3 text-xs bg-amber-500/12 border border-amber-500/30 text-[var(--ink-primary)]">
            {cameraError}
          </div>
        )}

        {/* Main 2-Column Interactive Alignment Studio */}
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left: Live Alignment Canvas / Camera Scanner */}
          <div className="lg:col-span-7 space-y-3">
            {layoutChoice === 'independent-pair' && (
              <div className="flex items-center justify-center gap-2">
                {(['left', 'right'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setActiveSide(side)}
                    className="min-h-[36px] px-4 rounded-full text-xs font-semibold cursor-pointer border border-[var(--border-hairline)]"
                    style={{
                      background: activeSide === side ? 'var(--pill-active-bg)' : 'var(--bg-elevated)',
                      color: activeSide === side ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                    }}
                  >
                    {side === 'left'
                      ? `Editing Left Page ${leftSheet.src ? '✓' : ''}`
                      : `Editing Right Page ${rightSheet.src ? '✓' : ''}`}
                  </button>
                ))}
              </div>
            )}

            {cameraOpen ? (
              <div className="relative rounded-[20px] overflow-hidden bg-black aspect-[16/10] border border-[var(--border-strong)]">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                {/* Viewfinder Alignment Guide */}
                <div
                  aria-hidden="true"
                  className="absolute inset-6 border-2 border-dashed border-white/75 rounded-[14px] pointer-events-none flex items-center justify-center"
                >
                  {layoutChoice === 'full-spread' && <div className="w-px h-full bg-amber-300/80" />}
                </div>
                <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3">
                  <button type="button" onClick={captureFromCamera} className="ios-btn-primary">
                    <Camera size={18} aria-hidden="true" />
                    <span>Capture Scan</span>
                  </button>
                  <button type="button" onClick={stopCamera} className="ios-btn-glass">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  loadLocalFile(e.dataTransfer.files?.[0]);
                }}
                className="relative rounded-[20px] p-3 bg-[#121316] border border-[var(--border-hairline)] flex flex-col items-center justify-center"
              >
                <canvas
                  ref={canvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  onWheel={handleCanvasWheel}
                  className="max-w-full max-h-[420px] w-auto h-auto rounded-[14px] shadow-2xl touch-none"
                  style={{ cursor: activeSheet.src ? 'grab' : 'default' }}
                />

                {!activeSheet.src && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                    <div className="liquid-glass-strong rounded-[20px] px-5 py-4 max-w-xs space-y-1.5">
                      <p className="text-sm font-semibold text-[var(--ink-primary)]">
                        {layoutChoice === 'full-spread'
                          ? 'Upload or Scan Full 2-Page Spread'
                          : layoutChoice === 'independent-pair'
                            ? `Upload or Scan ${activeSide === 'left' ? 'Left' : 'Right'} Page`
                            : 'Upload or Scan Single Page Drawing'}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Drag directly on the canvas to position, zoom, and straighten crooked scans.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Input Source Tray (Matches Paper Video Bottom Tray: Upload / Camera / Studio Picks) */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="ios-btn-primary !min-h-[40px] !px-4 text-xs cursor-pointer">
                <UploadSimple size={16} aria-hidden="true" />
                <span>Upload Drawing</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => loadLocalFile(e.target.files?.[0])}
                />
              </label>

              <button type="button" onClick={startCameraScanner} className="ios-btn-glass !min-h-[40px] !px-4 text-xs">
                <Camera size={16} aria-hidden="true" />
                <span>Scan with Camera</span>
              </button>

              <label className="sm:hidden ios-btn-glass !min-h-[40px] !px-3.5 text-xs cursor-pointer">
                <Camera size={15} aria-hidden="true" />
                <span>Phone Cam</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => loadLocalFile(e.target.files?.[0])}
                />
              </label>

              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                className="ios-btn-glass !min-h-[40px] !px-3 text-xs ml-auto"
                title="Toggle alignment grid"
              >
                <GridFour size={16} aria-hidden="true" />
                <span>{showGrid ? 'Grid On' : 'Grid Off'}</span>
              </button>
            </div>

            {/* Quick Studio Artwork Picks */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-[11px] text-[var(--ink-muted)] shrink-0">Quick pick:</span>
              {STUDIO_QUICK_PICKS.map((pick) => (
                <button
                  key={pick.label}
                  type="button"
                  onClick={() =>
                    updateActiveSheet((prev) => ({
                      ...prev,
                      src: pick.url,
                      zoom: 1,
                      rotation: 0,
                      panX: 0,
                      panY: 0,
                      title: prev.title || pick.label,
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--ink-primary)] hover:border-[var(--border-strong)] shrink-0 cursor-pointer"
                >
                  <img src={pick.url} alt="" className="w-5 h-5 rounded-full object-cover" />
                  <span>{pick.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Straighten ("Papantayin"), Scan Filter & Metadata Controls */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-[20px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                  <SlidersHorizontal size={15} aria-hidden="true" />
                  <span>Straighten &amp; Align (Papantayin)</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveSheet((prev) => ({
                      ...prev,
                      zoom: 1,
                      rotation: 0,
                      flipX: false,
                      panX: 0,
                      panY: 0,
                    }))
                  }
                  className="text-[11px] font-medium text-[var(--accent-gold)] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {/* Quick 90° Rotate + Flip + Fit/Fill */}
              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateActiveSheet((p) => ({ ...p, rotation: p.rotation - 90 }))}
                  className="ios-btn-glass !min-h-[38px] !px-2 text-xs"
                  title="Rotate 90° left"
                >
                  <ArrowCounterClockwise size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => updateActiveSheet((p) => ({ ...p, rotation: p.rotation + 90 }))}
                  className="ios-btn-glass !min-h-[38px] !px-2 text-xs"
                  title="Rotate 90° right"
                >
                  <ArrowClockwise size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => updateActiveSheet((p) => ({ ...p, flipX: !p.flipX }))}
                  className="ios-btn-glass !min-h-[38px] !px-2 text-xs"
                  title="Flip horizontally"
                >
                  <FlipHorizontal size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={applyFitInside}
                  className="ios-btn-glass !min-h-[38px] !px-2 text-[11px]"
                  title="Fit whole drawing inside paper"
                >
                  <ArrowsInSimple size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => updateActiveSheet((p) => ({ ...p, zoom: 1, panX: 0, panY: 0 }))}
                  className="ios-btn-glass !min-h-[38px] !px-2 text-[11px]"
                  title="Fill full paper (crop edges)"
                >
                  <ArrowsOutSimple size={15} aria-hidden="true" />
                </button>
              </div>

              {/* Fine Straighten Angle Slider (-45° to +45°) */}
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-[var(--ink-secondary)] tabular-nums">
                  <span>Straighten Angle</span>
                  <strong>{fineAngle > 0 ? `+${fineAngle}°` : `${fineAngle}°`}</strong>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={0.25}
                  value={fineAngle}
                  onPointerDown={() => setIsAdjustingAngle(true)}
                  onPointerUp={() => setIsAdjustingAngle(false)}
                  onBlur={() => setIsAdjustingAngle(false)}
                  onChange={(e) => {
                    const nextFine = Number(e.target.value);
                    updateActiveSheet((p) => ({ ...p, rotation: baseQuarterTurn + nextFine }));
                  }}
                  className="w-full"
                />
              </label>

              {/* Zoom / Scale Slider */}
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-[var(--ink-secondary)] tabular-nums">
                  <span>Scale / Crop Edges</span>
                  <strong>{Math.round(activeSheet.zoom * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={3}
                  step={0.02}
                  value={activeSheet.zoom}
                  onChange={(e) => updateActiveSheet((p) => ({ ...p, zoom: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>

              {/* Document / Paper Scan Presets */}
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                  <MagicWand size={14} aria-hidden="true" />
                  <span>Paper Scan Finish</span>
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {SCAN_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateActiveSheet((p) => ({ ...p, preset: preset.id }))}
                      className="min-h-[36px] px-2.5 rounded-[11px] text-xs font-medium cursor-pointer border border-[var(--border-hairline)] text-left"
                      style={{
                        background: activeSheet.preset === preset.id ? 'var(--pill-active-bg)' : 'var(--bg-ground)',
                        color: activeSheet.preset === preset.id ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Metadata + Paper Tone */}
            <div className="rounded-[20px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="Drawing Title"
                  value={activeSheet.title}
                  onChange={(e) => updateActiveSheet((p) => ({ ...p, title: e.target.value }))}
                  className="ios-input col-span-2 !min-h-[40px] text-xs"
                />
                <label className="flex items-center gap-1.5 px-2.5 rounded-[12px] bg-[var(--input-bg)] border border-[var(--border-hairline)] text-[11px] text-[var(--ink-secondary)] cursor-pointer">
                  <span>Paper</span>
                  <input
                    type="color"
                    value={activeSheet.paperBg}
                    onChange={(e) => updateActiveSheet((p) => ({ ...p, paperBg: e.target.value }))}
                    className="w-6 h-6 rounded cursor-pointer ml-auto"
                  />
                </label>
              </div>
              <input
                type="text"
                placeholder="Medium (e.g. Graphite & Charcoal on Vellum)"
                value={activeSheet.medium}
                onChange={(e) => updateActiveSheet((p) => ({ ...p, medium: e.target.value }))}
                className="ios-input !min-h-[40px] text-xs"
              />
              <textarea
                rows={2}
                placeholder="Optional studio notes for this spread or page..."
                value={activeSheet.notes}
                onChange={(e) => updateActiveSheet((p) => ({ ...p, notes: e.target.value }))}
                className="ios-input text-xs"
              />
            </div>

            {/* Primary Save CTA */}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                className="ios-btn-glass"
              >
                Cancel
              </button>
              <button type="button" onClick={handleSaveToSketchbook} disabled={saving} className="ios-btn-primary">
                <Check size={17} weight="bold" aria-hidden="true" />
                <span>{saving ? 'Baking & Uploading...' : 'Save to Sketchbook'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
