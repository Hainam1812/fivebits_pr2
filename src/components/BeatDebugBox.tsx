import React, { useEffect, useState } from 'react';
import {
  type BeatAssetDiagnostics,
  getBeatAssetDiagnostics,
  subscribeBeatAssetDiagnostics,
} from '../lib/beatAssets';
import type { PoseEngineSnapshot, PoseId } from '../types';
import { PoseDebugPanel } from './PoseDebugPanel';

interface BeatDebugBoxProps {
  debugMode: boolean;
  isPlaying: boolean;
  fps: number;
  droppedPct: number;
  driftMs: number;
  estPoseLatencyMs: number;
  meanHitOffsetMs: number | null;
  debugSnap: PoseEngineSnapshot | null;
  targetPoseId: PoseId;
  targetLabel: string;
  delegateUsed: 'GPU' | 'CPU';
}

export const BeatDebugBox: React.FC<BeatDebugBoxProps> = ({
  debugMode,
  isPlaying,
  fps,
  droppedPct,
  driftMs,
  estPoseLatencyMs,
  meanHitOffsetMs,
  debugSnap,
  targetPoseId,
  targetLabel,
  delegateUsed,
}) => {
  const [diag, setDiag] = useState<BeatAssetDiagnostics>(() =>
    getBeatAssetDiagnostics()
  );

  useEffect(() => {
    if (!debugMode) return;
    const refresh = () => setDiag(getBeatAssetDiagnostics());
    refresh();
    const unsub = subscribeBeatAssetDiagnostics(refresh);
    const id = window.setInterval(refresh, 500);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [debugMode]);

  if (!debugMode) return null;

  return (
    <div className="w-full max-w-[1280px] mx-auto mt-3 flex flex-col gap-3">
      {/* Khối ẢNH bắt buộc theo chính sách ?debug=1 */}
      <div className="theme-subpanel p-3.5 flex flex-col gap-2 text-xs font-body">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="font-display font-bold text-[var(--accent-primary)]">
            ẢNH (?debug=1)
          </span>
          <span>
            Nhúng:{' '}
            <strong className="font-numeric text-[var(--text-primary)]">
              {diag.embeddedCount}/{diag.expectedCount}
            </strong>
          </span>
          <span>
            Blob đang gắn:{' '}
            <strong className="font-numeric text-[var(--accent-info)]">
              {diag.activeBlobCount} thường · {diag.restartBlobCount} restart
            </strong>
          </span>
          <span>
            Số &lt;img&gt; bị vỡ:{' '}
            <strong
              className={
                diag.brokenImgCount === 0
                  ? 'font-numeric text-[var(--accent-success)]'
                  : 'font-numeric text-[var(--accent-danger)]'
              }
            >
              {diag.brokenImgCount}
            </strong>
          </span>
        </div>

        <div className="text-[11px] text-[var(--text-secondary)]">
          <strong>Đang dùng bậc dự phòng:</strong>{' '}
          {diag.activeFallbacks.length === 0
            ? 'Không có (tất cả ảnh hiển thị dùng asset gốc)'
            : diag.activeFallbacks
                .map((f) => `${f.key} → ${f.tier.toUpperCase()} (${f.reason})`)
                .join(' | ')}
        </div>

        <div className="text-[11px] text-[var(--text-secondary)]">
          <strong>Asset mong đợi không tìm thấy:</strong>{' '}
          {diag.missingExpected.length === 0
            ? 'Không có'
            : diag.missingExpected.join(', ')}
        </div>
      </div>

      {/* Khối hiệu năng nhịp điệu khi đang chơi */}
      {isPlaying && (
        <>
          <div className="theme-subpanel p-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-body">
            <span className="font-display font-bold text-[var(--accent-info)]">
              DEBUG RHYTHM (?debug=1)
            </span>
            <span>
              FPS: <strong className="font-numeric">{fps}</strong>
            </span>
            <span>
              Rớt khung: <strong className="font-numeric">{droppedPct}%</strong>
            </span>
            <span>
              Độ trôi AudioClock:{' '}
              <strong className="font-numeric">
                {driftMs >= 0 ? `+${driftMs}` : driftMs}ms
              </strong>
            </span>
            <span>
              Trễ nhận diện ước tính:{' '}
              <strong className="font-numeric">{estPoseLatencyMs}ms</strong>
            </span>
            <span>
              Độ lệch phím TB:{' '}
              <strong className="font-numeric">
                {meanHitOffsetMs === null
                  ? '--'
                  : `${meanHitOffsetMs >= 0 ? `+${meanHitOffsetMs}` : meanHitOffsetMs}ms`}
              </strong>
            </span>
            {debugSnap?.poses && (
              <span className="w-full font-numeric text-[11px] text-[var(--text-secondary)]">
                5 Pose:{' '}
                {[1, 2, 3, 4, 5]
                  .map(
                    (id) =>
                      `P${id}=${Math.round((debugSnap.poses?.[id as PoseId]?.score ?? 0) * 100)}%`
                  )
                  .join(' · ')}
              </span>
            )}
          </div>

          <PoseDebugPanel
            snapshot={debugSnap}
            targetPoseId={targetPoseId}
            targetLabel={targetLabel}
            delegateUsed={delegateUsed}
          />
        </>
      )}
    </div>
  );
};
