import React from 'react';
import { FACE_KEYS, HAND_KEYS, PD, thrOf } from '../lib/poseEngine';
import type { PoseEngineSnapshot, PoseId } from '../types';
import { PixelCheckIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface PoseDebugPanelProps {
  snapshot: PoseEngineSnapshot | null;
  targetPoseId: PoseId;
  targetLabel: string;
  delegateUsed: 'GPU' | 'CPU';
  poseAvailable: boolean;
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
  poseAvailable,
  birdExtra,
}) => {
  const { theme } = useTheme();
  const targetFaceKey = PD[targetPoseId].face;
  const targetHandKey = PD[targetPoseId].hand;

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

        <div className="flex flex-wrap items-center gap-3 font-numeric text-[11px]">
          <span className="text-[var(--text-primary)]">
            FPS: {birdExtra ? birdExtra.fps : (snapshot?.fps ?? 0)}
          </span>
          <span className="text-[var(--accent-info)]">
            inferMs: {snapshot?.inferMs ?? 0}ms
          </span>
          <span className="text-[var(--accent-primary)]">
            stable: {snapshot?.stable ?? 'null'}
          </span>
          <span className="text-[var(--text-secondary)]">
            {snapshot?.delegateUsed ?? delegateUsed}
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
          PoseLandmarker:{' '}
          <span
            className={
              (snapshot?.poseAvailable ?? poseAvailable) && snapshot?.usePose
                ? 'text-[var(--accent-success)]'
                : 'text-[var(--accent-warn)]'
            }
          >
            {!(snapshot?.poseAvailable ?? poseAvailable)
              ? 'Không khả dụng'
              : snapshot?.usePose
                ? 'Có (bật)'
                : 'Tắt'}
          </span>
        </span>
        <span>
          Thấy:{' '}
          <span className="text-[var(--text-primary)]">
            {snapshot
              ? `${snapshot.hasFace ? 'Mặt' : 'KHÔNG mặt'}, ${snapshot.handCount} tay${snapshot.hasPose ? ', Body' : ''}`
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

      {/* Scores Table: Biểu cảm mặt & Động tác tay */}
      {!snapshot ? (
        <p className="text-xs text-[var(--text-secondary)]">
          Đang chờ khung hình nhận diện...
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          {/* Face Scores */}
          <div className="flex flex-col gap-1">
            <p className="font-display font-bold text-xs text-[var(--accent-info)] mb-0.5">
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
                  <span className="font-numeric text-[11px] text-[var(--accent-info)] shrink-0">
                    {fmtPct(fin)} | {fmtPct(rul)} | {fmtPct(knn)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Hand Scores */}
          <div className="flex flex-col gap-1">
            <p className="font-display font-bold text-xs text-[var(--accent-info)] mb-0.5">
              ĐỘNG TÁC TAY (cuối | luật | KNN)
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
                  <span className="font-numeric text-[11px] text-[var(--accent-info)] shrink-0">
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
