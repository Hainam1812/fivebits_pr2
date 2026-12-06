export type ScreenState = 'TITLE' | 'SELECT' | 'PLAYING';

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
