import React, { useEffect, useState } from 'react';
import type { MemeImageVariant, MemeItem } from '../types';

export interface MemeImgProps {
  meme: MemeItem;
  variant?: MemeImageVariant | null;
  src?: string;
  isPixelArt?: boolean;
  alt?: string;
  className?: string;
}

/**
 * Hiển thị ảnh meme cho cả ảnh thật (PNG/JPG/WebP/GIF) lẫn sprite pixel SVG mặc định:
 * - Tự tắt `.pixelated` khi là ảnh thật để không bị răng cưa.
 * - Tự chuyển về `meme.fallbackImage` (bật `.pixelated`) nếu ảnh bị hỏng, đảm bảo 0 ảnh vỡ.
 */
export const MemeImg: React.FC<MemeImgProps> = ({
  meme,
  variant,
  src,
  isPixelArt,
  alt,
  className = '',
}) => {
  const targetUrl = src ?? variant?.url ?? meme.image;
  const targetIsPixel =
    typeof isPixelArt === 'boolean'
      ? isPixelArt
      : variant
        ? variant.isFallbackPixel
        : meme.isPixelArt;

  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrl(null);
  }, [targetUrl]);

  const useFallback = !targetUrl || failedUrl === targetUrl;
  const finalSrc = useFallback ? meme.fallbackImage : targetUrl;
  const finalPixel = useFallback ? true : targetIsPixel;

  return (
    <img
      src={finalSrc}
      alt={alt ?? meme.label}
      referrerPolicy="no-referrer"
      onError={() => {
        if (targetUrl && failedUrl !== targetUrl) {
          setFailedUrl(targetUrl);
        }
      }}
      className={[
        className,
        finalPixel ? 'pixelated' : 'rounded-[4px]',
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
};
