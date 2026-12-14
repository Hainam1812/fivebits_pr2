import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BEAT_CONFIG, MEME_IMAGE_CONFIG, MEMES, resolveMemeAccent } from '../config';
import { useFullscreen } from '../hooks/useFullscreen';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { AudioClock, unlockSharedAudioContext } from '../lib/audioClock';
import {
  BEAT_BGS,
  BEAT_MONSTERS,
  BEAT_PLAYERS,
  BEAT_STAGE_POS,
  BEAT_STAGES,
  BEAT_UI_KEYS,
  revokeAllBeatAssetUrls,
} from '../lib/beatAssets';
import {
  beatToMs,
  BUILTIN_SONGS,
  type BuiltInSongDef,
  generateChart,
  getChartDurationMs,
  validateChart,
} from '../lib/beatCharts';
import { beatMusic } from '../lib/beatMusic';
import {
  createBeatParticlePool,
  drawBeatTrackFrame,
  getBeatNoteInnerSize,
  getHealthIconDataUrls,
  getTrackGeometry,
  spawnBeatParticles,
  stepBeatParticles,
  type TrackNoteRenderItem,
} from '../lib/beatSprites';
import { chiptune } from '../lib/chiptune';
import {
  buildNoteImageBitmap,
  decodeMemeImage,
  getDecodedMemeElement,
  getEntryByKey,
  getResolvedSrc,
  getSessionEntries,
  markMemeImageFailed,
  pickImage,
  prepareSession,
  release as releaseMemeImages,
} from '../lib/memeImages';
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
import { BeatDebugBox } from './BeatDebugBox';
import { type BeatSceneDescriptor, BeatStageScene } from './BeatStageScene';
import { BeatTvRoom } from './BeatTvRoom';
import { FullscreenButton } from './FullscreenButton';
import { PixelButton } from './PixelButton';
import {
  PixelPauseIcon,
  PixelPlayIcon,
  PixelTrophyIcon,
  PixelWarningIcon,
} from './PixelIcons';
import { SafeImg } from './SafeImg';
import { useTheme } from './ThemeProvider';

interface BeatGameProps {
  modelState: PoseEngineHookState;
  debugMode: boolean;
  muted: boolean;
  shortcutsDisabled?: boolean;
  onActivePlayChange?: (active: boolean) => void;
  onMediaActiveChange?: (active: boolean) => void;
  onExitToMimic: () => void;
}

type BeatScreenPhase = 'TITLE' | 'SELECT' | 'POSE_CHECK' | 'PLAYING' | 'RESULTS';
type PlaySubPhase =
  | 'ZOOMING'
  | 'COUNTDOWN'
  | 'ACTIVE'
  | 'PAUSED'
  | 'RESUME_COUNTDOWN'
  | 'ENDING'
  | 'GAMEOVER';

type EndingSequencePhase =
  | 'NONE'
  | 'WIN_STAGE'
  | 'LOSE_BOOM'
  | 'LOSE_PANEL'
  | 'ZOOM_OUT';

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
  nextNoteImageKey: string | null;
  fps: number;
  droppedPct: number;
  driftMs: number;
  estPoseLatencyMs: number;
  meanHitOffsetMs: number | null;
}

interface BeatPoseMemeImgProps {
  imageKey: string | null;
  poseId?: PoseId | null;
  fallbackSrc: string;
  alt: string;
}

const BeatPoseMemeImg: React.FC<BeatPoseMemeImgProps> = React.memo(
  ({ imageKey, poseId = null, fallbackSrc, alt }) => {
    const [display, setDisplay] = useState<{
      src: string;
      key: string;
      isFallback: boolean;
    }>(() => ({
      src: fallbackSrc,
      key: fallbackSrc,
      isFallback: true,
    }));
    const lastKeyRef = useRef<string | null>(null);

    // Nếu ảnh theo imageKey đã decode sẵn trong pool, lấy đồng bộ để đổi không bị trễ 1 khung
    let syncVisual: { src: string; key: string; isFallback: boolean } | null = null;
    if (MEME_IMAGE_CONFIG.ENABLED_BEAT && imageKey) {
      const syncEntry = getEntryByKey(imageKey);
      if (syncEntry && getDecodedMemeElement(syncEntry.key)) {
        const syncSrc = getResolvedSrc(syncEntry);
        if (syncSrc) {
          syncVisual = { src: syncSrc, key: syncEntry.key, isFallback: false };
        }
      }
    }

    useEffect(() => {
      let cancelled = false;

      if (!MEME_IMAGE_CONFIG.ENABLED_BEAT) {
        lastKeyRef.current = null;
        setDisplay({ src: fallbackSrc, key: fallbackSrc, isFallback: true });
        return;
      }

      const resolveImage = async () => {
        const entry = imageKey
          ? getEntryByKey(imageKey)
          : poseId
            ? pickImage(poseId, { excludeKey: lastKeyRef.current })
            : null;

        if (!entry) {
          if (!cancelled) {
            lastKeyRef.current = null;
            setDisplay({ src: fallbackSrc, key: fallbackSrc, isFallback: true });
          }
          return;
        }

        const resolvedSrc = getResolvedSrc(entry);
        if (!resolvedSrc) {
          markMemeImageFailed(entry.key);
          if (!cancelled) {
            lastKeyRef.current = null;
            setDisplay({ src: fallbackSrc, key: fallbackSrc, isFallback: true });
          }
          return;
        }

        if (getDecodedMemeElement(entry.key)) {
          if (!cancelled) {
            lastKeyRef.current = entry.key;
            setDisplay({ src: resolvedSrc, key: entry.key, isFallback: false });
          }
          return;
        }

        const ok = await decodeMemeImage(entry);
        if (cancelled) return;

        if (ok) {
          lastKeyRef.current = entry.key;
          setDisplay({ src: resolvedSrc, key: entry.key, isFallback: false });
        } else {
          lastKeyRef.current = null;
          setDisplay({ src: fallbackSrc, key: fallbackSrc, isFallback: true });
        }
      };

      void resolveImage();
      return () => {
        cancelled = true;
      };
    }, [imageKey, poseId, fallbackSrc]);

    const active = syncVisual ?? display;

    return (
      <img
        src={active.src}
        alt={alt}
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          if (!active.isFallback) {
            markMemeImageFailed(active.key);
            lastKeyRef.current = null;
            setDisplay({ src: fallbackSrc, key: fallbackSrc, isFallback: true });
          }
        }}
        style={{
          objectFit: 'contain',
          imageRendering: active.isFallback
            ? 'pixelated'
            : MEME_IMAGE_CONFIG.IMAGE_RENDERING,
        }}
        className="w-full h-full select-none"
      />
    );
  }
);

const RANK_COLORS: Record<BeatRank, string> = {
  S: 'text-[var(--gold)]',
  A: 'text-[var(--green)]',
  B: 'text-[var(--sky)]',
  C: 'text-[var(--coral)]',
  D: 'text-[var(--rose)]',
};

const DIFF_CHOICES: Array<{ id: BeatDifficulty; label: string; color: string }> = [
  { id: 'easy', label: 'DỄ', color: 'var(--green)' },
  { id: 'normal', label: 'THƯỜNG', color: 'var(--gold)' },
  { id: 'hard', label: 'KHÓ', color: 'var(--rose)' },
];

const DIFF_LABELS: Record<BeatDifficulty, string> = {
  easy: 'Dễ',
  normal: 'Thường',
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
  onMediaActiveChange,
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
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // DOM refs cho popup phán định (GPU transform/opacity, không re-render mỗi frame)
  const popupBoxRef = useRef<HTMLDivElement | null>(null);
  const popupTitleRef = useRef<HTMLSpanElement | null>(null);
  const popupSubRef = useRef<HTMLSpanElement | null>(null);
  const popupImgRef = useRef<HTMLImageElement | null>(null);

  const { isFullscreen, isPseudoFullscreen, toggleFullscreen } =
    useFullscreen(containerRef);

  // Co giãn khung chuẩn 1280x720 theo kích thước khung nhìn thực tế
  const [stageScale, setStageScale] = useState(0.75);
  useEffect(() => {
    const updateScale = () => {
      const fullActive = isFullscreen || isPseudoFullscreen;
      const availW = fullActive
        ? window.innerWidth
        : stageWrapperRef.current?.clientWidth || Math.max(320, window.innerWidth - 110);
      const availH = fullActive
        ? window.innerHeight
        : Math.max(320, window.innerHeight - 108);
      const k = Math.min(availW / 1280, availH / 720);
      setStageScale(Math.max(0.24, Math.min(1.5, k)));
    };

    updateScale();
    window.addEventListener('resize', updateScale);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageWrapperRef.current) {
      ro = new ResizeObserver(updateScale);
      ro.observe(stageWrapperRef.current);
    }
    return () => {
      window.removeEventListener('resize', updateScale);
      ro?.disconnect();
    };
  }, [isFullscreen, isPseudoFullscreen]);

  // Cài đặt riêng của Meme Beat + Điểm cao
  const [beatSettings, setBeatSettings] = useState<BeatSettings>(() =>
    loadBeatSettings()
  );
  const beatSettingsRef = useRef(beatSettings);
  beatSettingsRef.current = beatSettings;

  const [highScores, setHighScores] = useState<BeatHighScoresMap>(() =>
    loadBeatHighScores()
  );

  // =========================================================================
  // Trạng thái thiết kế TV Room / Theo màn / Tự do theo web mẫu
  // =========================================================================
  const [screenPhase, setScreenPhase] = useState<BeatScreenPhase>('TITLE');
  const screenPhaseRef = useRef(screenPhase);
  screenPhaseRef.current = screenPhase;

  const [selectTab, setSelectTab] = useState<'story' | 'free'>('story');
  const [storyStageIdx, setStoryStageIdx] = useState(0);
  const [freeBgIdx, setFreeBgIdx] = useState(0);
  const [freePlayerIdx, setFreePlayerIdx] = useState(0);
  const [freeMonsterIdx, setFreeMonsterIdx] = useState(0); // 0..MONSTERS.length-1, hoặc === MONSTERS.length là "KHÔNG CÓ"
  const [freeSongIdx, setFreeSongIdx] = useState(0);
  const [titleChannelIdx, setTitleChannelIdx] = useState(0);

  const [difficulty, setDifficulty] = useState<BeatDifficulty>(
    () => loadBeatSettings().defaultDifficulty || DEFAULT_BEAT_SETTINGS.defaultDifficulty
  );
  const [customChart, setCustomChart] = useState<BeatChart | null>(null);
  const [chartFileError, setChartFileError] = useState<string | null>(null);
  const [chartFileNotice, setChartFileNotice] = useState<string | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  // Danh sách bài nhạc (4 bài dựng sẵn + JSON tùy chỉnh nếu có)
  const songCatalog = useMemo(() => {
    const base = BUILTIN_SONGS.map((s) => ({
      id: s.id,
      title: s.title,
      bpm: s.bpm,
      durationSec: s.durationSec,
      isCustom: false,
    }));
    if (customChart) {
      base.push({
        id: customChart.id,
        title: `${customChart.title} (JSON)`,
        bpm: customChart.bpm,
        durationSec: Math.round(getChartDurationMs(customChart) / 1000),
        isCustom: true,
      });
    }
    return base;
  }, [customChart]);

  // Đồng bộ bài hát đang chọn theo Tab (THEO MÀN hoặc TỰ DO)
  const activeSongId = useMemo(() => {
    if (selectTab === 'story') {
      if (storyStageIdx >= BEAT_STAGES.length && customChart) {
        return customChart.id;
      }
      return (BEAT_STAGES[storyStageIdx] ?? BEAT_STAGES[0]).songId;
    }
    const entry = songCatalog[freeSongIdx] ?? songCatalog[0];
    return entry.id;
  }, [selectTab, storyStageIdx, freeSongIdx, songCatalog, customChart]);

  const activeChart: BeatChart = useMemo(() => {
    if (customChart && activeSongId === customChart.id) {
      return customChart;
    }
    const builtIn: BuiltInSongDef =
      BUILTIN_SONGS.find((s) => s.id === activeSongId) ?? BUILTIN_SONGS[0];
    return generateChart(builtIn, difficulty);
  }, [customChart, activeSongId, difficulty]);

  const activeChartRef = useRef(activeChart);
  activeChartRef.current = activeChart;

  // Trạng thái cảnh hiện tại (background + người chơi + đối thủ)
  const activeBaseScene: BeatSceneDescriptor & {
    osdCh: string;
    osdName: string;
    labelText: string;
  } = useMemo(() => {
    if (selectTab === 'free') {
      const bgDef = BEAT_BGS[freeBgIdx] ?? BEAT_BGS[0];
      const monsterIdx = freeMonsterIdx < BEAT_MONSTERS.length ? freeMonsterIdx : -1;
      const pName = (BEAT_PLAYERS[freePlayerIdx] ?? BEAT_PLAYERS[0]).name;
      const mName = monsterIdx >= 0 ? BEAT_MONSTERS[monsterIdx].name : '';
      return {
        bgIndex: freeBgIdx,
        monsterIndex: monsterIdx,
        players: [{ p: freePlayerIdx, x: BEAT_STAGE_POS.player.x }],
        osdCh: 'TỰ DO',
        osdName: bgDef.name,
        labelText: `${pName}${mName ? ` đấu ${mName}` : ''}`,
      };
    }

    const st = BEAT_STAGES[storyStageIdx] ?? BEAT_STAGES[0];
    const bgDef = BEAT_BGS[st.bg] ?? BEAT_BGS[0];
    const who = st.players
      .map((pl) => (BEAT_PLAYERS[pl.p] ?? BEAT_PLAYERS[0]).name)
      .join(' + ');
    const mName = st.monster >= 0 ? BEAT_MONSTERS[st.monster]?.name : '';
    return {
      bgIndex: st.bg,
      monsterIndex: st.monster,
      mFeet: st.mFeet,
      players: st.players,
      osdCh: `MÀN ${Math.min(storyStageIdx + 1, BEAT_STAGES.length)}`,
      osdName: bgDef.name,
      labelText: `${who}${mName ? ` đấu ${mName}` : ' · Màn đôi'}`,
    };
  }, [selectTab, storyStageIdx, freeBgIdx, freePlayerIdx, freeMonsterIdx]);

  // Chế độ thử / Camera / Audio / Kết quả / Hoạt cảnh TV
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

  // Hoạt cảnh Zoom TV, Full Scene, Ending & restartGif nonce
  const [tvZoomed, setTvZoomed] = useState(false);
  const [fullSceneOn, setFullSceneOn] = useState(false);
  const [mountTvScene, setMountTvScene] = useState(true);
  const [mountFullScene, setMountFullScene] = useState(false);
  const [endingSequence, setEndingSequence] = useState<EndingSequencePhase>('NONE');
  const endingSequenceRef = useRef<EndingSequencePhase>('NONE');
  endingSequenceRef.current = endingSequence;
  const [endingType, setEndingType] = useState<'none' | 'win' | 'lose'>('none');
  const [endingTvActive, setEndingTvActive] = useState(false);
  const [boomActive, setBoomActive] = useState(false);
  const [boomNonce, setBoomNonce] = useState(0);
  const [dieNonce, setDieNonce] = useState(0);

  // Pose Check Info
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
    nextNoteImageKey: null,
    fps: 60,
    droppedPct: 0,
    driftMs: 0,
    estPoseLatencyMs: 0,
    meanHitOffsetMs: null,
  });

  const [debugSnap, setDebugSnap] = useState<PoseEngineSnapshot | null>(null);
  const healthIcons = useMemo(() => getHealthIconDataUrls(theme), [theme]);

  // Bounce nhẹ cho nhân vật trên sân khấu (cập nhật <= 12Hz cùng HUD)
  const [stageBounce, setStageBounce] = useState({ player: false, bot: false });

  // Refs gameplay rAF & AudioClock
  const audioClockRef = useRef<AudioClock | null>(null);
  if (!audioClockRef.current) {
    audioClockRef.current = new AudioClock();
  }
  const cameraRetainedRef = useRef(false);
  const engineConfiguredForBeatRef = useRef(false);
  const latestSnapRef = useRef<PoseEngineSnapshot | null>(null);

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

  const playerBounceUntilRef = useRef(0);
  const botBounceRef = useRef(false);
  const receptorFlashUntilRef = useRef<Record<number, number>>({});
  const receptorPressedUntilRef = useRef<Record<number, number>>({});
  const lastBeatIndexRef = useRef(-1);
  const stageTimersRef = useRef<number[]>([]);
  const shakeTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const staticRafRef = useRef<number | null>(null);

  // Ảnh meme cho từng nốt Beat (Map song song theo chỉ số nốt + cache ImageBitmap đã thu đúng kích thước)
  const noteImageKeysRef = useRef<Map<number, string>>(new Map());
  const noteBitmapsRef = useRef<Map<string, ImageBitmap>>(new Map());
  const bitmapGenRef = useRef(0);
  const bitmapRebuildTimerRef = useRef<number | null>(null);
  const lastBitmapTargetPxRef = useRef(0);
  const sessionPreparedRef = useRef(false);
  const songRunNonceRef = useRef(0);

  const clearStageTimers = useCallback(() => {
    for (const id of stageTimersRef.current) {
      window.clearTimeout(id);
    }
    stageTimersRef.current = [];
  }, []);

  const scheduleStageTimer = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      stageTimersRef.current = stageTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    stageTimersRef.current.push(id);
    return id;
  }, []);

  // Sync mute & settings
  useEffect(() => {
    chiptune.setMuted(muted);
    beatMusic.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    chiptune.setVolume(beatSettings.volume);
    beatMusic.setVolume(beatSettings.volume);
    audioClockRef.current?.setAudioOffsetMs(beatSettings.audioOffsetMs);
  }, [beatSettings.volume, beatSettings.audioOffsetMs]);

  useEffect(() => {
    onActivePlayChange?.(screenPhase === 'PLAYING');
    onMediaActiveChange?.(
      screenPhase === 'PLAYING' || screenPhase === 'POSE_CHECK'
    );
  }, [screenPhase, onActivePlayChange, onMediaActiveChange]);

  const updateBeatSettings = useCallback((patch: Partial<BeatSettings>) => {
    setBeatSettings((prev) => {
      const next = { ...prev, ...patch };
      saveBeatSettings(next);
      return next;
    });
  }, []);

  // =========================================================================
  // Màn hình chờ (TITLE): TV tự chuyển kênh qua 8 background kèm nhiễu sóng CRT
  // =========================================================================
  const flashStatic = useCallback((ms: number, onMidpoint: () => void) => {
    const canvas = staticCanvasRef.current;
    if (!canvas || reducedMotionRef.current) {
      onMidpoint();
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onMidpoint();
      return;
    }

    canvas.style.opacity = '1';
    const t0 = performance.now();
    let switched = false;

    const drawStatic = (now: number) => {
      if (screenPhaseRef.current !== 'TITLE') {
        canvas.style.opacity = '0';
        return;
      }
      const w = canvas.width;
      const h = canvas.height;
      const img = ctx.createImageData(w, h);
      const bar = Math.floor((now - t0) / 6) % h;
      for (let i = 0; i < img.data.length; i += 4) {
        const y = Math.floor(i / 4 / w);
        let v = 30 + Math.random() * 200;
        if (Math.abs(y - bar) < 6) v *= 0.55;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);

      if (!switched && now - t0 > ms / 2) {
        switched = true;
        onMidpoint();
      }
      if (now - t0 < ms) {
        staticRafRef.current = requestAnimationFrame(drawStatic);
      } else {
        canvas.style.opacity = '0';
        staticRafRef.current = null;
      }
    };

    if (staticRafRef.current !== null) {
      cancelAnimationFrame(staticRafRef.current);
    }
    staticRafRef.current = requestAnimationFrame(drawStatic);
  }, []);

  useEffect(() => {
    if (screenPhase !== 'TITLE') {
      if (staticRafRef.current !== null) {
        cancelAnimationFrame(staticRafRef.current);
        staticRafRef.current = null;
      }
      if (staticCanvasRef.current) {
        staticCanvasRef.current.style.opacity = '0';
      }
      return;
    }

    const intervalId = window.setInterval(() => {
      if (screenPhaseRef.current !== 'TITLE') return;
      flashStatic(450, () => {
        setTitleChannelIdx((prev) => (prev + 1) % BEAT_BGS.length);
      });
    }, 2500);

    return () => {
      window.clearInterval(intervalId);
      if (staticRafRef.current !== null) {
        cancelAnimationFrame(staticRafRef.current);
        staticRafRef.current = null;
      }
    };
  }, [screenPhase, flashStatic]);

  // =========================================================================
  // Quản lý Pose Engine & Camera dùng chung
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
        ? Math.max(
            0.3,
            Math.round((baseThreshold + BEAT_CONFIG.EASY_THRESHOLD_OFFSET) * 100) / 100
          )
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
          : 'Không tìm thấy camera — đã tự bật Chế độ thử (phím 1–5 + Space).';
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

  const needsLiveCamera =
    !testMode &&
    (screenPhase === 'POSE_CHECK' ||
      (screenPhase === 'PLAYING' && endingSequence === 'NONE'));

  useEffect(() => {
    if (needsLiveCamera) {
      void activateBeatPoseDetection();
    } else {
      releaseBeatCameraAndRestoreEngine();
    }
  }, [needsLiveCamera, activateBeatPoseDetection, releaseBeatCameraAndRestoreEngine]);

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
  }, [
    needsLiveCamera,
    screenPhase,
    fullSceneOn,
    modelState.settings.showSkeleton,
    cameraReady,
  ]);

  // =========================================================================
  // Popup GPU & Rung màn hình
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
  // Logic kiểm tra pose & chấm trì hoãn 120ms/150ms
  // =========================================================================
  const isPoseValidInSlot = (slot: PoseSampleSlot, pose: PoseId): boolean => {
    if (slot.stable === pose) return true;
    if (slot.bestId === pose && slot.scores[pose] >= slot.threshold) return true;
    return false;
  };

  const hasValidPoseForTap = useCallback(
    (tapPerfTs: number, deadlinePerfTs: number, pose: PoseId): boolean => {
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

        if (slot.frameT >= minT && slot.frameT <= deadlinePerfTs) {
          if (isPoseValidInSlot(slot, pose)) {
            return true;
          }
        }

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
    },
    []
  );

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
        playerBounceUntilRef.current = nowPerf + Math.min(260, beatMs * 0.55);
        receptorFlashUntilRef.current[note.pose] = nowPerf + 140;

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
            '#ffd86a'
          );
        } else if (judgment === 'good') {
          triggerPopup(
            'GOOD',
            `${deltaMs >= 0 ? `+${Math.round(deltaMs)}` : Math.round(deltaMs)}ms`,
            '#5aff8c'
          );
        } else {
          triggerPopup(
            deltaMs < 0 ? 'EARLY' : 'LATE',
            `${deltaMs >= 0 ? `+${Math.round(deltaMs)}` : Math.round(deltaMs)}ms`,
            '#ffb86c'
          );
        }
      } else if (judgment === 'wrong') {
        chiptune.playMissOrWrong(true);
        triggerShake();
        const seenPose = testModeRef.current
          ? testPoseRef.current
          : (latestSnapRef.current?.stable ?? latestSnapRef.current?.bestId ?? null);
        const seenMeme = seenPose && seenPose !== note.pose ? getMemeByPose(seenPose) : null;
        triggerPopup(
          'WRONG MEME!',
          seenMeme ? `Thấy: ${seenMeme.label}` : 'Chưa đúng pose!',
          '#ff5a6a',
          seenMeme?.image
        );
      } else {
        note.missed = true;
        chiptune.playMissOrWrong(false);
        triggerPopup('MISS', meme.label, '#94a3b8');
      }
    },
    [triggerPopup, triggerShake]
  );

  // Subscribe poseEngine trong POSE_CHECK & PLAYING
  useEffect(() => {
    if (
      testMode ||
      (screenPhase !== 'POSE_CHECK' &&
        !(screenPhase === 'PLAYING' && endingSequence === 'NONE'))
    ) {
      return;
    }

    let lastUiPush = 0;
    const unsub = poseEngine.subscribe((snap) => {
      latestSnapRef.current = snap;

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

      if (screenPhaseRef.current === 'PLAYING' && subPhaseRef.current === 'ACTIVE') {
        const nowPerf = performance.now();
        const notes = runtimeNotesRef.current;
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (n.judged || !n.pending || !n.pendingData) continue;
          if (
            hasValidPoseForTap(n.pendingData.tapPerfTs, n.pendingData.deadlinePerfTs, n.pose)
          ) {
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
        if (screenPhaseRef.current === 'POSE_CHECK' && snap.stable) {
          const pId = snap.stable;
          setTestedPosesSet((prev) => (prev[pId] ? prev : { ...prev, [pId]: true }));
        }
      }
    });

    return unsub;
  }, [
    testMode,
    screenPhase,
    endingSequence,
    debugMode,
    hasValidPoseForTap,
    applyConfirmedJudgment,
  ]);

  // =========================================================================
  // Kết thúc bài -> Hoạt cảnh Thắng / Thua -> Zoom out TV -> RESULTS
  // =========================================================================
  const jumpToResultsImmediate = useCallback(() => {
    clearStageTimers();
    setBoomActive(false);
    setFullSceneOn(false);
    setMountFullScene(false);
    setMountTvScene(false);
    setTvZoomed(false);
    setEndingSequence('NONE');
    setEndingTvActive(endingType !== 'none');
    setScreenPhase('RESULTS');
  }, [clearStageTimers, endingType]);

  const finishRun = useCallback(
    (cleared: boolean) => {
      songRunNonceRef.current += 1;
      beatMusic.stop();
      audioClockRef.current?.stop();
      clearStageTimers();
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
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

      const fast = reducedMotionRef.current;

      const zoomOutToTvEnding = (type: 'win' | 'lose') => {
        setEndingSequence('ZOOM_OUT');
        setEndingType(type);
        setFullSceneOn(false);
        scheduleStageTimer(fast ? 80 : 450, () => {
          setMountFullScene(false);
          setTvZoomed(false);
        });
        scheduleStageTimer(fast ? 150 : 1750, () => {
          setMountTvScene(false);
          setEndingTvActive(true);
        });
        scheduleStageTimer(fast ? 260 : 2300, () => {
          setEndingSequence('NONE');
          setScreenPhase('RESULTS');
        });
      };

      if (cleared) {
        subPhaseRef.current = 'ENDING';
        setEndingType('win');
        setDieNonce((n) => n + 1);
        setEndingSequence('WIN_STAGE');
        scheduleStageTimer(fast ? 400 : 2400, () => {
          zoomOutToTvEnding('win');
        });
      } else {
        subPhaseRef.current = 'GAMEOVER';
        setEndingType('lose');
        setBoomNonce((n) => n + 1);
        setBoomActive(true);
        setEndingSequence('LOSE_BOOM');
        scheduleStageTimer(fast ? 500 : 3800, () => {
          setBoomActive(false);
          setEndingSequence('LOSE_PANEL');
          scheduleStageTimer(fast ? 200 : 550, () => {
            zoomOutToTvEnding('lose');
          });
        });
      }
    },
    [clearStageTimers, highScores, scheduleStageTimer]
  );

  // =========================================================================
  // Bắt đầu chơi: Zoom vào TV -> Fade #full -> 3-2-1-GO!
  // =========================================================================
  const startSongRun = useCallback(async () => {
    songRunNonceRef.current += 1;
    const runNonce = songRunNonceRef.current;
    beatMusic.stop();
    clearStageTimers();
    const { ctx, blocked } = await unlockSharedAudioContext();
    setAudioBlocked(blocked);
    if (!ctx) return;

    const chart = activeChartRef.current;
    const preloadedTrackPromise = beatMusic.hasTrack(chart.id)
      ? beatMusic.preload(ctx, chart.id)
      : null;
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

    // Gán ảnh meme ngẫu nhiên cho từng nốt (độc lập RNG game, lưu trong Map song song theo chỉ số nốt)
    const nextNoteKeys = new Map<number, string>();
    if (MEME_IMAGE_CONFIG.ENABLED_BEAT) {
      if (!sessionPreparedRef.current) {
        sessionPreparedRef.current = true;
        void prepareSession([1, 2, 3, 4, 5]);
      }
      const lastKeyByPose: Partial<Record<PoseId, string>> = {};
      for (let idx = 0; idx < builtNotes.length; idx++) {
        const pid = builtNotes[idx].pose;
        const picked = pickImage(pid, { excludeKey: lastKeyByPose[pid] ?? null });
        if (picked) {
          nextNoteKeys.set(idx, picked.key);
          lastKeyByPose[pid] = picked.key;
        }
      }
    }
    noteImageKeysRef.current = nextNoteKeys;

    scoreRef.current = 0;
    comboRef.current = 0;
    maxComboRef.current = 0;
    healthRef.current = BEAT_CONFIG.HEALTH_START;
    countsRef.current = { sick: 0, good: 0, bad: 0, miss: 0, wrong: 0 };
    accSumRef.current = 0;
    judgedCountRef.current = 0;
    hitOffsetSumRef.current = 0;
    hitOffsetCountRef.current = 0;
    playerBounceUntilRef.current = 0;
    botBounceRef.current = false;
    receptorFlashUntilRef.current = {};
    receptorPressedUntilRef.current = {};
    lastBeatIndexRef.current = -1;
    subPhaseRef.current = 'ZOOMING';
    for (const p of particlesRef.current) p.active = false;

    setResultSummary(null);
    setEndingSequence('NONE');
    setEndingType('none');
    setEndingTvActive(false);
    setBoomActive(false);
    setSettingsModalOpen(false);
    setMountTvScene(true);
    setMountFullScene(false);
    setFullSceneOn(false);

    setHud({
      subPhase: 'ZOOMING',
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
      nextNoteImageKey: builtNotes[0] ? (nextNoteKeys.get(0) ?? null) : null,
      fps: 60,
      droppedPct: 0,
      driftMs: 0,
      estPoseLatencyMs: 0,
      meanHitOffsetMs: null,
    });

    setScreenPhase('PLAYING');

    // Cho trình duyệt sơn 1 khung trước khi kích hoạt zoom CSS để transition mượt
    const zoomDur = reducedMotionRef.current ? 40 : 1200;
    scheduleStageTimer(30, () => {
      setTvZoomed(true);
    });

    scheduleStageTimer(Math.max(40, zoomDur - 120), () => {
      setMountFullScene(true);
    });

    scheduleStageTimer(zoomDur, () => {
      void (async () => {
        const trackBuf = preloadedTrackPromise ? await preloadedTrackPromise : null;
        if (screenPhaseRef.current !== 'PLAYING' || songRunNonceRef.current !== runNonce) {
          return;
        }
        setFullSceneOn(true);
        subPhaseRef.current = 'COUNTDOWN';
        setHud((prev) => ({ ...prev, subPhase: 'COUNTDOWN' }));

        const useRealTrack = Boolean(trackBuf);
        chiptune.setMuted(muted);
        beatMusic.setMuted(muted);
        chiptune.setVolume(beatSettingsRef.current.volume);
        beatMusic.setVolume(beatSettingsRef.current.volume);
        chiptune.prepareSong(
          ctx,
          chart,
          totalMs,
          -BEAT_CONFIG.COUNTDOWN_BEATS,
          !useRealTrack
        );

        const clock = audioClockRef.current!;
        clock.setAudioOffsetMs(beatSettingsRef.current.audioOffsetMs);
        const msPerBeat = 60000 / chart.bpm;
        const startCtxSec = clock.start(ctx, 0.25, -BEAT_CONFIG.COUNTDOWN_BEATS * msPerBeat, () => {
          chiptune.scheduleLookahead(clock, 150);
        });
        if (useRealTrack && trackBuf) {
          beatMusic.startSynced(ctx, chart.id, startCtxSec, trackBuf);
        }

        // Sau khi #full fade in xong (450ms), gỡ #tvScene khỏi DOM để không giữ trùng GIF
        scheduleStageTimer(480, () => {
          if (screenPhaseRef.current === 'PLAYING' && endingSequenceRef.current === 'NONE') {
            setMountTvScene(false);
          }
        });
      })();
    });
  }, [clearStageTimers, muted, scheduleStageTimer]);

  // Kích hoạt phím Space / chạm đường nhịp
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

      const visualLanePose =
        bestNote?.pose ??
        (testModeRef.current
          ? testPoseRef.current
          : latestSnapRef.current?.stable ?? chart.lanes[0]);
      receptorPressedUntilRef.current[visualLanePose] = nowPerf + 100;

      if (!bestNote) {
        chiptune.playEmptyTap();
        return;
      }

      const quality: 'sick' | 'good' | 'bad' =
        bestAbsDiff <= sickWin ? 'sick' : bestAbsDiff <= goodWin ? 'good' : 'bad';

      receptorFlashUntilRef.current[bestNote.pose] = nowPerf + 110;

      const deadlinePerfTs = eventPerfTs + BEAT_CONFIG.POSE_CONFIRM_MS;
      if (hasValidPoseForTap(eventPerfTs, deadlinePerfTs, bestNote.pose)) {
        applyConfirmedJudgment(bestNote, quality, bestSignedDiff, nowPerf);
      } else {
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

  const pauseGame = useCallback(async () => {
    if (screenPhaseRef.current !== 'PLAYING') return;
    if (
      subPhaseRef.current === 'PAUSED' ||
      subPhaseRef.current === 'ZOOMING' ||
      subPhaseRef.current === 'ENDING' ||
      subPhaseRef.current === 'GAMEOVER'
    ) {
      return;
    }
    clearStageTimers();
    subPhaseRef.current = 'PAUSED';
    setHud((prev) => ({ ...prev, subPhase: 'PAUSED' }));
    beatMusic.stop();
    await audioClockRef.current?.pause();
  }, [clearStageTimers]);

  const resumeGame = useCallback(async () => {
    if (screenPhaseRef.current !== 'PLAYING' || subPhaseRef.current !== 'PAUSED') return;
    const { blocked } = await unlockSharedAudioContext();
    setAudioBlocked(blocked);

    subPhaseRef.current = 'RESUME_COUNTDOWN';
    setHud((prev) => ({ ...prev, subPhase: 'RESUME_COUNTDOWN', countdownText: '3' }));

    const stepMs = 460;
    chiptune.playMetronomeTick(undefined, false);
    scheduleStageTimer(stepMs, () => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      setHud((prev) => ({ ...prev, countdownText: '2' }));
      chiptune.playMetronomeTick(undefined, false);
    });

    scheduleStageTimer(stepMs * 2, () => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      setHud((prev) => ({ ...prev, countdownText: '1' }));
      chiptune.playMetronomeTick(undefined, true);
    });

    scheduleStageTimer(stepMs * 3, async () => {
      if (subPhaseRef.current !== 'RESUME_COUNTDOWN') return;
      const clock = audioClockRef.current;
      if (clock) {
        await clock.resume(0, () => chiptune.scheduleLookahead(clock, 150));
        const resumeCtx = clock.getContext();
        const chartId = activeChartRef.current.id;
        if (resumeCtx && beatMusic.hasTrack(chartId)) {
          beatMusic.startSynced(resumeCtx, chartId, clock.getStartContextTime());
        }
      }
      subPhaseRef.current = 'ACTIVE';
      setHud((prev) => ({ ...prev, subPhase: 'ACTIVE', countdownText: '' }));
    });
  }, [scheduleStageTimer]);

  // Vòng lặp rAF 60fps khi đang chơi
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

      if (subPhaseRef.current === 'ZOOMING' || subPhaseRef.current === 'ENDING' || subPhaseRef.current === 'GAMEOVER') {
        rafIdRef.current = requestAnimationFrame(loop);
        return;
      }

      const clock = audioClockRef.current!;
      const chart = activeChartRef.current;
      const songTimeMs =
        subPhaseRef.current === 'PAUSED' || subPhaseRef.current === 'RESUME_COUNTDOWN'
          ? clock.songTimeAt(now)
          : clock.updateFrame(now);

      let countdownText = '';
      if (subPhaseRef.current === 'COUNTDOWN') {
        if (songTimeMs >= 0) {
          subPhaseRef.current = 'ACTIVE';
        } else {
          const beatsLeft = Math.ceil(-songTimeMs / (60000 / chart.bpm));
          countdownText =
            beatsLeft >= 4 ? '3' : beatsLeft === 3 ? '2' : beatsLeft === 2 ? '1' : 'GO!';
        }
      }

      const scale = BEAT_CONFIG.TIMING_SCALE[chart.difficulty];
      const badWin = BEAT_CONFIG.BAD_MS * scale;
      const notes = runtimeNotesRef.current;

      if (subPhaseRef.current === 'ACTIVE') {
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (n.judged) continue;

          if (n.pending && n.pendingData) {
            if (
              hasValidPoseForTap(n.pendingData.tapPerfTs, n.pendingData.deadlinePerfTs, n.pose)
            ) {
              applyConfirmedJudgment(n, n.pendingData.quality, n.pendingData.deltaMs, now);
            } else if (now >= n.pendingData.deadlinePerfTs) {
              applyConfirmedJudgment(n, 'wrong', n.pendingData.deltaMs, now);
            }
          } else if (songTimeMs - n.timeMs > badWin) {
            applyConfirmedJudgment(n, 'miss', songTimeMs - n.timeMs, now);
          }
        }

        if (healthRef.current <= 0) {
          finishedTriggered = true;
          subPhaseRef.current = 'GAMEOVER';
          chiptune.playTapeStop();
          finishRun(false);
          return;
        }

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

      const beatMs = 60000 / Math.max(40, chart.bpm);
      const beatIdx = Math.floor(songTimeMs / beatMs);
      if (beatIdx !== lastBeatIndexRef.current) {
        lastBeatIndexRef.current = beatIdx;
        botBounceRef.current = Math.abs(beatIdx) % 2 === 0;
      }

      stepBeatParticles(particlesRef.current, dtMs / 1000);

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

      const trackCanvas = trackCanvasRef.current;
      if (trackCanvas) {
        const tctx = trackCanvas.getContext('2d', { alpha: true });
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
            transparentBg: true,
            noteImageKeys: noteImageKeysRef.current,
            noteBitmaps: noteBitmapsRef.current,
          });
        }
      }

      if (now - lastHudCommit >= 85) {
        lastHudCommit = now;

        let nextPose: PoseId | null = null;
        let nextEta: number | null = null;
        let nextImageKey: string | null = null;
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (!n.judged && !n.pending && n.timeMs >= songTimeMs - badWin) {
            nextPose = n.pose;
            nextEta = Math.max(0, Math.round(n.timeMs - songTimeMs));
            nextImageKey = MEME_IMAGE_CONFIG.ENABLED_BEAT
              ? (noteImageKeysRef.current.get(n.id) ?? null)
              : null;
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
          nextNoteImageKey: nextImageKey,
          fps: measuredFps,
          droppedPct: measuredDroppedPct,
          driftMs: clock.getClockDriftMs(),
          estPoseLatencyMs: estLatency,
          meanHitOffsetMs:
            hitOffsetCountRef.current > 0
              ? Math.round(hitOffsetSumRef.current / hitOffsetCountRef.current)
              : null,
        }));

        const pBounce = now < playerBounceUntilRef.current;
        const bBounce = botBounceRef.current;
        setStageBounce((prev) =>
          prev.player === pBounce && prev.bot === bBounce
            ? prev
            : { player: pBounce, bot: bBounce }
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
      beatMusic.stop();
      audioClockRef.current?.stop();
    };
  }, [screenPhase, hasValidPoseForTap, applyConfirmedJudgment, finishRun]);

  // Auto-pause khi ẩn tab / mất focus
  useEffect(() => {
    if (screenPhase !== 'PLAYING') return;
    const onVisibility = () => {
      if (document.hidden) void pauseGame();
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

  // Phím tắt toàn cục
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

      if (e.code === 'Escape' && settingsModalOpen) {
        e.preventDefault();
        setSettingsModalOpen(false);
        return;
      }

      if (
        e.code === 'KeyF' &&
        !e.repeat &&
        (screenPhaseRef.current === 'SELECT' ||
          screenPhaseRef.current === 'POSE_CHECK' ||
          screenPhaseRef.current === 'PLAYING')
      ) {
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
  }, [
    shortcutsDisabled,
    settingsModalOpen,
    toggleFullscreen,
    pauseGame,
    resumeGame,
    handleBeatTap,
  ]);

  // Cleanup khi unmount
  const closeNoteBitmaps = useCallback(() => {
    bitmapGenRef.current += 1;
    if (bitmapRebuildTimerRef.current !== null) {
      window.clearTimeout(bitmapRebuildTimerRef.current);
      bitmapRebuildTimerRef.current = null;
    }
    for (const bmp of noteBitmapsRef.current.values()) {
      try {
        bmp.close();
      } catch {
        // ignore close errors
      }
    }
    noteBitmapsRef.current.clear();
    lastBitmapTargetPxRef.current = 0;
  }, []);

  const rebuildNoteBitmaps = useCallback(async () => {
    if (!MEME_IMAGE_CONFIG.ENABLED_BEAT || screenPhaseRef.current === 'TITLE') {
      return;
    }

    const internalW = BEAT_CONFIG.TRACK_LOGICAL_WIDTH * BEAT_CONFIG.CANVAS_SCALE;
    const internalH = BEAT_CONFIG.TRACK_LOGICAL_HEIGHT * BEAT_CONFIG.CANVAS_SCALE;
    const { tileSize } = getTrackGeometry(
      activeChartRef.current.lanes.length,
      beatSettingsRef.current.scrollDir,
      internalW,
      internalH
    );
    const innerInternal = getBeatNoteInnerSize(tileSize);
    const dpr =
      typeof window !== 'undefined' ? Math.min(3, window.devicePixelRatio || 1) : 1;
    const displayPx = Math.round(
      innerInternal * (364 / internalW) * stageScale * dpr
    );
    const targetBoxPx = Math.min(256, Math.max(innerInternal, displayPx));

    const entries = getSessionEntries([1, 2, 3, 4, 5]);
    if (entries.length === 0) return;

    if (
      lastBitmapTargetPxRef.current === targetBoxPx &&
      noteBitmapsRef.current.size >= entries.length
    ) {
      return;
    }

    const gen = ++bitmapGenRef.current;
    const built = await Promise.all(
      entries.map(async (entry) => ({
        key: entry.key,
        bitmap: await buildNoteImageBitmap(entry, targetBoxPx, MEME_IMAGE_CONFIG.NOTE_FIT),
      }))
    );

    if (gen !== bitmapGenRef.current) {
      for (const item of built) {
        if (item.bitmap) {
          try {
            item.bitmap.close();
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    const nextMap = new Map<string, ImageBitmap>();
    for (const item of built) {
      if (item.bitmap) {
        nextMap.set(item.key, item.bitmap);
      }
    }

    const prevMap = noteBitmapsRef.current;
    noteBitmapsRef.current = nextMap;
    lastBitmapTargetPxRef.current = targetBoxPx;

    for (const oldBmp of prevMap.values()) {
      try {
        oldBmp.close();
      } catch {
        // ignore
      }
    }
  }, [stageScale]);

  // Nạp trước pool ảnh meme ở màn SELECT / POSE_CHECK / đếm nhịp để không trễ khi bắt đầu nhạc
  useEffect(() => {
    if (!MEME_IMAGE_CONFIG.ENABLED_BEAT) return;
    if (screenPhase === 'TITLE') {
      closeNoteBitmaps();
      return;
    }

    let cancelled = false;
    const ensurePreparedAndBuilt = async () => {
      if (!sessionPreparedRef.current) {
        sessionPreparedRef.current = true;
        await prepareSession([1, 2, 3, 4, 5]);
      }
      if (!cancelled && screenPhaseRef.current !== 'TITLE') {
        await rebuildNoteBitmaps();
      }
    };

    void ensurePreparedAndBuilt();
    return () => {
      cancelled = true;
    };
  }, [screenPhase, closeNoteBitmaps, rebuildNoteBitmaps]);

  // Dựng lại bitmap (debounce) khi đổi kích thước canvas / fullscreen / số làn
  useEffect(() => {
    if (!MEME_IMAGE_CONFIG.ENABLED_BEAT || screenPhase === 'TITLE') return;
    if (bitmapRebuildTimerRef.current !== null) {
      window.clearTimeout(bitmapRebuildTimerRef.current);
    }
    bitmapRebuildTimerRef.current = window.setTimeout(() => {
      bitmapRebuildTimerRef.current = null;
      void rebuildNoteBitmaps();
    }, 160);

    return () => {
      if (bitmapRebuildTimerRef.current !== null) {
        window.clearTimeout(bitmapRebuildTimerRef.current);
        bitmapRebuildTimerRef.current = null;
      }
    };
  }, [
    stageScale,
    isFullscreen,
    isPseudoFullscreen,
    activeChart.lanes.length,
    screenPhase,
    rebuildNoteBitmaps,
  ]);

  useEffect(() => {
    return () => {
      clearStageTimers();
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      if (staticRafRef.current !== null) cancelAnimationFrame(staticRafRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      songRunNonceRef.current += 1;
      beatMusic.stop();
      audioClockRef.current?.stop();
      releaseBeatCameraAndRestoreEngine();
      closeNoteBitmaps();
      releaseMemeImages();
      sessionPreparedRef.current = false;
      revokeAllBeatAssetUrls();
      onActivePlayChange?.(false);
      onMediaActiveChange?.(false);
    };
  }, [
    clearStageTimers,
    closeNoteBitmaps,
    releaseBeatCameraAndRestoreEngine,
    onActivePlayChange,
    onMediaActiveChange,
  ]);

  const handleBackToSelect = useCallback(() => {
    songRunNonceRef.current += 1;
    clearStageTimers();
    beatMusic.stop();
    audioClockRef.current?.stop();
    setBoomActive(false);
    setEndingSequence('NONE');
    setEndingType('none');
    setEndingTvActive(false);
    setFullSceneOn(false);
    setMountFullScene(false);
    setMountTvScene(true);
    setTvZoomed(false);
    setScreenPhase('SELECT');
  }, [clearStageTimers]);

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
      setDifficulty(res.chart.difficulty);
      setSelectTab('free');
      setFreeSongIdx(BUILTIN_SONGS.length); // Chọn bài custom vừa nạp
      setChartFileNotice(
        res.adjustedCount > 0 || res.removedCount > 0
          ? `Đã nạp "${res.chart.title}" (${res.chart.notes.length} nốt; chuẩn hóa ${res.adjustedCount}, bỏ ${res.removedCount}).`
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

  // Scene đang hiển thị trên TV / Fullscreen
  const tvSceneDescriptor: BeatSceneDescriptor = useMemo(() => {
    if (screenPhase === 'TITLE') {
      return {
        bgIndex: titleChannelIdx,
        monsterIndex: -1,
        players: [],
      };
    }
    return activeBaseScene;
  }, [screenPhase, titleChannelIdx, activeBaseScene]);

  const fullSceneDescriptor: BeatSceneDescriptor = useMemo(() => {
    if (endingSequence === 'LOSE_PANEL') {
      return {
        bgIndex: activeBaseScene.bgIndex,
        monsterIndex: -1,
        players: [],
        loser: true,
      };
    }
    if (endingSequence === 'WIN_STAGE') {
      return {
        ...activeBaseScene,
        mState: 'die',
        win: true,
      };
    }
    return activeBaseScene;
  }, [activeBaseScene, endingSequence]);

  const osdCh =
    screenPhase === 'TITLE' ? `CH ${titleChannelIdx + 1}` : activeBaseScene.osdCh;
  const osdName =
    screenPhase === 'TITLE'
      ? (BEAT_BGS[titleChannelIdx]?.name ?? 'TV')
      : activeBaseScene.osdName;

  // =========================================================================
  // RENDER: MÀN KIỂM TRA POSE (khi bấm từ Settings hoặc nút Kiểm tra Pose)
  // =========================================================================
  if (screenPhase === 'POSE_CHECK') {
    const activePoseSeen = testMode ? testPose : poseCheckInfo.pose;
    const seenMeme = getMemeByPose(activePoseSeen);
    const seenPct = testMode ? 100 : poseCheckInfo.pct;

    return (
      <section
        ref={containerRef}
        className={[
          'max-w-5xl mx-auto px-4 py-5 flex flex-col gap-4',
          isPseudoFullscreen ? 'fixed inset-0 z-50 bg-[var(--bg-canvas)] overflow-y-auto' : '',
        ].join(' ')}
      >
        <div className="theme-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-body font-extrabold text-xl sm:text-2xl text-[var(--gold)]">
              KIỂM TRA POSE · {activeChart.title}
            </h1>
            <p className="font-body text-xs sm:text-sm text-[var(--muted)]">
              Thử biểu cảm và động tác tay trước khi vào trận ({DIFF_LABELS[activeChart.difficulty]} · {activeChart.bpm} BPM).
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
              ◀ QUAY LẠI
            </PixelButton>
          </div>
        </div>

        {isLowPerfFallback && (
          <div className="theme-subpanel p-3 border-[var(--coral)] flex items-start gap-2.5 text-xs font-body">
            <PixelWarningIcon size={18} className="mt-0.5" />
            <span className="text-[var(--muted)]">
              <strong className="text-[var(--coral)]">
                Nhận diện đang chạy {poseCheckInfo.delegate === 'CPU' ? 'CPU' : 'luồng chính'}:
              </strong>{' '}
              nên đóng bớt ứng dụng nặng hoặc chọn Chế độ thử (phím 1–5 + Space).
            </span>
          </div>
        )}

        {cameraErrorText && (
          <div className="theme-subpanel p-3 border-[var(--coral)] flex items-center gap-2 text-xs text-[var(--coral)] font-body font-semibold">
            <PixelWarningIcon size={16} />
            <span>{cameraErrorText}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5 theme-panel p-4 flex flex-col gap-3">
            <div className="relative w-full aspect-[4/3] overflow-hidden rounded-[var(--radius-sm)] border-[3px] border-[var(--gold)] bg-[var(--scrim)] shadow-[var(--shadow-hard-sm)]">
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
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--scrim)]/85 text-center p-3 gap-1.5">
                      <span className="font-body font-extrabold text-sm text-[var(--sky)]">
                        {modelState.isLoading ? 'Đang nạp model nhận diện...' : 'Đang bật camera...'}
                      </span>
                      <span className="font-body text-xs text-[var(--muted)]">
                        Hoặc bấm nút Chơi thử không camera bên dưới.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-[var(--scrim)]">
                  <span className="font-body font-extrabold text-xs tracking-[0.05em] text-[var(--gold)]">
                    CHẾ ĐỘ THỬ (PHÍM 1–5)
                  </span>
                  {seenMeme && (
                    <img
                      src={seenMeme.image}
                      alt={seenMeme.label}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 pixelated"
                    />
                  )}
                  <span className="font-body text-xs text-[var(--muted)]">
                    Bấm phím 1–5 hoặc chạm thẻ pose bên cạnh.
                  </span>
                </div>
              )}
            </div>

            <div
              className={[
                'px-3 py-2 rounded-[var(--radius-sm)] border-2 text-xs font-body font-bold flex items-center justify-between gap-2',
                seenMeme
                  ? 'bg-[var(--green)]/15 border-[var(--green)] text-[var(--green)]'
                  : 'bg-[var(--bg)] border-[var(--ink)] text-[var(--muted)]',
              ].join(' ')}
            >
              <span className="truncate">
                ĐANG THẤY: {seenMeme ? `${seenMeme.label} (${seenPct}%)` : 'Chưa khớp pose'}
              </span>
              {seenMeme && (
                <img
                  src={seenMeme.image}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 pixelated shrink-0"
                />
              )}
            </div>

            <PixelButton
              variant="outline"
              size="sm"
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

          <div className="md:col-span-7 theme-panel p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-body font-extrabold text-sm sm:text-base text-[var(--text)]">
                5 POSE CỦA BỘ NHẬN DIỆN
              </h2>
              <span className="font-body text-xs text-[var(--muted)]">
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
                      'text-left p-2.5 flex items-center gap-3 rounded-[var(--radius-sm)] border-2 transition-colors min-h-[60px] pixel-focus focus-visible:outline-none',
                      testMode ? 'cursor-pointer' : 'cursor-default',
                      isSeeing ? 'bg-[var(--panel-2)]' : 'bg-[var(--bg)]',
                      !inSong ? 'opacity-65' : '',
                    ].join(' ')}
                    style={{
                      borderColor: isSeeing ? accent.border : 'var(--ink)',
                    }}
                  >
                    <img
                      src={m.image}
                      alt={m.label}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 pixelated shrink-0"
                    />
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-numeric text-xs text-[var(--sky)]">
                          POSE {m.poseId}
                        </span>
                        {inSong ? (
                          <span className="font-body font-extrabold text-xs text-[var(--gold)] tracking-[0.04em]">
                            {wasTested ? 'OK' : 'CÓ TRONG BÀI'}
                          </span>
                        ) : (
                          <span className="font-body text-xs text-[var(--muted)]">
                            Ngoài bài
                          </span>
                        )}
                      </div>
                      <span className="font-body font-extrabold text-xs text-[var(--text)] truncate">
                        {m.label}
                      </span>
                      <span className="font-body text-xs text-[var(--muted)] truncate">
                        {m.hint}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
              <PixelButton
                variant="gold"
                size="lg"
                onClick={() => {
                  sfx.playSelect();
                  void startSongRun();
                }}
              >
                ▶ BẮT ĐẦU BÀI NHẠC
              </PixelButton>
            </div>
          </div>
        </div>

        <BeatDebugBox
          debugMode={debugMode}
          isPlaying={false}
          fps={hud.fps}
          droppedPct={hud.droppedPct}
          driftMs={hud.driftMs}
          estPoseLatencyMs={hud.estPoseLatencyMs}
          meanHitOffsetMs={hud.meanHitOffsetMs}
          debugSnap={debugSnap}
          targetPoseId={hud.nextNotePose ?? 1}
          targetLabel="Kiểm tra Pose"
          delegateUsed={modelState.delegateUsed}
        />
      </section>
    );
  }

  // =========================================================================
  // RENDER CHÍNH: SÂN KHẤU 1280×720 THEO MẪU THIẾT KẾ (TITLE / SELECT / PLAYING / RESULTS)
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
  const filledSegments = Math.round(hud.health * healthSegments);

  const isActiveBattleHud =
    screenPhase === 'PLAYING' &&
    fullSceneOn &&
    endingSequence === 'NONE';

  const selectPanelVisible = screenPhase === 'SELECT' && !settingsModalOpen;

  return (
    <section
      ref={containerRef}
      className={[
        'relative flex flex-col items-center justify-center w-full',
        isFullscreen || isPseudoFullscreen
          ? 'fixed inset-0 z-50 bg-[var(--scrim)] overflow-hidden p-0'
          : 'px-2 sm:px-4 py-3',
      ].join(' ')}
    >
      {/* Gợi ý xoay ngang trên màn hình dọc */}
      <div className="hidden max-sm:portrait:block text-center text-xs font-body text-[var(--gold)] mb-1.5">
        Xoay ngang điện thoại để xem rõ hơn ↻
      </div>

      {/* Wrapper giữ đúng khung tỉ lệ 16:9 sau scale */}
      <div
        ref={stageWrapperRef}
        className="w-full flex items-center justify-center overflow-hidden"
        style={{
          minHeight: isFullscreen || isPseudoFullscreen ? '100vh' : undefined,
        }}
      >
        <div
          className={[
            'relative overflow-hidden bg-[var(--scrim)] flex items-center justify-center',
            theme === 'pixel'
              ? 'border-[3px] border-[var(--ink)] shadow-[var(--shadow-hard)]'
              : 'border border-[var(--border-subtle)] rounded-[var(--radius-panel)] shadow-[var(--shadow-card)]',
          ].join(' ')}
          style={{
            width: `${Math.round(1280 * stageScale)}px`,
            height: `${Math.round(720 * stageScale)}px`,
          }}
        >
          {/* SÂN KHẤU CHUẨN 1280×720 */}
          <div
            id="stage"
            className={[
              'relative w-[1280px] h-[720px] shrink-0 overflow-hidden bg-[var(--bg)] select-none',
              isShaking ? 'translate-x-1 -translate-y-0.5 transition-transform duration-75' : '',
            ].join(' ')}
            style={{
              fontFamily: 'var(--font-body)',
              color: 'var(--text)',
              transform: `scale(${stageScale})`,
              transformOrigin: 'center center',
            }}
          >
            {/* LỚP 1: PHÒNG TIVI & MÀN HÌNH TIVI (#cam) */}
            <BeatTvRoom
              zoomed={tvZoomed}
              reducedMotion={reducedMotion}
              endingState={endingType}
              endingActive={endingTvActive}
              staticCanvasRef={staticCanvasRef}
              osdCh={osdCh}
              osdName={osdName}
              mountTvScene={mountTvScene}
            >
              <BeatStageScene
                scene={tvSceneDescriptor}
                theme={theme}
                dieNonce={dieNonce}
                reducedMotion={reducedMotion}
              />
            </BeatTvRoom>

            {/* LỚP 2: TOÀN MÀN HÌNH KHI VÀO TRẬN (#full) */}
            <div
              id="full"
              className="absolute inset-0 w-[1280px] h-[720px] transition-opacity duration-[450ms]"
              style={{
                opacity: fullSceneOn ? 1 : 0,
                pointerEvents: fullSceneOn ? 'auto' : 'none',
              }}
            >
              {mountFullScene && (
                <div id="fullScene" className="absolute inset-0 w-[1280px] h-[720px]">
                  <BeatStageScene
                    scene={fullSceneDescriptor}
                    theme={theme}
                    dieNonce={dieNonce}
                    playerBounce={stageBounce.player}
                    botBounce={stageBounce.bot}
                    reducedMotion={reducedMotion}
                  />
                </div>
              )}

              {/* Hiệu ứng nổ khi thua (restartGif chỉ dùng cho Nổ + Loser.gif) */}
              {boomActive && (
                <SafeImg
                  id="boom"
                  assetKey={BEAT_UI_KEYS.boom}
                  decorative
                  restartGif
                  restartNonce={boomNonce}
                  fallbackColor="rgba(220,38,38,0.88)"
                  className="absolute inset-0 w-[1280px] h-[720px] object-cover pixelated z-20"
                />
              )}

              {/* HUD TRONG TRẬN */}
              {isActiveBattleHud && (
                <div className="absolute inset-0 z-10 pointer-events-none">
                  {/* Thanh Topbar trận đấu */}
                  <div
                    className="pointer-events-auto absolute top-[12px] left-[16px] right-[16px] h-[52px] px-4 flex items-center justify-between gap-4 border-[3px] border-[var(--ink)] rounded-[var(--radius-sm)] bg-[var(--panel)]/95 shadow-[var(--shadow-hard-sm)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-body font-extrabold text-sm text-[var(--gold)] truncate">
                        {activeChart.title}
                      </span>
                      <span className="text-xs font-bold text-[var(--sky)]">
                        {DIFF_LABELS[activeChart.difficulty]} · {activeChart.bpm} BPM
                      </span>
                      <span className="font-numeric text-xs text-[var(--muted)]">
                        {formatClock(hud.elapsedMs)} / {formatClock(hud.totalMs)}
                      </span>
                      {testMode && (
                        <span className="text-xs font-extrabold text-[var(--coral)]">
                          · CHẾ ĐỘ THỬ
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <PixelTrophyIcon size={16} />
                        <span className="font-numeric text-base font-bold text-[var(--text)]">
                          {hud.score.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[var(--muted)]">Combo:</span>
                        <span className="font-numeric text-base font-bold text-[var(--sky)]">
                          {hud.combo}
                        </span>
                        {hud.fever && (
                          <span className="px-1.5 py-0.5 bg-[var(--gold)] text-[var(--text-on-accent)] rounded-[var(--radius-xs)] font-numeric text-xs font-extrabold">
                            FEVER x2
                          </span>
                        )}
                      </div>
                      <span className="font-numeric text-sm font-bold text-[var(--green)]">
                        {hud.accuracy.toFixed(1)}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-[var(--muted)] mr-1">
                        {testMode
                          ? '1–5 + Space'
                          : modelState.model
                            ? `${poseCheckInfo.delegate} · ${poseCheckInfo.workerActive ? 'Worker' : 'Main'}`
                            : 'Đang nạp AI...'}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          sfx.playClick();
                          if (hud.subPhase === 'PAUSED') {
                            void resumeGame();
                          } else {
                            void pauseGame();
                          }
                        }}
                        aria-label={hud.subPhase === 'PAUSED' ? 'Tiếp tục (P)' : 'Tạm dừng (P)'}
                        className="min-h-[40px] px-3 flex items-center gap-1.5 bg-[var(--panel-2)] text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                      >
                        {hud.subPhase === 'PAUSED' ? (
                          <PixelPlayIcon size={14} />
                        ) : (
                          <PixelPauseIcon size={14} />
                        )}
                        <span>{hud.subPhase === 'PAUSED' ? 'TIẾP TỤC' : 'TẠM DỪNG'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          sfx.playClick();
                          void toggleFullscreen();
                        }}
                        className="min-h-[40px] px-3 bg-[var(--panel-2)] text-[var(--sky)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                      >
                        {isFullscreen ? 'THU NHỎ (F)' : 'TOÀN MÀN (F)'}
                      </button>
                    </div>
                  </div>

                  {/* Cảnh báo fallback / audio bị chặn */}
                  {(isLowPerfFallback || audioBlocked) && (
                    <div className="pointer-events-auto absolute top-[70px] left-[16px] flex flex-col gap-1.5 max-w-[330px]">
                      {isLowPerfFallback && (
                        <div className="px-3 py-2 bg-[var(--panel)]/95 border-2 border-[var(--coral)] rounded-[var(--radius-sm)] text-xs text-[var(--coral)] flex items-center justify-between gap-2">
                          <span>
                            AI chạy {poseCheckInfo.delegate === 'CPU' ? 'CPU' : 'Luồng chính'} (có thể trễ).
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTestMode(true);
                              testModeRef.current = true;
                            }}
                            className="underline font-bold text-[var(--text)] cursor-pointer shrink-0"
                          >
                            Dùng phím 1–5
                          </button>
                        </div>
                      )}
                      {audioBlocked && (
                        <div className="px-3 py-2 bg-[var(--panel)]/95 border-2 border-[var(--gold)] rounded-[var(--radius-sm)] text-xs text-[var(--gold)] flex items-center justify-between gap-2">
                          <span>Trình duyệt chặn AudioContext!</span>
                          <button
                            type="button"
                            onClick={() => {
                              void unlockSharedAudioContext().then(({ blocked }) =>
                                setAudioBlocked(blocked)
                              );
                            }}
                            className="px-2 py-1 bg-[var(--gold)] text-[var(--text-on-accent)] rounded-[var(--radius-xs)] font-bold cursor-pointer"
                          >
                            BẬT TIẾNG
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* CỘT GIỮA: Đường nhịp đặt chính giữa, không che 2 nhân vật 2 bên */}
                  <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-[72px] w-[364px] flex flex-col items-center">
                    {/* Hàng badge làn 1..5 */}
                    <div className="w-full flex items-center justify-around px-2 py-1 mb-1 bg-[var(--panel)]/90 border-2 border-[var(--ink)] rounded-[var(--radius-xs)]">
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
                              'flex items-center gap-1 px-2 py-0.5 border-2 rounded-[var(--radius-xs)] text-xs font-numeric transition-colors',
                              testMode ? 'cursor-pointer' : 'cursor-default',
                              isDetected
                                ? 'bg-[var(--green)]/20 border-[var(--green)] text-[var(--green)]'
                                : 'bg-[var(--bg)] border-[var(--ink)] text-[var(--muted)]',
                            ].join(' ')}
                          >
                            {meme && (
                              <img
                                src={meme.image}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-4 h-4 pixelated"
                              />
                            )}
                            <span>{pid}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Canvas đường nhịp nền bán trong suốt */}
                    <div className="relative w-[364px] h-[496px]">
                      <canvas
                        ref={trackCanvasRef}
                        width={trackInternalW}
                        height={trackInternalH}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleBeatTap(e.timeStamp || performance.now());
                        }}
                        className="w-full h-full block border-[3px] border-[var(--ink)] pixelated touch-none cursor-pointer"
                      />

                      {/* Popup phán định */}
                      <div
                        ref={popupBoxRef}
                        style={{ opacity: 0 }}
                        className="pointer-events-none absolute inset-x-0 top-[42%] flex flex-col items-center justify-center text-center px-3"
                      >
                        <div className="px-3 py-1.5 bg-[var(--scrim)]/92 border-2 border-[var(--gold)] rounded-[var(--radius-sm)] flex items-center gap-2">
                          <img
                            ref={popupImgRef}
                            alt=""
                            referrerPolicy="no-referrer"
                            style={{ display: 'none' }}
                            className="w-7 h-7 pixelated"
                          />
                          <div className="flex flex-col items-center">
                            <span
                              ref={popupTitleRef}
                              className="font-numeric text-lg font-bold leading-tight drop-shadow-[2px_2px_0_var(--scrim)]"
                            />
                            <span
                              ref={popupSubRef}
                              className="font-body text-xs text-[var(--text)] font-semibold leading-tight"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Overlay Đếm nhịp 3-2-1-GO & Resume */}
                      {(hud.subPhase === 'COUNTDOWN' ||
                        hud.subPhase === 'RESUME_COUNTDOWN') &&
                        hud.countdownText && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--scrim)]/50">
                            <span
                              className="text-[52px] text-[var(--gold)]"
                              style={{
                                fontFamily: 'var(--font-num)',
                                textShadow: '4px 4px 0 var(--scrim)',
                              }}
                            >
                              {hud.countdownText}
                            </span>
                          </div>
                        )}

                      {/* Overlay TẠM DỪNG */}
                      {hud.subPhase === 'PAUSED' && (
                        <div
                          role="dialog"
                          aria-modal="true"
                          aria-label="Tạm dừng Meme Beat"
                          className="absolute inset-0 flex flex-col items-center justify-center p-5 bg-[var(--scrim)]/88 gap-3 text-center"
                        >
                          <h2 className="font-body font-extrabold text-2xl text-[var(--gold)]">
                            TẠM DỪNG
                          </h2>
                          <div className="flex flex-col gap-2 w-full max-w-[220px]">
                            <button
                              type="button"
                              onClick={() => {
                                sfx.playClick();
                                void resumeGame();
                              }}
                              className="min-h-[44px] bg-[var(--gold)] text-[var(--text-on-accent)] border-2 border-[var(--gold-deep)] rounded-[var(--radius-sm)] shadow-[0_4px_0_0_var(--gold-deep)] active:translate-y-1 active:shadow-none font-extrabold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                            >
                              ▶ TIẾP TỤC (P)
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                sfx.playClick();
                                void startSongRun();
                              }}
                              className="min-h-[44px] bg-[var(--panel-2)] text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] font-bold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                            >
                              ↻ CHƠI LẠI
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                sfx.playClick();
                                handleBackToSelect();
                              }}
                              className="min-h-[44px] bg-transparent text-[var(--muted)] border-2 border-[var(--muted)] hover:bg-[var(--panel-2)] rounded-[var(--radius-sm)] font-bold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                            >
                              ◀ VỀ MÀN CHỌN
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* GÓC TRÊN PHẢI: Camera 4:3 + ĐANG THẤY + TIẾP THEO */}
                  <div
                    className="pointer-events-auto absolute top-[72px] right-[16px] w-[264px] p-2.5 border-[3px] border-[var(--ink)] rounded-[var(--radius-sm)] bg-[var(--panel)]/92 shadow-[var(--shadow-hard-sm)] flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--muted)]">
                      <span>{testMode ? 'CHẾ ĐỘ THỬ (1–5)' : 'CAMERA NHẬN DIỆN'}</span>
                      <span className="text-[var(--sky)]">Space: Chốt</span>
                    </div>

                    <div className="relative w-full aspect-[4/3] overflow-hidden border-2 border-[var(--gold)] rounded-[var(--radius-sm)] bg-[var(--scrim)]">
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
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 gap-1.5">
                          {seenMeme && (
                            <div className="w-[96px] h-[96px] flex items-center justify-center p-1 bg-[var(--bg)] border border-[var(--ink)] rounded-[var(--radius-xs)] overflow-hidden">
                              <BeatPoseMemeImg
                                imageKey={null}
                                poseId={seenMeme.poseId}
                                fallbackSrc={seenMeme.image}
                                alt=""
                              />
                            </div>
                          )}
                          <div className="flex gap-1">
                            {activeChart.lanes.map((pid) => (
                              <button
                                key={pid}
                                type="button"
                                onClick={() => {
                                  testPoseRef.current = pid;
                                  setTestPose(pid);
                                }}
                                className={[
                                  'w-8 h-8 font-numeric text-xs border-2 rounded-[var(--radius-xs)] cursor-pointer',
                                  testPose === pid
                                    ? 'bg-[var(--gold)] text-[var(--text-on-accent)] border-[var(--text)] font-bold'
                                    : 'bg-[var(--panel-2)] text-[var(--text)] border-[var(--ink)]',
                                ].join(' ')}
                              >
                                {pid}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Huy hiệu ĐANG THẤY */}
                    <div
                      className={[
                        'px-2.5 py-1.5 border-2 rounded-[var(--radius-xs)] text-xs font-bold truncate',
                        badgeMatchState === 'match'
                          ? 'bg-[var(--green)]/20 border-[var(--green)] text-[var(--green)]'
                          : badgeMatchState === 'other'
                            ? 'bg-[var(--gold)]/15 border-[var(--gold)] text-[var(--gold)]'
                            : 'bg-[var(--bg)] border-[var(--ink)] text-[var(--muted)]',
                      ].join(' ')}
                    >
                      ĐANG THẤY:{' '}
                      {seenMeme ? `${seenMeme.label} (${hud.detectedPct}%)` : 'Chưa khớp'}
                    </div>

                    {/* Thẻ TIẾP THEO (khung ảnh phóng to tương đương Meme Bird) */}
                    <div className="p-2.5 bg-[var(--panel-2)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)] flex flex-col items-center gap-2">
                      <div className="w-full flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--sky)] tracking-[0.04em]">
                          TIẾP THEO
                        </span>
                        <span className="font-numeric text-xs font-bold text-[var(--gold)] shrink-0">
                          {hud.nextNoteEtaMs !== null
                            ? `${(hud.nextNoteEtaMs / 1000).toFixed(1)}s`
                            : '--'}
                        </span>
                      </div>
                      <div
                        style={{
                          width: `${Math.round(88 * MEME_IMAGE_CONFIG.BIRD_CARD_SCALE)}px`,
                          height: `${Math.round(88 * MEME_IMAGE_CONFIG.BIRD_CARD_SCALE)}px`,
                        }}
                        className="shrink-0 flex items-center justify-center p-1.5 bg-[var(--scrim)] border-2 border-[var(--gold)] rounded-[var(--radius-sm)] overflow-hidden"
                      >
                        {upcomingMeme ? (
                          <BeatPoseMemeImg
                            imageKey={hud.nextNoteImageKey}
                            poseId={upcomingMeme.poseId}
                            fallbackSrc={upcomingMeme.image}
                            alt={upcomingMeme.label}
                          />
                        ) : (
                          <span className="font-numeric text-xs text-[var(--muted)]">--</span>
                        )}
                      </div>
                      <span className="w-full text-center text-xs font-extrabold text-[var(--text)] leading-snug line-clamp-2 min-h-[2rem] flex items-center justify-center">
                        {upcomingMeme
                          ? `Pose ${upcomingMeme.poseId}: ${upcomingMeme.label}`
                          : 'Chuẩn bị...'}
                      </span>
                    </div>
                  </div>

                  {/* THANH MÁU KÉO CO KIỂU FNF PHÍA DƯỚI */}
                  <div
                    className="pointer-events-auto absolute bottom-[12px] left-1/2 -translate-x-1/2 w-[620px] px-3.5 py-2 border-[3px] border-[var(--ink)] rounded-[var(--radius-sm)] bg-[var(--panel)]/92 shadow-[var(--shadow-hard-sm)] flex items-center gap-3"
                  >
                    <div className="flex items-center gap-1.5 shrink-0">
                      {healthIcons.botUrl && (
                        <img
                          src={healthIcons.botUrl}
                          alt="Đối thủ"
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 object-contain pixelated"
                        />
                      )}
                      <span className="font-body font-extrabold text-xs text-[var(--rose)]">
                        {activeBaseScene.monsterIndex >= 0
                          ? BEAT_MONSTERS[activeBaseScene.monsterIndex]?.name
                          : 'P1'}
                      </span>
                    </div>

                    <div
                      aria-label={`Thanh máu: ${healthPct}%`}
                      className="flex-1 flex gap-1 h-5 p-1 border-2 border-[var(--ink)] rounded-[var(--radius-xs)] bg-[var(--bg)]"
                    >
                      {Array.from({ length: healthSegments }).map((_, idx) => {
                        const isPlayerSeg = idx >= healthSegments - filledSegments;
                        return (
                          <span
                            key={idx}
                            className={[
                              'flex-1 h-full',
                              isPlayerSeg
                                ? hud.fever
                                  ? 'bg-[var(--gold)]'
                                  : 'bg-[var(--green)]'
                                : 'bg-[var(--rose)]/80',
                            ].join(' ')}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-numeric text-xs font-bold text-[var(--green)]">
                        {healthPct}%
                      </span>
                      {healthIcons.playerUrl && (
                        <img
                          src={healthIcons.playerUrl}
                          alt="Bạn"
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 object-contain pixelated"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Nút Bỏ qua hoạt cảnh khi kết thúc bài (không bao giờ kẹt chờ GIF) */}
              {screenPhase === 'PLAYING' && endingSequence !== 'NONE' && (
                <button
                  type="button"
                  onClick={jumpToResultsImmediate}
                  className="absolute right-[24px] bottom-[20px] z-30 min-h-[44px] px-4 bg-[var(--panel)]/92 text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                >
                  Bỏ qua hoạt cảnh ▶
                </button>
              )}
            </div>

            {/* LỚP 3: MÀN HÌNH CHỜ (#title) */}
            {screenPhase === 'TITLE' && (
              <div id="title" className="absolute inset-0 z-20">
                <div className="absolute left-0 right-0 top-[537px] h-[166px] bg-[var(--scrim)]/50" />
                <SafeImg
                  id="logo"
                  assetKey={BEAT_UI_KEYS.logo}
                  decorative={false}
                  alt="BRO, WHAT'S YOUR FACE?"
                  fallbackColor="transparent"
                  fallbackLabel="BRO, WHAT'S YOUR FACE?"
                  className="absolute left-1/2 top-[556px] w-[645px] -translate-x-1/2 pixelated"
                />
                <button
                  id="pressStart"
                  type="button"
                  onClick={() => {
                    sfx.playSelect();
                    setScreenPhase('SELECT');
                  }}
                  className="animate-beat-blink absolute left-1/2 top-[638px] -translate-x-1/2 min-h-[44px] px-4 bg-transparent border-none text-[var(--gold)] text-[16px] cursor-pointer pixel-focus focus-visible:outline-none"
                  style={{
                    fontFamily: 'var(--font-num)',
                    textShadow: '2px 2px 0 var(--scrim)',
                  }}
                >
                  PRESS START
                </button>
              </div>
            )}

            {/* LỚP 4: MÀN CHỌN MÀN CHƠI (#select) */}
            {(screenPhase === 'SELECT' || (screenPhase === 'PLAYING' && !tvZoomed)) && (
              <div
                id="select"
                className={[
                  'absolute inset-0 z-20',
                  selectPanelVisible ? '' : 'pointer-events-none',
                ].join(' ')}
              >
                {/* Topbar trái */}
                <div
                  id="topbar"
                  className="absolute left-[24px] top-[20px] flex items-center gap-[14px] transition-opacity duration-500"
                  style={{ opacity: selectPanelVisible ? 1 : 0 }}
                >
                  <button
                    id="toTitle"
                    type="button"
                    onClick={() => {
                      sfx.playClick();
                      setScreenPhase('TITLE');
                    }}
                    className="min-h-[44px] px-[14px] bg-[var(--panel)]/92 text-[var(--gold)] border-[3px] border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] font-bold text-[13px] cursor-pointer pixel-focus focus-visible:outline-none"
                  >
                    ◀ Màn hình chờ
                  </button>
                  <div
                    className="text-[13px] text-[var(--gold)]"
                    style={{
                      fontFamily: 'var(--font-num)',
                      textShadow: '2px 2px 0 var(--scrim)',
                    }}
                  >
                    BRO, WHAT&apos;S YOUR FACE?
                  </div>
                </div>

                {/* Panel phải trượt vào */}
                <div
                  id="panel"
                  className="absolute right-[28px] top-[24px] w-[384px] p-[16px] bg-[var(--panel)]/95 border-[3px] border-[var(--ink)] rounded-[var(--radius-md)] shadow-[var(--shadow-hard)] flex flex-col gap-[11px] transition-all duration-500"
                  style={{
                    opacity: selectPanelVisible ? 1 : 0,
                    transform: selectPanelVisible ? 'translateX(0)' : 'translateX(440px)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h1 className="m-0 text-[20px] font-extrabold tracking-[0.04em] text-[var(--gold)]">
                      CHỌN MÀN CHƠI
                    </h1>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playClick();
                          void toggleFullscreen();
                        }}
                        aria-label="Toàn màn hình"
                        title="Toàn màn hình (F)"
                        className="w-[44px] h-[44px] flex items-center justify-center bg-[var(--panel-2)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[var(--sky)] text-xs font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                      >
                        ⛶
                      </button>
                      <button
                        id="gear"
                        type="button"
                        onClick={() => {
                          sfx.playClick();
                          setSettingsModalOpen(true);
                        }}
                        aria-label="Cài đặt Meme Beat"
                        title="Cài đặt"
                        className="w-[44px] h-[44px] flex items-center justify-center bg-[var(--panel-2)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[var(--violet)] cursor-pointer pixel-focus focus-visible:outline-none"
                      >
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="3" />
                          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Tabs: THEO MÀN / TỰ DO */}
                  <div className="grid grid-cols-2 gap-[6px]">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        setSelectTab('story');
                      }}
                      className={[
                        'min-h-[44px] font-extrabold text-[13px] tracking-[0.04em] border-[3px] border-[var(--gold)] rounded-[var(--radius-sm)] cursor-pointer pixel-focus focus-visible:outline-none',
                        selectTab === 'story'
                          ? 'bg-[var(--gold)] text-[var(--text-on-accent)]'
                          : 'bg-[var(--bg)] text-[var(--gold)]',
                      ].join(' ')}
                    >
                      THEO MÀN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        setSelectTab('free');
                      }}
                      className={[
                        'min-h-[44px] font-extrabold text-[13px] tracking-[0.04em] border-[3px] border-[var(--gold)] rounded-[var(--radius-sm)] cursor-pointer pixel-focus focus-visible:outline-none',
                        selectTab === 'free'
                          ? 'bg-[var(--gold)] text-[var(--text-on-accent)]'
                          : 'bg-[var(--bg)] text-[var(--gold)]',
                      ].join(' ')}
                    >
                      TỰ DO
                    </button>
                  </div>

                  {/* Nội dung Tab THEO MÀN */}
                  {selectTab === 'story' ? (
                    <div className="flex flex-col gap-[7px] max-h-[340px] overflow-y-auto pr-0.5">
                      {BEAT_STAGES.map((st, idx) => {
                        const songDef =
                          BUILTIN_SONGS.find((s) => s.id === st.songId) ?? BUILTIN_SONGS[0];
                        const bgName = BEAT_BGS[st.bg]?.name ?? '';
                        const who = st.players
                          .map((pl) => (BEAT_PLAYERS[pl.p] ?? BEAT_PLAYERS[0]).name)
                          .join(' + ');
                        const best = highScores[makeBeatScoreKey(st.songId, difficulty)];
                        const isSelected = storyStageIdx === idx;

                        return (
                          <button
                            key={st.songId}
                            type="button"
                            onClick={() => {
                              sfx.playSelect();
                              setStoryStageIdx(idx);
                            }}
                            className={[
                              'text-left px-[12px] py-[9px] text-[var(--text)] border-[3px] rounded-[var(--radius-sm)] cursor-pointer transition-colors pixel-focus focus-visible:outline-none',
                              isSelected
                                ? 'bg-[var(--panel-2)] border-[var(--gold)] shadow-[var(--shadow-hard-sm)]'
                                : 'bg-[var(--bg)] border-[var(--ink)] hover:border-[var(--muted)]',
                            ].join(' ')}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={[
                                  'font-body font-extrabold text-xs tracking-[0.03em]',
                                  isSelected ? 'text-[var(--gold)]' : 'text-[var(--text)]',
                                ].join(' ')}
                              >
                                MÀN {idx + 1} · {st.title}
                              </span>
                              <span className="text-xs font-bold text-[var(--sky)] shrink-0">
                                {songDef.bpm} BPM · {songDef.durationSec}s
                              </span>
                            </div>
                            <div className="mt-[5px] flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                              <span className="truncate">
                                {st.monster >= 0 ? (
                                  <>
                                    <b className="text-[var(--text)]">{who}</b> đấu{' '}
                                    <b className="text-[var(--text)]">
                                      {BEAT_MONSTERS[st.monster]?.name}
                                    </b>
                                  </>
                                ) : (
                                  <>
                                    <b className="text-[var(--text)]">{who}</b> · màn đôi
                                  </>
                                )}{' '}
                                · {bgName}
                              </span>
                              {best && (
                                <span className={`font-numeric text-xs font-bold shrink-0 ${RANK_COLORS[best.rank]}`}>
                                  {best.rank} · {best.score.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    /* Nội dung Tab TỰ DO */
                    <div className="flex flex-col gap-[8px]">
                      {(
                        [
                          {
                            label: 'BACKGROUND',
                            value: BEAT_BGS[freeBgIdx]?.name ?? '',
                            onPrev: () =>
                              setFreeBgIdx((i) => (i - 1 + BEAT_BGS.length) % BEAT_BGS.length),
                            onNext: () => setFreeBgIdx((i) => (i + 1) % BEAT_BGS.length),
                          },
                          {
                            label: 'NGƯỜI CHƠI',
                            value: BEAT_PLAYERS[freePlayerIdx]?.name ?? '',
                            onPrev: () =>
                              setFreePlayerIdx(
                                (i) => (i - 1 + BEAT_PLAYERS.length) % BEAT_PLAYERS.length
                              ),
                            onNext: () =>
                              setFreePlayerIdx((i) => (i + 1) % BEAT_PLAYERS.length),
                          },
                          {
                            label: 'ĐỐI THỦ',
                            value:
                              freeMonsterIdx < BEAT_MONSTERS.length
                                ? BEAT_MONSTERS[freeMonsterIdx].name
                                : 'KHÔNG CÓ',
                            onPrev: () => {
                              const total = BEAT_MONSTERS.length + 1;
                              setFreeMonsterIdx((i) => (i - 1 + total) % total);
                            },
                            onNext: () => {
                              const total = BEAT_MONSTERS.length + 1;
                              setFreeMonsterIdx((i) => (i + 1) % total);
                            },
                          },
                          {
                            label: 'NHẠC',
                            value: songCatalog[freeSongIdx]?.title ?? songCatalog[0].title,
                            onPrev: () =>
                              setFreeSongIdx(
                                (i) => (i - 1 + songCatalog.length) % songCatalog.length
                              ),
                            onNext: () =>
                              setFreeSongIdx((i) => (i + 1) % songCatalog.length),
                          },
                        ] as const
                      ).map((row) => (
                        <div key={row.label} className="flex flex-col gap-[4px]">
                          <span className="text-xs font-bold text-[var(--muted)] tracking-[0.06em]">
                            {row.label}
                          </span>
                          <div className="flex items-stretch gap-[6px]">
                            <button
                              type="button"
                              aria-label={`Trước ${row.label}`}
                              onClick={() => {
                                sfx.playClick();
                                row.onPrev();
                              }}
                              className="w-[44px] min-h-[40px] bg-[var(--panel-2)] text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[15px] cursor-pointer pixel-focus focus-visible:outline-none"
                            >
                              ◀
                            </button>
                            <div className="flex-1 flex items-center justify-center bg-[var(--bg)] border-[3px] border-[var(--gold)] rounded-[var(--radius-sm)] font-extrabold text-[13px] tracking-[0.04em] px-2 truncate text-[var(--text)]">
                              {row.value}
                            </div>
                            <button
                              type="button"
                              aria-label={`Sau ${row.label}`}
                              onClick={() => {
                                sfx.playClick();
                                row.onNext();
                              }}
                              className="w-[44px] min-h-[40px] bg-[var(--panel-2)] text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[15px] cursor-pointer pixel-focus focus-visible:outline-none"
                            >
                              ▶
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ĐỘ KHÓ */}
                  <div className="flex flex-col gap-[4px]">
                    <span className="text-xs font-bold text-[var(--muted)] tracking-[0.06em]">
                      ĐỘ KHÓ
                    </span>
                    <div className="grid grid-cols-3 gap-[8px]">
                      {DIFF_CHOICES.map((d) => {
                        const on = difficulty === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              sfx.playClick();
                              setDifficulty(d.id);
                            }}
                            className="min-h-[42px] font-extrabold text-[13px] border-[3px] rounded-[var(--radius-sm)] cursor-pointer pixel-focus focus-visible:outline-none"
                            style={{
                              borderColor: d.color,
                              backgroundColor: on ? d.color : 'var(--bg)',
                              color: on ? 'var(--text-on-accent)' : d.color,
                            }}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Trạng thái nhanh: Kiểm tra Pose & Chế độ thử */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        setScreenPhase('POSE_CHECK');
                      }}
                      className="min-h-[38px] px-2.5 bg-[var(--panel-2)] text-[var(--sky)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      Kiểm tra Pose
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        const next = !testMode;
                        setTestMode(next);
                        testModeRef.current = next;
                      }}
                      className={[
                        'min-h-[38px] px-2.5 border-2 rounded-[var(--radius-sm)] font-bold cursor-pointer pixel-focus focus-visible:outline-none',
                        testMode
                          ? 'bg-[var(--gold)] text-[var(--text-on-accent)] border-[var(--gold-deep)]'
                          : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--ink)] hover:border-[var(--gold)]',
                      ].join(' ')}
                    >
                      {testMode ? 'Chế độ thử: BẬT' : 'Camera thật'}
                    </button>
                  </div>

                  {/* NÚT CHƠI CHÍNH */}
                  <button
                    id="play"
                    type="button"
                    onClick={() => {
                      sfx.playSelect();
                      void startSongRun();
                    }}
                    className="min-h-[56px] bg-[var(--gold)] hover:brightness-105 text-[var(--text-on-accent)] border-2 border-[var(--gold-deep)] rounded-[var(--radius-sm)] shadow-[0_4px_0_0_var(--gold-deep)] active:translate-y-1 active:shadow-none font-extrabold text-[22px] tracking-[2px] cursor-pointer pixel-focus focus-visible:outline-none"
                  >
                    ▶ CHƠI
                  </button>
                </div>
              </div>
            )}

            {/* LỚP 5: BẢNG KẾT QUẢ / GAME OVER OVERLAY (bên phải TV Room khi zoom out xong) */}
            {screenPhase === 'RESULTS' && resultSummary && (
              <div className="absolute inset-0 z-30 flex items-center justify-end p-[28px] bg-[var(--scrim)]/55">
                <div
                  className={[
                    'w-[460px] p-[22px] bg-[var(--panel)]/95 border-[3px] rounded-[var(--radius-md)] shadow-[var(--shadow-hard)] flex flex-col gap-4',
                    resultSummary.cleared
                      ? 'border-[var(--green)]'
                      : 'border-[var(--coral)]',
                  ].join(' ')}
                >
                  <div className="flex flex-col gap-1 text-center">
                    {resultSummary.isNewBest && (
                      <span className="self-center px-3 py-0.5 bg-[var(--gold)] text-[var(--text-on-accent)] rounded-[var(--radius-xs)] font-numeric text-xs font-extrabold">
                        NEW BEST!
                      </span>
                    )}
                    <h2
                      className="text-[22px] font-extrabold"
                      style={{
                        color: resultSummary.cleared ? 'var(--green)' : 'var(--coral)',
                      }}
                    >
                      {resultSummary.cleared
                        ? 'HOÀN THÀNH BÀI NHẠC!'
                        : 'GAME OVER — HẾT MÁU!'}
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      {resultSummary.songTitle} · {DIFF_LABELS[resultSummary.difficulty]}
                      {resultSummary.isTestMode ? ' · (Chế độ thử — không lưu kỷ lục)' : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="p-2.5 bg-[var(--panel-2)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)]">
                      <div className="text-xs text-[var(--muted)]">HẠNG</div>
                      <div className={`font-numeric text-3xl font-bold ${RANK_COLORS[resultSummary.rank]}`}>
                        {resultSummary.rank}
                      </div>
                    </div>
                    <div className="p-2.5 bg-[var(--panel-2)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)]">
                      <div className="text-xs text-[var(--muted)]">ĐIỂM</div>
                      <div className="font-numeric text-2xl font-bold text-[var(--gold)]">
                        {resultSummary.score.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2.5 bg-[var(--panel-2)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)]">
                      <div className="text-xs text-[var(--muted)]">ĐỘ CHÍNH XÁC</div>
                      <div className="font-numeric text-xl font-bold text-[var(--green)]">
                        {resultSummary.accuracy}%
                      </div>
                    </div>
                    <div className="p-2.5 bg-[var(--panel-2)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)]">
                      <div className="text-xs text-[var(--muted)]">MAX COMBO</div>
                      <div className="font-numeric text-xl font-bold text-[var(--sky)]">
                        {resultSummary.maxCombo}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)] grid grid-cols-5 gap-1 text-center">
                    <div>
                      <div className="font-numeric text-xs text-[var(--gold)]">SICK</div>
                      <div className="font-numeric text-sm font-bold">{resultSummary.counts.sick}</div>
                    </div>
                    <div>
                      <div className="font-numeric text-xs text-[var(--green)]">GOOD</div>
                      <div className="font-numeric text-sm font-bold">{resultSummary.counts.good}</div>
                    </div>
                    <div>
                      <div className="font-numeric text-xs text-[var(--coral)]">BAD</div>
                      <div className="font-numeric text-sm font-bold">{resultSummary.counts.bad}</div>
                    </div>
                    <div>
                      <div className="font-numeric text-xs text-[var(--muted)]">MISS</div>
                      <div className="font-numeric text-sm font-bold">{resultSummary.counts.miss}</div>
                    </div>
                    <div>
                      <div className="font-numeric text-xs text-[var(--rose)]">WRONG</div>
                      <div className="font-numeric text-sm font-bold text-[var(--rose)]">
                        {resultSummary.counts.wrong}
                      </div>
                    </div>
                  </div>

                  <div className="text-center text-xs text-[var(--muted)]">
                    Độ lệch thời điểm TB:{' '}
                    <strong className="font-numeric text-[var(--text)]">
                      {resultSummary.meanOffsetMs === null
                        ? '--'
                        : resultSummary.meanOffsetMs === 0
                          ? 'Chuẩn 0ms'
                          : resultSummary.meanOffsetMs > 0
                            ? `+${resultSummary.meanOffsetMs}ms`
                            : `${resultSummary.meanOffsetMs}ms`}
                    </strong>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playSelect();
                        void startSongRun();
                      }}
                      className="min-h-[46px] bg-[var(--gold)] text-[var(--text-on-accent)] border-2 border-[var(--gold-deep)] rounded-[var(--radius-sm)] shadow-[0_4px_0_0_var(--gold-deep)] active:translate-y-1 active:shadow-none font-extrabold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      ↻ CHƠI LẠI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        handleBackToSelect();
                      }}
                      className="min-h-[46px] bg-[var(--panel-2)] text-[var(--gold)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] font-bold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      ◀ MÀN CHỌN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        onExitToMimic();
                      }}
                      className="min-h-[46px] bg-transparent text-[var(--muted)] border-2 border-[var(--muted)] hover:bg-[var(--panel-2)] rounded-[var(--radius-sm)] font-bold text-sm cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      VỀ MENU
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* LỚP 6: MODAL CÀI ĐẶT SAU NÚT BÁNH RĂNG (#settings) */}
            {settingsModalOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Cài đặt Meme Beat"
                className="absolute inset-0 z-40 flex items-center justify-center bg-[var(--scrim)]/75"
              >
                <div
                  className="w-[580px] max-h-[660px] overflow-y-auto p-[22px] bg-[var(--panel)] border-[3px] border-[var(--ink)] rounded-[var(--radius-md)] shadow-[var(--shadow-hard)] flex flex-col gap-[14px]"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-[18px] font-extrabold text-[var(--gold)]">
                      CÀI ĐẶT MEME BEAT
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        setSettingsModalOpen(false);
                      }}
                      className="min-h-[40px] px-[14px] bg-[var(--gold)] text-[var(--text-on-accent)] border-2 border-[var(--gold-deep)] rounded-[var(--radius-sm)] shadow-[0_3px_0_0_var(--gold-deep)] font-extrabold text-xs cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      ĐÓNG
                    </button>
                  </div>

                  <div className="text-xs font-bold text-[var(--sky)] tracking-[0.06em]">
                    ÂM THANH &amp; HIỆU CHỈNH ĐỘ TRỄ
                  </div>

                  <label className="flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                    <span>Âm lượng nhạc ({Math.round(beatSettings.volume * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(beatSettings.volume * 100)}
                      onChange={(e) =>
                        updateBeatSettings({ volume: Number(e.target.value) / 100 })
                      }
                      className="w-[220px] accent-[var(--gold)] cursor-pointer"
                    />
                  </label>

                  <div className="p-3 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)]">
                    <BeatAudioCalibration
                      audioOffsetMs={beatSettings.audioOffsetMs}
                      muted={muted}
                      onChangeOffset={(next) =>
                        updateBeatSettings({ audioOffsetMs: next })
                      }
                    />
                  </div>

                  <div className="text-xs font-bold text-[var(--sky)] tracking-[0.06em]">
                    NHẬN DIỆN &amp; ĐƯỜNG NHỊP
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        setSettingsModalOpen(false);
                        setScreenPhase('POSE_CHECK');
                      }}
                      className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      Kiểm tra Pose
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        const next = !testMode;
                        setTestMode(next);
                        testModeRef.current = next;
                      }}
                      className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      {testMode
                        ? 'Chế độ thử: ĐANG BẬT (1–5)'
                        : 'Chế độ thử: TẮT (Camera)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        updateBeatSettings({
                          scrollDir: beatSettings.scrollDir === 'up' ? 'down' : 'up',
                        });
                      }}
                      className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      Hướng cuộn:{' '}
                      {beatSettings.scrollDir === 'up' ? 'Dưới lên' : 'Trên xuống'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        updateBeatSettings({ screenShake: !beatSettings.screenShake });
                      }}
                      className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      Rung màn khi sai: {beatSettings.screenShake ? 'BẬT' : 'TẮT'}
                    </button>
                  </div>

                  <div className="text-xs font-bold text-[var(--sky)] tracking-[0.06em]">
                    NHẠC TÙY CHỈNH &amp; MÀN HÌNH
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer flex items-center justify-center px-2">
                      Nhập nhạc (JSON)
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleChartFileChange}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playClick();
                        void toggleFullscreen();
                      }}
                      className="min-h-[44px] bg-[var(--panel-2)] text-[var(--text)] border-2 border-[var(--ink)] hover:border-[var(--gold)] rounded-[var(--radius-sm)] text-[13px] font-bold cursor-pointer pixel-focus focus-visible:outline-none"
                    >
                      {isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
                    </button>
                  </div>

                  {chartFileError && (
                    <div className="p-2 bg-[var(--rose)]/15 border-2 border-[var(--rose)] rounded-[var(--radius-sm)] text-xs text-[var(--rose)]">
                      {chartFileError}
                    </div>
                  )}
                  {chartFileNotice && (
                    <div className="p-2 bg-[var(--green)]/15 border-2 border-[var(--green)] rounded-[var(--radius-sm)] text-xs text-[var(--green)]">
                      {chartFileNotice}
                    </div>
                  )}

                  <div className="text-xs text-[var(--muted)] border-t-2 border-[var(--ink)] pt-2">
                    Phím tắt: <b className="text-[var(--text)]">Space</b> Chốt nhịp · <b className="text-[var(--text)]">P</b> Tạm dừng · <b className="text-[var(--text)]">M</b> Tắt tiếng ·{' '}
                    <b className="text-[var(--text)]">F</b> Toàn màn hình · <b className="text-[var(--text)]">1–5</b> Đổi pose giả
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bảng ?debug=1 kèm khối ẢNH */}
      <BeatDebugBox
        debugMode={debugMode}
        isPlaying={screenPhase === 'PLAYING'}
        fps={hud.fps}
        droppedPct={hud.droppedPct}
        driftMs={hud.driftMs}
        estPoseLatencyMs={hud.estPoseLatencyMs}
        meanHitOffsetMs={hud.meanHitOffsetMs}
        debugSnap={debugSnap}
        targetPoseId={hud.nextNotePose ?? 1}
        targetLabel={upcomingMeme?.label ?? 'Đa làn'}
        delegateUsed={modelState.delegateUsed}
      />
    </section>
  );
};
