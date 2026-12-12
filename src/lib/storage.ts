import { PERF_CONFIG, POSE_CONFIG } from '../config';
import type { BirdHighScoreData, HighScoreData, PoseSettings } from '../types';

const STORAGE_KEY = 'meme_mimic_highscores_v3';
const BIRD_STORAGE_KEY = 'meme_mimic_bird_highscores_v3';
const POSE_SETTINGS_KEY = 'meme_mimic_pose_settings_v2';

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
  priority: PERF_CONFIG.PRIORITY_DEFAULT,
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
    const priority =
      parsed.priority === 'smooth' || parsed.priority === 'responsive'
        ? parsed.priority
        : DEFAULT_POSE_SETTINGS.priority;
    return {
      mode,
      threshold,
      knnK,
      priority,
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

// =====================================================================
// MEME BEAT Storage (tách biệt hoàn toàn khỏi Mimic & Bird)
// =====================================================================

import { BEAT_CONFIG } from '../config';
import type {
  BeatDifficulty,
  BeatHighScoreEntry,
  BeatHighScoresMap,
  BeatRank,
  BeatSettings,
} from '../types';

const BEAT_HIGHSCORES_KEY = 'meme_mimic_beat_highscores_v1';
const BEAT_SETTINGS_KEY = 'meme_mimic_beat_settings_v1';

export const DEFAULT_BEAT_SETTINGS: BeatSettings = {
  scrollDir: 'up',
  volume: 0.75,
  defaultDifficulty: 'easy',
  screenShake: true,
  audioOffsetMs: 0,
};

export function makeBeatScoreKey(songId: string, difficulty: BeatDifficulty): string {
  return `${songId}::${difficulty}`;
}

export function loadBeatHighScores(): BeatHighScoresMap {
  try {
    const raw = window.localStorage.getItem(BEAT_HIGHSCORES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<BeatHighScoreEntry>>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: BeatHighScoresMap = {};
    for (const k of Object.keys(parsed)) {
      const entry = parsed[k];
      if (!entry || typeof entry !== 'object') continue;
      const rank: BeatRank =
        entry.rank === 'S' ||
        entry.rank === 'A' ||
        entry.rank === 'B' ||
        entry.rank === 'C' ||
        entry.rank === 'D'
          ? entry.rank
          : 'D';
      clean[k] = {
        score:
          typeof entry.score === 'number' && Number.isFinite(entry.score) && entry.score >= 0
            ? Math.floor(entry.score)
            : 0,
        accuracy:
          typeof entry.accuracy === 'number' &&
          Number.isFinite(entry.accuracy) &&
          entry.accuracy >= 0 &&
          entry.accuracy <= 100
            ? Math.round(entry.accuracy * 10) / 10
            : 0,
        rank,
        maxCombo:
          typeof entry.maxCombo === 'number' &&
          Number.isFinite(entry.maxCombo) &&
          entry.maxCombo >= 0
            ? Math.floor(entry.maxCombo)
            : 0,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBeatHighScores(map: BeatHighScoresMap): void {
  try {
    window.localStorage.setItem(BEAT_HIGHSCORES_KEY, JSON.stringify(map));
  } catch {
    // Fallback gracefully to in-memory state when localStorage is blocked
  }
}

export function saveBeatHighScore(
  songId: string,
  difficulty: BeatDifficulty,
  entry: BeatHighScoreEntry
): BeatHighScoresMap {
  const map = loadBeatHighScores();
  const key = makeBeatScoreKey(songId, difficulty);
  const prev = map[key];
  if (!prev || entry.score > prev.score) {
    map[key] = entry;
    saveBeatHighScores(map);
  }
  return map;
}

export function loadBeatSettings(): BeatSettings {
  try {
    const raw = window.localStorage.getItem(BEAT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_BEAT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<BeatSettings>;
    const scrollDir = parsed.scrollDir === 'down' ? 'down' : 'up';
    const volume =
      typeof parsed.volume === 'number' &&
      Number.isFinite(parsed.volume) &&
      parsed.volume >= 0 &&
      parsed.volume <= 1
        ? Math.round(parsed.volume * 100) / 100
        : DEFAULT_BEAT_SETTINGS.volume;
    const defaultDifficulty: BeatDifficulty =
      parsed.defaultDifficulty === 'easy' ||
      parsed.defaultDifficulty === 'normal' ||
      parsed.defaultDifficulty === 'hard'
        ? parsed.defaultDifficulty
        : DEFAULT_BEAT_SETTINGS.defaultDifficulty;
    const screenShake =
      typeof parsed.screenShake === 'boolean'
        ? parsed.screenShake
        : DEFAULT_BEAT_SETTINGS.screenShake;
    const audioOffsetMs =
      typeof parsed.audioOffsetMs === 'number' && Number.isFinite(parsed.audioOffsetMs)
        ? Math.min(
            BEAT_CONFIG.AUDIO_OFFSET_MAX,
            Math.max(BEAT_CONFIG.AUDIO_OFFSET_MIN, Math.round(parsed.audioOffsetMs))
          )
        : DEFAULT_BEAT_SETTINGS.audioOffsetMs;
    return {
      scrollDir,
      volume,
      defaultDifficulty,
      screenShake,
      audioOffsetMs,
    };
  } catch {
    return { ...DEFAULT_BEAT_SETTINGS };
  }
}

export function saveBeatSettings(settings: BeatSettings): void {
  try {
    window.localStorage.setItem(BEAT_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Fallback gracefully to in-memory state when localStorage is blocked
  }
}
