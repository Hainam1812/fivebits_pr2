import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { BIRD_CONFIG, THRESHOLD } from '../config';
import type {
  BirdGamePhase,
  CameraErrorCode,
  PoseDebugStats,
  PredictionResult,
} from '../types';
import type { TeachableModelState } from './useTeachableModel';

declare const tmImage: any;

interface UsePoseControlOptions {
  enabled: boolean;
  phase: BirdGamePhase;
  targetClassName: string;
  modelState: TeachableModelState;
  cameraHostRef: RefObject<HTMLDivElement | null>;
  debugMode: boolean;
}

const EMPTY_DEBUG: PoseDebugStats = {
  allPredictions: [],
  ema: 0,
  passed: false,
  holdingLift: false,
  inGracePeriod: false,
  stableCount: 0,
  predictMs: 0,
};

export function usePoseControl({
  enabled,
  phase,
  targetClassName,
  modelState,
  cameraHostRef,
  debugMode,
}: UsePoseControlOptions) {
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorCode>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);

  const [similarity, setSimilarity] = useState(0);
  const [isFlapping, setIsFlapping] = useState(false);
  const [inGracePeriod, setInGracePeriod] = useState(false);
  const [debugStats, setDebugStats] = useState<PoseDebugStats>(EMPTY_DEBUG);

  const webcamRef = useRef<any | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const predictTimerRef = useRef<number | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);
  const graceTimeoutRef = useRef<number | null>(null);
  const predictingRef = useRef(false);

  const emaRef = useRef(0);
  const stableCountRef = useRef(0);
  const holdUntilRef = useRef(0);
  const graceUntilRef = useRef(0);
  const epochRef = useRef(0);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const targetClassNameRef = useRef(targetClassName);
  targetClassNameRef.current = targetClassName;

  const modelRef = useRef<any | null>(modelState.model);
  modelRef.current = modelState.model;

  const debugModeRef = useRef(debugMode);
  debugModeRef.current = debugMode;

  const clearTimers = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (graceTimeoutRef.current !== null) {
      window.clearTimeout(graceTimeoutRef.current);
      graceTimeoutRef.current = null;
    }
  }, []);

  const resetPoseTracking = useCallback(
    (withGracePeriod: boolean) => {
      epochRef.current += 1;
      clearTimers();
      emaRef.current = 0;
      stableCountRef.current = 0;
      holdUntilRef.current = 0;
      setSimilarity(0);
      setIsFlapping(false);

      if (withGracePeriod) {
        graceUntilRef.current = performance.now() + BIRD_CONFIG.GRACE_PERIOD_MS;
        setInGracePeriod(true);
        graceTimeoutRef.current = window.setTimeout(() => {
          graceTimeoutRef.current = null;
          setInGracePeriod(false);
        }, BIRD_CONFIG.GRACE_PERIOD_MS);
      } else {
        graceUntilRef.current = 0;
        setInGracePeriod(false);
      }

      if (debugModeRef.current) {
        setDebugStats((prev) => ({
          ...prev,
          ema: 0,
          passed: false,
          holdingLift: false,
          inGracePeriod: withGracePeriod,
          stableCount: 0,
        }));
      }
    },
    [clearTimers]
  );

  const resetForMemeChange = useCallback(() => {
    resetPoseTracking(true);
  }, [resetPoseTracking]);

  const stopCameraAndTimers = useCallback(() => {
    clearTimers();
    if (predictTimerRef.current !== null) {
      window.clearInterval(predictTimerRef.current);
      predictTimerRef.current = null;
    }
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (webcamRef.current) {
      try {
        webcamRef.current.stop();
      } catch {
        // Ignore webcam stop error
      }
      webcamRef.current = null;
    }
    if (cameraHostRef.current) {
      cameraHostRef.current.innerHTML = '';
    }
    predictingRef.current = false;
    setCameraReady(false);
  }, [cameraHostRef, clearTimers]);

  // 1. Tải model dùng chung (chỉ tải một lần nhờ useTeachableModel) và khởi động camera
  useEffect(() => {
    if (!enabled) {
      stopCameraAndTimers();
      resetPoseTracking(false);
      return;
    }

    let cancelled = false;
    setCameraReady(false);
    setCameraError(null);
    setCameraErrorMsg(null);

    const initPoseHardware = async () => {
      await modelState.ensureModelLoaded();
      if (cancelled) return;

      if (typeof tmImage === 'undefined') {
        setCameraError('CAMERA_ERROR');
        setCameraErrorMsg(
          'Thư viện Teachable Machine chưa được nạp. Bạn có thể chuyển sang Chế độ thử (Space).'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('NO_CAMERA');
        setCameraErrorMsg(
          'Trình duyệt không hỗ trợ camera hoặc chưa chạy trên HTTPS. Bạn có thể dùng Chế độ thử (Space).'
        );
        return;
      }

      try {
        // Webcam tỷ lệ 4:3 lật gương
        const webcam = new tmImage.Webcam(320, 240, true);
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
        if (cameraHostRef.current) {
          cameraHostRef.current.innerHTML = '';
          const canvas = webcam.canvas as HTMLCanvasElement;
          canvas.className = 'w-full h-full object-cover pixelated block';
          cameraHostRef.current.appendChild(canvas);
        }

        setCameraReady(true);

        const updateWebcamFrame = () => {
          if (cancelled) return;
          if (webcamRef.current) {
            webcamRef.current.update();
          }
          rafIdRef.current = requestAnimationFrame(updateWebcamFrame);
        };
        rafIdRef.current = requestAnimationFrame(updateWebcamFrame);
      } catch (err: unknown) {
        if (cancelled) return;
        const errorObj = err as { name?: string };
        const name = errorObj?.name ?? '';

        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('PERMISSION_DENIED');
          setCameraErrorMsg(
            'Bạn đã từ chối quyền dùng camera. Hãy cấp quyền trên thanh địa chỉ hoặc dùng Chế độ thử (Space).'
          );
        } else if (
          name === 'NotFoundError' ||
          name === 'DevicesNotFoundError' ||
          name === 'OverconstrainedError'
        ) {
          setCameraError('NO_CAMERA');
          setCameraErrorMsg(
            'Không tìm thấy webcam đang kết nối. Bạn vẫn có thể chơi ngay bằng Chế độ thử (Space).'
          );
        } else {
          setCameraError('CAMERA_ERROR');
          setCameraErrorMsg(
            'Không thể khởi động camera (có thể đang được ứng dụng khác dùng). Hãy thử lại hoặc dùng Space.'
          );
        }
      }
    };

    void initPoseHardware();

    return () => {
      cancelled = true;
      stopCameraAndTimers();
      resetPoseTracking(false);
    };
    // Chỉ phụ thuộc enabled + cameraRetryKey để không tắt/bật lại camera khi đổi theme hay fullscreen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, cameraRetryKey]);

  // 2. Vòng dự đoán độc lập (120ms/lần) chỉ chạy khi PLAYING và không pause
  useEffect(() => {
    if (!enabled || phase !== 'PLAYING' || !cameraReady) {
      if (predictTimerRef.current !== null) {
        window.clearInterval(predictTimerRef.current);
        predictTimerRef.current = null;
      }
      resetPoseTracking(false);
      return;
    }

    // Khi mới vào PLAYING (hoặc tiếp tục từ PAUSE): reset EMA & bộ ổn định
    resetPoseTracking(false);

    const runPredict = () => {
      const model = modelRef.current;
      const webcam = webcamRef.current;
      if (!model || !webcam?.canvas || predictingRef.current) return;
      if (phaseRef.current !== 'PLAYING') return;

      const now = performance.now();
      if (now < graceUntilRef.current) {
        // Trong thời gian ân hạn: giữ nguyên trọng lực bình thường, không tích lũy pose cũ
        emaRef.current = 0;
        stableCountRef.current = 0;
        holdUntilRef.current = 0;
        setSimilarity(0);
        setIsFlapping(false);
        return;
      }

      const callEpoch = epochRef.current;
      const startedAt = performance.now();
      predictingRef.current = true;

      model
        .predict(webcam.canvas)
        .then((predictions: PredictionResult[]) => {
          if (phaseRef.current !== 'PLAYING') return;
          if (callEpoch !== epochRef.current) return;
          const completedAt = performance.now();
          if (completedAt < graceUntilRef.current) return;

          const predictMs = Math.round(completedAt - startedAt);
          const matched = predictions.find(
            (p) => p.className === targetClassNameRef.current
          );
          const rawProb = matched ? matched.probability : 0;

          // Làm mượt EMA
          const nextEma =
            BIRD_CONFIG.SMOOTHING * rawProb +
            (1 - BIRD_CONFIG.SMOOTHING) * emaRef.current;
          emaRef.current = nextEma;
          setSimilarity(nextEma);

          // Kiểm tra đạt ngưỡng liên tiếp STABLE_FRAMES_BIRD lần
          if (nextEma >= THRESHOLD) {
            stableCountRef.current += 1;
          } else {
            stableCountRef.current = 0;
          }

          const passed =
            stableCountRef.current >= BIRD_CONFIG.STABLE_FRAMES_BIRD;

          if (passed) {
            holdUntilRef.current = completedAt + BIRD_CONFIG.HOLD_MS;
            if (holdTimeoutRef.current !== null) {
              window.clearTimeout(holdTimeoutRef.current);
            }
            holdTimeoutRef.current = window.setTimeout(() => {
              holdTimeoutRef.current = null;
              if (performance.now() >= holdUntilRef.current) {
                setIsFlapping(false);
                if (debugModeRef.current) {
                  setDebugStats((prev) => ({
                    ...prev,
                    holdingLift: false,
                    passed: false,
                  }));
                }
              }
            }, BIRD_CONFIG.HOLD_MS + 8);
          }

          const holdingLift = completedAt < holdUntilRef.current;
          setIsFlapping(passed || holdingLift);

          if (debugModeRef.current) {
            setDebugStats({
              allPredictions: predictions,
              ema: nextEma,
              passed,
              holdingLift,
              inGracePeriod: false,
              stableCount: stableCountRef.current,
              predictMs,
            });
          }
        })
        .catch(() => {
          // Bỏ qua lỗi dự đoán đơn lẻ của 1 frame
        })
        .finally(() => {
          predictingRef.current = false;
        });
    };

    runPredict();
    predictTimerRef.current = window.setInterval(
      runPredict,
      BIRD_CONFIG.PREDICT_INTERVAL_MS_BIRD
    );

    return () => {
      if (predictTimerRef.current !== null) {
        window.clearInterval(predictTimerRef.current);
        predictTimerRef.current = null;
      }
      clearTimers();
    };
  }, [enabled, phase, cameraReady, clearTimers, resetPoseTracking]);

  const retryCamera = useCallback(() => {
    setCameraRetryKey((k) => k + 1);
  }, []);

  return {
    cameraReady,
    cameraError,
    cameraErrorMsg,
    similarity,
    isFlapping,
    inGracePeriod,
    debugStats,
    retryCamera,
    resetForMemeChange,
  };
}
