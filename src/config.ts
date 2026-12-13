import type { MemeDifficulty, MemeItem, PerfPriority, PoseMode, ThemeName } from './types';

// Thời gian tối đa mỗi lượt chơi Mimic Challenge (giây)
export const GAME_SECONDS = 30;

/**
 * Cấu hình nhận diện MediaPipe + Luật + KNN (NGUỒN DUY NHẤT):
 * - THRESHOLD: Ngưỡng mặc định "x%" (0.70 = 70%), đồng bộ trực tiếp vào C.THRESHOLD của poseEngine.
 * - MODE: Chế độ nhận diện mặc định ("rule" khi chưa có dataset; có thể đổi sang "hybrid" / "knn").
 * - KNN_K: Số láng giềng KNN mặc định.
 * - DATASET_URL: Đường dẫn tải dataset mặc định (đặt file trong public/pose-dataset.json).
 */
export const POSE_CONFIG = {
  THRESHOLD: 0.70,
  MODE: 'rule' as PoseMode,
  KNN_K: 5,
  DATASET_URL: './pose-dataset.json',
} as const;

// Alias tiện dụng trỏ về nguồn duy nhất POSE_CONFIG.THRESHOLD
export const THRESHOLD = POSE_CONFIG.THRESHOLD;

/**
 * Cấu hình tính năng "ẢNH MEME THEO POSE" cho Meme Bird & Meme Beat (thuần hiển thị):
 * - ENABLED_BIRD / ENABLED_BEAT: Bật/tắt dùng ảnh meme thay cho hình pixel mặc định ở từng chế độ.
 * - POOL_PER_POSE: Số ảnh tối đa mỗi pose được chọn ngẫu nhiên cho 1 phiên chơi (0 = dùng toàn bộ ảnh).
 * - AVOID_REPEAT: Tránh lặp lại cùng 1 ảnh ở 2 lần đổi liên tiếp nếu pool có từ 2 ảnh trở lên.
 * - IMAGE_RENDERING: "auto" (ảnh mịn cho ảnh thật/meme) hoặc "pixelated" (giữ pixel art sắc cạnh).
 * - BIRD_CARD_SCALE: Hệ số phóng to khung ảnh trong thẻ "MEME HIỆN TẠI" của Meme Bird (mặc định 1.6).
 * - BIRD_CARD_MAX_W_PCT: Trần chiều rộng cột thẻ bên phải theo % chiều rộng khung game Bird (tránh che chim).
 * - NOTE_STYLE: "framed" (giữ khung màu accent của làn + ảnh bên trong) hoặc "bare" (chỉ vẽ ảnh nốt Beat).
 * - NOTE_FIT: "contain" (vừa khít giữ tỉ lệ bên trong ô nốt) hoặc "cover" (phủ kín khung nốt).
 * - NOTE_PADDING_PX: Khoảng đệm (px canvas nội bộ) giữa viền nốt Beat và ảnh khi dùng NOTE_STYLE = "framed".
 */
export const MEME_IMAGE_CONFIG = {
  ENABLED_BIRD: true,
  ENABLED_BEAT: true,
  POOL_PER_POSE: 8,
  AVOID_REPEAT: true,
  IMAGE_RENDERING: 'auto' as 'auto' | 'pixelated',
  BIRD_CARD_SCALE: 1.6,
  BIRD_CARD_MAX_W_PCT: 38,
  NOTE_STYLE: 'framed' as 'framed' | 'bare',
  NOTE_FIT: 'contain' as 'contain' | 'cover',
  NOTE_PADDING_PX: 4,
} as const;

/**
 * Cấu hình hiệu năng & thích ứng thời gian thực cho MediaPipe:
 * - DETECT_HZ_MAX: Trần tần số nhận diện tối đa (Hz). Tăng -> nhạy hơn nhưng tốn CPU/GPU hơn.
 * - DETECT_HZ_MIN: Sàn tần số tối thiểu khi máy quá tải (Hz). Không hạ thấp hơn mức này.
 * - BLOCK_BUDGET_MS: Ngân sách chặn luồng chính mỗi tick (ms). Vượt mức này sẽ tự bật xen kẽ Face/Hand (stagger).
 * - GAME_FRAME_GUARD_MS: Nếu khung hình game rAF trước đó > ngưỡng (ms), bỏ qua tick AI kế tiếp để nhường game.
 * - STAGGER: "auto" (tự bật khi vượt ngân sách), "on" (luôn xen kẽ), "off" (chạy cả 2 cùng lúc).
 * - ADAPT_COOLDOWN_MS: Khoảng nghỉ tối thiểu giữa 2 lần tăng/hạ bậc tần số (ms) để chống dao động.
 * - CAMERA / LOW_POWER_CAMERA: Độ phân giải & fps camera xin từ trình duyệt (tối đa 30fps).
 */
export const PERF_CONFIG = {
  DETECT_HZ_MAX: 30,
  DETECT_HZ_MIN: 12,
  BLOCK_BUDGET_MS: 8,
  GAME_FRAME_GUARD_MS: 20,
  STAGGER: 'auto' as 'auto' | 'on' | 'off',
  ADAPT_COOLDOWN_MS: 3000,
  CAMERA: { w: 640, h: 480, fps: 30 },
  LOW_POWER_CAMERA: { w: 480, h: 360, fps: 30 },
  DETECT_INPUT_WIDTH: 320, // Giảm kích thước khung gửi vào MediaPipe để tăng tốc độ GPU/CPU mà giữ preview sắc nét
  LOW_POWER_DETECT_WIDTH: 256,
  WORKER_AI_BUDGET_MS: 28, // Ngưỡng thời gian suy luận trong Worker để bật xen kẽ Face/Hand
  PRIORITY_DEFAULT: 'smooth' as PerfPriority,
  PRIORITY_SMOOTH_HZ_CAP: 24,
  PRIORITY_SMOOTH_BUDGET_MS: 5,
} as const;

/**
 * Cấu hình vật lý, phát hiện pose & sinh cột cho chế độ MEME BIRD (canvas logic 320x180).
 * Đã cân bằng cho độ trễ nhận diện (~150–250ms: camera + suy luận + làm mượt thích ứng + hold):
 * - Muốn chim rơi chậm hơn khi chuyển giữa 2 pose: giảm GRAVITY hoặc MAX_FALL_SPEED.
 * - Muốn chim cất cánh nhạy hơn / giữ lực nâng lâu hơn: tăng FLAP_THRUST hoặc HOLD_MS.
 * - Muốn có thêm thời gian đổi biểu cảm & tay giữa các cột: tăng PILLAR_SPACING hoặc giảm SCROLL_SPEED_START.
 * - HOLD_ON_MS: Debounce tối thiểu (ms) để bật lực nâng, giúp chống nhiễu 1 frame tức thời.
 * - LIFT_RAMP_UP / LIFT_RAMP_DOWN: Hệ số tăng/giảm lực nâng mượt giúp bù trễ khi Hz nhận diện hạ xuống.
 */
export const BIRD_CONFIG = {
  LOGICAL_WIDTH: 320, // Chiều rộng logic của canvas pixel
  LOGICAL_HEIGHT: 180, // Chiều cao logic của canvas pixel
  GROUND_HEIGHT: 24, // Chiều cao mặt đất pixel ở đáy khung
  BIRD_X_RATIO: 0.25, // Vị trí ngang của chim (~25% chiều rộng khung)
  GRAVITY: 290, // Gia tốc trọng lực kéo chim rơi xuống (px/s^2) - dịu để kịp chuyển pose
  FLAP_THRUST: 640, // Gia tốc hướng lên khi đạt pose / giữ Space (px/s^2)
  MAX_RISE_SPEED: -125, // Vận tốc bay lên tối đa (px/s, âm = hướng lên)
  MAX_FALL_SPEED: 138, // Vận tốc rơi tối đa (px/s)
  SCROLL_SPEED_START: 62, // Tốc độ cuộn ngang ban đầu (px/s)
  SCROLL_SPEED_MAX: 120, // Tốc độ cuộn ngang tối đa (px/s)
  SPEED_RAMP_PER_POINT: 2.4, // Tốc độ tăng thêm sau mỗi cột vượt qua (px/s)
  PILLAR_SPACING: 196, // Khoảng cách cơ bản giữa các cột (px) - rộng rãi cho nhịp đổi pose
  PILLAR_WIDTH: 24, // Chiều rộng thân cột (px)
  PILLAR_MIN_H: 26, // Chiều cao cột tối thiểu từ mặt đất (px)
  PILLAR_MAX_H: 98, // Chiều cao cột tối đa để không ép bay sát trần (px)
  LIVES: 3, // Số mạng (trái tim pixel) mỗi lượt chơi
  INVINCIBLE_MS: 1200, // Thời gian bất tử nhấp nháy sau khi va chạm (ms)
  BOUNCE_RESTITUTION: 0.45, // Hệ số nảy lại khi chim chạm đất (0..1)
  HOLD_MS: 260, // Thời gian giữ trạng thái bay lên thêm sau khi target.passedRaw = true (ms)
  HOLD_ON_MS: 70, // Debounce bật lực nâng trong Bird (ms)
  BIRD_HOLD_MS_OVERRIDE: 66, // Thời gian giữ ổn định theo pose trong Bird (≈ 2 frame ở 30Hz)
  GRACE_PERIOD_MS: 300, // Khoảng ân hạn sau khi đổi meme ở cột vừa qua (ms)
  LIFT_RAMP_UP: 11.5, // Độ mượt tăng dần lực nâng (bù trễ khi đổi trạng thái)
  LIFT_RAMP_DOWN: 10.0, // Độ mượt hạ dần lực nâng (không đổi hướng cứng ngắc)
} as const;

/**
 * Cấu hình luật chơi, cửa sổ chấm, máu, chart và nhận diện pose cho chế độ MEME BEAT.
 * - SICK_MS / GOOD_MS / BAD_MS: Độ lệch tối đa (ms) cho từng mức phán định trước khi nhân TIMING_SCALE.
 * - TIMING_SCALE: Hệ số nới/siết cửa sổ chấm theo độ khó (easy rộng hơn, hard chặt hơn).
 * - HEALTH_START / HEALTH_DELTA: Máu khởi đầu (0..1) và mức cộng/trừ máu mỗi phán định.
 * - FEVER_COMBO: Số combo liên tiếp để bật Fever (nhân đôi điểm).
 * - MIN_NOTE_GAP_MS: Khoảng cách tối thiểu giữa hai nốt bất kỳ (ms).
 * - SWITCH_GAP_MS: Khoảng cách tối thiểu khi đổi sang pose khác (ms), đủ thời gian camera nhận diện pose mới.
 * - APPROACH_MS: Thời gian nốt chạy từ mép đường nhịp đến receptor (ms).
 * - POSE_LOOKBACK_MS / POSE_CONFIRM_MS: Cửa sổ chấm trì hoãn (ms trước và sau khi bấm Space) để chờ kết quả camera.
 */
export const BEAT_CONFIG = {
  // Cửa sổ chấm thời điểm gốc (ms)
  SICK_MS: 45,
  GOOD_MS: 90,
  BAD_MS: 135,
  TIMING_SCALE: {
    easy: 1.25,
    normal: 1.0,
    hard: 0.9,
  },
  // Điểm & trọng số Accuracy
  SCORE: {
    sick: 350,
    good: 200,
    bad: 50,
    miss: 0,
    wrong: 0,
  },
  ACC_WEIGHT: {
    sick: 1.0,
    good: 0.75,
    bad: 0.4,
    miss: 0,
    wrong: 0,
  },
  FEVER_COMBO: 20, // Đạt >= 20 combo -> điểm x2 & hiệu ứng Fever
  // Máu kéo co kiểu FNF (0..1)
  HEALTH_START: 0.5,
  HEALTH_DELTA: {
    sick: 0.04,
    good: 0.02,
    bad: -0.01,
    miss: -0.06,
    wrong: -0.05,
  },
  // Ngưỡng xếp hạng Accuracy (%)
  RANK_THRESHOLDS: {
    S: 95,
    A: 85,
    B: 70,
    C: 55,
  },
  // Quy tắc sinh & kiểm tra chart
  COUNTDOWN_BEATS: 4, // Ít nhất 4 phách đếm nhịp trước nốt đầu tiên
  MIN_NOTE_GAP_MS: 220, // Mọi nốt cách nhau tối thiểu 220ms
  SWITCH_GAP_MS: {
    easy: 1100,
    normal: 850,
    hard: 650,
  },
  APPROACH_MS: {
    easy: 2200,
    normal: 1900,
    hard: 1600,
  },
  // Nhận diện pose & chấm trì hoãn trong game nhịp
  POSE_LOOKBACK_MS: 120, // Chấp nhận kết quả camera trong 120ms trước lúc nhấn Space
  POSE_CONFIRM_MS: 150, // Chờ tối đa 150ms sau lúc nhấn Space để xác nhận pose
  EASY_THRESHOLD_OFFSET: -0.10, // Hạ ngưỡng ở Easy để dễ làm quen
  RHYTHM_MIN_HZ: 15, // Sàn tần số nhận diện tối thiểu trong Meme Beat (Hz)
  // Canvas logic & hiệu chuẩn âm thanh
  TRACK_LOGICAL_WIDTH: 220, // Chiều rộng logic canvas đường nhịp
  TRACK_LOGICAL_HEIGHT: 300, // Chiều cao logic canvas đường nhịp
  CANVAS_SCALE: 2, // Hệ số nhân nguyên nội bộ -> 440x600 để PIXEL_SNAP="fine" mượt
  PIXEL_SNAP: 'fine' as const,
  AUDIO_OFFSET_MIN: -300,
  AUDIO_OFFSET_MAX: 300,
  CALIBRATION_BEATS: 8,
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

// Pose 1: Ngạc nhiên (chỉ mặt: nhướn mày, mắt mở to, miệng chữ O — KHÔNG có tay)
const pose1Svg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '..BBYYYYYYYYBB..',
    '.BYYBBYYYYBBYYB.',
    '.BYYYYYYYYYYYYB.',
    '.BYYWWWYYWWWYYB.',
    '.BYYWKWYYWKWYYB.',
    '.BYYWWWYYWWWYYB.',
    '.BYYYYYYYYYYYYB.',
    '.BYYYYBBBBYYYYB.',
    '..BYYBRRRRBYYB..',
    '..BYYBRRRRBYYB..',
    '...BYYBBBBYYB...',
    '....BYYYYYYB....',
    '.....BBBBBB.....',
    '................',
  ],
  {
    B: '#070A15',
    Y: '#E8C27A',
    W: '#F3EFE6',
    K: '#0C1020',
    R: '#FF8C6B',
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
 * - Đặt ảnh thật vào thư mục `public/` (ví dụ `public/memes/pose1.png`) rồi đổi `image: './memes/pose1.png'`,
 *   HOẶC truyền trực tiếp chuỗi base64 Data URL (`data:image/png;base64,...`).
 */
export const MEMES: MemeItem[] = [
  {
    poseId: 1,
    id: 'pose1',
    label: 'NGẠC NHIÊN',
    hint: 'Nhướn mày, mở to mắt, há miệng',
    image: pose1Svg,
    accent: PIXEL_ACCENT_PALETTE[0],
    difficulty: 'Easy',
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
