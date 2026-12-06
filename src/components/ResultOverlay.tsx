import React from 'react';
import type { GameResult } from '../types';
import { PixelButton } from './PixelButton';
import { PixelCheckIcon, PixelXIcon } from './PixelIcons';

interface ResultOverlayProps {
  result: GameResult;
  memeLabel: string;
  onReplay: () => void;
  onChangeMeme: () => void;
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', dur: '2.1s', color: '#3ddc84' },
  { left: '16%', delay: '0.3s', dur: '1.9s', color: '#ffd23f' },
  { left: '25%', delay: '0.6s', dur: '2.3s', color: '#4dd0e1' },
  { left: '34%', delay: '0.15s', dur: '2.0s', color: '#ff4d4d' },
  { left: '44%', delay: '0.45s', dur: '2.4s', color: '#3ddc84' },
  { left: '53%', delay: '0.2s', dur: '1.8s', color: '#ffd23f' },
  { left: '63%', delay: '0.5s', dur: '2.2s', color: '#4dd0e1' },
  { left: '72%', delay: '0.1s', dur: '2.0s', color: '#ffd23f' },
  { left: '82%', delay: '0.4s', dur: '2.3s', color: '#3ddc84' },
  { left: '91%', delay: '0.25s', dur: '1.9s', color: '#ff4d4d' },
];

export const ResultOverlay: React.FC<ResultOverlayProps> = ({
  result,
  memeLabel,
  onReplay,
  onChangeMeme,
}) => {
  const { won, elapsedSeconds, finalProbability, maxProbability } = result;

  return (
    <div
      className={[
        'fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0d071c]/85',
        !won ? 'animate-screen-shake' : '',
      ].join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={won ? 'Kết quả chiến thắng' : 'Kết quả hết giờ'}
    >
      {/* Pixel Confetti on Win */}
      {won && (
        <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          {CONFETTI_PIECES.map((piece, i) => (
            <div
              key={i}
              className="absolute top-0 w-3 h-3 animate-confetti shadow-[2px_2px_0_#000]"
              style={
                {
                  left: piece.left,
                  backgroundColor: piece.color,
                  animationDelay: piece.delay,
                  '--dur': piece.dur,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Result Modal Box */}
      <div
        className={[
          'relative w-full max-w-md p-6 sm:p-8 text-center flex flex-col items-center gap-5',
          won ? 'pixel-box-green' : 'pixel-box-red',
        ].join(' ')}
      >
        {/* Giant Pixel Check or X Icon */}
        <div className="animate-pixel-pop">
          {won ? <PixelCheckIcon size={88} /> : <PixelXIcon size={88} />}
        </div>

        {/* Outcome Title */}
        <div>
          <p className="font-vt text-xl text-[#b8aee0] mb-1">{memeLabel}</p>
          <h2
            className={[
              'font-pixel text-2xl sm:text-3xl leading-tight',
              won ? 'text-[#3ddc84]' : 'text-[#ff4d4d]',
            ].join(' ')}
          >
            {won ? 'HOÀN HẢO!' : 'HẾT GIỜ!'}
          </h2>
        </div>

        {/* Exact Result Details */}
        <div className="w-full pixel-box-dark px-4 py-4">
          {won ? (
            <p className="font-pixel text-xs sm:text-sm text-[#ffd23f] leading-relaxed tabular-nums">
              ĐẠT sau {elapsedSeconds.toFixed(1)}s – {(finalProbability * 100).toFixed(1)}%
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="font-vt text-xl text-[#f8f7ff]">
                Chưa giữ đủ 3 nhịp đạt ngưỡng 75%
              </p>
              <p className="font-pixel text-xs sm:text-sm text-[#ffd23f] tabular-nums">
                CAO NHẤT: {(maxProbability * 100).toFixed(1)}%
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full mt-1">
          <PixelButton variant="yellow" size="md" onClick={onReplay} className="w-full sm:w-auto">
            CHƠI LẠI
          </PixelButton>
          <PixelButton variant="cyan" size="md" onClick={onChangeMeme} className="w-full sm:w-auto">
            ĐỔI MEME KHÁC
          </PixelButton>
        </div>
      </div>
    </div>
  );
};
