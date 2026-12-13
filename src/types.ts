export type ScreenState = 'TITLE' | 'SELECT' | 'PLAYING';

export type GameMode = 'mimic' | 'bird' | 'beat' | 'test';

export type ThemeName = 'pixel' | 'navy';

export type MemeDifficulty = 'Easy' | 'Normal' | 'Hard';

export type PoseId = 1 | 2 | 3 | 4 | 5;

export type PoseMode = 'hybrid' | 'rule' | 'knn';

export type PerfPriority = 'smooth' | 'responsive';

export type EvaluateMode = 'target' | 'all';

export type BirdGamePhase =
  | 'READY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAMEOVER';

export type ModelErrorCode =
  | 'MEDIAPIPE_LOAD_ERROR'
  | null;

export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'CAMERA_ERROR'
  | null;

export interface MemeItem {
  poseId: PoseId;
  id: string;
  label: string;
  hint: string;
  image: string;
  accent?: string;
  difficulty?: MemeDifficulty;
}

export interface GameResult {
  won: boolean;
  elapsedSeconds: number;
  finalProbability: number;
  maxProbability: number;
}

export interface HighScoreData {
  clearedMemeIds: string[];
  fastestWinSeconds: number | null;
}

export interface BirdHighScoreData {
  bestScore: number;
}

export type BirdControlMode = 'pose' | 'space';

export interface PoseSettings {
  mode: PoseMode;
  threshold: number; // 0.30 .. 0.99
  knnK: number; // 1 .. 25
  priority: PerfPriority;
  lowPower: boolean;
  showSkeleton: boolean;
}

export interface DatasetCounts {
  face: number;
  hand: number;
  faceByClass: Record<string, number>;
  handByClass: Record<string, number>;
}

export interface DatasetLoadResult {
  face: number;
  hand: number;
  skipped: number;
}

export interface PoseTargetSnapshot {
  id: PoseId | null;
  score: number;
  face: number;
  hand: number | null;
  faceThr: number;
  handThr: number;
  faceOk: boolean;
  handOk: boolean;
  needsHand: boolean;
  passedRaw: boolean;
  passed: boolean;
}

export interface PosePerfStats {
  detectHz: number;
  faceMs: number;
  handMs: number;
  knnMs: number;
  blockP95: number;
  gameFps: number;
  droppedPct: number;
  longTaskCount: number;
  delegate: 'GPU' | 'CPU';
  stagger: boolean;
  workerActive: boolean;
  workerStatus?: 'active' | 'fallback';
  workerFallbackReason?: string | null;
  workerSelfTestMs?: number | null;
  level: number;
  degraded: boolean;
  degradedReason: string | null;
}

export interface PoseScoresDetail {
  faceFinal: Record<string, number>;
  faceRule: Record<string, number>;
  faceKnn: Record<string, number | null>;
  handFinal: Record<string, number>;
  handRule: Record<string, number>;
  handKnn: Record<string, number | null>;
  knnFaceTop: [string, number] | null;
  knnHandTop: [string, number] | null;
  knnActive: boolean;
}

export interface PoseEvalEntry {
  score: number;
  face: number;
  hand: number | null;
}

export type PoseEvalMap = Record<PoseId, PoseEvalEntry>;

export interface PoseEngineSnapshot {
  frameT: number;
  hasFace: boolean;
  handCount: number;
  stable: PoseId | null;
  bestId: PoseId | null;
  bestScore: number;
  streak: number;
  holdNeeded: number;
  target: PoseTargetSnapshot;
  poses?: PoseEvalMap;
  perf: PosePerfStats;
  scores: PoseScoresDetail;
  mode: PoseMode;
  threshold: number;
}

export interface PoseDebugStats {
  snapshot: PoseEngineSnapshot | null;
  passedRaw: boolean;
  holdingLift: boolean;
  inGracePeriod: boolean;
  predictMs: number;
}

export interface StaticPoseBreakdown {
  score: number;
  face: number;
  hand: number | null;
  faceThr: number;
  handThr: number;
  faceOk: boolean;
  handOk: boolean;
  passed: boolean;
}

export interface StaticImageEvalResult {
  poseId: PoseId | null;
  bestScore: number;
  hasFace: boolean;
  handCount: number;
  poses: Record<PoseId, StaticPoseBreakdown>;
  mode: PoseMode;
  threshold: number;
  delegate: 'GPU' | 'CPU';
  workerActive: boolean;
  processingMs: number;
  facePoints: Array<{ x: number; y: number }>;
  handPoints: Array<Array<{ x: number; y: number }>>;
}

export interface BenchmarkReport {
  durationMs: number;
  delegate: 'GPU' | 'CPU';
  faceP50: number;
  faceP95: number;
  handP50: number;
  handP95: number;
  effectiveDetectHz: number;
  cameraFps: number;
  gameFps: number;
  droppedPct: number;
  maxBlockMs: number;
  longTaskCount: number;
  staggerUsed: boolean;
  workerActive: boolean;
  workerStatus?: 'active' | 'fallback';
  workerFallbackReason?: string | null;
  workerSelfTestMs?: number | null;
  verdict: 'Tốt' | 'Chấp nhận được' | 'Nặng';
  findings: Array<{ reason: string; action: string }>;
}

// =====================================================================
// MEME BEAT (Rhythm Game) Types
// =====================================================================

export type BeatDifficulty = 'easy' | 'normal' | 'hard';

export type BeatScrollDirection = 'up' | 'down';

export type BeatJudgment = 'sick' | 'good' | 'bad' | 'miss' | 'wrong';

export type BeatRank = 'S' | 'A' | 'B' | 'C' | 'D';

export interface BeatNote {
  beat: number;
  pose: PoseId;
  type: 'tap';
}

export interface BeatChart {
  id: string;
  title: string;
  bpm: number;
  offsetMs: number;
  difficulty: BeatDifficulty;
  lanes: PoseId[];
  notes: BeatNote[];
}

export interface BeatSettings {
  scrollDir: BeatScrollDirection;
  volume: number; // 0..1
  defaultDifficulty: BeatDifficulty;
  screenShake: boolean;
  audioOffsetMs: number; // -300..+300
}

export interface BeatHighScoreEntry {
  score: number;
  accuracy: number;
  rank: BeatRank;
  maxCombo: number;
}

export type BeatHighScoresMap = Record<string, BeatHighScoreEntry>;

export interface BeatResultSummary {
  songId: string;
  songTitle: string;
  difficulty: BeatDifficulty;
  cleared: boolean;
  score: number;
  accuracy: number;
  rank: BeatRank;
  maxCombo: number;
  counts: Record<BeatJudgment, number>;
  meanOffsetMs: number | null;
  isNewBest: boolean;
  isTestMode: boolean;
}
