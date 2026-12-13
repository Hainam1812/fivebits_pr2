import { MEME_IMAGE_CONFIG } from '../config';
import type { PoseId } from '../types';

export interface MemeImageEntry {
  key: string;
  poseId: PoseId;
  fileName: string;
  rawUrl: string;
  isAnimatedGif: boolean;
}

export interface MemeImageDiagnostics {
  perPose: Array<{
    poseId: PoseId;
    total: number;
    pool: number;
    usingFallbackPixel: boolean;
  }>;
  failedKeys: string[];
  unmatchedFolders: string[];
  brokenImgCount: number;
  activeBlobCount: number;
}

/**
 * Ánh xạ tên thư mục trong `src/assets/memes/` sang `poseId` (1..5).
 * Có thể chỉnh sửa bổ sung tên thư mục chuẩn hóa nếu cần.
 */
export const POSE_FOLDERS: Record<PoseId, string[]> = {
  1: ['pose1', '1'],
  2: ['pose2', '2'],
  3: ['pose3', '3'],
  4: ['pose4', '4'],
  5: ['pose5', '5'],
};

const DECODE_TIMEOUT_MS = 5000;

const RAW_MEME_FILES = import.meta.glob<string>(
  '/src/assets/memes/**/*.{png,jpg,jpeg,webp,gif,avif}',
  {
    eager: true,
    query: '?url',
    import: 'default',
  }
);

function normalizeFolderToken(name: string): string {
  return name.normalize('NFC').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

export function resolvePoseIdFromFolder(folderName: string): PoseId | null {
  const nfc = folderName.normalize('NFC').trim();
  if (!nfc) return null;

  const compact = normalizeFolderToken(nfc);
  for (const pid of [1, 2, 3, 4, 5] as const) {
    for (const alias of POSE_FOLDERS[pid]) {
      if (compact === normalizeFolderToken(alias)) {
        return pid;
      }
    }
  }

  // Hỗ trợ thư mục đặt tên kiểu "1. Ngạc nhiên", "1 - Surprise", "1_pose"
  const prefixMatch = nfc.match(/^([1-5])(?:[.\s_-]|$)/);
  if (prefixMatch) {
    return Number(prefixMatch[1]) as PoseId;
  }

  return null;
}

const ALL_BY_POSE: Record<PoseId, MemeImageEntry[]> = {
  1: [],
  2: [],
  3: [],
  4: [],
  5: [],
};
const ENTRY_BY_KEY = new Map<string, MemeImageEntry>();

const unmatchedFolderSet = new Set<string>();

for (const [assetPath, rawUrl] of Object.entries(RAW_MEME_FILES)) {
  if (!rawUrl) continue;
  const marker = '/src/assets/memes/';
  const normalized = assetPath.normalize('NFC');
  const idx = normalized.indexOf(marker);
  if (idx < 0) continue;

  const relPath = normalized.slice(idx + marker.length);
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length < 2) {
    // File đặt ở gốc `src/assets/memes/` không nằm trong thư mục pose
    continue;
  }

  const folderName = parts[0];
  const poseId = resolvePoseIdFromFolder(folderName);
  if (!poseId) {
    unmatchedFolderSet.add(folderName);
    continue;
  }

  const fileName = parts[parts.length - 1];
  const entry: MemeImageEntry = {
    key: relPath,
    poseId,
    fileName,
    rawUrl,
    isAnimatedGif: /\.gif$/i.test(fileName),
  };
  ALL_BY_POSE[poseId].push(entry);
  ENTRY_BY_KEY.set(relPath, entry);
}

for (const pid of [1, 2, 3, 4, 5] as const) {
  ALL_BY_POSE[pid].sort((a, b) =>
    a.fileName.localeCompare(b.fileName, undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );
}

export function getEntryByKey(key: string | null | undefined): MemeImageEntry | null {
  if (!key) return null;
  return ENTRY_BY_KEY.get(key) ?? null;
}

// =========================================================================
// Cache Blob URL & Decode cho phiên chơi hiện tại (độc lập RNG game)
// =========================================================================
const blobUrlCache = new Map<string, string>();
const decodePromiseCache = new Map<string, Promise<boolean>>();
const decodedImageCache = new Map<string, HTMLImageElement>();
const failedKeys = new Set<string>();
const sessionPoolByPose: Partial<Record<PoseId, MemeImageEntry[]>> = {};
const listeners = new Set<() => void>();

function notifyDiagnostics(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeMemeImageDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';

    let bytes: Uint8Array;
    if (/;base64/i.test(header)) {
      const bin = atob(body);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
    } else {
      const decoded = decodeURIComponent(body);
      bytes = new TextEncoder().encode(decoded);
    }

    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function getResolvedSrc(entry: MemeImageEntry): string | null {
  if (failedKeys.has(entry.key)) return null;

  const cachedBlob = blobUrlCache.get(entry.key);
  if (cachedBlob) return cachedBlob;

  if (entry.rawUrl.startsWith('data:')) {
    const blobUrl = dataUrlToBlobUrl(entry.rawUrl);
    if (!blobUrl) {
      failedKeys.add(entry.key);
      notifyDiagnostics();
      return null;
    }
    blobUrlCache.set(entry.key, blobUrl);
    notifyDiagnostics();
    return blobUrl;
  }

  // Dev server path (/src/assets/memes/...) — trả thẳng URL
  return entry.rawUrl;
}

export function markMemeImageFailed(key: string): void {
  if (!failedKeys.has(key)) {
    failedKeys.add(key);
  }
  const blobUrl = blobUrlCache.get(key);
  if (blobUrl) {
    URL.revokeObjectURL(blobUrl);
    blobUrlCache.delete(key);
  }
  decodedImageCache.delete(key);
  for (const pid of [1, 2, 3, 4, 5] as const) {
    const pool = sessionPoolByPose[pid];
    if (pool) {
      sessionPoolByPose[pid] = pool.filter((e) => e.key !== key);
    }
  }
  notifyDiagnostics();
}

export function decodeMemeImage(entry: MemeImageEntry): Promise<boolean> {
  if (failedKeys.has(entry.key)) {
    return Promise.resolve(false);
  }
  const existingPromise = decodePromiseCache.get(entry.key);
  if (existingPromise) {
    return existingPromise;
  }

  const src = getResolvedSrc(entry);
  if (!src) {
    return Promise.resolve(false);
  }

  const p = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      if (!ok || img.naturalWidth === 0 || img.naturalHeight === 0) {
        markMemeImageFailed(entry.key);
        decodePromiseCache.delete(entry.key);
        resolve(false);
      } else {
        decodedImageCache.set(entry.key, img);
        resolve(true);
      }
    };

    const timerId = window.setTimeout(() => {
      finish(false);
    }, DECODE_TIMEOUT_MS);

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(true))
          .catch(() => finish(img.naturalWidth > 0));
      } else {
        finish(true);
      }
    };

    img.onerror = () => {
      finish(false);
    };

    img.src = src;

    if (typeof img.decode === 'function') {
      img
        .decode()
        .then(() => finish(true))
        .catch(() => {
          // Chờ onload/onerror hoặc timeout xử lý fallback
        });
    }
  });

  decodePromiseCache.set(entry.key, p);
  return p;
}

export function getDecodedMemeElement(key: string): HTMLImageElement | null {
  return decodedImageCache.get(key) ?? null;
}

/**
 * Lấy danh sách ảnh duy nhất đang có trong pool phiên chơi cho các pose yêu cầu.
 */
export function getSessionEntries(poseIds: PoseId[] = [1, 2, 3, 4, 5]): MemeImageEntry[] {
  const seen = new Set<string>();
  const out: MemeImageEntry[] = [];
  for (const pid of poseIds) {
    const pool = getPool(pid);
    for (const entry of pool) {
      if (!seen.has(entry.key)) {
        seen.add(entry.key);
        out.push(entry);
      }
    }
  }
  return out;
}

/**
 * Dựng sẵn 1 ImageBitmap đã thu đúng kích thước hiển thị (kèm hỗ trợ contain/cover)
 * từ ảnh đã decode để canvas Beat chỉ việc drawImage mỗi khung.
 */
export async function buildNoteImageBitmap(
  entry: MemeImageEntry,
  targetBoxPx: number,
  fit: 'contain' | 'cover'
): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return null;
  }

  let img = decodedImageCache.get(entry.key) ?? null;
  if (!img) {
    const ok = await decodeMemeImage(entry);
    if (!ok) return null;
    img = decodedImageCache.get(entry.key) ?? null;
  }
  if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return null;
  }

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const box = Math.max(16, Math.min(256, Math.round(targetBoxPx)));

  let sx = 0;
  let sy = 0;
  let sw = nw;
  let sh = nh;
  let dstW = box;
  let dstH = box;

  if (fit === 'cover') {
    const sSide = Math.min(nw, nh);
    sx = Math.floor((nw - sSide) / 2);
    sy = Math.floor((nh - sSide) / 2);
    sw = sSide;
    sh = sSide;
  } else {
    const ratio = nw / Math.max(1, nh);
    if (ratio >= 1) {
      dstW = box;
      dstH = Math.max(1, Math.round(box / ratio));
    } else {
      dstW = Math.max(1, Math.round(box * ratio));
      dstH = box;
    }
  }

  try {
    if (fit === 'cover') {
      return await createImageBitmap(img, sx, sy, sw, sh, {
        resizeWidth: dstW,
        resizeHeight: dstH,
        resizeQuality: 'high',
      });
    }
    return await createImageBitmap(img, {
      resizeWidth: dstW,
      resizeHeight: dstH,
      resizeQuality: 'high',
    });
  } catch {
    // Dự phòng bằng canvas offscreen 1 lần nếu trình duyệt không hỗ trợ tùy chọn resizeWidth của createImageBitmap
    try {
      const off = document.createElement('canvas');
      off.width = dstW;
      off.height = dstH;
      const octx = off.getContext('2d');
      if (!octx) return null;
      octx.imageSmoothingEnabled = MEME_IMAGE_CONFIG.IMAGE_RENDERING !== 'pixelated';
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(img, sx, sy, sw, sh, 0, 0, dstW, dstH);
      return await createImageBitmap(off);
    } catch {
      return null;
    }
  }
}

function shuffleWithIndependentRng<T>(items: T[]): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Lấy danh sách ảnh hợp lệ của pose trong phiên chơi (hoặc toàn bộ ảnh hợp lệ nếu chưa gọi prepareSession).
 */
export function getPool(poseId: PoseId): MemeImageEntry[] {
  const prepared = sessionPoolByPose[poseId];
  if (prepared) {
    return prepared.filter((entry) => !failedKeys.has(entry.key));
  }
  return ALL_BY_POSE[poseId].filter((entry) => !failedKeys.has(entry.key));
}

/**
 * Chọn ngẫu nhiên 1 ảnh trong pool của pose bằng Math.random() độc lập với mọi RNG của game.
 * Trả về `null` nếu pose không có ảnh hợp lệ nào (game giữ lại hình pixel mặc định).
 */
export function pickImage(
  poseId: PoseId,
  options?: { excludeKey?: string | null }
): MemeImageEntry | null {
  const pool = getPool(poseId);
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  const excludeKey = options?.excludeKey;
  if (MEME_IMAGE_CONFIG.AVOID_REPEAT && excludeKey) {
    const candidates = pool.filter((e) => e.key !== excludeKey);
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Chọn tối đa `MEME_IMAGE_CONFIG.POOL_PER_POSE` ảnh ngẫu nhiên cho từng pose trong `poseIds`,
 * tạo Blob URL một lần và decode sẵn trước khi chơi. Ảnh lỗi bị loại khỏi pool.
 */
export async function prepareSession(poseIds: PoseId[]): Promise<void> {
  const uniquePoses = Array.from(new Set(poseIds));
  const limit = MEME_IMAGE_CONFIG.POOL_PER_POSE;
  const decodeTasks: Promise<void>[] = [];

  for (const pid of uniquePoses) {
    const validAll = ALL_BY_POSE[pid].filter((e) => !failedKeys.has(e.key));
    if (validAll.length === 0) {
      sessionPoolByPose[pid] = [];
      continue;
    }

    const chosen =
      limit > 0 && validAll.length > limit
        ? shuffleWithIndependentRng(validAll).slice(0, limit)
        : validAll.slice();

    sessionPoolByPose[pid] = chosen;

    for (const entry of chosen) {
      decodeTasks.push(
        decodeMemeImage(entry).then((ok) => {
          if (!ok && sessionPoolByPose[pid]) {
            sessionPoolByPose[pid] = sessionPoolByPose[pid]!.filter(
              (item) => item.key !== entry.key
            );
          }
        })
      );
    }
  }

  notifyDiagnostics();
  await Promise.all(decodeTasks);
  notifyDiagnostics();
}

/**
 * Giải phóng toàn bộ Blob URL và cache decode khi rời game.
 */
export function release(): void {
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
  decodePromiseCache.clear();
  decodedImageCache.clear();
  for (const pid of [1, 2, 3, 4, 5] as const) {
    delete sessionPoolByPose[pid];
  }
  notifyDiagnostics();
}

export function getMemeImageDiagnostics(): MemeImageDiagnostics {
  const perPose = ([1, 2, 3, 4, 5] as PoseId[]).map((poseId) => {
    const total = ALL_BY_POSE[poseId].length;
    const pool = getPool(poseId).length;
    return {
      poseId,
      total,
      pool,
      usingFallbackPixel: pool === 0,
    };
  });

  let brokenImgCount = 0;
  if (typeof document !== 'undefined') {
    const imgs = document.querySelectorAll('img');
    imgs.forEach((img) => {
      if (!img.getAttribute('src')) return;
      if (img.style.display === 'none') return;
      if (!img.complete || img.naturalWidth === 0) {
        brokenImgCount += 1;
      }
    });
  }

  return {
    perPose,
    failedKeys: Array.from(failedKeys),
    unmatchedFolders: Array.from(unmatchedFolderSet),
    brokenImgCount,
    activeBlobCount: blobUrlCache.size,
  };
}
