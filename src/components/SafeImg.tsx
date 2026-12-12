import React, { useEffect, useState } from 'react';
import {
  acquireAssetUrl,
  clearAssetFallback,
  hasEmbeddedAsset,
  probeImageAsset,
  releaseAssetUrl,
  reportAssetFallback,
} from '../lib/beatAssets';

export type AssetResolutionTier = 'original' | 'sprite' | 'css' | 'none' | 'loading';

export interface UseAssetResult {
  src: string | null;
  tier: AssetResolutionTier;
  ready: boolean;
}

export interface UseAssetOptions {
  fallbackSprite?: string | null;
  restartGif?: boolean;
  restartNonce?: number;
}

/**
 * Hook nạp & kiểm chứng ảnh/GIF duy nhất cho Meme Beat:
 * - Chuyển data URL -> Blob URL một lần khi gắn DOM, thu hồi (revokeObjectURL) khi unmount
 * - Kiểm tra tải bằng new Image() (timeout 5 giây) và cache kết quả
 * - Chuỗi dự phòng: asset gốc -> sprite từ beatSprites.ts -> khối màu CSS theme
 */
export function useAsset(
  assetKey: string | null | undefined,
  options?: UseAssetOptions
): UseAssetResult {
  const fallbackSprite = options?.fallbackSprite ?? null;
  const restartGif = Boolean(options?.restartGif);
  const restartNonce = options?.restartNonce ?? 0;

  const [state, setState] = useState<UseAssetResult>(() => {
    if (!assetKey) {
      return { src: null, tier: 'none', ready: true };
    }
    if (!hasEmbeddedAsset(assetKey)) {
      return fallbackSprite
        ? { src: fallbackSprite, tier: 'sprite', ready: true }
        : { src: null, tier: 'css', ready: true };
    }
    return { src: null, tier: 'loading', ready: false };
  });

  useEffect(() => {
    if (!assetKey) {
      setState({ src: null, tier: 'none', ready: true });
      return;
    }

    if (!hasEmbeddedAsset(assetKey)) {
      const nextTier: AssetResolutionTier = fallbackSprite ? 'sprite' : 'css';
      reportAssetFallback(assetKey, nextTier, 'Không tìm thấy file trong src/assets/beat/background');
      setState({ src: fallbackSprite, tier: nextTier, ready: true });
      return;
    }

    let cancelled = false;
    const resolvedUrl = acquireAssetUrl(assetKey, restartGif);
    if (!resolvedUrl) {
      const nextTier: AssetResolutionTier = fallbackSprite ? 'sprite' : 'css';
      reportAssetFallback(assetKey, nextTier, 'Không giải mã được asset nhúng');
      setState({ src: fallbackSprite, tier: nextTier, ready: true });
      return;
    }

    setState((prev) =>
      prev.tier === 'original' && prev.src === resolvedUrl
        ? prev
        : { src: null, tier: 'loading', ready: false }
    );

    void probeImageAsset(assetKey, resolvedUrl, 5000).then((result) => {
      if (cancelled) return;
      if (result === 'ok') {
        clearAssetFallback(assetKey);
        setState({ src: resolvedUrl, tier: 'original', ready: true });
      } else {
        const nextTier: AssetResolutionTier = fallbackSprite ? 'sprite' : 'css';
        reportAssetFallback(assetKey, nextTier, 'Probe ảnh thất bại hoặc quá 5 giây');
        setState({ src: fallbackSprite, tier: nextTier, ready: true });
      }
    });

    return () => {
      cancelled = true;
      releaseAssetUrl(assetKey, restartGif);
    };
  }, [assetKey, fallbackSprite, restartGif, restartNonce]);

  return state;
}

export interface SafeImgProps {
  assetKey: string | null | undefined;
  alt?: string;
  decorative?: boolean;
  fallbackSprite?: string | null;
  fallbackColor?: string;
  fallbackLabel?: string;
  restartGif?: boolean;
  restartNonce?: number;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
}

/**
 * Component ảnh an toàn duy nhất cho Meme Beat:
 * - Không bao giờ gắn <img src=""> hay để hiện ảnh vỡ
 * - Tự hạ bậc sang sprite hoặc khối màu CSS khi onError hoặc thiếu asset
 */
export const SafeImg: React.FC<SafeImgProps> = ({
  assetKey,
  alt = '',
  decorative = true,
  fallbackSprite = null,
  fallbackColor = '#1e1440',
  fallbackLabel,
  restartGif = false,
  restartNonce = 0,
  className = '',
  style,
  id,
}) => {
  const { src, tier } = useAsset(assetKey, {
    fallbackSprite,
    restartGif,
    restartNonce,
  });

  const [domErrorTier, setDomErrorTier] = useState<'none' | 'sprite' | 'css'>('none');

  useEffect(() => {
    setDomErrorTier('none');
  }, [assetKey, src, restartNonce]);

  if (!assetKey || tier === 'none') {
    return null;
  }

  // Đang probe: giữ khối màu nền nhẹ để tránh flash hoặc broken img
  if (tier === 'loading' && !src) {
    return (
      <div
        id={id}
        aria-hidden="true"
        className={className}
        style={{ ...style, backgroundColor: 'transparent' }}
      />
    );
  }

  let effectiveSrc: string | null = src;
  let effectiveTier: AssetResolutionTier = tier;

  if (domErrorTier === 'sprite') {
    if (fallbackSprite) {
      effectiveSrc = fallbackSprite;
      effectiveTier = 'sprite';
    } else {
      effectiveSrc = null;
      effectiveTier = 'css';
    }
  } else if (domErrorTier === 'css') {
    effectiveSrc = null;
    effectiveTier = 'css';
  }

  if (effectiveTier === 'css' || !effectiveSrc) {
    return (
      <div
        id={id}
        role={decorative ? undefined : 'img'}
        aria-hidden={decorative ? true : undefined}
        aria-label={decorative ? undefined : alt || fallbackLabel}
        className={className}
        style={{
          ...style,
          backgroundColor: fallbackColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {!decorative && fallbackLabel ? (
          <span className="font-display font-bold text-xs text-white/80 px-2 text-center">
            {fallbackLabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      id={id}
      src={effectiveSrc}
      alt={decorative ? '' : alt}
      aria-hidden={decorative ? true : undefined}
      referrerPolicy="no-referrer"
      className={className}
      style={style}
      onError={() => {
        if (!assetKey) return;
        if (effectiveTier === 'original' && fallbackSprite) {
          reportAssetFallback(assetKey, 'sprite', 'DOM onError trên ảnh gốc');
          setDomErrorTier('sprite');
        } else {
          reportAssetFallback(assetKey, 'css', 'DOM onError trên sprite dự phòng');
          setDomErrorTier('css');
        }
      }}
    />
  );
};
