import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BEAT_CONFIG, MEMES, resolveMemeAccent } from '../config';
import { useFullscreen } from '../hooks/useFullscreen';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { AudioClock, unlockSharedAudioContext } from '../lib/audioClock';
import {
  beatToMs,
  BUILTIN_SONGS,
  type BuiltInSongDef,
  generateChart,
  getChartDurationMs,
  validateChart,
} from '../lib/beatCharts';
import { beatCustomAssets } from '../lib/beatAssets';
import {
  type BotVisualPose,
  createBeatParticlePool,
  drawBeatStageFrame,
  drawBeatTrackFrame,
  getHealthIconDataUrls,
  getTrackGeometry,
  type PlayerVisualPose,
  spawnBeatParticles,
  stepBeatParticles,
  type TrackNoteRenderItem,
} from '../lib/beatSprites';
import { chiptune } from '../lib/chiptune';
import { poseEngine } from '../lib/poseEngine';
import { sfx } from '../lib/sfx';
import {
  DEFAULT_BEAT_SETTINGS,
  loadBeatHighScores,
  loadBeatSettings,
  makeBeatScoreKey,
  saveBeatHighScore,
  saveBeatSettings,
} from '../lib/storage';
import type {
  BeatChart,
  BeatDifficulty,
  BeatHighScoresMap,
  BeatJudgment,
  BeatRank,
  BeatResultSummary,
  BeatSettings,
  PoseEngineSnapshot,
  PoseId,
} from '../types';
import { BeatAudioCalibration } from './BeatAudioCalibration';
import { FullscreenButton } from './FullscreenButton';
import { PixelButton } from './PixelButton';
import {
  PixelPauseIcon,
  PixelPlayIcon,
  PixelTrophyIcon,
  PixelWarningIcon,
} from './PixelIcons';
import { PoseDebugPanel } from './PoseDebugPanel';
import { useTheme } from './ThemeProvider';

interface BeatGameProps {
  modelState: PoseEngineHookState;
  debugMode: boolean;
  muted: boolean;
  shortcutsDisabled?: boolean;
  onActivePlayChange?: (active: boolean) => void;
  onExitToMimic: () => void;
}

type BeatScreenPhase = 'SELECT' | 'POSE_CHECK' | 'PLAYING' | 'RESULTS';
type PlaySubPhase = 'COUNTDOWN' | 'ACTIVE' | 'PAUSED' | 'RESUME_COUNTDOWN' | 'GAMEOVER';

interface PendingNoteJudgment {
  tapPerfTs: number;
  deltaMs: number;
  quality: 'sick' | 'good' | 'bad';
  deadlinePerfTs: number;
}

interface RuntimeNote extends TrackNoteRenderItem {
  pendingData: PendingNoteJudgment | null;
}

interface PoseSampleSlot {
  frameT: number;
  stable: PoseId | null;
  bestId: PoseId | null;
  threshold: number;
  scores: Float32Array; // index 1..5
}

interface BeatHudState {
  subPhase: PlaySubPhase;
  countdownText: string;
  score: number;
  combo: number;
  maxCombo: number;
  accuracy: number;
  health: number;
  fever: boolean;
  elapsedMs: number;
  totalMs: number;
  detectedPose: PoseId | null;
  detectedPct: number;
  nextNotePose: PoseId | null;
  nextNoteEtaMs: number | null;
  fps: number;
  droppedPct: number;
  driftMs: number;
  estPoseLatencyMs: number;
  meanHitOffsetMs: number | null;
}

const RANK_COLORS: Record<BeatRank, string> = {
  S: 'text-[var(--accent-primary)]',
  A: 'text-[var(--accent-success)]',
  B: 'text-[var(--accent-info)]',
  C: 'text-[var(--accent-warn)]',
  D: 'text-[var(--accent-danger)]',
};

const DIFF_LABELS: Record<BeatDifficulty, string> = {
  easy: 'Dễ',
  normal: 'Vừa',
  hard: 'Khó',
};

function computeRank(accuracy: number): BeatRank {
  if (accuracy >= BEAT_CONFIG.RANK_THRESHOLDS.S) return 'S';
  if (accuracy >= BEAT_CONFIG.RANK_THRESHOLDS.A) return 'A';
  if (accuracy >= BEAT_CONFIG.RANK_THRESHOLDS.B) return 'B';
  if (accuracy >= BEAT_CONFIG.RANK_THRESHOLDS.C) return 'C';
  return 'D';
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function getMemeByPose(pose: PoseId | null) {
  if (pose === null) return null;
  return MEMES.find((m) => m.poseId === pose) ?? null;
}

export const BeatGame: React.FC<BeatGameProps> = ({
  modelState,
  debugMode,
  muted,
  shortcutsDisabled = false,
  onActivePlayChange,
  onExitToMimic,
}) => {
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // DOM refs cho popup & shake để cập nhật bằng GPU transform/opacity, không setState mỗi frame
  const popupBoxRef = useRef<HTMLDivElement | null>(null);
  const popupTitleRef = useRef<HTMLSpanElement | null>(null);
  const popupSubRef = useRef<HTMLSpanElement | null>(null);
  const popupImgRef = useRef<HTMLImageElement | null>(null);

  const { isFullscreen, isPseudoFullscreen, toggleFullscreen } =
    useFullscreen(containerRef);

  // Cài đặt riêng của Meme Beat + Điểm cao
  const [beatSettings, setBeatSettings] = useState<BeatSettings>(() =>
    loadBeatSettings()
  );
  const beatSettingsRef = useRef(beatSettings);
  beatSettingsRef.current = beatSettings;

  const [highScores, setHighScores] = useState<BeatHighScoresMap>(() =>
    loadBeatHighScores()
  );

  // Chọn bài / custom JSON / độ khó
  const [selectedSongId, setSelectedSongId] = useState<string>(BUILTIN_SONGS[0].id);
  const [difficulty, setDifficulty] = useState<BeatDifficulty>(
    () => loadBeatSettings().defaultDifficulty || DEFAULT_BEAT_SETTINGS.defaultDifficulty
  );
  const [customChart, setCustomChart] = useState<BeatChart | null>(null);
  const [chartFileError, setChartFileError] = useState<string | null>(null);
  const [chartFileNotice, setChartFileNotice] = useState<string | null>(null);

  const activeChart: BeatChart = useMemo(() => {
    if (customChart && selectedSongId === customChart.id) {
      return customChart;
    }
    const builtIn: BuiltInSongDef =
      BUILTIN_SONGS.find((s) => s.id === selectedSongId) ?? BUILTIN_SONGS[0];
    return generateChart(builtIn, difficulty);
  }, [customChart, selectedSongId, difficulty]);

  const activeChartRef = useRef(activeChart);
  activeChartRef.current = activeChart;

  const [screenPhase, setScreenPhase] = useState<BeatScreenPhase>('SELECT');
  const screenPhaseRef = useRef(screenPhase);
  screenPhaseRef.current = screenPhase;

  const [testMode, setTestMode] = useState(false);
  const testModeRef = useRef(testMode);
  testModeRef.current = testMode;

  const [testPose, setTestPose] = useState<PoseId>(1);
  const testPoseRef = useRef<PoseId>(1);
  testPoseRef.current = testPose;

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraErrorText, setCameraErrorText] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [resultSummary, setResultSummary] = useState<BeatResultSummary | null>(null);

  // Live Pose Check display (throttled ~10Hz)
  const [poseCheckInfo, setPoseCheckInfo] = useState<{
    pose: PoseId | null;
    pct: number;
    workerActive: boolean;
    delegate: 'GPU' | 'CPU';
  }>({
    pose: null,
    pct: 0,
    workerActive: true,
    delegate: 'GPU',
  });
  const [testedPosesSet, setTestedPosesSet] = useState<Record<number, boolean>>({});

  // Throttled HUD state (<= 12Hz)
  const [hud, setHud] = useState<BeatHudState>({
    subPhase: 'COUNTDOWN',
    countdownText: '3',
    score: 0,
    combo: 0,
    maxCombo: 0,
    accuracy: 100,
    health: BEAT_CONFIG.HEALTH_START,
    fever: false,
    elapsedMs: 0,
    totalMs: 60000,
    detectedPose: null,
    detectedPct: 0,
    nextNotePose: null,
    nextNoteEtaMs: null,
    fps: 60,
    droppedPct: 0,
    driftMs: 0,
    estPoseLatencyMs: 0,
    meanHitOffsetMs: null,
  });

  // Debug panel snapshot (only updated ~10Hz when debugMode === true)
  const [debugSnap, setDebugSnap] = useState<PoseEngineSnapshot | null>(null);

  // Health bar pixel icons per theme
  const healthIcons = useMemo(() => getHealthIconDataUrls(theme), [theme]);

  // Trạng thái fallback an toàn cho GIF tùy chỉnh (src/assets/beat/)
  const [bgImgError, setBgImgError] = useState(false);
  const [playerImgError, setPlayerImgError] = useState(false);
  const [opponentImgError, setOpponentImgError] = useState(false);
  const [playerIconError, setPlayerIconError] = useState(false);
  const [opponentIconError, setOpponentIconError] = useState(false);

  const hasBgGif = Boolean(beatCustomAssets.background && !bgImgError);
  const hasBgGifRef = useRef(hasBgGif);
  hasBgGifRef.current = hasBgGif;

  const useCustomPlayerGif = Boolean(beatCustomAssets.hasPlayerGif && !playerImgError);
  const useCustomOpponentGif = Boolean(beatCustomAssets.hasOpponentGif && !opponentImgError);
  const useCustomStageGifs = useCustomPlayerGif || useCustomOpponentGif;
  const useCustomStageGifsRef = useRef(useCustomStageGifs);
  useCustomStageGifsRef.current = useCustomStageGifs;

  // Pose hiển thị cho nhân vật GIF (cập nhật đồng bộ cùng HUD <= 12Hz)
  const [visualPoses, setVisualPoses] = useState<{
    player: PlayerVisualPose;
    bot: BotVisualPose;
  }>({ player: 'idle', bot: 'bounce0' });

  // AudioClock instance & gameplay mutable refs (zero React alloc inside rAF)
  const audioClockRef = useRef<AudioClock | null>(null);
  if (!audioClockRef.current) {
    audioClockRef.current = new AudioClock();
  }
  const cameraRetainedRef = useRef(false);
  const engineConfiguredForBeatRef = useRef(false);
  const latestSnapRef = useRef<PoseEngineSnapshot | null>(null);

  // Ring buffer lưu 32 kết quả pose gần nhất cho chấm trì hoãn 120ms/150ms
  const poseRingRef = useRef<PoseSampleSlot[]>(
    Array.from({ length: 32 }, () => ({
      frameT: -1,
      stable: null,
      bestId: null,
      threshold: 0.7,
      scores: new Float32Array(6),
    }))
  );
  const poseRingHeadRef = useRef(0);
  const poseRingCountRef = useRef(0);

  // Mutable gameplay state
  const runtimeNotesRef = useRef<RuntimeNote[]>([]);
  const particlesRef = useRef(createBeatParticlePool(48));
  const subPhaseRef = useRef<PlaySubPhase>('COUNTDOWN');
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const maxComboRef = useRef(0);
  const healthRef = useRef<number>(BEAT_CONFIG.HEALTH_START);
  const countsRef = useRef<Record<BeatJudgment, number>>({
    sick: 0,
    good: 0,
    bad: 0,
    miss: 0,
    wrong: 0,
  });
  const accSumRef = useRef(0);
  const judgedCountRef = useRef(0);
  const hitOffsetSumRef = useRef(0);
  const hitOffsetCountRef = useRef(0);
  const totalSongMsRef = useRef(60000);
  const lastNoteTimeMsRef = useRef(60000);

  const playerPoseRef = useRef<PlayerVisualPose>('idle');
  const playerPoseResetAtRef = useRef(0);
  const botPoseRef = useRef<BotVisualPose>('bounce0');
  const botSadUntilRef = useRef(0);
  const receptorFlashUntilRef = useRef<Record<number, number>>({});
  const receptorPressedUntilRef = useRef<Record<number, number>>({});
  const lastBeatIndexRef = useRef(-1);
  const resumeCountdownTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);

  // Sync mute state vào chiptune engine
  useEffect(() => {
    chiptune.setMuted(muted);
  }, [muted]);

  // Sync volume & offset vào chiptune / audioClock
  useEffect(() => {
    chiptune.setVolume(beatSettings.volume);
    audioClockRef.current?.setAudioOffsetMs(beatSettings.audioOffsetMs);
  }, [beatSettings.volume, beatSettings.audioOffsetMs]);

  // Báo App.tsx biết lượt chơi có đang diễn ra hay không
  useEffect(() => {
    onActivePlayChange?.(screenPhase === 'PLAYING');
  }, [screenPhase, onActivePlayChange]);

  const updateBeatSettings = useCallback((patch: Partial<BeatSettings>) => {
    setBeatSettings((prev) => {
      const next = { ...prev, ...patch };
      saveBeatSettings(next);
      return next;
    });
  }, []);

  // =========================================================================
  // Quản lý Pose Engine & Camera dùng chung (không đụng Mimic & Bird)
  // =========================================================================
  const savedEngineOptsRef = useRef<{
    threshold: number;
    priority: 'smooth' | 'responsive';
  } | null>(null);

  const releaseBeatCameraAndRestoreEngine = useCallback(() => {
    poseEngine.stop();
    poseEngine.setSkeletonCanvas(null);
    if (engineConfiguredForBeatRef.current && savedEngineOptsRef.current) {
      poseEngine.setOptions({
        evaluate: 'target',
        priority: savedEngineOptsRef.current.priority,
        threshold: savedEngineOptsRef.current.threshold,
      });
      engineConfiguredForBeatRef.current = false;
    }
    if (cameraRetainedRef.current) {
      poseEngine.releaseCamera();
      cameraRetainedRef.current = false;
    }
    setCameraReady(false);
  }, []);

  const activateBeatPoseDetection = useCallback(async () => {
    if (testModeRef.current) {
      releaseBeatCameraAndRestoreEngine();
      return;
    }

    if (!cameraRetainedRef.current) {
      poseEngine.retainCamera();
      cameraRetainedRef.current = true;
    }

    if (!savedEngineOptsRef.current) {
      const cur = poseEngine.getSettingsSnapshot();
      savedEngineOptsRef.current = {
        threshold: cur.threshold,
        priority: cur.priority,
      };
    }

    const baseThreshold = savedEngineOptsRef.current.threshold;
    const effectiveThreshold =
      activeChartRef.current.difficulty === 'easy'
        ? Math.max(0.3, Math.round((baseThreshold + BEAT_CONFIG.EASY_THRESHOLD_OFFSET) * 100) / 100)
        : baseThreshold;

    poseEngine.setTarget(null);
    poseEngine.setOptions({
      evaluate: 'all',
      priority: 'responsive',
      threshold: effectiveThreshold,
    });
    engineConfiguredForBeatRef.current = true;

    if (!modelState.model && !modelState.isLoading) {
      void modelState.ensureModelLoaded();
    }

    try {
      setCameraErrorText(null);
      const stream = await poseEngine.startCamera();
      if (cameraVideoRef.current && cameraVideoRef.current.srcObject !== stream) {
        cameraVideoRef.current.srcObject = stream;
        cameraVideoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Không có quyền camera — đã tự bật Chế độ thử (phím 1–5 + Space).'
          : 'Không tìm thấy camera — đã tự bật Chế độ thử (phím 1–5 + Space).'
      setCameraErrorText(msg);
      setCameraReady(false);
      setTestMode(true);
      testModeRef.current = true;
      releaseBeatCameraAndRestoreEngine();
      return;
    }

    if (modelState.errorCode) {
      setCameraErrorText('Model AI gặp lỗi tải — đã tự bật Chế độ thử (phím 1–5 + Space).');
      setTestMode(true);
      testModeRef.current = true;
      releaseBeatCameraAndRestoreEngine();
      return;
    }

    if (poseEngine.isModelReady()) {
      poseEngine.start();
    }
  }, [modelState, releaseBeatCameraAndRestoreEngine]);

  // Kích hoạt camera & engine ở màn POSE_CHECK và PLAYING (khi không ở testMode)
  const needsLiveCamera =
    !testMode && (screenPhase === 'POSE_CHECK' || screenPhase === 'PLAYING');

  useEffect(() => {
    if (needsLiveCamera) {
      void activateBeatPoseDetection();
    } else {
      releaseBeatCameraAndRestoreEngine();
    }
  }, [needsLiveCamera, activateBeatPoseDetection, releaseBeatCameraAndRestoreEngine]);

  // Khi model vừa tải xong trong lúc đang chờ
  useEffect(() => {
    if (needsLiveCamera && modelState.model) {
      poseEngine.setTarget(null);
      poseEngine.start();
    } else if (needsLiveCamera && modelState.errorCode) {
      setCameraErrorText('Lỗi nạp MediaPipe — đã tự bật Chế độ thử (phím 1–5 + Space).');
      setTestMode(true);
      testModeRef.current = true;
    }
  }, [needsLiveCamera, modelState.model, modelState.errorCode]);

  // Gắn lại stream & skeleton mỗi khi video element mount
  useEffect(() => {
    if (!needsLiveCamera) return;
    const stream = poseEngine.getCameraStream();
    if (stream && cameraVideoRef.current && cameraVideoRef.current.srcObject !== stream) {
      cameraVideoRef.current.srcObject = stream;
      cameraVideoRef.current.play().catch(() => {});
    }
    poseEngine.setSkeletonCanvas(
      modelState.settings.showSkeleton ? skeletonCanvasRef.current : null
    );
    return () => {
      poseEngine.setSkeletonCanvas(null);
    };
  }, [needsLiveCamera, screenPhase, modelState.settings.showSkeleton, cameraReady]);

  // =========================================================================
  // Hiển thị popup GPU transform/opacity & rung màn hình
  // =========================================================================
  const triggerPopup = useCallback(
    (title: string, sub: string, color: string, wrongPoseImgSrc?: string) => {
      const box = popupBoxRef.current;
      const tEl = popupTitleRef.current;
      const sEl = popupSubRef.current;
      const iEl = popupImgRef.current;
      if (!box || !tEl || !sEl) return;

      tEl.textContent = title;
      tEl.style.color = color;
      sEl.textContent = sub;

      if (iEl) {
        if (wrongPoseImgSrc) {
          iEl.src = wrongPoseImgSrc;
          iEl.style.display = 'block';
        } else {
          iEl.style.display = 'none';
        }
      }

      if (typeof box.animate === 'function' && !reducedMotionRef.current) {
        box.getAnimations().forEach((a) => a.cancel());
        box.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.86)' },
            { opacity: 1, transform: 'translate3d(0, 0px, 0) scale(1.06)', offset: 0.22 },
            { opacity: 1, transform: 'translate3d(0, -4px, 0) scale(1)', offset: 0.72 },
            { opacity: 0, transform: 'translate3d(0, -14px, 0) scale(0.96)' },
          ],
          { duration: 540, easing: 'ease-out', fill: 'forwards' }
        );
      } else {
        box.style.opacity = '1';
        box.style.transform = 'translate3d(0, 0, 0)';
      }
    },
    []
  );

  const triggerShake = useCallback(() => {
    if (!beatSettingsRef.current.screenShake || reducedMotionRef.current) return;
    setIsShaking(true);
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      setIsShaking(false);
      shakeTimerRef.current = null;
    }, 180);
  }, []);

  // =========================================================================
  // Logic kiểm tra pose & chấm trì hoãn (Section 4 & 5)
  // =========================================================================
  const isPoseValidInSlot = (slot: PoseSampleSlot, pose: PoseId): boolean => {
    if (slot.stable === pose) return true;
    if (slot.bestId === pose && slot.scores[pose] >= slot.threshold) return true;
    return false;
  };

  const hasValidPoseForTap = useCallback((tapPerfTs: number, deadlinePerfTs: number, pose: PoseId): boolean => {
    if (testModeRef.current) {
      return testPoseRef.current === pose;
    }

    const ring = poseRingRef.current;
    const count = poseRingCountRef.current;
    if (count === 0) return false;

    const minT = tapPerfTs - BEAT_CONFIG.POSE_LOOKBACK_MS;
    let latestBeforeTap: PoseSampleSlot | null = null;

    for (let i = 0; i < count; i++) {
      const slot = ring[i];
      if (slot.frameT <= 0) continue;

      // 1. Bất kỳ khung nào trong [ts - 120ms, deadline] hợp lệ
      if (slot.frameT >= minT && slot.frameT <= deadlinePerfTs) {
        if (isPoseValidInSlot(slot, pose)) {
          return true;
        }
      }

      // 2. Kết quả camera mới nhất có frameT <= ts hợp lệ
      if (slot.frameT <= tapPerfTs) {
        if (!latestBeforeTap || slot.frameT > latestBeforeTap.frameT) {
          latestBeforeTap = slot;
        }
      }
    }

    if (latestBeforeTap && isPoseValidInSlot(latestBeforeTap, pose)) {
      return true;
    }
    return false;
  }, []);

  const applyConfirmedJudgment = useCallback(
    (note: RuntimeNote, judgment: BeatJudgment, deltaMs: number, nowPerf: number) => {
      note.judged = true;
      note.pending = false;
      note.pendingData = null;

      countsRef.current[judgment] += 1;
      judgedCountRef.current += 1;
      accSumRef.current += BEAT_CONFIG.ACC_WEIGHT[judgment];

      if (judgment === 'sick' || judgment === 'good' || judgment === 'bad') {
        hitOffsetSumRef.current += deltaMs;
        hitOffsetCountRef.current += 1;
      }

      const feverMult = comboRef.current >= BEAT_CONFIG.FEVER_COMBO ? 2 : 1;
      scoreRef.current += BEAT_CONFIG.SCORE[judgment] * feverMult;

      if (judgment === 'sick' || judgment === 'good') {
        comboRef.current += 1;
        if (comboRef.current > maxComboRef.current) {
          maxComboRef.current = comboRef.current;
        }
      } else {
        comboRef.current = 0;
      }

      healthRef.current = Math.min(
        1,
        Math.max(0, healthRef.current + BEAT_CONFIG.HEALTH_DELTA[judgment])
      );

      const chart = activeChartRef.current;
      const beatMs = 60000 / Math.max(40, chart.bpm);
      const meme = getMemeByPose(note.pose) ?? MEMES[0];
      const accent = resolveMemeAccent(meme, note.pose - 1, themeRef.current);

      if (judgment === 'sick' || judgment === 'good' || judgment === 'bad') {
        chiptune.playPoseHit(note.pose, judgment);
        playerPoseRef.current = `pose${note.pose}` as PlayerVisualPose;
        playerPoseResetAtRef.current = nowPerf + beatMs;
        receptorFlashUntilRef.current[note.pose] = nowPerf + 140;

        // Tia sáng hạt ở receptor
        const internalW = BEAT_CONFIG.TRACK_LOGICAL_WIDTH * BEAT_CONFIG.CANVAS_SCALE;
        const internalH = BEAT_CONFIG.TRACK_LOGICAL_HEIGHT * BEAT_CONFIG.CANVAS_SCALE;
        const { laneWidth, startX, receptorY } = getTrackGeometry(
          chart.lanes.length,
          beatSettingsRef.current.scrollDir,
          internalW,
          internalH
        );
        const laneIdx = chart.lanes.indexOf(note.pose);
        if (laneIdx >= 0) {
          const cx = startX + laneIdx * laneWidth + laneWidth / 2;
          const pColor =
            comboRef.current >= BEAT_CONFIG.FEVER_COMBO ? '#E8C27A' : accent.border;
          spawnBeatParticles(
            particlesRef.current,
            cx,
            receptorY,
            pColor,
            judgment === 'sick' ? 12 : 6
          );
        }

        if (judgment === 'sick') {
          triggerPopup(
            comboRef.current >= BEAT_CONFIG.FEVER_COMBO ? 'SICK! x2' : 'SICK!',
            `${deltaMs >= 0 ? `+${Math.round(deltaMs)}` : Math.round(deltaMs)}ms`,
            themeRef.current === 'pixel' ? '#E8C27A' : '#34D399'
          );
        } else if (judgment === 'good') {
          triggerPopup(
            'GOOD',
            `${deltaMs >= 0 ? `+${Math.round(deltaMs)}` : Math.round(deltaMs)}ms`,
            '#34D3A0'
          );
        } else {
          const dirLabel = deltaMs < 0 ? 'EARLY' : 'LATE';
          triggerPopup(
            dirLabel,
            `${deltaMs >= 0 ? `+${Math.round(deltaMs)}` : Math.round(deltaMs)}ms`,
            '#F59E0B'
          );
        }
      } else if (judgment === 'wrong') {
        chiptune.playMissOrWrong(true);
        playerPoseRef.current = 'miss';
        playerPoseResetAtRef.current = nowPerf + 450;
        botPoseRef.current = 'sad';
        botSadUntilRef.current = nowPerf + 600;
        triggerShake();

        const seenPose = testModeRef.current
          ? testPoseRef.current
          : (latestSnapRef.current?.stable ?? latestSnapRef.current?.bestId ?? null);
        const seenMeme = seenPose && seenPose !== note.pose ? getMemeByPose(seenPose) : null;
        triggerPopup(
          'WRONG MEME!',
          seenMeme ? `Thấy: ${seenMeme.label}` : 'Chưa đúng pose!',
          '#FF4D4D',
          seenMeme?.image
        );
      } else {
        // MISS
        note.missed = true;
        chiptune.playMissOrWrong(false);
        botPoseRef.current = 'sad';
        botSadUntilRef.current = nowPerf + 550;
        triggerPopup('MISS', meme.label, '#94A3B8');
      }
    },
    [triggerPopup, triggerShake]
  );

  // Subscribe poseEngine trong POSE_CHECK & PLAYING
  useEffect(() => {
    if (testMode || (screenPhase !== 'POSE_CHECK' && screenPhase !== 'PLAYING')) {
      return;
    }

    let lastUiPush = 0;
    const unsub = poseEngine.subscribe((snap) => {
      latestSnapRef.current = snap;

      // Ghi vào ring buffer cố định (0 cấp phát)
      const head = poseRingHeadRef.current;
      const slot = poseRingRef.current[head];
      slot.frameT = snap.frameT;
      slot.stable = snap.stable;
      slot.bestId = snap.bestId;
      slot.threshold = snap.threshold;
      if (snap.poses) {
        slot.scores[1] = snap.poses[1].score;
        slot.scores[2] = snap.poses[2].score;
        slot.scores[3] = snap.poses[3].score;
        slot.scores[4] = snap.poses[4].score;
        slot.scores[5] = snap.poses[5].score;
      } else {
        slot.scores.fill(0);
      }
      poseRingHeadRef.current = (head + 1) % poseRingRef.current.length;
      if (poseRingCountRef.current < poseRingRef.current.length) {
        poseRingCountRef.current += 1;
      }

      // Kiểm tra ngay nếu có nốt đang chờ xác nhận trong PLAYING
      if (screenPhaseRef.current === 'PLAYING' && subPhaseRef.current === 'ACTIVE') {
        const nowPerf = performance.now();
        const notes = runtimeNotesRef.current;
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (n.judged || !n.pending || !n.pendingData) continue;
          if (hasValidPoseForTap(n.pendingData.tapPerfTs, n.pendingData.deadlinePerfTs, n.pose)) {
            applyConfirmedJudgment(n, n.pendingData.quality, n.pendingData.deltaMs, nowPerf);
          }
        }
      }

      const now = performance.now();
      if (now - lastUiPush >= 90) {
        lastUiPush = now;
        if (debugMode) {
          setDebugSnap(snap);
        }
        if (screenPhaseRef.current === 'POSE_CHECK') {
          const seenId = snap.stable ?? snap.bestId ?? null;
          const seenPct =
            seenId && snap.poses
              ? Math.round(snap.poses[seenId].score * 100)
              : Math.round(snap.bestScore * 100);
          setPoseCheckInfo({
            pose: seenId,
            pct: seenPct,
            workerActive: snap.perf.workerActive,
            delegate: snap.perf.delegate,
          });
          if (snap.stable) {
            const pId = snap.stable;
            setTestedPosesSet((prev) => (prev[pId] ? prev : { ...prev, [pId]: true }));
          }
        }
      }
    });

    return unsub;
  }, [testMode, screenPhase, debugMode, hasValidPoseForTap, applyConfirmedJudgment]);

  // =========================================================================
  // Kết thúc bài / Game Over / Lưu điểm cao
  // =========================================================================
  const finishRun = useCallback((cleared: boolean) => {
    audioClockRef.current?.stop();
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (resumeCountdownTimerRef.current !== null) {
      window.clearTimeout(resumeCountdownTimerRef.current);
      resumeCountdownTimerRef.current = null;
    }

    const total = judgedCountRef.current;
    const accuracy =
      total > 0 ? Math.round((accSumRef.current / total) * 1000) / 10 : 100;
    const rank: BeatRank = cleared ? computeRank(accuracy) : 'D';
    const meanOffsetMs =
      hitOffsetCountRef.current > 0
        ? Math.round(hitOffsetSumRef.current / hitOffsetCountRef.current)
        : null;

    const chart = activeChartRef.current;
    const isTest = testModeRef.current;
    let isNewBest = false;

    if (cleared && !isTest) {
      const key = makeBeatScoreKey(chart.id, chart.difficulty);
      const prev = highScores[key];
      if (!prev || scoreRef.current > prev.score) {
        isNewBest = true;
      }
      const nextMap = saveBeatHighScore(chart.id, chart.difficulty, {
        score: scoreRef.current,
        accuracy,
        rank,
        maxCombo: maxComboRef.current,
      });
      setHighScores(nextMap);
    }

    setResultSummary({
      songId: chart.id,
      songTitle: chart.title,
      difficulty: chart.difficulty,
      cleared,
      score: scoreRef.current,
      accuracy,
      rank,
      maxCombo: maxComboRef.current,
      counts: { ...countsRef.current },
      meanOffsetMs,
      isNewBest,
      isTestMode: isTest,
    });
    setScreenPhase('RESULTS');
  }, [highScores]);

  // =========================================================================
  // Bắt đầu chơi bài nhạc + Vòng lặp rAF 60fps
  // =========================================================================
  const startSongRun = useCallback(async () => {
    const { ctx, blocked } = await unlockSharedAudioContext();
    setAudioBlocked(blocked);
    if (!ctx) return;

    const chart = activeChartRef.current;
    const totalMs = getChartDurationMs(chart);
    totalSongMsRef.current = totalMs;

    const builtNotes: RuntimeNote[] = chart.notes.map((n, idx) => ({
      id: idx,
      timeMs: beatToMs(n.beat, chart.bpm, chart.offsetMs),
      pose: n.pose,
      judged: false,
      missed: false,
      pending: false,
      pendingData: null,
    }));
    runtimeNotesRef.current = builtNotes;
    lastNoteTimeMsRef.current =
      builtNotes.length > 0 ? builtNotes[builtNotes.length - 1].timeMs : totalMs;

    scoreRef.current = 0;
    comboRef.current = 0;
    maxComboRef.current = 0;
    healthRef.current = BEAT_CONFIG.HEALTH_START;
    countsRef.current = { sick: 0, good: 0, bad: 0, miss: 0, wrong: 0 };
    accSumRef.current = 0;
    judgedCountRef.current = 0;
    hitOffsetSumRef.current = 0;
    hitOffsetCountRef.current = 0;
    playerPoseRef.current = 'idle';
    playerPoseResetAtRef.current = 0;
    botPoseRef.current = 'bounce0';
    botSadUntilRef.current = 0;
    receptorFlashUntilRef.current = {};
    receptorPressedUntilRef.current = {};
    lastBeatIndexRef.current = -1;
    subPhaseRef.current = 'COUNTDOWN';
    for (const p of particlesRef.current) p.active = false;

    chiptune.setMuted(muted);
    chiptune.setVolume(beatSettingsRef.current.volume);
    chiptune.prepareSong(ctx, chart, totalMs, -BEAT_CONFIG.COUNTDOWN_BEATS);

    const clock = audioClockRef.current!;
    clock.setAudioOffsetMs(beatSettingsRef.current.audioOffsetMs);
    const msPerBeat = 60000 / chart.bpm;
    clock.start(ctx, 0.3, -BEAT_CONFIG.COUNTDOWN_BEATS * msPerBeat, () => {
      chiptune.scheduleLookahead(clock, 150);
    });

    setResultSummary(null);
    setVisualPoses({ player: 'idle', bot: 'bounce0' });
    setHud({
      subPhase: 'COUNTDOWN',
      countdownText: '3',
      score: 0,
      combo: 0,
      maxCombo: 0,
      accuracy: 100,
      health: BEAT_CONFIG.HEALTH_START,
      fever: false,
      elapsedMs: 0,
      totalMs,
      detectedPose: null,
      detectedPct: 0,
      nextNotePose: builtNotes[0]?.pose ?? null,
      nextNoteEtaMs: null,
      fps: 60,
      droppedPct: 0,
      driftMs: 0,
      estPoseLatencyMs: 0,
      meanHitOffsetMs: null,
    });
    setScreenPhase('PLAYING');
  }, [muted]);

  // Kích hoạt xử lý phím Space / chạm đường nhịp
  const handleBeatTap = useCallback(
    (eventPerfTs: number) => {
      if (screenPhaseRef.current !== 'PLAYING' || subPhaseRef.current !== 'ACTIVE') {
        return;
      }
      const clock = audioClockRef.current;
      if (!clock || !clock.isRunning()) return;

      const chart = activeChartRef.current;
      const scale = BEAT_CONFIG.TIMING_SCALE[chart.difficulty];
      const sickWin = BEAT_CONFIG.SICK_MS * scale;
      const goodWin = BEAT_CONFIG.GOOD_MS * scale;
      const badWin = BEAT_CONFIG.BAD_MS * scale;

      const nowPerf = performance.now();
      const tapSongMs = clock.songTimeAt(eventPerfTs);
      const notes = runtimeNotesRef.current;

      let bestNote: RuntimeNote | null = null;
      let bestAbsDiff = Infinity;
      let bestSignedDiff = 0;

      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.judged || n.pending) continue;
        const diff = tapSongMs - n.timeMs;
        const absDiff = Math.abs(diff);
        if (absDiff <= badWin && absDiff < bestAbsDiff) {
          bestAbsDiff = absDiff;
          bestSignedDiff = diff;
          bestNote = n;
        }
      }

      // Phản hồi nhấn ở receptor ngay lập tức
      const visualLanePose =
        bestNote?.pose ??
        (testModeRef.current
          ? testPoseRef.current
          : latestSnapRef.current?.stable ?? chart.lanes[0]);
      receptorPressedUntilRef.current[visualLanePose] = nowPerf + 100;

      if (!bestNote) {
        // Space ngoài cửa sổ nốt -> bỏ qua, không phạt
        chiptune.playEmptyTap();
        return;
      }

      const quality: 'sick' | 'good' | 'bad' =
        bestAbsDiff <= sickWin ? 'sick' : bestAbsDiff <= goodWin ? 'good' : 'bad';

      // Receptor chớp ngay lúc nhấn
      receptorFlashUntilRef.current[bestNote.pose] = nowPerf + 110;

      const deadlinePerfTs = eventPerfTs + BEAT_CONFIG.POSE_CONFIRM_MS;
      if (hasValidPoseForTap(eventPerfTs, deadlinePerfTs, bestNote.pose)) {
        applyConfirmedJudgment(bestNote, quality, bestSignedDiff, nowPerf);
      } else {
        // Chấm trì hoãn: giữ trạng thái pending tối đa POSE_CONFIRM_MS (150ms)
        bestNote.pending = true;
        bestNote.pendingData = {
          tapPerfTs: eventPerfTs,
          deltaMs: bestSignedDiff,
          quality,
          deadlinePerfTs,
        };
      }
    },
    [hasValidPoseForTap, applyConfirmedJudgment]
  );

  // Pause & Resume (có đếm ngược 3-2-1 và neo lại đồng hồ)
  const pauseGame = useCallback(async () => {
    if (screenPhaseRef.current !== 'PLAYING') return;
    if (subPhaseRef.current === 'PAUSED' || subPhaseRef.current === 'GAMEOVER') return;
    if (resumeCountdownTimerRef.current !== null) {
      window.clearTimeout(resumeCountdownTimerRef.current);
      resumeCountdownTimerRef.current = null;
    }
    subPhaseRef.current = 'PAUSED';
    setHud((prev) => ({ ...prev, subPhase: 'PAUSED' }));
    await audioClockRef.current?.pause();
  }, []);

  const resumeGame = useCallback(async () => {
    if (screenPhaseRef.current !== 'PLAYING' || subPhaseRef.current !== 'PAUSED') return;
    const { blocked } = await unlockSharedAudioContext();
    setAudioBlocked(blocked);

    subPhaseRef.current = 'RESUME_COUNTDOWN';
    setHud((prev) => ({ ...prev, subPhase: 'RESUME_COUNTDOWN', countdownText: '3' }));

    const stepMs = 460;
    chiptune.playMetronomeTick(undefined, false);
    const t1 = window.setTimeout(() => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      setHud((prev) => ({ ...prev, countdownText: '2' }));
      chiptune.playMetronomeTick(undefined, false);
    }, stepMs);

    const t2 = window.setTimeout(() => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      setHud((prev) => ({ ...prev, countdownText: '1' }));
      chiptune.playMetronomeTick(undefined, true);
    }, stepMs * 2);

    const t3 = window.setTimeout(async () => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      const clock = audioClockRef.current;
      if (clock) {
        await clock.resume(0, () => chiptune.scheduleLookahead(clock, 150));
      }
      subPhaseRef.current = 'ACTIVE';
      setHud((prev) => ({ ...prev, subPhase: 'ACTIVE', countdownText: '' }));
    }, stepMs * 3);

    resumeCountdownTimerRef.current = t3;
    // Lưu cả 3 timeout bằng cách hủy trên PAUSE / EXIT nếu cần
    const cleanupOnLeave = () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
    void cleanupOnLeave;
  }, []);

  // Vòng lặp rAF chính trong PLAYING
  useEffect(() => {
    if (screenPhase !== 'PLAYING') return;

    let prevPerf = performance.now();
    let lastHudCommit = 0;
    let frameWinStart = prevPerf;
    let frameWinCount = 0;
    let droppedWinCount = 0;
    let measuredFps = 60;
    let measuredDroppedPct = 0;
    let finishedTriggered = false;

    const loop = (now: number) => {
      if (screenPhaseRef.current !== 'PLAYING' || finishedTriggered) return;

      const dtMs = Math.min(80, Math.max(0.5, now - prevPerf));
      prevPerf = now;

      frameWinCount += 1;
      if (dtMs > 22) droppedWinCount += 1;
      if (now - frameWinStart >= 500) {
        const win = now - frameWinStart;
        measuredFps = Math.round((frameWinCount * 1000) / win);
        measuredDroppedPct =
          frameWinCount > 0 ? Math.round((droppedWinCount * 100) / frameWinCount) : 0;
        frameWinCount = 0;
        droppedWinCount = 0;
        frameWinStart = now;
      }

      const clock = audioClockRef.current!;
      const chart = activeChartRef.current;
      const songTimeMs =
        subPhaseRef.current === 'PAUSED' || subPhaseRef.current === 'RESUME_COUNTDOWN'
          ? clock.songTimeAt(now)
          : clock.updateFrame(now);

      // Cập nhật countdown mở đầu (< 0ms)
      let countdownText = '';
      if (subPhaseRef.current === 'COUNTDOWN') {
        if (songTimeMs >= 0) {
          subPhaseRef.current = 'ACTIVE';
        } else {
          const beatsLeft = Math.ceil(-songTimeMs / (60000 / chart.bpm));
          countdownText =
            beatsLeft >= 4 ? '3' : beatsLeft === 3 ? '2' : beatsLeft === 2 ? '1' : 'GO!';
        }
      } else if (subPhaseRef.current === 'RESUME_COUNTDOWN') {
        // Giữ chữ đếm 3-2-1 từ timer
      }

      const scale = BEAT_CONFIG.TIMING_SCALE[chart.difficulty];
      const badWin = BEAT_CONFIG.BAD_MS * scale;
      const notes = runtimeNotesRef.current;

      if (subPhaseRef.current === 'ACTIVE') {
        // 1. Kiểm tra nốt pending (chấm trì hoãn) & nốt miss
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (n.judged) continue;

          if (n.pending && n.pendingData) {
            if (hasValidPoseForTap(n.pendingData.tapPerfTs, n.pendingData.deadlinePerfTs, n.pose)) {
              applyConfirmedJudgment(n, n.pendingData.quality, n.pendingData.deltaMs, now);
            } else if (now >= n.pendingData.deadlinePerfTs) {
              applyConfirmedJudgment(n, 'wrong', n.pendingData.deltaMs, now);
            }
          } else if (songTimeMs - n.timeMs > badWin) {
            applyConfirmedJudgment(n, 'miss', songTimeMs - n.timeMs, now);
          }
        }

        // 2. Hết máu -> Game Over + tape stop
        if (healthRef.current <= 0) {
          finishedTriggered = true;
          subPhaseRef.current = 'GAMEOVER';
          chiptune.playTapeStop();
          finishRun(false);
          return;
        }

        // 3. Hết bài -> Results
        let hasUnfinished = false;
        for (let i = 0; i < notes.length; i++) {
          if (!notes[i].judged) {
            hasUnfinished = true;
            break;
          }
        }
        if (!hasUnfinished && songTimeMs >= lastNoteTimeMsRef.current + 900) {
          finishedTriggered = true;
          sfx.playWin();
          finishRun(true);
          return;
        }
      }

      // Cập nhật sprite người chơi & BOOM-BOT theo phách
      if (playerPoseRef.current !== 'idle' && now >= playerPoseResetAtRef.current) {
        playerPoseRef.current = 'idle';
      }
      const beatMs = 60000 / Math.max(40, chart.bpm);
      const beatFloat = songTimeMs / beatMs;
      const beatIdx = Math.floor(beatFloat);
      const beatPhase = beatFloat - beatIdx;
      if (now >= botSadUntilRef.current) {
        if (beatIdx !== lastBeatIndexRef.current) {
          lastBeatIndexRef.current = beatIdx;
          botPoseRef.current = Math.abs(beatIdx) % 2 === 0 ? 'bounce0' : 'bounce1';
        }
      }

      // Cập nhật hạt
      stepBeatParticles(particlesRef.current, dtMs / 1000);

      // Xác định pose hiện tại đang thấy
      let detectedPose: PoseId | null = null;
      let detectedPct = 0;
      if (testModeRef.current) {
        detectedPose = testPoseRef.current;
        detectedPct = 100;
      } else {
        const snap = latestSnapRef.current;
        if (snap) {
          detectedPose = snap.stable ?? snap.bestId ?? null;
          detectedPct =
            detectedPose && snap.poses
              ? Math.round(snap.poses[detectedPose].score * 100)
              : Math.round(snap.bestScore * 100);
        }
      }

      const fever = comboRef.current >= BEAT_CONFIG.FEVER_COMBO;

      // Vẽ Canvas đường nhịp
      const trackCanvas = trackCanvasRef.current;
      if (trackCanvas) {
        const transparentBg = hasBgGifRef.current;
        const tctx = trackCanvas.getContext('2d', { alpha: transparentBg });
        if (tctx) {
          drawBeatTrackFrame(tctx, {
            lanePoses: chart.lanes,
            notes,
            songTimeMs,
            bpm: chart.bpm,
            approachMs: BEAT_CONFIG.APPROACH_MS[chart.difficulty],
            scrollDir: beatSettingsRef.current.scrollDir,
            theme: themeRef.current,
            fever,
            detectedPose,
            receptorFlashUntil: receptorFlashUntilRef.current,
            receptorPressedUntil: receptorPressedUntilRef.current,
            nowPerf: now,
            particles: particlesRef.current,
            reducedMotion: reducedMotionRef.current,
            transparentBg,
          });
        }
      }

      // Vẽ Canvas sân khấu nhân vật (chỉ khi không dùng nhân vật GIF tùy chỉnh)
      const stageCanvas = stageCanvasRef.current;
      if (stageCanvas && !useCustomStageGifsRef.current) {
        const sctx = stageCanvas.getContext('2d', { alpha: false });
        if (sctx) {
          drawBeatStageFrame(sctx, stageCanvas.width, stageCanvas.height, {
            theme: themeRef.current,
            playerPose: playerPoseRef.current,
            botPose: botPoseRef.current,
            beatPhase: Math.max(0, Math.min(1, beatPhase)),
            fever,
            reducedMotion: reducedMotionRef.current,
          });
        }
      }

      // Commit HUD React tối đa <= 12Hz (~85ms)
      if (now - lastHudCommit >= 85) {
        lastHudCommit = now;

        let nextPose: PoseId | null = null;
        let nextEta: number | null = null;
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (!n.judged && !n.pending && n.timeMs >= songTimeMs - badWin) {
            nextPose = n.pose;
            nextEta = Math.max(0, Math.round(n.timeMs - songTimeMs));
            break;
          }
        }

        const totalJudged = judgedCountRef.current;
        const acc =
          totalJudged > 0
            ? Math.round((accSumRef.current / totalJudged) * 1000) / 10
            : 100;

        const snap = latestSnapRef.current;
        const estLatency = snap
          ? Math.round(
              Math.max(0, now - snap.frameT) +
                snap.perf.faceMs +
                snap.perf.handMs +
                poseEngine.getHoldFrames(detectedPose ?? 1) * 33
            )
          : 0;

        setHud((prev) => ({
          ...prev,
          subPhase: subPhaseRef.current,
          countdownText:
            subPhaseRef.current === 'RESUME_COUNTDOWN'
              ? prev.countdownText
              : countdownText,
          score: scoreRef.current,
          combo: comboRef.current,
          maxCombo: maxComboRef.current,
          accuracy: acc,
          health: healthRef.current,
          fever,
          elapsedMs: Math.max(0, songTimeMs),
          totalMs: totalSongMsRef.current,
          detectedPose,
          detectedPct,
          nextNotePose: nextPose,
          nextNoteEtaMs: nextEta,
          fps: measuredFps,
          droppedPct: measuredDroppedPct,
          driftMs: clock.getClockDriftMs(),
          estPoseLatencyMs: estLatency,
          meanHitOffsetMs:
            hitOffsetCountRef.current > 0
              ? Math.round(hitOffsetSumRef.current / hitOffsetCountRef.current)
              : null,
        }));

        const nextPlayerPose = playerPoseRef.current;
        const nextBotPose = botPoseRef.current;
        setVisualPoses((prev) =>
          prev.player === nextPlayerPose && prev.bot === nextBotPose
            ? prev
            : { player: nextPlayerPose, bot: nextBotPose }
        );
      }

      rafIdRef.current = requestAnimationFrame(loop);
    };

    rafIdRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      audioClockRef.current?.stop();
    };
  }, [screenPhase, hasValidPoseForTap, applyConfirmedJudgment, finishRun]);

  // Auto-pause khi chuyển tab hoặc cửa sổ mất focus
  useEffect(() => {
    if (screenPhase !== 'PLAYING') return;
    const onVisibility = () => {
      if (document.hidden) {
        void pauseGame();
      }
    };
    const onBlur = () => {
      void pauseGame();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [screenPhase, pauseGame]);

  // Phím tắt toàn cục trong BeatGame: Space chốt nhịp, P pause, F fullscreen, 1–5 pose thử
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

      if (e.code === 'KeyF' && !e.repeat && (screenPhaseRef.current === 'PLAYING' || screenPhaseRef.current === 'POSE_CHECK')) {
        e.preventDefault();
        sfx.playClick();
        void toggleFullscreen();
        return;
      }

      if (e.code === 'KeyP' && !e.repeat && screenPhaseRef.current === 'PLAYING') {
        e.preventDefault();
        if (subPhaseRef.current === 'PAUSED') {
          void resumeGame();
        } else {
          void pauseGame();
        }
        return;
      }

      if (
        testModeRef.current &&
        !e.repeat &&
        (screenPhaseRef.current === 'PLAYING' || screenPhaseRef.current === 'POSE_CHECK')
      ) {
        const digitMap: Record<string, PoseId> = {
          Digit1: 1,
          Digit2: 2,
          Digit3: 3,
          Digit4: 4,
          Digit5: 5,
          Numpad1: 1,
          Numpad2: 2,
          Numpad3: 3,
          Numpad4: 4,
          Numpad5: 5,
        };
        const pid = digitMap[e.code];
        if (pid) {
          e.preventDefault();
          testPoseRef.current = pid;
          setTestPose(pid);
          setTestedPosesSet((prev) => (prev[pid] ? prev : { ...prev, [pid]: true }));
          return;
        }
      }

      if (e.code === 'Space' && !e.repeat && screenPhaseRef.current === 'PLAYING') {
        e.preventDefault();
        handleBeatTap(e.timeStamp || performance.now());
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsDisabled, toggleFullscreen, pauseGame, resumeGame, handleBeatTap]);

  // Cleanup toàn bộ khi rời khỏi Meme Beat (unmount)
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      audioClockRef.current?.stop();
      releaseBeatCameraAndRestoreEngine();
      onActivePlayChange?.(false);
    };
  }, [releaseBeatCameraAndRestoreEngine, onActivePlayChange]);

  // Nạp file chart JSON tùy chỉnh
  const handleChartFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setChartFileError(null);
    setChartFileNotice(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = validateChart(parsed);
      setCustomChart(res.chart);
      setSelectedSongId(res.chart.id);
      setDifficulty(res.chart.difficulty);
      setChartFileNotice(
        res.adjustedCount > 0 || res.removedCount > 0
          ? `Đã nạp "${res.chart.title}" (${res.chart.notes.length} nốt; chuẩn hóa ${res.adjustedCount}, bỏ ${res.removedCount} nốt vi phạm).`
          : `Đã nạp "${res.chart.title}" (${res.chart.notes.length} nốt hợp lệ).`
      );
      sfx.playSelect();
    } catch (err: unknown) {
      setChartFileError(
        err instanceof Error ? err.message : 'Không đọc được file JSON chart.'
      );
      sfx.playCollision();
    }
  };

  const trackInternalW = BEAT_CONFIG.TRACK_LOGICAL_WIDTH * BEAT_CONFIG.CANVAS_SCALE;
  const trackInternalH = BEAT_CONFIG.TRACK_LOGICAL_HEIGHT * BEAT_CONFIG.CANVAS_SCALE;

  const isLowPerfFallback =
    !testMode &&
    ((latestSnapRef.current && !latestSnapRef.current.perf.workerActive) ||
      modelState.delegateUsed === 'CPU' ||
      poseCheckInfo.delegate === 'CPU' ||
      !poseCheckInfo.workerActive);

  // =========================================================================
  // RENDER: 1. MÀN CHỌN BÀI & CÀI ĐẶT MEME BEAT
  // =========================================================================
  if (screenPhase === 'SELECT') {
    const customScoreKey = customChart
      ? makeBeatScoreKey(customChart.id, customChart.difficulty)
      : '';
    const customBest = customScoreKey ? highScores[customScoreKey] : undefined;

    return (
      <section className="max-w-6xl mx-auto px-4 py-6 flex flex-col gap-5">
        {/* Banner giới thiệu */}
        <div className="theme-panel p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[var(--accent-primary)]">
                MEME BEAT
              </h1>
              <span className="px-2.5 py-0.5 text-xs font-display font-bold rounded-[var(--radius-control)] border border-[var(--accent-info)]/60 bg-[var(--bg-canvas)] text-[var(--accent-info)]">
                8-BIT POSE RHYTHM
              </span>
            </div>
            <p className="font-body text-sm text-[var(--text-secondary)] max-w-2xl">
              Tạo đúng biểu cảm &amp; động tác tay trên từng làn và bấm phím{' '}
              <strong className="text-[var(--text-primary)]">Space</strong> đúng nhịp nhạc chiptune.
              Combo ≥ {BEAT_CONFIG.FEVER_COMBO} bật <strong className="text-[var(--accent-primary)]">FEVER x2</strong>!
            </p>
            <p className="font-body text-xs text-[var(--text-muted)]">
              Quyền riêng tư: Mọi xử lý nhận diện chạy hoàn toàn trên trình duyệt — không lưu hay gửi ảnh/video camera.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <PixelButton
              variant="gold"
              size="md"
              onClick={() => {
                sfx.playClick();
                setTestMode(false);
                testModeRef.current = false;
                setScreenPhase('POSE_CHECK');
              }}
            >
              KIỂM TRA POSE &amp; CHƠI
            </PixelButton>
            <PixelButton
              variant="outline"
              size="md"
              onClick={() => {
                sfx.playClick();
                setTestMode(true);
                testModeRef.current = true;
                setScreenPhase('POSE_CHECK');
              }}
            >
              CHƠI THỬ KHÔNG CAMERA
            </PixelButton>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách bài nhạc & Độ khó & Nạp JSON */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="theme-panel p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display font-bold text-base sm:text-lg text-[var(--text-primary)]">
                  CHỌN BÀI NHẠC
                </h2>

                {/* Chọn độ khó */}
                <div className="flex items-center gap-1.5" role="group" aria-label="Chọn độ khó">
                  {(['easy', 'normal', 'hard'] as BeatDifficulty[]).map((d) => {
                    const active = difficulty === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          sfx.playClick();
                          setDifficulty(d);
                        }}
                        className={[
                          'px-3 py-1.5 font-display font-bold text-xs cursor-pointer transition-all',
                          'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                          active
                            ? 'bg-[var(--accent-primary)] text-[#070A15] border-[var(--border-ink)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {DIFF_LABELS[d]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3 bài dựng sẵn */}
              <div className="flex flex-col gap-2.5">
                {BUILTIN_SONGS.map((song) => {
                  const selected = selectedSongId === song.id;
                  const lanes = song.lanesByDifficulty[difficulty];
                  const best = highScores[makeBeatScoreKey(song.id, difficulty)];
                  return (
                    <button
                      key={song.id}
                      type="button"
                      onClick={() => {
                        sfx.playSelect();
                        setSelectedSongId(song.id);
                      }}
                      className={[
                        'w-full text-left p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer transition-all',
                        'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                        selected
                          ? 'bg-[var(--bg-surface-alt)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] hover:border-[var(--accent-info)]/60',
                      ].join(' ')}
                    >
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-extrabold text-sm sm:text-base text-[var(--text-primary)]">
                            {song.title}
                          </span>
                          <span className="font-numeric text-[10px] px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-info)]">
                            {song.bpm} BPM
                          </span>
                          <span className="font-numeric text-[10px] text-[var(--text-muted)]">
                            {song.durationSec}s · {lanes.length} làn
                          </span>
                        </div>
                        <p className="font-body text-xs text-[var(--text-secondary)]">
                          {song.subtitle}
                        </p>
                        {/* Làn pose của bài */}
                        <div className="flex items-center gap-1.5 pt-1">
                          {lanes.map((pid) => {
                            const meme = getMemeByPose(pid);
                            if (!meme) return null;
                            return (
                              <span
                                key={pid}
                                title={meme.label}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                              >
                                <img
                                  src={meme.image}
                                  alt={meme.label}
                                  className="w-4 h-4 pixelated"
                                />
                                <span className="font-numeric text-[9px] text-[var(--text-secondary)]">
                                  {pid}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        {best ? (
                          <>
                            <span
                              className={`font-numeric text-base font-bold ${RANK_COLORS[best.rank]}`}
                            >
                              Hạng {best.rank}
                            </span>
                            <span className="font-numeric text-xs text-[var(--text-primary)]">
                              {best.score.toLocaleString()} ({best.accuracy}%)
                            </span>
                          </>
                        ) : (
                          <span className="font-body text-xs text-[var(--text-muted)]">
                            Chưa có kỷ lục
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}

                {/* Custom chart đã nạp (nếu có) */}
                {customChart && (
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playSelect();
                      setSelectedSongId(customChart.id);
                    }}
                    className={[
                      'w-full text-left p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer transition-all',
                      'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                      'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                      selectedSongId === customChart.id
                        ? 'bg-[var(--bg-surface-alt)] border-[var(--accent-success)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]',
                    ].join(' ')}
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-sm text-[var(--accent-success)]">
                          {customChart.title} (TÙY CHỈNH)
                        </span>
                        <span className="font-numeric text-[10px] px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-info)]">
                          {customChart.bpm} BPM
                        </span>
                      </div>
                      <span className="font-body text-xs text-[var(--text-secondary)]">
                        {customChart.notes.length} nốt · Làn [{customChart.lanes.join(', ')}]
                      </span>
                    </div>
                    {customBest && (
                      <div className="text-right">
                        <span className={`font-numeric text-sm font-bold ${RANK_COLORS[customBest.rank]}`}>
                          Hạng {customBest.rank}
                        </span>
                        <p className="font-numeric text-xs text-[var(--text-primary)]">
                          {customBest.score.toLocaleString()}
                        </p>
                      </div>
                    )}
                  </button>
                )}
              </div>

              {/* Nạp file JSON chart từ máy */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display font-bold text-xs text-[var(--text-primary)]">
                      Nạp Chart JSON từ máy
                    </p>
                    <p className="font-body text-xs text-[var(--text-muted)]">
                      Định dạng: &#123; id, title, bpm, offsetMs, difficulty, lanes, notes: [&#123; beat, pose, type: &quot;tap&quot; &#125;] &#125;
                    </p>
                  </div>
                  <label className="px-3 py-1.5 text-xs font-display font-bold cursor-pointer rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--accent-info)] hover:border-[var(--accent-info)] focus-within:ring-4 focus-within:ring-[var(--accent-info)]">
                    CHỌN FILE JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleChartFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                {chartFileError && (
                  <div className="p-2.5 rounded-[var(--radius-control)] border border-[var(--accent-danger)] bg-[var(--accent-danger)]/10 flex items-center gap-2 text-xs text-[var(--accent-danger)] font-body font-semibold">
                    <PixelWarningIcon size={16} />
                    <span>{chartFileError}</span>
                  </div>
                )}
                {chartFileNotice && (
                  <p className="text-xs text-[var(--accent-success)] font-body font-semibold">
                    {chartFileNotice}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Cột phải: Cài đặt riêng Meme Beat + Phím tắt */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="theme-panel p-4 sm:p-5 flex flex-col gap-3.5">
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
                CÀI ĐẶT MEME BEAT
              </h2>

              {/* Hướng cuộn */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)]">
                  Hướng cuộn nốt
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'up', label: 'Dưới lên' },
                      { id: 'down', label: 'Trên xuống' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        updateBeatSettings({ scrollDir: opt.id });
                      }}
                      className={[
                        'px-2.5 py-1 text-xs font-display font-bold cursor-pointer rounded-[var(--radius-control)] border focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                        beatSettings.scrollDir === opt.id
                          ? 'bg-[var(--accent-info)] text-[#070A15] border-[var(--border-ink)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Âm lượng nhạc */}
              <div className="flex items-center justify-between gap-3">
                <span className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)] shrink-0">
                  Âm lượng nhạc
                </span>
                <div className="flex items-center gap-2 flex-1 max-w-[210px]">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(beatSettings.volume * 100)}
                    aria-label="Âm lượng nhạc Meme Beat"
                    onChange={(e) =>
                      updateBeatSettings({ volume: Number(e.target.value) / 100 })
                    }
                    className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span className="font-numeric text-xs text-[var(--text-primary)] w-10 text-right">
                    {Math.round(beatSettings.volume * 100)}%
                  </span>
                </div>
              </div>

              {/* Độ khó mặc định */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)]">
                  Độ khó mặc định
                </span>
                <div className="flex items-center gap-1.5">
                  {(['easy', 'normal', 'hard'] as BeatDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        updateBeatSettings({ defaultDifficulty: d });
                        setDifficulty(d);
                      }}
                      className={[
                        'px-2.5 py-1 text-xs font-display font-bold cursor-pointer rounded-[var(--radius-control)] border focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                        beatSettings.defaultDifficulty === d
                          ? 'bg-[var(--accent-primary)] text-[#070A15] border-[var(--border-ink)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    >
                      {DIFF_LABELS[d]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Rung màn hình */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-body font-semibold text-xs sm:text-sm text-[var(--text-secondary)]">
                  Rung màn hình khi sai
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={beatSettings.screenShake}
                  onClick={() => {
                    sfx.playClick();
                    updateBeatSettings({ screenShake: !beatSettings.screenShake });
                  }}
                  className={[
                    'px-3 py-1 text-xs font-display font-bold cursor-pointer rounded-[var(--radius-control)] border focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                    beatSettings.screenShake
                      ? 'bg-[var(--accent-success)] text-[#070A15] border-[var(--border-ink)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  {beatSettings.screenShake ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              {/* Hiệu chuẩn 8 phách + slider ±300ms */}
              <BeatAudioCalibration
                audioOffsetMs={beatSettings.audioOffsetMs}
                muted={muted}
                onChangeOffset={(next) => updateBeatSettings({ audioOffsetMs: next })}
              />
            </div>

            {/* Phím tắt */}
            <div className="theme-subpanel p-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-body text-[var(--text-secondary)]">
              <span>
                <strong className="font-numeric text-[var(--accent-primary)]">Space</strong> Chốt nhịp
              </span>
              <span>
                <strong className="font-numeric text-[var(--text-primary)]">P</strong> Tạm dừng
              </span>
              <span>
                <strong className="font-numeric text-[var(--text-primary)]">M</strong> Tắt tiếng
              </span>
              <span>
                <strong className="font-numeric text-[var(--text-primary)]">F</strong> Toàn màn hình
              </span>
              <span>
                <strong className="font-numeric text-[var(--text-primary)]">1–5</strong> Pose giả (chế độ thử)
              </span>
            </div>

            {/* Trạng thái tài nguyên GIF & giao diện tùy chỉnh */}
            <div className="theme-subpanel p-3.5 flex flex-col gap-1 text-xs font-body text-[var(--text-secondary)]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-[var(--text-primary)]">
                  Tài nguyên GIF &amp; Giao diện
                </span>
                <span
                  className={
                    beatCustomAssets.hasAnyGif
                      ? 'font-numeric text-[10px] text-[var(--accent-success)]'
                      : 'font-numeric text-[10px] text-[var(--text-muted)]'
                  }
                >
                  {beatCustomAssets.hasAnyGif
                    ? `${beatCustomAssets.loadedNames.length} tệp`
                    : 'Mặc định Pixel'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                {beatCustomAssets.hasAnyGif
                  ? `Đã nhúng từ src/assets/beat/: ${beatCustomAssets.loadedNames.join(', ')}.`
                  : 'Đặt GIF vào src/assets/beat/ (background.gif, player-idle.gif, opponent-idle.gif...) và HTML mẫu vào design/ để tự động thay giao diện.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // RENDER: 2. MÀN KIỂM TRA POSE TRƯỚC KHI CHƠI
  // =========================================================================
  if (screenPhase === 'POSE_CHECK') {
    const activePoseSeen = testMode ? testPose : poseCheckInfo.pose;
    const seenMeme = getMemeByPose(activePoseSeen);
    const seenPct = testMode ? 100 : poseCheckInfo.pct;

    return (
      <section
        ref={containerRef}
        className={[
          'max-w-5xl mx-auto px-4 py-6 flex flex-col gap-5',
          isPseudoFullscreen ? 'fixed inset-0 z-50 bg-[var(--bg-canvas)] overflow-y-auto' : '',
        ].join(' ')}
      >
        <div className="theme-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[var(--accent-primary)]">
              KIỂM TRA POSE · {activeChart.title}
            </h1>
            <p className="font-body text-xs sm:text-sm text-[var(--text-secondary)]">
              Thử từng biểu cảm và động tác tay trước khi vào nhạc ({DIFF_LABELS[activeChart.difficulty]} · {activeChart.bpm} BPM).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <FullscreenButton
              isFullscreen={isFullscreen}
              onToggle={() => void toggleFullscreen()}
            />
            <PixelButton
              variant="outline"
              size="sm"
              onClick={() => {
                sfx.playClick();
                setScreenPhase('SELECT');
              }}
            >
              CHỌN BÀI KHÁC
            </PixelButton>
          </div>
        </div>

        {/* Cảnh báo Fallback Luồng chính / CPU hoặc Lỗi camera */}
        {isLowPerfFallback && (
          <div className="theme-subpanel p-3.5 border-[var(--accent-warn)] flex items-start gap-2.5 text-xs font-body">
            <PixelWarningIcon size={18} className="mt-0.5" />
            <div className="flex flex-col gap-1">
              <strong className="text-[var(--accent-warn)]">
                Chế độ này cần máy đủ mạnh, nhận diện sẽ trễ hơn
                {poseCheckInfo.delegate === 'CPU' ? ' (MediaPipe đang chạy CPU)' : ' (đang chạy luồng chính)'}.
              </strong>
              <span className="text-[var(--text-secondary)]">
                Gợi ý: Bật tăng tốc phần cứng trong trình duyệt, đóng bớt ứng dụng nặng, dùng Chrome/Edge mới hoặc chọn{' '}
                <strong className="text-[var(--text-primary)]">Chơi thử không camera</strong>.
              </span>
            </div>
          </div>
        )}

        {cameraErrorText && (
          <div className="theme-subpanel p-3 border-[var(--accent-warn)] flex items-center gap-2 text-xs text-[var(--accent-warn)] font-body font-semibold">
            <PixelWarningIcon size={16} />
            <span>{cameraErrorText}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Camera preview + Badge pose đang thấy */}
          <div className="md:col-span-5 theme-panel p-4 flex flex-col gap-3">
            <div className="relative w-full aspect-[4/3] overflow-hidden rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)] bg-[#0C1020]">
              {!testMode ? (
                <>
                  <video
                    ref={cameraVideoRef}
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
                  {(!cameraReady || modelState.isLoading) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1020]/85 text-center p-3 gap-1.5">
                      <span className="font-display font-bold text-sm text-[var(--accent-info)]">
                        {modelState.isLoading ? 'Đang nạp model nhận diện...' : 'Đang bật camera...'}
                      </span>
                      <span className="font-body text-xs text-[var(--text-secondary)]">
                        Hoặc bấm nút Chơi thử không camera bên cạnh.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-[#0C1020]">
                  <span className="font-numeric text-xs text-[var(--accent-primary)]">
                    CHẾ ĐỘ THỬ (PHÍM 1–5)
                  </span>
                  {seenMeme && (
                    <img
                      src={seenMeme.image}
                      alt={seenMeme.label}
                      className="w-16 h-16 pixelated"
                    />
                  )}
                  <span className="font-body text-xs text-[var(--text-secondary)]">
                    Bấm phím 1–5 hoặc chạm thẻ pose bên cạnh để giả lập pose.
                  </span>
                </div>
              )}
            </div>

            {/* Huy hiệu ĐANG THẤY */}
            <div
              className={[
                'px-3 py-2 rounded-[var(--radius-control)] border text-xs font-body font-bold flex items-center justify-between gap-2',
                seenMeme
                  ? 'bg-[var(--accent-success)]/15 border-[var(--accent-success)] text-[var(--accent-success)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]',
              ].join(' ')}
            >
              <span className="truncate">
                ĐANG THẤY: {seenMeme ? `${seenMeme.label} (${seenPct}%)` : 'Chưa khớp pose'}
              </span>
              {seenMeme && (
                <img src={seenMeme.image} alt="" className="w-5 h-5 pixelated shrink-0" />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PixelButton
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => {
                  sfx.playClick();
                  const next = !testMode;
                  setTestMode(next);
                  testModeRef.current = next;
                  if (!next) setCameraErrorText(null);
                }}
              >
                {testMode ? 'DÙNG CAMERA THẬT' : 'CHƠI THỬ KHÔNG CAMERA'}
              </PixelButton>
            </div>
          </div>

          {/* Danh sách 5 Pose để thử nhanh */}
          <div className="md:col-span-7 theme-panel p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)]">
                5 POSE CỦA BỘ NHẬN DIỆN
              </h2>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Bài này dùng {activeChart.lanes.length} làn: [{activeChart.lanes.join(', ')}]
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MEMES.map((m) => {
                const inSong = activeChart.lanes.includes(m.poseId);
                const isSeeing = activePoseSeen === m.poseId;
                const wasTested = Boolean(testedPosesSet[m.poseId]);
                const accent = resolveMemeAccent(m, m.poseId - 1, theme);

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (testMode) {
                        sfx.playClick();
                        setTestPose(m.poseId);
                        testPoseRef.current = m.poseId;
                        setTestedPosesSet((prev) => ({ ...prev, [m.poseId]: true }));
                      }
                    }}
                    className={[
                      'text-left p-2.5 flex items-center gap-3 rounded-[var(--radius-control)] border transition-all',
                      testMode ? 'cursor-pointer' : 'cursor-default',
                      isSeeing
                        ? 'bg-[var(--bg-surface-alt)] scale-[1.01]'
                        : 'bg-[var(--bg-canvas)]',
                      !inSong ? 'opacity-65' : '',
                    ].join(' ')}
                    style={{
                      borderColor: isSeeing ? accent.border : 'var(--border-subtle)',
                    }}
                  >
                    <img
                      src={m.image}
                      alt={m.label}
                      className="w-11 h-11 pixelated shrink-0"
                    />
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-numeric text-[10px] text-[var(--accent-info)]">
                          POSE {m.poseId}
                        </span>
                        {inSong ? (
                          <span className="font-numeric text-[9px] text-[var(--accent-primary)]">
                            {wasTested ? 'OK' : 'CÓ TRONG BÀI'}
                          </span>
                        ) : (
                          <span className="font-body text-[10px] text-[var(--text-muted)]">
                            Ngoài bài
                          </span>
                        )}
                      </div>
                      <span className="font-display font-bold text-xs text-[var(--text-primary)] truncate">
                        {m.label}
                      </span>
                      <span className="font-body text-[11px] text-[var(--text-secondary)] truncate">
                        {m.hint}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {audioBlocked && (
              <div className="p-2.5 rounded-[var(--radius-control)] border border-[var(--accent-warn)] bg-[var(--accent-warn)]/10 flex items-center justify-between gap-2">
                <span className="font-body text-xs text-[var(--accent-warn)]">
                  Trình duyệt đang chặn tự phát âm thanh.
                </span>
                <PixelButton
                  variant="gold"
                  size="sm"
                  onClick={() => {
                    void unlockSharedAudioContext().then(({ blocked }) => setAudioBlocked(blocked));
                  }}
                >
                  BẤM ĐỂ BẬT ÂM THANH
                </PixelButton>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
              <PixelButton
                variant="gold"
                size="lg"
                onClick={() => {
                  sfx.playSelect();
                  void startSongRun();
                }}
              >
                BẮT ĐẦU BÀI NHẠC
              </PixelButton>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // RENDER: 3. MÀN KẾT QUẢ / GAME OVER
  // =========================================================================
  if (screenPhase === 'RESULTS' && resultSummary) {
    const offsetStr =
      resultSummary.meanOffsetMs === null
        ? '--'
        : resultSummary.meanOffsetMs === 0
          ? 'Chuẩn 0ms'
          : resultSummary.meanOffsetMs < 0
            ? `Hơi sớm ${resultSummary.meanOffsetMs}ms`
            : `Hơi trễ +${resultSummary.meanOffsetMs}ms`;

    return (
      <section className="max-w-3xl mx-auto px-4 py-8 flex flex-col gap-5">
        <div className="theme-panel p-6 sm:p-8 flex flex-col items-center text-center gap-5 animate-soft-zoom">
          <div className="flex flex-col items-center gap-2">
            {resultSummary.isNewBest && (
              <span className="px-3 py-1 rounded-[var(--radius-control)] bg-[var(--accent-primary)] text-[#070A15] font-numeric text-xs font-bold animate-bounce">
                NEW BEST!
              </span>
            )}
            <h1
              className={[
                'font-display font-extrabold text-2xl sm:text-3xl',
                resultSummary.cleared
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--accent-danger)]',
              ].join(' ')}
            >
              {resultSummary.cleared ? 'HOÀN THÀNH BÀI NHẠC!' : 'GAME OVER — HẾT MÁU!'}
            </h1>
            <p className="font-body text-sm text-[var(--text-secondary)]">
              {resultSummary.songTitle} · Độ khó {DIFF_LABELS[resultSummary.difficulty]}
              {resultSummary.isTestMode ? ' · (Chế độ thử — không lưu kỷ lục)' : ''}
            </p>
          </div>

          {/* Điểm, Hạng, Accuracy, Max Combo */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
            <div className="theme-subpanel p-3 flex flex-col items-center gap-1">
              <span className="font-body text-xs text-[var(--text-secondary)]">Hạng</span>
              <span className={`font-numeric text-3xl font-bold ${RANK_COLORS[resultSummary.rank]}`}>
                {resultSummary.rank}
              </span>
            </div>
            <div className="theme-subpanel p-3 flex flex-col items-center gap-1">
              <span className="font-body text-xs text-[var(--text-secondary)]">Điểm</span>
              <span className="font-numeric text-xl sm:text-2xl text-[var(--text-primary)]">
                {resultSummary.score.toLocaleString()}
              </span>
            </div>
            <div className="theme-subpanel p-3 flex flex-col items-center gap-1">
              <span className="font-body text-xs text-[var(--text-secondary)]">Độ chính xác</span>
              <span className="font-numeric text-xl sm:text-2xl text-[var(--accent-success)]">
                {resultSummary.accuracy}%
              </span>
            </div>
            <div className="theme-subpanel p-3 flex flex-col items-center gap-1">
              <span className="font-body text-xs text-[var(--text-secondary)]">Max Combo</span>
              <span className="font-numeric text-xl sm:text-2xl text-[var(--accent-info)]">
                {resultSummary.maxCombo}
              </span>
            </div>
          </div>

          {/* Chi tiết phán định */}
          <div className="theme-subpanel p-4 w-full grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div>
              <p className="font-numeric text-[11px] text-[var(--accent-primary)]">SICK!</p>
              <p className="font-numeric text-base text-[var(--text-primary)]">
                {resultSummary.counts.sick}
              </p>
            </div>
            <div>
              <p className="font-numeric text-[11px] text-[var(--accent-success)]">GOOD</p>
              <p className="font-numeric text-base text-[var(--text-primary)]">
                {resultSummary.counts.good}
              </p>
            </div>
            <div>
              <p className="font-numeric text-[11px] text-[var(--accent-warn)]">BAD</p>
              <p className="font-numeric text-base text-[var(--text-primary)]">
                {resultSummary.counts.bad}
              </p>
            </div>
            <div>
              <p className="font-numeric text-[11px] text-[var(--text-muted)]">MISS</p>
              <p className="font-numeric text-base text-[var(--text-primary)]">
                {resultSummary.counts.miss}
              </p>
            </div>
            <div>
              <p className="font-numeric text-[11px] text-[var(--accent-danger)]">WRONG MEME</p>
              <p className="font-numeric text-base text-[var(--accent-danger)]">
                {resultSummary.counts.wrong}
              </p>
            </div>
          </div>

          <p className="font-body text-xs sm:text-sm text-[var(--text-secondary)]">
            Độ lệch thời điểm trung bình:{' '}
            <strong className="font-numeric text-[var(--text-primary)]">{offsetStr}</strong>
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <PixelButton
              variant="gold"
              size="md"
              onClick={() => {
                sfx.playSelect();
                void startSongRun();
              }}
            >
              CHƠI LẠI
            </PixelButton>
            <PixelButton
              variant="primary"
              size="md"
              onClick={() => {
                sfx.playClick();
                setScreenPhase('SELECT');
              }}
            >
              CHỌN BÀI KHÁC
            </PixelButton>
            <PixelButton
              variant="outline"
              size="md"
              onClick={() => {
                sfx.playClick();
                onExitToMimic();
              }}
            >
              VỀ MENU
            </PixelButton>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // RENDER: 4. MÀN CHƠI CHÍNH (3 CỘT LAPTOP / FULL-TRACK ĐIỆN THOẠI)
  // =========================================================================
  const upcomingMeme = getMemeByPose(hud.nextNotePose);
  const seenMeme = getMemeByPose(hud.detectedPose);
  const badgeMatchState: 'match' | 'other' | 'none' =
    hud.detectedPose === null
      ? 'none'
      : hud.nextNotePose !== null && hud.detectedPose === hud.nextNotePose
        ? 'match'
        : 'other';

  const healthPct = Math.round(hud.health * 100);
  const healthSegments = 16;
  const filledSegments = Math.round((hud.health * healthSegments));

  const customOpponentSrc =
    visualPoses.bot === 'sad'
      ? beatCustomAssets.opponent.sad ?? beatCustomAssets.opponent.idle
      : visualPoses.bot === 'bounce1'
        ? beatCustomAssets.opponent.bounce ?? beatCustomAssets.opponent.idle
        : beatCustomAssets.opponent.idle;
  const customPlayerSrc =
    beatCustomAssets.player[visualPoses.player] ?? beatCustomAssets.player.idle;

  const botHealthIconSrc =
    !opponentIconError && beatCustomAssets.opponentIcon
      ? beatCustomAssets.opponentIcon
      : healthIcons.botUrl;
  const playerHealthIconSrc =
    !playerIconError && beatCustomAssets.playerIcon
      ? beatCustomAssets.playerIcon
      : healthIcons.playerUrl;

  return (
    <section
      ref={containerRef}
      className={[
        'relative max-w-7xl mx-auto px-3 sm:px-4 py-3 flex flex-col gap-3',
        hasBgGif && !isPseudoFullscreen ? 'overflow-hidden rounded-[var(--radius-card)]' : '',
        isPseudoFullscreen ? 'fixed inset-0 z-50 bg-[var(--bg-canvas)] overflow-y-auto' : '',
        isShaking ? 'translate-x-1 -translate-y-0.5 transition-transform duration-75' : '',
      ].join(' ')}
    >
      {/* Lớp nền GIF sân khấu động (tự động kích hoạt khi có file trong src/assets/beat/) */}
      {hasBgGif && beatCustomAssets.background && (
        <>
          <img
            src={beatCustomAssets.background}
            alt="Nền sân khấu Meme Beat"
            referrerPolicy="no-referrer"
            onError={() => setBgImgError(true)}
            className={[
              'pointer-events-none select-none absolute inset-0 w-full h-full object-cover z-0',
              reducedMotion ? 'opacity-50' : 'opacity-85',
            ].join(' ')}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-t from-[#070A15]/88 via-[#070A15]/55 to-[#070A15]/78"
          />
        </>
      )}

      {/* Gợi ý xoay ngang trên điện thoại dọc (không chặn chơi) */}
      <div className="relative z-10 sm:hidden text-center text-[11px] font-body text-[var(--accent-info)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-control)] px-2.5 py-1">
        Gợi ý: Xoay ngang màn hình để quan sát rõ sân khấu và camera hơn.
      </div>

      {/* HUD trên */}
      <div
        className={[
          'relative z-10 theme-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5',
          hasBgGif ? '!bg-[#0C1020]/78 backdrop-blur-sm' : '',
        ].join(' ')}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-display font-extrabold text-sm sm:text-base text-[var(--accent-primary)] truncate">
            {activeChart.title}
          </span>
          <span className="font-numeric text-[10px] px-2 py-0.5 rounded bg-[var(--bg-canvas)] text-[var(--accent-info)]">
            {activeChart.bpm} BPM
          </span>
          <span className="font-display font-bold text-xs px-2 py-0.5 rounded bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
            {DIFF_LABELS[activeChart.difficulty]}
          </span>
          <span className="font-numeric text-xs text-[var(--text-primary)]">
            {formatClock(hud.elapsedMs)} / {formatClock(hud.totalMs)}
          </span>
          {testMode && (
            <span className="px-2 py-0.5 rounded bg-[var(--accent-warn)]/20 border border-[var(--accent-warn)] font-numeric text-[10px] text-[var(--accent-warn)]">
              CHẾ ĐỘ THỬ
            </span>
          )}
        </div>

        {/* Điểm, Combo, Fever, Accuracy */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-1.5">
            <PixelTrophyIcon size={15} />
            <span className="font-numeric text-sm text-[var(--text-primary)]">
              {hud.score.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-body text-xs text-[var(--text-secondary)]">Combo:</span>
            <span className="font-numeric text-sm text-[var(--accent-info)]">
              {hud.combo}
            </span>
            {hud.fever && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[#070A15] font-numeric text-[10px] font-bold">
                FEVER x2
              </span>
            )}
          </div>
          <span className="font-numeric text-xs sm:text-sm text-[var(--accent-success)]">
            {hud.accuracy.toFixed(1)}%
          </span>
        </div>

        {/* Trạng thái AI + Nút Pause / Fullscreen */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline font-body text-xs text-[var(--text-muted)]">
            {testMode
              ? 'Phím 1–5 + Space'
              : modelState.model
                ? `${poseCheckInfo.delegate} · ${poseCheckInfo.workerActive ? 'Worker' : 'Main'}`
                : 'Đang nạp AI...'}
          </span>

          <PixelButton
            variant="outline"
            size="sm"
            onClick={() => {
              sfx.playClick();
              if (hud.subPhase === 'PAUSED') {
                void resumeGame();
              } else {
                void pauseGame();
              }
            }}
            aria-label={hud.subPhase === 'PAUSED' ? 'Tiếp tục (P)' : 'Tạm dừng (P)'}
          >
            {hud.subPhase === 'PAUSED' ? (
              <PixelPlayIcon size={14} />
            ) : (
              <PixelPauseIcon size={14} />
            )}
            <span className="hidden sm:inline">
              {hud.subPhase === 'PAUSED' ? 'TIẾP TỤC' : 'TẠM DỪNG'}
            </span>
          </PixelButton>

          <FullscreenButton
            isFullscreen={isFullscreen}
            onToggle={() => void toggleFullscreen()}
          />
        </div>
      </div>

      {/* Cảnh báo nhẹ khi chạy fallback luồng chính / CPU */}
      {isLowPerfFallback && (
        <div className="relative z-10 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--accent-warn)]/60 bg-[var(--bg-surface)] text-xs font-body text-[var(--accent-warn)] flex flex-wrap items-center justify-between gap-2">
          <span>
            Chế độ này cần máy đủ mạnh, nhận diện sẽ trễ hơn ({poseCheckInfo.delegate === 'CPU' ? 'CPU' : 'Luồng chính'}).
          </span>
          <button
            type="button"
            onClick={() => {
              setTestMode(true);
              testModeRef.current = true;
            }}
            className="underline font-bold cursor-pointer text-[var(--text-primary)]"
          >
            Chuyển Chế độ thử
          </button>
        </div>
      )}

      {audioBlocked && (
        <div className="relative z-10 p-2.5 rounded-[var(--radius-control)] border border-[var(--accent-warn)] bg-[var(--accent-warn)]/15 flex items-center justify-between gap-2">
          <span className="font-body text-xs text-[var(--accent-warn)]">
            AudioContext bị chặn — bấm để bật âm thanh đồng bộ nhịp!
          </span>
          <PixelButton
            variant="gold"
            size="sm"
            onClick={() => {
              void unlockSharedAudioContext().then(({ blocked }) => setAudioBlocked(blocked));
            }}
          >
            BẤM ĐỂ BẬT ÂM THANH
          </PixelButton>
        </div>
      )}

      {/* Bố cục chính: 3 cột trên md+ (Nhân vật | Đường nhịp | Camera + TIẾP THEO), full track trên mobile */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
        {/* CỘT TRÁI (md: 3 cols): Nhân vật BOOM-BOT & Người chơi */}
        <div
          className={[
            'hidden md:flex md:col-span-3 theme-panel p-3 flex-col justify-between gap-3',
            hasBgGif ? '!bg-[#0C1020]/75 backdrop-blur-sm' : '',
          ].join(' ')}
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-display font-bold">
              <span className="text-[var(--accent-info)]">ĐỐI THỦ</span>
              <span className="text-[var(--accent-primary)]">BẠN</span>
            </div>

            {useCustomStageGifs ? (
              <div
                className={[
                  'relative w-full aspect-[4/3] rounded-[var(--radius-control)] border border-[var(--border-subtle)] overflow-hidden flex items-end justify-around px-2 pb-2',
                  hasBgGif ? 'bg-[#070A15]/45' : 'bg-[#0C1020]',
                ].join(' ')}
              >
                {/* Đèn nền Fever nhẹ */}
                {hud.fever && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[var(--accent-primary)]/12"
                  />
                )}
                {/* Sàn sân khấu */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-[#182042]/80 border-t-2 border-[var(--accent-primary)]/70"
                />

                {/* Nhân vật Đối thủ (GIF hoặc icon pixel dự phòng) */}
                <div className="relative z-10 flex items-end justify-center w-[46%] h-[82%]">
                  {useCustomOpponentGif && customOpponentSrc ? (
                    <img
                      src={customOpponentSrc}
                      alt="Nhân vật đối thủ Meme Beat"
                      referrerPolicy="no-referrer"
                      onError={() => setOpponentImgError(true)}
                      className={[
                        'max-w-full max-h-full object-contain transition-transform duration-100',
                        !reducedMotion && visualPoses.bot === 'bounce1' ? '-translate-y-1' : '',
                      ].join(' ')}
                    />
                  ) : healthIcons.botUrl ? (
                    <img
                      src={healthIcons.botUrl}
                      alt="BOOM-BOT"
                      className={[
                        'w-16 h-16 pixelated transition-transform duration-100',
                        !reducedMotion && visualPoses.bot === 'bounce1' ? '-translate-y-1' : '',
                      ].join(' ')}
                    />
                  ) : null}
                </div>

                {/* Nhân vật Người chơi (GIF hoặc icon pixel dự phòng) */}
                <div className="relative z-10 flex items-end justify-center w-[46%] h-[82%]">
                  {useCustomPlayerGif && customPlayerSrc ? (
                    <img
                      src={customPlayerSrc}
                      alt="Nhân vật của bạn trong Meme Beat"
                      referrerPolicy="no-referrer"
                      onError={() => setPlayerImgError(true)}
                      className={[
                        'max-w-full max-h-full object-contain transition-transform duration-100',
                        !reducedMotion &&
                        visualPoses.player !== 'idle' &&
                        visualPoses.player !== 'miss'
                          ? '-translate-y-1.5 scale-[1.04]'
                          : '',
                      ].join(' ')}
                    />
                  ) : healthIcons.playerUrl ? (
                    <img
                      src={healthIcons.playerUrl}
                      alt="Bạn"
                      className="w-16 h-16 pixelated"
                    />
                  ) : null}
                </div>
              </div>
            ) : (
              <canvas
                ref={stageCanvasRef}
                width={240}
                height={180}
                className="w-full aspect-[4/3] rounded-[var(--radius-control)] border border-[var(--border-subtle)] pixelated"
              />
            )}
          </div>

          <div className="theme-subpanel p-2.5 flex flex-col gap-1.5 text-xs font-body text-[var(--text-secondary)]">
            <p className="font-display font-bold text-[var(--text-primary)]">
              Cách chơi nhanh:
            </p>
            <p>1. Làm đúng pose ở làn sắp tới.</p>
            <p>2. Nhấn phím Space (hoặc chạm đường nhịp) khi nốt chạm vòng đầu.</p>
            {testMode && (
              <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                <span className="font-numeric text-[10px] text-[var(--accent-warn)]">
                  CHỌN POSE GIẢ (1–5):
                </span>
                <div className="flex flex-wrap gap-1">
                  {activeChart.lanes.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        testPoseRef.current = pid;
                        setTestPose(pid);
                      }}
                      className={[
                        'px-2 py-1 rounded text-xs font-numeric cursor-pointer border',
                        testPose === pid
                          ? 'bg-[var(--accent-primary)] text-[#070A15] border-[var(--border-ink)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    >
                      {pid}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CỘT GIỮA (md: 5 cols, full trên mobile): Đường nhịp */}
        <div
          className={[
            'md:col-span-5 theme-panel p-2.5 sm:p-3 flex flex-col items-center justify-center relative overflow-hidden',
            hasBgGif ? '!bg-[#0C1020]/55 backdrop-blur-[2px]' : '',
          ].join(' ')}
        >
          {/* Tiêu đề làn (trạm chạm pose giả ở chế độ thử) */}
          <div className="w-full max-w-[360px] flex items-center justify-around mb-1.5 px-2">
            {activeChart.lanes.map((pid) => {
              const meme = getMemeByPose(pid);
              const isDetected = hud.detectedPose === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    if (testMode) {
                      testPoseRef.current = pid;
                      setTestPose(pid);
                    }
                  }}
                  title={meme?.label}
                  className={[
                    'flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-control)] border text-[10px] font-numeric transition-colors',
                    testMode ? 'cursor-pointer' : 'cursor-default',
                    isDetected
                      ? 'bg-[var(--accent-success)]/20 border-[var(--accent-success)] text-[var(--accent-success)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]',
                  ].join(' ')}
                >
                  {meme && <img src={meme.image} alt="" className="w-4 h-4 pixelated" />}
                  <span>{pid}</span>
                </button>
              );
            })}
          </div>

          {/* Canvas Đường Nhịp (chạm/click trực tiếp để chốt nhịp trên màn cảm ứng) */}
          <div className="relative w-full max-w-[360px] aspect-[220/300]">
            <canvas
              key={hasBgGif ? 'track-alpha' : 'track-opaque'}
              ref={trackCanvasRef}
              width={trackInternalW}
              height={trackInternalH}
              onPointerDown={(e) => {
                e.preventDefault();
                handleBeatTap(e.timeStamp || performance.now());
              }}
              className="w-full h-full block rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)] pixelated touch-none cursor-pointer"
            />

            {/* Popup phán định SICK / GOOD / BAD / MISS / WRONG MEME (transform/opacity) */}
            <div
              ref={popupBoxRef}
              style={{ opacity: 0 }}
              className="pointer-events-none absolute inset-x-0 top-[42%] flex flex-col items-center justify-center text-center px-3"
            >
              <div className="px-3 py-1.5 rounded-[var(--radius-control)] bg-[#070A15]/85 border border-white/15 flex items-center gap-2">
                <img
                  ref={popupImgRef}
                  alt=""
                  style={{ display: 'none' }}
                  className="w-7 h-7 pixelated"
                />
                <div className="flex flex-col items-center">
                  <span
                    ref={popupTitleRef}
                    className="font-numeric text-base sm:text-lg font-bold leading-tight drop-shadow"
                  />
                  <span
                    ref={popupSubRef}
                    className="font-body text-[11px] text-[#F3EFE6] font-semibold leading-tight"
                  />
                </div>
              </div>
            </div>

            {/* Overlay Đếm nhịp 3-2-1-GO & Resume 3-2-1 */}
            {(hud.subPhase === 'COUNTDOWN' || hud.subPhase === 'RESUME_COUNTDOWN') &&
              hud.countdownText && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#070A15]/45">
                  <span className="font-numeric text-5xl sm:text-6xl text-[var(--accent-primary)] drop-shadow-[0_4px_0_#070A15]">
                    {hud.countdownText}
                  </span>
                </div>
              )}

            {/* Overlay Pause */}
            {hud.subPhase === 'PAUSED' && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Tạm dừng Meme Beat"
                className="absolute inset-0 flex flex-col items-center justify-center p-5 bg-[#070A15]/85 gap-3 text-center"
              >
                <h2 className="font-display font-extrabold text-2xl text-[var(--accent-primary)]">
                  TẠM DỪNG
                </h2>
                <div className="flex flex-col gap-2 w-full max-w-[200px]">
                  <PixelButton
                    variant="gold"
                    size="sm"
                    onClick={() => {
                      sfx.playClick();
                      void resumeGame();
                    }}
                  >
                    TIẾP TỤC (P)
                  </PixelButton>
                  <PixelButton
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      sfx.playClick();
                      void startSongRun();
                    }}
                  >
                    CHƠI LẠI
                  </PixelButton>
                  <PixelButton
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      sfx.playClick();
                      audioClockRef.current?.stop();
                      setScreenPhase('SELECT');
                    }}
                  >
                    THOÁT
                  </PixelButton>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handleBeatTap(e.timeStamp || performance.now());
            }}
            className="md:hidden mt-2 w-full max-w-[360px] py-2.5 rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)] bg-[var(--accent-primary)] text-[#070A15] font-display font-extrabold text-sm cursor-pointer active:scale-[0.98]"
          >
            CHẠM ĐỂ CHỐT NHỊP (SPACE)
          </button>
        </div>

        {/* CỘT PHẢI (md: 4 cols): Ô camera 4:3 (desktop) / pip góc trên phải (mobile) + Huy hiệu pose + Thẻ TIẾP THEO */}
        <div className="md:col-span-4 flex flex-col gap-3">
          {/* Mobile PiP camera nhỏ ở góc trên phải, không che receptor */}
          <div
            className={[
              'theme-panel p-3 flex flex-col gap-2.5',
              hasBgGif ? '!bg-[#0C1020]/78 backdrop-blur-sm' : '',
            ].join(' ')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-[var(--text-secondary)]">
                CAMERA NHẬN DIỆN
              </span>
              {testMode && (
                <span className="font-numeric text-[10px] text-[var(--accent-warn)]">
                  CHẾ ĐỘ THỬ
                </span>
              )}
            </div>

            <div className="relative w-32 sm:w-44 md:w-full mx-auto aspect-[4/3] overflow-hidden rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-ink)] bg-[#0C1020]">
              {!testMode ? (
                <>
                  <video
                    ref={cameraVideoRef}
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
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center gap-1">
                  {seenMeme && (
                    <img src={seenMeme.image} alt="" className="w-12 h-12 pixelated" />
                  )}
                  <span className="font-numeric text-[10px] text-[var(--accent-primary)]">
                    POSE {testPose}
                  </span>
                </div>
              )}
            </div>

            {/* Huy hiệu ĐANG THẤY: xanh khớp nốt sắp tới, vàng pose khác, xám chưa nhận diện */}
            <div
              className={[
                'px-2.5 py-2 rounded-[var(--radius-control)] border text-xs font-body font-bold flex items-center justify-between gap-2',
                badgeMatchState === 'match'
                  ? 'bg-[var(--accent-success)]/15 border-[var(--accent-success)] text-[var(--accent-success)]'
                  : badgeMatchState === 'other'
                    ? 'bg-[var(--accent-warn)]/15 border-[var(--accent-warn)] text-[var(--accent-warn)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]',
              ].join(' ')}
            >
              <span className="truncate">
                ĐANG THẤY:{' '}
                {seenMeme ? `${seenMeme.label} (${hud.detectedPct}%)` : 'Chưa nhận diện'}
              </span>
            </div>
          </div>

          {/* Thẻ TIẾP THEO */}
          <div
            className={[
              'theme-panel p-3 flex items-center justify-between gap-3',
              hasBgGif ? '!bg-[#0C1020]/78 backdrop-blur-sm' : '',
            ].join(' ')}
          >
            <div className="flex items-center gap-3 min-w-0">
              {upcomingMeme ? (
                <img
                  src={upcomingMeme.image}
                  alt={upcomingMeme.label}
                  className="w-12 h-12 pixelated shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
                />
              ) : (
                <div className="w-12 h-12 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0" />
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-display font-bold text-[11px] text-[var(--accent-info)]">
                  TIẾP THEO
                </span>
                <span className="font-display font-extrabold text-sm text-[var(--text-primary)] truncate">
                  {upcomingMeme ? `Pose ${upcomingMeme.poseId}: ${upcomingMeme.label}` : 'Chuẩn bị...'}
                </span>
                <span className="font-body text-xs text-[var(--text-secondary)] truncate">
                  {upcomingMeme?.hint ?? 'Giữ nhịp đều'}
                </span>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span className="font-numeric text-sm text-[var(--accent-primary)]">
                {hud.nextNoteEtaMs !== null
                  ? `${(hud.nextNoteEtaMs / 1000).toFixed(1)}s`
                  : '--'}
              </span>
            </div>
          </div>

          {/* Nút đổi pose giả trên mobile khi đang testMode */}
          {testMode && (
            <div className="md:hidden theme-subpanel p-2 flex items-center justify-center gap-1.5 flex-wrap">
              {activeChart.lanes.map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    testPoseRef.current = pid;
                    setTestPose(pid);
                  }}
                  className={[
                    'px-3 py-1.5 rounded text-xs font-numeric border cursor-pointer',
                    testPose === pid
                      ? 'bg-[var(--accent-primary)] text-[#070A15] border-[var(--border-ink)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  Pose {pid}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Thanh máu kéo co kiểu FNF nằm ngang phía dưới */}
      <div
        className={[
          'relative z-10 theme-panel px-3.5 py-2.5 flex items-center gap-3',
          hasBgGif ? '!bg-[#0C1020]/78 backdrop-blur-sm' : '',
        ].join(' ')}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {botHealthIconSrc && (
            <img
              src={botHealthIconSrc}
              alt="Đối thủ"
              referrerPolicy="no-referrer"
              onError={() => setOpponentIconError(true)}
              className="w-7 h-7 object-contain pixelated"
            />
          )}
          <span className="hidden sm:inline font-numeric text-[10px] text-[var(--accent-danger)]">
            BOT
          </span>
        </div>

        {theme === 'pixel' ? (
          <div
            aria-label={`Thanh máu: ${healthPct}%`}
            className="flex-1 flex gap-1 h-5 p-1 rounded-[4px] border-2 border-[#070A15] bg-[#0C1020]"
          >
            {Array.from({ length: healthSegments }).map((_, idx) => {
              // Kéo co từ phải sang trái (người chơi ở bên phải)
              const isPlayerSeg = idx >= healthSegments - filledSegments;
              return (
                <span
                  key={idx}
                  className={[
                    'flex-1 h-full',
                    isPlayerSeg
                      ? hud.fever
                        ? 'bg-[#E8C27A]'
                        : 'bg-[#34D3A0]'
                      : 'bg-[#FF4D4D]/75',
                  ].join(' ')}
                />
              );
            })}
          </div>
        ) : (
          <div
            aria-label={`Thanh máu: ${healthPct}%`}
            className="flex-1 h-4 rounded-full overflow-hidden border border-[var(--border-subtle)] bg-[#FB7185]/70 flex justify-end"
          >
            <div
              className={[
                'h-full transition-[width] duration-150',
                hud.fever
                  ? 'bg-gradient-to-r from-[#FBBF24] to-[#FDE68A]'
                  : 'bg-gradient-to-r from-[#34D399] to-[#38BDF8]',
              ].join(' ')}
              style={{ width: `${healthPct}%` }}
            />
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline font-numeric text-[10px] text-[var(--accent-success)]">
            {healthPct}%
          </span>
          {playerHealthIconSrc && (
            <img
              src={playerHealthIconSrc}
              alt="Bạn"
              referrerPolicy="no-referrer"
              onError={() => setPlayerIconError(true)}
              className="w-7 h-7 object-contain pixelated"
            />
          )}
        </div>
      </div>

      {/* Bảng Debug ?debug=1 mở rộng cho nhịp điệu */}
      {debugMode && (
        <div className="relative z-10 flex flex-col gap-3">
          <div className="theme-subpanel p-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-body">
            <span className="font-display font-bold text-[var(--accent-info)]">
              DEBUG RHYTHM (?debug=1)
            </span>
            <span>
              FPS: <strong className="font-numeric">{hud.fps}</strong>
            </span>
            <span>
              Rớt khung: <strong className="font-numeric">{hud.droppedPct}%</strong>
            </span>
            <span>
              Độ trôi AudioClock:{' '}
              <strong className="font-numeric">
                {hud.driftMs >= 0 ? `+${hud.driftMs}` : hud.driftMs}ms
              </strong>
            </span>
            <span>
              Trễ nhận diện ước tính:{' '}
              <strong className="font-numeric">{hud.estPoseLatencyMs}ms</strong>
            </span>
            <span>
              Độ lệch phím TB:{' '}
              <strong className="font-numeric">
                {hud.meanHitOffsetMs === null
                  ? '--'
                  : `${hud.meanHitOffsetMs >= 0 ? `+${hud.meanHitOffsetMs}` : hud.meanHitOffsetMs}ms`}
              </strong>
            </span>
            {debugSnap?.poses && (
              <span className="w-full font-numeric text-[11px] text-[var(--text-secondary)]">
                5 Pose: {[1, 2, 3, 4, 5]
                  .map(
                    (id) =>
                      `P${id}=${Math.round((debugSnap.poses?.[id as PoseId]?.score ?? 0) * 100)}%`
                  )
                  .join(' · ')}
              </span>
            )}
          </div>

          <PoseDebugPanel
            snapshot={debugSnap}
            targetPoseId={hud.nextNotePose ?? 1}
            targetLabel={upcomingMeme?.label ?? 'Đa làn'}
            delegateUsed={modelState.delegateUsed}
          />
        </div>
      )}
    </section>
  );
};
