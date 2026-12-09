import type { MemeDifficulty, MemeItem, PoseId, PoseMode, ThemeName } from './types';

// Thời gian tối đa mỗi lượt chơi Mimic Challenge (giây)
export const GAME_SECONDS = 30;

/**
 * Cấu hình nhận diện MediaPipe + Luật + KNN (NGUỒN DUY NHẤT):
 * - THRESHOLD: Ngưỡng mặc định "x%" (0.70 = 70%), đồng bộ trực tiếp vào C.THRESHOLD của poseEngine.
 * - MODE: Chế độ nhận diện mặc định ("hybrid" | "rule" | "knn").
 * - KNN_K: Số láng giềng KNN mặc định.
 * - USE_POSE_LANDMARKER: Bật PoseLandmarker hỗ trợ Pose 1 (hai tay sau đầu).
 * - PREDICT_INTERVAL_MS_MIMIC / BIRD: Chu kỳ chạy vòng nhận diện (ms).
 * - DATASET_URL: Đường dẫn tải dataset mặc định (đặt file trong public/pose-dataset.json).
 */
export const POSE_CONFIG = {
  THRESHOLD: 0.70,
  MODE: 'hybrid' as PoseMode,
  KNN_K: 5,
  USE_POSE_LANDMARKER: true,
  PREDICT_INTERVAL_MS_MIMIC: 80,
  PREDICT_INTERVAL_MS_BIRD: 60,
  DATASET_URL: './pose-dataset.json',
} as const;

// Alias tiện dụng trỏ về nguồn duy nhất POSE_CONFIG.THRESHOLD
export const THRESHOLD = POSE_CONFIG.THRESHOLD;

/**
 * Cấu hình vật lý, phát hiện pose & sinh cột cho chế độ MEME BIRD (canvas logic 320x180).
 * Đã cân bằng cho độ trễ nhận diện MediaPipe (~150–250ms, chu kỳ 60ms + SMOOTH_ALPHA 0.5 + ân hạn 300ms):
 * - Muốn chim rơi chậm hơn khi chuyển giữa 2 pose: giảm GRAVITY hoặc MAX_FALL_SPEED.
 * - Muốn chim cất cánh nhạy hơn ngay khi khớp pose: tăng FLAP_THRUST hoặc tăng HOLD_MS.
 * - Muốn có thêm thời gian đổi biểu cảm & tay giữa các cột: tăng PILLAR_SPACING hoặc giảm SCROLL_SPEED_START.
 */
export const BIRD_CONFIG = {
  LOGICAL_WIDTH: 320, // Chiều rộng logic của canvas pixel
  LOGICAL_HEIGHT: 180, // Chiều cao logic của canvas pixel
  GROUND_HEIGHT: 24, // Chiều cao mặt đất pixel ở đáy khung
  BIRD_X_RATIO: 0.25, // Vị trí ngang của chim (~25% chiều rộng khung)
  GRAVITY: 310, // Gia tốc trọng lực kéo chim rơi xuống (px/s^2) - dịu để kịp chuyển pose (~150-250ms)
  FLAP_THRUST: 640, // Gia tốc hướng lên khi target.passedRaw đạt / giữ Space (px/s^2)
  MAX_RISE_SPEED: -125, // Vận tốc bay lên tối đa (px/s, âm = hướng lên)
  MAX_FALL_SPEED: 142, // Vận tốc rơi tối đa (px/s)
  SCROLL_SPEED_START: 64, // Tốc độ cuộn ngang ban đầu (px/s)
  SCROLL_SPEED_MAX: 124, // Tốc độ cuộn ngang tối đa (px/s)
  SPEED_RAMP_PER_POINT: 2.5, // Tốc độ tăng thêm sau mỗi cột vượt qua (px/s)
  PILLAR_SPACING: 196, // Khoảng cách cơ bản giữa các cột (px) - rộng rãi cho nhịp đổi pose
  PILLAR_WIDTH: 24, // Chiều rộng thân cột (px)
  PILLAR_MIN_H: 26, // Chiều cao cột tối thiểu từ mặt đất (px)
  PILLAR_MAX_H: 100, // Chiều cao cột tối đa để không ép bay sát trần (px)
  LIVES: 3, // Số mạng (trái tim pixel) mỗi lượt chơi
  INVINCIBLE_MS: 1200, // Thời gian bất tử nhấp nháy sau khi va chạm (ms)
  BOUNCE_RESTITUTION: 0.45, // Hệ số nảy lại khi chim chạm đất (0..1)
  PREDICT_INTERVAL_MS_BIRD: POSE_CONFIG.PREDICT_INTERVAL_MS_BIRD, // Chu kỳ chạy poseEngine.start() trong Meme Bird (ms)
  HOLD_MS: 240, // Thời gian giữ trạng thái bay lên thêm sau khi target.passedRaw = true (ms)
  BIRD_HOLD_FRAMES: 2, // Ghi đè C.HOLD theo từng pose trong Bird (nhỏ hơn Mimic để phản hồi nhanh)
  GRACE_PERIOD_MS: 300, // Khoảng ân hạn sau khi đổi meme ở cột vừa qua (ms)
} as const;

export const BIRD_HOLD_FRAMES_MAP: Record<PoseId, number> = {
  1: BIRD_CONFIG.BIRD_HOLD_FRAMES,
  2: BIRD_CONFIG.BIRD_HOLD_FRAMES,
  3: BIRD_CONFIG.BIRD_HOLD_FRAMES,
  4: BIRD_CONFIG.BIRD_HOLD_FRAMES,
  5: BIRD_CONFIG.BIRD_HOLD_FRAMES,
};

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

// Pose 1: Ngạc nhiên (mắt mở to, miệng chữ O) + 2 tay đặt sau đầu
const pose1Svg = renderPixelSvg(
  [
    '................',
    '.BBB........BBB.',
    'BYYB.BBBBBB.BYYB',
    'BYYBBYYYYYYBBYYB',
    'BYYBYYYYYYYYBYYB',
    '.BBBYWWYYWWYBBB.',
    '..BBYWKYYKWYBB..',
    '...BYYYYYYYYB...',
    '...BYYYBBYYYB...',
    '...BYYBRRBYYB...',
    '...BYYBRRBYYB...',
    '....BYYBBYYB....',
    '....CBBBBBBC....',
    '...CCYYYYYYCC...',
    '...CCCCCCCCCC...',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    W: '#F3EFE6',
    K: '#0C1020',
    R: '#FF8C6B',
    C: '#34D3A0',
  }
);

// Pose 2: Im lặng + 1 ngón tay trỏ đưa lên giữa môi khép
const pose2Svg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BYYYYYYYYB...',
    '..BYYYYYYYYYYB..',
    '..BYYBBYYBBYYB..',
    '..BYYKWYYKWYYB..',
    '..BYYYYYYYYYYB..',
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
    P: '#FF8C6B',
  }
);

// Pose 3: Cười thấy răng + tay alo (ngón cái & ngón út xòe gần mặt)
const pose3Svg = renderPixelSvg(
  [
    '................',
    '..BBBBBBB.......',
    '.BYYYYYYYB..BBB.',
    'BYYBBYBBYYB.BYYB',
    'BYYKBYKBYYB.BYYB',
    'BYYYYYYYYYB..BYB',
    'BYYBBBBBBYB..BYB',
    'BYYBWWWWBYBBBBB.',
    'BYYBWWWWBYBYYYB.',
    '.BYYBBBBYYBBBYYB',
    '..BYYYYYYYBYYBB.',
    '...BBBBBBBBYYB..',
    '......CYYYYYYB..',
    '.....CCCCBBBB...',
    '................',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    W: '#F3EFE6',
    K: '#0C1020',
    C: '#62B6F7',
  }
);

// Pose 4: Chắp hai tay trước ngực + nhắm chặt 2 mắt
const pose4Svg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BYYYYYYYYB...',
    '..BYYYYYYYYYYB..',
    '..BYYBBYYBBYYB..',
    '..BYYYYYYYYYYB..',
    '..BYYYYBBYYYYB..',
    '...BYYYYYYYYB...',
    '....BBBPPBBB....',
    '......BPPB......',
    '.....BPPPPB.....',
    '.....BPPPPB.....',
    '....BPPBBPPB....',
    '....BYPBBPYB....',
    '.....BBBBBB.....',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    P: '#A99BFF',
  }
);

// Pose 5: Nhíu mày + siết nắm đấm giơ lên
const pose5Svg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BYYYYYYYYB...',
    '..BYBBYYYYBBYB..',
    '..BYYKBBBBKYYB..',
    '..BYYYYYYYYYYB..',
    '..BYYYBBBBYYYB..',
    '.BBBYYYYYYYYBBB.',
    'BYYB.BBBBBB.BYYB',
    'BYBB........BBYB',
    'BYYB........BYYB',
    'BCCB........BCCB',
    'BCCB........BCCB',
    '.BB..........BB.',
    '................',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    K: '#FF4D4D',
    C: '#2DD4E6',
  }
);

/**
 * Danh sách 5 Pose chuẩn cho MediaPipe (poseId: 1..5).
 * Cách thay ảnh pixel mặc định bằng ảnh meme thật:
 * - Đặt ảnh thật vào thư mục `public/` (ví dụ `public/memes/pose1.png`) rồi đổi `image: '/memes/pose1.png'`,
 *   HOẶC truyền trực tiếp chuỗi base64 Data URL (`data:image/png;base64,...`).
 */
export const MEMES: MemeItem[] = [
  {
    poseId: 1,
    id: 'pose1',
    label: 'NGẠC NHIÊN + 2 TAY SAU ĐẦU',
    hint: 'Mở to mắt, há miệng, đặt cả hai tay sau đầu',
    image: pose1Svg,
    accent: PIXEL_ACCENT_PALETTE[0],
    difficulty: 'Hard',
  },
  {
    poseId: 2,
    id: 'pose2',
    label: 'IM LẶNG + NGÓN TAY LÊN MIỆNG',
    hint: 'Đặt một ngón trỏ lên môi, khép miệng',
    image: pose2Svg,
    accent: PIXEL_ACCENT_PALETTE[1],
    difficulty: 'Normal',
  },
  {
    poseId: 3,
    id: 'pose3',
    label: 'CƯỜI THẤY RĂNG + TAY ALO',
    hint: 'Cười lộ răng, giơ tay kiểu cầm điện thoại',
    image: pose3Svg,
    accent: PIXEL_ACCENT_PALETTE[2],
    difficulty: 'Normal',
  },
  {
    poseId: 4,
    id: 'pose4',
    label: 'CHẮP TAY + NHẮM 2 MẮT',
    hint: 'Chắp hai tay trước ngực, nhắm chặt mắt',
    image: pose4Svg,
    accent: PIXEL_ACCENT_PALETTE[3],
    difficulty: 'Normal',
  },
  {
    poseId: 5,
    id: 'pose5',
    label: 'NHÍU MÀY + NẮM ĐẤM',
    hint: 'Nhíu mày, siết nắm đấm giơ lên',
    image: pose5Svg,
    accent: PIXEL_ACCENT_PALETTE[4],
    difficulty: 'Normal',
  },
];
