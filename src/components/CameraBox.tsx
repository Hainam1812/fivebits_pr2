import React, { type RefObject } from 'react';
import type { BirdControlMode, CameraErrorCode } from '../types';
import { PixelCameraIcon, PixelWarningIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface CameraBoxProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  skeletonCanvasRef: RefObject<HTMLCanvasElement | null>;
  showSkeleton: boolean;
  controlMode: BirdControlMode;
  cameraReady: boolean;
  cameraError: CameraErrorCode;
  isFlapping: boolean;
}

export const CameraBox: React.FC<CameraBoxProps> = React.memo(({
  videoRef,
  skeletonCanvasRef,
  showSkeleton,
  controlMode,
  cameraReady,
  cameraError,
  isFlapping,
}) => {
  const { theme } = useTheme();

  return (
    <div
      aria-label="Khung camera điều khiển pose"
      className={[
        'relative w-full aspect-[4/3] overflow-hidden',
        theme === 'pixel'
          ? 'bg-[#0C1020] border-[3px] rounded-[8px] shadow-[3px_4px_0_#070A15]'
          : 'bg-[#0B1126] border rounded-[14px] shadow-[0_6px_20px_rgba(0,0,0,0.45)]',
        isFlapping && controlMode === 'pose'
          ? 'border-[var(--accent-success)]'
          : theme === 'pixel'
            ? 'border-[#070A15]'
            : 'border-[rgba(148,163,255,0.35)]',
      ].join(' ')}
    >
      {/* Shared Video Stream (lật gương bằng CSS) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={[
          'w-full h-full object-cover scale-x-[-1] block transform-gpu',
          controlMode === 'pose' ? 'block' : 'hidden',
        ].join(' ')}
      />

      {/* Optional Skeleton Overlay Canvas */}
      <canvas
        ref={skeletonCanvasRef}
        className={[
          'absolute inset-0 w-full h-full object-cover scale-x-[-1] pointer-events-none transform-gpu',
          controlMode === 'pose' && showSkeleton ? 'block' : 'hidden',
        ].join(' ')}
      />

      {/* Góc nhãn nhỏ */}
      <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-[4px] bg-[#070A15]/75 pointer-events-none">
        <span className="font-numeric text-[8px] sm:text-[9px] text-[var(--accent-info)]">
          CAM
        </span>
      </div>

      {/* Trạng thái đang bật camera */}
      {controlMode === 'pose' && !cameraReady && !cameraError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center gap-1 bg-[#0C1020]/90">
          <PixelCameraIcon size={22} />
          <span className="font-body font-semibold text-[10px] sm:text-xs text-[var(--accent-info)] leading-tight">
            Đang bật camera...
          </span>
        </div>
      )}

      {/* Trạng thái lỗi camera */}
      {controlMode === 'pose' && cameraError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center gap-1 bg-[#0C1020]/95">
          <PixelWarningIcon size={20} />
          <span className="font-body font-bold text-[10px] sm:text-xs text-[var(--accent-danger)] leading-tight">
            Lỗi camera
          </span>
        </div>
      )}

      {/* Chế độ thử Space */}
      {controlMode === 'space' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center gap-1 bg-[#0C1020]/90">
          <span className="font-numeric text-[9px] sm:text-[10px] text-[var(--accent-primary)]">
            SPACE
          </span>
          <span className="font-body font-semibold text-[10px] sm:text-xs text-[var(--text-secondary)] leading-tight">
            Chế độ thử
          </span>
        </div>
      )}
    </div>
  );
});
