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
    {/* Hard dark pixel outline/shadow */}
    <rect x="13" y="3" width="2" height="2" fill="#0d071c" />
    <rect x="11" y="5" width="2" height="2" fill="#0d071c" />
    <rect x="9" y="7" width="2" height="2" fill="#0d071c" />
    <rect x="7" y="9" width="2" height="2" fill="#0d071c" />
    <rect x="5" y="11" width="2" height="2" fill="#0d071c" />
    {/* Green pixel checkmark */}
    <rect x="12" y="2" width="2" height="2" fill="#3ddc84" />
    <rect x="10" y="4" width="2" height="2" fill="#3ddc84" />
    <rect x="8" y="6" width="2" height="2" fill="#3ddc84" />
    <rect x="6" y="8" width="2" height="2" fill="#3ddc84" />
    <rect x="4" y="10" width="2" height="2" fill="#3ddc84" />
    <rect x="2" y="8" width="2" height="2" fill="#3ddc84" />
    <rect x="3" y="9" width="2" height="2" fill="#3ddc84" />
    {/* Highlight edge */}
    <rect x="12" y="2" width="1" height="1" fill="#9effc7" />
    <rect x="10" y="4" width="1" height="1" fill="#9effc7" />
    <rect x="8" y="6" width="1" height="1" fill="#9effc7" />
    <rect x="2" y="8" width="1" height="1" fill="#9effc7" />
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
    {/* Hard drop shadow */}
    <rect x="3" y="3" width="2" height="2" fill="#0d071c" />
    <rect x="12" y="3" width="2" height="2" fill="#0d071c" />
    <rect x="5" y="5" width="2" height="2" fill="#0d071c" />
    <rect x="10" y="5" width="2" height="2" fill="#0d071c" />
    <rect x="7" y="7" width="3" height="3" fill="#0d071c" />
    <rect x="5" y="10" width="2" height="2" fill="#0d071c" />
    <rect x="10" y="10" width="2" height="2" fill="#0d071c" />
    <rect x="3" y="12" width="2" height="2" fill="#0d071c" />
    <rect x="12" y="12" width="2" height="2" fill="#0d071c" />
    {/* Red pixel X */}
    <rect x="2" y="2" width="2" height="2" fill="#ff4d4d" />
    <rect x="12" y="2" width="2" height="2" fill="#ff4d4d" />
    <rect x="4" y="4" width="2" height="2" fill="#ff4d4d" />
    <rect x="10" y="4" width="2" height="2" fill="#ff4d4d" />
    <rect x="6" y="6" width="4" height="4" fill="#ff4d4d" />
    <rect x="4" y="10" width="2" height="2" fill="#ff4d4d" />
    <rect x="10" y="10" width="2" height="2" fill="#ff4d4d" />
    <rect x="2" y="12" width="2" height="2" fill="#ff4d4d" />
    <rect x="12" y="12" width="2" height="2" fill="#ff4d4d" />
    {/* Highlight edge */}
    <rect x="2" y="2" width="1" height="1" fill="#ff9e9e" />
    <rect x="12" y="2" width="1" height="1" fill="#ff9e9e" />
    <rect x="6" y="6" width="1" height="1" fill="#ff9e9e" />
  </svg>
);

export const PixelSoundOnIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="6" width="3" height="4" fill="#ffd23f" />
    <rect x="5" y="4" width="2" height="8" fill="#ffd23f" />
    <rect x="7" y="2" width="2" height="12" fill="#ffd23f" />
    <rect x="10" y="5" width="1" height="6" fill="#4dd0e1" />
    <rect x="12" y="3" width="1" height="10" fill="#4dd0e1" />
    <rect x="14" y="5" width="1" height="6" fill="#4dd0e1" />
  </svg>
);

export const PixelSoundOffIcon: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    className={`pixelated shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect x="2" y="6" width="3" height="4" fill="#8b7cb8" />
    <rect x="5" y="4" width="2" height="8" fill="#8b7cb8" />
    <rect x="7" y="2" width="2" height="12" fill="#8b7cb8" />
    <rect x="10" y="5" width="2" height="2" fill="#ff4d4d" />
    <rect x="14" y="5" width="2" height="2" fill="#ff4d4d" />
    <rect x="12" y="7" width="2" height="2" fill="#ff4d4d" />
    <rect x="10" y="9" width="2" height="2" fill="#ff4d4d" />
    <rect x="14" y="9" width="2" height="2" fill="#ff4d4d" />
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
    <rect x="5" y="2" width="6" height="2" fill="#4dd0e1" />
    <rect x="1" y="4" width="14" height="10" fill="#4dd0e1" />
    <rect x="2" y="5" width="12" height="8" fill="#1a1033" />
    <rect x="5" y="6" width="6" height="6" fill="#ffd23f" />
    <rect x="6" y="7" width="4" height="4" fill="#1a1033" />
    <rect x="7" y="8" width="1" height="1" fill="#f8f7ff" />
    <rect x="12" y="5" width="1" height="1" fill="#ff4d4d" />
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
    <rect x="7" y="1" width="2" height="2" fill="#ffd23f" />
    <rect x="6" y="3" width="4" height="2" fill="#ffd23f" />
    <rect x="5" y="5" width="6" height="2" fill="#ffd23f" />
    <rect x="4" y="7" width="8" height="2" fill="#ffd23f" />
    <rect x="3" y="9" width="10" height="2" fill="#ffd23f" />
    <rect x="2" y="11" width="12" height="3" fill="#ffd23f" />
    <rect x="7" y="5" width="2" height="5" fill="#1a1033" />
    <rect x="7" y="11" width="2" height="2" fill="#1a1033" />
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
    <rect x="4" y="2" width="8" height="6" fill="#ffd23f" />
    <rect x="2" y="3" width="2" height="3" fill="#ffd23f" />
    <rect x="12" y="3" width="2" height="3" fill="#ffd23f" />
    <rect x="5" y="8" width="6" height="2" fill="#e0a800" />
    <rect x="7" y="10" width="2" height="2" fill="#ffd23f" />
    <rect x="4" y="12" width="8" height="2" fill="#ffd23f" />
    <rect x="5" y="3" width="2" height="3" fill="#fff0a6" />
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
