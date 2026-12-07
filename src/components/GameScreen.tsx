import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GAME_SECONDS,
  MEMES,
  PREDICT_INTERVAL_MS,
  STABLE_FRAMES,
  THRESHOLD,
  resolveMemeAccent,
  resolveMemeDifficulty,
} from '../config';
import { useCountdown } from '../hooks/useCountdown';
import type { TeachableModelState } from '../hooks/useTeachableModel';
import { sfx } from '../lib/sfx';
import type {
  CameraErrorCode,
  GameResult,
  MemeDifficulty,
  MemeItem,
  PredictionResult,
} from '../types';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import { PixelCameraIcon, PixelWarningIcon } from './PixelIcons';
import { ResultOverlay } from './ResultOverlay';
import { useTheme } from './ThemeProvider';

const DIFFICULTY_PILL_CLASSES: Record<MemeDifficulty, string> = {
  Easy: 'bg-[#34D3A0]/15 text-[#34D3A0] border-[#34D3A0]/50',
  Normal: 'bg-[#62B6F7]/15 text-[#62B6F7] border-[#62B6F7]/50',
  Hard: 'bg-[#FF4D4D]/15 text-[#FF4D4D] border-[#FF4D4D]/50',
};

declare const tmImage: any;

interface GameScreenProps {
  meme: MemeItem;
  modelState: TeachableModelState;
  debugMode: boolean;
  onWin: (memeId: string, elapsedSeconds: number) => void;
  onChangeMeme: () => void;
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

  const [currentProb, setCurrentProb] = useState(0);
  const [stableCount, setStableCount] = useState(0);
  const [allPredictions, setAllPredictions] = useState<PredictionResult[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const [cameraTilt, setCameraTilt] = useState({ rx: 0, ry: 0 });

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const webcamRef = useRef<any | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastPredictAtRef = useRef<number>(0);
  const predictingRef = useRef<boolean>(false);
  const stableCountRef = useRef<number>(0);
  const maxProbRef = useRef<number>(0);
  const currentProbRef = useRef<number>(0);
  const roundEndedRef = useRef<boolean>(false);
  const activeModelRef = useRef<any | null>(null);
  const isPlayingTimerRef = useRef<boolean>(false);

  const stopHardwareAndLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (webcamRef.current) {
      try {
        webcamRef.current.stop();
      } catch {
        // Ignore stop errors if webcam never started
      }
      webcamRef.current = null;
    }
    if (canvasHostRef.current) {
      canvasHostRef.current.innerHTML = '';
    }
  }, []);

  const handleTimeUp = useCallback(() => {
    if (roundEndedRef.current) return;
    roundEndedRef.current = true;
    isPlayingTimerRef.current = false;
    stopHardwareAndLoop();
    sfx.playLose();

    setResult({
      won: false,
      elapsedSeconds: GAME_SECONDS,
      finalProbability: currentProbRef.current,
      maxProbability: maxProbRef.current,
    });
  }, [stopHardwareAndLoop]);

  const { prepStep, remainingSeconds, isPlayingTimer, startSequence, stopTimer } =
    useCountdown({
      onTimeUp: handleTimeUp,
    });

  useEffect(() => {
    isPlayingTimerRef.current = isPlayingTimer;
  }, [isPlayingTimer]);

  const startRound = useCallback(async () => {
    let cancelled = false;
    roundEndedRef.current = false;
    stableCountRef.current = 0;
    maxProbRef.current = 0;
    currentProbRef.current = 0;
    lastPredictAtRef.current = 0;
    predictingRef.current = false;

    setResult(null);
    setStableCount(0);
    setCurrentProb(0);
    setAllPredictions([]);
    setCameraReady(false);
    setCameraError(null);
    setCameraErrorMsg(null);

    stopHardwareAndLoop();

    // 1. Load Teachable Machine model once and reuse
    const loadedModel = await modelState.ensureModelLoaded();
    if (cancelled) return;
    activeModelRef.current = loadedModel;

    // 2. Check tmImage script & webcam availability
    if (typeof tmImage === 'undefined') {
      setCameraError('CAMERA_ERROR');
      setCameraErrorMsg(
        'Thư viện camera Teachable Machine chưa được nạp. Vui lòng kiểm tra kết nối mạng.'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('NO_CAMERA');
      setCameraErrorMsg(
        'Trình duyệt hoặc thiết bị này không hỗ trợ truy cập camera (cần HTTPS).'
      );
      return;
    }

    // 3. Setup tmImage.Webcam(400, 400, true) mirrored
    try {
      const webcam = new tmImage.Webcam(400, 400, true);
      await webcam.setup();
      await webcam.play();

      if (cancelled) {
        try {
          webcam.stop();
        } catch {
          // ignore
        }
        return;
      }

      webcamRef.current = webcam;
      if (canvasHostRef.current) {
        canvasHostRef.current.innerHTML = '';
        const canvas = webcam.canvas as HTMLCanvasElement;
        canvas.className = 'w-full h-full object-cover pixelated block';
        canvasHostRef.current.appendChild(canvas);
      }

      setCameraReady(true);

      // Start prep countdown ("3 - 2 - 1 - GO!") only if model is loaded
      if (loadedModel) {
        startSequence();
      }

      // 4. requestAnimationFrame loop: webcam.update() every frame, model.predict() every PREDICT_INTERVAL_MS
      const loop = (timestamp: number) => {
        if (cancelled || roundEndedRef.current) return;

        if (webcamRef.current) {
          webcamRef.current.update();
        }

        const model = activeModelRef.current;
        if (
          model &&
          isPlayingTimerRef.current &&
          !predictingRef.current &&
          webcamRef.current?.canvas &&
          timestamp - lastPredictAtRef.current >= PREDICT_INTERVAL_MS
        ) {
          lastPredictAtRef.current = timestamp;
          predictingRef.current = true;

          model
            .predict(webcamRef.current.canvas)
            .then((predictions: PredictionResult[]) => {
              if (cancelled || roundEndedRef.current || !isPlayingTimerRef.current) {
                return;
              }

              setAllPredictions(predictions);

              const matched = predictions.find(
                (p) => p.className === meme.className
              );
              const prob = matched ? matched.probability : 0;

              currentProbRef.current = prob;
              setCurrentProb(prob);

              if (prob > maxProbRef.current) {
                maxProbRef.current = prob;
              }

              if (prob >= THRESHOLD) {
                const nextStable = stableCountRef.current + 1;
                stableCountRef.current = nextStable;
                setStableCount(nextStable);

                if (nextStable < STABLE_FRAMES) {
                  sfx.playChargeStep(nextStable);
                }

                if (nextStable >= STABLE_FRAMES) {
                  roundEndedRef.current = true;
                  isPlayingTimerRef.current = false;
                  const elapsed = stopTimer();
                  stopHardwareAndLoop();
                  sfx.playWin();
                  onWin(meme.id, elapsed);

                  setResult({
                    won: true,
                    elapsedSeconds: elapsed,
                    finalProbability: prob,
                    maxProbability: maxProbRef.current,
                  });
                }
              } else if (stableCountRef.current !== 0) {
                stableCountRef.current = 0;
                setStableCount(0);
              }
            })
            .catch(() => {
              // Ignore single-frame prediction hiccups
            })
            .finally(() => {
              predictingRef.current = false;
            });
        }

        if (!roundEndedRef.current) {
          rafIdRef.current = requestAnimationFrame(loop);
        }
      };

      rafIdRef.current = requestAnimationFrame(loop);
    } catch (err: unknown) {
      const errorObj = err as { name?: string };
      const name = errorObj?.name ?? '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('PERMISSION_DENIED');
        setCameraErrorMsg(
          'Bạn đã từ chối quyền dùng camera. Hãy cấp quyền camera cho trang web trên thanh địa chỉ rồi bấm THỬ LẠI.'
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

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meme.id, meme.className, roundKey]);

  useEffect(() => {
    let cleanupFn: (() => void) | undefined;
    let mounted = true;

    void startRound().then((fn) => {
      if (!mounted && fn) {
        fn();
      } else {
        cleanupFn = fn;
      }
    });

    return () => {
      mounted = false;
      cleanupFn?.();
      stopTimer();
      stopHardwareAndLoop();
    };
  }, [startRound, stopHardwareAndLoop, stopTimer]);

  const handleReplay = () => {
    stopTimer();
    stopHardwareAndLoop();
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

  return (
    <section className="relative z-10 max-w-6xl mx-auto px-4 py-4 sm:py-6">
      {/* Model Loading Screen */}
      {modelState.isLoading && (
        <div className="theme-panel p-6 sm:p-10 max-w-xl mx-auto my-8 text-center flex flex-col items-center gap-5">
          <p className="font-display font-bold text-lg sm:text-xl text-[var(--accent-primary)]">
            ĐANG TẢI MODEL...
          </p>
          <p className="font-body font-medium text-base text-[var(--text-secondary)]">
            Đang nạp mạng nơ-ron Teachable Machine vào trình duyệt
          </p>
          <PixelBar
            value={modelState.loadingProgress / 100}
            label="TIẾN TRÌNH NẠP"
            showThreshold={false}
            mode="loading"
          />
        </div>
      )}

      {/* Friendly Model Error Notice (non-blocking so full Game UI remains visible) */}
      {!modelState.isLoading && modelState.errorCode && (
        <div className="theme-alert p-4 mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <PixelWarningIcon size={24} className="mt-0.5" />
            <div>
              <p className="font-display font-bold text-sm sm:text-base text-[var(--accent-warn)] mb-1">
                {modelState.errorCode === 'PLACEHOLDER_URL'
                  ? 'MODEL_URL CHƯA ĐƯỢC THAY'
                  : modelState.errorCode === 'LOCAL_MODEL_MISSING'
                    ? 'CHƯA CÓ FILE TRONG public/model/'
                    : 'KHÔNG TẢI ĐƯỢC MODEL'}
              </p>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-primary)] leading-snug">
                {modelState.errorMessage}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {modelState.errorCode !== 'PLACEHOLDER_URL' && (
              <PixelButton variant="primary" size="sm" onClick={handleReplay}>
                THỬ LẠI
              </PixelButton>
            )}
            <PixelButton variant="outline" size="sm" onClick={onChangeMeme}>
              ĐỔI MEME
            </PixelButton>
          </div>
        </div>
      )}

      {/* Target Class Mismatch Notice */}
      {!modelState.isLoading &&
        !modelState.errorCode &&
        modelState.modelLabels.length > 0 &&
        !modelState.modelLabels.includes(meme.className) && (
          <div className="theme-alert p-4 mb-5 flex items-start gap-3">
            <PixelWarningIcon size={24} className="mt-0.5" />
            <div>
              <p className="font-display font-bold text-sm sm:text-base text-[var(--accent-warn)] mb-1">
                CHƯA KHỚP TÊN LỚP MODEL
              </p>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-primary)] leading-snug">
                Lớp mục tiêu &quot;{meme.className}&quot; chưa có trong model (các lớp hiện có: {modelState.modelLabels.join(', ')}). Hãy sửa lại `className` trong src/config.ts cho khớp.
              </p>
            </div>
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
                  TARGET MEME
                </span>
                <span
                  className={[
                    'theme-pill font-display font-bold text-[11px] uppercase tracking-[0.06em] px-2 py-0.5 border',
                    DIFFICULTY_PILL_CLASSES[difficulty],
                  ].join(' ')}
                >
                  {difficulty}
                </span>
              </div>

              <span className="font-display font-bold text-xs sm:text-sm text-[var(--accent-success)]">
                ĐẠT KHI ≥{' '}
                <span className="font-numeric text-[11px] sm:text-xs">
                  {Math.round(THRESHOLD * 100)}%
                </span>
              </span>
            </div>

            <div className="w-full aspect-square max-w-[300px] mx-auto bg-[var(--bg-canvas)] border-[var(--border-width-sm)] border-[var(--border-subtle)] rounded-[calc(var(--radius-card)-4px)] p-4 flex items-center justify-center">
              <img
                src={meme.image}
                alt={meme.label}
                className="w-full h-full object-contain pixelated"
              />
            </div>

            <div className="text-center">
              <h2 className="font-display font-bold text-xl sm:text-2xl text-[var(--accent-primary)] mb-1">
                {meme.label}
              </h2>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-secondary)] leading-snug">
                {meme.hint}
              </p>
            </div>

            {/* 3 Consecutive Stable Frames Indicator */}
            <div className="theme-subpanel p-3 flex items-center justify-between gap-3">
              <span className="font-display font-bold text-xs sm:text-sm text-[var(--text-secondary)]">
                GIỮ ỔN ĐỊNH (
                <span className="font-numeric text-[10px] sm:text-xs text-[var(--text-primary)]">
                  {stableCount}/{STABLE_FRAMES}
                </span>
                )
              </span>
              <div className="flex items-center gap-2">
                {Array.from({ length: STABLE_FRAMES }).map((_, i) => {
                  const lit = i < stableCount;
                  return (
                    <div
                      key={i}
                      className={[
                        'w-6 h-5 transition-colors duration-100',
                        theme === 'pixel'
                          ? 'rounded-[4px] border-2 border-[#070A15]'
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
                    'font-display font-bold text-xs sm:text-sm text-[var(--text-secondary)]',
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
                        ? 'Đang chấm điểm thời gian thực'
                        : 'Đang khởi tạo camera...'}
                </span>
              </div>

              <div
                className={[
                  'font-numeric text-xl sm:text-3xl px-4 py-2.5 theme-subpanel',
                  isCriticalWarn
                    ? 'text-[var(--accent-danger)] animate-timer-shake'
                    : isLowWarn
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--text-primary)]',
                ].join(' ')}
              >
                {formatTimer(remainingSeconds)}
              </div>
            </div>

            {/* 3D Tilted Camera Frame */}
            <div
              onMouseMove={handleCameraTilt}
              onMouseLeave={resetCameraTilt}
              style={{
                transform: `perspective(900px) rotateX(${cameraTilt.rx}deg) rotateY(${cameraTilt.ry}deg)`,
              }}
              className="theme-panel p-3 sm:p-4 transition-transform duration-150"
            >
              <div className="relative w-full aspect-square max-h-[380px] mx-auto bg-[var(--bg-canvas)] border-[var(--border-width-sm)] border-[var(--border-subtle)] rounded-[calc(var(--radius-panel)-8px)] overflow-hidden flex items-center justify-center">
                {/* Webcam Canvas Host */}
                <div
                  ref={canvasHostRef}
                  className="w-full h-full flex items-center justify-center"
                />

                {/* Initializing Camera Overlay */}
                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[var(--bg-canvas)]">
                    <PixelCameraIcon size={44} />
                    <p className="font-display font-bold text-base text-[var(--accent-info)]">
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
                    <p className="font-display font-bold text-base sm:text-lg text-[var(--accent-danger)]">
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
                  <div className="absolute inset-0 flex items-center justify-center bg-[#070A15]/60 pointer-events-none">
                    <span
                      key={prepStep}
                      className={[
                        theme === 'pixel'
                          ? 'font-numeric text-5xl sm:text-6xl animate-pixel-pop drop-shadow-[4px_5px_0_#070A15]'
                          : 'font-display font-extrabold text-6xl sm:text-8xl animate-soft-zoom drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)]',
                        prepStep === 'GO!'
                          ? 'text-[var(--accent-success)]'
                          : 'text-[var(--accent-primary)]',
                      ].join(' ')}
                    >
                      {prepStep}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Similarity Bar */}
            <div className="theme-panel p-4 pt-6">
              <PixelBar value={currentProb} threshold={THRESHOLD} />
            </div>

            {/* Debug Panel (?debug=1) */}
            {debugMode && (
              <div className="theme-subpanel p-4">
                <p
                  className={[
                    'font-display font-bold text-xs text-[var(--accent-info)] mb-3',
                    theme === 'navy' ? 'uppercase tracking-[0.07em]' : '',
                  ].join(' ')}
                >
                  DEBUG MODE (?debug=1) · XÁC SUẤT TẤT CẢ CÁC LỚP
                </p>
                {allPredictions.length === 0 ? (
                  <p className="font-body font-medium text-sm text-[var(--text-secondary)]">
                    Chưa có dữ liệu dự đoán (cần model hợp lệ và bắt đầu đếm giờ).
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {allPredictions.map((item) => {
                      const isTarget = item.className === meme.className;
                      return (
                        <div
                          key={item.className}
                          className="flex items-center justify-between gap-3 font-body font-semibold text-sm"
                        >
                          <span
                            className={
                              isTarget
                                ? 'text-[var(--accent-primary)]'
                                : 'text-[var(--text-primary)]'
                            }
                          >
                            {item.className} {isTarget ? '(MỤC TIÊU)' : ''}
                          </span>
                          <span className="font-numeric text-xs text-[var(--accent-info)]">
                            {(item.probability * 100).toFixed(1)}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Win / Lose Result Overlay */}
      {result && (
        <ResultOverlay
          result={result}
          memeLabel={meme.label}
          onReplay={handleReplay}
          onChangeMeme={onChangeMeme}
        />
      )}
    </section>
  );
};
