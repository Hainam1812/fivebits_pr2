import React from 'react';
import { THRESHOLD } from '../config';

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
  const clamped = Math.max(0, Math.min(1, value));
  const percent = clamped * 100;
  const thresholdPercent = Math.round(threshold * 100);
  const totalSegments = 20;
  const activeSegments = Math.round(clamped * totalSegments);
  const isPass = clamped >= threshold;
  const isWarm = clamped >= threshold * 0.65 && !isPass;

  const getSegmentColor = (index: number, active: boolean) => {
    if (!active) return 'bg-[#120a24]';
    if (mode === 'loading') return 'bg-[#4dd0e1]';
    if (isPass) return 'bg-[#3ddc84]';
    if (isWarm || index >= Math.floor(totalSegments * 0.5)) return 'bg-[#ffd23f]';
    return 'bg-[#ff4d4d]';
  };

  const statusLabel =
    mode === 'loading'
      ? `${Math.round(percent)}%`
      : isPass
        ? 'ĐẠT NGƯỠNG!'
        : isWarm
          ? 'GẦN ĐẠT...'
          : 'TIẾP TỤC!';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="font-pixel text-[10px] sm:text-xs text-[#f8f7ff] tracking-wide">
          {label ?? 'ĐỘ GIỐNG'}
        </span>
        <div className="flex items-center gap-3">
          <span
            className={[
              'font-pixel text-[10px] sm:text-xs',
              mode === 'loading'
                ? 'text-[#4dd0e1]'
                : isPass
                  ? 'text-[#3ddc84]'
                  : isWarm
                    ? 'text-[#ffd23f]'
                    : 'text-[#b8aee0]',
            ].join(' ')}
          >
            {statusLabel}
          </span>
          <span className="font-pixel text-xs sm:text-sm text-[#ffd23f] tabular-nums">
            {percent.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* HP Bar Container */}
      <div className="relative p-1.5 bg-[#0e0720] border-4 border-t-[#090414] border-l-[#090414] border-r-[#5941ab] border-b-[#6c53c2] shadow-[4px_4px_0_#000000]">
        <div className="grid grid-cols-20 gap-1 h-6 sm:h-7">
          {Array.from({ length: totalSegments }).map((_, idx) => {
            const active = idx < activeSegments;
            return (
              <div
                key={idx}
                className={[
                  'h-full transition-colors duration-100',
                  getSegmentColor(idx, active),
                  active ? 'shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]' : '',
                ].join(' ')}
              />
            );
          })}
        </div>

        {/* 75% Threshold Marker */}
        {showThreshold && (
          <div
            className="absolute top-0 bottom-0 w-1 bg-[#f8f7ff] shadow-[2px_0_0_#000000] pointer-events-none"
            style={{ left: `${thresholdPercent}%` }}
            aria-hidden="true"
          >
            <div className="absolute -top-6 -translate-x-1/2 font-pixel text-[9px] text-[#f8f7ff] bg-[#1a1033] px-1 border border-[#4dd0e1] whitespace-nowrap">
              {thresholdPercent}%
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
