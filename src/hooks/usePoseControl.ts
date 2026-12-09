import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  BIRD_CONFIG,
  BIRD_HOLD_FRAMES_MAP,
  POSE_CONFIG,
} from '../config';
import { PD, poseEngine, thrOf } from '../lib/poseEngine';
import type {
  BirdGamePhase,
  CameraErrorCode,
  PoseDebugStats,
  PoseEngineSnapshot,
  PoseId,
} from '../types';
import type { PoseEngineHookState } from './usePoseEngine';

interface UsePoseControlOptions {
  enabled: boolean;
  phase: BirdGamePhase;
  targetPoseId: PoseId;
  modelState: PoseEngineHookState;
  videoRef: RefObject<HTMLVideoElement | null>;
  skeletonCanvasRef: RefObject<HTMLCanvasElement | null>;
  debugMode: boolean;
  onFlapChange?: (flapping: boolean) => void;
}

const HUD_THROTTLE_MS = 66; // <= ~15fps

const EMPTY_DEBUG: PoseDebugStats = {
  snapshot: null,
  passedRaw: false,
  holdingLift: false,
  inGracePeriod: false,
  predictMs: 0,
};

export function usePoseControl({
  enabled,
  phase,
  targetPoseId,
  modelState,
  videoRef,
  skeletonCanvasRef,
  debugMode,
  onFlapChange,
}: UsePoseControlOptions) {
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorCode>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);

  const [similarity, setSimilarity] = useState(0);
  const [faceScore, setFaceScore] = useState(0);
  const [handScore, setHandScore] = useState(0);
  const [faceThr, setFaceThr] = useState(() => thrOf(PD[targetPoseId].face));
  const [handThr, setHandThr] = useState(() => thrOf(PD[targetPoseId].hand));
  const [faceOk, setFaceOk] = useState(false);
  const [handOk, setHandOk] = useState(false);
  const [isFlapping, setIsFlapping] = useState(false);
  const [inGracePeriod, setInGracePeriod] = useState(false);
  const [debugStats, setDebugStats] = useState<PoseDebugStats>(EMPTY_DEBUG);

  const holdTimeoutRef = useRef<number | null>(null);
  const graceTimeoutRef = useRef<number | null>(null);
  const holdUntilRef = useRef(0);
  const graceUntilRef = useRef(0);
  const latestSnapRef = useRef<PoseEngineSnapshot | null>(null);
  const lastHudSyncRef = useRef(0);
  const lastDebugSyncRef = useRef(0);
  const lastFlapRef = useRef(false);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const targetPoseIdRef = useRef(targetPoseId);
  targetPoseIdRef.current = targetPoseId;

  const debugModeRef = useRef(debugMode);
  debugModeRef.current = debugMode;

  const onFlapChangeRef = useRef(onFlapChange);
  onFlapChangeRef.current = onFlapChange;

  const notifyFlap = useCallback((flapping: boolean) => {
    if (lastFlapRef.current !== flapping) {
      lastFlapRef.current = flapping;
      onFlapChangeRef.current?.(flapping);
      setIsFlapping(flapping);
    }
  }, []);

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
    (withGracePeriod: boolean, overridePoseId?: PoseId) => {
      clearTimers();
      holdUntilRef.current = 0;
      lastHudSyncRef.current = 0;
      notifyFlap(false);

      const activeId = overridePoseId ?? targetPoseIdRef.current;
      poseEngine.setTarget(activeId);
      poseEngine.reset();

      setSimilarity(0);
      setFaceScore(0);
      setHandScore(0);
      setFaceThr(thrOf(PD[activeId].face));
      setHandThr(thrOf(PD[activeId].hand));
      setFaceOk(false);
      setHandOk(false);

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
          passedRaw: false,
          holdingLift: false,
          inGracePeriod: withGracePeriod,
        }));
      }
    },
    [clearTimers, notifyFlap]
  );

  const resetForMemeChange = useCallback(
    (nextPoseId?: PoseId) => {
      resetPoseTracking(true, nextPoseId);
    },
    [resetPoseTracking]
  );

  // 1. Nạp MediaPipe (1 lần) và giữ shared camera stream
  useEffect(() => {
    if (!enabled) {
      poseEngine.stop();
      poseEngine.setSkeletonCanvas(null);
      resetPoseTracking(false);
      setCameraReady(false);
      return;
    }

    let cancelled = false;
    poseEngine.retainCamera();
    setCameraReady(false);
    setCameraError(null);
    setCameraErrorMsg(null);

    const initPoseHardware = async () => {
      await modelState.ensureModelLoaded();
      if (cancelled) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('NO_CAMERA');
        setCameraErrorMsg(
          'Trình duyệt không hỗ trợ camera hoặc chưa chạy trên HTTPS. Bạn có thể dùng Chế độ thử (Space).'
        );
        return;
      }

      try {
        const stream = await poseEngine.startCamera();
        if (cancelled) return;

        const videoEl = videoRef.current;
        if (videoEl) {
          if (videoEl.srcObject !== stream) {
            videoEl.srcObject = stream;
          }
          await videoEl.play().catch(() => {
            // ignore
          });
        }
        setCameraReady(true);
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
      poseEngine.stop();
      poseEngine.setOptions({ holdFrames: null });
      poseEngine.setTarget(null);
      poseEngine.setSkeletonCanvas(null);
      poseEngine.releaseCamera();
      resetPoseTracking(false);
      setCameraReady(false);
    };
    // Chỉ phụ thuộc enabled + cameraRetryKey để giữ shared camera stream khi đổi theme/fullscreen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, cameraRetryKey]);

  // Đồng bộ skeleton canvas
  useEffect(() => {
    if (!enabled || !cameraReady || phase !== 'PLAYING') {
      poseEngine.setSkeletonCanvas(null);
      return;
    }
    poseEngine.setSkeletonCanvas(
      modelState.settings.showSkeleton ? skeletonCanvasRef.current : null
    );
    return () => {
      poseEngine.setSkeletonCanvas(null);
    };
  }, [enabled, cameraReady, phase, modelState.settings.showSkeleton, skeletonCanvasRef]);

  // Đồng bộ vạch ngưỡng khi người dùng chỉnh trong Cài đặt
  useEffect(() => {
    setFaceThr(thrOf(PD[targetPoseId].face));
    setHandThr(thrOf(PD[targetPoseId].hand));
  }, [targetPoseId, modelState.settings.threshold]);

  // 2. Vòng nhận diện tách khỏi vòng vẽ canvas Bird; chỉ chạy khi PLAYING & tab đang hiển thị
  useEffect(() => {
    if (!enabled || phase !== 'PLAYING' || !cameraReady || !modelState.model) {
      poseEngine.stop();
      resetPoseTracking(false);
      return;
    }

    poseEngine.setOptions({ holdFrames: BIRD_HOLD_FRAMES_MAP });
    resetPoseTracking(false, targetPoseIdRef.current);

    const unsubscribe = poseEngine.subscribe((snap) => {
      latestSnapRef.current = snap;
      if (phaseRef.current !== 'PLAYING') return;

      const now = performance.now();
      if (now < graceUntilRef.current) {
        holdUntilRef.current = 0;
        notifyFlap(false);
        return;
      }

      // Không làm mượt EMA lần thứ 2; dùng trực tiếp target.passedRaw + giữ HOLD_MS
      const passedRaw = snap.target.passedRaw;
      if (passedRaw) {
        holdUntilRef.current = now + BIRD_CONFIG.HOLD_MS;
        if (holdTimeoutRef.current !== null) {
          window.clearTimeout(holdTimeoutRef.current);
        }
        holdTimeoutRef.current = window.setTimeout(() => {
          holdTimeoutRef.current = null;
          if (performance.now() >= holdUntilRef.current) {
            notifyFlap(false);
            if (debugModeRef.current) {
              setDebugStats((prev) => ({
                ...prev,
                holdingLift: false,
                passedRaw: false,
              }));
            }
          }
        }, BIRD_CONFIG.HOLD_MS + 8);
      }

      const holdingLift = now < holdUntilRef.current;
      const flappingNow = passedRaw || holdingLift;
      notifyFlap(flappingNow);

      // Throttle HUD setState <= ~15fps
      if (now - lastHudSyncRef.current >= HUD_THROTTLE_MS) {
        lastHudSyncRef.current = now;
        setSimilarity(snap.target.score);
        setFaceScore(snap.target.face);
        setHandScore(snap.target.hand);
        setFaceThr(snap.target.faceThr);
        setHandThr(snap.target.handThr);
        setFaceOk(snap.target.faceOk);
        setHandOk(snap.target.handOk);
        if (debugModeRef.current && now - lastDebugSyncRef.current >= 200) {
          lastDebugSyncRef.current = now;
          setDebugStats({
            snapshot: snap,
            passedRaw,
            holdingLift,
            inGracePeriod: false,
            predictMs: snap.inferMs,
          });
        }
      }
    });

    const handleVisibility = () => {
      if (document.hidden) {
        poseEngine.stop();
        notifyFlap(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    poseEngine.start({
      intervalMs: POSE_CONFIG.PREDICT_INTERVAL_MS_BIRD,
      timeSlice: true,
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribe();
      poseEngine.stop();
      poseEngine.setOptions({ holdFrames: null });
      poseEngine.setTarget(null);
      clearTimers();
    };
  }, [
    enabled,
    phase,
    cameraReady,
    modelState.model,
    clearTimers,
    resetPoseTracking,
    notifyFlap,
  ]);

  const retryCamera = useCallback(() => {
    setCameraRetryKey((k) => k + 1);
  }, []);

  return {
    cameraReady,
    cameraError,
    cameraErrorMsg,
    similarity,
    faceScore,
    handScore,
    faceThr,
    handThr,
    faceOk,
    handOk,
    isFlapping,
    inGracePeriod,
    debugStats,
    retryCamera,
    resetForMemeChange,
  };
}
