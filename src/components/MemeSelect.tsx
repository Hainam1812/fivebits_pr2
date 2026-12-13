import React, { useState } from 'react';
import {
  MEMES,
  resolveMemeAccent,
  resolveMemeDifficulty,
} from '../config';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { getMemeVariantAt, getMemeVariants } from '../lib/memeAssets';
import { sfx } from '../lib/sfx';
import type { HighScoreData, MemeDifficulty, MemeItem, PoseId, ThemeName } from '../types';
import { MemeImg } from './MemeImg';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import { PixelCheckIcon, PixelWarningIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface MemeSelectProps {
  highScores: HighScoreData;
  modelState: PoseEngineHookState;
  selectedMemeId?: string | null;
  selectedVariants?: Record<PoseId, number>;
  onChangeVariant?: (poseId: PoseId, nextIndex: number) => void;
  onSelectMeme: (meme: MemeItem) => void;
}

interface MemeCardProps {
  meme: MemeItem;
  index: number;
  theme: ThemeName;
  isCleared: boolean;
  isSelected: boolean;
  variantIndex: number;
  onChangeVariant?: (poseId: PoseId, nextIndex: number) => void;
  onSelect: (meme: MemeItem) => void;
}

const DIFFICULTY_PILL_CLASSES: Record<MemeDifficulty, string> = {
  Easy: 'bg-[#34D3A0]/15 text-[#34D3A0] border-[#34D3A0]/50',
  Normal: 'bg-[#62B6F7]/15 text-[#62B6F7] border-[#62B6F7]/50',
  Hard: 'bg-[#FF4D4D]/15 text-[#FF4D4D] border-[#FF4D4D]/50',
};

const MemeSelectCard: React.FC<MemeCardProps> = ({
  meme,
  index,
  theme,
  isCleared,
  isSelected,
  variantIndex,
  onChangeVariant,
  onSelect,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const accentStyle = resolveMemeAccent(meme, index, theme);
  const difficulty = resolveMemeDifficulty(meme);
  const variants = getMemeVariants(meme);
  const hasMultipleVariants = variants.length > 1;
  const safeIndex = ((variantIndex % variants.length) + variants.length) % variants.length;
  const activeVariant = getMemeVariantAt(meme, safeIndex);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.innerWidth < 768) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: -y * 9,
      ry: x * 9,
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const handleStepVariant = (delta: number) => {
    if (!hasMultipleVariants) return;
    sfx.playClick();
    const nextIdx = (safeIndex + delta + variants.length) % variants.length;
    onChangeVariant?.(meme.poseId, nextIdx);
  };

  return (
    <div
      data-selected={isSelected || isCleared ? 'true' : 'false'}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      style={
        {
          transform: `perspective(750px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          '--card-accent': accentStyle.border,
          '--card-glow': accentStyle.glow,
          '--card-glow-strong': accentStyle.glowStrong,
        } as React.CSSProperties
      }
      className={[
        'theme-card group p-4 flex flex-col gap-3 transition-transform duration-150',
        theme === 'pixel'
          ? 'hover:-translate-y-1'
          : 'hover:-translate-y-1',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={() => {
          sfx.playSelect();
          onSelect(meme);
        }}
        className={[
          'w-full text-left flex flex-col gap-3 cursor-pointer rounded-[calc(var(--radius-card)-4px)]',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
        ].join(' ')}
      >
        {/* Top Row: Difficulty Pill + Cleared Status */}
        <div className="flex items-center justify-between gap-2 w-full">
          <span
            className={[
              'theme-pill font-display font-bold text-[11px] uppercase tracking-[0.06em] px-2.5 py-0.5 border',
              DIFFICULTY_PILL_CLASSES[difficulty],
            ].join(' ')}
          >
            {difficulty}
          </span>

          {isCleared ? (
            <span className="inline-flex items-center gap-1 font-display font-bold text-xs text-[var(--accent-success)]">
              <PixelCheckIcon size={15} />
              <span>ĐẠT</span>
            </span>
          ) : (
            <span className="font-numeric text-[10px] text-[var(--text-secondary)]">
              POSE {meme.poseId}
            </span>
          )}
        </div>

        {/* Artwork Frame */}
        <div
          className={[
            'relative w-full aspect-square p-3 flex items-center justify-center overflow-hidden',
            'bg-[var(--bg-canvas)] border-[var(--border-width-sm)] border-[var(--border-subtle)] rounded-[calc(var(--radius-card)-4px)]',
          ].join(' ')}
        >
          <MemeImg
            meme={meme}
            variant={activeVariant}
            className="w-full h-full object-contain transition-transform duration-150 group-hover:scale-105"
          />

          {/* Subtle Scanline Overlay on Unselected/Uncleared Cards in Pixel Theme */}
          {theme === 'pixel' && !isCleared && !isSelected && (
            <div
              className="pixel-scanlines absolute inset-0 pointer-events-none"
              aria-hidden="true"
            />
          )}
        </div>

        {/* Meme Label & Hint */}
        <div className="flex flex-col gap-1.5">
          <h2
            className={[
              'font-display font-bold text-sm sm:text-base leading-snug transition-colors',
              theme === 'pixel' && (isSelected || isCleared)
                ? 'bg-[#E8C27A] text-[#070A15] px-2 py-0.5 rounded-[5px] border-2 border-[#070A15] inline-block w-fit'
                : 'text-[var(--text-primary)]',
            ].join(' ')}
          >
            {meme.label}
          </h2>
          <p className="font-body font-medium text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
            {meme.hint}
          </p>
        </div>
      </button>

      {hasMultipleVariants && (
        <div className="pt-2 mt-auto border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleStepVariant(-1)}
            aria-label={`Ảnh trước cho Pose ${meme.poseId}`}
            className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] font-numeric text-xs cursor-pointer hover:border-[var(--accent-info)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]"
          >
            ‹
          </button>

          <span className="font-numeric text-[11px] text-[var(--text-secondary)] tabular-nums">
            {safeIndex + 1}/{variants.length} ảnh
          </span>

          <button
            type="button"
            onClick={() => handleStepVariant(1)}
            aria-label={`Ảnh tiếp theo cho Pose ${meme.poseId}`}
            className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] font-numeric text-xs cursor-pointer hover:border-[var(--accent-info)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]"
          >
            ›
          </button>
        </div>
      )}
    </div>
  );
};

export const MemeSelect: React.FC<MemeSelectProps> = ({
  highScores,
  modelState,
  selectedMemeId = null,
  selectedVariants,
  onChangeVariant,
  onSelectMeme,
}) => {
  const { theme } = useTheme();

  return (
    <section className="relative z-10 max-w-6xl mx-auto px-4 py-6 sm:py-8">
      <div className="text-center mb-6 sm:mb-8">
        <h1 className="font-display font-extrabold text-2xl sm:text-4xl text-[var(--text-primary)] mb-2">
          CHỌN POSE MỤC TIÊU
        </h1>
        <p className="font-body font-semibold text-base sm:text-lg text-[var(--text-secondary)]">
          Bấm vào một thẻ pose để bật camera và bắt đầu thử thách{' '}
          <span className="font-numeric text-xs sm:text-sm text-[var(--accent-primary)]">
            30s
          </span>
        </p>

        {!modelState.isLoading && !modelState.errorCode && !modelState.hasDataset && (
          <p className="mt-2 inline-block theme-subpanel px-3 py-1 font-body font-semibold text-xs text-[var(--accent-info)]">
            Chưa có dataset, đang dùng luật
          </p>
        )}
      </div>

      {/* Model Loading Progress */}
      {modelState.isLoading && (
        <div className="theme-panel p-4 sm:p-5 mb-6 max-w-xl mx-auto flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-[var(--accent-primary)]">
              {modelState.loadingStatus}
            </span>
            <span className="font-body text-xs text-[var(--text-secondary)]">
              Lần đầu tải hơi lâu
            </span>
          </div>
          <PixelBar
            value={modelState.loadingProgress / 100}
            label="TIẾN TRÌNH MEDIAPIPE"
            showThreshold={false}
            mode="loading"
          />
        </div>
      )}

      {/* Friendly MediaPipe Error Banner */}
      {modelState.errorCode && (
        <div className="theme-alert p-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <PixelWarningIcon size={24} className="mt-0.5" />
            <div>
              <p className="font-display font-bold text-sm sm:text-base text-[var(--accent-warn)] mb-1">
                KHÔNG TẢI ĐƯỢC MEDIAPIPE
              </p>
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-primary)] leading-snug">
                {modelState.errorMessage}
              </p>
            </div>
          </div>
          <PixelButton
            variant="primary"
            size="sm"
            onClick={() => {
              void modelState.retryLoad();
            }}
          >
            THỬ TẢI LẠI
          </PixelButton>
        </div>
      )}

      {/* 5 Pose Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {MEMES.map((meme, index) => (
          <MemeSelectCard
            key={meme.id}
            meme={meme}
            index={index}
            theme={theme}
            isCleared={highScores.clearedMemeIds.includes(meme.id)}
            isSelected={selectedMemeId === meme.id}
            variantIndex={selectedVariants?.[meme.poseId] ?? 0}
            onChangeVariant={onChangeVariant}
            onSelect={onSelectMeme}
          />
        ))}
      </div>
    </section>
  );
};
