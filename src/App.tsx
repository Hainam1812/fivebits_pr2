import { useCallback, useMemo, useState } from 'react';
import { GameScreen } from './components/GameScreen';
import { MemeSelect } from './components/MemeSelect';
import { PixelBackground } from './components/PixelBackground';
import { PixelButton } from './components/PixelButton';
import { PixelBackIcon, PixelTrophyIcon } from './components/PixelIcons';
import { SoundToggle } from './components/SoundToggle';
import { TitleScreen } from './components/TitleScreen';
import { MEMES } from './config';
import { useTeachableModel } from './hooks/useTeachableModel';
import { loadHighScores, saveHighScores } from './lib/storage';
import type { HighScoreData, MemeItem, ScreenState } from './types';

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('TITLE');
  const [selectedMeme, setSelectedMeme] = useState<MemeItem | null>(null);
  const [muted, setMuted] = useState(false);
  const [highScores, setHighScores] = useState<HighScoreData>(() => loadHighScores());

  const modelState = useTeachableModel();

  const debugMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === '1';
  }, []);

  const handleStart = useCallback(() => {
    void modelState.ensureModelLoaded();
    setScreen('SELECT');
  }, [modelState]);

  const handleSelectMeme = useCallback((meme: MemeItem) => {
    setSelectedMeme(meme);
    setScreen('PLAYING');
  }, []);

  const handleWin = useCallback((memeId: string, elapsedSeconds: number) => {
    setHighScores((prev) => {
      const nextCleared = prev.clearedMemeIds.includes(memeId)
        ? prev.clearedMemeIds
        : [...prev.clearedMemeIds, memeId];

      const nextFastest =
        prev.fastestWinSeconds === null || elapsedSeconds < prev.fastestWinSeconds
          ? elapsedSeconds
          : prev.fastestWinSeconds;

      const updated: HighScoreData = {
        clearedMemeIds: nextCleared,
        fastestWinSeconds: nextFastest,
      };
      saveHighScores(updated);
      return updated;
    });
  }, []);

  const handleBack = useCallback(() => {
    if (screen === 'PLAYING') {
      setSelectedMeme(null);
      setScreen('SELECT');
    } else if (screen === 'SELECT') {
      setScreen('TITLE');
    }
  }, [screen]);

  return (
    <div className="relative min-h-screen flex flex-col overflow-x-hidden">
      <PixelBackground />

      {/* Top Arcade Header */}
      <header className="relative z-20 w-full max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          {screen === 'TITLE' ? (
            <span className="font-pixel text-xs sm:text-sm text-[#ffd23f] whitespace-nowrap">
              MEME MIMIC
            </span>
          ) : (
            <PixelButton variant="purple" size="sm" onClick={handleBack}>
              <PixelBackIcon size={16} />
              <span>{screen === 'PLAYING' ? 'ĐỔI MEME' : 'TRANG CHỦ'}</span>
            </PixelButton>
          )}
        </div>

        {screen !== 'TITLE' && (
          <div className="hidden md:flex items-center gap-4 font-vt text-xl text-[#b8aee0]">
            <span className="inline-flex items-center gap-2 text-[#ffd23f]">
              <PixelTrophyIcon size={18} />
              ĐẠT: {highScores.clearedMemeIds.length}/{MEMES.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              KỶ LỤC:{' '}
              {highScores.fastestWinSeconds !== null
                ? `${highScores.fastestWinSeconds.toFixed(1)}s`
                : '--'}
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <SoundToggle muted={muted} onToggle={() => setMuted((m) => !m)} />
        </div>
      </header>

      {/* Main Screen Router */}
      <main className="relative z-10 flex-1">
        {screen === 'TITLE' && (
          <TitleScreen highScores={highScores} onStart={handleStart} />
        )}

        {screen === 'SELECT' && (
          <MemeSelect
            highScores={highScores}
            modelState={modelState}
            onSelectMeme={handleSelectMeme}
          />
        )}

        {screen === 'PLAYING' && selectedMeme && (
          <GameScreen
            meme={selectedMeme}
            modelState={modelState}
            debugMode={debugMode}
            onWin={handleWin}
            onChangeMeme={() => {
              setSelectedMeme(null);
              setScreen('SELECT');
            }}
          />
        )}
      </main>
    </div>
  );
}
