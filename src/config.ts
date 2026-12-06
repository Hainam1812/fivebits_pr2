import type { MemeItem } from './types';

/**
 * Đường dẫn model Google Teachable Machine:
 * - Dùng model trên máy: chép 3 file (model.json, metadata.json, weights.bin)
 *   vào thư mục `public/model/` ở gốc dự án và giữ nguyên giá trị '/model/'.
 * - Dùng model online: dán link đã Upload từ Teachable Machine, ví dụ:
 *   "https://teachablemachine.withgoogle.com/models/AbCdEfGhI/"
 * Code sẽ tự nối thêm "model.json" và "metadata.json".
 */
export const MODEL_URL = '/model/';

// Ngưỡng xác suất để tính là khớp biểu cảm (0.75 = 75%)
export const THRESHOLD = 0.75;

// Số lần dự đoán liên tiếp >= THRESHOLD để giành chiến thắng
export const STABLE_FRAMES = 3;

// Thời gian tối đa mỗi lượt chơi (giây)
export const GAME_SECONDS = 30;

// Chu kỳ chạy model.predict() (mili-giây) - giữ webcam.update() mượt mỗi frame
export const PREDICT_INTERVAL_MS = 200;

/**
 * LƯU Ý QUAN TRỌNG KHI TRAIN MODEL TEACHABLE MACHINE:
 * Nên thêm 1 lớp "Neutral" hoặc "Không diễn" (chụp lúc ngồi bình thường)
 * trong Teachable Machine để chống ăn gian khi người chơi chưa tạo dáng!
 */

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

// 1. SỐC TOÀN TẬP (Surprised) - Mặt tròn mắt to, miệng chữ O
const shockedSvg = renderPixelSvg(
  [
    '................',
    '..B..........B..',
    '.BYB........BYB.',
    '.BYYB..BB..BYYB.',
    '..BYYBYYYYBYYB..',
    '..BYYYYYYYYYYB..',
    '.BYYWWBYYBWWYYB.',
    '.BYYWKBYYBWKYYB.',
    '.BYYYYYYYYYYYYB.',
    '.BBRYYYYYYYYRBB.',
    '.BRRYYBBBBYYRRB.',
    '..BYYBMMMMBYYB..',
    '..BYYBMMMMBYYB..',
    '...BYYBBBBYYB...',
    '....BBBBBBBB....',
    '................',
  ],
  {
    B: '#0d071c',
    Y: '#ffd23f',
    W: '#f8f7ff',
    K: '#1a1033',
    R: '#ff4d4d',
    M: '#9c2246',
  }
);

// 2. SUY NGẪM (Thinking) - Nhướng mày, tay chống cằm
const thinkingSvg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BYYYYYYYYB...',
    '..BYYBBYYBYYYB..',
    '..BYBYYYYYBBYB..',
    '..BYYWWBYYWWYB..',
    '..BYYKWBYYKWYB..',
    '..BYYYYYYYYYYB..',
    '..BYYYYBBBBYYB..',
    '...BYYYYYYYYB...',
    '...BBBBYYYYBB...',
    '..BYYYYYYYYB....',
    '..BYYBBBBYYB....',
    '..BYYB..BBBB....',
    '...BB...........',
    '................',
  ],
  {
    B: '#0d071c',
    Y: '#ffd23f',
    W: '#f8f7ff',
    K: '#1a1033',
  }
);

// 3. CƯỜI TÍT MẮT (Happy) - Cười tươi răng trắng + giơ ngón cái
const happySvg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BCCCCCCCCB...',
    '..BCCCCCCCCCCB..',
    '..BCCBBCCBBCCB..',
    '..BCBCCBBCBCCB..',
    '..BCCCCCCCCCCB..',
    '..BCRCCCCCCRCB..',
    '..BCBBBBBBBBCCB.',
    '..BCBWWWWWWBCB..',
    '..BCCBBBBBBCCB.B',
    '...BCCCCCCCCB.BY',
    '...BBBBBBBBBB.BY',
    '........BBBBB.BY',
    '........BYYYYBB.',
    '.........BBBB...',
  ],
  {
    B: '#0d071c',
    C: '#3ddc84',
    W: '#f8f7ff',
    R: '#ff4d4d',
    Y: '#ffd23f',
  }
);

// 4. CĂNG CỰC (Angry) - Lông mày chữ V, nghiến răng cực gắt
const angrySvg = renderPixelSvg(
  [
    '................',
    '....BBBBBBBB....',
    '...BRRRRRRRRB...',
    '..BRBBRRRRBBBR..',
    '..BRRBBYYBBRRB..',
    '..BRWWBRRBWWRB..',
    '..BRKWBRRBKWRB..',
    '..BRRRRRRRRRRB..',
    '..BRRBBBBBBBRB..',
    '..BRBWWBBWWBRB..',
    '..BRBWWBBWWBRB..',
    '..BRRBBBBBBBRB..',
    '...BRRRRRRRRB...',
    '....BBBBBBBB....',
    '..OO........OO..',
    '................',
  ],
  {
    B: '#0d071c',
    R: '#ff4d4d',
    Y: '#ffd23f',
    W: '#f8f7ff',
    K: '#1a1033',
    O: '#ff924d',
  }
);

export const MEMES: MemeItem[] = [
  {
    id: 'surprised',
    label: 'SỐC TOÀN TẬP',
    className: 'Surprised', // Phải khớp CHÍNH XÁC tên class trong Teachable Machine
    hint: 'Mở to mắt, há miệng chữ O thật bất ngờ!',
    image: shockedSvg,
  },
  {
    id: 'thinking',
    label: 'SUY NGẪM',
    className: 'Thinking', // Phải khớp CHÍNH XÁC tên class trong Teachable Machine
    hint: 'Đưa tay chống cằm, nhướng mày suy tư!',
    image: thinkingSvg,
  },
  {
    id: 'happy',
    label: 'CƯỜI TÍT MẮT',
    className: 'Happy', // Phải khớp CHÍNH XÁC tên class trong Teachable Machine
    hint: 'Cười thật tươi và giơ ngón tay cái!',
    image: happySvg,
  },
  {
    id: 'angry',
    label: 'CĂNG CỰC',
    className: 'Angry', // Phải khớp CHÍNH XÁC tên class trong Teachable Machine
    hint: 'Cau mày chữ V, nghiến răng đầy quyết tâm!',
    image: angrySvg,
  },
];
