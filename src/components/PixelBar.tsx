import React from 'react';
import { THRESHOLD } from '../config';
import { useTheme } from './ThemeProvider';

interface PixelBarProps {
  value: number; // 0 to 1
  threshold?: number; // 0 to 1
  label?: string;
  showThreshold?: boolean;
  mode?: 'similarity' | 'loading';
}

export const PixelBar: React.FC<PixelBarProps> = ({
  value,
  threshold = THRESHOLD,
  label,
  showThreshold = true,
  mode = 'similarity',
}) => {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(1, value));
  const percent = clamped * 100;
  const thresholdPercent = Math.round(threshold * 100);
  const totalSegments = 20;
  const activeSegments = Math.round(clamped * totalSegments);
  const isPass = clamped >= threshold;
  const isWarm = clamped >= threshold * 0.65 && !isPass;

  const statusLabel =
    mode === 'loading'
      ? `${Math.round(percent)}%`
      : isPass
        ? 'ĐẠT NGƯỠNG!'
        : isWarm
          ? 'GẦN ĐẠT...'
          : 'TIẾP TỤC!';

  const getPixelSegmentBg = (active: boolean) => {
    if (!active) return 'bg-[#0C1020]';
    if (mode === 'loading') return 'bg-[#62B6F7]';
    if (isPass) return 'bg-[#34D3A0]';
    if (isWarm) return 'bg-[#E8C27A]';
    return 'bg-[#34D3A0]/75';
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <span
          className={[
            'font-display font-bold text-sm sm:text-base text-[var(--text-primary)]',
            theme === 'navy' ? 'uppercase tracking-[0.07em] text-xs sm:text-sm' : '',
          ].join(' ')}
        >
          {label ?? 'ĐỘ GIỐNG'}
        </span>

        <div className="flex items-center gap-3">
          {mode !== 'loading' && (
            <span
              className={[
                'font-display font-bold text-xs sm:text-sm',
                isPass
                  ? 'text-[var(--accent-success)]'
                  : isWarm
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)]',
              ].join(' ')}
            >
              {statusLabel}
            </span>
          )}
          <span className="font-numeric text-xs sm:text-sm text-[var(--accent-primary)]">
            {percent.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Bar Track: Segmented XP blocks in Pixel, Smooth Gradient Bar in Navy */}
      {theme === 'pixel' ? (
        <div className="relative p-1.5 bg-[#0C1020] border-[3px] border-[#070A15] rounded-[8px] shadow-[3px_4px_0_#070A15]">
          <div className="grid grid-cols-20 gap-1 h-6 sm:h-7">
            {Array.from({ length: totalSegments }).map((_, idx) => {
              const active = idx < activeSegments;
              return (
                <div
                  key={idx}
                  className={[
                    'h-full rounded-[2px] transition-colors duration-100',
                    getPixelSegmentBg(active),
                  ].join(' ')}
                />
              );
            })}
          </div>

          {showThreshold && (
            <div
              className="absolute top-[-3px] bottom-[-3px] w-1 bg-[#E8C27A] border-x border-[#070A15] pointer-events-none"
              style={{ left: `${thresholdPercent}%` }}
              aria-hidden="true"
            >
              <div className="absolute -top-6 -translate-x-1/2 font-numeric text-[9px] text-[#070A15] bg-[#E8C27A] px-1.5 py-0.5 rounded-[4px] border-2 border-[#070A15] whitespace-nowrap">
                {thresholdPercent}%
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="relative h-5 sm:h-6 w-full rounded-full bg-[#0B1126] border border-[rgba(148,163,255,0.22)] p-1 overflow-visible">
          <div className="w-full h-full rounded-full overflow-hidden">
            <div
              className="w-full h-full rounded-full origin-left transition-transform duration-150 ease-out"
              style={{
                transform: `scaleX(${clamped})`,
                background: isPass
                  ? 'linear-gradient(90deg, #10B981 0%, #34D399 100%)'
                  : 'linear-gradient(90deg, #14B8A6 0%, #38BDF8 100%)',
              }}
            />
          </div>

          {showThreshold && (
            <div
              className="absolute -top-1 -bottom-1 w-0.5 bg-[#FBBF24] pointer-events-none"
              style={{ left: `${thresholdPercent}%` }}
              aria-hidden="true"
            >
              <div className="absolute -top-6 -translate-x-1/2 font-numeric font-bold text-[11px] text-[#0B1126] bg-[#FBBF24] px-2 py-0.5 rounded-full whitespace-nowrap shadow-sm">
                {thresholdPercent}%
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
