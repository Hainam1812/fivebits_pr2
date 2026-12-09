import { POSE_CONFIG } from '../config';
import type { BirdHighScoreData, HighScoreData, PoseSettings } from '../types';

const STORAGE_KEY = 'meme_mimic_highscores_v2';
const BIRD_STORAGE_KEY = 'meme_mimic_bird_highscores_v2';
const POSE_SETTINGS_KEY = 'meme_mimic_pose_settings_v1';

const DEFAULT_SCORES: HighScoreData = {
  clearedMemeIds: [],
  fastestWinSeconds: null,
};

const DEFAULT_BIRD_SCORES: BirdHighScoreData = {
  bestScore: 0,
};

export const DEFAULT_POSE_SETTINGS: PoseSettings = {
  mode: POSE_CONFIG.MODE,
  threshold: POSE_CONFIG.THRESHOLD,
  knnK: POSE_CONFIG.KNN_K,
  usePose: POSE_CONFIG.USE_POSE_LANDMARKER,
  lowPower: false,
  showSkeleton: false,
};

export function loadHighScores(): HighScoreData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SCORES;
    const parsed = JSON.parse(raw) as Partial<HighScoreData>;
    return {
      clearedMemeIds: Array.isArray(parsed.clearedMemeIds)
        ? parsed.clearedMemeIds.filter((id): id is string => typeof id === 'string')
        : [],
      fastestWinSeconds:
        typeof parsed.fastestWinSeconds === 'number' &&
        Number.isFinite(parsed.fastestWinSeconds)
          ? parsed.fastestWinSeconds
          : null,
    };
  } catch {
    return DEFAULT_SCORES;
  }
}

export function saveHighScores(data: HighScoreData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Fallback gracefully to in-memory state when localStorage is blocked
  }
}

export function loadBirdHighScore(): BirdHighScoreData {
  try {
    const raw = window.localStorage.getItem(BIRD_STORAGE_KEY);
    if (!raw) return DEFAULT_BIRD_SCORES;
    const parsed = JSON.parse(raw) as Partial<BirdHighScoreData>;
    return {
      bestScore:
        typeof parsed.bestScore === 'number' &&
        Number.isFinite(parsed.bestScore) &&
        parsed.bestScore >= 0
          ? Math.floor(parsed.bestScore)
          : 0,
    };
  } catch {
    return DEFAULT_BIRD_SCORES;
  }
}

export function saveBirdHighScore(data: BirdHighScoreData): void {
  try {
    window.localStorage.setItem(BIRD_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Fallback gracefully to in-memory state when localStorage is blocked
  }
}

export function loadPoseSettings(): PoseSettings {
  try {
    const raw = window.localStorage.getItem(POSE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_POSE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PoseSettings>;
    const mode =
      parsed.mode === 'hybrid' || parsed.mode === 'rule' || parsed.mode === 'knn'
        ? parsed.mode
        : DEFAULT_POSE_SETTINGS.mode;
    const threshold =
      typeof parsed.threshold === 'number' &&
      Number.isFinite(parsed.threshold) &&
      parsed.threshold >= 0.3 &&
      parsed.threshold <= 0.99
        ? Math.round(parsed.threshold * 100) / 100
        : DEFAULT_POSE_SETTINGS.threshold;
    const knnK =
      typeof parsed.knnK === 'number' &&
      Number.isFinite(parsed.knnK) &&
      parsed.knnK >= 1 &&
      parsed.knnK <= 25
        ? Math.round(parsed.knnK)
        : DEFAULT_POSE_SETTINGS.knnK;
    return {
      mode,
      threshold,
      knnK,
      usePose:
        typeof parsed.usePose === 'boolean'
          ? parsed.usePose
          : DEFAULT_POSE_SETTINGS.usePose,
      lowPower:
        typeof parsed.lowPower === 'boolean'
          ? parsed.lowPower
          : DEFAULT_POSE_SETTINGS.lowPower,
      showSkeleton:
        typeof parsed.showSkeleton === 'boolean'
          ? parsed.showSkeleton
          : DEFAULT_POSE_SETTINGS.showSkeleton,
    };
  } catch {
    return { ...DEFAULT_POSE_SETTINGS };
  }
}

export function savePoseSettings(settings: PoseSettings): void {
  try {
    window.localStorage.setItem(POSE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Fallback gracefully to in-memory state when localStorage is blocked
  }
}
