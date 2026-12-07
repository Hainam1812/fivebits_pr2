import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BIRD_CONFIG, MEMES, THRESHOLD } from '../config';
import { useBirdGameLoop } from '../hooks/useBirdGameLoop';
import { useFullscreen } from '../hooks/useFullscreen';
import { usePoseControl } from '../hooks/usePoseControl';
import type { TeachableModelState } from '../hooks/useTeachableModel';
import { sfx } from '../lib/sfx';
import { loadBirdHighScore, saveBirdHighScore } from '../lib/storage';
import type { BirdControlMode, BirdGamePhase, MemeItem } from '../types';
import { CameraBox } from './CameraBox';
import { FullscreenButton } from './FullscreenButton';
import { MemeCard } from './MemeCard';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import {
  PixelHeartIcon,
  PixelPauseIcon,
  PixelPlayIcon,
  PixelWarningIcon,
} from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface BirdGameProps {
  modelState: TeachableModelState;
  debugMode: boolean;
  shortcutsDisabled?: boolean;
  onActivePlayChange?: (active: boolean) => void;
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
  onExitToMimic,
}) => {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraHostRef = useRef<HTMLDivElement | null>(null);

  // Chế độ điều khiển: 'pose' (Camera + Teachable Machine) hoặc 'space' (Chế độ thử)
  const [controlMode, setControlMode] = useState<BirdControlMode>('pose');
  const [manualFlap, setManualFlap] = useState(false);

  // Chọn bộ meme trước khi chơi (mặc định tất cả, ít nhất 1)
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

  const phaseForPoseRef = useRef<BirdGamePhase>('READY');
  const [phaseMirror, setPhaseMirror] = useState<BirdGamePhase>('READY');

  // Hook điều khiển bằng Pose (tái sử dụng modelState dùng chung, camera 4:3, EMA + HOLD)
  const pose = usePoseControl({
    enabled: controlMode === 'pose',
    phase: phaseMirror,
    targetClassName: targetMeme.className,
    modelState,
    cameraHostRef,
    debugMode,
  });

  const resetForMemeChangeRef = useRef(pose.resetForMemeChange);
  resetForMemeChangeRef.current = pose.resetForMemeChange;

  // Đổi meme CHỈ khi vượt qua 1 cột (onPillarPassed)
  const handlePillarPassed = useCallback((_newScore: number) => {
    const pool = activePoolRef.current;
    if (pool.length > 1) {
      const next = pickRandomMeme(pool, targetMemeRef.current.id);
      targetMemeRef.current = next;
      setTargetMeme(next);
      setMemeChangeSeq((seq) => seq + 1);
    }
    // Reset EMA, bộ ổn định, HOLD_MS và bật khoảng ân hạn ~300ms
    resetForMemeChangeRef.current();
  }, []);

  const handlePhaseChange = useCallback(
    (nextPhase: BirdGamePhase) => {
      phaseForPoseRef.current = nextPhase;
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

  // Giao diện đầu vào thống nhất (isFlapping) cho cả Pose và Space/chạm
  const effectiveFlapping =
    phase === 'PLAYING'
      ? controlMode === 'pose'
        ? pose.isFlapping
        : manualFlap
      : false;

  useEffect(() => {
    setFlappingInput(effectiveFlapping);
  }, [effectiveFlapping, setFlappingInput]);

  // Reset manualFlap khi không ở trạng thái PLAYING hoặc đổi sang pose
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

  // Dọn trạng thái active khi unmount
  useEffect(() => {
    return () => {
      onActivePlayChange?.(false);
    };
  }, [onActivePlayChange]);

  const hasPoseBlocker =
    controlMode === 'pose' &&
    (modelState.isLoading || Boolean(modelState.errorCode) || Boolean(pose.cameraError));

  const startRound = useCallback(() => {
    if (controlMode === 'pose' && (hasPoseBlocker || !pose.cameraReady)) {
      return;
    }
    const firstMeme = pickRandomMeme(activePoolRef.current);
    targetMemeRef.current = firstMeme;
    setTargetMeme(firstMeme);
    setMemeChangeSeq((seq) => seq + 1);
    setIsNewBest(false);
    setManualFlap(false);
    pose.resetForMemeChange();
    startLoop();
  }, [controlMode, hasPoseBlocker, pose, startLoop]);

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
        if (prev.length <= 1) return prev; // Ít nhất 1 meme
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

      if (e.code === 'KeyF' && !e.repeat) {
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

  const missingLabels = useMemo(() => {
    if (modelState.modelLabels.length === 0) return [];
    return activeMemePool.filter(
      (m) => !modelState.modelLabels.includes(m.className)
    );
  }, [activeMemePool, modelState.modelLabels]);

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
          className={[
            'theme-panel relative w-full aspect-video max-h-[calc(100dvh-140px)] overflow-hidden select-none',
            isFullscreen ? 'max-w-[1280px] max-h-[calc(100dvh-24px)]' : '',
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
              'w-full h-full pixelated block touch-none',
              controlMode === 'space' ? 'cursor-pointer' : 'cursor-default',
            ].join(' ')}
          />

          {/* Lớp HUD tách biệt (không che vùng chim & cột ở giữa/trái) */}
          <div className="absolute inset-0 pointer-events-none p-2 sm:p-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              {/* HUD GÓC TRÊN TRÁI: Điểm, Best, 3 Tim, Nhãn chế độ, Pause & Fullscreen */}
              <div className="flex flex-col gap-1.5 sm:gap-2 items-start">
                <div className="theme-subpanel px-2.5 py-1 sm:px-4 sm:py-2 flex flex-wrap items-center gap-2.5 sm:gap-4 pointer-events-auto">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display font-bold text-[11px] sm:text-xs text-[var(--text-secondary)]">
                      ĐIỂM
                    </span>
                    <span className="font-numeric text-xs sm:text-base text-[var(--accent-primary)]">
                      {score}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="font-numeric text-[9px] sm:text-xs text-[var(--text-secondary)]">
                      BEST
                    </span>
                    <span className="font-numeric text-[11px] sm:text-sm text-[var(--text-primary)]">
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
                      'theme-pill px-2.5 py-1 text-[10px] sm:text-[11px] font-display font-bold border',
                      controlMode === 'space'
                        ? theme === 'pixel'
                          ? 'bg-[#1F2650] text-[#E8C27A] border-[#070A15]'
                          : 'bg-[#151B37]/90 text-[#FBBF24] border-[rgba(251,191,36,0.35)]'
                        : theme === 'pixel'
                          ? 'bg-[#122D2B] text-[#34D3A0] border-[#070A15]'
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
                        className="!px-2.5 !min-h-[34px] text-[11px]"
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

              {/* HUD GÓC TRÊN PHẢI: Ô Camera 4:3 + Thẻ MEME HIỆN TẠI (luôn mount để giữ webcam khi đổi theme/fullscreen) */}
              <div className="w-[23%] min-w-[96px] max-w-[186px] flex flex-col gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
                <CameraBox
                  cameraHostRef={cameraHostRef}
                  controlMode={controlMode}
                  cameraReady={pose.cameraReady}
                  cameraError={pose.cameraError}
                  isFlapping={pose.isFlapping}
                />
                <MemeCard
                  meme={targetMeme}
                  memeChangeSeq={memeChangeSeq}
                  similarity={pose.similarity}
                  controlMode={controlMode}
                  isFlapping={pose.isFlapping}
                  inGracePeriod={pose.inGracePeriod}
                />
              </div>
            </div>
          </div>

          {/* MÀN HÌNH ĐANG TẢI MODEL (khi dùng chế độ Pose) */}
          {controlMode === 'pose' &&
            modelState.isLoading &&
            phase === 'READY' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[#070A15]/70 overflow-y-auto">
                <div className="theme-panel p-4 sm:p-7 max-w-md w-full text-center flex flex-col items-center gap-3.5 animate-soft-zoom">
                  <p className="font-display font-bold text-base sm:text-xl text-[var(--accent-primary)]">
                    ĐANG TẢI MODEL...
                  </p>
                  <p className="font-body font-medium text-xs sm:text-sm text-[var(--text-secondary)]">
                    Đang nạp mạng nơ-ron Teachable Machine vào trình duyệt (chỉ
                    tải một lần).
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

          {/* MÀN HÌNH LỖI MODEL / CAMERA THÂN THIỆN + NÚT CHẾ ĐỘ THỬ (SPACE) */}
          {controlMode === 'pose' &&
            !modelState.isLoading &&
            (modelState.errorCode || pose.cameraError) &&
            phase === 'READY' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[#070A15]/75 overflow-y-auto">
                <div className="theme-alert p-4 sm:p-6 max-w-md w-full text-center flex flex-col items-center gap-3 animate-soft-zoom">
                  <PixelWarningIcon size={36} />
                  <h2 className="font-display font-extrabold text-base sm:text-xl text-[var(--accent-danger)]">
                    {modelState.errorCode === 'PLACEHOLDER_URL'
                      ? 'MODEL_URL CHƯA ĐƯỢC THAY'
                      : modelState.errorCode
                        ? 'KHÔNG TẢI ĐƯỢC MODEL'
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
                    {modelState.errorCode !== 'PLACEHOLDER_URL' && (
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
                    )}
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

          {/* MÀN HÌNH READY (CHỌN BỘ MEME + NHẮC CAMERA + QUYỀN RIÊNG TƯ) */}
          {phase === 'READY' && !hasPoseBlocker && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-2.5 sm:p-4 bg-[#070A15]/45 overflow-y-auto">
              <div className="theme-panel p-3.5 sm:p-5 max-w-lg w-full text-center flex flex-col items-center gap-2.5 sm:gap-3 animate-soft-zoom my-auto">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="font-display font-bold text-[11px] sm:text-xs uppercase tracking-[0.06em] text-[var(--accent-primary)]">
                    {controlMode === 'pose'
                      ? 'ĐIỀU KHIỂN BẰNG POSE'
                      : 'CHẾ ĐỘ THỬ (SPACE)'}
                  </span>
                </div>

                <h2 className="hero-logo-text text-2xl sm:text-4xl font-bold leading-none">
                  MEME BIRD
                </h2>

                {controlMode === 'pose' ? (
                  <p className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
                    <span className="text-[var(--accent-info)] font-bold">
                      Hãy cho thấy mặt trong khung camera.
                    </span>{' '}
                    Giữ đúng meme mục tiêu để bay lên, thả pose để hạ xuống. Vượt
                    mỗi cột sẽ đổi sang meme mới!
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
                    màn hình để bay lên. Meme vẫn đổi khi qua cột để thử giao
                    diện (chưa lưu kỷ lục).
                  </p>
                )}

                {/* Chọn bộ meme trước khi chơi */}
                <div className="theme-subpanel w-full p-2 sm:p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px] sm:text-xs font-body font-bold text-[var(--text-secondary)]">
                    <span>
                      Chọn bộ meme ({activeMemePool.length}/{MEMES.length}, tối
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
                            'px-2 py-1 flex items-center gap-1.5 text-[11px] sm:text-xs font-display font-bold cursor-pointer transition-all duration-150',
                            'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                            active
                              ? theme === 'pixel'
                                ? 'bg-[#34D3A0] text-[#070A15] border-[#070A15]'
                                : 'bg-[#10B981]/25 text-[#34D399] border-[#34D399]/70'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)] opacity-60',
                          ].join(' ')}
                        >
                          <img
                            src={m.image}
                            alt=""
                            className="w-4 h-4 object-contain pixelated"
                          />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cảnh báo nếu model thiếu label */}
                {controlMode === 'pose' && missingLabels.length > 0 && (
                  <p className="font-body font-semibold text-[11px] text-[var(--accent-warn)] leading-tight">
                    Lưu ý: Lớp {missingLabels.map((m) => m.className).join(', ')}{' '}
                    chưa khớp trong model ({modelState.modelLabels.join(', ')}).
                  </p>
                )}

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
                  <p className="font-body text-[10px] sm:text-[11px] text-[var(--text-secondary)] leading-tight">
                    Quyền riêng tư: Mọi xử lý chạy trực tiếp trên trình duyệt,
                    không lưu hoặc gửi ảnh/video ra ngoài.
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
                    ? 'font-numeric text-5xl sm:text-6xl animate-pixel-pop drop-shadow-[4px_5px_0_#070A15]'
                    : 'font-display font-extrabold text-6xl sm:text-7xl animate-soft-zoom drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)]',
                  countdownLabel === 'GO!'
                    ? 'text-[var(--accent-success)]'
                    : 'text-[var(--accent-primary)]',
                ].join(' ')}
              >
                {countdownLabel}
              </span>
            </div>
          )}

          {/* MÀN HÌNH TẠM DỪNG */}
          {phase === 'PAUSED' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#070A15]/65">
              <div className="theme-panel p-5 sm:p-6 max-w-sm w-full text-center flex flex-col items-center gap-3.5 animate-soft-zoom">
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[var(--accent-primary)]">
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
            <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-[#070A15]/70 overflow-y-auto">
              <div className="w-full max-w-sm flex flex-col items-center gap-2.5 sm:gap-3 text-center my-auto">
                <h2
                  className={[
                    'animate-gameover-drop leading-none',
                    theme === 'pixel'
                      ? 'font-numeric text-2xl sm:text-3xl text-[#FF4D4D] drop-shadow-[4px_5px_0_#070A15]'
                      : 'font-display font-extrabold text-3xl sm:text-4xl text-[#FF4D4D] drop-shadow-[0_6px_20px_rgba(255,77,77,0.4)]',
                  ].join(' ')}
                >
                  GAME OVER
                </h2>

                <div className="theme-panel p-4 sm:p-5 w-full flex flex-col gap-3 animate-gameover-panel relative">
                  {isNewBest && controlMode === 'pose' && (
                    <div className="flex justify-center">
                      <span
                        className={[
                          'theme-pill px-3 py-0.5 font-numeric text-[10px] sm:text-xs animate-new-best border',
                          theme === 'pixel'
                            ? 'bg-[#E8C27A] text-[#070A15] border-[#070A15]'
                            : 'bg-[#FBBF24] text-[#0B1126] border-[#FEF08A]',
                        ].join(' ')}
                      >
                        NEW BEST!
                      </span>
                    </div>
                  )}

                  <div className="theme-subpanel p-3 flex items-center justify-around gap-3">
                    <div className="flex flex-col">
                      <span className="font-display font-bold text-[11px] sm:text-xs text-[var(--text-secondary)]">
                        MEME ĐÃ BẮT CHƯỚC
                      </span>
                      <span className="font-numeric text-xl text-[var(--accent-primary)] mt-1">
                        {score}
                      </span>
                    </div>
                    <div className="w-px h-8 bg-[var(--border-subtle)]" />
                    <div className="flex flex-col">
                      <span className="font-display font-bold text-[11px] sm:text-xs text-[var(--text-secondary)]">
                        KỶ LỤC
                      </span>
                      <span className="font-numeric text-xl text-[var(--text-primary)] mt-1">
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
                      VỀ CHẾ ĐỘ CŨ
                    </PixelButton>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bảng thông số Debug (?debug=1) */}
        {debugMode && (
          <div className="theme-subpanel mt-3 px-4 py-3 w-full flex flex-col gap-2 font-body text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span className="text-[var(--accent-info)] font-bold">
                DEBUG (?debug=1) · MỤC TIÊU: {targetMeme.className} (
                {targetMeme.label})
              </span>
              <div className="flex flex-wrap items-center gap-3 font-numeric text-[11px]">
                <span className="text-[var(--text-primary)]">
                  FPS: {debugStats.fps}
                </span>
                <span className="text-[var(--accent-info)]">
                  PREDICT: {pose.debugStats.predictMs}ms
                </span>
                <span className="text-[var(--accent-primary)]">
                  vy: {debugStats.vy}
                </span>
                <span className="text-[var(--accent-success)]">
                  SPEED: {debugStats.scrollSpeed}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="text-[var(--text-secondary)]">
                EMA:{' '}
                <span className="font-numeric text-[var(--accent-primary)]">
                  {(pose.debugStats.ema * 100).toFixed(1)}%
                </span>{' '}
                (Ngưỡng {Math.round(THRESHOLD * 100)}%)
              </span>
              <span
                className={
                  pose.debugStats.passed || pose.debugStats.holdingLift
                    ? 'text-[var(--accent-success)]'
                    : 'text-[var(--text-secondary)]'
                }
              >
                Trạng thái:{' '}
                {controlMode === 'space'
                  ? manualFlap
                    ? 'ĐẠT (SPACE)'
                    : 'KHÔNG (SPACE)'
                  : pose.inGracePeriod
                    ? 'ÂN HẠN (~300ms)'
                    : pose.debugStats.passed
                      ? 'ĐẠT'
                      : pose.debugStats.holdingLift
                        ? 'GIỮ (HOLD_MS)'
                        : 'KHÔNG'}
              </span>
              <span className="text-[var(--text-secondary)]">
                Ổn định:{' '}
                <span className="font-numeric text-[var(--text-primary)]">
                  {pose.debugStats.stableCount}/{BIRD_CONFIG.STABLE_FRAMES_BIRD}
                </span>
              </span>
            </div>

            {controlMode === 'pose' &&
              pose.debugStats.allPredictions.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-[var(--border-subtle)]">
                  {pose.debugStats.allPredictions.map((pred) => {
                    const isTarget = pred.className === targetMeme.className;
                    return (
                      <div
                        key={pred.className}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--bg-canvas)]"
                      >
                        <span
                          className={
                            isTarget
                              ? 'text-[var(--accent-primary)] font-bold'
                              : 'text-[var(--text-secondary)]'
                          }
                        >
                          {pred.className}
                        </span>
                        <span className="font-numeric text-[11px] text-[var(--accent-info)]">
                          {(pred.probability * 100).toFixed(1)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
          </div>
        )}
      </div>
    </section>
  );
};
