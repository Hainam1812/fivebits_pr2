import React from 'react';
import { POSE_CONFIG } from '../config';
import type { GameResult } from '../types';
import { PixelButton } from './PixelButton';
import {
  NavyCheckIcon,
  NavyXIcon,
  PixelCheckIcon,
  PixelXIcon,
} from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface ResultOverlayProps {
  result: GameResult;
  memeLabel: string;
  threshold?: number;
  holdFrames?: number;
  onReplay: () => void;
  onChangeMeme: () => void;
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', dur: '2.1s', pixelColor: '#34D3A0', navyColor: '#34D399' },
  { left: '16%', delay: '0.3s', dur: '1.9s', pixelColor: '#E8C27A', navyColor: '#FBBF24' },
  { left: '25%', delay: '0.6s', dur: '2.3s', pixelColor: '#62B6F7', navyColor: '#38BDF8' },
  { left: '34%', delay: '0.15s', dur: '2.0s', pixelColor: '#A99BFF', navyColor: '#C084FC' },
  { left: '44%', delay: '0.45s', dur: '2.4s', pixelColor: '#34D3A0', navyColor: '#34D399' },
  { left: '53%', delay: '0.2s', dur: '1.8s', pixelColor: '#E8C27A', navyColor: '#FBBF24' },
  { left: '63%', delay: '0.5s', dur: '2.2s', pixelColor: '#62B6F7', navyColor: '#EC4899' },
  { left: '72%', delay: '0.1s', dur: '2.0s', pixelColor: '#FF8C6B', navyColor: '#FB923C' },
  { left: '82%', delay: '0.4s', dur: '2.3s', pixelColor: '#34D3A0', navyColor: '#34D399' },
  { left: '91%', delay: '0.25s', dur: '1.9s', pixelColor: '#E8C27A', navyColor: '#38BDF8' },
];

export const ResultOverlay: React.FC<ResultOverlayProps> = ({
  result,
  memeLabel,
  threshold = POSE_CONFIG.THRESHOLD,
  holdFrames = 5,
  onReplay,
  onChangeMeme,
}) => {
  const { theme } = useTheme();
  const { won, elapsedSeconds, finalProbability, maxProbability } = result;
  const thresholdPct = Math.round(threshold * 100);

  return (
    <div
      className={[
        'fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070A15]/80',
        theme === 'navy' ? 'backdrop-blur-sm' : '',
        !won ? 'animate-screen-shake' : '',
      ].join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={won ? 'Kết quả chiến thắng' : 'Kết quả hết giờ'}
    >
      {/* Win Confetti (Square pixels in Pixel theme, glowing circles in Navy theme) */}
      {won && (
        <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          {CONFETTI_PIECES.map((piece, i) => (
            <div
              key={i}
              className={[
                'absolute top-0 animate-confetti',
                theme === 'pixel'
                  ? 'w-3 h-3 border border-[#070A15]'
                  : 'w-3 h-3 rounded-full shadow-[0_0_10px_currentColor]',
              ].join(' ')}
              style={
                {
                  left: piece.left,
                  backgroundColor: theme === 'pixel' ? piece.pixelColor : piece.navyColor,
                  color: piece.navyColor,
                  animationDelay: piece.delay,
                  '--dur': piece.dur,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Result Modal */}
      <div
        className={[
          'theme-panel relative w-full max-w-md p-6 sm:p-8 text-center flex flex-col items-center gap-5',
          won ? '!border-[var(--accent-success)]' : '!border-[var(--accent-danger)]',
          theme === 'navy'
            ? won
              ? 'shadow-[0_12px_40px_rgba(0,0,0,0.5),0_0_32px_rgba(52,211,153,0.28)]'
              : 'shadow-[0_12px_40px_rgba(0,0,0,0.5),0_0_32px_rgba(255,77,77,0.28)]'
            : '',
        ].join(' ')}
      >
        {/* Status Icon (Zero emoji / Unicode) */}
        <div className={theme === 'pixel' ? 'animate-pixel-pop' : 'animate-soft-zoom'}>
          {theme === 'pixel' ? (
            won ? (
              <PixelCheckIcon size={84} />
            ) : (
              <PixelXIcon size={84} />
            )
          ) : won ? (
            <NavyCheckIcon size={84} />
          ) : (
            <NavyXIcon size={84} />
          )}
        </div>

        {/* Title */}
        <div>
          <p className="font-body font-semibold text-sm sm:text-base text-[var(--text-secondary)] mb-1">
            {memeLabel}
          </p>
          <h2
            className={[
              'font-display font-extrabold text-3xl sm:text-4xl leading-tight',
              won ? 'text-[var(--accent-success)]' : 'text-[var(--accent-danger)]',
            ].join(' ')}
          >
            {won ? 'HOÀN HẢO!' : 'HẾT GIỜ!'}
          </h2>
        </div>

        {/* Stats */}
        <div className="w-full theme-subpanel px-4 py-4">
          {won ? (
            <p className="font-display font-bold text-base sm:text-lg text-[var(--text-primary)] leading-relaxed">
              ĐẠT sau{' '}
              <span className="font-numeric text-xs sm:text-sm text-[var(--accent-primary)]">
                {elapsedSeconds.toFixed(1)}s
              </span>{' '}
              –{' '}
              <span className="font-numeric text-xs sm:text-sm text-[var(--accent-success)]">
                {(finalProbability * 100).toFixed(1)}%
              </span>
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="font-body font-medium text-sm sm:text-base text-[var(--text-secondary)]">
                Chưa giữ đủ {holdFrames} nhịp đạt ngưỡng {thresholdPct}%
              </p>
              <p className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)]">
                CAO NHẤT:{' '}
                <span className="font-numeric text-xs sm:text-sm text-[var(--accent-primary)]">
                  {(maxProbability * 100).toFixed(1)}%
                </span>
              </p>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full mt-1">
          <PixelButton
            variant="gold"
            size="md"
            onClick={onReplay}
            className="w-full sm:w-auto"
          >
            CHƠI LẠI
          </PixelButton>
          <PixelButton
            variant="primary"
            size="md"
            onClick={onChangeMeme}
            className="w-full sm:w-auto"
          >
            ĐỔI POSE KHÁC
          </PixelButton>
        </div>
      </div>
    </div>
  );
};
