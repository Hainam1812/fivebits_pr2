import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

export const PixelCheckIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="13" y="3" width="2" height="2" fill="#070A15" />
    <rect x="11" y="5" width="2" height="2" fill="#070A15" />
    <rect x="9" y="7" width="2" height="2" fill="#070A15" />
    <rect x="7" y="9" width="2" height="2" fill="#070A15" />
    <rect x="5" y="11" width="2" height="2" fill="#070A15" />
    <rect x="12" y="2" width="2" height="2" fill="#34D3A0" />
    <rect x="10" y="4" width="2" height="2" fill="#34D3A0" />
    <rect x="8" y="6" width="2" height="2" fill="#34D3A0" />
    <rect x="6" y="8" width="2" height="2" fill="#34D3A0" />
    <rect x="4" y="10" width="2" height="2" fill="#34D3A0" />
    <rect x="2" y="8" width="2" height="2" fill="#34D3A0" />
    <rect x="3" y="9" width="2" height="2" fill="#34D3A0" />
    <rect x="12" y="2" width="1" height="1" fill="#A7F3D0" />
    <rect x="10" y="4" width="1" height="1" fill="#A7F3D0" />
    <rect x="8" y="6" width="1" height="1" fill="#A7F3D0" />
    <rect x="2" y="8" width="1" height="1" fill="#A7F3D0" />
  </svg>
);

export const PixelXIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="2" height="2" fill="#070A15" />
    <rect x="12" y="3" width="2" height="2" fill="#070A15" />
    <rect x="5" y="5" width="2" height="2" fill="#070A15" />
    <rect x="10" y="5" width="2" height="2" fill="#070A15" />
    <rect x="7" y="7" width="3" height="3" fill="#070A15" />
    <rect x="5" y="10" width="2" height="2" fill="#070A15" />
    <rect x="10" y="10" width="2" height="2" fill="#070A15" />
    <rect x="3" y="12" width="2" height="2" fill="#070A15" />
    <rect x="12" y="12" width="2" height="2" fill="#070A15" />
    <rect x="2" y="2" width="2" height="2" fill="#FF4D4D" />
    <rect x="12" y="2" width="2" height="2" fill="#FF4D4D" />
    <rect x="4" y="4" width="2" height="2" fill="#FF4D4D" />
    <rect x="10" y="4" width="2" height="2" fill="#FF4D4D" />
    <rect x="6" y="6" width="4" height="4" fill="#FF4D4D" />
    <rect x="4" y="10" width="2" height="2" fill="#FF4D4D" />
    <rect x="10" y="10" width="2" height="2" fill="#FF4D4D" />
    <rect x="2" y="12" width="2" height="2" fill="#FF4D4D" />
    <rect x="12" y="12" width="2" height="2" fill="#FF4D4D" />
    <rect x="2" y="2" width="1" height="1" fill="#FCA5A5" />
    <rect x="12" y="2" width="1" height="1" fill="#FCA5A5" />
    <rect x="6" y="6" width="1" height="1" fill="#FCA5A5" />
  </svg>
);

export const NavyCheckIcon: React.FC<IconProps> = ({ size = 84, className = '' }) => (
  <div
    className={`inline-flex items-center justify-center rounded-full bg-[#34D399]/15 border-2 border-[#34D399] shadow-[0_0_28px_rgba(52,211,153,0.4)] ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg
      width={Math.round(size * 0.56)}
      height={Math.round(size * 0.56)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#34D399"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 13l4 4L19 7" />
    </svg>
  </div>
);

export const NavyXIcon: React.FC<IconProps> = ({ size = 84, className = '' }) => (
  <div
    className={`inline-flex items-center justify-center rounded-full bg-[#FF4D4D]/15 border-2 border-[#FF4D4D] shadow-[0_0_28px_rgba(255,77,77,0.4)] ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg
      width={Math.round(size * 0.54)}
      height={Math.round(size * 0.54)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#FF4D4D"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  </div>
);

export const PixelSoundOnIcon: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="6" width="3" height="4" fill="currentColor" />
    <rect x="5" y="4" width="2" height="8" fill="currentColor" />
    <rect x="7" y="2" width="2" height="12" fill="currentColor" />
    <rect x="10" y="5" width="1" height="6" fill="#34D3A0" />
    <rect x="12" y="3" width="1" height="10" fill="#34D3A0" />
    <rect x="14" y="5" width="1" height="6" fill="#34D3A0" />
  </svg>
);

export const PixelSoundOffIcon: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="6" width="3" height="4" fill="currentColor" />
    <rect x="5" y="4" width="2" height="8" fill="currentColor" />
    <rect x="7" y="2" width="2" height="12" fill="currentColor" />
    <rect x="10" y="5" width="2" height="2" fill="#FF4D4D" />
    <rect x="14" y="5" width="2" height="2" fill="#FF4D4D" />
    <rect x="12" y="7" width="2" height="2" fill="#FF4D4D" />
    <rect x="10" y="9" width="2" height="2" fill="#FF4D4D" />
    <rect x="14" y="9" width="2" height="2" fill="#FF4D4D" />
  </svg>
);

export const PixelCameraIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="5" y="2" width="6" height="2" fill="#62B6F7" />
    <rect x="1" y="4" width="14" height="10" fill="#62B6F7" />
    <rect x="2" y="5" width="12" height="8" fill="#0C1020" />
    <rect x="5" y="6" width="6" height="6" fill="#E8C27A" />
    <rect x="6" y="7" width="4" height="4" fill="#0C1020" />
    <rect x="7" y="8" width="1" height="1" fill="#F3EFE6" />
    <rect x="12" y="5" width="1" height="1" fill="#FF4D4D" />
  </svg>
);

export const PixelWarningIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="7" y="1" width="2" height="2" fill="#E8C27A" />
    <rect x="6" y="3" width="4" height="2" fill="#E8C27A" />
    <rect x="5" y="5" width="6" height="2" fill="#E8C27A" />
    <rect x="4" y="7" width="8" height="2" fill="#E8C27A" />
    <rect x="3" y="9" width="10" height="2" fill="#E8C27A" />
    <rect x="2" y="11" width="12" height="3" fill="#E8C27A" />
    <rect x="7" y="5" width="2" height="5" fill="#070A15" />
    <rect x="7" y="11" width="2" height="2" fill="#070A15" />
  </svg>
);

export const PixelTrophyIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="4" y="2" width="8" height="6" fill="#E8C27A" />
    <rect x="2" y="3" width="2" height="3" fill="#E8C27A" />
    <rect x="12" y="3" width="2" height="3" fill="#E8C27A" />
    <rect x="5" y="8" width="6" height="2" fill="#C29B52" />
    <rect x="7" y="10" width="2" height="2" fill="#E8C27A" />
    <rect x="4" y="12" width="8" height="2" fill="#E8C27A" />
    <rect x="5" y="3" width="2" height="3" fill="#F3EFE6" />
  </svg>
);

export const PixelBackIcon: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="7" y="3" width="2" height="2" fill="currentColor" />
    <rect x="5" y="5" width="2" height="2" fill="currentColor" />
    <rect x="3" y="7" width="10" height="2" fill="currentColor" />
    <rect x="5" y="9" width="2" height="2" fill="currentColor" />
    <rect x="7" y="11" width="2" height="2" fill="currentColor" />
  </svg>
);

export const PixelHeartIcon: React.FC<IconProps & { filled?: boolean }> = ({
  size = 18,
  filled = true,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="3" width="4" height="2" fill={filled ? '#FF4D4D' : '#334155'} />
    <rect x="10" y="3" width="4" height="2" fill={filled ? '#FF4D4D' : '#334155'} />
    <rect x="1" y="5" width="14" height="3" fill={filled ? '#FF4D4D' : '#334155'} />
    <rect x="2" y="8" width="12" height="2" fill={filled ? '#FF4D4D' : '#334155'} />
    <rect x="4" y="10" width="8" height="2" fill={filled ? '#FF4D4D' : '#334155'} />
    <rect x="6" y="12" width="4" height="2" fill={filled ? '#FF4D4D' : '#334155'} />
    {filled && <rect x="3" y="4" width="2" height="2" fill="#FCA5A5" />}
  </svg>
);

export const PixelPauseIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="3" y="2" width="4" height="12" fill="currentColor" />
    <rect x="9" y="2" width="4" height="12" fill="currentColor" />
  </svg>
);

export const PixelPlayIcon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="3" y="2" width="2" height="12" fill="currentColor" />
    <rect x="5" y="3" width="2" height="10" fill="currentColor" />
    <rect x="7" y="4" width="2" height="8" fill="currentColor" />
    <rect x="9" y="5" width="2" height="6" fill="currentColor" />
    <rect x="11" y="7" width="2" height="2" fill="currentColor" />
  </svg>
);

export const PixelFullscreenExpandIcon: React.FC<IconProps> = ({
  size = 16,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="2" width="5" height="2" fill="currentColor" />
    <rect x="2" y="2" width="2" height="5" fill="currentColor" />
    <rect x="9" y="2" width="5" height="2" fill="currentColor" />
    <rect x="12" y="2" width="2" height="5" fill="currentColor" />
    <rect x="2" y="12" width="5" height="2" fill="currentColor" />
    <rect x="2" y="9" width="2" height="5" fill="currentColor" />
    <rect x="9" y="12" width="5" height="2" fill="currentColor" />
    <rect x="12" y="9" width="2" height="5" fill="currentColor" />
  </svg>
);

export const PixelFullscreenCollapseIcon: React.FC<IconProps> = ({
  size = 16,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="5" width="5" height="2" fill="currentColor" />
    <rect x="5" y="2" width="2" height="5" fill="currentColor" />
    <rect x="9" y="5" width="5" height="2" fill="currentColor" />
    <rect x="9" y="2" width="2" height="5" fill="currentColor" />
    <rect x="2" y="9" width="5" height="2" fill="currentColor" />
    <rect x="5" y="9" width="2" height="5" fill="currentColor" />
    <rect x="9" y="9" width="5" height="2" fill="currentColor" />
    <rect x="9" y="9" width="2" height="5" fill="currentColor" />
  </svg>
);

export const PixelBirdIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="4" y="3" width="6" height="2" fill="currentColor" />
    <rect x="2" y="5" width="10" height="5" fill="currentColor" />
    <rect x="4" y="10" width="6" height="2" fill="currentColor" />
    <rect x="12" y="7" width="3" height="2" fill="#FF8C6B" />
    <rect x="9" y="5" width="2" height="2" fill="#070A15" />
    <rect x="4" y="6" width="4" height="2" fill="#F3EFE6" />
  </svg>
);

export const PixelFaceIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="3" y="2" width="10" height="2" fill="currentColor" />
    <rect x="2" y="4" width="12" height="8" fill="currentColor" />
    <rect x="3" y="12" width="10" height="2" fill="currentColor" />
    <rect x="5" y="6" width="2" height="2" fill="#070A15" />
    <rect x="9" y="6" width="2" height="2" fill="#070A15" />
    <rect x="5" y="10" width="6" height="2" fill="#070A15" />
  </svg>
);

export const PixelGearIcon: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="6" y="1" width="4" height="2" fill="currentColor" />
    <rect x="6" y="13" width="4" height="2" fill="currentColor" />
    <rect x="1" y="6" width="2" height="4" fill="currentColor" />
    <rect x="13" y="6" width="2" height="4" fill="currentColor" />
    <rect x="3" y="3" width="2" height="2" fill="currentColor" />
    <rect x="11" y="3" width="2" height="2" fill="currentColor" />
    <rect x="3" y="11" width="2" height="2" fill="currentColor" />
    <rect x="11" y="11" width="2" height="2" fill="currentColor" />
    <rect x="4" y="4" width="8" height="8" fill="currentColor" />
    <rect x="6" y="6" width="4" height="4" fill="#0C1020" />
  </svg>
);

export const PixelMusicIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="6" y="2" width="8" height="2" fill="currentColor" />
    <rect x="6" y="4" width="2" height="7" fill="currentColor" />
    <rect x="12" y="4" width="2" height="6" fill="currentColor" />
    <rect x="3" y="9" width="5" height="4" fill="currentColor" />
    <rect x="9" y="8" width="5" height="4" fill="currentColor" />
    <rect x="4" y="10" width="2" height="1" fill="#F3EFE6" />
    <rect x="10" y="9" width="2" height="1" fill="#F3EFE6" />
  </svg>
);

export const PixelPoseTestIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="1" y="1" width="4" height="2" fill="currentColor" />
    <rect x="1" y="1" width="2" height="4" fill="currentColor" />
    <rect x="11" y="1" width="4" height="2" fill="currentColor" />
    <rect x="13" y="1" width="2" height="4" fill="currentColor" />
    <rect x="1" y="13" width="4" height="2" fill="currentColor" />
    <rect x="1" y="11" width="2" height="4" fill="currentColor" />
    <rect x="11" y="13" width="4" height="2" fill="currentColor" />
    <rect x="13" y="11" width="2" height="4" fill="currentColor" />
    <rect x="5" y="4" width="6" height="6" fill="currentColor" />
    <rect x="6" y="5" width="1" height="2" fill="#070A15" />
    <rect x="9" y="5" width="1" height="2" fill="#070A15" />
    <rect x="6" y="8" width="4" height="1" fill="#070A15" />
    <rect x="4" y="11" width="8" height="2" fill="#34D3A0" />
  </svg>
);

export const PixelUploadIcon: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="7" y="2" width="2" height="8" fill="currentColor" />
    <rect x="5" y="4" width="2" height="2" fill="currentColor" />
    <rect x="9" y="4" width="2" height="2" fill="currentColor" />
    <rect x="3" y="6" width="2" height="1" fill="currentColor" />
    <rect x="11" y="6" width="2" height="1" fill="currentColor" />
    <rect x="2" y="11" width="2" height="3" fill="currentColor" />
    <rect x="12" y="11" width="2" height="3" fill="currentColor" />
    <rect x="2" y="12" width="12" height="2" fill="currentColor" />
  </svg>
);

