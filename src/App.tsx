import { useCallback, useEffect, useMemo, useState } from 'react';
import { BeatGame } from './components/BeatGame';
import { BirdGame } from './components/BirdGame';
import { GameScreen } from './components/GameScreen';
import { MemeSelect } from './components/MemeSelect';
import { PixelBackground } from './components/PixelBackground';
import { PixelButton } from './components/PixelButton';
import { PixelBackIcon, PixelTrophyIcon } from './components/PixelIcons';
import { PoseSettingsDrawer } from './components/PoseSettingsDrawer';
import { Sidebar } from './components/Sidebar';
import { SoundToggle } from './components/SoundToggle';
import { ThemeProvider } from './components/ThemeProvider';
import { ThemeToggle } from './components/ThemeToggle';
import { TitleScreen } from './components/TitleScreen';
import { MEMES } from './config';
import { usePoseEngine } from './hooks/usePoseEngine';
import { poseEngine } from './lib/poseEngine';
import { sfx } from './lib/sfx';
import { loadHighScores, saveHighScores } from './lib/storage';
import type { GameMode, HighScoreData, MemeItem, PoseId, ScreenState } from './types';

function MemeMimicApp() {
  const [mode, setMode] = useState<GameMode>('mimic');
  const [pendingMode, setPendingMode] = useState<GameMode | null>(null);
  const [isBirdActive, setIsBirdActive] = useState(false);
  const [isBeatActive, setIsBeatActive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [screen, setScreen] = useState<ScreenState>('TITLE');
  const [selectedMeme, setSelectedMeme] = useState<MemeItem | null>(null);
  const [lastSelectedMemeId, setLastSelectedMemeId] = useState<string | null>(null);
  const [selectedVariantByPose, setSelectedVariantByPose] = useState<Record<PoseId, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  });
  const [muted, setMuted] = useState(false);
  const [highScores, setHighScores] = useState<HighScoreData>(() => loadHighScores());

  const modelState = usePoseEngine();

  const debugMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === '1';
  }, []);

  const isRoundActive =
    (mode === 'mimic' && screen === 'PLAYING') ||
    (mode === 'bird' && isBirdActive) ||
    (mode === 'beat' && isBeatActive);

  // Tắt camera ngay khi rời hẳn các game / unmount
  useEffect(() => {
    return () => {
      poseEngine.stop();
      poseEngine.stopCamera();
    };
  }, []);

  const performModeSwitch = useCallback((nextMode: GameMode) => {
    setPendingMode(null);
    setIsBirdActive(false);
    setIsBeatActive(false);
    setSelectedMeme(null);
    if (nextMode === 'mimic') {
      setScreen((prev) => (prev === 'PLAYING' ? 'SELECT' : prev));
    }
    setMode(nextMode);
  }, []);

  const handleRequestModeChange = useCallback(
    (nextMode: GameMode) => {
      if (nextMode === mode) return;
      if (isRoundActive) {
        setPendingMode(nextMode);
        return;
      }
      performModeSwitch(nextMode);
    },
    [mode, isRoundActive, performModeSwitch]
  );

  // Global keyboard shortcut: M to toggle sound, Escape to dismiss leave confirmation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (e.code === 'Escape' && pendingMode) {
        e.preventDefault();
        setPendingMode(null);
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        setMuted((prev) => {
          const next = !prev;
          sfx.setMuted(next);
          if (!next) {
            sfx.playClick();
          }
          return next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingMode]);

  const handleStart = useCallback(() => {
    void modelState.ensureModelLoaded();
    setScreen('SELECT');
  }, [modelState]);

  const handleSelectMeme = useCallback((meme: MemeItem) => {
    setSelectedMeme(meme);
    setLastSelectedMemeId(meme.id);
    setScreen('PLAYING');
  }, []);

  const handleChangeVariant = useCallback((poseId: PoseId, nextIndex: number) => {
    setSelectedVariantByPose((prev) => ({
      ...prev,
      [poseId]: nextIndex,
    }));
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

  const clearedCount = highScores.clearedMemeIds.filter((id) =>
    MEMES.some((m) => m.id === id)
  ).length;

  return (
    <div className="relative min-h-screen flex flex-col overflow-x-hidden">
      <PixelBackground />

      {/* Top Header */}
      <header className="relative z-20 w-full border-b border-[var(--border-subtle)] bg-[var(--bg-header)]">
        <div className="max-w-7xl mx-auto px-4 py-3.5 min-h-[68px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            {mode === 'mimic' && screen !== 'TITLE' ? (
              <PixelButton variant="outline" size="sm" onClick={handleBack}>
                <PixelBackIcon size={16} />
                <span>{screen === 'PLAYING' ? 'ĐỔI POSE' : 'TRANG CHỦ'}</span>
              </PixelButton>
            ) : (
              <span className="font-display font-extrabold text-base sm:text-lg text-[var(--accent-primary)] whitespace-nowrap">
                {mode === 'bird'
                  ? 'MEME BIRD'
                  : mode === 'beat'
                    ? 'MEME BEAT'
                    : 'MEME MIMIC'}
              </span>
            )}
          </div>

          {mode === 'mimic' && screen !== 'TITLE' && (
            <div className="hidden lg:flex items-center gap-4 font-body font-semibold text-sm text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-2 text-[var(--accent-primary)]">
                <PixelTrophyIcon size={17} />
                <span>ĐẠT:</span>
                <span className="font-numeric text-xs">
                  {clearedCount}/{MEMES.length}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-2">
                <span>KỶ LỤC:</span>
                <span className="font-numeric text-xs text-[var(--text-primary)]">
                  {highScores.fastestWinSeconds !== null
                    ? `${highScores.fastestWinSeconds.toFixed(1)}s`
                    : '--'}
                </span>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <SoundToggle muted={muted} onToggle={() => setMuted((m) => !m)} />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Shell: Sidebar (Desktop Left / Mobile Bottom) + Mode Content */}
      <div className="relative z-10 flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto">
        <Sidebar
          activeMode={mode}
          onSelectMode={handleRequestModeChange}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="flex-1 min-w-0 pb-20 md:pb-4">
          <div key={mode} className="animate-mode-enter">
            {mode === 'mimic' ? (
              <>
                {screen === 'TITLE' && (
                  <TitleScreen
                    highScores={highScores}
                    threshold={modelState.settings.threshold}
                    onStart={handleStart}
                  />
                )}

                {screen === 'SELECT' && (
                  <MemeSelect
                    highScores={highScores}
                    modelState={modelState}
                    selectedMemeId={lastSelectedMemeId}
                    selectedVariants={selectedVariantByPose}
                    onChangeVariant={handleChangeVariant}
                    onSelectMeme={handleSelectMeme}
                  />
                )}

                {screen === 'PLAYING' && selectedMeme && (
                  <GameScreen
                    meme={selectedMeme}
                    variantIndex={selectedVariantByPose[selectedMeme.poseId] ?? 0}
                    onChangeVariant={(nextIdx) =>
                      handleChangeVariant(selectedMeme.poseId, nextIdx)
                    }
                    modelState={modelState}
                    debugMode={debugMode}
                    onWin={handleWin}
                    onChangeMeme={() => {
                      setSelectedMeme(null);
                      setScreen('SELECT');
                    }}
                  />
                )}
              </>
            ) : mode === 'bird' ? (
              <BirdGame
                modelState={modelState}
                debugMode={debugMode}
                shortcutsDisabled={Boolean(pendingMode) || settingsOpen}
                onActivePlayChange={setIsBirdActive}
                onExitToMimic={() => handleRequestModeChange('mimic')}
              />
            ) : (
              <BeatGame
                modelState={modelState}
                debugMode={debugMode}
                muted={muted}
                shortcutsDisabled={Boolean(pendingMode) || settingsOpen}
                onActivePlayChange={setIsBeatActive}
                onExitToMimic={() => handleRequestModeChange('mimic')}
              />
            )}
          </div>
        </main>
      </div>

      {/* Recognition Settings Drawer */}
      <PoseSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        modelState={modelState}
      />

      {/* Game-Styled Confirmation Modal when switching modes mid-round */}
      {pendingMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-round-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070A15]/75"
        >
          <div className="theme-panel p-6 max-w-sm w-full text-center flex flex-col gap-4 animate-soft-zoom">
            <h2
              id="leave-round-title"
              className="font-display font-extrabold text-xl sm:text-2xl text-[var(--accent-primary)]"
            >
              Rời lượt chơi?
            </h2>
            <p className="font-body font-medium text-sm text-[var(--text-secondary)]">
              Lượt chơi hiện tại đang diễn ra. Nếu chuyển sang chế độ{' '}
              <span className="text-[var(--text-primary)] font-bold">
                {pendingMode === 'bird'
                  ? 'Meme Bird'
                  : pendingMode === 'beat'
                    ? 'Meme Beat'
                    : 'Mimic Challenge'}
              </span>
              , tiến độ lượt này sẽ được đặt lại.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <PixelButton
                variant="outline"
                size="sm"
                onClick={() => setPendingMode(null)}
                className="w-full sm:w-auto"
              >
                TIẾP TỤC CHƠI
              </PixelButton>
              <PixelButton
                variant="gold"
                size="sm"
                onClick={() => performModeSwitch(pendingMode)}
                className="w-full sm:w-auto"
              >
                CHUYỂN CHẾ ĐỘ
              </PixelButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <MemeMimicApp />
    </ThemeProvider>
  );
}
