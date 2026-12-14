import { BEAT_TITLE_LOGO_DATA_URL } from './beatLogoData';

// =========================================================================
// 1. NẠP TẤT CẢ ASSET MEME BEAT VÀO 1 FILE HTML (vite-plugin-singlefile)
// =========================================================================

const rawBeatModules = import.meta.glob<string>(
  '/src/assets/beat/background/**/*.{png,gif,webp,jpg,jpeg}',
  {
    eager: true,
    query: '?url',
    import: 'default',
  }
);

export function normalizeAssetKey(rawPath: string): string {
  return rawPath
    .normalize('NFC')
    .replace(/^.*\/src\/assets\/beat\/background\//i, '')
    .replace(/^\/+/, '')
    .toLowerCase();
}

const ASSET_URL_MAP = new Map<string, string>();
for (const [fullPath, url] of Object.entries(rawBeatModules)) {
  if (typeof url !== 'string' || !url) continue;
  const key = normalizeAssetKey(fullPath);
  if (key) {
    ASSET_URL_MAP.set(key, url);
  }
}

export const BEAT_LOGO_KEY = '__inline__/title-logo.gif';
ASSET_URL_MAP.set(BEAT_LOGO_KEY, BEAT_TITLE_LOGO_DATA_URL);

// =========================================================================
// 2. CATALOG DỮ LIỆU THEO WEB MẪU (Bro Whats Your Face - web mau.html)
// =========================================================================

export const BEAT_UI_KEYS = {
  room: '2. background trống/TV mặc định.gif',
  winText: '1. Ý tưởng giao diện/Chu WIN do.png',
  loseText: '1. Ý tưởng giao diện/Chu LOSER.png',
  boom: '1. Ý tưởng giao diện/Nổ + Loser.gif',
  endWin: '1. Ý tưởng giao diện/TV cup.gif',
  endLose: '1. Ý tưởng giao diện/TV re sau khi thua.gif',
  logo: BEAT_LOGO_KEY,
} as const;

export interface BeatBgDef {
  name: string;
  key: string;
  fallbackColor: string;
}

export const BEAT_BGS: BeatBgDef[] = [
  { name: 'TRƯỜNG SÁNG', key: '2. background trống/HCMUS sang.gif', fallbackColor: '#1e2c54' },
  { name: 'TRƯỜNG CHIỀU', key: '2. background trống/HCMUS chieu.gif', fallbackColor: '#3a2244' },
  { name: 'TRƯỜNG TỐI', key: '2. background trống/HCMUS toi.gif', fallbackColor: '#0c1026' },
  { name: 'FAMILYMART', key: '2. background trống/Family mart.gif', fallbackColor: '#12263e' },
  { name: 'CÔNG VIÊN', key: '2. background trống/Cong vien dem pixel (ver2).gif', fallbackColor: '#10242c' },
  { name: 'CÔNG VIÊN 2', key: '2. background trống/Cong vien dem pixel.gif', fallbackColor: '#0e1e2b' },
  { name: 'SÂN THƯỢNG', key: '2. background trống/sân thương ver1.gif', fallbackColor: '#1a163a' },
  { name: 'SÂN THƯỢNG 2', key: '2. background trống/sân thượng ver 2.gif', fallbackColor: '#221436' },
];

export interface SpriteMetric {
  key: string;
  w: number;
  h: number;
  cx: number;
  bottom: number;
}

const SPRITE_METRICS: Record<string, Omit<SpriteMetric, 'key'>> = {
  '3. Charc/Emma (2).gif': { w: 520, h: 520, cx: 265, bottom: 512 },
  '3. Charc/Emma.gif': { w: 520, h: 520, cx: 252, bottom: 512 },
  '3. Charc/Rihanna.gif': { w: 520, h: 520, cx: 259, bottom: 512 },
  '3. Charc/Đăng.gif': { w: 520, h: 520, cx: 256, bottom: 506 },
  '3. Charc/Đức.gif': { w: 520, h: 520, cx: 256, bottom: 506 },
  '4. monster_cha/Ghost/die.gif': { w: 480, h: 480, cx: 214, bottom: 469 },
  '4. monster_cha/Ghost/normal.gif': { w: 480, h: 480, cx: 214, bottom: 469 },
  '4. monster_cha/Glitch/die.gif': { w: 480, h: 480, cx: 229, bottom: 459 },
  '4. monster_cha/Glitch/normal.gif': { w: 480, h: 480, cx: 214, bottom: 429 },
  '4. monster_cha/Lemon/die.gif': { w: 480, h: 480, cx: 202, bottom: 464 },
  '4. monster_cha/Lemon/normal.gif': { w: 480, h: 540, cx: 202, bottom: 504 },
};

function spr(path: string): SpriteMetric {
  const m = SPRITE_METRICS[path];
  return { key: path, ...m };
}

export interface BeatPlayerDef {
  name: string;
  px: number;
  faceLeft: SpriteMetric;
  faceRight?: SpriteMetric;
}

export const BEAT_PLAYERS: BeatPlayerDef[] = [
  { name: 'EMMA', px: 6.5, faceLeft: spr('3. Charc/Emma (2).gif'), faceRight: spr('3. Charc/Emma.gif') },
  { name: 'ĐĂNG', px: 6.5, faceLeft: spr('3. Charc/Đăng.gif') },
  { name: 'RIHANNA', px: 6.5, faceLeft: spr('3. Charc/Rihanna.gif') },
  { name: 'ĐỨC', px: 6.5, faceLeft: spr('3. Charc/Đức.gif') },
];

export interface BeatMonsterDef {
  name: string;
  px: number;
  lift: number;
  human?: boolean;
  normal: SpriteMetric;
  die: SpriteMetric | null;
}

export const BEAT_MONSTERS: BeatMonsterDef[] = [
  {
    name: 'GHOST',
    px: 5,
    lift: 5,
    normal: spr('4. monster_cha/Ghost/normal.gif'),
    die: spr('4. monster_cha/Ghost/die.gif'),
  },
  {
    name: 'GLITCH',
    px: 5,
    lift: 0,
    normal: spr('4. monster_cha/Glitch/normal.gif'),
    die: spr('4. monster_cha/Glitch/die.gif'),
  },
  {
    name: 'LEMON',
    px: 5,
    lift: 0,
    normal: spr('4. monster_cha/Lemon/normal.gif'),
    die: spr('4. monster_cha/Lemon/die.gif'),
  },
  {
    name: 'EMMA',
    px: 6.5,
    lift: 0,
    human: true,
    normal: spr('3. Charc/Emma.gif'),
    die: null,
  },
];

export const BEAT_STAGE_K = 1280 / 240;

export const BEAT_STAGE_POS = {
  monster: { x: 66, feet: 128 },
  player: { x: 172, feet: 128 },
} as const;

export interface BeatStagePlayerSlot {
  p: number;
  x: number;
  feet?: number;
  facing?: 'left' | 'right';
}

export interface BeatStageDef {
  songId: string;
  title: string;
  bg: number;
  monster: number; // -1 = không có đối thủ (màn đôi)
  mFeet?: number;
  players: BeatStagePlayerSlot[];
}

export const BEAT_STAGES: BeatStageDef[] = [
  {
    songId: 'tutorial-beat',
    title: 'TUTORIAL · BÂNG KHUÂNG',
    bg: 1,
    monster: 0,
    players: [{ p: 1, x: 172 }],
  },
  {
    songId: 'pixel-groove',
    title: 'BEAUTY AND A BEAT',
    bg: 3,
    monster: 1,
    players: [{ p: 2, x: 172, feet: 129 }],
    mFeet: 129,
  },
  {
    songId: 'meme-rush',
    title: '2 PHÚT HƠN',
    bg: 6,
    monster: 2,
    players: [{ p: 0, x: 172 }],
  },
  {
    songId: 'love-play',
    title: 'LOVE GAME',
    bg: 4,
    monster: -1,
    players: [
      { p: 0, x: 88, feet: 127, facing: 'right' },
      { p: 3, x: 154, feet: 127 },
    ],
  },
];

// =========================================================================
// 3. QUẢN LÝ BLOB URL, PROBE TẢI ẢNH & CHẨN ĐOÁN (?debug=1)
// =========================================================================

const RESTARTABLE_KEYS = new Set<string>([
  normalizeAssetKey(BEAT_UI_KEYS.boom),
  normalizeAssetKey('4. monster_cha/Ghost/die.gif'),
  normalizeAssetKey('4. monster_cha/Glitch/die.gif'),
  normalizeAssetKey('4. monster_cha/Lemon/die.gif'),
]);

const EXPECTED_ASSET_KEYS: string[] = Array.from(
  new Set([
    ...Object.values(BEAT_UI_KEYS),
    ...BEAT_BGS.map((b) => b.key),
    ...Object.keys(SPRITE_METRICS),
  ])
);

const missingExpectedAssets: string[] = EXPECTED_ASSET_KEYS.filter(
  (k) => !ASSET_URL_MAP.has(normalizeAssetKey(k))
);

// Cache Blob đã giải mã từ data URL (chỉ giải mã 1 lần theo yêu cầu)
const decodedBlobCache = new Map<string, Blob>();
// Cache Blob URL đang dùng cho các ảnh/GIF thường (kèm refCount)
const activeBlobUrlCache = new Map<string, { url: string; refCount: number }>();
// Cache Blob URL riêng cho GIF cần chạy lại từ frame đầu (Nổ + Loser.gif, die.gif)
const restartBlobUrlCache = new Map<string, string>();
// Cache kết quả probe new Image() (5 giây timeout)
const probeResultCache = new Map<string, 'ok' | 'error'>();
const probeInFlightCache = new Map<string, Promise<'ok' | 'error'>>();
// Theo dõi asset đang dùng bậc dự phòng để hiển thị trong ?debug=1
const activeFallbacks = new Map<string, { tier: 'sprite' | 'css'; reason: string }>();
const diagListeners = new Set<() => void>();

function notifyDiagListeners(): void {
  for (const cb of diagListeners) {
    cb();
  }
}

export function subscribeBeatAssetDiagnostics(cb: () => void): () => void {
  diagListeners.add(cb);
  return () => {
    diagListeners.delete(cb);
  };
}

export function reportAssetFallback(
  rawKey: string,
  tier: 'sprite' | 'css',
  reason: string
): void {
  const norm = normalizeAssetKey(rawKey);
  const prev = activeFallbacks.get(norm);
  if (prev && prev.tier === tier && prev.reason === reason) return;
  activeFallbacks.set(norm, { tier, reason });
  notifyDiagListeners();
}

export function clearAssetFallback(rawKey: string): void {
  const norm = normalizeAssetKey(rawKey);
  if (activeFallbacks.delete(norm)) {
    notifyDiagListeners();
  }
}

export function hasEmbeddedAsset(rawKey: string): boolean {
  return ASSET_URL_MAP.has(normalizeAssetKey(rawKey));
}

export function getRawAssetUrl(rawKey: string): string | null {
  return ASSET_URL_MAP.get(normalizeAssetKey(rawKey)) ?? null;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';

    if (header.toLowerCase().includes(';base64')) {
      const binary = atob(body);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  } catch {
    return null;
  }
}

function getOrDecodeBlob(normKey: string, rawUrl: string): Blob | null {
  const cached = decodedBlobCache.get(normKey);
  if (cached) return cached;
  if (!rawUrl.startsWith('data:')) return null;
  const blob = dataUrlToBlob(rawUrl);
  if (blob) {
    decodedBlobCache.set(normKey, blob);
  }
  return blob;
}

/**
 * Chuyển data URL sang Blob URL MỘT LẦN khi cần và tăng refCount.
 * Nếu URL trong dev mode không phải data URL (Vite phục vụ HTTP trực tiếp), trả về nguyên URL.
 */
export function acquireAssetUrl(rawKey: string, restartOnAcquire = false): string | null {
  const normKey = normalizeAssetKey(rawKey);
  const rawUrl = ASSET_URL_MAP.get(normKey);
  if (!rawUrl) return null;

  // Chế độ restartGif chỉ áp dụng cho Nổ + Loser.gif và die.gif
  if (restartOnAcquire && RESTARTABLE_KEYS.has(normKey)) {
    if (rawUrl.startsWith('data:')) {
      const blob = getOrDecodeBlob(normKey, rawUrl);
      if (blob) {
        const prev = restartBlobUrlCache.get(normKey);
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        const freshUrl = URL.createObjectURL(blob);
        restartBlobUrlCache.set(normKey, freshUrl);
        notifyDiagListeners();
        return freshUrl;
      }
    }
    // Dev HTTP fallback (không dùng fetch): thêm query stamp để phát lại từ khung 0
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}r=${Date.now()}`;
  }

  // Ảnh/GIF lớn hoặc PNG từ bundle data:image/... -> tạo 1 Blob URL dùng chung khi đang gắn DOM
  if (rawUrl.startsWith('data:')) {
    const existing = activeBlobUrlCache.get(normKey);
    if (existing) {
      existing.refCount += 1;
      return existing.url;
    }
    // Tránh overhead cho SVG cực nhỏ (nếu có), còn GIF/PNG nhúng đều tạo Blob URL một lần
    const blob = getOrDecodeBlob(normKey, rawUrl);
    if (blob) {
      const blobUrl = URL.createObjectURL(blob);
      activeBlobUrlCache.set(normKey, { url: blobUrl, refCount: 1 });
      notifyDiagListeners();
      return blobUrl;
    }
  }

  return rawUrl;
}

export function releaseAssetUrl(rawKey: string, wasRestart = false): void {
  const normKey = normalizeAssetKey(rawKey);

  if (wasRestart && RESTARTABLE_KEYS.has(normKey)) {
    const prev = restartBlobUrlCache.get(normKey);
    if (prev) {
      URL.revokeObjectURL(prev);
      restartBlobUrlCache.delete(normKey);
      notifyDiagListeners();
    }
    return;
  }

  const entry = activeBlobUrlCache.get(normKey);
  if (!entry) return;
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    URL.revokeObjectURL(entry.url);
    activeBlobUrlCache.delete(normKey);
    notifyDiagListeners();
  }
}

export function revokeAllBeatAssetUrls(): void {
  for (const entry of activeBlobUrlCache.values()) {
    URL.revokeObjectURL(entry.url);
  }
  activeBlobUrlCache.clear();

  for (const url of restartBlobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  restartBlobUrlCache.clear();
  notifyDiagListeners();
}

export function probeImageAsset(
  rawKey: string,
  resolvedUrl: string,
  timeoutMs = 5000
): Promise<'ok' | 'error'> {
  const normKey = normalizeAssetKey(rawKey);
  // Với restartable URL đã probe thành công trước đó thì vẫn trả về kết quả đã cache theo khóa gốc
  const cached = probeResultCache.get(normKey);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existingFlight = probeInFlightCache.get(normKey);
  if (existingFlight) {
    return existingFlight;
  }

  const promise = new Promise<'ok' | 'error'>((resolve) => {
    if (typeof Image === 'undefined') {
      probeResultCache.set(normKey, 'ok');
      resolve('ok');
      return;
    }

    const img = new Image();
    let settled = false;

    const finish = (status: 'ok' | 'error') => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      probeInFlightCache.delete(normKey);
      probeResultCache.set(normKey, status);
      resolve(status);
    };

    const timer = window.setTimeout(() => finish('error'), timeoutMs);
    img.onload = () => {
      if (img.naturalWidth > 0) {
        finish('ok');
      } else {
        finish('error');
      }
    };
    img.onerror = () => finish('error');
    img.referrerPolicy = 'no-referrer';
    img.src = resolvedUrl;
  });

  probeInFlightCache.set(normKey, promise);
  return promise;
}

export interface BeatAssetDiagnostics {
  embeddedCount: number;
  expectedCount: number;
  missingExpected: string[];
  activeFallbacks: Array<{ key: string; tier: 'sprite' | 'css'; reason: string }>;
  activeBlobCount: number;
  restartBlobCount: number;
  brokenImgCount: number;
}

export function countBrokenDomImages(): number {
  if (typeof document === 'undefined') return 0;
  const imgs = document.querySelectorAll('img');
  let broken = 0;
  for (let i = 0; i < imgs.length; i++) {
    const el = imgs[i];
    if (el.style.display === 'none' || el.classList.contains('hide')) continue;
    if (!el.complete || el.naturalWidth === 0) {
      broken += 1;
    }
  }
  return broken;
}

export function getBeatAssetDiagnostics(): BeatAssetDiagnostics {
  return {
    embeddedCount: ASSET_URL_MAP.size - 1, // Không tính logo inline
    expectedCount: EXPECTED_ASSET_KEYS.length,
    missingExpected: [...missingExpectedAssets],
    activeFallbacks: Array.from(activeFallbacks.entries()).map(([key, info]) => ({
      key,
      tier: info.tier,
      reason: info.reason,
    })),
    activeBlobCount: activeBlobUrlCache.size,
    restartBlobCount: restartBlobUrlCache.size,
    brokenImgCount: countBrokenDomImages(),
  };
}

// =========================================================================
// 4. EXPORT TƯƠNG THÍCH TÊN CŨ (nếu nơi khác đọc kiểm tra nhanh)
// =========================================================================

export const beatCustomAssets = {
  loadedNames: Array.from(ASSET_URL_MAP.keys()).filter((k) => k !== BEAT_LOGO_KEY),
  hasAnyGif: ASSET_URL_MAP.size > 1,
};
