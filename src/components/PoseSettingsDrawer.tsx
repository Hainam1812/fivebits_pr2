import React, { useEffect, useRef, useState } from 'react';
import type { PoseEngineHookState } from '../hooks/usePoseEngine';
import { sfx } from '../lib/sfx';
import { DEFAULT_POSE_SETTINGS } from '../lib/storage';
import type { PoseMode } from '../types';
import { PixelButton } from './PixelButton';
import { PixelGearIcon, PixelXIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface PoseSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  modelState: PoseEngineHookState;
}

const MODE_OPTIONS: Array<{ value: PoseMode; label: string; desc: string }> = [
  { value: 'hybrid', label: 'Kết hợp', desc: 'Luật + KNN (khuyên dùng)' },
  { value: 'rule', label: 'Chỉ luật', desc: 'Không cần dataset' },
  { value: 'knn', label: 'Chỉ KNN', desc: 'Dùng mẫu trong dataset' },
];

export const PoseSettingsDrawer: React.FC<PoseSettingsDrawerProps> = ({
  open,
  onClose,
  modelState,
}) => {
  const { theme } = useTheme();
  const { settings, datasetCounts, updateSettings, importDatasetJson } = modelState;

  const [replaceDataset, setReplaceDataset] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
        if (e.target === e.currentTarget) {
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
            onClick={() => {
              sfx.playClick();
              onClose();
            }}
            aria-label="Đóng cài đặt nhận diện"
            className="theme-btn theme-btn-outline p-2 cursor-pointer"
          >
            <PixelXIcon size={16} />
          </button>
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
                Dùng PoseLandmarker
              </span>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Hỗ trợ Pose 1 khi hai tay khuất sau đầu
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.usePose}
              onChange={(e) => {
                sfx.playClick();
                updateSettings({ usePose: e.target.checked });
              }}
              className="w-5 h-5 accent-[var(--accent-success)] cursor-pointer"
            />
          </label>

          <label className="theme-subpanel p-3 flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex flex-col">
              <span className="font-display font-bold text-sm text-[var(--text-primary)]">
                Chế độ tiết kiệm pin
              </span>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Giảm tần suất xử lý và tắt PoseLandmarker trên máy yếu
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
                Vẽ điểm mốc mặt, tay và thân lên khung camera (tắt mặc định)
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
