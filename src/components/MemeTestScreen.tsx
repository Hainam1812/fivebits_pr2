import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MEMES } from '../config';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { PD, poseEngine, thrOf } from '../lib/poseEngine';
import { sfx } from '../lib/sfx';
import type {
  PoseEngineSnapshot,
  PoseEvalMap,
  PoseId,
  PoseMode,
  StaticImageEvalResult,
} from '../types';
import { FullscreenButton } from './FullscreenButton';
import { PixelButton } from './PixelButton';
import {
  PixelCameraIcon,
  PixelCheckIcon,
  PixelUploadIcon,
  PixelWarningIcon,
} from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface MemeTestScreenProps {
  modelState: PoseEngineHookState;
  debugMode: boolean;
  shortcutsDisabled?: boolean;
  onMediaActiveChange?: (active: boolean) => void;
}

type TestSourceMode = 'camera' | 'image';

interface LoadedImageInfo {
  url: string;
  name: string;
  width: number;
  height: number;
  sizeBytes: number;
}

interface LiveTestState {
  poseId: PoseId | null;
  bestId: PoseId | null;
  bestScore: number;
  hasFace: boolean;
  handCount: number;
  poses: PoseEvalMap | null;
  faceFinal: Record<string, number>;
  handFinal: Record<string, number>;
  delegate: 'GPU' | 'CPU';
  workerActive: boolean;
  detectHz: number;
}

const ACCEPTED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const MODE_LABELS: Record<PoseMode, string> = {
  hybrid: 'Luật + KNN',
  rule: 'Luật hình học',
  knn: 'KNN Dataset',
};

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function isSupportedImageFile(file: File): boolean {
  if (file.type && ACCEPTED_IMAGE_MIME.has(file.type.toLowerCase())) return true;
  if (file.type && file.type.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không giải mã được tệp ảnh này.'));
    img.src = url;
  });
}

export const MemeTestScreen: React.FC<MemeTestScreenProps> = ({
  modelState,
  debugMode,
  shortcutsDisabled = false,
  onMediaActiveChange,
}) => {
  const { theme } = useTheme();
  const isPixel = theme === 'pixel';

  const [sourceMode, setSourceMode] = useState<TestSourceMode>('camera');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);

  // Camera & live pose state
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraErrorText, setCameraErrorText] = useState<string | null>(null);
  const [testedPoses, setTestedPoses] = useState<Partial<Record<PoseId, boolean>>>({});
  const [liveState, setLiveState] = useState<LiveTestState>(() => ({
    poseId: null,
    bestId: null,
    bestScore: 0,
    hasFace: false,
    handCount: 0,
    poses: null,
    faceFinal: {},
    handFinal: {},
    delegate: modelState.delegateUsed,
    workerActive: true,
    detectHz: 0,
  }));

  // Imported image state
  const [loadedImage, setLoadedImage] = useState<LoadedImageInfo | null>(null);
  const [imageResult, setImageResult] = useState<StaticImageEvalResult | null>(null);
  const [isEvaluatingImage, setIsEvaluatingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [focusedPoseId, setFocusedPoseId] = useState<PoseId | null>(null);

  const containerRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cameraRetainedRef = useRef(false);
  const engineConfiguredRef = useRef(false);
  const savedEnginePriorityRef = useRef<'smooth' | 'responsive' | null>(null);
  const lastUiSyncAtRef = useRef(0);
  const loadedHtmlImgRef = useRef<HTMLImageElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const evalNonceRef = useRef(0);

  // Sync native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === containerRef.current;
      setIsFullscreen(active);
      if (!active) setIsPseudoFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsPseudoFullscreen(false);
        setIsFullscreen(false);
      }
      return;
    }
    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      setIsFullscreen(false);
      return;
    }
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else {
        setIsPseudoFullscreen(true);
        setIsFullscreen(true);
      }
    } catch {
      setIsPseudoFullscreen(true);
      setIsFullscreen(true);
    }
  }, [isPseudoFullscreen]);

  // Keyboard shortcut F for fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsDisabled) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.code === 'KeyF' && !e.repeat) {
        e.preventDefault();
        sfx.playClick();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsDisabled, toggleFullscreen]);

  const modelStateRef = useRef(modelState);
  modelStateRef.current = modelState;

  // Release camera & restore poseEngine evaluate mode
  const releaseCameraAndRestore = useCallback(() => {
    poseEngine.stop();
    poseEngine.setSkeletonCanvas(null);
    if (engineConfiguredRef.current) {
      poseEngine.setOptions({
        evaluate: 'target',
        priority: savedEnginePriorityRef.current ?? modelStateRef.current.settings.priority,
      });
      engineConfiguredRef.current = false;
    }
    if (cameraRetainedRef.current) {
      poseEngine.releaseCamera();
      cameraRetainedRef.current = false;
    }
    setCameraReady(false);
  }, []);

  // Subscribe to live camera pose updates when in Camera mode
  useEffect(() => {
    if (sourceMode !== 'camera') return;

    const unsub = poseEngine.subscribe((snap: PoseEngineSnapshot) => {
      const now = performance.now();
      if (now - lastUiSyncAtRef.current < 75) return;
      lastUiSyncAtRef.current = now;

      const activeId = snap.stable;
      if (activeId) {
        setTestedPoses((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: true }));
      }

      setLiveState({
        poseId: snap.stable,
        bestId: snap.bestId,
        bestScore: snap.bestScore,
        hasFace: snap.hasFace,
        handCount: snap.handCount,
        poses: snap.poses ?? null,
        faceFinal: { ...snap.scores.faceFinal },
        handFinal: { ...snap.scores.handFinal },
        delegate: snap.perf.delegate,
        workerActive: snap.perf.workerActive,
        detectHz: snap.perf.detectHz,
      });
    });

    return () => unsub();
  }, [sourceMode]);

  // Activate / release live camera based on active tab
  const startCameraMode = useCallback(async () => {
    const ms = modelStateRef.current;
    if (!cameraRetainedRef.current) {
      poseEngine.retainCamera();
      cameraRetainedRef.current = true;
    }
    if (savedEnginePriorityRef.current === null) {
      savedEnginePriorityRef.current = poseEngine.getSettingsSnapshot().priority;
    }

    poseEngine.setTarget(null);
    poseEngine.setOptions({
      evaluate: 'all',
      priority: 'responsive',
    });
    engineConfiguredRef.current = true;

    if (!ms.model && !ms.isLoading) {
      void ms.ensureModelLoaded();
    }

    try {
      setCameraErrorText(null);
      const stream = await poseEngine.startCamera();
      if (videoRef.current && videoRef.current.srcObject !== stream) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      poseEngine.setSkeletonCanvas(skeletonCanvasRef.current);
      setCameraReady(true);
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Trình duyệt chưa được cấp quyền camera. Bạn có thể cấp quyền rồi thử lại hoặc chuyển sang Nhập ảnh để test.'
          : 'Không tìm thấy webcam khả dụng. Hãy gắn camera hoặc dùng tính năng Nhập ảnh để test.';
      setCameraErrorText(msg);
      releaseCameraAndRestore();
      return;
    }

    if (poseEngine.isModelReady()) {
      poseEngine.start();
    }
  }, [releaseCameraAndRestore]);

  useEffect(() => {
    if (sourceMode === 'camera') {
      void startCameraMode();
    } else {
      releaseCameraAndRestore();
    }
  }, [sourceMode, startCameraMode, releaseCameraAndRestore]);

  // Start poseEngine loop once model finishes loading while in camera mode
  useEffect(() => {
    if (sourceMode === 'camera' && cameraReady && modelState.model) {
      poseEngine.setSkeletonCanvas(skeletonCanvasRef.current);
      poseEngine.start();
    }
  }, [sourceMode, cameraReady, modelState.model]);

  useEffect(() => {
    onMediaActiveChange?.(sourceMode === 'camera' || isEvaluatingImage);
  }, [sourceMode, isEvaluatingImage, onMediaActiveChange]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      onMediaActiveChange?.(false);
      releaseCameraAndRestore();
      if (loadedUrlRef.current) {
        URL.revokeObjectURL(loadedUrlRef.current);
        loadedUrlRef.current = null;
      }
      loadedHtmlImgRef.current = null;
    };
  }, [releaseCameraAndRestore, onMediaActiveChange]);

  // Run static image detection
  const runImageEvaluation = useCallback(async (imgEl: HTMLImageElement) => {
    const nonce = ++evalNonceRef.current;
    setIsEvaluatingImage(true);
    setImageError(null);
    try {
      const ms = modelStateRef.current;
      if (!ms.model) {
        const loaded = await ms.ensureModelLoaded();
        if (!loaded) {
          throw new Error('Không tải được mô-đun nhận diện MediaPipe.');
        }
      }
      const res = await poseEngine.evaluateImage(imgEl);
      if (nonce !== evalNonceRef.current) return;
      setImageResult(res);
      setFocusedPoseId(res.poseId);
    } catch (err: unknown) {
      if (nonce !== evalNonceRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể nhận diện pose trên ảnh này.';
      setImageError(msg);
      setImageResult(null);
    } finally {
      if (nonce === evalNonceRef.current) {
        setIsEvaluatingImage(false);
      }
    }
  }, []);

  // Run / re-evaluate imported image when loaded or settings (threshold, mode, knnK, dataset) change
  useEffect(() => {
    if (sourceMode !== 'image' || !loadedImage || !loadedHtmlImgRef.current) return;
    void runImageEvaluation(loadedHtmlImgRef.current);
  }, [
    sourceMode,
    loadedImage,
    modelState.settings.threshold,
    modelState.settings.mode,
    modelState.settings.knnK,
    modelState.hasDataset,
    runImageEvaluation,
  ]);

  // Draw landmarks onto imported image overlay canvas
  useEffect(() => {
    const canvas = imageOverlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (
      sourceMode !== 'image' ||
      !loadedImage ||
      !imageResult ||
      !modelState.settings.showSkeleton
    ) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const cw = Math.max(200, Math.min(960, loadedImage.width));
    const ch = Math.max(150, Math.round((cw * loadedImage.height) / loadedImage.width));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx.clearRect(0, 0, cw, ch);

    const pointR = Math.max(3, Math.round(cw * 0.008));

    // Hand connections & joints
    for (const hand of imageResult.handPoints) {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)';
      ctx.lineWidth = Math.max(1.5, cw * 0.004);
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = hand[a];
        const pb = hand[b];
        if (!pa || !pb) continue;
        ctx.moveTo(pa.x * cw, pa.y * ch);
        ctx.lineTo(pb.x * cw, pb.y * ch);
      }
      ctx.stroke();

      ctx.fillStyle = '#3B82F6';
      for (const p of hand) {
        ctx.fillRect(
          Math.round(p.x * cw - pointR),
          Math.round(p.y * ch - pointR),
          pointR * 2,
          pointR * 2
        );
      }
    }

    // Key face points
    ctx.fillStyle = '#F59E0B';
    for (const p of imageResult.facePoints) {
      ctx.fillRect(
        Math.round(p.x * cw - pointR),
        Math.round(p.y * ch - pointR),
        pointR * 2,
        pointR * 2
      );
    }
  }, [sourceMode, loadedImage, imageResult, modelState.settings.showSkeleton]);

  const handleImportFile = useCallback(
    async (file: File) => {
      setImageError(null);

      if (!isSupportedImageFile(file)) {
        setImageError(
          'Định dạng không hỗ trợ. Hãy chọn ảnh PNG, JPG, WEBP, GIF, AVIF hoặc BMP.'
        );
        sfx.playCollision();
        return;
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        setImageError('Ảnh quá lớn (tối đa 20 MB). Hãy chọn ảnh nhẹ hơn.');
        sfx.playCollision();
        return;
      }

      const nextUrl = URL.createObjectURL(file);
      try {
        const imgEl = await loadHtmlImage(nextUrl);
        if (!imgEl.naturalWidth || !imgEl.naturalHeight) {
          throw new Error('Không đọc được kích thước ảnh.');
        }

        if (loadedUrlRef.current) {
          URL.revokeObjectURL(loadedUrlRef.current);
        }
        loadedUrlRef.current = nextUrl;
        loadedHtmlImgRef.current = imgEl;

        poseEngine.stop();
        setLoadedImage({
          url: nextUrl,
          name: file.name,
          width: imgEl.naturalWidth,
          height: imgEl.naturalHeight,
          sizeBytes: file.size,
        });
        setImageResult(null);
        setFocusedPoseId(null);
        setSourceMode('image');
        sfx.playClick();
      } catch (err: unknown) {
        URL.revokeObjectURL(nextUrl);
        setImageError(
          err instanceof Error
            ? err.message
            : 'Không đọc được ảnh. Hãy thử tệp ảnh khác.'
        );
        sfx.playCollision();
      }
    },
    []
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleImportFile(file);
  };

  const handleClearImage = useCallback(() => {
    evalNonceRef.current += 1;
    if (loadedUrlRef.current) {
      URL.revokeObjectURL(loadedUrlRef.current);
      loadedUrlRef.current = null;
    }
    loadedHtmlImgRef.current = null;
    setLoadedImage(null);
    setImageResult(null);
    setImageError(null);
    setFocusedPoseId(null);
    setIsEvaluatingImage(false);
  }, []);

  const handleTriggerUpload = useCallback(() => {
    sfx.playClick();
    fileInputRef.current?.click();
  }, []);

  // Support Ctrl+V paste image when Meme Test is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (shortcutsDisabled) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImportFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [shortcutsDisabled, handleImportFile]);

  // Derived active scores & top candidate for display
  const activeMatchedPoseId: PoseId | null =
    sourceMode === 'camera' ? liveState.poseId : (imageResult?.poseId ?? null);

  const activeMatchedMeme = useMemo(
    () =>
      activeMatchedPoseId
        ? MEMES.find((m) => m.poseId === activeMatchedPoseId) ?? null
        : null,
    [activeMatchedPoseId]
  );

  const activeMatchedPct = useMemo(() => {
    if (!activeMatchedPoseId) return 0;
    if (sourceMode === 'camera') {
      const entry = liveState.poses?.[activeMatchedPoseId];
      return Math.round((entry?.score ?? liveState.bestScore) * 100);
    }
    return Math.round((imageResult?.poses[activeMatchedPoseId]?.score ?? 0) * 100);
  }, [activeMatchedPoseId, sourceMode, liveState, imageResult]);

  const closestImagePose = useMemo(() => {
    if (!imageResult) return null;
    let bestPid: PoseId = 1;
    let bestScore = -1;
    for (const pid of [1, 2, 3, 4, 5] as PoseId[]) {
      const s = imageResult.poses[pid]?.score ?? 0;
      if (s > bestScore) {
        bestScore = s;
        bestPid = pid;
      }
    }
    return {
      poseId: bestPid,
      scorePct: Math.round(bestScore * 100),
      meme: MEMES.find((m) => m.poseId === bestPid) ?? null,
    };
  }, [imageResult]);

  const testedCount = useMemo(
    () => MEMES.filter((m) => Boolean(testedPoses[m.poseId])).length,
    [testedPoses]
  );

  const isLowPerfFallback =
    sourceMode === 'camera' &&
    modelState.model &&
    (liveState.delegate === 'CPU' || !liveState.workerActive);

  // Aspect box fit math for uploaded image so overlay canvas matches image bounds exactly
  const uploadedAspectIsWider = loadedImage
    ? loadedImage.width / loadedImage.height >= 4 / 3
    : true;

  return (
    <section
      ref={containerRef}
      className={[
        'max-w-5xl mx-auto px-4 py-5 flex flex-col gap-4',
        isPseudoFullscreen || isFullscreen
          ? 'fixed inset-0 z-50 bg-[var(--bg-canvas)] overflow-y-auto'
          : '',
      ].join(' ')}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/*"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Chọn tệp ảnh để kiểm tra pose"
      />

      {/* Header Panel */}
      <div className="theme-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[var(--accent-primary)]">
            MEME TEST
          </h1>
          <p className="font-body text-xs sm:text-sm text-[var(--text-secondary)]">
            Kiểm tra nhận diện 5 pose bằng camera trực tiếp hoặc nhập ảnh từ máy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher: Camera / Nhập ảnh */}
          <div
            role="tablist"
            aria-label="Nguồn nhận diện Meme Test"
            className={[
              'inline-flex p-1 gap-1',
              isPixel
                ? 'rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--bg)]'
                : 'rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)] bg-[var(--bg-canvas)]',
            ].join(' ')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'camera'}
              onClick={() => {
                if (sourceMode === 'camera') return;
                sfx.playClick();
                setSourceMode('camera');
              }}
              className={[
                'min-h-[38px] px-3 inline-flex items-center gap-1.5 font-body font-extrabold text-xs cursor-pointer transition-all whitespace-nowrap pixel-focus focus-visible:outline-none',
                isPixel ? 'rounded-[var(--radius-sm)]' : 'rounded-[var(--radius-control)]',
                sourceMode === 'camera'
                  ? isPixel
                    ? 'bg-[var(--gold)] text-[var(--text-on-accent)] border-2 border-[var(--ink)] shadow-[var(--shadow-hard-sm)]'
                    : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_4px_14px_rgba(99,102,241,0.35)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              <PixelCameraIcon size={15} />
              <span>CAMERA</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'image'}
              onClick={() => {
                if (sourceMode === 'image') return;
                sfx.playClick();
                setSourceMode('image');
              }}
              className={[
                'min-h-[38px] px-3 inline-flex items-center gap-1.5 font-body font-extrabold text-xs cursor-pointer transition-all whitespace-nowrap pixel-focus focus-visible:outline-none',
                isPixel ? 'rounded-[var(--radius-sm)]' : 'rounded-[var(--radius-control)]',
                sourceMode === 'image'
                  ? isPixel
                    ? 'bg-[var(--gold)] text-[var(--text-on-accent)] border-2 border-[var(--ink)] shadow-[var(--shadow-hard-sm)]'
                    : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_4px_14px_rgba(99,102,241,0.35)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              <PixelUploadIcon size={15} />
              <span>NHẬP ẢNH</span>
            </button>
          </div>

          <PixelButton
            variant="gold"
            size="sm"
            onClick={handleTriggerUpload}
            className="whitespace-nowrap shrink-0"
          >
            <PixelUploadIcon size={15} />
            <span>NHẬP ẢNH</span>
          </PixelButton>

          <FullscreenButton
            isFullscreen={isFullscreen}
            onToggle={() => void toggleFullscreen()}
          />
        </div>
      </div>

      {/* Model Load Error */}
      {modelState.errorCode && (
        <div className="theme-subpanel p-3 border-[var(--accent-danger)] flex flex-wrap items-center justify-between gap-3 text-xs font-body">
          <div className="flex items-start gap-2.5 text-[var(--accent-danger)]">
            <PixelWarningIcon size={18} className="mt-0.5" />
            <span>{modelState.errorMessage}</span>
          </div>
          <PixelButton
            variant="outline"
            size="sm"
            onClick={() => void modelState.retryLoad()}
          >
            THỬ TẢI LẠI
          </PixelButton>
        </div>
      )}

      {/* CPU / Main thread warning */}
      {isLowPerfFallback && (
        <div className="theme-subpanel p-3 border-[var(--accent-warn)] flex items-start gap-2.5 text-xs font-body">
          <PixelWarningIcon size={18} className="mt-0.5" />
          <span className="text-[var(--text-secondary)]">
            <strong className="text-[var(--accent-warn)]">
              Nhận diện đang chạy {liveState.delegate === 'CPU' ? 'CPU' : 'luồng chính'}:
            </strong>{' '}
            tốc độ camera có thể chậm hơn bình thường. Bạn vẫn có thể thử pose hoặc dùng tab Nhập ảnh.
          </span>
        </div>
      )}

      {/* Camera error */}
      {sourceMode === 'camera' && cameraErrorText && (
        <div className="theme-subpanel p-3 border-[var(--accent-warn)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--accent-warn)] font-body font-semibold">
          <div className="flex items-center gap-2">
            <PixelWarningIcon size={16} />
            <span>{cameraErrorText}</span>
          </div>
          <div className="flex items-center gap-2">
            <PixelButton
              variant="outline"
              size="sm"
              onClick={() => void startCameraMode()}
            >
              THỬ LẠI CAMERA
            </PixelButton>
            <PixelButton variant="gold" size="sm" onClick={handleTriggerUpload}>
              NHẬP ẢNH ĐỂ TEST
            </PixelButton>
          </div>
        </div>
      )}

      {/* Image upload error */}
      {imageError && (
        <div className="theme-subpanel p-3 border-[var(--accent-danger)] flex items-center gap-2 text-xs text-[var(--accent-danger)] font-body font-semibold">
          <PixelWarningIcon size={16} />
          <span>{imageError}</span>
        </div>
      )}

      {/* Main 2-column Stage */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Left Column: Camera or Uploaded Image Preview */}
        <div className="md:col-span-5 theme-panel p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex items-center gap-2 font-body font-bold text-[var(--text-secondary)]">
              <span className="text-[var(--text-primary)]">
                {sourceMode === 'camera' ? 'CAMERA TRỰC TIẾP' : 'ẢNH KIỂM TRA'}
              </span>
              {sourceMode === 'image' && loadedImage && (
                <span className="truncate font-normal text-[var(--text-muted)]">
                  · {loadedImage.width}×{loadedImage.height} ·{' '}
                  {formatBytes(loadedImage.sizeBytes)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                sfx.playClick();
                modelState.updateSettings({
                  showSkeleton: !modelState.settings.showSkeleton,
                });
              }}
              aria-pressed={modelState.settings.showSkeleton}
              className={[
                'min-h-[32px] px-2.5 text-xs font-body font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 pixel-focus focus-visible:outline-none',
                'rounded-[var(--radius-sm)] border-[var(--border-width-sm)]',
                modelState.settings.showSkeleton
                  ? 'bg-[var(--sky)]/15 border-[var(--sky)] text-[var(--sky)]'
                  : 'bg-[var(--bg)] border-[var(--border-subtle)] text-[var(--muted)]',
              ].join(' ')}
            >
              Khung xương: {modelState.settings.showSkeleton ? 'Bật' : 'Tắt'}
            </button>
          </div>

          {/* 4:3 Stage */}
          {sourceMode === 'camera' ? (
            <div
              className={[
                'relative w-full aspect-[4/3] overflow-hidden bg-[var(--bg)]',
                isPixel
                  ? 'rounded-[var(--radius-md)] border-[3px] border-[var(--gold)] shadow-[var(--shadow-hard)]'
                  : 'rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)]',
              ].join(' ')}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1] block transform-gpu"
              />
              <canvas
                ref={skeletonCanvasRef}
                className={[
                  'absolute inset-0 w-full h-full object-cover scale-x-[-1] pointer-events-none transform-gpu',
                  modelState.settings.showSkeleton ? 'block' : 'hidden',
                ].join(' ')}
              />
              {(!cameraReady || modelState.isLoading) && !cameraErrorText && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg)]/90 text-center p-4 gap-1.5">
                  <span className="font-body font-extrabold text-sm text-[var(--sky)]">
                    {modelState.isLoading
                      ? `Đang nạp AI (${modelState.loadingProgress}%)...`
                      : 'Đang bật camera...'}
                  </span>
                  <span className="font-body text-sm text-[var(--muted)]">
                    Hoặc bấm nút Nhập ảnh để kiểm tra ngay bằng hình có sẵn.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleImportFile(file);
              }}
              className={[
                'relative w-full aspect-[4/3] overflow-hidden flex items-center justify-center transition-colors',
                isPixel ? 'rounded-[var(--radius-md)]' : 'rounded-[var(--radius-control)]',
                loadedImage
                  ? isPixel
                    ? 'border-[3px] border-[var(--gold)] bg-[var(--bg)] shadow-[var(--shadow-hard)]'
                    : 'border-[var(--border-width-sm)] border-[var(--border-ink)] bg-[#0C1020]'
                  : isDraggingFile
                    ? 'border-2 border-dashed border-[var(--gold)] bg-[var(--gold)]/10'
                    : 'border-2 border-dashed border-[var(--muted)] bg-[var(--bg)]',
              ].join(' ')}
            >
              {loadedImage ? (
                <div
                  className="relative flex items-center justify-center"
                  style={{
                    aspectRatio: `${loadedImage.width} / ${loadedImage.height}`,
                    width: uploadedAspectIsWider ? '100%' : 'auto',
                    height: uploadedAspectIsWider ? 'auto' : '100%',
                    maxWidth: '100%',
                    maxHeight: '100%',
                  }}
                >
                  <img
                    src={loadedImage.url}
                    alt={loadedImage.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full block object-contain select-none"
                  />
                  <canvas
                    ref={imageOverlayCanvasRef}
                    className={[
                      'absolute inset-0 w-full h-full pointer-events-none',
                      modelState.settings.showSkeleton ? 'block' : 'hidden',
                    ].join(' ')}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleTriggerUpload}
                  className="w-full h-full p-5 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer group pixel-focus focus-visible:outline-none"
                >
                  <div
                    className={[
                      'w-12 h-12 flex items-center justify-center border-[var(--border-width-sm)] transition-transform group-hover:scale-105',
                      isPixel
                        ? 'rounded-[var(--radius-sm)] bg-[var(--panel)] border-[var(--gold)] text-[var(--gold)] shadow-[var(--shadow-hard-sm)]'
                        : 'rounded-[var(--radius-control)] bg-[#1A2347] border-[rgba(148,163,255,0.3)] text-[#FBBF24]',
                    ].join(' ')}
                  >
                    <PixelUploadIcon size={22} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-body font-extrabold text-sm text-[var(--text)]">
                      Chọn hoặc kéo thả ảnh vào đây
                    </span>
                    <span className="font-body text-xs sm:text-sm text-[var(--muted)]">
                      Hỗ trợ PNG, JPG, WEBP, GIF, AVIF · Có thể dán Ctrl+V
                    </span>
                  </div>
                </button>
              )}

              {(isEvaluatingImage || (modelState.isLoading && loadedImage)) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg)]/85 text-center p-4 gap-1.5">
                  <span className="font-body font-extrabold text-sm text-[var(--sky)]">
                    {modelState.isLoading
                      ? `Đang nạp mô-đun AI (${modelState.loadingProgress}%)...`
                      : 'Đang phân tích khuôn mặt & tay...'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Status Readout Bar */}
          <div
            className={[
              'px-3 py-2.5 rounded-[var(--radius-control)] border text-xs font-body font-bold flex items-center justify-between gap-2',
              activeMatchedMeme
                ? 'bg-[var(--accent-success)]/15 border-[var(--accent-success)] text-[var(--accent-success)]'
                : sourceMode === 'image' && imageResult && !imageResult.hasFace
                  ? 'bg-[var(--accent-warn)]/15 border-[var(--accent-warn)] text-[var(--accent-warn)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]',
            ].join(' ')}
          >
            {sourceMode === 'camera' ? (
              <>
                <span className="truncate">
                  ĐANG THẤY:{' '}
                  {activeMatchedMeme
                    ? `Pose ${activeMatchedMeme.poseId} · ${activeMatchedMeme.label} (${activeMatchedPct}%)`
                    : liveState.hasFace
                      ? 'Chưa khớp pose đạt ngưỡng'
                      : 'Chưa thấy khuôn mặt'}
                </span>
                {activeMatchedMeme && (
                  <img
                    src={activeMatchedMeme.image}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 pixelated shrink-0 object-contain"
                  />
                )}
              </>
            ) : !loadedImage ? (
              <span className="truncate">
                CHƯA CÓ ẢNH: Chọn ảnh để nhận diện pose.
              </span>
            ) : isEvaluatingImage ? (
              <span className="truncate">ĐANG NHẬN DIỆN: {loadedImage.name}...</span>
            ) : activeMatchedMeme ? (
              <>
                <span className="truncate inline-flex items-center gap-1.5">
                  <PixelCheckIcon size={14} />
                  <span>
                    KHỚP: Pose {activeMatchedMeme.poseId} · {activeMatchedMeme.label} (
                    {activeMatchedPct}%)
                  </span>
                </span>
                <img
                  src={activeMatchedMeme.image}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 pixelated shrink-0 object-contain"
                />
              </>
            ) : imageResult ? (
              <span className="truncate">
                {!imageResult.hasFace
                  ? `Không thấy khuôn mặt rõ trong ảnh (${imageResult.handCount} tay)`
                  : closestImagePose?.meme
                    ? `Chưa đạt ngưỡng — Gần nhất: Pose ${closestImagePose.poseId} (${closestImagePose.scorePct}%)`
                    : 'Chưa khớp pose nào'}
              </span>
            ) : (
              <span className="truncate">Sẵn sàng nhận diện: {loadedImage.name}</span>
            )}
          </div>

          {/* Left Footer Controls */}
          {sourceMode === 'camera' ? (
            <div className="flex flex-wrap items-center gap-2">
              <PixelButton
                variant="outline"
                size="sm"
                onClick={() => {
                  sfx.playClick();
                  setTestedPoses({});
                }}
                disabled={testedCount === 0}
                className="flex-1"
              >
                ĐẶT LẠI ĐÃ TEST ({testedCount}/5)
              </PixelButton>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <PixelButton
                variant="gold"
                size="sm"
                onClick={handleTriggerUpload}
                className="flex-1"
              >
                <PixelUploadIcon size={15} />
                <span>{loadedImage ? 'CHỌN ẢNH KHÁC' : 'CHỌN ẢNH'}</span>
              </PixelButton>
              {loadedImage && (
                <>
                  <PixelButton
                    variant="outline"
                    size="sm"
                    disabled={isEvaluatingImage}
                    onClick={() => {
                      sfx.playClick();
                      if (loadedHtmlImgRef.current) {
                        void runImageEvaluation(loadedHtmlImgRef.current);
                      }
                    }}
                  >
                    NHẬN DIỆN LẠI
                  </PixelButton>
                  <PixelButton
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      sfx.playClick();
                      handleClearImage();
                    }}
                  >
                    XÓA
                  </PixelButton>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Column: 5 Pose Breakdown Cards */}
        <div className="md:col-span-7 theme-panel p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-body font-extrabold text-sm sm:text-base text-[var(--text-primary)]">
              5 POSE NHẬN DIỆN
            </h2>
            <span className="font-body text-xs text-[var(--text-secondary)]">
              {sourceMode === 'camera'
                ? `Đã đạt: ${testedCount}/5 · Ngưỡng: ${Math.round(modelState.settings.threshold * 100)}%`
                : imageResult
                  ? `Xử lý: ${imageResult.processingMs}ms · Mặt: ${imageResult.hasFace ? 'Có' : 'Không'} · Tay: ${imageResult.handCount}`
                  : `Ngưỡng hiện tại: ${Math.round(modelState.settings.threshold * 100)}%`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MEMES.map((m) => {
              const def = PD[m.poseId];
              const isMatched = activeMatchedPoseId === m.poseId;
              const isTested = sourceMode === 'camera' && Boolean(testedPoses[m.poseId]);
              const isFocused = focusedPoseId === m.poseId;

              let totalPct = 0;
              let facePct = 0;
              let handPct: number | null = null;
              let faceOk = false;
              let handOk = def.hand === null;
              let cardPassed = false;

              if (sourceMode === 'camera') {
                const entry = liveState.poses?.[m.poseId];
                const f = entry ? entry.face : (liveState.faceFinal[def.face] ?? 0);
                const h =
                  def.hand !== null
                    ? entry
                      ? (entry.hand ?? 0)
                      : (liveState.handFinal[def.hand] ?? 0)
                    : null;
                const fThr = thrOf(def.face);
                const hThr = def.hand ? thrOf(def.hand) : 0;
                faceOk = f >= fThr;
                handOk = def.hand ? (h ?? 0) >= hThr : true;
                cardPassed = faceOk && handOk;
                totalPct = Math.round(
                  (entry?.score ??
                    (def.hand !== null ? Math.sqrt(Math.max(0, f) * Math.max(0, h ?? 0)) : f)) *
                    100
                );
                facePct = Math.round(f * 100);
                handPct = h !== null ? Math.round(h * 100) : null;
              } else if (imageResult) {
                const b = imageResult.poses[m.poseId];
                totalPct = Math.round(b.score * 100);
                facePct = Math.round(b.face * 100);
                handPct = b.hand !== null ? Math.round(b.hand * 100) : null;
                faceOk = b.faceOk;
                handOk = b.handOk;
                cardPassed = b.passed;
              }

              const activeBorder = isMatched
                ? 'var(--green)'
                : cardPassed
                  ? 'var(--gold)'
                  : isFocused
                    ? 'var(--sky)'
                    : 'var(--border-subtle)';
              const totalSegs = 10;
              const activeSegs = Math.round(Math.min(1, Math.max(0, totalPct / 100)) * totalSegs);
              const thrSegIdx = Math.min(
                totalSegs - 1,
                Math.max(0, Math.round(modelState.settings.threshold * totalSegs) - 1)
              );

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    sfx.playClick();
                    setFocusedPoseId((prev) => (prev === m.poseId ? null : m.poseId));
                  }}
                  className={[
                    'text-left p-2.5 flex flex-col gap-2 border-[var(--border-width-sm)] transition-all cursor-pointer pixel-focus focus-visible:outline-none',
                    isPixel ? 'rounded-[var(--radius-md)]' : 'rounded-[var(--radius-control)]',
                    isMatched
                      ? isPixel
                        ? 'bg-[var(--panel-2)] shadow-[var(--shadow-hard-sm)]'
                        : 'bg-[var(--bg-surface-alt)] shadow-[0_6px_18px_rgba(52,211,153,0.18)]'
                      : 'bg-[var(--bg)] hover:bg-[var(--panel-2)]/60',
                  ].join(' ')}
                  style={{ borderColor: activeBorder }}
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={m.image}
                      alt={m.label}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 pixelated shrink-0 object-contain"
                    />
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-numeric text-xs text-[var(--sky)]">
                          POSE {m.poseId}
                        </span>
                        {isMatched ? (
                          <span className="inline-flex items-center gap-1 font-body font-extrabold text-xs tracking-[0.04em] text-[var(--green)]">
                            <PixelCheckIcon size={12} />
                            <span>KHỚP</span>
                          </span>
                        ) : isTested ? (
                          <span className="font-body font-extrabold text-xs tracking-[0.04em] text-[var(--gold)]">
                            ĐÃ ĐẠT
                          </span>
                        ) : (
                          <span className="font-numeric text-xs font-bold text-[var(--text)]">
                            {totalPct}%
                          </span>
                        )}
                      </div>
                      <span className="font-body font-extrabold text-xs sm:text-sm text-[var(--text)] truncate">
                        {m.label}
                      </span>
                      <span className="font-body text-xs text-[var(--muted)] truncate">
                        {m.hint}
                      </span>
                    </div>
                  </div>

                  {/* Score progress & Face / Hand breakdown */}
                  <div className="flex flex-col gap-1">
                    {isPixel ? (
                      <div className="relative p-0.5 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-xs)]">
                        <div className="grid grid-cols-10 gap-0.5 h-2">
                          {Array.from({ length: totalSegs }).map((_, idx) => (
                            <div
                              key={idx}
                              className={[
                                'h-full rounded-[1px] transition-colors duration-100',
                                idx < activeSegs
                                  ? isMatched || cardPassed
                                    ? 'bg-[var(--green)]'
                                    : 'bg-[var(--coral)]'
                                  : 'bg-[var(--panel)]',
                                idx === thrSegIdx ? 'ring-1 ring-inset ring-[var(--gold)]' : '',
                              ].join(' ')}
                            />
                          ))}
                        </div>
                        <div
                          aria-hidden="true"
                          className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
                          style={{ left: `${Math.round(modelState.settings.threshold * 100)}%` }}
                        />
                      </div>
                    ) : (
                      <div className="relative h-2 w-full rounded-[var(--radius-control)] bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-subtle)]">
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${Math.min(100, Math.max(0, totalPct))}%`,
                            backgroundColor: isMatched
                              ? 'var(--accent-success)'
                              : cardPassed
                                ? 'var(--accent-primary)'
                                : 'var(--accent-info)',
                          }}
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-xs font-body">
                      <span
                        className={
                          faceOk
                            ? 'text-[var(--green)] font-bold'
                            : 'text-[var(--muted)]'
                        }
                      >
                        Mặt: {facePct}%
                      </span>
                      <span
                        className={
                          handPct === null
                            ? 'text-[var(--lock)]'
                            : handOk
                              ? 'text-[var(--green)] font-bold'
                              : 'text-[var(--muted)]'
                        }
                      >
                        {handPct !== null ? `Tay: ${handPct}%` : 'Không cần tay'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}

            {/* 6th Summary Tile to keep 2-col grid balanced */}
            <div
              className={[
                'p-3 border-[var(--border-width-sm)] border-[var(--border-subtle)] bg-[var(--bg)] flex flex-col justify-between gap-2',
                isPixel ? 'rounded-[var(--radius-md)]' : 'rounded-[var(--radius-control)]',
              ].join(' ')}
            >
              <div className="flex flex-col gap-1">
                <span className="font-body font-extrabold text-xs text-[var(--gold)] tracking-[0.04em]">
                  CẤU HÌNH ĐANG DÙNG
                </span>
                <p className="font-body text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
                  Chế độ: <strong className="text-[var(--text)]">{MODE_LABELS[modelState.settings.mode]}</strong>
                  {' · '}Ngưỡng:{' '}
                  <strong className="text-[var(--text)]">
                    {Math.round(modelState.settings.threshold * 100)}%
                  </strong>
                </p>
                <p className="font-body text-xs text-[var(--lock)] leading-relaxed">
                  {modelState.hasDataset
                    ? `Dataset KNN: ${modelState.datasetCounts.face} mẫu mặt · ${modelState.datasetCounts.hand} mẫu tay.`
                    : 'Mẹo: Nếu pose chưa khớp, hãy mở mục Nhận diện ở thanh bên để chỉnh ngưỡng hoặc nạp dataset.'}
                </p>
              </div>
              {sourceMode === 'image' && loadedImage && (
                <span className="font-body text-xs text-[var(--sky)] truncate">
                  Ảnh: {loadedImage.name}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Debug block when ?debug=1 */}
      {debugMode && (
        <div className="theme-subpanel p-3 text-xs font-body text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
          <span>Nguồn: {sourceMode}</span>
          <span>
            Engine:{' '}
            {sourceMode === 'camera'
              ? `${liveState.delegate} · ${liveState.workerActive ? 'Worker' : 'Main'} · ${liveState.detectHz}Hz`
              : imageResult
                ? `${imageResult.delegate} · ${imageResult.workerActive ? 'Worker' : 'Main'} · ${imageResult.processingMs}ms`
                : 'Chưa chạy'}
          </span>
          <span>
            Mặt:{' '}
            {sourceMode === 'camera'
              ? liveState.hasFace
                ? 'Có'
                : 'Không'
              : imageResult?.hasFace
                ? 'Có'
                : 'Không'}
          </span>
          <span>
            Tay:{' '}
            {sourceMode === 'camera'
              ? liveState.handCount
              : imageResult?.handCount ?? 0}
          </span>
        </div>
      )}
    </section>
  );
};
