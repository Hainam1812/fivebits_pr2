import React, { useEffect, useState } from 'react';
import { sfx } from '../lib/sfx';
import { useTheme } from './ThemeProvider';

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  color: string;
}

interface PixelPropDef {
  id: string;
  label: string;
  quote: string;
  posClass: string;
  grid: string[];
  palette: Record<string, string>;
}

const STARS = [
  { top: '7%', left: '6%', size: 4, dur: '2.6s', delay: '0s', color: '#F3EFE6' },
  { top: '12%', left: '19%', size: 3, dur: '3.4s', delay: '0.7s', color: '#E8C27A' },
  { top: '9%', left: '34%', size: 3, dur: '2.9s', delay: '1.1s', color: '#62B6F7' },
  { top: '15%', left: '52%', size: 4, dur: '3.2s', delay: '0.4s', color: '#F3EFE6' },
  { top: '8%', left: '68%', size: 3, dur: '2.5s', delay: '1.4s', color: '#A99BFF' },
  { top: '19%', left: '84%', size: 4, dur: '3.1s', delay: '0.9s', color: '#E8C27A' },
  { top: '26%', left: '93%', size: 3, dur: '2.7s', delay: '0.3s', color: '#F3EFE6' },
  { top: '31%', left: '4%', size: 3, dur: '3.5s', delay: '1.2s', color: '#34D3A0' },
  { top: '44%', left: '95%', size: 4, dur: '2.8s', delay: '0.5s', color: '#62B6F7' },
  { top: '54%', left: '3%', size: 3, dur: '3.0s', delay: '1.7s', color: '#F3EFE6' },
];

const FIREFLIES = [
  { bottom: '12%', left: '14%', dur: '4.4s', delay: '0s' },
  { bottom: '15%', left: '28%', dur: '5.1s', delay: '0.9s' },
  { bottom: '11%', left: '64%', dur: '4.7s', delay: '1.3s' },
  { bottom: '16%', left: '82%', dur: '3.9s', delay: '0.4s' },
];

const PARTICLE_COLORS = ['#E8C27A', '#34D3A0', '#62B6F7', '#A99BFF', '#FF8C6B'];

// 10 Pixel Props placed behind cards & in margins (12x12 SVG rect grids)
const PIXEL_PROPS: PixelPropDef[] = [
  {
    id: 'book',
    label: 'Sách',
    quote: 'Đọc bí kíp meme!',
    posClass: 'top-[16%] left-[3%]',
    grid: [
      '..BBBBBBBB..',
      '.BRRRRRRRRB.',
      '.BRYYYYYYRB.',
      '.BRRRRRRRRB.',
      '.BRWWWWWWWB.',
      '.BRWWWWWWWB.',
      '.BRRRRRRRRB.',
      '.BCCCCCCCCB.',
      '.BCWWWWWWCB.',
      '..BBBBBBBB..',
    ],
    palette: { B: '#070A15', R: '#FF8C6B', Y: '#E8C27A', W: '#F3EFE6', C: '#62B6F7' },
  },
  {
    id: 'coffee',
    label: 'Cà phê',
    quote: 'Làm ngụm tỉnh táo!',
    posClass: 'top-[22%] right-[3%]',
    grid: [
      '...W....W...',
      '....W..W....',
      '..BBBBBBBB..',
      '.BWWWWWWWWB.',
      '.BCCCCCCCCBB',
      '.BCCCCCCCCBB',
      '.BCCCCCCCCBB',
      '.BCCCCCCCCB.',
      '..BBBBBBBB..',
      '............',
    ],
    palette: { B: '#070A15', W: '#F3EFE6', C: '#E8C27A' },
  },
  {
    id: 'pencil',
    label: 'Bút chì',
    quote: 'Vẽ biểu cảm nét căng!',
    posClass: 'top-[38%] left-[2.5%]',
    grid: [
      '........BBB.',
      '.......BRRB.',
      '......BYYB..',
      '.....BYYB...',
      '....BYYB....',
      '...BYYB.....',
      '..BYYB......',
      '.BWWB.......',
      '.BKB........',
      '.BB.........',
    ],
    palette: { B: '#070A15', R: '#FF8C6B', Y: '#E8C27A', W: '#F3EFE6', K: '#0C1020' },
  },
  {
    id: 'lightbulb',
    label: 'Bóng đèn',
    quote: 'Ting! Ý tưởng mới!',
    posClass: 'top-[40%] right-[2.5%]',
    grid: [
      '....BBBB....',
      '..BBYYYYBB..',
      '.BYYYYYYYYB.',
      '.BYYWWWWYYB.',
      '.BYYYYYYYYB.',
      '..BYYYYYYB..',
      '...BYYYYB...',
      '...BCCCCB...',
      '...BCCCCB...',
      '....BBBB....',
    ],
    palette: { B: '#070A15', Y: '#E8C27A', W: '#F3EFE6', C: '#9AA0BD' },
  },
  {
    id: 'gradcap',
    label: 'Mũ tốt nghiệp',
    quote: 'Thạc sĩ biểu cảm!',
    posClass: 'top-[60%] left-[3%]',
    grid: [
      '.....BB.....',
      '...BBBBBB...',
      '.BBBBBBBBBB.',
      'BCCCCCCCCCCB',
      '.BBBBBBBBBB.',
      '..BCCCCCCB.Y',
      '..BCCCCCCB.Y',
      '..BCCCCCCB.Y',
      '...BBBBBB...',
      '............',
    ],
    palette: { B: '#070A15', C: '#1F2650', Y: '#E8C27A' },
  },
  {
    id: 'keyboard',
    label: 'Bàn phím',
    quote: 'Combo phím cực mượt!',
    posClass: 'top-[62%] right-[3%]',
    grid: [
      '............',
      '.BBBBBBBBBB.',
      'BCCCCCCCCCCB',
      'BCWCWCWCWCWB',
      'BCCCCCCCCCCB',
      'BCWCWWWWWCWB',
      'BCCCCCCCCCCB',
      '.BBBBBBBBBB.',
      '............',
      '............',
    ],
    palette: { B: '#070A15', C: '#1F2650', W: '#A99BFF' },
  },
  {
    id: 'mic',
    label: 'Micro',
    quote: 'Hét to hay diễn sâu?',
    posClass: 'top-[76%] left-[4%]',
    grid: [
      '...BBBBBB...',
      '..BCCCCCCB..',
      '..BCWWWWCB..',
      '..BCCCCCCB..',
      '...BBBBBB...',
      '....BYYB....',
      '....BYYB....',
      '....BYYB....',
      '..BBBBBBBB..',
      '............',
    ],
    palette: { B: '#070A15', C: '#62B6F7', W: '#F3EFE6', Y: '#9AA0BD' },
  },
  {
    id: 'headphones',
    label: 'Tai nghe',
    quote: 'Nhạc 8-bit lên!',
    posClass: 'top-[77%] right-[4%]',
    grid: [
      '...BBBBBB...',
      '..BCCCCCCB..',
      '.BC......CB.',
      '.BC......CB.',
      'BBC......CBB',
      'BRC......CRB',
      'BRC......CRB',
      'BBC......CBB',
      '.B........B.',
      '............',
    ],
    palette: { B: '#070A15', C: '#34D3A0', R: '#E8C27A' },
  },
  {
    id: 'laptop',
    label: 'Laptop',
    quote: 'AI chạy 100% trình duyệt!',
    posClass: 'bottom-[15%] left-[12%]',
    grid: [
      '..BBBBBBBB..',
      '.BCCCCCCCCB.',
      '.BCWWWWWWCB.',
      '.BCWWWWWWCB.',
      '.BCCCCCCCCB.',
      'BBBBBBBBBBBB',
      'BYYYYYYYYYYB',
      '.BBBBBBBBBB.',
      '............',
      '............',
    ],
    palette: { B: '#070A15', C: '#62B6F7', W: '#161B33', Y: '#9AA0BD' },
  },
  {
    id: 'backpack',
    label: 'Balo',
    quote: 'Sẵn sàng săn meme!',
    posClass: 'bottom-[15%] right-[12%]',
    grid: [
      '....BBBB....',
      '...B....B...',
      '..BBBBBBBB..',
      '.BRRRRRRRRB.',
      '.BRYYYYYYRB.',
      '.BRRBBBBBRB.',
      '.BRBWWWWBRB.',
      '.BRRBBBBBRB.',
      '..BBBBBBBB..',
      '............',
    ],
    palette: { B: '#070A15', R: '#A99BFF', Y: '#E8C27A', W: '#F3EFE6' },
  },
];

const PixelPropSvg: React.FC<{
  grid: string[];
  palette: Record<string, string>;
}> = ({ grid, palette }) => {
  const height = grid.length;
  const width = grid[0]?.length ?? 12;
  return (
    <svg
      width={width * 3.5}
      height={height * 3.5}
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      className="pixelated block"
      aria-hidden="true"
    >
      {grid.map((row, y) =>
        Array.from(row).map((ch, x) => {
          const fill = palette[ch];
          return fill ? (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />
          ) : null;
        })
      )}
    </svg>
  );
};

export interface PixelBackgroundProps {
  active?: boolean;
}

export const PixelBackground: React.FC<PixelBackgroundProps> = React.memo(
  ({ active = true }) => {
    const { theme } = useTheme();
    const [particles, setParticles] = useState<BurstParticle[]>([]);
    const [activePropId, setActivePropId] = useState<string | null>(null);
    const [hoppingPropId, setHoppingPropId] = useState<string | null>(null);
    const [prefersReduced, setPrefersReduced] = useState<boolean>(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });
    const [tabHidden, setTabHidden] = useState<boolean>(() => {
      if (typeof document === 'undefined') return false;
      return document.hidden;
    });

    useEffect(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => setPrefersReduced(mq.matches);
      onChange();
      if (mq.addEventListener) {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }, []);

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const onVis = () => setTabHidden(document.hidden);
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, []);

    const showDecor = theme === 'pixel' && active && !prefersReduced;

    useEffect(() => {
      if (!showDecor) {
        setParticles([]);
        setActivePropId(null);
        setHoppingPropId(null);
        return;
      }

      const handlePointerDown = (e: PointerEvent) => {
        const baseId = Date.now() + Math.random();
        const burst: BurstParticle[] = Array.from({ length: 6 }).map((_, idx) => {
          const angle = (Math.PI * 2 * idx) / 6 + (Math.random() - 0.5) * 0.5;
          const dist = 18 + Math.random() * 20;
          return {
            id: baseId + idx,
            x: e.clientX,
            y: e.clientY,
            tx: Math.cos(angle) * dist,
            ty: Math.sin(angle) * dist,
            color:
              PARTICLE_COLORS[
                (idx + Math.floor(Math.random() * 5)) % PARTICLE_COLORS.length
              ],
          };
        });

        setParticles((prev) => [...prev.slice(-18), ...burst]);
        window.setTimeout(() => {
          setParticles((prev) =>
            prev.filter((p) => !burst.some((b) => b.id === p.id))
          );
        }, 540);
      };

      window.addEventListener('pointerdown', handlePointerDown, { passive: true });
      return () => window.removeEventListener('pointerdown', handlePointerDown);
    }, [showDecor]);

    const handlePropClick = (prop: PixelPropDef) => {
      sfx.playClick();
      setActivePropId(prop.id);
      setHoppingPropId(prop.id);

      window.setTimeout(() => {
        setHoppingPropId((curr) => (curr === prop.id ? null : curr));
      }, 450);

      window.setTimeout(() => {
        setActivePropId((curr) => (curr === prop.id ? null : curr));
      }, 2000);
    };

    if (theme === 'navy') {
      return (
        <div
          className="fixed inset-0 overflow-hidden pointer-events-none z-0"
          aria-hidden="true"
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: '#0B1126',
              backgroundImage: [
                'radial-gradient(circle at 12% 14%, rgba(139, 92, 246, 0.14) 0%, transparent 45%)',
                'radial-gradient(circle at 88% 86%, rgba(20, 184, 166, 0.10) 0%, transparent 45%)',
              ].join(', '),
            }}
          />
        </div>
      );
    }

    return (
      <>
        {/* Static Night Sky + Subtle Dot Grid (always present, zero animations) */}
        <div
          className={[
            'fixed inset-0 overflow-hidden pointer-events-none z-0 bg-[var(--bg)]',
            tabHidden ? 'decor-paused' : '',
          ].join(' ')}
          aria-hidden="true"
        >
          <div className="absolute inset-0 pixel-dot-bg" />

          {/* Night Pixel Scene (Stars, Moon, Hills, Trees, Streetlamp, Fireflies, Walking Cat) */}
          {showDecor && (
            <div className="hidden min-[701px]:block absolute inset-0">
              {/* Twinkling Pixel Stars */}
              {STARS.map((star, idx) => (
                <div
                  key={idx}
                  className="absolute animate-star-twinkle"
                  style={
                    {
                      top: star.top,
                      left: star.left,
                      width: star.size,
                      height: star.size,
                      backgroundColor: star.color,
                      animationDelay: star.delay,
                      '--twinkle-dur': star.dur,
                    } as React.CSSProperties
                  }
                />
              ))}

              {/* Pixel Crescent Moon */}
              <svg
                width="52"
                height="52"
                viewBox="0 0 12 12"
                shapeRendering="crispEdges"
                className="pixelated absolute top-20 right-6 sm:right-14 opacity-90"
              >
                <rect x="4" y="1" width="5" height="1" fill="#E8C27A" />
                <rect x="2" y="2" width="5" height="1" fill="#E8C27A" />
                <rect x="1" y="3" width="4" height="2" fill="#E8C27A" />
                <rect x="1" y="5" width="3" height="2" fill="#E8C27A" />
                <rect x="1" y="7" width="4" height="2" fill="#E8C27A" />
                <rect x="2" y="9" width="5" height="1" fill="#E8C27A" />
                <rect x="4" y="10" width="5" height="1" fill="#E8C27A" />
                <rect x="3" y="2" width="2" height="1" fill="#F3EFE6" />
                <rect x="2" y="4" width="1" height="3" fill="#F3EFE6" />
              </svg>

              {/* Pixel Fireflies */}
              {FIREFLIES.map((ff, idx) => (
                <div
                  key={idx}
                  className="absolute w-1.5 h-1.5 bg-[var(--gold)] animate-firefly"
                  style={
                    {
                      bottom: ff.bottom,
                      left: ff.left,
                      animationDelay: ff.delay,
                      '--ff-dur': ff.dur,
                    } as React.CSSProperties
                  }
                />
              ))}

              {/* Bottom Pixel Hills, Trees & Streetlamp */}
              <div className="absolute bottom-0 left-0 right-0 h-28 sm:h-36">
                <svg
                  viewBox="0 0 160 28"
                  preserveAspectRatio="none"
                  shapeRendering="crispEdges"
                  className="w-full h-full pixelated"
                >
                  <rect x="0" y="16" width="160" height="12" fill="#11172E" />
                  <rect x="8" y="13" width="28" height="3" fill="#11172E" />
                  <rect x="14" y="11" width="14" height="2" fill="#11172E" />
                  <rect x="52" y="14" width="38" height="2" fill="#11172E" />
                  <rect x="108" y="12" width="42" height="4" fill="#11172E" />
                  <rect x="118" y="10" width="22" height="2" fill="#11172E" />

                  {/* Foreground Hill */}
                  <rect x="0" y="21" width="160" height="7" fill="#161B33" />
                  <rect x="0" y="19" width="46" height="2" fill="#161B33" />
                  <rect x="92" y="18" width="68" height="3" fill="#161B33" />

                  {/* Left Pixel Trees */}
                  <rect x="6" y="15" width="2" height="4" fill="#070A15" />
                  <rect x="4" y="11" width="6" height="4" fill="#214E4B" />
                  <rect x="5" y="9" width="4" height="2" fill="#34D3A0" />

                  {/* Right Pixel Streetlamp */}
                  <rect x="144" y="8" width="1" height="10" fill="#070A15" />
                  <rect x="142" y="8" width="3" height="1" fill="#070A15" />
                  <rect x="141" y="9" width="2" height="2" fill="#E8C27A" />
                  <rect x="140" y="11" width="4" height="7" fill="#E8C27A" opacity="0.12" />

                  {/* Right Pixel Tree */}
                  <rect x="152" y="14" width="2" height="4" fill="#070A15" />
                  <rect x="150" y="10" width="6" height="4" fill="#214E4B" />
                  <rect x="151" y="8" width="4" height="2" fill="#34D3A0" />
                </svg>

                {/* Walking Pixel Cat along bottom */}
                <div className="absolute bottom-2 left-0 animate-cat-walk will-change-transform">
                  <svg
                    width="36"
                    height="24"
                    viewBox="0 0 12 8"
                    shapeRendering="crispEdges"
                    className="pixelated"
                  >
                    <rect x="1" y="2" width="1" height="2" fill="#E8C27A" />
                    <rect x="2" y="4" width="5" height="2" fill="#E8C27A" />
                    <rect x="7" y="2" width="3" height="3" fill="#E8C27A" />
                    <rect x="7" y="1" width="1" height="1" fill="#E8C27A" />
                    <rect x="9" y="1" width="1" height="1" fill="#E8C27A" />
                    <rect x="9" y="3" width="1" height="1" fill="#070A15" />
                    <rect x="2" y="6" width="1" height="2" fill="#E8C27A" />
                    <rect x="4" y="6" width="1" height="2" fill="#E8C27A" />
                    <rect x="6" y="6" width="1" height="2" fill="#E8C27A" />
                  </svg>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Interactive Pixel Props in Side Margins / Gaps Behind Cards */}
        {showDecor && (
          <div
            className={[
              'hidden lg:block fixed inset-0 pointer-events-none z-[1]',
              tabHidden ? 'decor-paused' : '',
            ].join(' ')}
          >
            {PIXEL_PROPS.map((prop) => {
              const isTalking = activePropId === prop.id;
              const isHopping = hoppingPropId === prop.id;
              return (
                <div key={prop.id} className={`absolute ${prop.posClass}`}>
                  {isTalking && (
                    <div className="absolute -top-10 left-1/2 -translate-x-1/2 px-2.5 py-1 bg-[var(--text)] text-[var(--text-on-accent)] border-2 border-[var(--ink)] rounded-[var(--radius-sm)] shadow-[var(--shadow-hard-sm)] font-body font-bold text-xs whitespace-nowrap z-20">
                      {prop.quote}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handlePropClick(prop)}
                    title={prop.label}
                    aria-label={prop.label}
                    className={[
                      'pointer-events-auto cursor-pointer p-1 opacity-70 hover:opacity-100 transition-opacity pixel-focus focus-visible:outline-none rounded-[var(--radius-xs)]',
                      isHopping ? 'animate-prop-hop' : '',
                    ].join(' ')}
                  >
                    <PixelPropSvg grid={prop.grid} palette={prop.palette} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Click Pixel Burst Particles */}
        {showDecor && particles.length > 0 && (
          <div
            className={[
              'fixed inset-0 pointer-events-none z-[60]',
              tabHidden ? 'decor-paused' : '',
            ].join(' ')}
            aria-hidden="true"
          >
            {particles.map((p) => (
              <div
                key={p.id}
                className="absolute w-2 h-2 animate-particle-burst"
                style={
                  {
                    left: p.x - 4,
                    top: p.y - 4,
                    backgroundColor: p.color,
                    border: '1px solid var(--ink)',
                    '--tx': `${p.tx}px`,
                    '--ty': `${p.ty}px`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}
      </>
    );
  }
);
