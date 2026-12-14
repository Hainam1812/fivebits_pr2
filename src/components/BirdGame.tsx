import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BIRD_CONFIG, MEME_IMAGE_CONFIG, MEMES } from '../config';
import { useBirdGameLoop } from '../hooks/useBirdGameLoop';
import { useFullscreen } from '../hooks/useFullscreen';
import { usePoseControl } from '../hooks/usePoseControl';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { prepareSession, release as releaseMemeImages } from '../lib/memeImages';
import { sfx } from '../lib/sfx';
import { loadBirdHighScore, saveBirdHighScore } from '../lib/storage';
import type { BirdControlMode, BirdGamePhase, MemeItem } from '../types';
import { CameraBox } from './CameraBox';
import { FullscreenButton } from './FullscreenButton';
import { type ActiveBirdMemeImageInfo, MemeCard } from './MemeCard';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import {
  PixelHeartIcon,
  PixelPauseIcon,
  PixelPlayIcon,
  PixelWarningIcon,
} from './PixelIcons';
import { PoseDebugPanel } from './PoseDebugPanel';
import { useTheme } from './ThemeProvider';

interface BirdGameProps {
  modelState: PoseEngineHookState;
  debugMode: boolean;
  shortcutsDisabled?: boolean;
  onActivePlayChange?: (active: boolean) => void;
  onMediaActiveChange?: (active: boolean) => void;
  onExitToMimic: () => void;
}

function pickRandomMeme(pool: MemeItem[], excludeId?: string): MemeItem {
  const safePool = pool.length > 0 ? pool : MEMES;
  if (safePool.length === 1) {
    return safePool[0];
  }
  const candidates = excludeId
    ? safePool.filter((m) => m.id !== excludeId)
    : safePool;
  const list = candidates.length > 0 ? candidates : safePool;
  return list[Math.floor(Math.random() * list.length)];
}

export const BirdGame: React.FC<BirdGameProps> = ({
  modelState,
  debugMode,
  shortcutsDisabled = false,
  onActivePlayChange,
  onMediaActiveChange,
  onExitToMimic,
}) => {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Chế độ điều khiển: 'pose' (MediaPipe Pose) hoặc 'space' (Chế độ thử)
  const [controlMode, setControlMode] = useState<BirdControlMode>('pose');
  const [manualFlap, setManualFlap] = useState(false);

  // Chọn bộ meme trước khi chơi (mặc định tất cả 5 pose, ít nhất 1)
  const [selectedMemeIds, setSelectedMemeIds] = useState<string[]>(() =>
    MEMES.map((m) => m.id)
  );
  const activeMemePool = useMemo(() => {
    const filtered = MEMES.filter((m) => selectedMemeIds.includes(m.id));
    return filtered.length > 0 ? filtered : [MEMES[0]];
  }, [selectedMemeIds]);

  const [targetMeme, setTargetMeme] = useState<MemeItem>(() =>
    pickRandomMeme(MEMES)
  );
  const [memeChangeSeq, setMemeChangeSeq] = useState(0);

  const targetMemeRef = useRef<MemeItem>(targetMeme);
  targetMemeRef.current = targetMeme;
  const activePoolRef = useRef<MemeItem[]>(activeMemePool);
  activePoolRef.current = activeMemePool;

  // Điểm cao riêng của chế độ Meme Bird (chỉ lưu khi chơi bằng Pose thật)
  const [bestScore, setBestScore] = useState<number>(
    () => loadBirdHighScore().bestScore
  );
  const [isNewBest, setIsNewBest] = useState(false);

  const { isFullscreen, isPseudoFullscreen, toggleFullscreen } =
    useFullscreen(containerRef);

  const [phaseMirror, setPhaseMirror] = useState<BirdGamePhase>('READY');
  const setFlappingInputRef = useRef<(flapping: boolean) => void>(() => {});
  const poseFlappingRef = useRef(false);

  const handlePoseFlapChange = useCallback((flapping: boolean) => {
    poseFlappingRef.current = flapping;
    if (controlMode === 'pose') {
      setFlappingInputRef.current(flapping);
    }
  }, [controlMode]);

  // Hook điều khiển bằng MediaPipe Pose (tái sử dụng model & camera dùng chung)
  const pose = usePoseControl({
    enabled: controlMode === 'pose',
    phase: phaseMirror,
    targetPoseId: targetMeme.poseId,
    modelState,
    videoRef: cameraVideoRef,
    skeletonCanvasRef,
    debugMode,
    onFlapChange: handlePoseFlapChange,
  });

  const resetForMemeChangeRef = useRef(pose.resetForMemeChange);
  resetForMemeChangeRef.current = pose.resetForMemeChange;

  // Đổi pose CHỈ khi vượt qua 1 cột (onPillarPassed), khác pose hiện tại
  const handlePillarPassed = useCallback((_newScore: number) => {
    const pool = activePoolRef.current;
    let nextPoseId = targetMemeRef.current.poseId;
    if (pool.length > 1) {
      const next = pickRandomMeme(pool, targetMemeRef.current.id);
      targetMemeRef.current = next;
      nextPoseId = next.poseId;
      setTargetMeme(next);
      setMemeChangeSeq((seq) => seq + 1);
    }
    resetForMemeChangeRef.current(nextPoseId);
  }, []);

  const handlePhaseChange = useCallback(
    (nextPhase: BirdGamePhase) => {
      setPhaseMirror(nextPhase);
      const active =
        nextPhase === 'COUNTDOWN' ||
        nextPhase === 'PLAYING' ||
        nextPhase === 'PAUSED';
      onActivePlayChange?.(active);
    },
    [onActivePlayChange]
  );

  const {
    phase,
    score,
    lives,
    countdownLabel,
    isShaking,
    debugStats,
    startGame: startLoop,
    togglePause,
    setFlappingInput,
  } = useBirdGameLoop({
    canvasRef,
    theme,
    debugMode,
    onPillarPassed: handlePillarPassed,
    onPhaseChange: handlePhaseChange,
  });

  setFlappingInputRef.current = setFlappingInput;

  // Đồng bộ đầu vào bay khi dùng Space hoặc chuyển phase
  useEffect(() => {
    if (phase !== 'PLAYING') {
      setFlappingInput(false);
      return;
    }
    if (controlMode === 'space') {
      setFlappingInput(manualFlap);
    } else {
      setFlappingInput(poseFlappingRef.current);
    }
  }, [phase, controlMode, manualFlap, setFlappingInput]);

  // Reset manualFlap khi không PLAYING hoặc quay lại Pose
  useEffect(() => {
    if (phase !== 'PLAYING' || controlMode !== 'space') {
      setManualFlap(false);
    }
  }, [phase, controlMode]);

  // Lưu điểm cao khi Game Over (CHỈ khi điều khiển bằng Pose thật)
  const gameOverSavedRef = useRef(false);
  useEffect(() => {
    if (phase !== 'GAMEOVER') {
      gameOverSavedRef.current = false;
      return;
    }
    if (gameOverSavedRef.current) return;
    gameOverSavedRef.current = true;

    if (controlMode === 'pose' && score > bestScore) {
      setBestScore(score);
      setIsNewBest(true);
      saveBirdHighScore({ bestScore: score });
    } else {
      setIsNewBest(false);
    }
  }, [phase, controlMode, score, bestScore]);

  useEffect(() => {
    onMediaActiveChange?.(phase !== 'GAMEOVER');
  }, [phase, onMediaActiveChange]);

  // Chuẩn bị pool ảnh meme theo phiên và giải phóng Blob URL khi rời Meme Bird
  const [debugActiveImage, setDebugActiveImage] = useState<ActiveBirdMemeImageInfo | null>(null);
  useEffect(() => {
    if (MEME_IMAGE_CONFIG.ENABLED_BIRD) {
      void prepareSession([1, 2, 3, 4, 5]);
    }
    return () => {
      onActivePlayChange?.(false);
      onMediaActiveChange?.(false);
      releaseMemeImages();
    };
  }, [onActivePlayChange, onMediaActiveChange]);

  const hasPoseBlocker =
    controlMode === 'pose' &&
    (modelState.isLoading || Boolean(modelState.errorCode) || Boolean(pose.cameraError));

  const poseCameraReady = pose.cameraReady;
  const startRound = useCallback(() => {
    if (controlMode === 'pose' && (hasPoseBlocker || !poseCameraReady)) {
      return;
    }
    const firstMeme = pickRandomMeme(activePoolRef.current);
    targetMemeRef.current = firstMeme;
    setTargetMeme(firstMeme);
    setMemeChangeSeq((seq) => seq + 1);
    setIsNewBest(false);
    setManualFlap(false);
    resetForMemeChangeRef.current(firstMeme.poseId);
    startLoop();
  }, [controlMode, hasPoseBlocker, poseCameraReady, startLoop]);

  const handleEnableSpaceFallback = useCallback(() => {
    sfx.playClick();
    setManualFlap(false);
    setControlMode('space');
  }, []);

  const handleReturnToPoseMode = useCallback(() => {
    sfx.playClick();
    setManualFlap(false);
    setControlMode('pose');
  }, []);

  const toggleMemeInPool = (id: string) => {
    setSelectedMemeIds((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        if (prev.length <= 1) return prev;
        sfx.playClick();
        const next = prev.filter((item) => item !== id);
        if (targetMeme.id === id) {
          const nextPool = MEMES.filter((m) => next.includes(m.id));
          const replacement = pickRandomMeme(nextPool);
          setTargetMeme(replacement);
          setMemeChangeSeq((s) => s + 1);
        }
        return next;
      }
      sfx.playSelect();
      return [...prev, id];
    });
  };

  // Phím tắt: Space/Enter bắt đầu & giữ Space bay (trong chế độ Space), P tạm dừng, F toàn màn hình
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsDisabled) return;

      const target = e.target as HTMLElement | null;
      const isInteractiveButton =
        target &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA');

      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (phase === 'READY' || phase === 'GAMEOVER') {
          startRound();
        } else if (phase === 'PLAYING' && controlMode === 'space') {
          setManualFlap(true);
        }
        return;
      }

      if (e.code === 'Enter' && !e.repeat && !isInteractiveButton) {
        if (phase === 'READY' || phase === 'GAMEOVER') {
          e.preventDefault();
          startRound();
        }
        return;
      }

      if (e.code === 'KeyP' && !e.repeat) {
        if (phase === 'PLAYING' || phase === 'PAUSED') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (e.code === 'KeyF' && !e.repeat && !isInteractiveButton) {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setManualFlap(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    phase,
    controlMode,
    shortcutsDisabled,
    startRound,
    togglePause,
    toggleFullscreen,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (controlMode !== 'space') return;
    if (phase === 'READY') {
      startRound();
      return;
    }
    if (phase === 'PLAYING') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      setManualFlap(true);
    }
  };

  const handleCanvasPointerRelease = () => {
    setManualFlap(false);
  };

  const birdDebugStatusText =
    controlMode === 'space'
      ? manualFlap
        ? 'ĐẠT (SPACE)'
        : 'KHÔNG (SPACE)'
      : pose.inGracePeriod
        ? 'ÂN HẠN (~300ms)'
        : pose.debugStats.passedRaw
          ? 'ĐẠT (passedRaw)'
          : pose.debugStats.holdingLift
            ? 'GIỮ (HOLD_MS)'
            : 'KHÔNG';

  return (
    <section className="relative z-10 w-full max-w-6xl mx-auto px-3 sm:px-5 py-4 pb-20 md:pb-6">
      {/* Gợi ý xoay ngang trên mobile dọc */}
      <div className="sm:hidden mb-2 text-center portrait:block landscape:hidden">
        <p className="font-body font-semibold text-xs text-[var(--accent-primary)]">
          Gợi ý: Xoay ngang điện thoại để khung bay rộng và nhìn camera rõ hơn!
        </p>
      </div>

      {/* Khung target Fullscreen */}
      <div
        ref={containerRef}
        className={[
          isPseudoFullscreen
            ? 'fixed inset-0 z-50 h-[100dvh] w-screen bg-[var(--bg-canvas)] p-2 sm:p-4 flex flex-col items-center justify-center'
            : isFullscreen
              ? 'w-screen h-[100dvh] bg-[var(--bg-canvas)] p-2 sm:p-4 flex flex-col items-center justify-center'
              : 'w-full flex flex-col items-center',
        ].join(' ')}
      >
        {/* Khung game 16:9 */}
        <div
          style={{ containerType: 'inline-size' }}
          className={[
            'theme-panel relative w-full aspect-video max-h-[calc(100dvh-140px)] overflow-hidden select-none',
            isFullscreen || isPseudoFullscreen
              ? 'max-w-[min(1280px,calc((100dvh-24px)*16/9))] max-h-[calc(100dvh-24px)]'
              : 'max-w-[calc((100dvh-140px)*16/9)]',
            isShaking ? 'animate-screen-shake' : '',
          ].join(' ')}
        >
          {/* Canvas Pixel 320x180 */}
          <canvas
            ref={canvasRef}
            width={BIRD_CONFIG.LOGICAL_WIDTH}
            height={BIRD_CONFIG.LOGICAL_HEIGHT}
            onPointerDown={handleCanvasPointerDown}
            onPointerUp={handleCanvasPointerRelease}
            onPointerCancel={handleCanvasPointerRelease}
            className={[
              'w-full h-full pixelated block touch-none transform-gpu',
              controlMode === 'space' ? 'cursor-pointer' : 'cursor-default',
            ].join(' ')}
          />

          {/* Lớp HUD tách biệt */}
          <div className="absolute inset-0 pointer-events-none p-2 sm:p-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              {/* HUD GÓC TRÊN TRÁI */}
              <div className="flex flex-col gap-1.5 sm:gap-2 items-start">
                <div
                  className={[
                    'px-2.5 py-1 sm:px-4 sm:py-2 flex flex-wrap items-center gap-2.5 sm:gap-4 pointer-events-auto',
                    theme === 'pixel'
                      ? 'bg-[var(--scrim)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)] shadow-[var(--shadow-hard-sm)]'
                      : 'theme-subpanel',
                  ].join(' ')}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-body font-extrabold text-xs text-[var(--muted)]">
                      ĐIỂM
                    </span>
                    <span className="font-numeric text-xs sm:text-base text-[var(--gold)]">
                      {score}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="font-numeric text-xs text-[var(--muted)]">
                      BEST
                    </span>
                    <span className="font-numeric text-xs sm:text-sm text-[var(--text)]">
                      {bestScore}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-1"
                    aria-label={`Mạng còn lại: ${lives} trên ${BIRD_CONFIG.LIVES}`}
                  >
                    {Array.from({ length: BIRD_CONFIG.LIVES }).map((_, idx) => (
                      <PixelHeartIcon
                        key={idx}
                        size={15}
                        filled={idx < lives}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-auto">
                  <span
                    className={[
                      'theme-pill px-2.5 py-1 text-xs font-body font-extrabold border',
                      controlMode === 'space'
                        ? theme === 'pixel'
                          ? 'bg-[var(--panel-2)] text-[var(--gold)] border-[var(--ink)]'
                          : 'bg-[#151B37]/90 text-[#FBBF24] border-[rgba(251,191,36,0.35)]'
                        : theme === 'pixel'
                          ? 'bg-[var(--scrim)] text-[var(--green)] border-[var(--ink)]'
                          : 'bg-[#0F2933]/90 text-[#34D399] border-[rgba(52,211,153,0.38)]',
                    ].join(' ')}
                  >
                    {controlMode === 'space'
                      ? 'CHẾ ĐỘ THỬ (SPACE)'
                      : 'CAMERA POSE'}
                  </span>

                  {controlMode === 'space' &&
                    (phase === 'READY' || phase === 'GAMEOVER') && (
                      <PixelButton
                        variant="outline"
                        size="sm"
                        onClick={handleReturnToPoseMode}
                        className="!px-2.5 !min-h-[34px] text-xs"
                      >
                        DÙNG CAMERA
                      </PixelButton>
                    )}

                  {(phase === 'PLAYING' || phase === 'PAUSED') && (
                    <PixelButton
                      variant="outline"
                      size="sm"
                      onClick={togglePause}
                      aria-label={
                        phase === 'PAUSED' ? 'Tiếp tục (P)' : 'Tạm dừng (P)'
                      }
                      title={
                        phase === 'PAUSED' ? 'Tiếp tục (P)' : 'Tạm dừng (P)'
                      }
                      className="!px-2.5 !min-h-[34px] text-xs"
                    >
                      {phase === 'PAUSED' ? (
                        <PixelPlayIcon size={15} />
                      ) : (
                        <PixelPauseIcon size={15} />
                      )}
                      <span className="hidden sm:inline">
                        {phase === 'PAUSED' ? 'TIẾP TỤC' : 'TẠM DỪNG'}
                      </span>
                    </PixelButton>
                  )}

                  <FullscreenButton
                    isFullscreen={isFullscreen}
                    onToggle={toggleFullscreen}
                  />
                </div>
              </div>

              {/* HUD GÓC TRÊN PHẢI: Ô Camera 4:3 + Thẻ MEME HIỆN TẠI */}
              <div
                style={{
                  width: `min(${MEME_IMAGE_CONFIG.BIRD_CARD_MAX_W_PCT}%, clamp(98px, calc(16.5cqw * ${MEME_IMAGE_CONFIG.BIRD_CARD_SCALE}), ${MEME_IMAGE_CONFIG.BIRD_CARD_MAX_W_PCT}cqw))`,
                }}
                className="flex flex-col items-end gap-1.5 sm:gap-2 shrink-0 pointer-events-auto"
              >
                <div className="w-full max-w-[clamp(96px,18.5cqw,220px)]">
                  <CameraBox
                    videoRef={cameraVideoRef}
                    skeletonCanvasRef={skeletonCanvasRef}
                    showSkeleton={modelState.settings.showSkeleton}
                    controlMode={controlMode}
                    cameraReady={pose.cameraReady}
                    cameraError={pose.cameraError}
                    isFlapping={pose.isFlapping}
                  />
                </div>
                <MemeCard
                  meme={targetMeme}
                  memeChangeSeq={memeChangeSeq}
                  pillarScore={score}
                  similarity={pose.similarity}
                  threshold={modelState.settings.threshold}
                  faceScore={pose.faceScore}
                  handScore={pose.handScore}
                  faceThr={pose.faceThr}
                  handThr={pose.handThr}
                  faceOk={pose.faceOk}
                  handOk={pose.handOk}
                  needsHand={pose.needsHand}
                  controlMode={controlMode}
                  isFlapping={pose.isFlapping}
                  inGracePeriod={pose.inGracePeriod}
                  onActiveImageChange={debugMode ? setDebugActiveImage : undefined}
                />
              </div>
            </div>

            {controlMode === 'pose' && phase === 'PLAYING' && pose.degradedReason && (
              <div className="theme-subpanel self-start max-w-md px-2.5 py-1.5 flex items-center gap-2 text-xs font-body font-medium text-[var(--accent-warn)]">
                <PixelWarningIcon size={15} />
                <span>{pose.degradedReason}</span>
              </div>
            )}
          </div>

          {/* MÀN HÌNH ĐANG TẢI MEDIAPIPE */}
          {controlMode === 'pose' &&
            modelState.isLoading &&
            phase === 'READY' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[var(--scrim)]/70 overflow-y-auto">
                <div className="theme-panel p-4 sm:p-7 max-w-md w-full text-center flex flex-col items-center gap-3.5 animate-soft-zoom my-auto">
                  <p className="font-body font-extrabold text-base sm:text-xl text-[var(--accent-primary)]">
                    {modelState.loadingStatus}
                  </p>
                  <p className="font-body font-medium text-xs sm:text-sm text-[var(--text-secondary)]">
                    Đang nạp MediaPipe vào trình duyệt (Lần đầu tải hơi lâu, chỉ tải một lần).
                  </p>
                  <PixelBar
                    value={modelState.loadingProgress / 100}
                    label="TIẾN TRÌNH NẠP"
                    showThreshold={false}
                    mode="loading"
                  />
                  <PixelButton
                    variant="outline"
                    size="sm"
                    onClick={handleEnableSpaceFallback}
                  >
                    CHẾ ĐỘ THỬ (SPACE)
                  </PixelButton>
                </div>
              </div>
            )}

          {/* MÀN HÌNH LỖI MODEL / CAMERA + NÚT CHẾ ĐỘ THỬ (SPACE) */}
          {controlMode === 'pose' &&
            !modelState.isLoading &&
            (modelState.errorCode || pose.cameraError) &&
            phase === 'READY' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[var(--scrim)]/75 overflow-y-auto">
                <div className="theme-alert p-4 sm:p-6 max-w-md w-full text-center flex flex-col items-center gap-3 animate-soft-zoom my-auto">
                  <PixelWarningIcon size={36} />
                  <h2 className="font-body font-extrabold text-base sm:text-xl text-[var(--coral)]">
                    {modelState.errorCode === 'MEDIAPIPE_LOAD_ERROR'
                      ? 'KHÔNG TẢI ĐƯỢC MEDIAPIPE'
                      : pose.cameraError === 'PERMISSION_DENIED'
                        ? 'TỪ CHỐI QUYỀN CAMERA'
                        : pose.cameraError === 'NO_CAMERA'
                          ? 'KHÔNG TÌM THẤY CAMERA'
                          : 'CHƯA BẬT ĐƯỢC CAMERA'}
                  </h2>
                  <p className="font-body font-medium text-xs sm:text-sm text-[var(--text-primary)] leading-snug">
                    {modelState.errorMessage ?? pose.cameraErrorMsg}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 w-full mt-1">
                    <PixelButton
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (modelState.errorCode) {
                          void modelState.retryLoad();
                        } else {
                          pose.retryCamera();
                        }
                      }}
                    >
                      THỬ LẠI
                    </PixelButton>
                    <PixelButton
                      variant="gold"
                      size="sm"
                      onClick={handleEnableSpaceFallback}
                    >
                      CHẾ ĐỘ THỬ (SPACE)
                    </PixelButton>
                  </div>
                </div>
              </div>
            )}

          {/* MÀN HÌNH READY */}
          {phase === 'READY' && !hasPoseBlocker && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-2.5 sm:p-4 bg-[var(--scrim)]/45 overflow-y-auto">
              <div className="theme-panel p-3.5 sm:p-5 max-w-lg w-full text-center flex flex-col items-center gap-2.5 sm:gap-3 animate-soft-zoom my-auto">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="font-body font-extrabold text-xs uppercase tracking-[0.06em] text-[var(--accent-primary)]">
                    {controlMode === 'pose'
                      ? 'ĐIỀU KHIỂN BẰNG POSE (MEDIAPIPE)'
                      : 'CHẾ ĐỘ THỬ (SPACE)'}
                  </span>
                </div>

                <h2
                  className={[
                    'hero-logo-text font-bold',
                    theme === 'pixel'
                      ? 'text-[clamp(1.15rem,3.6cqw,2.1rem)] leading-[1.25]'
                      : 'text-2xl sm:text-4xl leading-none',
                  ].join(' ')}
                >
                  MEME BIRD
                </h2>

                {controlMode === 'pose' ? (
                  <p className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
                    <span className="text-[var(--accent-info)] font-bold">
                      Hãy cho thấy mặt (và tay với Pose 2–5) trong khung camera.
                    </span>{' '}
                    Giữ đúng pose mục tiêu để bay lên, thả pose để hạ xuống. Vượt
                    mỗi cột sẽ đổi sang pose mới!
                  </p>
                ) : (
                  <p className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
                    Giữ{' '}
                    <span className="text-[var(--accent-primary)] font-bold">
                      SPACE
                    </span>{' '}
                    hoặc{' '}
                    <span className="text-[var(--accent-primary)] font-bold">
                      CHẠM GIỮ
                    </span>{' '}
                    màn hình để bay lên. Pose vẫn đổi khi qua cột để thử giao
                    diện (chưa lưu kỷ lục).
                  </p>
                )}

                {controlMode === 'pose' && !modelState.hasDataset && (
                  <p className="font-body font-semibold text-xs text-[var(--accent-info)] leading-tight">
                    Chưa có dataset, đang dùng luật
                  </p>
                )}

                {/* Chọn bộ 5 pose trước khi chơi */}
                <div className="theme-subpanel w-full p-2 sm:p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-body font-bold text-[var(--text-secondary)]">
                    <span>
                      Chọn bộ pose ({activeMemePool.length}/{MEMES.length}, tối
                      thiểu 1):
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {MEMES.map((m) => {
                      const active = selectedMemeIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleMemeInPool(m.id)}
                          aria-pressed={active}
                          className={[
                            'px-2 py-1 flex items-center gap-1.5 text-xs font-display font-bold cursor-pointer transition-all duration-150 pixel-focus',
                            'rounded-[var(--radius-sm)] border-[var(--border-width-sm)]',
                            active
                              ? theme === 'pixel'
                                ? 'bg-[var(--green)] text-[var(--text-on-accent)] border-[var(--ink)]'
                                : 'bg-[#10B981]/25 text-[#34D399] border-[#34D399]/70'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)] opacity-60',
                          ].join(' ')}
                        >
                          <img
                            src={m.image}
                            alt=""
                            className="w-4 h-4 object-contain pixelated"
                          />
                          <span>Pose {m.poseId}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <PixelButton
                    variant="start"
                    size="md"
                    disabled={controlMode === 'pose' && !pose.cameraReady}
                    onClick={startRound}
                  >
                    {controlMode === 'pose' && !pose.cameraReady
                      ? 'ĐANG BẬT CAMERA...'
                      : 'START'}
                  </PixelButton>

                  {controlMode === 'pose' && (
                    <PixelButton
                      variant="outline"
                      size="sm"
                      onClick={handleEnableSpaceFallback}
                    >
                      CHẾ ĐỘ THỬ (SPACE)
                    </PixelButton>
                  )}
                </div>

                {controlMode === 'pose' && (
                  <p className="font-body text-xs text-[var(--text-secondary)] leading-tight">
                    Mọi xử lý chạy trên trình duyệt, không lưu hay gửi ảnh/video (model chỉ được tải từ CDN).
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ĐẾM NGƯỢC 3 - 2 - 1 - GO! */}
          {phase === 'COUNTDOWN' && countdownLabel && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <span
                key={countdownLabel}
                className={[
                  theme === 'pixel'
                    ? 'font-numeric text-5xl sm:text-6xl animate-pixel-pop drop-shadow-[4px_5px_0_var(--ink)]'
                    : 'font-display font-extrabold text-6xl sm:text-7xl animate-soft-zoom drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)]',
                  countdownLabel === 'GO!'
                    ? 'text-[var(--green)]'
                    : 'text-[var(--gold)]',
                ].join(' ')}
              >
                {countdownLabel}
              </span>
            </div>
          )}

          {/* MÀN HÌNH TẠM DỪNG */}
          {phase === 'PAUSED' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[var(--scrim)]/65 overflow-y-auto">
              <div className="theme-panel p-5 sm:p-6 max-w-sm w-full text-center flex flex-col items-center gap-3.5 animate-soft-zoom my-auto">
                <h2 className="font-body font-extrabold text-2xl sm:text-3xl text-[var(--accent-primary)]">
                  TẠM DỪNG
                </h2>
                <p className="font-body font-medium text-xs sm:text-sm text-[var(--text-secondary)]">
                  Nhấn P hoặc nút bên dưới để tiếp tục. Vòng nhận diện đang tạm
                  dừng.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 w-full">
                  <PixelButton variant="gold" size="sm" onClick={togglePause}>
                    TIẾP TỤC
                  </PixelButton>
                  <PixelButton variant="outline" size="sm" onClick={startRound}>
                    CHƠI LẠI
                  </PixelButton>
                </div>
              </div>
            </div>
          )}

          {/* MÀN HÌNH GAME OVER */}
          {phase === 'GAMEOVER' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[var(--scrim)]/70 overflow-y-auto">
              <div className="w-full max-w-sm flex flex-col items-center gap-2.5 sm:gap-3 text-center my-auto">
                <h2
                  className={[
                    'animate-gameover-drop leading-none',
                    theme === 'pixel'
                      ? 'font-numeric text-2xl sm:text-3xl text-[var(--coral)] drop-shadow-[4px_5px_0_var(--ink)]'
                      : 'font-display font-extrabold text-3xl sm:text-4xl text-[#FF4D4D] drop-shadow-[0_6px_20px_rgba(255,77,77,0.4)]',
                  ].join(' ')}
                >
                  GAME OVER
                </h2>

                <div
                  style={
                    theme === 'pixel'
                      ? ({ '--frame-color': 'var(--coral)' } as React.CSSProperties)
                      : undefined
                  }
                  className="theme-panel p-4 sm:p-5 w-full flex flex-col gap-3 animate-gameover-panel relative"
                >
                  {isNewBest && controlMode === 'pose' && (
                    <div className="flex justify-center">
                      <span
                        className={[
                          'theme-pill px-3 py-0.5 font-numeric text-xs animate-new-best border-2',
                          theme === 'pixel'
                            ? 'bg-[var(--gold)] text-[var(--text-on-accent)] border-[var(--ink)]'
                            : 'bg-[#FBBF24] text-[#0B1126] border-[#FEF08A]',
                        ].join(' ')}
                      >
                        NEW BEST!
                      </span>
                    </div>
                  )}

                  <div className="theme-subpanel p-3 flex items-center justify-around gap-3">
                    <div className="flex flex-col">
                      <span className="font-body font-extrabold text-xs text-[var(--text-secondary)]">
                        POSE ĐÃ VƯỢT
                      </span>
                      <span className="font-numeric text-xl text-[var(--gold)] mt-1">
                        {score}
                      </span>
                    </div>
                    <div className="w-px h-8 bg-[var(--border-subtle)]" />
                    <div className="flex flex-col">
                      <span className="font-body font-extrabold text-xs text-[var(--text-secondary)]">
                        KỶ LỤC
                      </span>
                      <span className="font-numeric text-xl text-[var(--gold)] mt-1">
                        {bestScore}
                      </span>
                    </div>
                  </div>

                  {controlMode === 'space' && (
                    <p className="font-body font-medium text-xs text-[var(--text-secondary)]">
                      Đang ở chế độ thử bằng Space — không lưu điểm cao.
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 mt-1">
                    <PixelButton
                      variant="gold"
                      size="sm"
                      onClick={startRound}
                      className="animate-stagger-1 w-full sm:w-auto"
                    >
                      CHƠI LẠI
                    </PixelButton>
                    <PixelButton
                      variant="primary"
                      size="sm"
                      onClick={onExitToMimic}
                      className="animate-stagger-2 w-full sm:w-auto"
                    >
                      VỀ MIMIC
                    </PixelButton>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bảng thông số Debug (?debug=1) */}
        {debugMode && (
          <div className="mt-3 w-full">
            <PoseDebugPanel
              snapshot={pose.debugStats.snapshot}
              targetPoseId={targetMeme.poseId}
              targetLabel={targetMeme.label}
              delegateUsed={modelState.delegateUsed}
              memeImageInfo={debugActiveImage}
              birdExtra={{
                fps: debugStats.fps,
                vy: debugStats.vy,
                scrollSpeed: debugStats.scrollSpeed,
                statusText: birdDebugStatusText,
              }}
            />
          </div>
        )}
      </div>
    </section>
  );
};
