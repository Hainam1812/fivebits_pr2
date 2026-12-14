import React from 'react';
import { MEMES, POSE_CONFIG } from '../config';
import type { HighScoreData } from '../types';
import { PixelButton } from './PixelButton';
import { PixelTrophyIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface TitleScreenProps {
  highScores: HighScoreData;
  threshold?: number;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  highScores,
  threshold = POSE_CONFIG.THRESHOLD,
  onStart,
}) => {
  const { theme } = useTheme();
  const isPixel = theme === 'pixel';
  const clearedCount = highScores.clearedMemeIds.filter((id) =>
    MEMES.some((m) => m.id === id)
  ).length;
  const thresholdPct = Math.round(threshold * 100);

  return (
    <section className="relative z-10 flex flex-col items-center justify-center min-h-[calc(100vh-88px)] px-4 py-8 text-center">
      <div className="w-full max-w-2xl flex flex-col items-center">
        {/* Kicker / Tagline */}
        <p
          className={[
            'mb-4',
            isPixel
              ? 'font-numeric text-xs text-[var(--sky)] tracking-[0.08em]'
              : 'font-display font-bold text-xs sm:text-sm text-[#C4B5FD] uppercase tracking-[0.08em]',
          ].join(' ')}
        >
          {isPixel
            ? 'MEDIAPIPE AI · 30S CHALLENGE'
            : 'NHẬN DIỆN BIỂU CẢM & CỬ CHỈ VỚI MEDIAPIPE'}
        </p>

        {/* Main Hero Card */}
        <div
          style={
            isPixel
              ? ({ '--frame-color': 'var(--gold)' } as React.CSSProperties)
              : undefined
          }
          className="theme-panel px-6 py-8 sm:px-12 sm:py-10 mb-8 w-full"
        >
          <h1
            className={[
              'hero-logo-text font-bold select-none',
              isPixel
                ? 'text-[clamp(1.3rem,4.2vw,3.15rem)] leading-[1.28]'
                : 'text-4xl sm:text-6xl md:text-7xl leading-none tracking-tight',
            ].join(' ')}
          >
            MEME MIMIC
          </h1>
          <p className="font-body font-semibold text-base sm:text-lg text-[var(--muted)] mt-5 max-w-lg mx-auto leading-relaxed">
            Bắt chước biểu cảm khuôn mặt và động tác tay trước camera trong 30 giây. Giữ độ giống từ{' '}
            <span className="font-numeric text-xs sm:text-sm text-[var(--gold)]">
              {thresholdPct}%
            </span>{' '}
            trở lên qua chuỗi khung hình ổn định để chiến thắng!
          </p>
        </div>

        {/* Blinking PRESS START in Pixel; Subtle Tagline in Navy */}
        {isPixel ? (
          <p className="font-numeric text-xs sm:text-sm text-[var(--green)] tracking-[0.08em] mb-5 animate-pixel-blink">
            PRESS START
          </p>
        ) : (
          <p className="font-display font-semibold text-xs uppercase tracking-[0.08em] text-[#C4B5FD] mb-4">
            SẴN SÀNG THỬ THÁCH 30 GIÂY
          </p>
        )}

        {/* Primary CTA */}
        <PixelButton variant="start" size="lg" onClick={onStart}>
          <span className={isPixel ? 'font-numeric text-sm sm:text-base' : ''}>
            START
          </span>
        </PixelButton>

        {/* High Score Summary (Unboxed clean metadata) */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4 text-sm sm:text-base text-[var(--muted)] font-body font-semibold">
          <span className="inline-flex items-center gap-2">
            <PixelTrophyIcon size={18} />
            <span>ĐÃ CHINH PHỤC:</span>
            <span className="font-numeric text-xs sm:text-sm text-[var(--gold)]">
              {clearedCount}/{MEMES.length}
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-2">
            <span>KỶ LỤC NHANH NHẤT:</span>
            <span className="font-numeric text-xs sm:text-sm text-[var(--gold)]">
              {highScores.fastestWinSeconds !== null
                ? `${highScores.fastestWinSeconds.toFixed(1)}s`
                : '--'}
            </span>
          </span>
        </div>

        {/* Privacy Notice */}
        <p className="mt-8 font-body font-medium text-sm sm:text-base text-[var(--muted)] max-w-md leading-relaxed">
          Mọi xử lý chạy trên trình duyệt, không lưu hay gửi ảnh/video đi đâu cả (model chỉ được tải từ CDN).
        </p>
      </div>
    </section>
  );
};
