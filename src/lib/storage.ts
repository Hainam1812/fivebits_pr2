import type { BirdHighScoreData, HighScoreData } from '../types';

const STORAGE_KEY = 'meme_mimic_highscores_v1';
const BIRD_STORAGE_KEY = 'meme_mimic_bird_highscores_v1';

const DEFAULT_SCORES: HighScoreData = {
  clearedMemeIds: [],
  fastestWinSeconds: null,
};

const DEFAULT_BIRD_SCORES: BirdHighScoreData = {
  bestScore: 0,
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
