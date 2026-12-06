import type { HighScoreData } from '../types';

const STORAGE_KEY = 'meme_mimic_highscores_v1';

const DEFAULT_SCORES: HighScoreData = {
  clearedMemeIds: [],
  fastestWinSeconds: null,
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
