export type ScreenState = 'TITLE' | 'SELECT' | 'PLAYING';

export type GameMode = 'mimic' | 'bird';

export type ThemeName = 'pixel' | 'navy';

export type MemeDifficulty = 'Easy' | 'Normal' | 'Hard';

export type BirdGamePhase =
  | 'READY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAMEOVER';

export type ModelErrorCode =
  | 'PLACEHOLDER_URL'
  | 'LOCAL_MODEL_MISSING'
  | 'SCRIPT_NOT_LOADED'
  | 'MODEL_LOAD_ERROR'
  | null;

export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'CAMERA_ERROR'
  | null;

export interface MemeItem {
  id: string;
  label: string;
  className: string;
  hint: string;
  image: string;
  accent?: string;
  difficulty?: MemeDifficulty;
}

export interface PredictionResult {
  className: string;
  probability: number;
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

export interface PoseDebugStats {
  allPredictions: PredictionResult[];
  ema: number;
  passed: boolean;
  holdingLift: boolean;
  inGracePeriod: boolean;
  stableCount: number;
  predictMs: number;
}
