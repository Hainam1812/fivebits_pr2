import React from 'react';

const VOXEL_CUBES = [
  { top: '12%', left: '8%', size: 28, color: '#4dd0e1', topColor: '#9ef2fc', sideColor: '#218b99', delay: '0s' },
  { top: '20%', left: '86%', size: 34, color: '#ffd23f', topColor: '#fff0a6', sideColor: '#b58400', delay: '0.8s' },
  { top: '58%', left: '5%', size: 22, color: '#3ddc84', topColor: '#9effc7', sideColor: '#1b8a4b', delay: '1.5s' },
  { top: '48%', left: '91%', size: 24, color: '#ff4d4d', topColor: '#ff9e9e', sideColor: '#9c1b1b', delay: '2.2s' },
];

export const PixelBackground: React.FC = () => {
  return (
    <div
      className="fixed inset-0 overflow-hidden pointer-events-none z-0"
      aria-hidden="true"
    >
      {/* Subtle Retro Horizon Gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 25%, #2b1b5e 0%, #1a1033 58%, #0e0720 100%)',
        }}
      />

      {/* Pixel Stars */}
      <div
        className="absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(#f8f7ff 1px, transparent 1px), radial-gradient(#4dd0e1 1px, transparent 1px)',
          backgroundSize: '64px 64px, 96px 96px',
          backgroundPosition: '0 0, 32px 48px',
        }}
      />

      {/* Scrolling 3D Perspective Pixel Floor */}
      <div className="pixel-grid-floor" />

      {/* Floating 3D Pixel Voxel Cubes */}
      {VOXEL_CUBES.map((cube, idx) => (
        <div
          key={idx}
          className="hidden md:block absolute animate-float-voxel opacity-75"
          style={{
            top: cube.top,
            left: cube.left,
            animationDelay: cube.delay,
          }}
        >
          <div
            className="relative"
            style={{
              width: cube.size,
              height: cube.size,
              backgroundColor: cube.color,
              boxShadow: `6px 6px 0 #000000`,
              borderTop: `4px solid ${cube.topColor}`,
              borderLeft: `4px solid ${cube.topColor}`,
              borderRight: `4px solid ${cube.sideColor}`,
              borderBottom: `4px solid ${cube.sideColor}`,
            }}
          />
        </div>
      ))}
    </div>
  );
};
