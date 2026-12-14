import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GAME_SECONDS,
  MEMES,
  POSE_CONFIG,
  resolveMemeAccent,
  resolveMemeDifficulty,
} from '../config';
import { useCountdown } from '../hooks/useCountdown';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { PD, poseEngine, thrOf } from '../lib/poseEngine';
import { sfx } from '../lib/sfx';
import type {
  CameraErrorCode,
  GameResult,
  MemeDifficulty,
  MemeItem,
  PoseEngineSnapshot,
} from '../types';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import { PixelCameraIcon, PixelWarningIcon } from './PixelIcons';
import { PoseDebugPanel } from './PoseDebugPanel';
import { ResultOverlay } from './ResultOverlay';
import { useTheme } from './ThemeProvider';

const DIFFICULTY_PILL_CLASSES: Record<MemeDifficulty, string> = {
  Easy: 'bg-[var(--green)]/15 text-[var(--green)] border-[var(--green)]/60',
  Normal: 'bg-[var(--sky)]/15 text-[var(--sky)] border-[var(--sky)]/60',
  Hard: 'bg-[var(--rose)]/15 text-[var(--rose)] border-[var(--rose)]/60',
};

const HUD_THROTTLE_MS = 84; // <= 12Hz

interface GameScreenProps {
  meme: MemeItem;
  modelState: PoseEngineHookState;
  debugMode: boolean;
  onWin: (memeId: string, elapsedSeconds: number) => void;
  onChangeMeme: () => void;
}

interface HudValues {
  score: number;
  face: number;
  hand: number | null;
  faceThr: number;
  handThr: number;
  faceOk: boolean;
  handOk: boolean;
  needsHand: boolean;
  hasFace: boolean;
  handCount: number;
  streak: number;
  holdNeeded: number;
  degradedReason: string | null;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  meme,
  modelState,
  debugMode,
  onWin,
  onChangeMeme,
}) => {
  const { theme } = useTheme();
  const [roundKey, setRoundKey] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorCode>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string | null>(null);

  const poseDef = PD[meme.poseId];
  const initialNeedsHand = poseDef.hand !== null;
  const initialFaceThr = thrOf(poseDef.face);
  const initialHandThr = poseDef.hand ? thrOf(poseDef.hand) : POSE_CONFIG.THRESHOLD;
  const initialHold = poseEngine.getHoldFrames(meme.poseId);

  const [hud, setHud] = useState<HudValues>({
    score: 0,
    face: 0,
    hand: initialNeedsHand ? 0 : null,
    faceThr: initialFaceThr,
    handThr: initialHandThr,
    faceOk: false,
    handOk: !initialNeedsHand,
    needsHand: initialNeedsHand,
    hasFace: false,
    handCount: 0,
    streak: 0,
    holdNeeded: initialHold,
    degradedReason: null,
  });

  const [debugSnap, setDebugSnap] = useState<PoseEngineSnapshot | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const [cameraTilt, setCameraTilt] = useState({ rx: 0, ry: 0 });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestSnapRef = useRef<PoseEngineSnapshot | null>(null);
  const lastHudSyncRef = useRef(0);
  const lastStreakRef = useRef(0);
  const maxProbRef = useRef(0);
  const currentProbRef = useRef(0);
  const roundEndedRef = useRef(false);
  const isPlayingTimerRef = useRef(false);
  const debugModeRef = useRef(debugMode);
  debugModeRef.current = debugMode;

  const stopTimerRef = useRef<() => number>(() => 0);
  const onWinRef = useRef(onWin);
  onWinRef.current = onWin;

  const attachStreamToVideo = useCallback((stream: MediaStream) => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    void videoEl.play().catch(() => {
      // Autoplay handled by muted+playsInline
    });
  }, []);

  const stopDetection = useCallback(() => {
    poseEngine.stop();
    poseEngine.setTarget(null);
    poseEngine.setSkeletonCanvas(null);
  }, []);

  const handleTimeUp = useCallback(() => {
    if (roundEndedRef.current) return;
    roundEndedRef.current = true;
    isPlayingTimerRef.current = false;
    stopDetection();
    sfx.playLose();

    setResult({
      won: false,
      elapsedSeconds: GAME_SECONDS,
      finalProbability: currentProbRef.current,
      maxProbability: maxProbRef.current,
    });
  }, [stopDetection]);

  const { prepStep, remainingSeconds, isPlayingTimer, startSequence, stopTimer } =
    useCountdown({
      onTimeUp: handleTimeUp,
    });

  stopTimerRef.current = stopTimer;

  useEffect(() => {
    isPlayingTimerRef.current = isPlayingTimer;
  }, [isPlayingTimer]);

  // Kết nối skeleton overlay canvas theo cài đặt (tắt mặc định)
  useEffect(() => {
    if (!cameraReady || !isPlayingTimer || result) {
      poseEngine.setSkeletonCanvas(null);
      return;
    }
    poseEngine.setSkeletonCanvas(
      modelState.settings.showSkeleton ? skeletonCanvasRef.current : null
    );
    return () => {
      poseEngine.setSkeletonCanvas(null);
    };
  }, [cameraReady, isPlayingTimer, result, modelState.settings.showSkeleton]);

  // 1. Khởi tạo MediaPipe (1 lần) và giữ shared camera stream
  useEffect(() => {
    let cancelled = false;
    poseEngine.retainCamera();

    const setupHardware = async () => {
      setCameraError(null);
      setCameraErrorMsg(null);

      const loaded = await modelState.ensureModelLoaded();
      if (cancelled) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('NO_CAMERA');
        setCameraErrorMsg(
          'Trình duyệt hoặc thiết bị này không hỗ trợ truy cập camera (cần HTTPS).'
        );
        return;
      }

      try {
        const stream = await poseEngine.startCamera();
        if (cancelled) return;
        attachStreamToVideo(stream);
        setCameraReady(true);

        if (loaded) {
          startSequence();
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const errorObj = err as { name?: string };
        const name = errorObj?.name ?? '';

        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('PERMISSION_DENIED');
          setCameraErrorMsg(
            'Bạn đã từ chối quyền dùng camera. Hãy cấp quyền camera cho trang web trên thanh địa chỉ rồi bấm THỬ BẬT LẠI.'
          );
        } else if (
          name === 'NotFoundError' ||
          name === 'DevicesNotFoundError' ||
          name === 'OverconstrainedError'
        ) {
          setCameraError('NO_CAMERA');
          setCameraErrorMsg(
            'Không tìm thấy thiết bị camera nào đang kết nối. Hãy gắn webcam hoặc kiểm tra lại cài đặt thiết bị.'
          );
        } else {
          setCameraError('CAMERA_ERROR');
          setCameraErrorMsg(
            'Không thể khởi động camera (có thể đang được ứng dụng khác sử dụng). Hãy đóng ứng dụng kia và thử lại.'
          );
        }
      }
    };

    void setupHardware();

    return () => {
      cancelled = true;
      stopTimer();
      stopDetection();
      poseEngine.releaseCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meme.id, meme.poseId, roundKey]);

  // Đảm bảo stream gắn lại nếu video mount trễ
  useEffect(() => {
    if (!cameraReady) return;
    const stream = poseEngine.getCameraStream();
    if (stream) {
      attachStreamToVideo(stream);
    }
  }, [cameraReady, attachStreamToVideo, modelState.isLoading]);

  // 2. Sau khi hết 3-2-1-GO! -> gọi setTarget(poseId) + reset() + start()
  useEffect(() => {
    if (!isPlayingTimer || !cameraReady || roundEndedRef.current) {
      return;
    }

    roundEndedRef.current = false;
    maxProbRef.current = 0;
    currentProbRef.current = 0;
    lastStreakRef.current = 0;
    lastHudSyncRef.current = 0;
    latestSnapRef.current = null;

    poseEngine.setOptions({
      holdMsOverride: null,
      targetOnly: !debugModeRef.current,
    });
    poseEngine.setTarget(meme.poseId);
    poseEngine.reset();

    const unsubscribe = poseEngine.subscribe((snap) => {
      latestSnapRef.current = snap;
      if (roundEndedRef.current || !isPlayingTimerRef.current) return;

      const score = snap.target.score;
      currentProbRef.current = score;
      if (score > maxProbRef.current) {
        maxProbRef.current = score;
      }

      if (snap.streak > lastStreakRef.current && snap.streak < snap.holdNeeded) {
        sfx.playChargeStep(snap.streak);
      }
      lastStreakRef.current = snap.streak;

      // Kiểm tra thắng ngay lập tức khi đạt đủ chuỗi ổn định
      if (snap.target.passed) {
        roundEndedRef.current = true;
        isPlayingTimerRef.current = false;
        const elapsed = stopTimerRef.current();
        stopDetection();
        sfx.playWin();
        onWinRef.current(meme.id, elapsed);

        setHud({
          score,
          face: snap.target.face,
          hand: snap.target.hand,
          faceThr: snap.target.faceThr,
          handThr: snap.target.handThr,
          faceOk: snap.target.faceOk,
          handOk: snap.target.handOk,
          needsHand: snap.target.needsHand,
          hasFace: snap.hasFace,
          handCount: snap.handCount,
          streak: snap.streak,
          holdNeeded: snap.holdNeeded,
          degradedReason: snap.perf.degraded ? snap.perf.degradedReason : null,
        });
        if (debugModeRef.current) {
          setDebugSnap(snap);
        }

        setResult({
          won: true,
          elapsedSeconds: elapsed,
          finalProbability: score,
          maxProbability: maxProbRef.current,
        });
        return;
      }

      // Throttle HUD setState <= 12Hz
      const now = performance.now();
      if (now - lastHudSyncRef.current >= HUD_THROTTLE_MS) {
        lastHudSyncRef.current = now;
        setHud({
          score,
          face: snap.target.face,
          hand: snap.target.hand,
          faceThr: snap.target.faceThr,
          handThr: snap.target.handThr,
          faceOk: snap.target.faceOk,
          handOk: snap.target.handOk,
          needsHand: snap.target.needsHand,
          hasFace: snap.hasFace,
          handCount: snap.handCount,
          streak: snap.streak,
          holdNeeded: snap.holdNeeded,
          degradedReason: snap.perf.degraded ? snap.perf.degradedReason : null,
        });
        if (debugModeRef.current) {
          setDebugSnap(snap);
        }
      }
    });

    const handleVisibility = () => {
      if (document.hidden) {
        poseEngine.stop();
      } else if (isPlayingTimerRef.current && !roundEndedRef.current) {
        poseEngine.start();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    poseEngine.start();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribe();
      poseEngine.stop();
      poseEngine.setOptions({ holdMsOverride: null, targetOnly: true });
      poseEngine.setTarget(null);
    };
  }, [isPlayingTimer, cameraReady, meme.id, meme.poseId, stopDetection]);

  const handleReplay = () => {
    const def = PD[meme.poseId];
    const needsHand = def.hand !== null;
    roundEndedRef.current = false;
    maxProbRef.current = 0;
    currentProbRef.current = 0;
    lastStreakRef.current = 0;
    setResult(null);
    setDebugSnap(null);
    setHud({
      score: 0,
      face: 0,
      hand: needsHand ? 0 : null,
      faceThr: thrOf(def.face),
      handThr: def.hand ? thrOf(def.hand) : modelState.settings.threshold,
      faceOk: false,
      handOk: !needsHand,
      needsHand,
      hasFace: false,
      handCount: 0,
      streak: 0,
      holdNeeded: poseEngine.getHoldFrames(meme.poseId),
      degradedReason: null,
    });
    stopTimer();
    stopDetection();
    setRoundKey((k) => k + 1);
  };

  const handleCameraTilt = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.innerWidth < 768) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setCameraTilt({ rx: -y * 7, ry: x * 7 });
  };

  const resetCameraTilt = () => setCameraTilt({ rx: 0, ry: 0 });

  const formatTimer = (sec: number): string => {
    const whole = Math.ceil(sec);
    const clamped = Math.max(0, Math.min(GAME_SECONDS, whole));
    return `00:${clamped.toString().padStart(2, '0')}`;
  };

  const isLowWarn = remainingSeconds <= 10 && remainingSeconds > 5;
  const isCriticalWarn = remainingSeconds <= 5 && isPlayingTimer;

  const memeIndex = Math.max(
    0,
    MEMES.findIndex((m) => m.id === meme.id)
  );
  const accentStyle = resolveMemeAccent(meme, memeIndex, theme);
  const difficulty = resolveMemeDifficulty(meme);

  // Dòng gợi ý động theo trạng thái mặt/tay hiện tại
  const getDynamicHint = (): { text: string; tone: 'neutral' | 'warn' | 'good' } => {
    if (!isPlayingTimer) {
      return { text: meme.hint, tone: 'neutral' };
    }
    if (!hud.hasFace) {
      return { text: 'Chưa thấy khuôn mặt — đưa mặt vào giữa camera', tone: 'warn' };
    }
    if (!hud.needsHand) {
      if (hud.faceOk) {
        return { text: 'Biểu cảm đã đạt! Giữ nguyên tư thế!', tone: 'good' };
      }
      return { text: `Mục tiêu: ${meme.hint}`, tone: 'neutral' };
    }
    if (hud.handCount === 0 && !hud.handOk) {
      return { text: 'Chưa thấy tay — giơ tay vào khung camera', tone: 'warn' };
    }
    if (hud.faceOk && !hud.handOk) {
      return { text: 'Biểu cảm mặt đã đạt! Hãy chỉnh lại động tác tay', tone: 'neutral' };
    }
    if (!hud.faceOk && hud.handOk) {
      return { text: 'Động tác tay đã đạt! Hãy chỉnh biểu cảm khuôn mặt', tone: 'neutral' };
    }
    if (hud.faceOk && hud.handOk) {
      return { text: 'Mặt và tay đều đạt! Giữ nguyên tư thế!', tone: 'good' };
    }
    return { text: `Mục tiêu: ${meme.hint}`, tone: 'neutral' };
  };

  const dynamicHint = getDynamicHint();
  const activeThreshold = modelState.settings.threshold;
  const holdCountTotal = Math.max(1, hud.holdNeeded);

  return (
    <section className="relative z-10 max-w-6xl mx-auto px-4 py-4 sm:py-6">
      {/* Model Loading Screen */}
      {modelState.isLoading && (
        <div className="theme-panel p-6 sm:p-10 max-w-xl mx-auto my-8 text-center flex flex-col items-center gap-5">
          <p className="font-body font-extrabold text-lg sm:text-xl text-[var(--accent-primary)]">
            {modelState.loadingStatus}
          </p>
          <p className="font-body font-medium text-sm sm:text-base text-[var(--text-secondary)]">
            Đang nạp mô hình MediaPipe vào trình duyệt (Lần đầu tải hơi lâu, chỉ tải một lần).
          </p>
          <PixelBar
            value={modelState.loadingProgress / 100}
            label="TIẾN TRÌNH NẠP"
            showThreshold={false}
            mode="loading"
          />
        </div>
      )}

      {/* Friendly MediaPipe Error Notice */}
      {!modelState.isLoading && modelState.errorCode && (
        <div className="theme-alert p-4 mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <PixelWarningIcon size={24} className="mt-0.5" />
            <div>
              <p className="font-body font-extrabold text-sm sm:text-base text-[var(--accent-warn)] mb-1">
                KHÔNG TẢI ĐƯỢC MEDIAPIPE
              </p>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-primary)] leading-snug">
                {modelState.errorMessage}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PixelButton
              variant="primary"
              size="sm"
              onClick={() => {
                void modelState.retryLoad().then((res) => {
                  if (res) handleReplay();
                });
              }}
            >
              THỬ LẠI
            </PixelButton>
            <PixelButton variant="outline" size="sm" onClick={onChangeMeme}>
              ĐỔI POSE
            </PixelButton>
          </div>
        </div>
      )}

      {/* Degraded performance notice */}
      {!modelState.isLoading && !modelState.errorCode && hud.degradedReason && (
        <div className="theme-subpanel p-3 mb-4 flex items-center gap-2.5 text-xs sm:text-sm font-body text-[var(--accent-warn)]">
          <PixelWarningIcon size={18} />
          <span>{hud.degradedReason}</span>
        </div>
      )}

      {/* Small dataset notice */}
      {!modelState.isLoading && !modelState.errorCode && !modelState.hasDataset && (
        <div className="mb-3 text-center lg:text-right">
          <span className="inline-block theme-subpanel px-2.5 py-0.5 font-body font-semibold text-xs text-[var(--accent-info)]">
            Chưa có dataset, đang dùng luật
          </span>
        </div>
      )}

      {/* Main 2-Column Arena */}
      {!modelState.isLoading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT / TOP: TARGET MEME */}
          <div
            data-selected="true"
            style={
              {
                '--card-accent': accentStyle.border,
                '--card-glow': accentStyle.glow,
                '--card-glow-strong': accentStyle.glow,
              } as React.CSSProperties
            }
            className="lg:col-span-5 theme-card p-4 sm:p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span
                  className={[
                    'font-display font-bold text-sm text-[var(--accent-info)]',
                    theme === 'navy' ? 'uppercase tracking-[0.07em] text-xs' : '',
                  ].join(' ')}
                >
                  POSE {meme.poseId}
                </span>
                <span
                  className={[
                    'theme-pill font-display font-bold text-xs uppercase tracking-[0.06em] px-2 py-0.5 border',
                    DIFFICULTY_PILL_CLASSES[difficulty],
                  ].join(' ')}
                >
                  {difficulty}
                </span>
              </div>

              <span className="font-body font-extrabold text-xs sm:text-sm text-[var(--accent-success)]">
                ĐẠT KHI ≥{' '}
                <span className="font-numeric text-xs">
                  {Math.round(activeThreshold * 100)}%
                </span>
              </span>
            </div>

            <div className="w-full aspect-square max-w-[300px] mx-auto bg-[var(--bg-canvas)] border-[var(--border-width-sm)] border-[var(--border-subtle)] rounded-[var(--radius-sm)] p-4 flex items-center justify-center">
              <img
                src={meme.image}
                alt={meme.label}
                className="w-full h-full object-contain pixelated"
              />
            </div>

            <div className="text-center">
              <h2 className="font-body font-extrabold text-lg sm:text-2xl text-[var(--accent-primary)] mb-1">
                {meme.label}
              </h2>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-secondary)] leading-snug">
                {meme.hint}
              </p>
            </div>

            {/* Consecutive Hold Frames Indicator (theo C.HOLD) */}
            <div className="theme-subpanel p-3 flex items-center justify-between gap-3">
              <span className="font-body font-extrabold text-xs sm:text-sm text-[var(--text-secondary)]">
                GIỮ ỔN ĐỊNH (
                <span className="font-numeric text-xs text-[var(--text-primary)]">
                  {hud.streak}/{holdCountTotal}
                </span>
                )
              </span>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: holdCountTotal }).map((_, i) => {
                  const lit = i < hud.streak;
                  return (
                    <div
                      key={i}
                      className={[
                        'w-5 h-5 transition-colors duration-100',
                        theme === 'pixel'
                          ? 'rounded-[var(--radius-xs)] border-2 border-[var(--ink)]'
                          : 'rounded-full border',
                        lit
                          ? 'bg-[var(--accent-success)] border-[var(--accent-success)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT / BOTTOM: CAMERA + COUNTDOWN */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Countdown Header */}
            <div className="theme-panel p-4 flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <span
                  className={[
                    'font-body font-extrabold text-xs sm:text-sm text-[var(--text-secondary)]',
                    theme === 'navy' ? 'uppercase tracking-[0.07em]' : '',
                  ].join(' ')}
                >
                  THỜI GIAN CÒN LẠI
                </span>
                <span className="font-body font-semibold text-sm sm:text-base text-[var(--accent-info)]">
                  {modelState.errorCode
                    ? 'Chế độ xem trước camera'
                    : prepStep
                      ? 'Chuẩn bị tạo dáng!'
                      : isPlayingTimer
                        ? 'Đang chấm điểm bằng MediaPipe'
                        : 'Đang khởi tạo camera...'}
                </span>
              </div>

              <div
                className={[
                  'font-numeric text-xl sm:text-3xl px-4 py-2.5',
                  theme === 'pixel'
                    ? 'bg-[var(--scrim)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)] shadow-[var(--shadow-hard-sm)]'
                    : 'theme-subpanel',
                  isCriticalWarn
                    ? 'text-[var(--coral)] animate-timer-shake'
                    : isLowWarn
                      ? 'text-[var(--coral)]'
                      : 'text-[var(--gold)]',
                ].join(' ')}
              >
                {formatTimer(remainingSeconds)}
              </div>
            </div>

            {/* Camera Frame Wrapper (flat pixel-frame in Pixel mode; 3D tilt in Navy mode) */}
            <div
              onMouseMove={theme === 'pixel' ? undefined : handleCameraTilt}
              onMouseLeave={theme === 'pixel' ? undefined : resetCameraTilt}
              style={
                theme === 'pixel'
                  ? ({ '--frame-color': 'var(--gold)' } as React.CSSProperties)
                  : {
                      transform: `perspective(900px) rotateX(${cameraTilt.rx}deg) rotateY(${cameraTilt.ry}deg)`,
                    }
              }
              className={[
                'theme-panel p-3 sm:p-4',
                theme === 'pixel'
                  ? '!rounded-[var(--radius-md)]'
                  : 'transition-transform duration-150',
              ].join(' ')}
            >
              <div
                className={[
                  'relative w-full aspect-[4/3] max-h-[380px] mx-auto bg-[var(--bg-canvas)] border-[var(--border-width-sm)] border-[var(--border-subtle)] overflow-hidden flex items-center justify-center',
                  theme === 'pixel' ? 'rounded-[var(--radius-sm)]' : 'rounded-[calc(var(--radius-panel)-8px)]',
                ].join(' ')}
              >
                {/* Shared Video Feed (mirrored by CSS) */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1] block"
                />

                {/* Optional Skeleton Overlay Canvas */}
                <canvas
                  ref={skeletonCanvasRef}
                  className={[
                    'absolute inset-0 w-full h-full object-cover scale-x-[-1] pointer-events-none',
                    modelState.settings.showSkeleton ? 'block' : 'hidden',
                  ].join(' ')}
                />

                {/* Initializing Camera Overlay */}
                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[var(--bg-canvas)]">
                    <PixelCameraIcon size={44} />
                    <p className="font-body font-extrabold text-base text-[var(--accent-info)]">
                      ĐANG BẬT CAMERA...
                    </p>
                    <p className="font-body font-medium text-sm sm:text-base text-[var(--text-secondary)] max-w-xs">
                      Hãy bấm Cho phép (Allow) nếu trình duyệt hỏi quyền truy cập camera.
                    </p>
                  </div>
                )}

                {/* Friendly Camera Error Overlay */}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-4 bg-[var(--bg-surface)]">
                    <PixelWarningIcon size={44} />
                    <p className="font-body font-extrabold text-base sm:text-lg text-[var(--accent-danger)]">
                      {cameraError === 'PERMISSION_DENIED'
                        ? 'TỪ CHỐI QUYỀN CAMERA'
                        : cameraError === 'NO_CAMERA'
                          ? 'KHÔNG CÓ CAMERA'
                          : 'LỖI CAMERA'}
                    </p>
                    <p className="font-body font-medium text-sm sm:text-base text-[var(--text-primary)] max-w-sm leading-snug">
                      {cameraErrorMsg}
                    </p>
                    <PixelButton variant="gold" size="sm" onClick={handleReplay}>
                      THỬ BẬT LẠI
                    </PixelButton>
                  </div>
                )}

                {/* 3 - 2 - 1 - GO! Preparation Overlay */}
                {prepStep && !cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[var(--scrim)]/60 pointer-events-none">
                    <span
                      key={prepStep}
                      className={[
                        theme === 'pixel'
                          ? 'font-numeric text-5xl sm:text-6xl animate-pixel-pop drop-shadow-[4px_5px_0_var(--ink)]'
                          : 'font-display font-extrabold text-6xl sm:text-8xl animate-soft-zoom drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)]',
                        prepStep === 'GO!'
                          ? 'text-[var(--green)]'
                          : 'text-[var(--gold)]',
                      ].join(' ')}
                    >
                      {prepStep}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Similarity Bar + MẶT / TAY Sub-bars + Dynamic Hint */}
            <div className="theme-panel p-4 pt-6 flex flex-col gap-4">
              <PixelBar value={hud.score} threshold={activeThreshold} />

              {/* Sub-bars MẶT & TAY (Pose 1 chỉ cần biểu cảm, ẩn thanh TAY) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {(() => {
                  const faceRatio = Math.max(0, Math.min(1, hud.face));
                  const facePct = Math.round(faceRatio * 100);
                  const faceThrPct = Math.round(Math.max(0, Math.min(100, hud.faceThr * 100)));
                  const totalSegs = 10;
                  const faceActiveSegs = Math.round(faceRatio * totalSegs);
                  const faceThrIdx = Math.min(
                    totalSegs - 1,
                    Math.max(0, Math.round((faceThrPct / 100) * totalSegs) - 1)
                  );
                  return (
                    <div
                      className={[
                        'theme-subpanel p-2.5 flex flex-col gap-1.5',
                        hud.needsHand ? '' : 'sm:col-span-2',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-body font-bold text-[var(--text-primary)]">
                          MẶT
                        </span>
                        <span
                          className={[
                            'font-numeric text-xs',
                            hud.faceOk
                              ? 'text-[var(--green)]'
                              : 'text-[var(--coral)]',
                          ].join(' ')}
                        >
                          {facePct}% / {faceThrPct}%
                        </span>
                      </div>
                      {theme === 'pixel' ? (
                        <div className="relative p-0.5 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-xs)]">
                          <div className="grid grid-cols-10 gap-0.5 h-2.5">
                            {Array.from({ length: totalSegs }).map((_, idx) => {
                              const active = idx < faceActiveSegs;
                              const isThrCell = idx === faceThrIdx;
                              return (
                                <div
                                  key={idx}
                                  className={[
                                    'h-full rounded-[1px] transition-colors duration-100',
                                    !active
                                      ? 'bg-[var(--panel)]'
                                      : hud.faceOk
                                        ? 'bg-[var(--green)]'
                                        : 'bg-[var(--coral)]',
                                    isThrCell ? 'ring-1 ring-inset ring-[var(--gold)]' : '',
                                  ].join(' ')}
                                />
                              );
                            })}
                          </div>
                          <div
                            aria-hidden="true"
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
                            style={{ left: `${faceThrPct}%` }}
                          />
                        </div>
                      ) : (
                        <div className="relative h-2.5 w-full overflow-visible bg-[#0B1126] border border-[rgba(148,163,255,0.22)] rounded-full">
                          <div className="w-full h-full overflow-hidden rounded-[inherit]">
                            <div
                              className="w-full h-full origin-left transition-transform duration-100"
                              style={{
                                transform: `scaleX(${faceRatio})`,
                                backgroundColor: hud.faceOk
                                  ? 'var(--green)'
                                  : facePct >= faceThrPct * 0.65
                                    ? 'var(--gold)'
                                    : 'var(--sky)',
                              }}
                            />
                          </div>
                          <div
                            aria-hidden="true"
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
                            style={{ left: `${faceThrPct}%` }}
                          />
                        </div>
                      )}
                      {!hud.needsHand && (
                        <span className="font-body font-semibold text-xs text-[var(--sky)]">
                          Chỉ cần biểu cảm
                        </span>
                      )}
                    </div>
                  );
                })()}

                {hud.needsHand && (() => {
                  const handRatio = Math.max(0, Math.min(1, hud.hand ?? 0));
                  const handPct = Math.round(handRatio * 100);
                  const handThrPct = Math.round(Math.max(0, Math.min(100, hud.handThr * 100)));
                  const totalSegs = 10;
                  const handActiveSegs = Math.round(handRatio * totalSegs);
                  const handThrIdx = Math.min(
                    totalSegs - 1,
                    Math.max(0, Math.round((handThrPct / 100) * totalSegs) - 1)
                  );
                  return (
                    <div className="theme-subpanel p-2.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-body font-bold text-[var(--text-primary)]">
                          TAY
                        </span>
                        <span
                          className={[
                            'font-numeric text-xs',
                            hud.handOk
                              ? 'text-[var(--green)]'
                              : 'text-[var(--coral)]',
                          ].join(' ')}
                        >
                          {handPct}% / {handThrPct}%
                        </span>
                      </div>
                      {theme === 'pixel' ? (
                        <div className="relative p-0.5 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-xs)]">
                          <div className="grid grid-cols-10 gap-0.5 h-2.5">
                            {Array.from({ length: totalSegs }).map((_, idx) => {
                              const active = idx < handActiveSegs;
                              const isThrCell = idx === handThrIdx;
                              return (
                                <div
                                  key={idx}
                                  className={[
                                    'h-full rounded-[1px] transition-colors duration-100',
                                    !active
                                      ? 'bg-[var(--panel)]'
                                      : hud.handOk
                                        ? 'bg-[var(--green)]'
                                        : 'bg-[var(--coral)]',
                                    isThrCell ? 'ring-1 ring-inset ring-[var(--gold)]' : '',
                                  ].join(' ')}
                                />
                              );
                            })}
                          </div>
                          <div
                            aria-hidden="true"
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
                            style={{ left: `${handThrPct}%` }}
                          />
                        </div>
                      ) : (
                        <div className="relative h-2.5 w-full overflow-visible bg-[#0B1126] border border-[rgba(148,163,255,0.22)] rounded-full">
                          <div className="w-full h-full overflow-hidden rounded-[inherit]">
                            <div
                              className="w-full h-full origin-left transition-transform duration-100"
                              style={{
                                transform: `scaleX(${handRatio})`,
                                backgroundColor: hud.handOk
                                  ? 'var(--green)'
                                  : handPct >= handThrPct * 0.65
                                    ? 'var(--gold)'
                                    : 'var(--sky)',
                              }}
                            />
                          </div>
                          <div
                            aria-hidden="true"
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
                            style={{ left: `${handThrPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Dòng gợi ý động tiếng Việt */}
              <div className="theme-subpanel px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <p
                  className={[
                    'font-body font-semibold text-xs sm:text-sm leading-snug',
                    dynamicHint.tone === 'good'
                      ? 'text-[var(--accent-success)]'
                      : dynamicHint.tone === 'warn'
                        ? 'text-[var(--accent-warn)]'
                        : 'text-[var(--accent-info)]',
                  ].join(' ')}
                >
                  {dynamicHint.text}
                </p>
                <span className="font-body text-xs text-[var(--text-secondary)] shrink-0">
                  Mẹo: {meme.hint}
                </span>
              </div>
            </div>

            {/* Debug Panel (?debug=1) */}
            {debugMode && (
              <PoseDebugPanel
                snapshot={debugSnap}
                targetPoseId={meme.poseId}
                targetLabel={meme.label}
                delegateUsed={modelState.delegateUsed}
              />
            )}
          </div>
        </div>
      )}

      {/* Win / Lose Result Overlay */}
      {result && (
        <ResultOverlay
          result={result}
          memeLabel={meme.label}
          threshold={activeThreshold}
          holdFrames={holdCountTotal}
          onReplay={handleReplay}
          onChangeMeme={onChangeMeme}
        />
      )}
    </section>
  );
};
