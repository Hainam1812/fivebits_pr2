import React from 'react';
import type { HighScoreData } from '../types';
import { MEMES } from '../config';
import { PixelButton } from './PixelButton';
import { PixelTrophyIcon } from './PixelIcons';

interface TitleScreenProps {
  highScores: HighScoreData;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ highScores, onStart }) => {
  const clearedCount = highScores.clearedMemeIds.length;

  return (
    <section className="relative z-10 flex flex-col items-center justify-center min-h-[calc(100vh-88px)] px-4 py-8 text-center">
      <div className="w-full max-w-2xl flex flex-col items-center">
        {/* Retro Arcade Kicker */}
        <p className="font-vt text-xl sm:text-2xl text-[#4dd0e1] tracking-widest mb-4">
          CAMERA AI CHALLENGE · 30S
        </p>

        {/* 3D Extruded Pixel Title */}
        <div className="pixel-box px-6 py-8 sm:px-12 sm:py-10 mb-8 w-full">
          <h1 className="font-pixel text-3xl sm:text-5xl md:text-6xl text-[#ffd23f] leading-tight tracking-wider pixel-title-3d select-none">
            MEME
            <br />
            MIMIC
          </h1>
          <p className="font-vt text-xl sm:text-2xl text-[#f8f7ff] mt-6 max-w-lg mx-auto leading-snug">
            Bắt chước biểu cảm meme trước camera trong 30 giây. Giữ độ giống từ 75% trở lên qua 3 nhịp liên tiếp để chiến thắng!
          </p>
        </div>

        {/* Blinking Press Start */}
        <p className="font-pixel text-xs sm:text-sm text-[#3ddc84] tracking-widest mb-5 animate-pixel-blink">
          PRESS START
        </p>

        {/* Primary Action */}
        <PixelButton variant="yellow" size="lg" onClick={onStart}>
          START
        </PixelButton>

        {/* High Score Summary (Unboxed clean metadata) */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4 text-lg sm:text-xl text-[#b8aee0] font-vt">
          <span className="inline-flex items-center gap-2 text-[#ffd23f]">
            <PixelTrophyIcon size={18} />
            ĐÃ CHINH PHỤC: {clearedCount}/{MEMES.length}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            KỶ LỤC NHANH NHẤT:{' '}
            {highScores.fastestWinSeconds !== null
              ? `${highScores.fastestWinSeconds.toFixed(1)}s`
              : '--'}
          </span>
        </div>

        {/* Privacy Notice */}
        <p className="mt-10 font-vt text-base sm:text-lg text-[#b8aee0] max-w-md leading-snug">
          Mọi xử lý chạy trên trình duyệt, không lưu hay gửi ảnh/video của bạn đi đâu cả.
        </p>
      </div>
    </section>
  );
};
