export type ScreenState = 'TITLE' | 'SELECT' | 'PLAYING';

export type GameMode = 'mimic' | 'bird';

export type ThemeName = 'pixel' | 'navy';

export type MemeDifficulty = 'Easy' | 'Normal' | 'Hard';

export type PoseId = 1 | 2 | 3 | 4 | 5;

export type PoseMode = 'hybrid' | 'rule' | 'knn';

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
  usePose: boolean;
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
  hand: number;
  faceThr: number;
  handThr: number;
  faceOk: boolean;
  handOk: boolean;
  passedRaw: boolean;
  passed: boolean;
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

export interface PoseEngineSnapshot {
  hasFace: boolean;
  handCount: number;
  hasPose: boolean;
  stable: PoseId | null;
  bestId: PoseId | null;
  bestScore: number;
  streak: number;
  holdNeeded: number;
  target: PoseTargetSnapshot;
  scores: PoseScoresDetail;
  inferMs: number;
  fps: number;
  mode: PoseMode;
  threshold: number;
  delegateUsed: 'GPU' | 'CPU';
  poseAvailable: boolean;
  usePose: boolean;
  lowPower: boolean;
}

export interface PoseDebugStats {
  snapshot: PoseEngineSnapshot | null;
  passedRaw: boolean;
  holdingLift: boolean;
  inGracePeriod: boolean;
  predictMs: number;
}
