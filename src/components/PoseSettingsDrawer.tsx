import React, { useEffect, useRef, useState } from 'react';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { sfx } from '../lib/sfx';
import { DEFAULT_POSE_SETTINGS } from '../lib/storage';
import type { BenchmarkReport, PerfPriority, PoseMode } from '../types';
import { PixelBar } from './PixelBar';
import { PixelButton } from './PixelButton';
import { PixelGearIcon, PixelXIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface PoseSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  modelState: PoseEngineHookState;
}

const MODE_OPTIONS: Array<{ value: PoseMode; label: string; desc: string }> = [
  { value: 'rule', label: 'Chỉ luật', desc: 'Không cần dataset (mặc định)' },
  { value: 'hybrid', label: 'Kết hợp', desc: 'Luật + KNN (khi có dataset)' },
  { value: 'knn', label: 'Chỉ KNN', desc: 'Dùng mẫu trong dataset' },
];

const PRIORITY_OPTIONS: Array<{ value: PerfPriority; label: string; desc: string }> = [
  {
    value: 'smooth',
    label: 'Mượt game',
    desc: 'Giữ game 60fps bằng trần 24Hz và tự xen kẽ Face/Hand khi cần',
  },
  {
    value: 'responsive',
    label: 'Nhạy pose',
    desc: 'Ưu tiên tốc độ nhận diện lên tới 30Hz (tốn CPU/GPU hơn)',
  },
];

export const PoseSettingsDrawer: React.FC<PoseSettingsDrawerProps> = ({
  open,
  onClose,
  modelState,
}) => {
  const { theme } = useTheme();
  const {
    settings,
    datasetCounts,
    updateSettings,
    importDatasetJson,
    runBenchmark,
  } = modelState;

  const [replaceDataset, setReplaceDataset] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchProgress, setBenchProgress] = useState(0);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [benchReport, setBenchReport] = useState<BenchmarkReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !benchRunning) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, benchRunning]);

  if (!open) return null;

  const thresholdPct = Math.round(settings.threshold * 100);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const res = importDatasetJson(text, replaceDataset);
      if (res.ok) {
        sfx.playSelect();
        setUploadStatus({
          type: 'ok',
          text: `Đã nạp ${res.result.face} mẫu mặt, ${res.result.hand} mẫu tay (bỏ qua ${res.result.skipped} vector lỗi).`,
        });
      } else {
        setUploadStatus({ type: 'err', text: res.error });
      }
    } catch {
      setUploadStatus({
        type: 'err',
        text: 'Không đọc được file JSON đã chọn.',
      });
    }
  };

  const handleRunBenchmark = async () => {
    if (benchRunning) return;
    sfx.playClick();
    setBenchRunning(true);
    setBenchProgress(0);
    setBenchError(null);
    setBenchReport(null);
    try {
      const report = await runBenchmark(10000, (pct) => {
        setBenchProgress(pct);
      });
      setBenchReport(report);
      sfx.playSelect();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể chạy kiểm tra hiệu năng (cần quyền camera và kết nối MediaPipe).';
      setBenchError(msg);
    } finally {
      setBenchRunning(false);
    }
  };

  const formatBreakdown = (map: Record<string, number>) => {
    const entries = Object.entries(map);
    if (entries.length === 0) return '(trống)';
    return entries.map(([k, v]) => `${k}: ${v}`).join(' · ');
  };

  return (
    <div
      className={[
        'fixed inset-0 z-50 flex justify-end bg-[#070A15]/70',
        theme === 'navy' ? 'backdrop-blur-sm' : '',
      ].join(' ')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pose-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !benchRunning) {
          sfx.playClick();
          onClose();
        }
      }}
    >
      <div className="theme-panel w-full max-w-md h-full overflow-y-auto p-5 sm:p-6 flex flex-col gap-5 rounded-none sm:rounded-l-[var(--radius-panel)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <PixelGearIcon size={20} className="text-[var(--accent-primary)]" />
            <h2
              id="pose-settings-title"
              className="font-display font-extrabold text-xl text-[var(--accent-primary)]"
            >
              Nhận diện
            </h2>
          </div>

          <button
            type="button"
            disabled={benchRunning}
            onClick={() => {
              sfx.playClick();
              onClose();
            }}
            aria-label="Đóng cài đặt nhận diện"
            className="theme-btn theme-btn-outline p-2 cursor-pointer disabled:opacity-50"
          >
            <PixelXIcon size={16} />
          </button>
        </div>

        {/* Ưu tiên hiệu năng */}
        <div className="flex flex-col gap-2">
          <span className="font-display font-bold text-sm text-[var(--text-primary)]">
            Ưu tiên
          </span>
          <div className="grid grid-cols-2 gap-2">
            {PRIORITY_OPTIONS.map((opt) => {
              const active = settings.priority === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    sfx.playClick();
                    updateSettings({ priority: opt.value });
                  }}
                  aria-pressed={active}
                  className={[
                    'px-2.5 py-2 text-center font-display font-bold text-xs cursor-pointer transition-all',
                    'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                    active
                      ? theme === 'pixel'
                        ? 'bg-[#34D3A0] text-[#070A15] border-[#070A15]'
                        : 'bg-gradient-to-r from-[#10B981] to-[#14B8A6] text-white border-[rgba(52,211,153,0.5)]'
                      : 'bg-[var(--bg-surface-alt)] text-[var(--text-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="font-body text-xs text-[var(--text-secondary)]">
            {PRIORITY_OPTIONS.find((o) => o.value === settings.priority)?.desc}
          </p>
        </div>

        {/* Chế độ nhận diện */}
        <div className="flex flex-col gap-2">
          <span className="font-display font-bold text-sm text-[var(--text-primary)]">
            Chế độ chấm điểm
          </span>
          <div className="grid grid-cols-3 gap-2">
            {MODE_OPTIONS.map((opt) => {
              const active = settings.mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    sfx.playClick();
                    updateSettings({ mode: opt.value });
                  }}
                  aria-pressed={active}
                  className={[
                    'px-2.5 py-2 text-center font-display font-bold text-xs cursor-pointer transition-all',
                    'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                    active
                      ? theme === 'pixel'
                        ? 'bg-[#E8C27A] text-[#070A15] border-[#070A15]'
                        : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white border-[rgba(192,132,252,0.5)]'
                      : 'bg-[var(--bg-surface-alt)] text-[var(--text-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="font-body text-xs text-[var(--text-secondary)]">
            {MODE_OPTIONS.find((o) => o.value === settings.mode)?.desc}
          </p>
        </div>

        {/* Ngưỡng % */}
        <div className="theme-subpanel p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="pose-threshold-range"
              className="font-display font-bold text-sm text-[var(--text-primary)]"
            >
              Ngưỡng đạt (%)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={30}
                max={99}
                value={thresholdPct}
                aria-label="Nhập ngưỡng phần trăm"
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  const clamped = Math.min(99, Math.max(30, Math.round(raw)));
                  updateSettings({ threshold: clamped / 100 });
                }}
                className="w-16 px-2 py-1 text-right font-numeric text-xs bg-[var(--bg-canvas)] text-[var(--accent-primary)] border border-[var(--border-subtle)] rounded-[var(--radius-control)]"
              />
              <span className="font-numeric text-xs text-[var(--text-secondary)]">
                %
              </span>
            </div>
          </div>
          <input
            id="pose-threshold-range"
            type="range"
            min={30}
            max={99}
            step={1}
            value={thresholdPct}
            onChange={(e) => {
              const clamped = Math.min(99, Math.max(30, Number(e.target.value)));
              updateSettings({ threshold: clamped / 100 });
            }}
            className="w-full accent-[var(--accent-primary)] cursor-pointer"
          />
          <p className="font-body text-xs text-[var(--text-secondary)]">
            Thay đổi áp dụng ngay lập tức cho cả thanh độ giống và Pose Engine.
          </p>
        </div>

        {/* k của KNN */}
        <div className="theme-subpanel p-3.5 flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <label
              htmlFor="pose-knn-k"
              className="font-display font-bold text-sm text-[var(--text-primary)]"
            >
              k của KNN
            </label>
            <span className="font-body text-xs text-[var(--text-secondary)]">
              Số láng giềng gần nhất (1–25)
            </span>
          </div>
          <input
            id="pose-knn-k"
            type="number"
            min={1}
            max={25}
            value={settings.knnK}
            onChange={(e) => {
              const raw = Number(e.target.value);
              if (!Number.isFinite(raw)) return;
              updateSettings({ knnK: Math.min(25, Math.max(1, Math.round(raw))) });
            }}
            className="w-20 px-2.5 py-1.5 text-right font-numeric text-xs bg-[var(--bg-canvas)] text-[var(--accent-primary)] border border-[var(--border-subtle)] rounded-[var(--radius-control)]"
          />
        </div>

        {/* Các nút bật / tắt */}
        <div className="flex flex-col gap-2.5">
          <label className="theme-subpanel p-3 flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex flex-col">
              <span className="font-display font-bold text-sm text-[var(--text-primary)]">
                Chế độ tiết kiệm pin
              </span>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Hạ độ phân giải camera còn 480×360 @ 30fps cho máy yếu
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.lowPower}
              onChange={(e) => {
                sfx.playClick();
                updateSettings({ lowPower: e.target.checked });
              }}
              className="w-5 h-5 accent-[var(--accent-success)] cursor-pointer"
            />
          </label>

          <label className="theme-subpanel p-3 flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex flex-col">
              <span className="font-display font-bold text-sm text-[var(--text-primary)]">
                Hiện khung xương trên camera
              </span>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Vẽ điểm mốc mặt và tay lên khung camera (tắt mặc định)
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.showSkeleton}
              onChange={(e) => {
                sfx.playClick();
                updateSettings({ showSkeleton: e.target.checked });
              }}
              className="w-5 h-5 accent-[var(--accent-success)] cursor-pointer"
            />
          </label>
        </div>

        {/* Kiểm tra hiệu năng 10 giây */}
        <div className="theme-subpanel p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-[var(--text-primary)]">
              Chẩn đoán hiệu năng
            </span>
            {benchReport && (
              <span
                className={[
                  'font-display font-bold text-xs px-2 py-0.5 rounded border',
                  benchReport.verdict === 'Tốt'
                    ? 'bg-[#34D3A0]/15 text-[var(--accent-success)] border-[var(--accent-success)]/50'
                    : benchReport.verdict === 'Chấp nhận được'
                      ? 'bg-[#E8C27A]/15 text-[var(--accent-primary)] border-[var(--accent-primary)]/50'
                      : 'bg-[#FF4D4D]/15 text-[var(--accent-danger)] border-[var(--accent-danger)]/50',
                ].join(' ')}
              >
                {benchReport.verdict}
              </span>
            )}
          </div>

          <p className="font-body text-xs text-[var(--text-secondary)] leading-snug">
            Chạy MediaPipe thật cùng vòng lặp vẽ 320×180 trong 10 giây để đo CPU/GPU,
            rớt khung hình và gợi ý chỉnh tối ưu.
          </p>

          <PixelButton
            variant="outline"
            size="sm"
            disabled={benchRunning}
            onClick={() => void handleRunBenchmark()}
          >
            {benchRunning
              ? `ĐANG ĐO... ${benchProgress}%`
              : 'KIỂM TRA HIỆU NĂNG (10 GIÂY)'}
          </PixelButton>

          {benchRunning && (
            <PixelBar
              value={benchProgress / 100}
              label="TIẾN TRÌNH ĐO"
              showThreshold={false}
              mode="loading"
            />
          )}

          {benchError && (
            <p className="font-body font-semibold text-xs text-[var(--accent-danger)] leading-snug">
              {benchError}
            </p>
          )}

          {benchReport && (
            <div className="p-2.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col gap-2 text-xs">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-body text-[var(--text-secondary)]">
                <span>
                  Delegate:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.delegate}
                  </strong>
                </span>
                <span>
                  Xen kẽ:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.staggerUsed ? 'BẬT' : 'TẮT'}
                  </strong>
                </span>
                <span>
                  Game FPS:{' '}
                  <strong className="font-numeric text-[var(--accent-success)]">
                    {benchReport.gameFps}
                  </strong>
                </span>
                <span>
                  Rớt khung:{' '}
                  <strong className="font-numeric text-[var(--accent-primary)]">
                    {benchReport.droppedPct}%
                  </strong>
                </span>
                <span>
                  Camera / AI:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.cameraFps}fps / {benchReport.effectiveDetectHz}Hz
                  </strong>
                </span>
                <span>
                  Max block:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.maxBlockMs}ms
                  </strong>
                </span>
                <span>
                  Face p50/p95:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.faceP50}/{benchReport.faceP95}ms
                  </strong>
                </span>
                <span>
                  Hand p50/p95:{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.handP50}/{benchReport.handP95}ms
                  </strong>
                </span>
                <span>
                  LongTask (&gt;50ms):{' '}
                  <strong className="font-numeric text-[var(--text-primary)]">
                    {benchReport.longTaskCount}
                  </strong>
                </span>
                <span>
                  Trạng thái Worker:{' '}
                  <strong
                    className={
                      benchReport.workerStatus === 'active'
                        ? 'text-[var(--accent-success)]'
                        : 'text-[var(--accent-primary)]'
                    }
                  >
                    {benchReport.workerStatus === 'active'
                      ? `Worker (?worker&inline${
                          benchReport.workerSelfTestMs !== null
                            ? ` · ${benchReport.workerSelfTestMs}ms`
                            : ''
                        })`
                      : 'Luồng chính (Fallback)'}
                  </strong>
                </span>
                {benchReport.workerFallbackReason && (
                  <span className="col-span-2 text-[11px] text-[var(--accent-primary)] leading-snug">
                    Lý do chuyển luồng: {benchReport.workerFallbackReason}
                  </span>
                )}
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-2 flex flex-col gap-1.5">
                {benchReport.findings.map((f, idx) => (
                  <div key={idx} className="leading-snug">
                    <p className="font-semibold text-[var(--text-primary)]">
                      • {f.reason}
                    </p>
                    <p className="text-[var(--accent-info)] pl-2.5">
                      → {f.action}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Nạp dataset JSON */}
        <div className="theme-subpanel p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-[var(--text-primary)]">
              Dataset KNN (JSON)
            </span>
            <span className="font-numeric text-[11px] text-[var(--accent-info)]">
              M:{datasetCounts.face} · T:{datasetCounts.hand}
            </span>
          </div>

          <div className="font-body text-xs text-[var(--text-secondary)] flex flex-col gap-1">
            <p>
              <strong className="text-[var(--text-primary)]">Mẫu mặt ({datasetCounts.face}):</strong>{' '}
              {formatBreakdown(datasetCounts.faceByClass)}
            </p>
            <p>
              <strong className="text-[var(--text-primary)]">Mẫu tay ({datasetCounts.hand}):</strong>{' '}
              {formatBreakdown(datasetCounts.handByClass)}
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs font-body font-medium text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={replaceDataset}
              onChange={(e) => setReplaceDataset(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span>Thay thế dataset hiện tại (bỏ chọn = gộp thêm)</span>
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <PixelButton
            variant="primary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            NẠP DATASET JSON
          </PixelButton>

          {uploadStatus && (
            <p
              className={[
                'font-body font-semibold text-xs leading-snug',
                uploadStatus.type === 'ok'
                  ? 'text-[var(--accent-success)]'
                  : 'text-[var(--accent-danger)]',
              ].join(' ')}
            >
              {uploadStatus.text}
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] mt-auto">
          <PixelButton
            variant="outline"
            size="sm"
            disabled={benchRunning}
            onClick={() => {
              sfx.playClick();
              updateSettings({ ...DEFAULT_POSE_SETTINGS });
            }}
          >
            MẶC ĐỊNH
          </PixelButton>
          <PixelButton
            variant="gold"
            size="sm"
            disabled={benchRunning}
            onClick={() => {
              sfx.playClick();
              onClose();
            }}
          >
            XONG
          </PixelButton>
        </div>
      </div>
    </div>
  );
};
