import React, { useState } from 'react';
import { MEMES } from '../config';
import { sfx } from '../lib/sfx';
import type { TeachableModelState } from '../hooks/useTeachableModel';
import type { HighScoreData, MemeItem } from '../types';
import { PixelButton } from './PixelButton';
import { PixelCheckIcon, PixelWarningIcon } from './PixelIcons';

interface MemeSelectProps {
  highScores: HighScoreData;
  modelState: TeachableModelState;
  onSelectMeme: (meme: MemeItem) => void;
}

interface MemeCardProps {
  meme: MemeItem;
  isCleared: boolean;
  onSelect: (meme: MemeItem) => void;
}

const MemeCard: React.FC<MemeCardProps> = ({ meme, isCleared, onSelect }) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (window.innerWidth < 768) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: -y * 10,
      ry: x * 10,
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <button
      type="button"
      onClick={() => {
        sfx.playSelect();
        onSelect(meme);
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      style={{
        transform: `perspective(700px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
      }}
      className={[
        'group text-left p-4 flex flex-col gap-3 cursor-pointer transition-transform duration-150',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4dd0e1]',
        'hover:-translate-y-1 active:translate-y-0.5',
        isCleared ? 'pixel-box-green' : 'pixel-box',
      ].join(' ')}
    >
      {/* Pixel Art Frame */}
      <div className="relative w-full aspect-square bg-[#120a24] border-4 border-t-[#090414] border-l-[#090414] border-r-[#5941ab] border-b-[#6c53c2] p-3 flex items-center justify-center overflow-hidden">
        <img
          src={meme.image}
          alt={meme.label}
          className="w-full h-full object-contain pixelated transition-transform duration-150 group-hover:scale-105"
        />
        {isCleared && (
          <div
            className="absolute top-2 right-2 bg-[#120a24] p-1 border-2 border-[#3ddc84] shadow-[2px_2px_0_#000]"
            title="Đã đạt meme này"
          >
            <PixelCheckIcon size={18} />
          </div>
        )}
      </div>

      {/* Label & Unboxed Metadata */}
      <div className="flex flex-col gap-1">
        <h2 className="font-pixel text-xs sm:text-sm text-[#ffd23f] leading-snug">
          {meme.label}
        </h2>
        <p className="font-vt text-lg text-[#b8aee0] leading-tight">
          {meme.hint}
        </p>
        <p className="font-vt text-base text-[#4dd0e1] mt-1">
          Lớp: {meme.className}
        </p>
      </div>
    </button>
  );
};

export const MemeSelect: React.FC<MemeSelectProps> = ({
  highScores,
  modelState,
  onSelectMeme,
}) => {
  return (
    <section className="relative z-10 max-w-6xl mx-auto px-4 py-6 sm:py-8">
      <div className="text-center mb-6 sm:mb-8">
        <h1 className="font-pixel text-xl sm:text-3xl text-[#ffd23f] pixel-title-3d mb-3">
          CHỌN MEME MỤC TIÊU
        </h1>
        <p className="font-vt text-xl sm:text-2xl text-[#f8f7ff]">
          Bấm vào một thẻ meme để bật camera và bắt đầu thử thách 30 giây
        </p>
      </div>

      {/* Friendly Model Alert Banner when MODEL_URL is missing, placeholder, or failed */}
      {modelState.errorCode && (
        <div className="pixel-box-yellow p-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <PixelWarningIcon size={26} className="mt-0.5" />
            <div>
              <p className="font-pixel text-[11px] sm:text-xs text-[#ffd23f] mb-1">
                {modelState.errorCode === 'PLACEHOLDER_URL'
                  ? 'CHƯA CẤU HÌNH MODEL_URL'
                  : modelState.errorCode === 'LOCAL_MODEL_MISSING'
                    ? 'CHƯA CÓ FILE TRONG public/model/'
                    : 'CẢNH BÁO TẢI MODEL'}
              </p>
              <p className="font-vt text-lg sm:text-xl text-[#f8f7ff] leading-snug">
                {modelState.errorMessage}
              </p>
            </div>
          </div>
          {modelState.errorCode !== 'PLACEHOLDER_URL' && (
            <PixelButton
              variant="cyan"
              size="sm"
              onClick={() => {
                void modelState.retryLoad();
              }}
            >
              THỬ TẢI LẠI
            </PixelButton>
          )}
        </div>
      )}

      {/* Label Mismatch Warning when local/custom model has different class names */}
      {!modelState.errorCode &&
        modelState.modelLabels.length > 0 &&
        MEMES.some((m) => !modelState.modelLabels.includes(m.className)) && (
          <div className="pixel-box-yellow p-4 mb-6 flex items-start gap-3">
            <PixelWarningIcon size={24} className="mt-0.5" />
            <div>
              <p className="font-pixel text-[11px] sm:text-xs text-[#ffd23f] mb-1">
                LƯU Ý TÊN LỚP MODEL
              </p>
              <p className="font-vt text-lg sm:text-xl text-[#f8f7ff] leading-snug">
                Model đã nạp có các lớp: {modelState.modelLabels.join(', ')}. Hãy đảm bảo `className` trong src/config.ts khớp chính xác với tên lớp trong model của bạn.
              </p>
            </div>
          </div>
        )}

      {/* Meme Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {MEMES.map((meme) => (
          <MemeCard
            key={meme.id}
            meme={meme}
            isCleared={highScores.clearedMemeIds.includes(meme.id)}
            onSelect={onSelectMeme}
          />
        ))}
      </div>
    </section>
  );
};
