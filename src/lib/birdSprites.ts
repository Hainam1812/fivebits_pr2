import { BIRD_CONFIG } from '../config';
import type { ThemeName } from '../types';
import type { Pillar } from './pillars';

export interface PoolParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

// 4 frame pixel của chú chim (16x12): 3 frame vỗ cánh + frame 4 cánh cụp khi rơi
const BIRD_FRAMES: string[][] = [
  // Frame 0: Cánh giơ cao
  [
    '.....OOOOOO.....',
    '...OOYYYYYYOO...',
    '..OYYWWYYYYWYO..',
    '.OYWWWWYYYYBKYO.',
    '.OYYWWYYYYYYYYO.',
    'OYYYYYYYYYYRRRRO',
    'OYYYYYYYYYRRRRRO',
    '.OYYYYYYYYYYYYO.',
    '..OOYYYYYYYYOO..',
    '....OOOOOOOO....',
    '................',
    '................',
  ],
  // Frame 1: Cánh giữa
  [
    '.....OOOOOO.....',
    '...OOYYYYYYOO...',
    '..OYYYYYYYYWYO..',
    '.OYYYYYYYYYBKYO.',
    '.OYYWWWWYYYYYYO.',
    'OYYWWWWWWYYRRRRO',
    'OYYYYYYYYYRRRRRO',
    '.OYYYYYYYYYYYYO.',
    '..OOYYYYYYYYOO..',
    '....OOOOOOOO....',
    '................',
    '................',
  ],
  // Frame 2: Cánh đập xuống
  [
    '.....OOOOOO.....',
    '...OOYYYYYYOO...',
    '..OYYYYYYYYWYO..',
    '.OYYYYYYYYYBKYO.',
    '.OYYYYYYYYYYYYO.',
    'OYYYYYYYYYYRRRRO',
    'OYYWWWWYYYRRRRRO',
    '.OYYWWWYYYYYYYO.',
    '..OOYYYYYYYYOO..',
    '....OOOOOOOO....',
    '................',
    '................',
  ],
  // Frame 3: Cánh cụp (thả Space, lướt/rơi)
  [
    '.....OOOOOO.....',
    '...OOYYYYYYOO...',
    '..OYYYYYYYYWYO..',
    '.OYYYYYYYYYBKYO.',
    '.OYYYYYYYYYYYYO.',
    'OYYYYWWYYYYRRRRO',
    'OYYYYWWWYYRRRRRO',
    '.OYYYYYYYYYYYYO.',
    '..OOYYYYYYYYOO..',
    '....OOOOOOOO....',
    '................',
    '................',
  ],
];

const PIXEL_BIRD_PALETTE: Record<string, string> = {
  O: '#070A15',
  Y: '#E8C27A',
  W: '#F3EFE6',
  B: '#070A15',
  K: '#F3EFE6',
  R: '#FF8C6B',
};

const NAVY_BIRD_PALETTE: Record<string, string> = {
  O: '#0B1126',
  Y: '#38BDF8',
  W: '#E0F2FE',
  B: '#0B1126',
  K: '#FFFFFF',
  R: '#FBBF24',
};

const STARS_LAYOUT = [
  { x: 24, y: 18, phase: 0 },
  { x: 68, y: 32, phase: 1.4 },
  { x: 112, y: 14, phase: 2.1 },
  { x: 158, y: 28, phase: 0.7 },
  { x: 204, y: 16, phase: 2.8 },
  { x: 248, y: 36, phase: 1.1 },
  { x: 292, y: 22, phase: 1.9 },
  { x: 46, y: 54, phase: 2.4 },
  { x: 136, y: 48, phase: 0.3 },
  { x: 270, y: 56, phase: 2.6 },
];

const skyCache: Partial<Record<ThemeName, HTMLCanvasElement>> = {};
const birdSpriteCache: Partial<Record<ThemeName, HTMLCanvasElement[]>> = {};

function getSkyLayer(theme: ThemeName, groundY: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = skyCache[theme];
  if (cached && cached.height === groundY) return cached;

  const w = BIRD_CONFIG.LOGICAL_WIDTH;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = groundY;
  const octx = off.getContext('2d');
  if (!octx) return null;

  if (theme === 'pixel') {
    // Bầu trời đêm Midnight
    octx.fillStyle = '#0C1020';
    octx.fillRect(0, 0, w, groundY);

    // Trăng lưỡi liềm pixel
    octx.fillStyle = '#E8C27A';
    octx.fillRect(268, 16, 10, 2);
    octx.fillRect(264, 18, 8, 2);
    octx.fillRect(262, 20, 6, 4);
    octx.fillRect(262, 24, 5, 4);
    octx.fillRect(264, 28, 8, 2);
    octx.fillRect(268, 30, 10, 2);
  } else {
    // Navy Classic: Gradient nền navy + vầng sáng tím/teal tĩnh
    const grad = octx.createLinearGradient(0, 0, 0, groundY);
    grad.addColorStop(0, '#0B1126');
    grad.addColorStop(1, '#131B3D');
    octx.fillStyle = grad;
    octx.fillRect(0, 0, w, groundY);

    octx.fillStyle = 'rgba(139, 92, 246, 0.14)';
    octx.fillRect(10, 8, 96, 60);
    octx.fillStyle = 'rgba(20, 184, 166, 0.10)';
    octx.fillRect(200, groundY - 68, 110, 60);
  }

  skyCache[theme] = off;
  return off;
}

function getBirdSprites(theme: ThemeName): HTMLCanvasElement[] | null {
  if (typeof document === 'undefined') return null;
  const cached = birdSpriteCache[theme];
  if (cached) return cached;

  const palette = theme === 'pixel' ? PIXEL_BIRD_PALETTE : NAVY_BIRD_PALETTE;
  const sprites = BIRD_FRAMES.map((frame) => {
    const rows = frame.length;
    const cols = frame[0].length;
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const octx = off.getContext('2d');
    if (octx) {
      for (let y = 0; y < rows; y++) {
        const row = frame[y];
        for (let x = 0; x < cols; x++) {
          const color = palette[row[x]];
          if (color) {
            octx.fillStyle = color;
            octx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
    return off;
  });

  birdSpriteCache[theme] = sprites;
  return sprites;
}

export function drawSceneBackground(
  ctx: CanvasRenderingContext2D,
  theme: ThemeName,
  scrollDistance: number,
  elapsedSec: number,
  reducedMotion: boolean
): void {
  const w = BIRD_CONFIG.LOGICAL_WIDTH;
  const h = BIRD_CONFIG.LOGICAL_HEIGHT;
  const groundY = h - BIRD_CONFIG.GROUND_HEIGHT;

  const cachedSky = getSkyLayer(theme, groundY);
  if (cachedSky) {
    ctx.drawImage(cachedSky, 0, 0);
  }

  if (theme === 'pixel') {
    if (!cachedSky) {
      ctx.fillStyle = '#0C1020';
      ctx.fillRect(0, 0, w, groundY);
      ctx.fillStyle = '#E8C27A';
      ctx.fillRect(268, 16, 10, 2);
      ctx.fillRect(264, 18, 8, 2);
      ctx.fillRect(262, 20, 6, 4);
      ctx.fillRect(262, 24, 5, 4);
      ctx.fillRect(264, 28, 8, 2);
      ctx.fillRect(268, 30, 10, 2);
    }

    // Sao nhấp nháy
    for (let i = 0; i < STARS_LAYOUT.length; i++) {
      const s = STARS_LAYOUT[i];
      const twinkle = reducedMotion
        ? 1
        : Math.sin(elapsedSec * 2.4 + s.phase) > 0
          ? 1
          : 0.35;
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = i % 3 === 0 ? '#E8C27A' : '#F3EFE6';
      ctx.fillRect(s.x, s.y, 2, 2);
    }
    ctx.globalAlpha = 1;

    // Đồi pixel xa (parallax chậm 0.15x)
    const farOffset = Math.floor(scrollDistance * 0.15) % 160;
    ctx.fillStyle = '#121833';
    for (let rep = -1; rep <= 2; rep++) {
      const base = rep * 160 - farOffset;
      ctx.fillRect(base, groundY - 26, 160, 26);
      ctx.fillRect(base + 14, groundY - 38, 42, 12);
      ctx.fillRect(base + 24, groundY - 46, 22, 8);
      ctx.fillRect(base + 84, groundY - 34, 54, 8);
      ctx.fillRect(base + 98, groundY - 42, 26, 8);
    }

    // Đồi pixel gần hơn (parallax 0.35x)
    const midOffset = Math.floor(scrollDistance * 0.35) % 120;
    ctx.fillStyle = '#182042';
    for (let rep = -1; rep <= 3; rep++) {
      const base = rep * 120 - midOffset;
      ctx.fillRect(base, groundY - 14, 120, 14);
      ctx.fillRect(base + 20, groundY - 22, 34, 8);
      ctx.fillRect(base + 74, groundY - 20, 28, 6);
    }
  } else {
    if (!cachedSky) {
      ctx.fillStyle = '#0F1632';
      ctx.fillRect(0, 0, w, groundY);
    }

    // Mây pixel mềm trôi chậm (parallax 0.22x)
    const cloudOffset = Math.floor(scrollDistance * 0.22) % 180;
    ctx.fillStyle = 'rgba(148, 163, 255, 0.14)';
    for (let rep = -1; rep <= 2; rep++) {
      const cx = rep * 180 - cloudOffset;
      ctx.fillRect(cx + 22, 28, 34, 8);
      ctx.fillRect(cx + 28, 22, 20, 6);
      ctx.fillRect(cx + 104, 48, 42, 8);
      ctx.fillRect(cx + 114, 42, 22, 6);
    }
  }
}

export function drawGround(
  ctx: CanvasRenderingContext2D,
  theme: ThemeName,
  scrollDistance: number
): void {
  const w = BIRD_CONFIG.LOGICAL_WIDTH;
  const h = BIRD_CONFIG.LOGICAL_HEIGHT;
  const gh = BIRD_CONFIG.GROUND_HEIGHT;
  const groundY = h - gh;
  const tileOffset = Math.floor(scrollDistance) % 16;

  if (theme === 'pixel') {
    // Viền ink mặt đất
    ctx.fillStyle = '#070A15';
    ctx.fillRect(0, groundY, w, 2);

    // Lớp cỏ xanh ngọc & điểm nhấn
    ctx.fillStyle = '#34D3A0';
    ctx.fillRect(0, groundY + 2, w, 4);
    ctx.fillStyle = '#1E8E6E';
    for (let x = -tileOffset; x < w + 16; x += 16) {
      ctx.fillRect(x, groundY + 4, 8, 2);
    }

    // Thân đất tối + họa tiết khối pixel cuộn
    ctx.fillStyle = '#161B33';
    ctx.fillRect(0, groundY + 6, w, gh - 6);
    ctx.fillStyle = '#1F2650';
    for (let x = -tileOffset; x < w + 16; x += 16) {
      ctx.fillRect(x + 2, groundY + 9, 6, 4);
      ctx.fillRect(x + 10, groundY + 15, 5, 4);
    }
  } else {
    // Navy ground
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, groundY, w, 2);
    ctx.fillStyle = '#12183A';
    ctx.fillRect(0, groundY + 2, w, gh - 2);
    ctx.fillStyle = 'rgba(148, 163, 255, 0.14)';
    for (let x = -tileOffset; x < w + 16; x += 16) {
      ctx.fillRect(x + 3, groundY + 7, 8, 2);
      ctx.fillRect(x + 9, groundY + 14, 6, 2);
    }
  }
}

export function drawPillar(
  ctx: CanvasRenderingContext2D,
  pillar: Pillar,
  theme: ThemeName,
  interpX: number = pillar.x
): void {
  const groundY = BIRD_CONFIG.LOGICAL_HEIGHT - BIRD_CONFIG.GROUND_HEIGHT;
  const x = Math.round(interpX);
  const w = pillar.width;
  const h = Math.round(pillar.height);
  const topY = groundY - h;
  const capH = 8;

  if (theme === 'pixel') {
    // Viền ink ngoài thân cột
    ctx.fillStyle = '#070A15';
    ctx.fillRect(x, topY + capH, w, h - capH);

    // 3 tông khối thân cột (Highlight trái, Mid, Shadow phải)
    ctx.fillStyle = '#249E78';
    ctx.fillRect(x + 2, topY + capH, w - 4, h - capH);
    ctx.fillStyle = '#34D3A0';
    ctx.fillRect(x + 2, topY + capH, 6, h - capH);
    ctx.fillStyle = '#A7F3D0';
    ctx.fillRect(x + 3, topY + capH, 2, h - capH);
    ctx.fillStyle = '#176E54';
    ctx.fillRect(x + w - 7, topY + capH, 5, h - capH);

    // Mũ cột rộng hơn 4px, điểm nhấn vàng champagne + viền ink
    const capX = x - 2;
    const capW = w + 4;
    ctx.fillStyle = '#070A15';
    ctx.fillRect(capX, topY, capW, capH);
    ctx.fillStyle = '#E8C27A';
    ctx.fillRect(capX + 2, topY + 2, capW - 4, capH - 4);
    ctx.fillStyle = '#F3EFE6';
    ctx.fillRect(capX + 3, topY + 2, 5, capH - 4);
    ctx.fillStyle = '#B8924C';
    ctx.fillRect(capX + capW - 7, topY + 2, 5, capH - 4);
  } else {
    // Navy Classic: Cột indigo 3 tông + mũ cột viền sáng xanh trời
    ctx.fillStyle = '#0B1126';
    ctx.fillRect(x, topY + capH, w, h - capH);

    ctx.fillStyle = '#25326B';
    ctx.fillRect(x + 1, topY + capH, w - 2, h - capH);
    ctx.fillStyle = '#3B4D9B';
    ctx.fillRect(x + 2, topY + capH, 5, h - capH);
    ctx.fillStyle = '#1A234E';
    ctx.fillRect(x + w - 6, topY + capH, 5, h - capH);

    const capX = x - 2;
    const capW = w + 4;
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(capX, topY, capW, capH);
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(capX + 1, topY + 1, capW - 2, capH - 2);
    ctx.fillStyle = '#7DD3FC';
    ctx.fillRect(capX + 2, topY + 2, 6, capH - 4);
  }
}

export function drawBird(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  frameIndex: number,
  angleDeg: number,
  scaleX: number,
  scaleY: number,
  theme: ThemeName,
  blinkingHidden: boolean
): void {
  if (blinkingHidden) return;

  const idx = frameIndex % BIRD_FRAMES.length;
  const frame = BIRD_FRAMES[idx];
  const rows = frame.length;
  const cols = frame[0].length;

  // Làm tròn góc theo bước pixel (~7.5 độ) để sprite sắc nét
  const quantizedDeg = Math.round(angleDeg / 7.5) * 7.5;
  const rad = (quantizedDeg * Math.PI) / 180;

  ctx.save();
  ctx.translate(Math.round(centerX), Math.round(centerY));
  ctx.rotate(rad);
  ctx.scale(scaleX, scaleY);

  const offsetX = -cols / 2;
  const offsetY = -rows / 2;

  const sprites = getBirdSprites(theme);
  if (sprites && sprites[idx]) {
    ctx.drawImage(sprites[idx], offsetX, offsetY);
  } else {
    const palette = theme === 'pixel' ? PIXEL_BIRD_PALETTE : NAVY_BIRD_PALETTE;
    for (let y = 0; y < rows; y++) {
      const row = frame[y];
      for (let x = 0; x < cols; x++) {
        const ch = row[x];
        const color = palette[ch];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(offsetX + x, offsetY + y, 1, 1);
        }
      }
    }
  }

  ctx.restore();
}

export function drawPoolParticles(
  ctx: CanvasRenderingContext2D,
  pool: PoolParticle[]
): void {
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  ctx.globalAlpha = 1;
}
