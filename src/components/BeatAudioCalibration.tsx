import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BEAT_CONFIG } from '../config';
import { unlockSharedAudioContext } from '../lib/audioClock';
import { chiptune } from '../lib/chiptune';
import { sfx } from '../lib/sfx';
import { PixelButton } from './PixelButton';
import { useTheme } from './ThemeProvider';

interface BeatAudioCalibrationProps {
  audioOffsetMs: number;
  muted: boolean;
  onChangeOffset: (nextOffsetMs: number) => void;
}

const CALIBRATION_BPM = 100;
const BEAT_INTERVAL_MS = 60000 / CALIBRATION_BPM; // 600ms

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export const BeatAudioCalibration: React.FC<BeatAudioCalibrationProps> = ({
  audioOffsetMs,
  muted,
  onChangeOffset,
}) => {
  const { theme } = useTheme();
  const [running, setRunning] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [samples, setSamples] = useState<number[]>([]);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const expectedPerfTimesRef = useRef<number[]>([]);
  const samplesRef = useRef<number[]>([]);
  const timersRef = useRef<number[]>([]);
  const runningRef = useRef(false);

  const stopCalibration = useCallback((applyResult: boolean) => {
    runningRef.current = false;
    setRunning(false);
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];

    if (applyResult) {
      const collected = samplesRef.current;
      if (collected.length >= 3) {
        const med = Math.round(median(collected));
        const clamped = Math.min(
          BEAT_CONFIG.AUDIO_OFFSET_MAX,
          Math.max(BEAT_CONFIG.AUDIO_OFFSET_MIN, med)
        );
        onChangeOffset(clamped);
        setStatusText(
          `Đã hiệu chuẩn từ ${collected.length} lần bấm: trung vị ${clamped >= 0 ? `+${clamped}` : clamped}ms.`
        );
      } else {
        setStatusText('Cần bấm Space hoặc chạm ít nhất 3 phách để lấy trung vị.');
      }
    }
  }, [onChangeOffset]);

  const recordTap = useCallback((tapPerfMs: number) => {
    if (!runningRef.current) return;
    const targets = expectedPerfTimesRef.current;
    if (targets.length === 0) return;

    // Bỏ qua 1 phách đầu tiên nếu quá sớm (người chơi nghe nhịp) nhưng vẫn cho phép mọi phách trong ±300ms
    let bestDiff: number | null = null;
    for (let i = 0; i < targets.length; i++) {
      const diff = tapPerfMs - targets[i];
      if (bestDiff === null || Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
      }
    }

    if (
      bestDiff !== null &&
      Math.abs(bestDiff) <= BEAT_CONFIG.AUDIO_OFFSET_MAX
    ) {
      const rounded = Math.round(bestDiff);
      samplesRef.current = [...samplesRef.current, rounded];
      setSamples(samplesRef.current);
    }
  }, []);

  const startCalibration = useCallback(async () => {
    if (runningRef.current) return;
    const { ctx, blocked } = await unlockSharedAudioContext();
    setAudioBlocked(blocked);
    if (!ctx) {
      setStatusText('Trình duyệt chưa hỗ trợ Web Audio API.');
      return;
    }

    chiptune.setMuted(muted);
    samplesRef.current = [];
    setSamples([]);
    setStatusText(null);
    setCurrentBeat(0);
    runningRef.current = true;
    setRunning(true);

    const totalBeats = BEAT_CONFIG.CALIBRATION_BEATS;
    const leadMs = 350;
    const startPerf = performance.now() + leadMs;
    const startCtx = ctx.currentTime + leadMs / 1000;

    const expected: number[] = [];
    for (let i = 0; i < totalBeats; i++) {
      const beatPerf = startPerf + i * BEAT_INTERVAL_MS;
      const beatCtx = startCtx + (i * BEAT_INTERVAL_MS) / 1000;
      expected.push(beatPerf);

      // Phát metronome qua AudioContext dùng chung để khớp độ trễ thực
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 4 === 0 ? 1046.5 : 740, beatCtx);
      gain.gain.setValueAtTime(muted ? 0 : 0.16, beatCtx);
      gain.gain.exponentialRampToValueAtTime(0.001, beatCtx + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(beatCtx);
      osc.stop(beatCtx + 0.08);

      const tId = window.setTimeout(() => {
        if (runningRef.current) setCurrentBeat(i + 1);
      }, Math.max(0, beatPerf - performance.now()));
      timersRef.current.push(tId);
    }
    expectedPerfTimesRef.current = expected;

    const endId = window.setTimeout(() => {
      if (runningRef.current) {
        stopCalibration(true);
      }
    }, leadMs + totalBeats * BEAT_INTERVAL_MS + 320);
    timersRef.current.push(endId);
  }, [muted, stopCalibration]);

  useEffect(() => {
    if (!running) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        recordTap(e.timeStamp || performance.now());
      } else if (e.code === 'Escape') {
        e.preventDefault();
        stopCalibration(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [running, recordTap, stopCalibration]);

  useEffect(() => {
    return () => {
      stopCalibration(false);
    };
  }, [stopCalibration]);

  return (
    <div className="theme-subpanel p-3.5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display font-bold text-sm text-[var(--text-primary)]">
            Hiệu chuẩn độ trễ âm thanh (Offset)
          </p>
          <p className="font-body text-xs text-[var(--text-secondary)]">
            Chỉnh tay hoặc gõ theo 8 phách metronome để bù độ trễ loa / tai nghe.
          </p>
        </div>
        <span className="font-numeric text-sm text-[var(--accent-primary)]">
          {audioOffsetMs >= 0 ? `+${audioOffsetMs}ms` : `${audioOffsetMs}ms`}
        </span>
      </div>

      {/* Thanh trượt chỉnh tay ±300ms */}
      <div className="flex items-center gap-3">
        <span className="font-numeric text-[10px] text-[var(--text-muted)]">-300</span>
        <input
          type="range"
          min={BEAT_CONFIG.AUDIO_OFFSET_MIN}
          max={BEAT_CONFIG.AUDIO_OFFSET_MAX}
          step={5}
          value={audioOffsetMs}
          aria-label="Độ trễ âm thanh (ms)"
          onChange={(e) => onChangeOffset(Number(e.target.value))}
          className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
        />
        <span className="font-numeric text-[10px] text-[var(--text-muted)]">+300</span>
        <button
          type="button"
          onClick={() => {
            sfx.playClick();
            onChangeOffset(0);
          }}
          className="px-2 py-1 text-xs font-display font-bold rounded-[var(--radius-control)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]"
        >
          0ms
        </button>
      </div>

      {/* 8 phách metronome */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" aria-label="Tiến độ 8 phách hiệu chuẩn">
          {Array.from({ length: BEAT_CONFIG.CALIBRATION_BEATS }).map((_, idx) => {
            const beatNum = idx + 1;
            const active = running && currentBeat === beatNum;
            const passed = running && currentBeat > beatNum;
            return (
              <span
                key={beatNum}
                className={[
                  'w-5 h-5 flex items-center justify-center font-numeric text-[10px] border transition-transform',
                  theme === 'pixel' ? 'rounded-[4px]' : 'rounded-full',
                  active
                    ? 'bg-[var(--accent-primary)] text-[#070A15] border-[var(--accent-primary)] scale-110'
                    : passed
                      ? 'bg-[var(--accent-success)]/25 text-[var(--accent-success)] border-[var(--accent-success)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-subtle)]',
                ].join(' ')}
              >
                {beatNum}
              </span>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {!running ? (
            <PixelButton
              variant="primary"
              size="sm"
              onClick={() => {
                sfx.playClick();
                void startCalibration();
              }}
            >
              HIỆU CHUẨN 8 PHÁCH
            </PixelButton>
          ) : (
            <>
              <PixelButton
                variant="gold"
                size="sm"
                onPointerDown={(e) => {
                  e.preventDefault();
                  recordTap(e.timeStamp || performance.now());
                }}
              >
                BẤM THEO NHỊP ({samples.length})
              </PixelButton>
              <PixelButton
                variant="outline"
                size="sm"
                onClick={() => stopCalibration(false)}
              >
                HỦY
              </PixelButton>
            </>
          )}
        </div>
      </div>

      {running && (
        <p className="font-body font-semibold text-xs text-[var(--accent-info)]">
          Nghe tiếng bíp và bấm phím <strong>Space</strong> (hoặc nút BẤM THEO NHỊP) khớp từng phách!
        </p>
      )}

      {audioBlocked && (
        <p className="font-body text-xs text-[var(--accent-warn)]">
          Âm thanh đang bị trình duyệt chặn. Hãy bấm lại nút hiệu chuẩn để mở khóa âm thanh.
        </p>
      )}

      {statusText && (
        <p className="font-body font-semibold text-xs text-[var(--accent-success)]">
          {statusText}
        </p>
      )}

      <p className="font-body text-xs text-[var(--text-muted)] leading-snug">
        Gợi ý tai nghe Bluetooth: âm thanh Bluetooth thường trễ khoảng 120–220ms. Nếu thấy bấm khớp nhạc mà báo LATE, hãy kéo thanh trượt sang dương (+120 đến +200ms).
      </p>
    </div>
  );
};
