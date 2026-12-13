import type { MemeImageVariant, MemeItem, PoseId } from '../types';

const MEME_FILE_MODULES = import.meta.glob<string>(
  '/src/assets/memes/**/*.{png,jpg,jpeg,webp,gif,PNG,JPG,JPEG,WEBP,GIF}',
  {
    eager: true,
    query: '?url',
    import: 'default',
  }
);

interface RawMemeEntry {
  poseId: PoseId;
  fileName: string;
  label: string;
  url: string;
}

function cleanFileLabel(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').normalize('NFC').trim();
  const strippedPrefix = withoutExt.replace(/^(?:pose[-_\s]*[1-5]|p[1-5]|[1-5])[-_.\s]*/i, '').trim();
  return strippedPrefix || withoutExt || 'Meme';
}

function parsePoseIdFromPath(fullPath: string): { poseId: PoseId; fileName: string } | null {
  const normalized = fullPath.normalize('NFC');
  const marker = '/src/assets/memes/';
  const idx = normalized.indexOf(marker);
  if (idx < 0) return null;

  const relative = normalized.slice(idx + marker.length);
  const parts = relative.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const fileName = parts[parts.length - 1];

  // 1) Khớp theo thư mục pose1/..pose5/ hoặc 1/..5/
  if (parts.length >= 2) {
    const dir = parts[0].trim();
    const dirMatch = dir.match(/^(?:pose[-_\s]*)?([1-5])$/i);
    if (dirMatch) {
      return {
        poseId: Number(dirMatch[1]) as PoseId,
        fileName,
      };
    }
  }

  // 2) Tiện lợi bổ sung: đặt trực tiếp trong src/assets/memes/ với tiền tố pose1_... hoặc 1-...
  const fileMatch = fileName.match(/^(?:pose[-_\s]*|p)([1-5])(?:[-_.\s]|$)|^([1-5])[-_.\s]/i);
  if (fileMatch) {
    const digit = Number(fileMatch[1] ?? fileMatch[2]);
    if (digit >= 1 && digit <= 5) {
      return {
        poseId: digit as PoseId,
        fileName,
      };
    }
  }

  return null;
}

const CUSTOM_BY_POSE: Record<PoseId, RawMemeEntry[]> = {
  1: [],
  2: [],
  3: [],
  4: [],
  5: [],
};

for (const [assetPath, url] of Object.entries(MEME_FILE_MODULES)) {
  if (!url) continue;
  const parsed = parsePoseIdFromPath(assetPath);
  if (!parsed) continue;
  CUSTOM_BY_POSE[parsed.poseId].push({
    poseId: parsed.poseId,
    fileName: parsed.fileName,
    label: cleanFileLabel(parsed.fileName),
    url,
  });
}

for (const pid of [1, 2, 3, 4, 5] as const) {
  CUSTOM_BY_POSE[pid].sort((a, b) =>
    a.fileName.localeCompare(b.fileName, undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );
}

export function resolvePoseMemeAssets(
  poseId: PoseId,
  fallbackPixelUrl: string,
  defaultLabel: string
): {
  image: string;
  fallbackImage: string;
  isPixelArt: boolean;
  images: MemeImageVariant[];
} {
  const customList = CUSTOM_BY_POSE[poseId];
  if (customList.length === 0) {
    return {
      image: fallbackPixelUrl,
      fallbackImage: fallbackPixelUrl,
      isPixelArt: true,
      images: [
        {
          url: fallbackPixelUrl,
          label: defaultLabel,
          isFallbackPixel: true,
        },
      ],
    };
  }

  const variants: MemeImageVariant[] = customList.map((entry) => ({
    url: entry.url,
    label: entry.label,
    isFallbackPixel: false,
  }));

  return {
    image: variants[0].url,
    fallbackImage: fallbackPixelUrl,
    isPixelArt: false,
    images: variants,
  };
}

export function getMemeVariants(meme: MemeItem): MemeImageVariant[] {
  if (meme.images && meme.images.length > 0) {
    return meme.images;
  }
  return [
    {
      url: meme.image,
      label: meme.label,
      isFallbackPixel: meme.isPixelArt,
    },
  ];
}

export function getMemeVariantAt(meme: MemeItem, index: number): MemeImageVariant {
  const list = getMemeVariants(meme);
  const safeIdx = ((index % list.length) + list.length) % list.length;
  return list[safeIdx];
}

export function pickRandomMemeVariant(
  meme: MemeItem,
  excludeUrl?: string | null
): MemeImageVariant {
  const list = getMemeVariants(meme);
  if (list.length === 1) {
    return list[0];
  }
  const candidates = excludeUrl
    ? list.filter((v) => v.url !== excludeUrl)
    : list;
  const pool = candidates.length > 0 ? candidates : list;
  return pool[Math.floor(Math.random() * pool.length)];
}
