import { BEAT_CONFIG, MEME_IMAGE_CONFIG, MEMES, resolveMemeAccent } from '../config';
import type { BeatScrollDirection, PoseId, ThemeName } from '../types';

export type PlayerVisualPose = 'idle' | 'pose1' | 'pose2' | 'pose3' | 'pose4' | 'pose5' | 'miss';
export type BotVisualPose = 'bounce0' | 'bounce1' | 'sad';

export interface BeatParticle {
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

export interface TrackNoteRenderItem {
  id: number;
  timeMs: number;
  pose: PoseId;
  judged: boolean;
  missed: boolean;
  pending: boolean;
}

export interface TrackRenderState {
  lanePoses: PoseId[];
  notes: TrackNoteRenderItem[];
  songTimeMs: number;
  bpm: number;
  approachMs: number;
  scrollDir: BeatScrollDirection;
  theme: ThemeName;
  fever: boolean;
  detectedPose: PoseId | null;
  receptorFlashUntil: Record<number, number>; // poseId -> perfNow ms
  receptorPressedUntil: Record<number, number>; // poseId -> perfNow ms
  nowPerf: number;
  particles: BeatParticle[];
  reducedMotion: boolean;
  transparentBg?: boolean;
  noteImageKeys?: Map<number, string>;
  noteBitmaps?: Map<string, ImageBitmap>;
}

export interface StageRenderState {
  theme: ThemeName;
  playerPose: PlayerVisualPose;
  botPose: BotVisualPose;
  beatPhase: number; // 0..1 within current beat
  fever: boolean;
  reducedMotion: boolean;
}

// =========================================================================
// 1. Pixel Grids (Gốc 100%, không dùng asset bên ngoài)
// =========================================================================

// Nhân vật người chơi (24x24) đeo tai nghe retro
const PLAYER_BASE_HEAD = [
  '......BBBBBBBBBBBB......',
  '....BBHHHHHHHHHHHHBB....',
  '...BHHYYYYYYYYYYYYHHB...',
  '..BBHYYYYYYYYYYYYYYHBB..',
  '.BHHBYYYYYYYYYYYYYYBHHB.',
  '.BHHBYYYYYYYYYYYYYYBHHB.',
  '.BHHBYYWWWWYYWWWWYYBHHB.',
];

const PLAYER_BODY = [
  '.....BBBBBBBBBBBBBB.....',
  '....BCCCCCCCCCCCCCCB....',
  '...BCCWWWWWWWWWWWWCCB...',
  '...BCCCCCCCCCCCCCCCCB...',
  '....BBBBCCCCCCCCBBBB....',
  '.......BCCCCCCCCB.......',
  '......BCCCCCCCCCCB......',
  '......BBBBBBBBBBBB......',
  '.......BB......BB.......',
  '......BBB......BBB......',
  '........................',
];

function buildPlayerGrid(pose: PlayerVisualPose): string[] {
  const paletteBody = [...PLAYER_BODY];

  if (pose === 'idle') {
    return [
      ...PLAYER_BASE_HEAD.slice(0, 6),
      '.BHHBYYBBYYYYYYBBYYBHHB.',
      '.BHHBYYBKYYYYYYKBYYBHHB.',
      '.BHHBYYYYYYYYYYYYYYBHHB.',
      '..BBBYYYYBBBBBBYYYYBBB..',
      '....BYYYYYYYYYYYYYYB....',
      '.....BYYYYYYYYYYYYB.....',
      '......BBBBBBBBBBBB......',
      ...paletteBody,
    ].slice(0, 24);
  }

  if (pose === 'pose1') {
    // Ngạc nhiên: nhướn mày cao, mắt mở to, miệng chữ O (không tay)
    return [
      '......BBBBBBBBBBBB......',
      '....BBHHHHHHHHHHHHBB....',
      '...BHHYBBYYYYYYBBYHHB...',
      '..BBHYYYYYYYYYYYYYYHBB..',
      '.BHHBYYWWWWYYWWWWYYBHHB.',
      '.BHHBYYWKWYYYYWKWYYBHHB.',
      '.BHHBYYWWWWYYWWWWYYBHHB.',
      '.BHHBYYYYYYYYYYYYYYBHHB.',
      '.BHHBYYYYBBBBBBYYYYBHHB.',
      '..BBBYYYBRRRRRRBYYYBBB..',
      '....BYYYBRRRRRRBYYYB....',
      '.....BYYYBBBBBBYYYB.....',
      '......BBBBBBBBBBBB......',
      ...paletteBody,
    ].slice(0, 24);
  }

  if (pose === 'pose2') {
    // Im lặng + 1 ngón trỏ đưa lên môi
    return [
      ...PLAYER_BASE_HEAD.slice(0, 6),
      '.BHHBYYBBYYYYYYBBYYBHHB.',
      '.BHHBYYBKYYYYYYKBYYBHHB.',
      '.BHHBYYYYYBBBBYYYYYBHHB.',
      '..BBBYYYYBPPPPBYYYYBBB..',
      '....BYYYYBPPPPBYYYYB....',
      '.....BYYYBPPPPBYYYB.....',
      '......BBBBPPPPBBBB......',
      '.....BBBBBYPPYBBBBB.....',
      '....BCCCCCBPPBCCCCCB....',
      '...BCCWWWWBPPBWWWWCCB...',
      '...BCCCCCCCCCCCCCCCCB...',
      '....BBBBCCCCCCCCBBBB....',
      '.......BCCCCCCCCB.......',
      '......BCCCCCCCCCCB......',
      '......BBBBBBBBBBBB......',
      '.......BB......BB.......',
      '......BBB......BBB......',
      '........................',
    ].slice(0, 24);
  }

  if (pose === 'pose3') {
    // Cười lộ răng + tay alo bên má
    return [
      ...PLAYER_BASE_HEAD.slice(0, 6),
      '.BHHBYYBBYYYYYYBBYYBHHB.',
      '.BHHBYYBKYYYYYYKBYYBHHB.',
      '.BHHBYYBBBBBBBBBBYYBHHB.',
      '..BBBYYBWWWWWWWWBYYB.BBB',
      '....BYYBWWWWWWWWBYYBBYYB',
      '.....BYYBBBBBBBBYYBBYYYB',
      '......BBBBBBBBBBBB.BYYB.',
      '.....BBBBBBBBBBBBBBYYBB.',
      '....BCCCCCCCCCCCCBYYYB..',
      '...BCCWWWWWWWWWWWWCCB...',
      '...BCCCCCCCCCCCCCCCCB...',
      '....BBBBCCCCCCCCBBBB....',
      '.......BCCCCCCCCB.......',
      '......BCCCCCCCCCCB......',
      '......BBBBBBBBBBBB......',
      '.......BB......BB.......',
      '......BBB......BBB......',
      '........................',
    ].slice(0, 24);
  }

  if (pose === 'pose4') {
    // Chắp tay + nhắm 2 mắt
    return [
      ...PLAYER_BASE_HEAD.slice(0, 6),
      '.BHHBYYYYYYYYYYYYYYBHHB.',
      '.BHHBYYBBBYYYYBBBYYBHHB.',
      '.BHHBYYYYYYYYYYYYYYBHHB.',
      '..BBBYYYYYBBBBYYYYYBBB..',
      '....BYYYYYYYYYYYYYYB....',
      '.....BYYYYBBBBYYYYB.....',
      '......BBBBPPPPBBBB......',
      '.....BBBBPPPPPPBBBB.....',
      '....BCCCCBPPPPBCCCCB....',
      '...BCCWWWBPPPPBWWWCCB...',
      '...BCCCCCBPPPPBCCCCCB...',
      '....BBBBCCBPPBCCBBBB....',
      '.......BCCCCCCCCB.......',
      '......BCCCCCCCCCCB......',
      '......BBBBBBBBBBBB......',
      '.......BB......BB.......',
      '......BBB......BBB......',
      '........................',
    ].slice(0, 24);
  }

  if (pose === 'pose5') {
    // Nhíu mày + siết 2 nắm đấm giơ lên
    return [
      ...PLAYER_BASE_HEAD.slice(0, 5),
      '.BHHBYBBYYYYYYYYBBYBHHB.',
      '.BHHBYYKKBYYYYBKKYYBHHB.',
      '.BHHBYYYYYYYYYYYYYYBHHB.',
      '.BHHBYYYBBBBBBBBYYYBHHB.',
      '..BBBYYYYYYYYYYYYYYBBB..',
      '.BBBBYYYYYYYYYYYYYYBBBB.',
      'BYYBB.BBBBBBBBBBBB.BBYYB',
      'BYYB..BCCCCCCCCCCB..BYYB',
      'BYYB.BCCCCCCCCCCCCB.BYYB',
      '.BB..BCCWWWWWWWWCCB..BB.',
      '.....BCCCCCCCCCCCCB.....',
      '......BBBBCCCCBBBB......',
      '.......BCCCCCCCCB.......',
      '......BCCCCCCCCCCB......',
      '......BBBBBBBBBBBB......',
      '.......BB......BB.......',
      '......BBB......BBB......',
      '........................',
    ].slice(0, 24);
  }

  // miss
  return [
    ...PLAYER_BASE_HEAD.slice(0, 6),
    '.BHHBYRRYBYYYYBRRYYBHHB.',
    '.BHHBYYRYYYYYYYYRYYBHHB.',
    '.BHHBYRRYBYYYYBRRYYBHHB.',
    '..BBBYYYYBBRRBBYYYYBBB..',
    '....BYYBRYYYYYYRBYYB....',
    '.....BYYYYYYYYYYYYB.....',
    '......BBBBBBBBBBBB......',
    ...paletteBody,
  ].slice(0, 24);
}

// Đối thủ BOOM-BOT (24x24): robot đầu loa retro
function buildBotGrid(pose: BotVisualPose): string[] {
  const speakerBig = pose === 'bounce1';
  const eyesRow1 =
    pose === 'sad'
      ? '.BGGGGGGGGGGGGGGGGGGGGB.'
      : '.BGGWWWWGGGGGGGGWWWWGGB.';
  const eyesRow2 =
    pose === 'sad'
      ? '.BGGRRGGGGGGGGGGGGRRGGB.'
      : '.BGGWKKWGGGGGGGGWKKWGGB.';
  const mouthRow =
    pose === 'sad'
      ? '.BGGGGGGGRRRRRRGGGGGGGB.'
      : speakerBig
        ? '.BGGGGGGWWWWWWWWGGGGGGB.'
        : '.BGGGGGGGWWWWWWGGGGGGGB.';

  return [
    '...........BB...........',
    '..........BRRB..........',
    '...........BB...........',
    '..BBBBBBBBBBBBBBBBBBBB..',
    '.BGGGGGGGGGGGGGGGGGGGGB.',
    '.BGGCCCCCCCCCCCCCCCCGGB.',
    eyesRow1,
    eyesRow2,
    mouthRow,
    '.BGGCCCCCCCCCCCCCCCCGGB.',
    '.BGGGGGGGGGGGGGGGGGGGGB.',
    '..BBBBBBBBBBBBBBBBBBBB..',
    '.....BBBBBBBBBBBBBB.....',
    '....BGGGGGGGGGGGGGGB....',
    speakerBig ? '...BGGWWWWGGGGWWWWGGB...' : '...BGGGWWGGGGGGWWGGGB...',
    speakerBig ? '...BGGWKKWGGGGWKKWGGB...' : '...BGGGKKGGGGGGKKGGGB...',
    speakerBig ? '...BGGWWWWGGGGWWWWGGB...' : '...BGGGWWGGGGGGWWGGGB...',
    '....BGGGGGGGGGGGGGGB....',
    '.....BBBBBBBBBBBBBB.....',
    '......BBB......BBB......',
    '......BBB......BBB......',
    '.....BBBB......BBBB.....',
    '........................',
    '........................',
  ];
}

// Icon nhỏ 16x16 cho thanh máu kiểu FNF
const PLAYER_HEALTH_ICON_GRID = [
  '................',
  '...BBBBBBBBBB...',
  '..BHHHHHHHHHHB..',
  '.BHYYYYYYYYYYHB.',
  '.BHYYBBYYBBYYHB.',
  '.BHYYBKYYKBYYHB.',
  '.BHYYYYYYYYYYHB.',
  '..BYYBBBBBBYYB..',
  '..BYYYYYYYYYYB..',
  '...BYYYYYYYYB...',
  '....BBBBBBBB....',
  '...BCCCCCCCCB...',
  '..BCCCCCCCCCCB..',
  '..BBBBBBBBBBBB..',
  '................',
  '................',
];

const BOT_HEALTH_ICON_GRID = [
  '................',
  '.......BB.......',
  '......BRRB......',
  '..BBBBBBBBBBBB..',
  '.BGGGGGGGGGGGGB.',
  '.BGGWWGGGGWWGGB.',
  '.BGGWKGGGGKWGGB.',
  '.BGGGGGGGGGGGGB.',
  '.BGGGGWWWWGGGGB.',
  '.BGGGGGGGGGGGGB.',
  '..BBBBBBBBBBBB..',
  '....BGGWWGGB....',
  '....BGGKKGGB....',
  '....BBBBBBBB....',
  '................',
  '................',
];

// 16x16 sprite gốc cho mỗi pose (lấy đồng bộ trực quan với 5 pose trong config)
const POSE_SPRITE_GRIDS: Record<PoseId, string[]> = {
  1: [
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
  2: [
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
  3: [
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
  4: [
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
  5: [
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
};

// Mũi tên trang trí trên receptor (8x8 pixel, chỉ để trang trí)
const RECEPTOR_ARROWS: Record<number, string[]> = {
  0: ['...BB...', '..BBBB..', '.BBBBBB.', 'BBBBBBBB', '...BB...', '...BB...', '...BB...', '...BB...'], // up
  1: ['....BB..', '...BBB..', '..BBBB..', 'BBBBBBBB', '..BBBB..', '...BBB..', '....BB..', '........'], // left
  2: ['...BB...', '...BB...', '...BB...', '...BB...', 'BBBBBBBB', '.BBBBBB.', '..BBBB..', '...BB...'], // down
  3: ['..BB....', '..BBB...', '..BBBB..', 'BBBBBBBB', '..BBBB..', '..BBB...', '..BB....', '........'], // right
  4: ['...BB...', '..BBBB..', '.BBBBBB.', 'BBBBBBBB', '.BBBBBB.', '..BBBB..', '...BB...', '........'], // diamond
};

// =========================================================================
// 2. Cache Pre-render Offscreen Canvases (mỗi theme 1 lần)
// =========================================================================

interface ThemeSpriteAtlas {
  player: Record<PlayerVisualPose, HTMLCanvasElement>;
  bot: Record<BotVisualPose, HTMLCanvasElement>;
  playerHealth: HTMLCanvasElement;
  botHealth: HTMLCanvasElement;
  noteTiles: Record<PoseId, HTMLCanvasElement>;
  noteFrameTiles: Record<PoseId, HTMLCanvasElement>;
  receptorArrows: HTMLCanvasElement[];
}

const atlasCache: Partial<Record<ThemeName, ThemeSpriteAtlas>> = {};
const trackBgCache = new Map<string, HTMLCanvasElement>();

function gridToCanvas(grid: string[], palette: Record<string, string>): HTMLCanvasElement {
  const h = grid.length;
  const w = grid[0]?.length ?? 16;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (octx) {
    for (let y = 0; y < h; y++) {
      const row = grid[y];
      for (let x = 0; x < w; x++) {
        const fill = palette[row[x]];
        if (fill) {
          octx.fillStyle = fill;
          octx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  return off;
}

function getThemeAtlas(theme: ThemeName): ThemeSpriteAtlas | null {
  if (typeof document === 'undefined') return null;
  const existing = atlasCache[theme];
  if (existing) return existing;

  const isPixel = theme === 'pixel';
  const charPalette: Record<string, string> = isPixel
    ? {
        B: '#070A15',
        H: '#FF8C6B',
        Y: '#E8C27A',
        W: '#F3EFE6',
        K: '#070A15',
        R: '#FF4D4D',
        C: '#34D3A0',
        P: '#A99BFF',
        G: '#62B6F7',
      }
    : {
        B: '#0B1126',
        H: '#FB7185',
        Y: '#FDE68A',
        W: '#F8FAFC',
        K: '#0F172A',
        R: '#F43F5E',
        C: '#38BDF8',
        P: '#C084FC',
        G: '#6366F1',
      };

  const botPalette: Record<string, string> = isPixel
    ? {
        B: '#070A15',
        R: '#FF4D4D',
        G: '#475569',
        C: '#1E293B',
        W: '#34D3A0',
        K: '#E8C27A',
      }
    : {
        B: '#0B1126',
        R: '#FB7185',
        G: '#4F46E5',
        C: '#1E1B4B',
        W: '#38BDF8',
        K: '#FBBF24',
      };

  const posePalettes: Record<PoseId, Record<string, string>> = {
    1: { B: '#070A15', Y: '#E8C27A', W: '#F3EFE6', K: '#0C1020', R: '#FF8C6B' },
    2: { B: '#070A15', Y: '#E8C27A', W: '#F3EFE6', K: '#0C1020', R: '#FF8C6B', P: '#FF8C6B' },
    3: { B: '#070A15', Y: '#E8C27A', W: '#F3EFE6', K: '#0C1020', C: '#62B6F7' },
    4: { B: '#070A15', Y: '#E8C27A', P: '#A99BFF' },
    5: { B: '#070A15', Y: '#E8C27A', K: '#FF4D4D', C: '#2DD4E6' },
  };

  const player: Record<PlayerVisualPose, HTMLCanvasElement> = {
    idle: gridToCanvas(buildPlayerGrid('idle'), charPalette),
    pose1: gridToCanvas(buildPlayerGrid('pose1'), charPalette),
    pose2: gridToCanvas(buildPlayerGrid('pose2'), charPalette),
    pose3: gridToCanvas(buildPlayerGrid('pose3'), charPalette),
    pose4: gridToCanvas(buildPlayerGrid('pose4'), charPalette),
    pose5: gridToCanvas(buildPlayerGrid('pose5'), charPalette),
    miss: gridToCanvas(buildPlayerGrid('miss'), charPalette),
  };

  const bot: Record<BotVisualPose, HTMLCanvasElement> = {
    bounce0: gridToCanvas(buildBotGrid('bounce0'), botPalette),
    bounce1: gridToCanvas(buildBotGrid('bounce1'), botPalette),
    sad: gridToCanvas(buildBotGrid('sad'), botPalette),
  };

  const playerHealth = gridToCanvas(PLAYER_HEALTH_ICON_GRID, charPalette);
  const botHealth = gridToCanvas(BOT_HEALTH_ICON_GRID, botPalette);

  // Pre-render ô nốt pixel 32x32 internal (nền màu accent + viền + sprite 16x16 ở giữa)
  // và khung ô nốt trống (noteFrameTiles) để chèn ảnh meme bên trong khi NOTE_STYLE = "framed"
  const noteTiles = {} as Record<PoseId, HTMLCanvasElement>;
  const noteFrameTiles = {} as Record<PoseId, HTMLCanvasElement>;
  const poseIds: PoseId[] = [1, 2, 3, 4, 5];
  for (let i = 0; i < poseIds.length; i++) {
    const pid = poseIds[i];
    const meme = MEMES.find((m) => m.poseId === pid) ?? MEMES[0];
    const accent = resolveMemeAccent(meme, pid - 1, theme);
    const tile = document.createElement('canvas');
    tile.width = 48;
    tile.height = 48;
    const tctx = tile.getContext('2d');
    if (tctx) {
      tctx.imageSmoothingEnabled = false;
      // Viền ngoài tối
      tctx.fillStyle = isPixel ? '#070A15' : '#0B1126';
      tctx.fillRect(0, 0, 48, 48);
      // Viền accent dày
      tctx.fillStyle = accent.border;
      tctx.fillRect(3, 3, 42, 42);
      // Highlight trên
      tctx.fillStyle = 'rgba(255,255,255,0.35)';
      tctx.fillRect(4, 4, 40, 3);
      // Lõi tối chứa sprite pose
      tctx.fillStyle = isPixel ? '#11162E' : '#131B3D';
      tctx.fillRect(7, 7, 34, 34);
      // Vẽ sprite 16x16 phóng x2 (32x32)
      const spriteCanvas = gridToCanvas(POSE_SPRITE_GRIDS[pid], posePalettes[pid]);
      tctx.drawImage(spriteCanvas, 8, 8, 32, 32);
    }
    noteTiles[pid] = tile;

    const frameTile = document.createElement('canvas');
    frameTile.width = 48;
    frameTile.height = 48;
    const fctx = frameTile.getContext('2d');
    if (fctx) {
      fctx.imageSmoothingEnabled = false;
      // Viền ngoài tối
      fctx.fillStyle = isPixel ? '#070A15' : '#0B1126';
      fctx.fillRect(0, 0, 48, 48);
      // Viền accent theo làn
      fctx.fillStyle = accent.border;
      fctx.fillRect(2, 2, 44, 44);
      // Highlight nhẹ trên mép khung
      fctx.fillStyle = 'rgba(255,255,255,0.35)';
      fctx.fillRect(3, 3, 42, 2);
      // Nền tối bên trong khung để đặt ảnh meme
      fctx.fillStyle = isPixel ? '#11162E' : '#131B3D';
      fctx.fillRect(5, 5, 38, 38);
    }
    noteFrameTiles[pid] = frameTile;
  }

  const receptorArrows = [0, 1, 2, 3, 4].map((idx) =>
    gridToCanvas(RECEPTOR_ARROWS[idx], { B: '#F3EFE6' })
  );

  const atlas: ThemeSpriteAtlas = {
    player,
    bot,
    playerHealth,
    botHealth,
    noteTiles,
    noteFrameTiles,
    receptorArrows,
  };
  atlasCache[theme] = atlas;
  return atlas;
}

export function getHealthIconDataUrls(theme: ThemeName): {
  playerUrl: string;
  botUrl: string;
} {
  const atlas = getThemeAtlas(theme);
  if (!atlas) return { playerUrl: '', botUrl: '' };
  return {
    playerUrl: atlas.playerHealth.toDataURL(),
    botUrl: atlas.botHealth.toDataURL(),
  };
}

export function getPoseSpriteDataUrl(pose: PoseId, theme: ThemeName): string {
  const atlas = getThemeAtlas(theme);
  if (!atlas) return '';
  return atlas.noteTiles[pose]?.toDataURL() ?? '';
}

export function getStageCharacterFallbackUrls(theme: ThemeName): {
  playerUrl: string;
  botUrl: string;
  botSadUrl: string;
} {
  const atlas = getThemeAtlas(theme);
  if (!atlas) return { playerUrl: '', botUrl: '', botSadUrl: '' };
  return {
    playerUrl: atlas.player.idle.toDataURL(),
    botUrl: atlas.bot.bounce0.toDataURL(),
    botSadUrl: atlas.bot.sad.toDataURL(),
  };
}

function getTrackBackground(
  theme: ThemeName,
  laneCount: number,
  scrollDir: BeatScrollDirection,
  internalW: number,
  internalH: number
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${theme}:${laneCount}:${scrollDir}:${internalW}x${internalH}`;
  const cached = trackBgCache.get(key);
  if (cached) return cached;

  const off = document.createElement('canvas');
  off.width = internalW;
  off.height = internalH;
  const ctx = off.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const isPixel = theme === 'pixel';
  if (isPixel) {
    ctx.fillStyle = '#0C1020';
    ctx.fillRect(0, 0, internalW, internalH);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, internalH);
    grad.addColorStop(0, '#0B1126');
    grad.addColorStop(1, '#151E46');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, internalW, internalH);
  }

  // Vẽ các dải làn tĩnh
  const { laneWidth, startX, receptorY } = getTrackGeometry(laneCount, scrollDir, internalW, internalH);
  for (let i = 0; i < laneCount; i++) {
    const lx = startX + i * laneWidth;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.012)';
    ctx.fillRect(lx + 2, 0, laneWidth - 4, internalH);
    if (i > 0) {
      ctx.fillStyle = isPixel ? '#1D254A' : 'rgba(148,163,255,0.14)';
      ctx.fillRect(lx, 0, 2, internalH);
    }
  }

  // Đường receptor ngang tĩnh
  ctx.fillStyle = isPixel ? 'rgba(232,194,122,0.22)' : 'rgba(148,163,255,0.24)';
  ctx.fillRect(startX, receptorY - 2, laneCount * laneWidth, 4);

  trackBgCache.set(key, off);
  return off;
}

export function getTrackGeometry(
  laneCount: number,
  scrollDir: BeatScrollDirection,
  internalW: number,
  internalH: number
): {
  laneWidth: number;
  startX: number;
  receptorY: number;
  tileSize: number;
} {
  const maxLaneW = laneCount <= 3 ? 116 : laneCount === 4 ? 98 : 80;
  const totalMargin = 20;
  const laneWidth = Math.min(maxLaneW, Math.floor((internalW - totalMargin) / laneCount));
  const totalW = laneWidth * laneCount;
  const startX = Math.floor((internalW - totalW) / 2);
  const receptorY = scrollDir === 'up' ? Math.round(internalH * 0.14) : Math.round(internalH * 0.86);
  const tileSize = Math.min(laneWidth - 10, 68);
  return { laneWidth, startX, receptorY, tileSize };
}

export function getBeatNoteInnerSize(tileSize: number): number {
  if (MEME_IMAGE_CONFIG.NOTE_STYLE === 'bare') {
    return tileSize;
  }
  const frameBorderPx = Math.round((5 / 48) * tileSize);
  const padPx = Math.max(0, MEME_IMAGE_CONFIG.NOTE_PADDING_PX);
  return Math.max(16, tileSize - (frameBorderPx + padPx) * 2);
}

// =========================================================================
// 3. Pool hạt cố định (0 cấp phát trong vòng rAF)
// =========================================================================

export function createBeatParticlePool(size = 48): BeatParticle[] {
  const pool: BeatParticle[] = [];
  for (let i = 0; i < size; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 4,
      color: '#E8C27A',
    });
  }
  return pool;
}

export function spawnBeatParticles(
  pool: BeatParticle[],
  cx: number,
  cy: number,
  color: string,
  count: number
): void {
  let spawned = 0;
  for (let i = 0; i < pool.length && spawned < count; i++) {
    const p = pool[i];
    if (p.active) continue;
    const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (Math.random() - 0.5) * 0.4;
    const speed = 70 + Math.random() * 140;
    p.active = true;
    p.x = cx;
    p.y = cy;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
    p.maxLife = 0.25 + Math.random() * 0.18;
    p.life = p.maxLife;
    p.size = spawned % 2 === 0 ? 6 : 4;
    p.color = color;
    spawned += 1;
  }
}

export function stepBeatParticles(pool: BeatParticle[], dtSec: number): void {
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    p.life -= dtSec;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;
    p.vy += 180 * dtSec;
  }
}

// =========================================================================
// 4. Vẽ Canvas Đường Nhịp (PIXEL_SNAP = "fine", imageSmoothingEnabled = false)
// =========================================================================

export function drawBeatTrackFrame(
  ctx: CanvasRenderingContext2D,
  state: TrackRenderState
): void {
  const scale = BEAT_CONFIG.CANVAS_SCALE;
  const internalW = BEAT_CONFIG.TRACK_LOGICAL_WIDTH * scale;
  const internalH = BEAT_CONFIG.TRACK_LOGICAL_HEIGHT * scale;
  ctx.imageSmoothingEnabled = false;

  const laneCount = state.lanePoses.length;
  const atlas = getThemeAtlas(state.theme);
  const { laneWidth, startX, receptorY, tileSize } = getTrackGeometry(
    laneCount,
    state.scrollDir,
    internalW,
    internalH
  );

  if (state.transparentBg) {
    ctx.clearRect(0, 0, internalW, internalH);
    const trackW = laneWidth * laneCount;
    // Scrim tối bán trong suốt sau các làn nốt để đảm bảo tương phản rõ trên mọi ảnh GIF nền
    ctx.fillStyle = 'rgba(7, 10, 21, 0.72)';
    ctx.fillRect(startX - 4, 0, trackW + 8, internalH);

    for (let i = 0; i < laneCount; i++) {
      const lx = startX + i * laneWidth;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.015)';
      ctx.fillRect(lx + 2, 0, laneWidth - 4, internalH);
      if (i > 0) {
        ctx.fillStyle = state.theme === 'pixel' ? 'rgba(29, 37, 74, 0.85)' : 'rgba(148,163,255,0.22)';
        ctx.fillRect(lx, 0, 2, internalH);
      }
    }

    // Viền nhẹ 2 mép đường nhịp
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(startX - 2, 0, 2, internalH);
    ctx.fillRect(startX + trackW, 0, 2, internalH);

    // Đường receptor ngang tĩnh
    ctx.fillStyle = state.theme === 'pixel' ? 'rgba(232,194,122,0.34)' : 'rgba(148,163,255,0.34)';
    ctx.fillRect(startX, receptorY - 2, trackW, 4);
  } else {
    const bg = getTrackBackground(state.theme, laneCount, state.scrollDir, internalW, internalH);
    if (bg) {
      ctx.drawImage(bg, 0, 0);
    } else {
      ctx.fillStyle = '#0C1020';
      ctx.fillRect(0, 0, internalW, internalH);
    }
  }

  // Vạch nhịp (beat bar) chạy theo songTimeMs
  const beatMs = 60000 / Math.max(40, state.bpm);
  const travelSpan = state.scrollDir === 'up' ? internalH - receptorY : receptorY;
  const speedPxPerMs = travelSpan / Math.max(400, state.approachMs);
  const minVisibleMs = state.songTimeMs - 220;
  const maxVisibleMs = state.songTimeMs + state.approachMs + 150;
  const firstBeat = Math.max(0, Math.floor(minVisibleMs / beatMs));
  const lastBeat = Math.ceil(maxVisibleMs / beatMs);

  ctx.fillStyle = state.fever
    ? 'rgba(232, 194, 122, 0.16)'
    : state.theme === 'pixel'
      ? 'rgba(148, 163, 184, 0.12)'
      : 'rgba(148, 163, 255, 0.12)';
  for (let b = firstBeat; b <= lastBeat; b++) {
    const tBeat = b * beatMs;
    const rawY =
      state.scrollDir === 'up'
        ? receptorY + (tBeat - state.songTimeMs) * speedPxPerMs
        : receptorY - (tBeat - state.songTimeMs) * speedPxPerMs;
    const snapY = Math.round(rawY);
    if (snapY >= 0 && snapY < internalH) {
      ctx.fillRect(startX, snapY, laneWidth * laneCount, b % 4 === 0 ? 3 : 1);
    }
  }

  // Viền Fever chạy nhẹ 2 bên đường nhịp
  if (state.fever) {
    const pulse = state.reducedMotion ? 0.65 : 0.45 + 0.35 * Math.sin(state.nowPerf * 0.012);
    ctx.fillStyle = `rgba(232, 194, 122, ${pulse.toFixed(2)})`;
    ctx.fillRect(startX - 4, 0, 4, internalH);
    ctx.fillRect(startX + laneCount * laneWidth, 0, 4, internalH);
  }

  // Vẽ các receptor ở đầu làn
  const halfTile = Math.floor(tileSize / 2);
  for (let i = 0; i < laneCount; i++) {
    const pose = state.lanePoses[i];
    const meme = MEMES.find((m) => m.poseId === pose) ?? MEMES[0];
    const accent = resolveMemeAccent(meme, pose - 1, state.theme);
    const cx = Math.floor(startX + i * laneWidth + laneWidth / 2);
    const isDetected = state.detectedPose === pose;
    const isPressed = (state.receptorPressedUntil[pose] ?? 0) > state.nowPerf;
    const isFlashed = (state.receptorFlashUntil[pose] ?? 0) > state.nowPerf;

    const sizeOffset = isPressed ? -4 : isFlashed ? 4 : 0;
    const drawHalf = halfTile + Math.floor(sizeOffset / 2);
    const rx = cx - drawHalf;
    const ry = receptorY - drawHalf;
    const rw = drawHalf * 2;

    // Nền receptor sáng lên khi pose người chơi khớp hoặc lúc vừa bấm/trúng
    if (isFlashed) {
      ctx.fillStyle = state.fever ? '#E8C27A' : accent.border;
      ctx.fillRect(rx - 4, ry - 4, rw + 8, rw + 8);
    } else if (isDetected) {
      ctx.fillStyle = accent.border;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(rx - 2, ry - 2, rw + 4, rw + 4);
      ctx.globalAlpha = 1;
    }

    // Khung receptor
    ctx.fillStyle = isDetected ? accent.border : isPressed ? '#F3EFE6' : 'rgba(148,163,184,0.45)';
    ctx.fillRect(rx, ry, rw, rw);
    ctx.fillStyle = state.theme === 'pixel' ? '#0C1020' : '#0F1634';
    ctx.fillRect(rx + 4, ry + 4, rw - 8, rw - 8);

    // Mũi tên trang trí bên trong receptor
    if (atlas) {
      const arrow = atlas.receptorArrows[i % atlas.receptorArrows.length];
      ctx.globalAlpha = isDetected || isFlashed ? 0.9 : 0.42;
      const aSize = Math.floor(rw * 0.48);
      ctx.drawImage(
        arrow,
        Math.round(cx - aSize / 2),
        Math.round(receptorY - aSize / 2),
        aSize,
        aSize
      );
      ctx.globalAlpha = 1;
    }
  }

  // Vẽ các nốt đang hiển thị (y = receptorY + (tNote - songTime) * speed, snapFine theo internal px)
  for (let i = 0; i < state.notes.length; i++) {
    const note = state.notes[i];
    if (note.judged) continue;
    const laneIdx = state.lanePoses.indexOf(note.pose);
    if (laneIdx === -1) continue;

    const dtNoteMs = note.timeMs - state.songTimeMs;
    if (dtNoteMs > state.approachMs + 140 || dtNoteMs < -420) continue;

    const rawY =
      state.scrollDir === 'up'
        ? receptorY + dtNoteMs * speedPxPerMs
        : receptorY - dtNoteMs * speedPxPerMs;
    // PIXEL_SNAP = "fine": làm tròn tới pixel canvas nội bộ (đã nhân scale 2) để cuộn mượt không giật
    const ny = Math.round(rawY);
    if (ny < -tileSize || ny > internalH + tileSize) continue;

    const cx = Math.floor(startX + laneIdx * laneWidth + laneWidth / 2);
    const nx = cx - halfTile;
    const drawY = ny - halfTile;

    if (note.missed) {
      ctx.globalAlpha = 0.35;
    } else if (note.pending) {
      ctx.globalAlpha = 0.78;
    }

    const memeKey = MEME_IMAGE_CONFIG.ENABLED_BEAT
      ? state.noteImageKeys?.get(note.id)
      : undefined;
    const memeBitmap = memeKey ? state.noteBitmaps?.get(memeKey) : undefined;

    if (memeBitmap && memeBitmap.width > 0 && memeBitmap.height > 0) {
      if (MEME_IMAGE_CONFIG.NOTE_STYLE === 'framed') {
        const frameTile = atlas?.noteFrameTiles[note.pose];
        if (frameTile) {
          ctx.drawImage(frameTile, nx, drawY, tileSize, tileSize);
        }
      }
      const innerSize = getBeatNoteInnerSize(tileSize);
      const offset = Math.floor((tileSize - innerSize) / 2);
      const boxX = nx + offset;
      const boxY = drawY + offset;

      const scale = Math.min(innerSize / memeBitmap.width, innerSize / memeBitmap.height);
      const drawW = Math.max(1, Math.round(memeBitmap.width * scale));
      const drawH = Math.max(1, Math.round(memeBitmap.height * scale));
      const imgX = boxX + Math.floor((innerSize - drawW) / 2);
      const imgY = boxY + Math.floor((innerSize - drawH) / 2);

      const smooth = MEME_IMAGE_CONFIG.IMAGE_RENDERING !== 'pixelated';
      if (smooth) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }
      ctx.drawImage(memeBitmap, imgX, imgY, drawW, drawH);
      if (smooth) {
        ctx.imageSmoothingEnabled = false;
      }
    } else {
      const tile = atlas?.noteTiles[note.pose];
      if (tile) {
        ctx.drawImage(tile, nx, drawY, tileSize, tileSize);
      } else {
        ctx.fillStyle = '#34D3A0';
        ctx.fillRect(nx, drawY, tileSize, tileSize);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Vẽ các hạt từ pool cố định
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    if (!p.active) continue;
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

// =========================================================================
// 5. Vẽ Canvas Sân Khấu Nhân Vật (Người chơi + BOOM-BOT)
// =========================================================================

export function drawBeatStageFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: StageRenderState
): void {
  ctx.imageSmoothingEnabled = false;
  const isPixel = state.theme === 'pixel';

  if (isPixel) {
    ctx.fillStyle = '#0C1020';
    ctx.fillRect(0, 0, w, h);
    // Sân khấu pixel
    ctx.fillStyle = '#182042';
    ctx.fillRect(0, h - 34, w, 34);
    ctx.fillStyle = '#E8C27A';
    ctx.fillRect(0, h - 34, w, 3);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0B1126');
    grad.addColorStop(1, '#141D44');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1D2758';
    ctx.fillRect(0, h - 34, w, 34);
    ctx.fillStyle = '#6366F1';
    ctx.fillRect(0, h - 34, w, 2);
  }

  // Đèn sân khấu đơn giản
  if (state.fever) {
    ctx.fillStyle = isPixel ? 'rgba(232,194,122,0.14)' : 'rgba(251,191,36,0.15)';
    ctx.fillRect(10, 8, w - 20, h - 46);
  }

  const atlas = getThemeAtlas(state.theme);
  if (!atlas) return;

  const bounceOffset = state.reducedMotion
    ? 0
    : Math.round(Math.max(0, Math.sin(state.beatPhase * Math.PI)) * -5);

  const spriteSize = Math.min(84, Math.floor(w * 0.4));
  const floorY = h - 30;

  // BOOM-BOT bên trái
  const botSprite = atlas.bot[state.botPose];
  const botX = Math.round(w * 0.25 - spriteSize / 2);
  const botY = floorY - spriteSize + (state.botPose === 'sad' ? 2 : bounceOffset);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(botX + 10, floorY - 3, spriteSize - 20, 5);
  ctx.drawImage(botSprite, botX, botY, spriteSize, spriteSize);

  // Người chơi bên phải (đổi sprite theo pose trúng nhịp)
  const playerSprite = atlas.player[state.playerPose];
  const playerX = Math.round(w * 0.75 - spriteSize / 2);
  const playerBounce = state.playerPose !== 'idle' && state.playerPose !== 'miss' ? -4 : bounceOffset;
  const playerY = floorY - spriteSize + playerBounce;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(playerX + 10, floorY - 3, spriteSize - 20, 5);
  ctx.drawImage(playerSprite, playerX, playerY, spriteSize, spriteSize);
}
