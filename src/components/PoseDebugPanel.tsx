import React, { useEffect, useState } from 'react';
import {
  getMemeImageDiagnostics,
  type MemeImageDiagnostics,
  subscribeMemeImageDiagnostics,
} from '../lib/memeImages';
import { FACE_KEYS, HAND_KEYS, PD, poseEngine, thrOf } from '../lib/poseEngine';
import type { PoseEngineSnapshot, PoseId } from '../types';
import { PixelCheckIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface PoseDebugPanelProps {
  snapshot: PoseEngineSnapshot | null;
  targetPoseId: PoseId;
  targetLabel: string;
  delegateUsed: 'GPU' | 'CPU';
  memeImageInfo?: {
    poseId: PoseId;
    key: string;
    fileName: string;
    isFallback: boolean;
  } | null;
  birdExtra?: {
    fps: number;
    vy: number;
    scrollSpeed: number;
    statusText: string;
  };
}

const fmtPct = (v: number | null | undefined): string =>
  v == null ? '--' : `${Math.round(v * 100)}%`;

export const PoseDebugPanel: React.FC<PoseDebugPanelProps> = React.memo(({
  snapshot,
  targetPoseId,
  targetLabel,
  delegateUsed,
  memeImageInfo = null,
  birdExtra,
}) => {
  const { theme } = useTheme();
  const [memeDiag, setMemeDiag] = useState<MemeImageDiagnostics>(() =>
    getMemeImageDiagnostics()
  );

  useEffect(() => {
    if (!birdExtra && !memeImageInfo) return;
    const refresh = () => setMemeDiag(getMemeImageDiagnostics());
    refresh();
    const unsub = subscribeMemeImageDiagnostics(refresh);
    const id = window.setInterval(refresh, 500);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [birdExtra, memeImageInfo]);

  const targetFaceKey = PD[targetPoseId].face;
  const targetHandKey = PD[targetPoseId].hand;
  const perf = snapshot?.perf;
  const engineStatus = poseEngine.getEngineStatus();
  const workerStatus = perf?.workerStatus ?? engineStatus.workerStatus;
  const workerActive = perf?.workerActive ?? engineStatus.workerActive;
  const workerFallbackReason =
    perf?.workerFallbackReason ?? engineStatus.workerFallbackReason;
  const workerSelfTestMs =
    perf?.workerSelfTestMs ?? engineStatus.workerSelfTestMs;

  return (
    <div className="theme-subpanel p-3.5 sm:p-4 w-full flex flex-col gap-3 font-body text-xs sm:text-sm">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={[
            'font-display font-bold text-xs text-[var(--accent-info)]',
            theme === 'navy' ? 'uppercase tracking-[0.06em]' : '',
          ].join(' ')}
        >
          DEBUG (?debug=1) · Pose {targetPoseId}: {targetLabel}
        </span>

        <div className="flex flex-wrap items-center gap-3 font-numeric text-xs">
          <span className="text-[var(--text-primary)]">
            gameFps: {birdExtra ? birdExtra.fps : (perf?.gameFps ?? 0)}
          </span>
          <span className="text-[var(--accent-info)]">
            detectHz: {perf?.detectHz ?? 0}Hz
          </span>
          <span className="text-[var(--accent-primary)]">
            stable: {snapshot?.stable ?? 'null'}
          </span>
          <span className="text-[var(--text-secondary)]">
            {perf?.delegate ?? delegateUsed}
          </span>
          {birdExtra && (
            <>
              <span className="text-[var(--accent-primary)]">
                vy: {birdExtra.vy}
              </span>
              <span className="text-[var(--accent-success)]">
                SPEED: {birdExtra.scrollSpeed}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Live Perf Telemetry */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-[var(--text-secondary)]">
        <span>
          faceMs:{' '}
          <span className="font-numeric text-[var(--text-primary)]">
            {perf?.faceMs ?? 0}ms
          </span>
        </span>
        <span>
          handMs:{' '}
          <span className="font-numeric text-[var(--text-primary)]">
            {perf?.handMs ?? 0}ms
          </span>
        </span>
        <span>
          knnMs:{' '}
          <span className="font-numeric text-[var(--text-primary)]">
            {perf?.knnMs ?? 0}ms
          </span>
        </span>
        <span>
          blockP95:{' '}
          <span className="font-numeric text-[var(--accent-primary)]">
            {perf?.blockP95 ?? 0}ms
          </span>
        </span>
        <span>
          dropped:{' '}
          <span
            className={
              (perf?.droppedPct ?? 0) > 10
                ? 'font-numeric text-[var(--accent-danger)]'
                : 'font-numeric text-[var(--accent-success)]'
            }
          >
            {perf?.droppedPct ?? 0}%
          </span>
        </span>
        <span>
          longTasks:{' '}
          <span className="font-numeric text-[var(--text-primary)]">
            {perf?.longTaskCount ?? 0}
          </span>
        </span>
        <span>
          worker:{' '}
          <span
            className={
              workerActive
                ? 'text-[var(--accent-success)]'
                : 'text-[var(--accent-primary)]'
            }
          >
            {workerActive ? 'ON' : 'FALLBACK'}
          </span>
        </span>
        <span>
          stagger:{' '}
          <span className="text-[var(--accent-info)]">
            {perf?.stagger ? 'ON' : 'OFF'}
          </span>
        </span>
        <span>
          level:{' '}
          <span className="font-numeric text-[var(--text-primary)]">
            {perf?.level ?? 0}
          </span>
        </span>
      </div>

      {/* Trạng thái Web Worker chi tiết */}
      <div className="px-2.5 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col gap-1 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-body font-extrabold text-[var(--text-secondary)]">
            Trạng thái Web Worker:
          </span>
          <span
            className={
              workerStatus === 'active'
                ? 'font-bold text-[var(--accent-success)]'
                : 'font-bold text-[var(--accent-primary)]'
            }
          >
            {workerStatus === 'active'
              ? `ES Module Worker (?worker&inline)${
                  workerSelfTestMs !== null ? ` · Tự kiểm tra ${workerSelfTestMs}ms` : ''
                }`
              : 'Luồng chính thích nghi (Fallback)'}
          </span>
        </div>
        {workerStatus === 'active' ? (
          <p className="text-xs text-[var(--text-secondary)] leading-snug">
            Đã nạp vision_wasm_internal.js qua shim self.import và vượt qua khung tự kiểm tra 15s (1 Worker chung Face + Hand).
          </p>
        ) : (
          <p className="text-xs text-[var(--accent-primary)] leading-snug">
            Lý do: {workerFallbackReason ?? 'Chưa khởi chạy Worker hoặc đang chạy ở luồng chính.'}
          </p>
        )}
      </div>

      {/* Status metadata */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-[var(--text-secondary)]">
        <span>
          Chế độ:{' '}
          <span className="text-[var(--text-primary)]">
            {snapshot?.mode ?? '--'}
          </span>
        </span>
        <span>
          Ngưỡng:{' '}
          <span className="font-numeric text-[var(--accent-primary)]">
            {snapshot ? Math.round(snapshot.threshold * 100) : '--'}%
          </span>
        </span>
        <span>
          Thấy:{' '}
          <span className="text-[var(--text-primary)]">
            {snapshot
              ? `${snapshot.hasFace ? 'Mặt' : 'KHÔNG mặt'}, ${
                  targetHandKey === null
                    ? 'Chỉ cần mặt'
                    : `${snapshot.handCount} tay`
                }`
              : '--'}
          </span>
        </span>
        {birdExtra && (
          <span>
            Bird:{' '}
            <span className="text-[var(--accent-info)]">
              {birdExtra.statusText}
            </span>
          </span>
        )}
      </div>

      {/* Khối ẢNH MEME (?debug=1) */}
      {(birdExtra || memeImageInfo) && (
        <div className="px-2.5 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col gap-1 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-body font-extrabold text-[var(--accent-primary)]">
              ẢNH MEME (?debug=1)
            </span>
            <span className="font-body text-[var(--text-secondary)]">
              &lt;img&gt; vỡ:{' '}
              <strong
                className={[
                  'font-numeric',
                  memeDiag.brokenImgCount === 0
                    ? 'text-[var(--accent-success)]'
                    : 'text-[var(--accent-danger)]',
                ].join(' ')}
              >
                {memeDiag.brokenImgCount}
              </strong>
              {' · '}Blob:{' '}
              <span className="font-numeric text-[var(--text-primary)]">
                {memeDiag.activeBlobCount}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[var(--text-secondary)]">
            <span>
              Mỗi pose (tổng/pool):{' '}
              <strong className="font-numeric text-[var(--text-primary)]">
                {memeDiag.perPose
                  .map((p) => `P${p.poseId}:${p.total}/${p.pool}`)
                  .join(' · ')}
              </strong>
            </span>
          </div>
          <div className="text-[var(--text-secondary)]">
            <span>
              Đang dùng:{' '}
              <strong className="text-[var(--accent-info)]">
                {memeImageInfo
                  ? memeImageInfo.isFallback
                    ? `Pose ${memeImageInfo.poseId} → Pixel dự phòng`
                    : memeImageInfo.key
                  : '--'}
              </strong>
            </span>
            {' · '}
            <span>
              Dự phòng pixel:{' '}
              <strong className="text-[var(--text-primary)]">
                {memeDiag.perPose.filter((p) => p.usingFallbackPixel).length === 0
                  ? 'Không có'
                  : memeDiag.perPose
                      .filter((p) => p.usingFallbackPixel)
                      .map((p) => `P${p.poseId}`)
                      .join(', ')}
              </strong>
            </span>
            {' · '}
            <span>
              Ảnh lỗi:{' '}
              <strong
                className={
                  memeDiag.failedKeys.length === 0
                    ? 'text-[var(--accent-success)]'
                    : 'text-[var(--accent-danger)]'
                }
              >
                {memeDiag.failedKeys.length === 0
                  ? 'Không có'
                  : memeDiag.failedKeys.join(', ')}
              </strong>
            </span>
          </div>
        </div>
      )}
      {!snapshot ? (
        <p className="text-xs text-[var(--text-secondary)]">
          Đang chờ khung hình nhận diện...
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          {/* Face Scores */}
          <div className="flex flex-col gap-1">
            <p className="font-body font-extrabold text-xs text-[var(--accent-info)] mb-0.5">
              BIỂU CẢM MẶT (cuối | luật | KNN)
            </p>
            {FACE_KEYS.map((key) => {
              const fin = snapshot.scores.faceFinal[key] ?? 0;
              const rul = snapshot.scores.faceRule[key] ?? 0;
              const knn = snapshot.scores.faceKnn[key];
              const ok = fin >= thrOf(key);
              const isTarget = key === targetFaceKey;
              return (
                <div
                  key={key}
                  className={[
                    'flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--bg-canvas)] text-xs',
                    isTarget ? 'border border-[var(--accent-primary)]/60' : '',
                  ].join(' ')}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {ok ? (
                      <PixelCheckIcon size={12} />
                    ) : (
                      <span className="w-3 inline-block text-center text-[var(--text-muted)]">
                        -
                      </span>
                    )}
                    <span
                      className={
                        isTarget
                          ? 'text-[var(--accent-primary)] font-bold truncate'
                          : 'text-[var(--text-primary)] truncate'
                      }
                    >
                      {key}
                    </span>
                  </span>
                  <span className="font-numeric text-xs text-[var(--accent-info)] shrink-0">
                    {fmtPct(fin)} | {fmtPct(rul)} | {fmtPct(knn)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Hand Scores */}
          <div className="flex flex-col gap-1">
            <p className="font-body font-extrabold text-xs text-[var(--accent-info)] mb-0.5">
              ĐỘNG TÁC TAY (cuối | luật | KNN)
              {targetHandKey === null ? ' · Đang bỏ qua (Pose 1)' : ''}
            </p>
            {HAND_KEYS.map((key) => {
              const fin = snapshot.scores.handFinal[key] ?? 0;
              const rul = snapshot.scores.handRule[key] ?? 0;
              const knn = snapshot.scores.handKnn[key];
              const ok = fin >= thrOf(key);
              const isTarget = key === targetHandKey;
              return (
                <div
                  key={key}
                  className={[
                    'flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--bg-canvas)] text-xs',
                    isTarget ? 'border border-[var(--accent-primary)]/60' : '',
                    targetHandKey === null ? 'opacity-50' : '',
                  ].join(' ')}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {ok ? (
                      <PixelCheckIcon size={12} />
                    ) : (
                      <span className="w-3 inline-block text-center text-[var(--text-muted)]">
                        -
                      </span>
                    )}
                    <span
                      className={
                        isTarget
                          ? 'text-[var(--accent-primary)] font-bold truncate'
                          : 'text-[var(--text-primary)] truncate'
                      }
                    >
                      {key}
                    </span>
                  </span>
                  <span className="font-numeric text-xs text-[var(--accent-info)] shrink-0">
                    {fmtPct(fin)} | {fmtPct(rul)} | {fmtPct(knn)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KNN predictions summary */}
      {snapshot && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
          {snapshot.scores.knnActive ? (
            <>
              <span>
                KNN mặt đoán:{' '}
                <strong className="text-[var(--text-primary)]">
                  {snapshot.scores.knnFaceTop
                    ? `${snapshot.scores.knnFaceTop[0]} (${Math.round(snapshot.scores.knnFaceTop[1] * 100)}%)`
                    : '--'}
                </strong>
              </span>
              <span>
                KNN tay đoán:{' '}
                <strong className="text-[var(--text-primary)]">
                  {snapshot.scores.knnHandTop
                    ? `${snapshot.scores.knnHandTop[0]} (${Math.round(snapshot.scores.knnHandTop[1] * 100)}%)`
                    : '--'}
                </strong>
              </span>
            </>
          ) : (
            <span>KNN chưa có đủ dữ liệu — đang dùng luật</span>
          )}
        </div>
      )}
    </div>
  );
});
