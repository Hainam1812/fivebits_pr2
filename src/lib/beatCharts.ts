import { BEAT_CONFIG } from '../config';
import type { BeatChart, BeatDifficulty, BeatNote, PoseId } from '../types';

export interface BuiltInSongDef {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  defaultDifficulty: BeatDifficulty;
  lanesByDifficulty: Record<BeatDifficulty, PoseId[]>;
  durationSec: number;
  seed: number;
}

export const BUILTIN_SONGS: BuiltInSongDef[] = [
  {
    id: 'tutorial-beat',
    title: 'BÂNG KHUÂNG',
    subtitle: 'Touliver · 105 BPM · Làm quen đổi 3 pose cơ bản theo nhịp',
    bpm: 105,
    defaultDifficulty: 'easy',
    lanesByDifficulty: {
      easy: [1, 2, 3],
      normal: [1, 2, 3, 4],
      hard: [1, 2, 3, 4],
    },
    durationSec: 53,
    seed: 104729,
  },
  {
    id: 'pixel-groove',
    title: 'BEAUTY AND A BEAT',
    subtitle: 'Remix · 140 BPM · Nhịp điện tử dồn dập qua đoạn drop bùng nổ',
    bpm: 140,
    defaultDifficulty: 'normal',
    lanesByDifficulty: {
      easy: [1, 2, 3],
      normal: [1, 2, 3, 4],
      hard: [1, 2, 3, 4, 5],
    },
    durationSec: 53,
    seed: 224737,
  },
  {
    id: 'meme-rush',
    title: '2 PHÚT HƠN',
    subtitle: 'KAIZ Remix · 128 BPM · Cao trào 5 pose liên hoàn vào đoạn drop',
    bpm: 128,
    defaultDifficulty: 'hard',
    lanesByDifficulty: {
      easy: [1, 2, 3],
      normal: [1, 2, 3, 4],
      hard: [1, 2, 3, 4, 5],
    },
    durationSec: 58,
    seed: 350377,
  },
  {
    id: 'love-play',
    title: 'LOVE GAME',
    subtitle: 'Low G & tlinh · 130 BPM · Màn đôi Emma + Đức theo nhịp song ca',
    bpm: 130,
    defaultDifficulty: 'normal',
    lanesByDifficulty: {
      easy: [1, 2, 3],
      normal: [1, 2, 3, 4],
      hard: [1, 2, 3, 4, 5],
    },
    durationSec: 71,
    seed: 481923,
  },
];

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function beatToMs(beat: number, bpm: number, offsetMs = 0): number {
  return beat * (60000 / bpm) + offsetMs;
}

export function getChartDurationMs(chart: BeatChart): number {
  if (chart.notes.length === 0) return 60000;
  const lastBeat = chart.notes[chart.notes.length - 1].beat;
  return beatToMs(lastBeat + 4, chart.bpm, chart.offsetMs);
}

export interface ChartValidationResult {
  chart: BeatChart;
  warnings: string[];
  adjustedCount: number;
  removedCount: number;
}

/**
 * Kiểm tra & tự động chuẩn hóa chart theo đúng quy tắc của MEME BEAT:
 * - Nốt đầu tiên sau >= 4 phách đếm nhịp
 * - Mọi nốt cách nhau >= MIN_NOTE_GAP_MS (220ms)
 * - Hai nốt KHÁC pose cách nhau >= SWITCH_GAP_MS (Easy 1100, Normal 850, Hard 650)
 * - Mỗi làn xuất hiện nhiều lần, cân bằng phân bố
 */
export function validateChart(input: unknown): ChartValidationResult {
  if (!input || typeof input !== 'object') {
    throw new Error('File chart JSON không phải đối tượng hợp lệ.');
  }

  const raw = input as Record<string, unknown>;
  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim()
      : 'custom-chart';
  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 0
      ? raw.title.trim()
      : 'CUSTOM BEAT';

  if (typeof raw.bpm !== 'number' || !Number.isFinite(raw.bpm) || raw.bpm < 50 || raw.bpm > 240) {
    throw new Error('BPM phải là số trong khoảng 50–240.');
  }
  const bpm = Math.round(raw.bpm * 10) / 10;
  const offsetMs =
    typeof raw.offsetMs === 'number' && Number.isFinite(raw.offsetMs)
      ? Math.round(raw.offsetMs)
      : 0;

  const difficulty: BeatDifficulty =
    raw.difficulty === 'easy' || raw.difficulty === 'normal' || raw.difficulty === 'hard'
      ? raw.difficulty
      : 'normal';

  if (!Array.isArray(raw.lanes) || raw.lanes.length < 3 || raw.lanes.length > 5) {
    throw new Error('Trường "lanes" phải là mảng 3 đến 5 poseId (1–5).');
  }
  const lanes: PoseId[] = [];
  for (const l of raw.lanes) {
    if (typeof l === 'number' && [1, 2, 3, 4, 5].includes(l)) {
      const pid = l as PoseId;
      if (!lanes.includes(pid)) lanes.push(pid);
    }
  }
  if (lanes.length < 3) {
    throw new Error('Cần ít nhất 3 làn pose hợp lệ khác nhau (1–5).');
  }

  if (!Array.isArray(raw.notes) || raw.notes.length === 0) {
    throw new Error('Chart phải có ít nhất 1 nốt trong mảng "notes".');
  }

  const parsedNotes: BeatNote[] = [];
  let removedCount = 0;
  let adjustedCount = 0;
  const warnings: string[] = [];

  for (const n of raw.notes) {
    if (!n || typeof n !== 'object') {
      removedCount += 1;
      continue;
    }
    const obj = n as Record<string, unknown>;
    if (typeof obj.beat !== 'number' || !Number.isFinite(obj.beat)) {
      removedCount += 1;
      continue;
    }
    let pose: PoseId;
    if (typeof obj.pose === 'number' && lanes.includes(obj.pose as PoseId)) {
      pose = obj.pose as PoseId;
    } else {
      pose = lanes[0];
      adjustedCount += 1;
    }
    parsedNotes.push({
      beat: obj.beat,
      pose,
      type: 'tap',
    });
  }

  if (parsedNotes.length === 0) {
    throw new Error('Không tìm thấy nốt hợp lệ nào trong file JSON.');
  }

  parsedNotes.sort((a, b) => a.beat - b.beat);

  const msPerBeat = 60000 / bpm;
  const switchGapMs = BEAT_CONFIG.SWITCH_GAP_MS[difficulty];
  const minGapMs = BEAT_CONFIG.MIN_NOTE_GAP_MS;

  const cleanNotes: BeatNote[] = [];
  let lastBeat = -999;
  let lastPose: PoseId | null = null;

  for (let i = 0; i < parsedNotes.length; i++) {
    const note = { ...parsedNotes[i] };

    // 1. Nốt đầu tiên phải sau >= 4 phách đếm nhịp
    if (note.beat < BEAT_CONFIG.COUNTDOWN_BEATS) {
      note.beat = BEAT_CONFIG.COUNTDOWN_BEATS;
      adjustedCount += 1;
      warnings.push(`Nốt #${i + 1} dời về phách ${BEAT_CONFIG.COUNTDOWN_BEATS} (>= 4 phách đếm).`);
    }

    if (lastPose !== null) {
      const gapMs = (note.beat - lastBeat) * msPerBeat;

      // 2. Mọi nốt cách nhau >= MIN_NOTE_GAP_MS (220ms)
      if (gapMs < minGapMs) {
        removedCount += 1;
        warnings.push(`Loại nốt tại phách ${note.beat.toFixed(2)} vì cách nốt trước < ${minGapMs}ms.`);
        continue;
      }

      // 3. Hai nốt KHÁC pose phải cách nhau >= SWITCH_GAP_MS
      if (note.pose !== lastPose && gapMs < switchGapMs) {
        note.pose = lastPose;
        adjustedCount += 1;
        warnings.push(
          `Đổi pose nốt phách ${note.beat.toFixed(2)} giữ nguyên pose ${lastPose} (khoảng chuyển ${Math.round(gapMs)}ms < ${switchGapMs}ms).`
        );
      }
    }

    cleanNotes.push(note);
    lastBeat = note.beat;
    lastPose = note.pose;
  }

  // Kiểm tra phân bố làn (log cảnh báo nếu thiếu làn hoặc một pose chiếm > 60%)
  const laneCounts = new Map<PoseId, number>();
  for (const l of lanes) laneCounts.set(l, 0);
  for (const n of cleanNotes) {
    laneCounts.set(n.pose, (laneCounts.get(n.pose) ?? 0) + 1);
  }
  for (const [l, count] of laneCounts.entries()) {
    if (count === 0) {
      warnings.push(`Làn pose ${l} chưa xuất hiện nốt nào trong chart.`);
    } else if (cleanNotes.length >= 10 && count / cleanNotes.length > 0.6) {
      warnings.push(`Làn pose ${l} chiếm ${Math.round((count * 100) / cleanNotes.length)}% tổng nốt.`);
    }
  }

  if (warnings.length > 0) {
    console.warn(`[validateChart:${id}] Đã chuẩn hóa chart (${adjustedCount} chỉnh, ${removedCount} bỏ):`, warnings);
  }

  return {
    chart: {
      id,
      title,
      bpm,
      offsetMs,
      difficulty,
      lanes,
      notes: cleanNotes,
    },
    warnings,
    adjustedCount,
    removedCount,
  };
}

/**
 * Sinh chart hoàn chỉnh dựa trên seed cố định cho 3 bài dựng sẵn.
 * Bố cục: intro thưa -> verse -> chorus dồn hơn -> outro.
 */
export function generateChart(
  def: BuiltInSongDef,
  difficultyOverride?: BeatDifficulty
): BeatChart {
  const difficulty = difficultyOverride ?? def.defaultDifficulty;
  const lanes = def.lanesByDifficulty[difficulty] ?? def.lanesByDifficulty[def.defaultDifficulty];
  const rng = createSeededRng(def.seed + (difficulty === 'easy' ? 11 : difficulty === 'normal' ? 23 : 37));

  const bpm = def.bpm;
  const msPerBeat = 60000 / bpm;
  const totalBeats = Math.floor((def.durationSec * 1000) / msPerBeat);
  const switchBeats = Math.ceil((BEAT_CONFIG.SWITCH_GAP_MS[difficulty] / msPerBeat) * 2) / 2;

  const notes: BeatNote[] = [];
  let cursorBeat = BEAT_CONFIG.COUNTDOWN_BEATS; // Bắt đầu từ phách 4
  let laneIdx = 0;

  // Đảm bảo vòng xoay qua tất cả các làn đều đặn
  const pickNextPose = (prev: PoseId | null): PoseId => {
    if (prev === null) return lanes[0];
    const step = 1 + Math.floor(rng() * Math.max(1, lanes.length - 1));
    laneIdx = (laneIdx + step) % lanes.length;
    if (lanes[laneIdx] === prev) {
      laneIdx = (laneIdx + 1) % lanes.length;
    }
    return lanes[laneIdx];
  };

  let currentPose: PoseId = lanes[0];
  let safety = 0;

  while (cursorBeat <= totalBeats - 4 && safety < 500) {
    safety += 1;
    const progress = cursorBeat / Math.max(1, totalBeats);

    // Xác định đoạn bài: intro (<0.18), verse (0.18..0.48), chorus (0.48..0.82), outro (>=0.82)
    const section =
      progress < 0.18
        ? 'intro'
        : progress < 0.48
          ? 'verse'
          : progress < 0.82
            ? 'chorus'
            : 'outro';

    let burstCount = 1;
    let intraStepBeats = 1;

    if (difficulty === 'easy') {
      // Easy: chủ yếu nốt trên phách, thỉnh thoảng lặp 2 nhịp ở chorus
      burstCount = section === 'chorus' && rng() < 0.45 ? 2 : 1;
      intraStepBeats = 1;
    } else if (difficulty === 'normal') {
      // Normal: thêm nửa phách cùng pose ở verse/chorus
      if (section === 'intro' || section === 'outro') {
        burstCount = rng() < 0.35 ? 2 : 1;
        intraStepBeats = 1;
      } else if (section === 'verse') {
        burstCount = rng() < 0.6 ? 2 : 1;
        intraStepBeats = rng() < 0.4 ? 0.5 : 1;
      } else {
        burstCount = rng() < 0.7 ? 3 : 2;
        intraStepBeats = 0.5;
      }
    } else {
      // Hard: chuỗi dồn cùng pose rồi đổi pose
      if (section === 'intro' || section === 'outro') {
        burstCount = 2;
        intraStepBeats = 0.5;
      } else if (section === 'verse') {
        burstCount = rng() < 0.65 ? 3 : 2;
        intraStepBeats = 0.5;
      } else {
        burstCount = rng() < 0.6 ? 4 : 3;
        intraStepBeats = 0.5;
      }
    }

    // Đảm bảo khoảng giữa 2 nốt cùng pose >= MIN_NOTE_GAP_MS (220ms)
    if (intraStepBeats * msPerBeat < BEAT_CONFIG.MIN_NOTE_GAP_MS) {
      intraStepBeats = 1;
    }

    for (let k = 0; k < burstCount; k++) {
      if (cursorBeat > totalBeats - 4) break;
      notes.push({
        beat: Math.round(cursorBeat * 100) / 100,
        pose: currentPose,
        type: 'tap',
      });
      if (k < burstCount - 1) {
        cursorBeat += intraStepBeats;
      }
    }

    // Chuyển sang pose tiếp theo với khoảng nghỉ >= SWITCH_GAP_MS (làm tròn lên bội 0.5 phách)
    const extraPause =
      section === 'intro' || section === 'outro'
        ? difficulty === 'easy'
          ? 2
          : 1
        : rng() < 0.35
          ? 0.5
          : 0;
    cursorBeat += Math.max(switchBeats, difficulty === 'easy' ? 2 : 1.5) + extraPause;
    currentPose = pickNextPose(currentPose);
  }

  return validateChart({
    id: def.id,
    title: def.title,
    bpm: def.bpm,
    offsetMs: 0,
    difficulty,
    lanes,
    notes,
  }).chart;
}
