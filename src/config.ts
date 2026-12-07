import type { MemeDifficulty, MemeItem, ThemeName } from './types';

/**
 * Đường dẫn model Google Teachable Machine:
 * - Hiện đang trỏ tới '/model/' (tương ứng thư mục `public/model/` gồm
 *   model.json, metadata.json và weights.bin).
 * - Nếu muốn dùng link online từ Teachable Machine, thay bằng URL dạng:
 *   "https://teachablemachine.withgoogle.com/models/AbCdEfGhI/"
 */
export const MODEL_URL = `${import.meta.env.BASE_URL}model/`;

// Ngưỡng xác suất để tính là khớp biểu cảm/cử chỉ (0.75 = 75%)
export const THRESHOLD = 0.75;

// Số lần dự đoán liên tiếp >= THRESHOLD để giành chiến thắng
export const STABLE_FRAMES = 3;

// Thời gian tối đa mỗi lượt chơi (giây)
export const GAME_SECONDS = 30;

// Chu kỳ chạy model.predict() (mili-giây) - giữ webcam.update() mượt mỗi frame
export const PREDICT_INTERVAL_MS = 200;

/**
 * LƯU Ý KHI TRAIN MODEL TEACHABLE MACHINE:
 * Nên thêm 1 lớp "Neutral" hoặc "Không diễn" (chụp lúc ngồi bình thường)
 * trong Teachable Machine để chống ăn gian khi người chơi chưa tạo dáng!
 */

// Cấu hình vật lý, phát hiện pose & sinh cột cho chế độ MEME BIRD (trên canvas logic 320x180)
// Cân bằng cho độ trễ pose (predict 120ms + EMA + ân hạn 300ms):
// - Muốn chim rơi chậm hơn khi đổi pose: giảm GRAVITY hoặc MAX_FALL_SPEED
// - Muốn chim bay lên nhạy hơn khi đạt pose: tăng FLAP_THRUST
// - Muốn người chơi có thêm thời gian giữa 2 cột: tăng PILLAR_SPACING
export const BIRD_CONFIG = {
  LOGICAL_WIDTH: 320, // Chiều rộng logic của canvas pixel
  LOGICAL_HEIGHT: 180, // Chiều cao logic của canvas pixel
  GROUND_HEIGHT: 24, // Chiều cao mặt đất pixel ở đáy khung
  BIRD_X_RATIO: 0.25, // Vị trí ngang của chim (~25% chiều rộng khung)
  GRAVITY: 340, // Gia tốc trọng lực kéo chim rơi xuống (px/s^2) - dịu hơn để kịp đổi pose
  FLAP_THRUST: 620, // Gia tốc hướng lên khi đạt pose / giữ Space (px/s^2)
  MAX_RISE_SPEED: -125, // Vận tốc bay lên tối đa (px/s, âm = hướng lên)
  MAX_FALL_SPEED: 148, // Vận tốc rơi tối đa (px/s)
  SCROLL_SPEED_START: 66, // Tốc độ cuộn ngang ban đầu (px/s)
  SCROLL_SPEED_MAX: 126, // Tốc độ cuộn ngang tối đa (px/s)
  SPEED_RAMP_PER_POINT: 2.6, // Tốc độ tăng thêm sau mỗi cột vượt qua (px/s)
  PILLAR_SPACING: 192, // Khoảng cách cơ bản giữa các cột (px, 1.5x) - rộng rãi cho nhịp đổi pose
  PILLAR_WIDTH: 24, // Chiều rộng thân cột (px)
  PILLAR_MIN_H: 26, // Chiều cao cột tối thiểu từ mặt đất (px)
  PILLAR_MAX_H: 100, // Chiều cao cột tối đa để không ép bay sát trần (px)
  LIVES: 3, // Số mạng (trái tim pixel) mỗi lượt chơi
  INVINCIBLE_MS: 1200, // Thời gian bất tử nhấp nháy sau khi va chạm (ms)
  BOUNCE_RESTITUTION: 0.45, // Hệ số nảy lại khi chim chạm đất (0..1)
  PREDICT_INTERVAL_MS_BIRD: 120, // Chu kỳ chạy model.predict() trong Meme Bird (ms)
  HOLD_MS: 220, // Thời gian giữ trạng thái bay lên thêm sau khi đạt ngưỡng để chống nhiễu (ms)
  SMOOTHING: 0.5, // Hệ số EMA làm mượt xác suất lớp mục tiêu (0..1)
  STABLE_FRAMES_BIRD: 2, // Số lần đọc liên tiếp >= THRESHOLD để tính là đạt
  GRACE_PERIOD_MS: 300, // Khoảng ân hạn sau khi đổi meme ở cột vừa qua (ms)
} as const;

// Bảng màu accent mặc định cho từng meme theo 2 theme (dùng xoay vòng nếu thiếu)
export const PIXEL_ACCENT_PALETTE = [
  '#34D3A0',
  '#FF8C6B',
  '#62B6F7',
  '#A99BFF',
  '#2DD4E6',
  '#FF6B81',
  '#E879D9',
  '#E8C27A',
] as const;

export const NAVY_ACCENT_PALETTE = [
  { border: '#34D399', glow: 'rgba(52, 211, 153, 0.28)', glowStrong: 'rgba(52, 211, 153, 0.48)' },
  { border: '#FB7185', glow: 'rgba(251, 146, 60, 0.26)', glowStrong: 'rgba(251, 113, 133, 0.48)' },
  { border: '#3B82F6', glow: 'rgba(59, 130, 246, 0.28)', glowStrong: 'rgba(59, 130, 246, 0.48)' },
  { border: '#C084FC', glow: 'rgba(236, 72, 153, 0.26)', glowStrong: 'rgba(192, 132, 252, 0.48)' },
  { border: '#FBBF24', glow: 'rgba(251, 191, 36, 0.26)', glowStrong: 'rgba(251, 191, 36, 0.45)' },
] as const;

const PIXEL_TO_NAVY_MAP: Record<string, (typeof NAVY_ACCENT_PALETTE)[number]> = {
  '#34D3A0': NAVY_ACCENT_PALETTE[0],
  '#FF8C6B': NAVY_ACCENT_PALETTE[1],
  '#62B6F7': NAVY_ACCENT_PALETTE[2],
  '#A99BFF': NAVY_ACCENT_PALETTE[3],
  '#2DD4E6': NAVY_ACCENT_PALETTE[2],
  '#FF6B81': NAVY_ACCENT_PALETTE[1],
  '#E879D9': NAVY_ACCENT_PALETTE[3],
  '#E8C27A': NAVY_ACCENT_PALETTE[4],
};

export function resolveMemeAccent(
  meme: MemeItem,
  index: number,
  theme: ThemeName
): { border: string; glow: string; glowStrong: string } {
  const pixelColor =
    meme.accent ?? PIXEL_ACCENT_PALETTE[index % PIXEL_ACCENT_PALETTE.length];

  if (theme === 'pixel') {
    return {
      border: pixelColor,
      glow: 'none',
      glowStrong: 'none',
    };
  }

  const normalized = pixelColor.toUpperCase();
  const mapped =
    PIXEL_TO_NAVY_MAP[normalized] ??
    NAVY_ACCENT_PALETTE[index % NAVY_ACCENT_PALETTE.length];

  return {
    border: mapped.border,
    glow: mapped.glow,
    glowStrong: mapped.glowStrong,
  };
}

export function resolveMemeDifficulty(meme: MemeItem): MemeDifficulty {
  return meme.difficulty ?? 'Normal';
}

function renderPixelSvg(grid: string[], palette: Record<string, string>): string {
  const height = grid.length;
  const width = grid[0]?.length ?? 16;
  const rects: string[] = [];

  for (let y = 0; y < height; y++) {
    const row = grid[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      const fill = palette[ch];
      if (fill) {
        rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`);
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// 1. Call — Giơ ngón cái và ngón út làm điện thoại ("Alo")
const callSvg = renderPixelSvg(
  [
    '................',
    '.BBB........CC..',
    '.BYYB......C..C.',
    '.BYYB.....C...C.',
    '..BYYB........C.',
    '..BYYYBBBB......',
    '..BYYYBYYB......',
    '..BYYYBBBB......',
    '..BYYYBYYB......',
    '...BYYBBBBBBBB..',
    '...BYYYYYYYYYYB.',
    '....BYYYYYYYYYYB',
    '.....BYYYYYBBBB.',
    '......BBBBBB....',
    '................',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    C: '#62B6F7',
  }
);

// 2. Dislike — Giơ ngón tay cái hướng xuống dưới
const dislikeSvg = renderPixelSvg(
  [
    '................',
    '....BBBBBBB.BBBB',
    '...BYYYYYYYBBRRB',
    '..BYYYYYYYYBBRRB',
    '..BBBBYYYYYBBRRB',
    '..BYYYYYYYYBBRRB',
    '..BBBBYYYYYBBRRB',
    '..BYYYYYYYYBBRRB',
    '...BBBBYYYYBBRRB',
    '......BYYYYBBBBB',
    '......BYYYB.....',
    '......BYYYB.....',
    '......BYYYB.....',
    '.......BYYB.....',
    '........BB......',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    R: '#FF8C6B',
  }
);

// 3. Fist — Nắm đấm quyết tâm
const fistSvg = renderPixelSvg(
  [
    '................',
    '..BBBBBBBBBBBB..',
    '.BYYBYYBYYBYYB..',
    '.BYYBYYBYYBYYB..',
    '.BYYBYYBYYBYYB..',
    '.BBBBBBBBBBBBB..',
    '.BYYYYYYBBBBYYB.',
    '.BYYYYYBYYYYBYB.',
    '.BYYYYYBBBBBBYB.',
    '..BYYYYYYYYYYB..',
    '..BYYYYYYYYYYB..',
    '...BYYYYYYYYB...',
    '...BRRRRRRRRB...',
    '...BRRRRRRRRB...',
    '....BBBBBBBB....',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    R: '#34D3A0',
  }
);

// 4. Mute — Đặt ngón trỏ lên môi ("Suỵt! Im lặng")
const muteSvg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BYYYYYYYYB...',
    '..BYYYYYYYYYYB..',
    '..BYYBBYYBBYYB..',
    '..BYYWWYYWWYYB..',
    '..BYYKWYYKWYYB..',
    '..BYYYYBBYYYYB..',
    '..BYYYBPPBYYYB..',
    '...BYRBPPBRYB...',
    '...BYYBPPBYYB...',
    '....BBBPPBBBB...',
    '......BPPB......',
    '.....BYYYYB.....',
    '......BBBB......',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    W: '#F3EFE6',
    K: '#0C1020',
    R: '#FF8C6B',
    P: '#A99BFF',
  }
);

export const MEMES: MemeItem[] = [
  {
    id: 'call',
    label: 'ALO NGAY!',
    className: 'Call', // Khớp chính xác với label trong public/model/metadata.json
    hint: 'Giơ ngón cái và ngón út làm điện thoại áp sát tai!',
    image: callSvg,
    accent: '#34D3A0',
    difficulty: 'Easy',
  },
  {
    id: 'dislike',
    label: 'CHÊ NHÉ!',
    className: 'Dislike', // Khớp chính xác với label trong public/model/metadata.json
    hint: 'Giơ ngón tay cái hướng thẳng xuống dưới!',
    image: dislikeSvg,
    accent: '#FF8C6B',
    difficulty: 'Normal',
  },
  {
    id: 'fist',
    label: 'NẮM ĐẤM',
    className: 'Fist', // Khớp chính xác với label trong public/model/metadata.json
    hint: 'Nắm chặt bàn tay giơ thẳng trước camera!',
    image: fistSvg,
    accent: '#62B6F7',
    difficulty: 'Normal',
  },
  {
    id: 'mute',
    label: 'SUỴT! IM LẶNG',
    className: 'Mute', // Khớp chính xác với label trong public/model/metadata.json
    hint: 'Đặt ngón trỏ lên môi ra hiệu giữ im lặng!',
    image: muteSvg,
    accent: '#A99BFF',
    difficulty: 'Hard',
  },
];
