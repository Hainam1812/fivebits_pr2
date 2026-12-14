import React, { useEffect, useRef, useState } from 'react';
import { MEME_IMAGE_CONFIG, POSE_CONFIG } from '../config';
import {
  decodeMemeImage,
  getPool,
  getResolvedSrc,
  markMemeImageFailed,
  pickImage,
} from '../lib/memeImages';
import { PD } from '../lib/poseEngine';
import type { BirdControlMode, MemeItem, PoseId } from '../types';
import { useTheme } from './ThemeProvider';

export interface ActiveBirdMemeImageInfo {
  poseId: PoseId;
  key: string;
  fileName: string;
  isFallback: boolean;
}

interface MemeCardProps {
  meme: MemeItem;
  memeChangeSeq: number;
  pillarScore?: number;
  similarity: number;
  threshold?: number;
  faceScore: number;
  handScore: number | null;
  faceThr: number;
  handThr: number;
  faceOk: boolean;
  handOk: boolean;
  needsHand?: boolean;
  controlMode: BirdControlMode;
  isFlapping: boolean;
  inGracePeriod: boolean;
  onActiveImageChange?: (info: ActiveBirdMemeImageInfo) => void;
}

interface DisplayedMemeVisual {
  src: string;
  key: string;
  fileName: string;
  isFallback: boolean;
  animToken: string;
}

export const MemeCard: React.FC<MemeCardProps> = React.memo(({
  meme,
  memeChangeSeq,
  pillarScore = 0,
  similarity,
  threshold = POSE_CONFIG.THRESHOLD,
  faceScore,
  handScore,
  faceThr,
  handThr,
  faceOk,
  handOk,
  needsHand,
  controlMode,
  isFlapping,
  inGracePeriod,
  onActiveImageChange,
}) => {
  const { theme } = useTheme();
  const isSpaceMode = controlMode === 'space';
  const poseNeedsHand = needsHand ?? PD[meme.poseId].hand !== null;
  const clamped = isSpaceMode ? 0 : Math.max(0, Math.min(1, similarity));
  const percent = clamped * 100;
  const thresholdPercent = Math.round(threshold * 100);
  const totalSegments = 10;
  const activeSegments = Math.round(clamped * totalSegments);
  const isPass = !isSpaceMode && (clamped >= threshold || isFlapping);

  const [visual, setVisual] = useState<DisplayedMemeVisual>(() => ({
    src: meme.image,
    key: meme.id,
    fileName: 'pixel-fallback',
    isFallback: true,
    animToken: `${meme.id}-${memeChangeSeq}-${pillarScore}`,
  }));

  const currentKeyRef = useRef<string | null>(null);
  const onActiveImageChangeRef = useRef(onActiveImageChange);
  onActiveImageChangeRef.current = onActiveImageChange;

  useEffect(() => {
    onActiveImageChangeRef.current?.({
      poseId: meme.poseId,
      key: visual.key,
      fileName: visual.fileName,
      isFallback: visual.isFallback,
    });
  }, [meme.poseId, visual.key, visual.fileName, visual.isFallback]);

  // Chọn và decode xong ảnh mới trước khi thay để không bị nháy hình
  useEffect(() => {
    let cancelled = false;
    const nextAnimToken = `${meme.id}-${memeChangeSeq}-${pillarScore}`;

    const setFallback = () => {
      if (cancelled) return;
      currentKeyRef.current = null;
      setVisual({
        src: meme.image,
        key: meme.id,
        fileName: 'pixel-fallback',
        isFallback: true,
        animToken: nextAnimToken,
      });
    };

    if (!MEME_IMAGE_CONFIG.ENABLED_BIRD) {
      setFallback();
      return () => {
        cancelled = true;
      };
    }

    const resolveValidImage = async () => {
      const triedKeys = new Set<string>();
      const maxAttempts = Math.max(1, getPool(meme.poseId).length);

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const excludeKey =
          attempt === 0 ? currentKeyRef.current : undefined;
        let candidate = pickImage(meme.poseId, { excludeKey });
        if (candidate && triedKeys.has(candidate.key)) {
          const remaining = getPool(meme.poseId).filter(
            (e) => !triedKeys.has(e.key)
          );
          candidate =
            remaining.length > 0
              ? remaining[Math.floor(Math.random() * remaining.length)]
              : null;
        }
        if (!candidate) break;
        triedKeys.add(candidate.key);

        const resolvedSrc = getResolvedSrc(candidate);
        if (!resolvedSrc) {
          markMemeImageFailed(candidate.key);
          continue;
        }

        const ok = await decodeMemeImage(candidate);
        if (cancelled) return;

        if (ok) {
          currentKeyRef.current = candidate.key;
          setVisual({
            src: resolvedSrc,
            key: candidate.key,
            fileName: candidate.fileName,
            isFallback: false,
            animToken: nextAnimToken,
          });
          return;
        }
      }

      setFallback();
    };

    void resolveValidImage();

    return () => {
      cancelled = true;
    };
  }, [meme.poseId, meme.id, meme.image, memeChangeSeq, pillarScore]);

  const getPixelSegmentColor = (active: boolean) => {
    if (!active) return 'bg-[var(--panel)]';
    if (isPass) return 'bg-[var(--green)]';
    return 'bg-[var(--coral)]';
  };

  const imgBoxScale = MEME_IMAGE_CONFIG.BIRD_CARD_SCALE;
  const imgMaxPx = Math.round(92 * imgBoxScale);
  const imgRenderMode = visual.isFallback
    ? 'pixelated'
    : MEME_IMAGE_CONFIG.IMAGE_RENDERING;

  return (
    <div
      aria-label={`Meme hiện tại: ${meme.label}`}
      className={[
        'w-full p-2 sm:p-2.5 flex flex-col gap-1.5 overflow-hidden',
        theme === 'pixel'
          ? 'bg-[var(--panel)]/95 border-[3px] rounded-[var(--radius-md)] shadow-[var(--shadow-hard-sm)]'
          : 'bg-[#12183A]/92 border rounded-[14px] shadow-[0_6px_20px_rgba(0,0,0,0.45)]',
        isPass
          ? 'border-[var(--green)]'
          : theme === 'pixel'
            ? 'border-[var(--ink)]'
            : 'border-[rgba(251,191,36,0.38)]',
      ].join(' ')}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1">
        <span className="font-body font-bold text-xs text-[var(--muted)] truncate">
          MEME HIỆN TẠI
        </span>
        {!isSpaceMode && inGracePeriod ? (
          <span className="font-body font-bold text-xs text-[var(--sky)] shrink-0">
            ĐỔI POSE
          </span>
        ) : isPass ? (
          <span className="font-body font-bold text-xs text-[var(--green)] shrink-0">
            BAY LÊN!
          </span>
        ) : null}
      </div>

      {/* Animated Meme Content */}
      <div
        key={visual.animToken}
        className="flex items-center gap-2 animate-meme-flip"
      >
        <div
          style={{
            width: `clamp(36px, calc(5.8cqw * ${imgBoxScale}), ${imgMaxPx}px)`,
            height: `clamp(36px, calc(5.8cqw * ${imgBoxScale}), ${imgMaxPx}px)`,
          }}
          className={[
            'shrink-0 flex items-center justify-center p-1 bg-[var(--bg)] overflow-hidden',
            theme === 'pixel'
              ? 'border-2 border-[var(--ink)] rounded-[var(--radius-sm)]'
              : 'border border-[rgba(148,163,255,0.28)] rounded-[10px]',
          ].join(' ')}
        >
          <img
            src={visual.src}
            alt={meme.label}
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => {
              if (!visual.isFallback) {
                markMemeImageFailed(visual.key);
                currentKeyRef.current = null;
                setVisual((prev) => ({
                  ...prev,
                  src: meme.image,
                  key: meme.id,
                  fileName: 'pixel-fallback',
                  isFallback: true,
                }));
              }
            }}
            style={{
              objectFit: 'contain',
              imageRendering: imgRenderMode,
            }}
            className="w-full h-full select-none"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-body font-extrabold text-xs text-[var(--accent-primary)] leading-tight line-clamp-2">
            {meme.label}
          </p>
        </div>
      </div>

      {/* Thanh độ giống chính + vạch ngưỡng đọc từ POSE_CONFIG.THRESHOLD */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-1">
          <span className="font-body font-semibold text-xs text-[var(--text-secondary)]">
            Độ giống
          </span>
          <span
            className={[
              'font-numeric text-xs',
              isSpaceMode
                ? 'text-[var(--text-secondary)]'
                : isPass
                  ? 'text-[var(--accent-success)]'
                  : 'text-[var(--accent-primary)]',
            ].join(' ')}
          >
            {isSpaceMode ? '--' : `${Math.round(percent)}%`}
          </span>
        </div>

        {theme === 'pixel' ? (
          <div className="relative p-1 bg-[var(--bg)] border-2 border-[var(--ink)] rounded-[var(--radius-xs)]">
            <div className="grid grid-cols-10 gap-0.5 h-2">
              {Array.from({ length: totalSegments }).map((_, idx) => {
                const thrIdx = Math.min(
                  totalSegments - 1,
                  Math.max(0, Math.round(threshold * totalSegments) - 1)
                );
                return (
                  <div
                    key={idx}
                    className={[
                      'h-full rounded-[1px] transition-colors duration-100',
                      getPixelSegmentColor(idx < activeSegments),
                      idx === thrIdx ? 'ring-1 ring-inset ring-[var(--gold)]' : '',
                    ].join(' ')}
                  />
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[var(--gold)] pointer-events-none"
              style={{ left: `${thresholdPercent}%` }}
            />
          </div>
        ) : (
          <div className="relative h-2 w-full rounded-full bg-[#0B1126] border border-[rgba(148,163,255,0.24)] p-[1px]">
            <div className="w-full h-full rounded-full overflow-hidden">
              <div
                className="w-full h-full rounded-full origin-left transition-transform duration-150 ease-out"
                style={{
                  transform: `scaleX(${clamped})`,
                  background: isPass
                    ? 'linear-gradient(90deg, #10B981 0%, #34D399 100%)'
                    : 'linear-gradient(90deg, #14B8A6 0%, #38BDF8 100%)',
                }}
              />
            </div>
            <div
              aria-hidden="true"
              className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[#FBBF24] pointer-events-none"
              style={{ left: `${thresholdPercent}%` }}
            />
          </div>
        )}
      </div>

      {/* Hai thanh phụ MẶT / TAY (Pose 1 chỉ dùng mặt) */}
      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <div className={poseNeedsHand ? 'flex flex-col gap-0.5' : 'col-span-2 flex flex-col gap-0.5'}>
          <div className="flex items-center justify-between text-xs leading-none">
            <span className="font-body font-bold text-[var(--muted)]">
              MẶT
            </span>
            <span
              className={[
                'font-numeric text-xs',
                !isSpaceMode && faceOk
                  ? 'text-[var(--green)]'
                  : 'text-[var(--coral)]',
              ].join(' ')}
            >
              {isSpaceMode
                ? '--'
                : `${Math.round(Math.max(0, Math.min(1, faceScore)) * 100)}%`}
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-[2px] bg-[var(--bg)] overflow-visible border border-[var(--border-subtle)]">
            <div className="w-full h-full overflow-hidden rounded-[inherit]">
              <div
                className="w-full h-full origin-left transition-transform duration-100"
                style={{
                  transform: `scaleX(${isSpaceMode ? 0 : Math.max(0, Math.min(1, faceScore))})`,
                  backgroundColor: !isSpaceMode && faceOk ? 'var(--green)' : 'var(--coral)',
                }}
              />
            </div>
            <div
              aria-hidden="true"
              className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[var(--gold)] pointer-events-none"
              style={{ left: `${Math.round(Math.max(0, Math.min(1, faceThr)) * 100)}%` }}
            />
          </div>
        </div>

        {poseNeedsHand ? (
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-xs leading-none">
              <span className="font-body font-bold text-[var(--muted)]">
                TAY
              </span>
              <span
                className={[
                  'font-numeric text-xs',
                  !isSpaceMode && handOk
                    ? 'text-[var(--green)]'
                    : 'text-[var(--coral)]',
                ].join(' ')}
              >
                {isSpaceMode || handScore === null
                  ? '--'
                  : `${Math.round(Math.max(0, Math.min(1, handScore)) * 100)}%`}
              </span>
            </div>
            <div className="relative h-1.5 w-full rounded-[2px] bg-[var(--bg)] overflow-visible border border-[var(--border-subtle)]">
              <div className="w-full h-full overflow-hidden rounded-[inherit]">
                <div
                  className="w-full h-full origin-left transition-transform duration-100"
                  style={{
                    transform: `scaleX(${
                      isSpaceMode || handScore === null
                        ? 0
                        : Math.max(0, Math.min(1, handScore))
                    })`,
                    backgroundColor: !isSpaceMode && handOk ? 'var(--green)' : 'var(--coral)',
                  }}
                />
              </div>
              <div
                aria-hidden="true"
                className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[var(--gold)] pointer-events-none"
                style={{ left: `${Math.round(Math.max(0, Math.min(1, handThr)) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="col-span-2 font-body font-semibold text-xs text-[var(--sky)] leading-tight">
            Chỉ cần biểu cảm
          </p>
        )}
      </div>
    </div>
  );
});
