import * as mpVision from '@mediapipe/tasks-vision';
import { BEAT_CONFIG, PERF_CONFIG, POSE_CONFIG } from '../config';
import type {
  BenchmarkReport,
  DatasetCounts,
  DatasetLoadResult,
  EvaluateMode,
  PerfPriority,
  PoseEngineSnapshot,
  PoseEvalMap,
  PoseId,
  PoseMode,
  PoseSettings,
  StaticImageEvalResult,
  StaticPoseBreakdown,
} from '../types';
import {
  captureDownscaledBitmap,
  detectInPoseWorker,
  initPoseWorker,
  isPoseWorkerReady,
} from './poseWorkerBridge';

export const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
export const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
export const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';

// Lọc log INFO/WARNING vô hại từ TFLite XNNPACK đẩy ra console.error trong môi trường dev
let logFilterInstalled = false;
function installMediaPipeLogFilter(): void {
  if (logFilterInstalled || typeof console === 'undefined') return;
  logFilterInstalled = true;
  try {
    const origError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      const first = typeof args[0] === 'string' ? args[0] : '';
      if (
        /Created TensorFlow Lite XNNPACK delegate|^\s*(INFO|WARNING):\s*(Created TensorFlow Lite|Feedback manager|All log messages before absl|GL version|Graph successfully)/i.test(
          first
        )
      ) {
        console.debug(...args);
        return;
      }
      origError(...args);
    };
  } catch {
    // Ignore if console.error is non-configurable
  }
}
installMediaPipeLogFilter();

interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

type FaceResultLike = mpVision.FaceLandmarkerResult | null;
type HandResultLike = mpVision.HandLandmarkerResult | null;

// =====================================================================
// ===================== CHỈNH HỆ SỐ Ở ĐÂY =============================
// =====================================================================
export const C: {
  THRESHOLD: number;
  CLASS_THR_OFFSET: Record<string, number>;
  SMOOTH_MIN: number;
  SMOOTH_MAX: number;
  HYST: number;
  KNN_K: number;
  HOLD: Record<number, number>;
  RELEASE: number;
  UI_EVERY_MS: number;
  SURPRISE_BROW_INNER: [number, number];
  SURPRISE_EYE_WIDE: [number, number];
  SURPRISE_JAW_OPEN: [number, number];
  EYES_CLOSED: [number, number];
  FROWN: [number, number];
  SILENT_JAW_OPEN: [number, number];
  SMILE: [number, number];
  TEETH_UPPERUP: [number, number];
  TEETH_LOWERDOWN: [number, number];
  TEETH_JAW: [number, number];
  TEETH_GAP: [number, number];
  FINGER_STRAIGHT: [number, number];
  FINGER_FOLD: [number, number];
  FOLD_DIST: [number, number];
  THUMB_RATIO: [number, number];
  HAND_UP_COS: [number, number];
  PHONE_SPREAD: [number, number];
  FINGER_TO_MOUTH: [number, number];
  PRAYER_DISTANCE: [number, number];
  PRAYER_MIDLINE: [number, number];
  PRAYER_BELOW_CHIN: [number, number];
  ONE_HAND_PRAYER_FACTOR: number;
  ONE_HAND_FIST_FACTOR: number;
  MIN_DETECT_CONF: number;
  MIN_TRACK_CONF: number;
} = {
  THRESHOLD: POSE_CONFIG.THRESHOLD, // ngưỡng "x%" cho cả mặt lẫn tay
  CLASS_THR_OFFSET: { frown: -0.10 }, // class nào có tên ở đây thì ngưỡng = ngưỡng chung + số này
  SMOOTH_MIN: 0.35, // làm mượt thích ứng: khi điểm đứng yên/rung nhẹ -> lọc mạnh (nhỏ = mượt hơn)
  SMOOTH_MAX: 0.85, // khi điểm đổi nhanh thật (đổi động tác) -> gần như không lọc, phản hồi tức thì
  HYST: 0.10, // pose đang bật thì chỉ tắt khi điểm tụt dưới (ngưỡng - HYST): chống nhấp nháy quanh ngưỡng
  KNN_K: POSE_CONFIG.KNN_K,

  // Số frame liên tiếp phải đúng thì mới công nhận từng pose
  HOLD: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 }, // số frame liên tiếp để BẬT pose (giảm = nhạy hơn, tăng = ít nhấp nháy)
  RELEASE: 3, // pose chỉ TẮT khi mất liên tiếp ngần này frame (chống nhấp nháy mà không thêm trễ khi bật)
  UI_EVERY_MS: 100, // bảng thông số chỉ cập nhật mỗi ngần này ms (cập nhật DOM mỗi frame rất tốn)

  // ---- Biểu cảm (blendshape): [lo, hi]. <=lo -> 0 điểm, >=hi -> 1 điểm.
  // Không nhận ra -> hạ hi. Nhận nhầm -> tăng lo.
  SURPRISE_BROW_INNER: [0.10, 0.30],
  SURPRISE_EYE_WIDE: [0.02, 0.15],
  SURPRISE_JAW_OPEN: [0.15, 0.30],
  EYES_CLOSED: [0.40, 0.70],
  FROWN: [0.04, 0.08],
  //KNIT_GAP_DROP:       [0.04, 0.12],   // khoảng cách 2 đầu lông mày co lại bao nhiêu % so với bình thường
  SILENT_JAW_OPEN: [0.05, 0.15],

  // ---- Pose 3: cười thấy răng ----
  SMILE: [0.30, 0.60], // mouthSmileLeft/Right: mức cười
  TEETH_UPPERUP: [0.10, 0.35], // mouthUpperUp: môi trên nhếch lên (lộ răng trên)
  TEETH_LOWERDOWN: [0.10, 0.35], // mouthLowerDown: môi dưới hạ xuống (lộ răng dưới)
  TEETH_JAW: [0.08, 0.25], // jawOpen: hé miệng
  TEETH_GAP: [0.04, 0.15], // khe hở môi trong / bề rộng miệng (đo bằng landmark)

  // ---- Tay: góc gập ngón (tính trên toạ độ 3D thật của bàn tay) ----
  FINGER_STRAIGHT: [0.25, 0.75], // điểm "duỗi": càng thẳng càng cao (dễ hơn trước)
  FINGER_FOLD: [0.90, 0.50], // điểm "gập": gập hờ cũng được tính (xa, gần)
  FOLD_DIST: [0.85, 0.55], // tip→gốc ngón / chiều dài ngón: ≤0.55 = cuộn, ≥0.85 = thẳng
  THUMB_RATIO: [0.70, 1.20],
  HAND_UP_COS: [0.30, 0.70],
  PHONE_SPREAD: [0.6, 1.2], // Pose 3: ngón cái - ngón út xòe ra

  FINGER_TO_MOUTH: [0.90, 0.45], // Pose 2: khoảng cách ngón trỏ-miệng / bề rộng mặt (xa, gần)

  PRAYER_DISTANCE: [1.80, 0.80], // Pose 4 (2 tay)
  PRAYER_MIDLINE: [0.80, 0.40], // Pose 4 (1 tay)
  PRAYER_BELOW_CHIN: [0.00, 0.30], // Pose 4 (1 tay)
  ONE_HAND_PRAYER_FACTOR: 0.95,

  ONE_HAND_FIST_FACTOR: 0.6, // Pose 5 chỉ thấy 1 nắm đấm

  MIN_DETECT_CONF: 0.5,
  MIN_TRACK_CONF: 0.5,
};

// =====================================================================
// ===================== ĐỊNH NGHĨA 5 POSE =============================
// =====================================================================
export const PD: Record<PoseId, { name: string; face: string; hand: string | null }> = {
  1: { name: 'Ngạc nhiên', face: 'surprise', hand: null }, // chỉ cần biểu cảm, không cần tay
  2: { name: 'Im lặng + 1 ngón tay lên miệng', face: 'silent', hand: 'finger_mouth' },
  3: { name: 'Cười thấy răng + tay alo', face: 'smile_teeth', hand: 'phone_hand' },
  4: { name: 'Chắp tay + nhắm 2 mắt', face: 'eyes_closed', hand: 'prayer' },
  5: { name: 'Nhíu mày + nắm đấm (ready)', face: 'frown', hand: 'fight_fists' },
};
export const BG = { name: 'Nền', face: 'neutral', hand: 'none' }; // lớp phụ giúp KNN biết "không phải pose nào"
export const FACE_KEYS = ['surprise', 'silent', 'smile_teeth', 'eyes_closed', 'frown'] as const;
export const HAND_KEYS = ['finger_mouth', 'phone_hand', 'prayer', 'fight_fists'] as const;

// ----------------------------- tiện ích ------------------------------
let ASPECT = 4 / 3; // width/height của ảnh/video, để đo khoảng cách không bị méo
const clip01 = (x: number) => Math.min(1, Math.max(0, x));
const norm = (x: number, [lo, hi]: [number, number]) => clip01((x - lo) / (hi - lo)); // chạy được cả khi lo > hi
const mean = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
const dist = (a: LandmarkPoint, b: LandmarkPoint) =>
  Math.hypot((a.x - b.x) * ASPECT, a.y - b.y); // 2D theo ảnh
const dist3 = (a: LandmarkPoint, b: LandmarkPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)); // 3D
const FW = (face: LandmarkPoint[]) => dist(face[234], face[454]) + 1e-6; // bề rộng mặt
const meanPoint = (lm: LandmarkPoint[]) => {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < lm.length; i++) {
    sx += lm[i].x;
    sy += lm[i].y;
  }
  const n = lm.length || 1;
  return { x: sx / n, y: sy / n };
};

// ----------------------------- BIỂU CẢM ------------------------------
const EMPTY_BL: Record<string, number> = {};

// Công thức gốc faceScores + hỗ trợ tính 1 khoá đơn lẻ trong chế độ TARGET_ONLY (thay đổi c)
function singleFaceScore(key: string, bl: Record<string, number>, face: LandmarkPoint[]): number {
  const g = (k: string) => bl[k] ?? 0;
  if (key === 'surprise') {
    const eyeWide = (g('eyeWideLeft') + g('eyeWideRight')) / 2;
    return (
      0.45 * norm(g('browInnerUp'), C.SURPRISE_BROW_INNER) +
      0.45 * norm(g('jawOpen'), C.SURPRISE_JAW_OPEN) +
      0.10 * norm(eyeWide, C.SURPRISE_EYE_WIDE)
    );
  }
  if (key === 'silent') {
    const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
    const smileScore = norm(smile, C.SMILE);
    return Math.min(1 - norm(g('jawOpen'), C.SILENT_JAW_OPEN), 1 - smileScore);
  }
  if (key === 'smile_teeth') {
    const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
    const upperUp = (g('mouthUpperUpLeft') + g('mouthUpperUpRight')) / 2;
    const lowerDown = (g('mouthLowerDownLeft') + g('mouthLowerDownRight')) / 2;
    const gap = face ? dist(face[13], face[14]) / (dist(face[61], face[291]) + 1e-6) : 0;
    const smileScore = norm(smile, C.SMILE);
    const teeth = Math.max(
      norm(upperUp, C.TEETH_UPPERUP),
      norm(lowerDown, C.TEETH_LOWERDOWN),
      norm(g('jawOpen'), C.TEETH_JAW),
      norm(gap, C.TEETH_GAP)
    );
    return Math.min(smileScore, teeth);
  }
  if (key === 'eyes_closed') {
    const eyesClosedMin = Math.min(g('eyeBlinkLeft'), g('eyeBlinkRight'));
    return norm(eyesClosedMin, C.EYES_CLOSED);
  }
  if (key === 'frown') {
    const browDown = (g('browDownLeft') + g('browDownRight')) / 2;
    return norm(browDown, C.FROWN);
  }
  return 0;
}

function faceScores(
  bl: Record<string, number>,
  face: LandmarkPoint[] | null,
  out?: Record<string, number>
): Record<string, number> {
  const target = out ?? {};
  const g = (k: string) => bl[k] ?? 0;
  const eyeWide = (g('eyeWideLeft') + g('eyeWideRight')) / 2;
  const browDown = (g('browDownLeft') + g('browDownRight')) / 2;
  const eyesClosedMin = Math.min(g('eyeBlinkLeft'), g('eyeBlinkRight')); // cả 2 mắt phải nhắm
  const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
  const upperUp = (g('mouthUpperUpLeft') + g('mouthUpperUpRight')) / 2;
  const lowerDown = (g('mouthLowerDownLeft') + g('mouthLowerDownRight')) / 2;
  const gap = face ? dist(face[13], face[14]) / (dist(face[61], face[291]) + 1e-6) : 0;

  const smileScore = norm(smile, C.SMILE);
  // lộ răng: môi trên nhếch / môi dưới hạ / hé miệng / có khe hở giữa 2 môi (lấy cái cao nhất)
  const teeth = Math.max(
    norm(upperUp, C.TEETH_UPPERUP),
    norm(lowerDown, C.TEETH_LOWERDOWN),
    norm(g('jawOpen'), C.TEETH_JAW),
    norm(gap, C.TEETH_GAP)
  );
  target.surprise =
    0.45 * norm(g('browInnerUp'), C.SURPRISE_BROW_INNER) +
    0.45 * norm(g('jawOpen'), C.SURPRISE_JAW_OPEN) +
    0.10 * norm(eyeWide, C.SURPRISE_EYE_WIDE);
  target.silent = Math.min(1 - norm(g('jawOpen'), C.SILENT_JAW_OPEN), 1 - smileScore);
  target.smile_teeth = Math.min(smileScore, teeth);
  target.eyes_closed = norm(eyesClosedMin, C.EYES_CLOSED);
  target.frown = norm(browDown, C.FROWN);
  return target;
}

// ------------------------------ TAY ----------------------------------
// wrist=0 | thumb 1-4 | index 5-8 | middle 9-12 | ring 13-16 | pinky 17-20
const FINGERS = {
  index: [8, 5],
  middle: [12, 9],
  ring: [16, 13],
  pinky: [20, 17],
} as const; // [tip, mcp]
const FINGER_LIST: readonly FingerName[] = ['index', 'middle', 'ring', 'pinky'];
type FingerName = keyof typeof FINGERS;

const vsub = (a: LandmarkPoint, b: LandmarkPoint) => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: (a.z || 0) - (b.z || 0),
});
const vcos = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  (a.x * b.x + a.y * b.y + a.z * b.z) /
  (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z) + 1e-9);

// Độ duỗi thẳng của ngón (0 = gập, 1 = thẳng) theo góc ở khớp PIP và DIP, dùng toạ độ 3D
// -> không bị sai khi bàn tay hướng thẳng vào camera hoặc là tay trái/phải.
function fingerRaw(w: LandmarkPoint[], name: FingerName) {
  const [tip, mcp] = FINGERS[name];
  const pip = mcp + 1,
    dip = mcp + 2;
  const c1 = vcos(vsub(w[pip], w[mcp]), vsub(w[dip], w[pip]));
  const c2 = vcos(vsub(w[dip], w[pip]), vsub(w[tip], w[dip]));
  return 0.7 * c1 + 0.3 * c2;
} // thay từ fingerStraight
function fingerCurl(w: LandmarkPoint[], name: FingerName) {
  const [tip, mcp] = FINGERS[name];
  const pip = mcp + 1,
    dip = mcp + 2;
  const len =
    dist3(w[pip], w[mcp]) + dist3(w[dip], w[pip]) + dist3(w[tip], w[dip]) + 1e-6;
  return dist3(w[tip], w[mcp]) / len;
}

const emaState: Record<string, { v: number; t: number }> = {};
const adaptA = (d: number) =>
  C.SMOOTH_MIN + (C.SMOOTH_MAX - C.SMOOTH_MIN) * clip01(Math.abs(d) / 0.3); // đổi càng nhanh -> alpha càng lớn

// [THAY ĐỔI (b)]: Quy đổi hệ số làm mượt thích ứng theo thời gian thực dt so với 33.3ms (30Hz):
// alpha_eff = 1 - (1 - adaptA(d))^(dt / 33.3). Ở 30Hz (dt=33.3ms) kết quả trùng khớp bản gốc.
function timeScaledAlpha(baseAlpha: number, dtMs: number): number {
  if (dtMs <= 0) return baseAlpha;
  if (Math.abs(dtMs - 33.3) < 0.2) return baseAlpha;
  return clip01(1 - Math.pow(1 - clip01(baseAlpha), dtMs / 33.3));
}

function smoothVal(key: string, v: number) {
  const now = performance.now(),
    s = emaState[key];
  let out = v;
  if (s && now - s.t < 300) {
    const dtMs = now - s.t;
    const alphaEff = timeScaledAlpha(adaptA(v - s.v), dtMs);
    out = s.v + alphaEff * (v - s.v); // mất tay > 0.3s thì reset
  }
  emaState[key] = { v: out, t: now };
  return out;
}

function thumbExt(w: LandmarkPoint[]) {
  return norm(dist3(w[4], w[17]) / (dist3(w[5], w[17]) + 1e-6), C.THUMB_RATIO);
}
function handUp(lm: LandmarkPoint[]) {
  const vx = (lm[9].x - lm[0].x) * ASPECT,
    vy = lm[9].y - lm[0].y;
  return norm(-vy / (Math.hypot(vx, vy) + 1e-6), C.HAND_UP_COS);
}
const handSize = (lm: LandmarkPoint[]) => dist(lm[0], lm[9]) + 1e-6;

interface HandInfo {
  lm: LandmarkPoint[];
  w: LandmarkPoint[];
  label: string;
  ext: Record<FingerName, number>;
  fold: Record<FingerName, number>;
  thumb: number;
  center: { x: number; y: number };
  up: number;
}

interface ExtractedFrame {
  face: LandmarkPoint[] | null;
  bl: Record<string, number>;
  blVec: number[] | null;
  infos: HandInfo[];
}

// ------------- Gom toàn bộ dữ liệu 1 khung hình vào 1 object -------------
function extract(
  fr: FaceResultLike,
  hr: HandResultLike,
  smooth = true,
  needBlVec = false
): ExtractedFrame {
  const face = (fr?.faceLandmarks?.[0] as LandmarkPoint[] | undefined) ?? null;
  const cats = (fr?.faceBlendshapes?.[0]?.categories as BlendshapeCategory[] | undefined) ?? null;
  const bl: Record<string, number> = {};
  let blVec: number[] | null = null;
  if (cats) {
    if (needBlVec) {
      blVec = new Array<number>(cats.length);
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        blVec[i] = c.score;
        bl[c.categoryName] = c.score;
      }
    } else {
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        bl[c.categoryName] = c.score;
      }
    }
  }

  const hands = (hr?.landmarks as LandmarkPoint[][] | undefined) ?? [];
  const worlds = (hr?.worldLandmarks as LandmarkPoint[][] | undefined) ?? [];
  const hd = hr?.handedness ?? hr?.handednesses ?? [];
  const infos: HandInfo[] = hands.map((lm, i) => {
    const w =
      worlds[i] ??
      lm.map((p) => ({ x: p.x * ASPECT, y: p.y, z: (p.z || 0) * ASPECT }));
    const lab = hd[i]?.[0]?.categoryName ?? 'Right';
    const ext = {} as Record<FingerName, number>;
    const fold = {} as Record<FingerName, number>;
    for (let fi = 0; fi < FINGER_LIST.length; fi++) {
      const n = FINGER_LIST[fi];
      let rawA = fingerRaw(w, n),
        rawD = fingerCurl(w, n);
      if (smooth) {
        rawA = smoothVal(lab + n + 'a', rawA);
        rawD = smoothVal(lab + n + 'd', rawD);
      }
      ext[n] = norm(rawA, C.FINGER_STRAIGHT);
      fold[n] = Math.max(norm(rawA, C.FINGER_FOLD), norm(rawD, C.FOLD_DIST));
    }
    return {
      lm,
      w,
      label: lab,
      ext,
      fold,
      thumb: thumbExt(w),
      center: meanPoint(lm),
      up: handUp(lm),
    };
  });
  infos.sort((a, b) => a.center.x - b.center.x); // tay bên trái ảnh trước
  return { face, bl, blVec, infos };
}

// ------------------------- ĐIỂM THEO LUẬT (RULE) -------------------------
const meanExt = (ext: Record<FingerName, number>) =>
  (ext.index + ext.middle + ext.ring + ext.pinky) * 0.25;
const meanFold = (fold: Record<FingerName, number>) =>
  (fold.index + fold.middle + fold.ring + fold.pinky) * 0.25;

// Tính riêng 1 khóa tay cho chế độ TARGET_ONLY (thay đổi c) — công thức giữ nguyên bản gốc
function singleHandScore(key: string, ex: ExtractedFrame): number {
  const { face, infos } = ex;
  if (!infos.length) return 0;
  const faceW = face ? FW(face) : 1;

  if (key === 'finger_mouth') {
    if (!face) return 0;
    const mouthIdx = [13, 14, 0, 17, 61, 291];
    let best = 0;
    for (let hi = 0; hi < infos.length; hi++) {
      const { lm, ext, fold } = infos[hi];
      let dmin = 1e9;
      for (const fi of [8, 7, 6]) {
        for (const mi of mouthIdx) {
          dmin = Math.min(dmin, dist(lm[fi], face[mi]));
        }
      }
      const near = norm(dmin / faceW, C.FINGER_TO_MOUTH);
      const shape = Math.min(ext.index, (fold.middle + fold.ring + fold.pinky) / 3);
      best = Math.max(best, Math.min(shape, near));
    }
    return best;
  }

  if (key === 'phone_hand') {
    let best = 0;
    for (let hi = 0; hi < infos.length; hi++) {
      const { w, ext, fold, thumb } = infos[hi];
      const spread = norm(
        dist3(w[4], w[20]) / (dist3(w[5], w[17]) + 1e-6),
        C.PHONE_SPREAD
      );
      const open2 = (thumb + spread) * 0.5;
      const fold3 = (fold.index + fold.middle + fold.ring) / 3;
      best = Math.max(best, Math.min(ext.pinky, 1 - fold.pinky, open2, fold3));
    }
    return best;
  }

  if (key === 'fight_fists') {
    let top1 = 0;
    let top2 = 0;
    for (let hi = 0; hi < infos.length; hi++) {
      const f = meanFold(infos[hi].fold);
      if (f > top1) {
        top2 = top1;
        top1 = f;
      } else if (f > top2) {
        top2 = f;
      }
    }
    return infos.length >= 2 ? top2 : top1 * C.ONE_HAND_FIST_FACTOR;
  }

  if (key === 'prayer') {
    let two = 0,
      one = 0;
    if (infos.length >= 2) {
      const a = infos[0],
        b = infos[infos.length - 1];
      const d =
        dist(a.center, b.center) / ((handSize(a.lm) + handSize(b.lm)) / 2);
      two = Math.min(
        meanExt(a.ext),
        meanExt(b.ext),
        Math.min(a.up, b.up),
        norm(d, C.PRAYER_DISTANCE)
      );
    }
    if (face) {
      const midX = (face[234].x + face[454].x) / 2;
      for (let hi = 0; hi < infos.length; hi++) {
        const h = infos[hi];
        const onAxis = norm(
          (Math.abs(h.center.x - midX) * ASPECT) / faceW,
          C.PRAYER_MIDLINE
        );
        const below = norm(
          (h.center.y - face[152].y) / faceW,
          C.PRAYER_BELOW_CHIN
        );
        one = Math.max(
          one,
          C.ONE_HAND_PRAYER_FACTOR *
            Math.min(meanExt(h.ext), h.up, onAxis, below)
        );
      }
    }
    return Math.max(two, one);
  }

  return 0;
}

function handScores(ex: ExtractedFrame, out?: Record<string, number>): Record<string, number> {
  const { face, infos } = ex;
  const s = out ?? { finger_mouth: 0, phone_hand: 0, prayer: 0, fight_fists: 0 };
  s.finger_mouth = 0;
  s.phone_hand = 0;
  s.prayer = 0;
  s.fight_fists = 0;
  if (!infos.length) return s;
  const faceW = face ? FW(face) : 1;
  const mouthIdx = [13, 14, 0, 17, 61, 291]; // môi trong, môi ngoài, 2 khoé miệng

  for (let hi = 0; hi < infos.length; hi++) {
    const h = infos[hi];
    const { lm, w, ext, fold, thumb } = h;

    // Pose 2: ngón trỏ duỗi, 3 ngón còn lại gập, ngón trỏ (đầu/đốt giữa/đốt gốc) sát vùng miệng
    if (face) {
      let dmin = 1e9;
      for (const fi of [8, 7, 6])
        for (const mi of mouthIdx) dmin = Math.min(dmin, dist(lm[fi], face[mi]));
      const near = norm(dmin / faceW, C.FINGER_TO_MOUTH);
      const shape = Math.min(ext.index, (fold.middle + fold.ring + fold.pinky) / 3);
      s.finger_mouth = Math.max(s.finger_mouth, Math.min(shape, near));
    }

    // Pose 3: tay alo = ngón cái + ngón út duỗi và xòe, 3 ngón giữa gập
    const spread = norm(
      dist3(w[4], w[20]) / (dist3(w[5], w[17]) + 1e-6),
      C.PHONE_SPREAD
    );
    const open2 = (thumb + spread) * 0.5;
    const fold3 = (fold.index + fold.middle + fold.ring) / 3;
    s.phone_hand = Math.max(
      s.phone_hand,
      Math.min(ext.pinky, 1 - fold.pinky, open2, fold3)
    );
  }

  // Pose 5: 2 nắm đấm
  let top1 = 0,
    top2 = 0;
  for (let hi = 0; hi < infos.length; hi++) {
    const f = meanFold(infos[hi].fold);
    if (f > top1) {
      top2 = top1;
      top1 = f;
    } else if (f > top2) {
      top2 = f;
    }
  }
  s.fight_fists = infos.length >= 2 ? top2 : top1 * C.ONE_HAND_FIST_FACTOR;

  // Pose 4: chắp tay (2 tay sát nhau, hoặc chỉ thấy 1 tay vì 2 tay chồng lên nhau)
  let two = 0,
    one = 0;
  if (infos.length >= 2) {
    const a = infos[0],
      b = infos[infos.length - 1];
    const d =
      dist(a.center, b.center) / ((handSize(a.lm) + handSize(b.lm)) / 2);
    two = Math.min(
      meanExt(a.ext),
      meanExt(b.ext),
      Math.min(a.up, b.up),
      norm(d, C.PRAYER_DISTANCE)
    );
  }
  if (face) {
    const midX = (face[234].x + face[454].x) / 2;
    for (let hi = 0; hi < infos.length; hi++) {
      const h = infos[hi];
      const onAxis = norm(
        (Math.abs(h.center.x - midX) * ASPECT) / faceW,
        C.PRAYER_MIDLINE
      );
      const below = norm(
        (h.center.y - face[152].y) / faceW,
        C.PRAYER_BELOW_CHIN
      );
      one = Math.max(
        one,
        C.ONE_HAND_PRAYER_FACTOR *
          Math.min(meanExt(h.ext), h.up, onAxis, below)
      );
    }
  }
  s.prayer = Math.max(two, one);
  return s;
}

// ------------------------ VECTOR ĐẶC TRƯNG CHO KNN ------------------------
// Mặt: 52 điểm blendshape.
// Tay: 2 "slot" tay (trái ảnh / phải ảnh), mỗi slot = [có tay, 60 số hình dạng, 5 số vị trí so với mặt]
//      Tay trái được lật gương để giống tay phải.
const HAND_SLOT = 1 + 60 + 5;
export const HAND_DIM = 2 * HAND_SLOT;
export const FACE_DIM = 52;

function handSlotVec(h: HandInfo, face: LandmarkPoint[] | null) {
  const w = h.w,
    o = w[0];
  const sc = dist3(w[9], o) + 1e-6;
  const flip = h.label === 'Left' ? -1 : 1;
  const v = [1];
  for (let i = 1; i < 21; i++)
    v.push(
      (flip * (w[i].x - o.x)) / sc,
      (w[i].y - o.y) / sc,
      ((w[i].z ?? 0) - (o.z ?? 0)) / sc
    );
  if (face) {
    const faceW = FW(face),
      nose = face[1];
    let dMouth = 1e9,
      dHead = 1e9;
    for (const p of h.lm) {
      for (const mi of [13, 14, 0, 17]) dMouth = Math.min(dMouth, dist(p, face[mi]));
      for (const r of [face[234], face[454], face[10]])
        dHead = Math.min(dHead, dist(p, r));
    }
    v.push(
      ((h.center.x - nose.x) * ASPECT) / faceW,
      (h.center.y - nose.y) / faceW,
      dMouth / faceW,
      dHead / faceW,
      h.up
    );
  } else v.push(0, 0, 0, 0, 0);
  return v;
}
function handVec(ex: ExtractedFrame) {
  const { infos, face } = ex;
  const v: number[] = [];
  const slots =
    infos.length >= 2 ? [infos[0], infos[infos.length - 1]] : [infos[0]];
  for (let i = 0; i < 2; i++) {
    if (slots[i]) v.push(...handSlotVec(slots[i], face));
    else {
      for (let z = 0; z < HAND_SLOT; z++) v.push(0);
    }
  }
  return v;
}

// ------------------------------- KNN ---------------------------------
const dataset: {
  face: Record<string, number[][]>;
  hand: Record<string, number[][]>;
} = { face: {}, hand: {} }; // nhãn -> mảng vector

function knnScores(
  vec: number[],
  ds: Record<string, number[][]>,
  k: number,
  exclude: number[] | null = null
) {
  const best: Array<[number, string]> = []; // [d2, label] tăng dần, tối đa k phần tử
  let total = 0;
  for (const l in ds)
    for (const s of ds[l]) {
      if (s === exclude || s.length !== vec.length) continue;
      total++;
      let d = 0,
        skip = false;
      for (let i = 0; i < vec.length; i++) {
        const t = vec[i] - s[i];
        d += t * t;
        if (best.length === k && d >= best[k - 1][0]) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      let j = best.length;
      while (j > 0 && best[j - 1][0] > d) j--;
      best.splice(j, 0, [d, l]);
      if (best.length > k) best.pop();
    }
  if (total < k) return null;
  const sc: Record<string, number> = {};
  let sum = 0;
  for (const [d, l] of best) {
    const wgt = 1 / (Math.sqrt(d) + 0.05);
    sc[l] = (sc[l] || 0) + wgt;
    sum += wgt;
  }
  for (const l in sc) sc[l] /= sum;
  return { scores: sc, nearest: Math.sqrt(best[0][0]) };
}

// [THAY ĐỔI (a)]: Tránh Object.entries().sort() cấp phát mảng tạm trong vòng nóng
function topOf(sc: Record<string, number>): [string, number] {
  let bestK = '';
  let bestV = -1;
  for (const k in sc) {
    const val = sc[k];
    if (val > bestV) {
      bestV = val;
      bestK = k;
    }
  }
  return [bestK, bestV];
}

// ------------------------- QUYẾT ĐỊNH POSE ----------------------------
// [THAY ĐỔI (a) + (b)]: makeSmoother trả về cùng một object v (zero-allocation)
// và hỗ trợ dtMs để làm mượt thích ứng không phụ thuộc Hz.
function makeSmoother() {
  const v: Record<string, number> = {};
  return (d: Record<string, number>, dtMs = 33.3): Record<string, number> => {
    for (const k in d) {
      if (k in v) {
        const a = timeScaledAlpha(adaptA(d[k] - v[k]), dtMs);
        v[k] = v[k] + a * (d[k] - v[k]);
      } else {
        v[k] = d[k];
      }
    }
    return v;
  };
}

function combine(
  rule: Record<string, number>,
  knn: { scores: Record<string, number>; nearest: number } | null,
  keys: readonly string[],
  mode: PoseMode,
  out?: Record<string, number>
): Record<string, number> {
  const target = out ?? {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const r = rule[k] ?? 0;
    const n = knn ? knn.scores[k] || 0 : null;
    if (mode === 'rule' || (mode === 'hybrid' && n === null)) target[k] = r;
    else if (mode === 'knn') target[k] = n ?? 0;
    else target[k] = (r + (n ?? 0)) / 2;
  }
  return target;
}

export const thrOf = (k: string) =>
  Math.max(0.2, C.THRESHOLD + (C.CLASS_THR_OFFSET[k] ?? 0));

function decidePose(
  fs: Record<string, number>,
  hs: Record<string, number>,
  cur: PoseId | null = null
): [PoseId | null, number] {
  let best: PoseId | null = null,
    bestShown = 0,
    bestRank = 0;
  for (const pidStr in PD) {
    const pid = Number(pidStr) as PoseId;
    const { face: fk, hand: hk } = PD[pid];
    const f = fs[fk] ?? 0,
      h = hk ? (hs[hk] ?? 0) : 1; // pose không có tay (Pose 1) chỉ xét biểu cảm
    const hy = pid === cur ? C.HYST : 0; // pose đang bật được 'nới' ngưỡng xuống
    if (f >= thrOf(fk) - hy && (!hk || h >= thrOf(hk) - hy)) {
      const shown = hk ? Math.sqrt(f * h) : f; // điểm hiển thị: pose chỉ-mặt thì chính là điểm biểu cảm
      const rank = hk ? shown : shown * 0.85; // điểm xếp hạng: khi cùng đạt ngưỡng thì ưu tiên pose có tay
      if (rank > bestRank) {
        best = pid;
        bestShown = shown;
        bestRank = rank;
      }
    }
  }
  return [best, bestShown];
}

// -------------------------- LƯU / NẠP JSON ----------------------------
export const LEGACY_MAP: Record<string, string> = {
  binh_thuong: 'neutral',
  cuoi: 'smile_teeth',
  ngac_nhien: 'surprise',
}; // file cũ của index.html

function mergeInto(
  target: Record<string, number[][]>,
  incoming: Record<string, unknown>,
  dim: number,
  skipped: { n: number }
) {
  let n = 0;
  for (const l in incoming) {
    const list = incoming[l];
    if (!Array.isArray(list)) continue;
    for (const v of list) {
      if (Array.isArray(v) && v.length === dim) {
        (target[l] ??= []).push(v as number[]);
        n++;
      } else skipped.n++;
    }
  }
  return n;
}

function applyConfig(cfg: Record<string, unknown>) {
  const cObj = C as Record<string, unknown>;
  for (const k in cObj) {
    if (k in cfg && typeof cfg[k] === typeof cObj[k]) {
      cObj[k] = cfg[k];
    }
  }
}

// ------------------------- ENGINE STATE & API -------------------------
const ZERO_FACE: Record<string, number> = {
  surprise: 0,
  silent: 0,
  smile_teeth: 0,
  eyes_closed: 0,
  frown: 0,
};

type VisionModule = typeof mpVision;

let visionMod: VisionModule | null = null;
let fileset: Awaited<ReturnType<typeof mpVision.FilesetResolver.forVisionTasks>> | null = null;
let faceLM: mpVision.FaceLandmarker | null = null;
let handLM: mpVision.HandLandmarker | null = null;

let usingWorker = false;
let workerFallbackReason: string | null = null;
let workerSelfTestMs: number | null = null;
let downscaleCanvas: HTMLCanvasElement | null = null;

let delegateUsed: 'GPU' | 'CPU' = 'GPU';
let gpuFallbackTriggered = false;
let hasLoadedModels = false;
let hasAttemptedDefaultDataset = false;
let datasetLoaded = false;

let currentMode: PoseMode = POSE_CONFIG.MODE;
let priorityOpt: PerfPriority = PERF_CONFIG.PRIORITY_DEFAULT;
let lowPowerOpt = false;
let targetOnlyOpt = true;
let evaluateOpt: EvaluateMode = 'target';
let holdMsOverride: number | null = null;

let targetId: PoseId | null = null;
let smoothF = makeSmoother();
let smoothH = makeSmoother();

// [THAY ĐỔI (a)]: Ring buffer kích thước cố định thay cho history.push/shift/slice
const RING_CAP = 16;
const historyRing = new Int8Array(RING_CAP);
let historyHead = 0;
let historyLen = 0;

// [THAY ĐỔI (b)]: Bộ đếm ổn định theo thời gian (HOLD_MS = HOLD*33, RELEASE_MS = RELEASE*33)
let lastStable: PoseId | null = null;
let candidateId: PoseId | null = null;
let candidateStartAt = 0;
let missStartAt = 0;
let lastScoreAt = 0;

// Pre-allocated reusable maps cho vòng nóng (Thay đổi a)
const bufRuleF: Record<string, number> = {
  surprise: 0,
  silent: 0,
  smile_teeth: 0,
  eyes_closed: 0,
  frown: 0,
};
const bufRuleH: Record<string, number> = {
  finger_mouth: 0,
  phone_hand: 0,
  prayer: 0,
  fight_fists: 0,
};
const bufCombinedF: Record<string, number> = {
  surprise: 0,
  silent: 0,
  smile_teeth: 0,
  eyes_closed: 0,
  frown: 0,
};
const bufCombinedH: Record<string, number> = {
  finger_mouth: 0,
  phone_hand: 0,
  prayer: 0,
  fight_fists: 0,
};
const bufFaceKnn: Record<string, number | null> = {
  surprise: null,
  silent: null,
  smile_teeth: null,
  eyes_closed: null,
  frown: null,
};
const bufHandKnn: Record<string, number | null> = {
  finger_mouth: null,
  phone_hand: null,
  prayer: null,
  fight_fists: null,
};
const bufAllPoses: PoseEvalMap = {
  1: { score: 0, face: 0, hand: null },
  2: { score: 0, face: 0, hand: 0 },
  3: { score: 0, face: 0, hand: 0 },
  4: { score: 0, face: 0, hand: 0 },
  5: { score: 0, face: 0, hand: 0 },
};

let sharedStream: MediaStream | null = null;
let streamIsLowPower = false;
let engineVideo: HTMLVideoElement | null = null;
let cameraPromise: Promise<MediaStream> | null = null;
let cameraRetainCount = 0;
let releaseCameraTimer: number | null = null;

type VideoWithVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

let running = false;
let busy = false;
let rafId: number | null = null;
let vfcId: number | null = null;
let monitorRafId: number | null = null;
let runEpoch = 0;

let lastVideoTime = -1;
let lastProcessAt = 0;
let lastFaceTs = 0;
let lastHandTs = 0;

// Cache model gần nhất khi chạy xen kẽ (stagger) hoặc KNN cách tick
let lastFr: FaceResultLike = null;
let lastHr: HandResultLike = null;
let staggerTurn = 0;
let staggerActive = false;
let lastStaggerToggleAt = 0;

let lastKf: { scores: Record<string, number>; nearest: number } | null = null;
let lastKh: { scores: Record<string, number>; nearest: number } | null = null;
let knnSkipOdd = false;
let knnTickToggle = 0;

// Tham số thích ứng hiệu năng & giám sát rAF game
const HZ_LADDER = [30, 24, 20, 15, 12] as const;
let hzIndex = priorityOpt === 'smooth' ? 1 : 0; // Mặc định Mượt game -> 24Hz
let lastAdaptAt = 0;
let degradedFlag = false;
let degradedReason: string | null = null;

let emaFaceMs = 0;
let emaHandMs = 0;
let emaKnnMs = 0;
let emaBlockMs = 0;
let emaAiMs = 0;

// Ring buffer lưu thời gian chặn 30 tick gần nhất để tính p95 không cấp phát mảng mới
const BLOCK_RING_CAP = 30;
const blockRing = new Float32Array(BLOCK_RING_CAP);
const blockScratch = new Float32Array(BLOCK_RING_CAP);
let blockRingHead = 0;
let blockRingCount = 0;
let blockP95 = 0;

// Giám sát rAF nhịp game + LongTask observer
let lastMonitorAt = 0;
let lastGameDtMs = 16.7;
let consecutiveGuardSkips = 0;
let gameFrameWindowCount = 0;
let gameDroppedWindowCount = 0;
let gameWindowStartAt = 0;
let measuredGameFps = 60;
let measuredDroppedPct = 0;

let longTaskCount = 0;
let longTaskObserver: PerformanceObserver | null = null;

// Đo nhịp camera / detection thực tế
let detectTickCount = 0;
let detectWindowStartAt = 0;
let measuredDetectHz = 0;

let skeletonCanvas: HTMLCanvasElement | null = null;
let benchmarkActive = false;

let initPromise: Promise<{
  delegateUsed: 'GPU' | 'CPU';
  hasDataset: boolean;
  counts: DatasetCounts;
}> | null = null;

const subscribers = new Set<(snap: PoseEngineSnapshot) => void>();

function pushHistoryRing(pid: PoseId | null): void {
  historyRing[historyHead] = pid ?? 0;
  historyHead = (historyHead + 1) % RING_CAP;
  if (historyLen < RING_CAP) historyLen += 1;
}

function recordBlockSample(ms: number): void {
  blockRing[blockRingHead] = ms;
  blockRingHead = (blockRingHead + 1) % BLOCK_RING_CAP;
  if (blockRingCount < BLOCK_RING_CAP) blockRingCount += 1;
  for (let i = 0; i < blockRingCount; i++) {
    blockScratch[i] = blockRing[i];
  }
  const sub = blockScratch.subarray(0, blockRingCount);
  sub.sort();
  const idx = Math.min(blockRingCount - 1, Math.floor(blockRingCount * 0.95));
  blockP95 = Math.round(sub[idx] * 10) / 10;
}

function getHzCap(): number {
  return priorityOpt === 'smooth'
    ? Math.min(PERF_CONFIG.DETECT_HZ_MAX, PERF_CONFIG.PRIORITY_SMOOTH_HZ_CAP)
    : PERF_CONFIG.DETECT_HZ_MAX;
}

function getCurrentDetectHzTarget(): number {
  const cap = getHzCap();
  const minHz = evaluateOpt === 'all' ? BEAT_CONFIG.RHYTHM_MIN_HZ : PERF_CONFIG.DETECT_HZ_MIN;
  const val = HZ_LADDER[hzIndex] ?? minHz;
  return Math.max(minHz, Math.min(cap, val));
}

function getActiveBlockBudgetMs(): number {
  return priorityOpt === 'smooth'
    ? PERF_CONFIG.PRIORITY_SMOOTH_BUDGET_MS
    : PERF_CONFIG.BLOCK_BUDGET_MS;
}

function resetPerfTracking(): void {
  const cap = getHzCap();
  hzIndex = 0;
  for (let i = 0; i < HZ_LADDER.length; i++) {
    if (HZ_LADDER[i] <= cap) {
      hzIndex = i;
      break;
    }
  }
  lastAdaptAt = performance.now();
  degradedFlag = false;
  degradedReason = null;
  emaFaceMs = 0;
  emaHandMs = 0;
  emaKnnMs = 0;
  emaBlockMs = 0;
  emaAiMs = 0;
  blockRingHead = 0;
  blockRingCount = 0;
  blockP95 = 0;
  staggerActive = PERF_CONFIG.STAGGER === 'on';
  staggerTurn = 0;
  lastStaggerToggleAt = 0;
  lastMonitorAt = 0;
  lastGameDtMs = 16.7;
  consecutiveGuardSkips = 0;
  gameFrameWindowCount = 0;
  gameDroppedWindowCount = 0;
  gameWindowStartAt = 0;
  measuredGameFps = 60;
  measuredDroppedPct = 0;
  detectTickCount = 0;
  detectWindowStartAt = 0;
  measuredDetectHz = 0;
}

function startLongTaskObserver(): void {
  if (longTaskObserver || typeof PerformanceObserver === 'undefined') return;
  try {
    const supported = PerformanceObserver.supportedEntryTypes;
    if (Array.isArray(supported) && !supported.includes('longtask')) return;
    longTaskObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      longTaskCount += entries.length;
    });
    longTaskObserver.observe({ type: 'longtask', buffered: false });
  } catch {
    longTaskObserver = null;
  }
}

function stopLongTaskObserver(): void {
  if (!longTaskObserver) return;
  try {
    longTaskObserver.disconnect();
  } catch {
    // ignore
  }
  longTaskObserver = null;
}

function startGameMonitor(): void {
  if (monitorRafId !== null) return;
  lastMonitorAt = performance.now();
  gameWindowStartAt = lastMonitorAt;
  gameFrameWindowCount = 0;
  gameDroppedWindowCount = 0;
  const monitorTick = (now: number) => {
    if (!running && !benchmarkActive) {
      monitorRafId = null;
      return;
    }
    const dt = now - lastMonitorAt;
    lastMonitorAt = now;
    if (dt > 0 && dt < 250) {
      lastGameDtMs = dt;
      gameFrameWindowCount += 1;
      if (dt > 22) {
        gameDroppedWindowCount += 1;
      }
      const winElapsed = now - gameWindowStartAt;
      if (winElapsed >= 500) {
        measuredGameFps = Math.round((gameFrameWindowCount * 1000) / winElapsed);
        measuredDroppedPct =
          gameFrameWindowCount > 0
            ? Math.round((gameDroppedWindowCount * 100) / gameFrameWindowCount)
            : 0;
        gameFrameWindowCount = 0;
        gameDroppedWindowCount = 0;
        gameWindowStartAt = now;
      }
    }
    monitorRafId = requestAnimationFrame(monitorTick);
  };
  monitorRafId = requestAnimationFrame(monitorTick);
}

function stopGameMonitor(): void {
  if (monitorRafId !== null) {
    cancelAnimationFrame(monitorRafId);
    monitorRafId = null;
  }
}

async function loadVisionModule(): Promise<VisionModule> {
  if (visionMod) return visionMod;
  if (
    mpVision &&
    mpVision.FilesetResolver &&
    mpVision.FaceLandmarker &&
    mpVision.HandLandmarker
  ) {
    visionMod = mpVision;
    return visionMod;
  }
  const cdnUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';
  const loaded = (await import(/* @vite-ignore */ cdnUrl)) as VisionModule;
  visionMod = loaded;
  return loaded;
}

async function createModels(mod: VisionModule, delegate: 'GPU' | 'CPU') {
  fileset = fileset ?? (await mod.FilesetResolver.forVisionTasks(WASM_URL));
  faceLM = await mod.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    minFaceDetectionConfidence: C.MIN_DETECT_CONF,
    minFacePresenceConfidence: C.MIN_DETECT_CONF,
    minTrackingConfidence: C.MIN_TRACK_CONF,
  });
  handLM = await mod.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: C.MIN_DETECT_CONF,
    minHandPresenceConfidence: C.MIN_DETECT_CONF,
    minTrackingConfidence: C.MIN_TRACK_CONF,
  });
}

function warmupModels(): void {
  if (!faceLM || !handLM || typeof document === 'undefined') return;
  try {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#181820';
      ctx.fillRect(0, 0, 64, 64);
    }
    for (let i = 0; i < 4; i++) {
      lastFaceTs = Math.max(lastFaceTs + 1, Math.floor(performance.now()));
      faceLM.detectForVideo(c, lastFaceTs);
      lastHandTs = Math.max(lastHandTs + 1, Math.floor(performance.now()));
      handLM.detectForVideo(c, lastHandTs);
    }
  } catch {
    // Bỏ qua nếu trình duyệt chưa cho warm-up bằng canvas rỗng
  }
}

export function getDatasetCounts(): DatasetCounts {
  const faceByClass: Record<string, number> = {};
  const handByClass: Record<string, number> = {};
  let face = 0;
  let hand = 0;
  for (const k in dataset.face) {
    const len = dataset.face[k]?.length ?? 0;
    faceByClass[k] = len;
    face += len;
  }
  for (const k in dataset.hand) {
    const len = dataset.hand[k]?.length ?? 0;
    handByClass[k] = len;
    hand += len;
  }
  return { face, hand, faceByClass, handByClass };
}

export function loadDataset(
  json: unknown,
  opts: { replace?: boolean; loadConfig?: boolean } = {}
): DatasetLoadResult {
  const { replace = false, loadConfig = false } = opts;
  if (!json || typeof json !== 'object') {
    throw new Error('Dataset JSON không hợp lệ.');
  }
  const inc = json as Record<string, unknown>;
  if (replace) {
    dataset.face = {};
    dataset.hand = {};
  }
  const skipped = { n: 0 };
  let nf = 0;
  let nh = 0;
  if (inc.face || inc.hand) {
    nf = mergeInto(
      dataset.face,
      (inc.face as Record<string, unknown>) || {},
      FACE_DIM,
      skipped
    );
    const oldHand: Record<string, unknown> = {};
    const rawHand = (inc.hand as Record<string, unknown>) || {};
    for (const l in rawHand) {
      if (l === 'hands_behind_head') {
        const arr = rawHand[l];
        skipped.n += Array.isArray(arr) ? arr.length : 0;
        continue; // lớp đã bỏ
      }
      const list = rawHand[l];
      if (!Array.isArray(list)) continue;
      oldHand[l] = list.map((v) =>
        Array.isArray(v) && v.length === HAND_DIM + 7 ? v.slice(0, HAND_DIM) : v
      ); // file cũ có 7 số body ở cuối
    }
    nh = mergeInto(dataset.hand, oldHand, HAND_DIM, skipped);
    if (loadConfig && inc.config && typeof inc.config === 'object') {
      applyConfig(inc.config as Record<string, unknown>);
    }
  } else {
    // định dạng cũ: { ten_lop: [[52 số], ...] } -> coi là dữ liệu mặt
    const mapped: Record<string, unknown> = {};
    for (const l in inc) mapped[LEGACY_MAP[l] ?? l] = inc[l];
    nf = mergeInto(dataset.face, mapped, FACE_DIM, skipped);
  }
  const counts = getDatasetCounts();
  datasetLoaded = counts.face > 0 || counts.hand > 0;
  lastKf = null;
  lastKh = null;
  return { face: nf, hand: nh, skipped: skipped.n };
}

async function tryLoadDefaultDataset(): Promise<void> {
  if (hasAttemptedDefaultDataset) return;
  hasAttemptedDefaultDataset = true;
  try {
    const res = await fetch(POSE_CONFIG.DATASET_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return;
    const text = await res.text();
    if (!text || text.trimStart().startsWith('<')) return;
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object') {
      loadDataset(parsed, { replace: true, loadConfig: false });
    }
  } catch {
    // Không có pose-dataset.json -> dùng chế độ luật, không coi là lỗi
  }
}

export async function init(opts: {
  onStatus?: (message: string, progress: number) => void;
} = {}): Promise<{
  delegateUsed: 'GPU' | 'CPU';
  hasDataset: boolean;
  counts: DatasetCounts;
}> {
  if (hasLoadedModels) {
    return {
      delegateUsed,
      hasDataset: datasetLoaded,
      counts: getDatasetCounts(),
    };
  }

  if (initPromise) return initPromise;

  const { onStatus } = opts;

  initPromise = (async () => {
    onStatus?.('Đang khởi tạo Web Worker nhận diện (không chặn game)...', 16);
    const workerInitStart = performance.now();
    const workerRes = await initPoseWorker({
      wasmUrl: WASM_URL,
      faceModel: FACE_MODEL,
      handModel: HAND_MODEL,
      minDetectConf: C.MIN_DETECT_CONF,
      minTrackConf: C.MIN_TRACK_CONF,
    });

    if (workerRes.ok) {
      usingWorker = true;
      workerFallbackReason = null;
      workerSelfTestMs = Math.round(performance.now() - workerInitStart);
      delegateUsed = workerRes.delegateUsed;
      gpuFallbackTriggered = workerRes.delegateUsed === 'CPU';
      onStatus?.('Đã nạp MediaPipe & Warm-up trong Web Worker!', 82);
    } else {
      usingWorker = false;
      workerFallbackReason = workerRes.reason;
      workerSelfTestMs = null;
      onStatus?.('Đang chuẩn bị MediaPipe... (Lần đầu tải hơi lâu)', 24);
      const mod = await loadVisionModule();
      fileset = fileset ?? (await mod.FilesetResolver.forVisionTasks(WASM_URL));

      onStatus?.('Đang tải FaceLandmarker & HandLandmarker...', 45);
      try {
        delegateUsed = 'GPU';
        gpuFallbackTriggered = false;
        await createModels(mod, 'GPU');
      } catch (err) {
        console.warn('GPU lỗi, chuyển sang CPU', err);
        delegateUsed = 'CPU';
        gpuFallbackTriggered = true;
        faceLM?.close?.();
        handLM?.close?.();
        faceLM = null;
        handLM = null;
        onStatus?.('GPU không khả dụng, đang nạp bản CPU...', 62);
        await createModels(mod, 'CPU');
      }

      onStatus?.('Đang biên dịch shader GPU / Warm-up...', 78);
      warmupModels();
    }

    onStatus?.('Đang kiểm tra dataset...', 92);
    await tryLoadDefaultDataset();

    hasLoadedModels = usingWorker ? isPoseWorkerReady() : Boolean(faceLM && handLM);
    onStatus?.('Sẵn sàng!', 100);

    return {
      delegateUsed,
      hasDataset: datasetLoaded,
      counts: getDatasetCounts(),
    };
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

export function isModelReady(): boolean {
  return hasLoadedModels && (usingWorker ? isPoseWorkerReady() : Boolean(faceLM && handLM));
}

export function getEngineStatus() {
  return {
    modelReady: isModelReady(),
    delegateUsed,
    gpuFallbackTriggered,
    workerActive: usingWorker,
    workerStatus: (usingWorker ? 'active' : 'fallback') as 'active' | 'fallback',
    workerFallbackReason,
    workerSelfTestMs,
    hasDataset: datasetLoaded,
    counts: getDatasetCounts(),
  };
}

function ensureEngineVideo(): HTMLVideoElement {
  if (engineVideo) return engineVideo;
  const v = document.createElement('video');
  v.playsInline = true;
  v.muted = true;
  v.autoplay = true;
  engineVideo = v;
  return v;
}

function hasLiveStream(stream: MediaStream | null): stream is MediaStream {
  if (!stream) return false;
  return stream.getVideoTracks().some((t) => t.readyState === 'live');
}

function getDesiredCameraCfg() {
  return lowPowerOpt ? PERF_CONFIG.LOW_POWER_CAMERA : PERF_CONFIG.CAMERA;
}

async function applyCameraResolutionIfActive(): Promise<void> {
  if (!hasLiveStream(sharedStream)) return;
  if (streamIsLowPower === lowPowerOpt) return;
  const track = sharedStream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return;
  const cfg = getDesiredCameraCfg();
  try {
    await track.applyConstraints({
      width: { ideal: cfg.w },
      height: { ideal: cfg.h },
      frameRate: { ideal: cfg.fps, max: cfg.fps },
    });
    streamIsLowPower = lowPowerOpt;
    if (engineVideo && engineVideo.videoWidth > 0 && engineVideo.videoHeight > 0) {
      ASPECT = engineVideo.videoWidth / engineVideo.videoHeight;
    }
  } catch {
    // Một số webcam từ chối đổi constraint trực tiếp -> giữ stream hiện tại để không ngắt game
  }
}

export async function startCamera(): Promise<MediaStream> {
  if (releaseCameraTimer !== null) {
    window.clearTimeout(releaseCameraTimer);
    releaseCameraTimer = null;
  }

  if (hasLiveStream(sharedStream)) {
    const v = ensureEngineVideo();
    if (v.srcObject !== sharedStream) {
      v.srcObject = sharedStream;
      try {
        await v.play();
      } catch {
        // Ignore already playing
      }
    }
    if (v.videoWidth > 0 && v.videoHeight > 0) {
      ASPECT = v.videoWidth / v.videoHeight;
    }
    return sharedStream;
  }

  if (cameraPromise) return cameraPromise;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const err = new Error('Trình duyệt không hỗ trợ camera');
    err.name = 'NotFoundError';
    throw err;
  }

  cameraPromise = (async () => {
    const camCfg = getDesiredCameraCfg();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: camCfg.w },
          height: { ideal: camCfg.h },
          frameRate: { ideal: camCfg.fps, max: camCfg.fps },
          facingMode: 'user',
        },
        audio: false,
      });
    } catch (err: unknown) {
      const errName = (err as { name?: string })?.name;
      if (errName === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: camCfg.w }, height: { ideal: camCfg.h }, facingMode: 'user' },
          audio: false,
        });
      } else {
        throw err;
      }
    }
    sharedStream = stream;
    streamIsLowPower = lowPowerOpt;
    const v = ensureEngineVideo();
    v.srcObject = stream;
    await new Promise<void>((resolve) => {
      if (v.readyState >= 1 && v.videoWidth > 0) {
        resolve();
        return;
      }
      const onMeta = () => {
        v.removeEventListener('loadedmetadata', onMeta);
        resolve();
      };
      v.addEventListener('loadedmetadata', onMeta);
    });
    await v.play();
    ASPECT = v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 4 / 3;
    lastVideoTime = -1;
    return stream;
  })().finally(() => {
    cameraPromise = null;
  });

  return cameraPromise;
}

export function stopCamera(): void {
  if (releaseCameraTimer !== null) {
    window.clearTimeout(releaseCameraTimer);
    releaseCameraTimer = null;
  }
  stop();
  if (sharedStream) {
    for (const track of sharedStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    sharedStream = null;
  }
  if (engineVideo) {
    engineVideo.srcObject = null;
  }
  lastVideoTime = -1;
}

export function retainCamera(): void {
  if (releaseCameraTimer !== null) {
    window.clearTimeout(releaseCameraTimer);
    releaseCameraTimer = null;
  }
  cameraRetainCount += 1;
}

export function releaseCamera(): void {
  cameraRetainCount = Math.max(0, cameraRetainCount - 1);
  if (cameraRetainCount === 0) {
    if (releaseCameraTimer !== null) {
      window.clearTimeout(releaseCameraTimer);
    }
    // Trì hoãn rất ngắn để chuyển trực tiếp giữa 2 game không đóng rồi mở lại camera
    releaseCameraTimer = window.setTimeout(() => {
      releaseCameraTimer = null;
      if (cameraRetainCount === 0) {
        stopCamera();
      }
    }, 120);
  }
}

export function getCameraStream(): MediaStream | null {
  return hasLiveStream(sharedStream) ? sharedStream : null;
}

export function setTarget(poseId: PoseId | null): void {
  if (targetId !== poseId) {
    targetId = poseId;
    runEpoch += 1;
    lastHr = null;
    lastKh = null;
    staggerTurn = 0;
    lastStable = null;
    candidateId = null;
    candidateStartAt = 0;
    missStartAt = 0;
  }
}

export function getHoldFrames(poseId: PoseId): number {
  if (holdMsOverride !== null) {
    return Math.max(1, Math.round(holdMsOverride / 33));
  }
  return C.HOLD[poseId] ?? 3;
}

export function reset(): void {
  runEpoch += 1;
  smoothF = makeSmoother();
  smoothH = makeSmoother();
  historyHead = 0;
  historyLen = 0;
  lastStable = null;
  candidateId = null;
  candidateStartAt = 0;
  missStartAt = 0;
  lastScoreAt = 0;
  lastFr = null;
  lastHr = null;
  lastKf = null;
  lastKh = null;
  staggerTurn = 0;
  for (const k in emaState) {
    delete emaState[k];
  }
}

export function setOptions(opts: {
  mode?: PoseMode;
  threshold?: number;
  knnK?: number;
  priority?: PerfPriority;
  lowPower?: boolean;
  targetOnly?: boolean;
  evaluate?: EvaluateMode;
  holdMsOverride?: number | null;
}): void {
  if (opts.mode) {
    currentMode = opts.mode;
    lastKf = null;
    lastKh = null;
  }
  if (typeof opts.threshold === 'number' && Number.isFinite(opts.threshold)) {
    C.THRESHOLD = Math.min(0.99, Math.max(0.3, opts.threshold));
  }
  if (typeof opts.knnK === 'number' && Number.isFinite(opts.knnK)) {
    C.KNN_K = Math.min(25, Math.max(1, Math.round(opts.knnK)));
  }
  if (opts.priority === 'smooth' || opts.priority === 'responsive') {
    priorityOpt = opts.priority;
    const cap = getHzCap();
    while (hzIndex < HZ_LADDER.length - 1 && HZ_LADDER[hzIndex] > cap) {
      hzIndex += 1;
    }
    if (priorityOpt === 'responsive' && hzIndex > 0) {
      hzIndex = 0;
    }
  }
  if (typeof opts.lowPower === 'boolean') {
    const changed = lowPowerOpt !== opts.lowPower;
    lowPowerOpt = opts.lowPower;
    if (changed) {
      void applyCameraResolutionIfActive();
    }
  }
  if (typeof opts.targetOnly === 'boolean') {
    targetOnlyOpt = opts.targetOnly;
  }
  if (opts.evaluate === 'target' || opts.evaluate === 'all') {
    evaluateOpt = opts.evaluate;
    if (evaluateOpt === 'all' && HZ_LADDER[hzIndex] < BEAT_CONFIG.RHYTHM_MIN_HZ) {
      hzIndex = Math.max(0, HZ_LADDER.indexOf(BEAT_CONFIG.RHYTHM_MIN_HZ));
    }
  }
  if (opts.holdMsOverride !== undefined) {
    holdMsOverride = opts.holdMsOverride;
  }
}

export function getSettingsSnapshot(): PoseSettings {
  return {
    mode: currentMode,
    threshold: C.THRESHOLD,
    knnK: C.KNN_K,
    priority: priorityOpt,
    lowPower: lowPowerOpt,
    showSkeleton: false,
  };
}

export function setSkeletonCanvas(canvas: HTMLCanvasElement | null): void {
  if (skeletonCanvas && skeletonCanvas !== canvas) {
    const prevCtx = skeletonCanvas.getContext('2d');
    prevCtx?.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
  }
  skeletonCanvas = canvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function drawOverlayToCanvas(canvas: HTMLCanvasElement, ex: ExtractedFrame | null): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const vw = engineVideo?.videoWidth || 640;
  const vh = engineVideo?.videoHeight || 480;
  if (canvas.width !== vw || canvas.height !== vh) {
    canvas.width = vw;
    canvas.height = vh;
  }
  const W = canvas.width,
    H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!ex) return;

  ctx.fillStyle = '#3b82f6';
  for (let hi = 0; hi < ex.infos.length; hi++) {
    const lms = ex.infos[hi].lm;
    for (let pi = 0; pi < lms.length; pi++) {
      const p = lms[pi];
      ctx.fillRect(Math.round(p.x * W) - 2, Math.round(p.y * H) - 2, 5, 5);
    }
  }
  if (ex.face) {
    ctx.fillStyle = '#f59e0b';
    for (const i of [13, 14, 0, 17, 61, 291, 234, 454, 152, 10]) {
      const p = ex.face[i];
      ctx.fillRect(Math.round(p.x * W) - 2, Math.round(p.y * H) - 2, 5, 5);
    }
  }
}

export function subscribe(cb: (snap: PoseEngineSnapshot) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function nextMonotonicTs(prev: number): number {
  return Math.max(prev + 1, Math.floor(performance.now()));
}

function getDetectInputMaxWidth(): number {
  return lowPowerOpt ? PERF_CONFIG.LOW_POWER_DETECT_WIDTH : PERF_CONFIG.DETECT_INPUT_WIDTH;
}

function drawDownscaledToCanvas(video: HTMLVideoElement, maxWidth: number): HTMLCanvasElement {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const targetW = Math.min(vw, maxWidth);
  const targetH = Math.max(120, Math.round(targetW * (vh / vw)));
  if (!downscaleCanvas) {
    downscaleCanvas = document.createElement('canvas');
  }
  if (downscaleCanvas.width !== targetW || downscaleCanvas.height !== targetH) {
    downscaleCanvas.width = targetW;
    downscaleCanvas.height = targetH;
  }
  const ctx = downscaleCanvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(video, 0, 0, targetW, targetH);
  }
  return downscaleCanvas;
}

function updateAdaptivePerf(
  now: number,
  blockMs: number,
  aiMs: number,
  needsHand: boolean
): void {
  emaBlockMs = emaBlockMs ? emaBlockMs * 0.8 + blockMs * 0.2 : blockMs;
  emaAiMs = emaAiMs ? emaAiMs * 0.8 + aiMs * 0.2 : aiMs;
  recordBlockSample(blockMs);

  const budget = getActiveBlockBudgetMs();

  // Xen kẽ (stagger) chỉ bật khi cần chạy cả Face + Hand
  if (!needsHand) {
    staggerActive = false;
  } else if (PERF_CONFIG.STAGGER === 'on') {
    staggerActive = true;
  } else if (PERF_CONFIG.STAGGER === 'off') {
    staggerActive = false;
  } else if (usingWorker) {
    if (
      !staggerActive &&
      (emaAiMs > PERF_CONFIG.WORKER_AI_BUDGET_MS ||
        emaBlockMs > budget ||
        blockP95 > budget * 1.25)
    ) {
      staggerActive = true;
      lastStaggerToggleAt = now;
    } else if (
      staggerActive &&
      now - lastStaggerToggleAt >= 2000 &&
      emaAiMs < PERF_CONFIG.WORKER_AI_BUDGET_MS * 0.65 &&
      emaBlockMs < budget * 0.65 &&
      blockP95 < budget * 0.85
    ) {
      staggerActive = false;
      lastStaggerToggleAt = now;
    }
  } else {
    if (!staggerActive && (emaBlockMs > budget || blockP95 > budget * 1.25)) {
      staggerActive = true;
      lastStaggerToggleAt = now;
    } else if (
      staggerActive &&
      now - lastStaggerToggleAt >= 2000 &&
      emaBlockMs < budget * 0.65 &&
      blockP95 < budget * 0.85
    ) {
      staggerActive = false;
      lastStaggerToggleAt = now;
    }
  }

  // Thích ứng bậc Hz với thời gian trễ chống dao động tối thiểu ADAPT_COOLDOWN_MS (3000ms)
  if (now - lastAdaptAt < PERF_CONFIG.ADAPT_COOLDOWN_MS) {
    return;
  }
  lastAdaptAt = now;

  const cap = getHzCap();
  const frameBudgetForHz = 1000 / getCurrentDetectHzTarget();
  const overloaded = usingWorker
    ? measuredDroppedPct > 12 ||
      blockP95 > budget * 1.65 ||
      emaAiMs > frameBudgetForHz * 0.92
    : blockP95 > budget * 1.65 ||
      emaBlockMs > budget * 1.35 ||
      measuredDroppedPct > 15;

  if (overloaded) {
    // Trong chế độ nhịp điệu ('all'), ưu tiên bật xen kẽ Face/Hand trước khi hạ Hz, và không hạ dưới 15 Hz
    if (
      evaluateOpt === 'all' &&
      needsHand &&
      !staggerActive &&
      PERF_CONFIG.STAGGER !== 'off'
    ) {
      staggerActive = true;
      lastStaggerToggleAt = now;
      degradedFlag = false;
      degradedReason = null;
      return;
    }
    const minHz = evaluateOpt === 'all' ? BEAT_CONFIG.RHYTHM_MIN_HZ : PERF_CONFIG.DETECT_HZ_MIN;
    let maxAllowedIdx = HZ_LADDER.length - 1;
    for (let i = 0; i < HZ_LADDER.length; i++) {
      if (HZ_LADDER[i] >= minHz) maxAllowedIdx = i;
    }

    if (hzIndex < maxAllowedIdx) {
      hzIndex += 1;
      degradedFlag = false;
      degradedReason = null;
    } else {
      degradedFlag = blockP95 > 16 || measuredDroppedPct > 20;
      if (degradedFlag) {
        if (delegateUsed === 'CPU') {
          degradedReason =
            `MediaPipe đang chạy bằng CPU nên tốn tài nguyên; đã giảm tần số nhận diện xuống ${minHz} Hz.`;
        } else if (blockP95 > 16) {
          degradedReason =
            'Thời gian xử lý AI cao trên thiết bị này; khuyến nghị bật Tiết kiệm pin hoặc ưu tiên Mượt game.';
        } else {
          degradedReason =
            'Khung hình game đang bị trễ; thử tắt khung xương hoặc đóng bớt tab trình duyệt nặng.';
        }
      }
    }
  } else {
    degradedFlag = false;
    degradedReason = null;
    const healthy = usingWorker
      ? measuredDroppedPct < 6 &&
        blockP95 <= budget * 1.1 &&
        emaAiMs <= frameBudgetForHz * 0.72
      : blockP95 <= budget * 1.05 && measuredDroppedPct < 6;
    if (healthy && hzIndex > 0 && HZ_LADDER[hzIndex - 1] <= cap) {
      hzIndex -= 1;
    }
  }
}

function finalizeDetectionTick(opts: {
  syncPreMs: number;
  needsHand: boolean;
  useTargetOnly: boolean;
  effectiveMode: PoseMode;
  needKnn: boolean;
  aiElapsedMs: number;
  targetHz: number;
  frameT: number;
}): void {
  const { syncPreMs, needsHand, useTargetOnly, effectiveMode, needKnn, aiElapsedMs, targetHz, frameT } = opts;
  const r0 = performance.now();

  const fr = lastFr;
  const hr = needsHand ? lastHr : null;
  const ex = extract(fr, hr, true, needKnn);

  const scoreNow = performance.now();
  const dtScoreMs = lastScoreAt > 0 ? Math.min(200, Math.max(1, scoreNow - lastScoreAt)) : 33.3;
  lastScoreAt = scoreNow;

  // --- Tính điểm theo luật (TARGET_ONLY vs Full) ---
  let ruleF: Record<string, number>;
  let ruleH: Record<string, number>;
  if (useTargetOnly && targetId !== null) {
    const def = PD[targetId];
    for (const fk of FACE_KEYS) bufRuleF[fk] = 0;
    for (const hk of HAND_KEYS) bufRuleH[hk] = 0;
    if (ex.face) {
      bufRuleF[def.face] = singleFaceScore(def.face, ex.bl, ex.face);
    }
    if (def.hand !== null) {
      bufRuleH[def.hand] = singleHandScore(def.hand, ex);
    }
    ruleF = bufRuleF;
    ruleH = bufRuleH;
  } else {
    if (ex.face) {
      ruleF = faceScores(ex.bl, ex.face, bufRuleF);
    } else {
      for (const fk of FACE_KEYS) bufRuleF[fk] = 0;
      ruleF = bufRuleF;
    }
    ruleH = handScores(ex, bufRuleH);
  }

  // --- Điểm KNN (bỏ qua nếu mode === 'rule' hoặc chưa có dataset; cách tick nếu > 1.5ms) ---
  let knnDuration = 0;
  let kf: { scores: Record<string, number>; nearest: number } | null = null;
  let kh: { scores: Record<string, number>; nearest: number } | null = null;
  if (needKnn) {
    knnTickToggle = 1 - knnTickToggle;
    if (!knnSkipOdd || knnTickToggle === 0 || (!lastKf && !lastKh)) {
      const kStart = performance.now();
      const k = C.KNN_K;
      kf = ex.blVec ? knnScores(ex.blVec, dataset.face, k) : null;
      kh = needsHand ? knnScores(handVec(ex), dataset.hand, k) : null;
      knnDuration = performance.now() - kStart;
      lastKf = kf;
      lastKh = kh;
      emaKnnMs = emaKnnMs ? emaKnnMs * 0.8 + knnDuration * 0.2 : knnDuration;
      if (emaKnnMs > 1.5) knnSkipOdd = true;
      else if (emaKnnMs < 1.0) knnSkipOdd = false;
    } else {
      kf = lastKf;
      kh = needsHand ? lastKh : null;
    }
  } else {
    lastKf = null;
    lastKh = null;
    emaKnnMs = 0;
  }

  const fs = smoothF(combine(ruleF, kf, FACE_KEYS, effectiveMode, bufCombinedF), dtScoreMs);
  const hs = smoothH(combine(ruleH, kh, HAND_KEYS, effectiveMode, bufCombinedH), dtScoreMs);

  // --- Quyết định pose ---
  let pid: PoseId | null = null;
  let bestScore = 0;
  if (useTargetOnly && targetId !== null) {
    const def = PD[targetId];
    const f = fs[def.face] ?? 0;
    const h = def.hand ? (hs[def.hand] ?? 0) : 1;
    const hy = lastStable === targetId ? C.HYST : 0;
    if (f >= thrOf(def.face) - hy && (!def.hand || h >= thrOf(def.hand) - hy)) {
      pid = targetId;
      bestScore = def.hand ? Math.sqrt(Math.max(0, f) * Math.max(0, h)) : f;
    }
  } else {
    [pid, bestScore] = decidePose(fs, hs, lastStable);
  }

  pushHistoryRing(pid);

  // [THAY ĐỔI (b)]: Độ ổn định theo thời gian thực: HOLD_MS = HOLD*33, RELEASE_MS = RELEASE*33
  let stable: PoseId | null = null;
  if (pid !== null) {
    if (pid !== candidateId) {
      candidateId = pid;
      candidateStartAt = scoreNow;
    }
    const holdMs = holdMsOverride ?? (C.HOLD[pid] ?? 3) * 33;
    if (scoreNow - candidateStartAt >= holdMs) {
      stable = pid;
    }
  } else {
    candidateId = null;
    candidateStartAt = 0;
  }

  const releaseMs = C.RELEASE * 33;
  if (lastStable !== null) {
    if (pid === lastStable || stable === lastStable) {
      missStartAt = 0;
      if (!stable) stable = lastStable;
    } else if (stable === null) {
      if (missStartAt === 0) missStartAt = scoreNow;
      if (scoreNow - missStartAt < releaseMs) {
        stable = lastStable;
      }
    } else {
      missStartAt = 0;
    }
  }
  if (stable !== lastStable && stable === null) {
    missStartAt = 0;
  }
  lastStable = stable;

  if (skeletonCanvas) {
    drawOverlayToCanvas(skeletonCanvas, ex);
  }

  const finishedAt = performance.now();
  const totalMainBlockMs = syncPreMs + (finishedAt - r0);
  updateAdaptivePerf(finishedAt, totalMainBlockMs, aiElapsedMs, needsHand);

  detectTickCount += 1;
  if (detectWindowStartAt === 0) detectWindowStartAt = finishedAt;
  const elapsedWin = finishedAt - detectWindowStartAt;
  if (elapsedWin >= 500) {
    measuredDetectHz = Math.round((detectTickCount * 1000) / elapsedWin);
    detectTickCount = 0;
    detectWindowStartAt = finishedAt;
  }

  // --- Chuẩn bị snapshot cho UI ---
  let targetFace = 0;
  let targetHand: number | null = null;
  let targetFaceThr = C.THRESHOLD;
  let targetHandThr = C.THRESHOLD;
  let targetScore = 0;
  let faceOk = false;
  let handOk = false;
  let passedRaw = false;
  let passed = false;
  let streak = 0;
  let holdNeeded = 0;

  if (targetId !== null) {
    const def = PD[targetId];
    targetFace = fs[def.face] ?? 0;
    targetFaceThr = thrOf(def.face);
    faceOk = targetFace >= targetFaceThr;

    if (def.hand !== null) {
      targetHand = hs[def.hand] ?? 0;
      targetHandThr = thrOf(def.hand);
      handOk = targetHand >= targetHandThr;
      targetScore = Math.sqrt(Math.max(0, targetFace) * Math.max(0, targetHand));
    } else {
      targetHand = null;
      handOk = true;
      targetScore = targetFace;
    }

    passedRaw = pid === targetId;
    passed = stable === targetId;
    holdNeeded = getHoldFrames(targetId);

    const holdMs = holdMsOverride ?? (C.HOLD[targetId] ?? 3) * 33;
    if (passed) {
      streak = holdNeeded;
    } else if (passedRaw && candidateId === targetId) {
      const held = Math.max(0, scoreNow - candidateStartAt);
      streak = Math.min(
        holdNeeded,
        1 + Math.floor((held / Math.max(1, holdMs)) * Math.max(0, holdNeeded - 1))
      );
    }
  }

  for (let i = 0; i < FACE_KEYS.length; i++) {
    const key = FACE_KEYS[i];
    bufFaceKnn[key] = kf ? (kf.scores[key] ?? 0) : null;
  }
  for (let i = 0; i < HAND_KEYS.length; i++) {
    const key = HAND_KEYS[i];
    bufHandKnn[key] = kh ? (kh.scores[key] ?? 0) : null;
  }

  if (evaluateOpt === 'all') {
    const poseIds: PoseId[] = [1, 2, 3, 4, 5];
    for (let i = 0; i < poseIds.length; i++) {
      const pId = poseIds[i];
      const def = PD[pId];
      const fVal = fs[def.face] ?? 0;
      if (def.hand !== null) {
        const hVal = hs[def.hand] ?? 0;
        bufAllPoses[pId].face = fVal;
        bufAllPoses[pId].hand = hVal;
        bufAllPoses[pId].score = Math.sqrt(Math.max(0, fVal) * Math.max(0, hVal));
      } else {
        bufAllPoses[pId].face = fVal;
        bufAllPoses[pId].hand = null;
        bufAllPoses[pId].score = fVal;
      }
    }
  }

  const snap: PoseEngineSnapshot = {
    frameT,
    hasFace: Boolean(ex.face),
    handCount: ex.infos.length,
    stable,
    bestId: pid,
    bestScore,
    streak,
    holdNeeded,
    target: {
      id: targetId,
      score: targetScore,
      face: targetFace,
      hand: targetHand,
      faceThr: targetFaceThr,
      handThr: targetHandThr,
      faceOk,
      handOk,
      needsHand,
      passedRaw,
      passed,
    },
    ...(evaluateOpt === 'all' ? { poses: bufAllPoses } : {}),
    perf: {
      detectHz: measuredDetectHz || targetHz,
      faceMs: Math.round(emaFaceMs * 10) / 10,
      handMs: Math.round(emaHandMs * 10) / 10,
      knnMs: Math.round(emaKnnMs * 10) / 10,
      blockP95,
      gameFps: measuredGameFps,
      droppedPct: measuredDroppedPct,
      longTaskCount,
      delegate: delegateUsed,
      stagger: staggerActive,
      workerActive: usingWorker,
      workerStatus: usingWorker ? 'active' : 'fallback',
      workerFallbackReason,
      workerSelfTestMs,
      level: hzIndex,
      degraded: degradedFlag,
      degradedReason,
    },
    scores: {
      faceFinal: fs,
      faceRule: ruleF,
      faceKnn: bufFaceKnn,
      handFinal: hs,
      handRule: ruleH,
      handKnn: bufHandKnn,
      knnFaceTop: kf ? topOf(kf.scores) : null,
      knnHandTop: kh ? topOf(kh.scores) : null,
      knnActive: Boolean(kf || kh),
    },
    mode: effectiveMode,
    threshold: C.THRESHOLD,
  };

  subscribers.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // Ignore subscriber exception
    }
  });
}

async function stepFrame(now: number): Promise<void> {
  if (!running || benchmarkActive || !isModelReady()) return;
  const video = engineVideo;
  if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  if (busy) return;

  const targetHz = getCurrentDetectHzTarget();
  const minIntervalMs = 1000 / targetHz;
  if (now - lastProcessAt < minIntervalMs) return;

  // Game Frame Guard: nếu khung hình rAF của game vừa qua vượt 20ms, nhường 1 tick để game mượt
  if (lastGameDtMs > PERF_CONFIG.GAME_FRAME_GUARD_MS && consecutiveGuardSkips < 2) {
    consecutiveGuardSkips += 1;
    return;
  }
  consecutiveGuardSkips = 0;

  busy = true;
  lastProcessAt = now;
  lastVideoTime = video.currentTime;
  if (video.videoWidth > 0 && video.videoHeight > 0) {
    ASPECT = video.videoWidth / video.videoHeight;
  }

  const frameEpoch = runEpoch;
  const needsHand = evaluateOpt === 'all' || targetId === null || PD[targetId].hand !== null;
  const useTargetOnly = evaluateOpt === 'target' && targetOnlyOpt && targetId !== null;
  const effectiveMode: PoseMode =
    !datasetLoaded && currentMode === 'hybrid' ? 'rule' : currentMode;
  const needKnn = datasetLoaded && effectiveMode !== 'rule';

  let runFace = true;
  let runHand = false;
  if (!needsHand) {
    runFace = true;
    runHand = false;
    lastHr = null;
    emaHandMs = 0;
  } else if (staggerActive) {
    if (staggerTurn === 0 || !lastHr) {
      runFace = true;
      runHand = false;
      staggerTurn = 1;
    } else {
      runFace = false;
      runHand = true;
      staggerTurn = 0;
    }
  } else {
    runFace = true;
    runHand = true;
  }

  try {
    if (usingWorker) {
      const disp0 = performance.now();
      const capturedAt = disp0;
      const bmpPromise = captureDownscaledBitmap(video, getDetectInputMaxWidth());
      const syncDispMs = performance.now() - disp0;
      const bitmap = await bmpPromise;
      if (!running || benchmarkActive || frameEpoch !== runEpoch) {
        try {
          bitmap.close();
        } catch {
          // ignore
        }
        return;
      }

      const wRes = await detectInPoseWorker(bitmap, runFace, runHand, capturedAt);
      if (!running || benchmarkActive || frameEpoch !== runEpoch) {
        return;
      }

      if (wRes.runFace) {
        lastFr = wRes.fr;
        emaFaceMs = emaFaceMs ? emaFaceMs * 0.85 + wRes.faceMs * 0.15 : wRes.faceMs;
      }
      if (needsHand && wRes.runHand) {
        lastHr = wRes.hr;
        emaHandMs = emaHandMs ? emaHandMs * 0.85 + wRes.handMs * 0.15 : wRes.handMs;
      } else if (!needsHand) {
        lastHr = null;
        emaHandMs = 0;
      }

      finalizeDetectionTick({
        syncPreMs: syncDispMs,
        needsHand,
        useTargetOnly,
        effectiveMode,
        needKnn,
        aiElapsedMs: wRes.faceMs + wRes.handMs,
        targetHz,
        frameT: wRes.frameT,
      });
    } else {
      const t0 = performance.now();
      const capturedAt = t0;
      const inputSource = drawDownscaledToCanvas(video, getDetectInputMaxWidth());
      let faceElapsed = 0;
      let handElapsed = 0;

      if (runFace && faceLM) {
        const fStart = performance.now();
        lastFaceTs = nextMonotonicTs(lastFaceTs);
        lastFr = faceLM.detectForVideo(inputSource, lastFaceTs);
        faceElapsed = performance.now() - fStart;
        emaFaceMs = emaFaceMs ? emaFaceMs * 0.85 + faceElapsed * 0.15 : faceElapsed;
      }
      if (needsHand && runHand && handLM) {
        const hStart = performance.now();
        lastHandTs = nextMonotonicTs(lastHandTs);
        lastHr = handLM.detectForVideo(inputSource, lastHandTs);
        handElapsed = performance.now() - hStart;
        emaHandMs = emaHandMs ? emaHandMs * 0.85 + handElapsed * 0.15 : handElapsed;
      } else if (!needsHand) {
        lastHr = null;
        emaHandMs = 0;
      }

      if (frameEpoch !== runEpoch) return;
      const syncInferenceMs = performance.now() - t0;

      finalizeDetectionTick({
        syncPreMs: syncInferenceMs,
        needsHand,
        useTargetOnly,
        effectiveMode,
        needKnn,
        aiElapsedMs: faceElapsed + handElapsed,
        targetHz,
        frameT: capturedAt,
      });
    }
  } catch {
    // Bỏ qua lỗi frame đơn lẻ để giữ vòng lặp ổn định
  } finally {
    busy = false;
  }
}

// requestVideoFrameCallback: chạy đúng lúc có khung hình camera mới (fallback requestAnimationFrame)
function schedule(): void {
  if (!running || benchmarkActive) return;
  const video = engineVideo as VideoWithVFC | null;
  if (
    video &&
    video.readyState >= 1 &&
    typeof video.requestVideoFrameCallback === 'function'
  ) {
    vfcId = video.requestVideoFrameCallback(tick);
  } else {
    rafId = requestAnimationFrame(tick);
  }
}

function tick(now: number): void {
  vfcId = null;
  rafId = null;
  if (!running || benchmarkActive) return;
  void stepFrame(now);
  schedule();
}

export function start(): void {
  if (running) return;
  running = true;
  lastProcessAt = 0;
  resetPerfTracking();
  startLongTaskObserver();
  startGameMonitor();
  schedule();
}

export function stop(): void {
  running = false;
  runEpoch += 1;
  lastFr = null;
  lastHr = null;
  lastStable = null;
  candidateId = null;
  candidateStartAt = 0;
  missStartAt = 0;
  if (vfcId !== null) {
    const video = engineVideo as VideoWithVFC | null;
    video?.cancelVideoFrameCallback?.(vfcId);
    vfcId = null;
  }
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (!benchmarkActive) {
    stopGameMonitor();
    stopLongTaskObserver();
  }
  if (skeletonCanvas) {
    const ctx = skeletonCanvas.getContext('2d');
    ctx?.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx] * 10) / 10;
}

/**
 * Kiểm tra hiệu năng 10 giây: chạy nhận diện MediaPipe thật cùng một canvas 320x180
 * giả lập tải game 60fps rồi phân tích lý do + đề xuất cách xử lý.
 */
export async function runBenchmark(
  durationMs = 10000,
  onProgress?: (pct: number) => void
): Promise<BenchmarkReport> {
  if (benchmarkActive) {
    throw new Error('Đang chạy kiểm tra hiệu năng.');
  }
  const wasRunning = running;
  if (wasRunning) stop();

  benchmarkActive = true;
  retainCamera();
  longTaskCount = 0;
  startLongTaskObserver();

  try {
    await init();
    await startCamera();
    const video = engineVideo as VideoWithVFC | null;
    if (!video || !isModelReady()) {
      throw new Error('Chưa khởi tạo được camera hoặc MediaPipe.');
    }

    // Canvas 320x180 giả lập tải vẽ Meme Bird ở 60fps
    const simCanvas = document.createElement('canvas');
    simCanvas.width = 320;
    simCanvas.height = 180;
    const simCtx = simCanvas.getContext('2d');

    const faceSamples: number[] = [];
    const handSamples: number[] = [];
    const blockSamples: number[] = [];
    let cameraFrames = 0;
    let lastCamTime = -1;
    let gameFrames = 0;
    let droppedFrames = 0;
    let maxBlock = 0;
    let detectCount = 0;
    let staggerUsed = PERF_CONFIG.STAGGER === 'on';
    let simStaggerTurn = 0;
    let simEmaBlock = 0;
    let simEmaAi = 0;
    let benchInFlight = false;
    let benchDone = false;

    const startAt = performance.now();
    let prevGameAt = startAt;
    let lastDetectAt = 0;
    let lastProgAt = 0;

    const budget = getActiveBlockBudgetMs();
    const capHz = getHzCap();

    await new Promise<void>((resolve) => {
      let benchRaf = 0;
      const minInterval = 1000 / capHz;

      const stepBench = (now: number) => {
        const frameStart = performance.now();
        const elapsed = now - startAt;
        if (elapsed >= durationMs) {
          benchDone = true;
          cancelAnimationFrame(benchRaf);
          resolve();
          return;
        }

        if (now - lastProgAt >= 200) {
          lastProgAt = now;
          onProgress?.(Math.min(99, Math.round((elapsed / durationMs) * 100)));
        }

        const dt = now - prevGameAt;
        prevGameAt = now;
        if (dt > 0 && dt < 250) {
          gameFrames += 1;
          if (dt > 22) droppedFrames += 1;
        }

        // Vẽ giả lập 320x180
        if (simCtx) {
          simCtx.fillStyle = '#0C1020';
          simCtx.fillRect(0, 0, 320, 180);
          simCtx.fillStyle = '#34D3A0';
          for (let i = 0; i < 6; i++) {
            const px = ((now * 0.06 + i * 56) % 340) - 20;
            simCtx.fillRect(px, 95 + (i % 3) * 15, 22, 70);
          }
          simCtx.fillStyle = '#E8C27A';
          simCtx.fillRect(72, 80 + Math.sin(now * 0.008) * 18, 16, 12);
        }

        if (video.readyState >= 2 && video.currentTime !== lastCamTime) {
          lastCamTime = video.currentTime;
          cameraFrames += 1;

          if (
            !benchInFlight &&
            now - lastDetectAt >= minInterval &&
            dt <= PERF_CONFIG.GAME_FRAME_GUARD_MS
          ) {
            lastDetectAt = now;
            detectCount += 1;

            let runFace = true;
            let runHand = true;
            if (staggerUsed) {
              if (simStaggerTurn === 0) {
                runFace = true;
                runHand = false;
                simStaggerTurn = 1;
              } else {
                runFace = false;
                runHand = true;
                simStaggerTurn = 0;
              }
            }

            if (usingWorker) {
              benchInFlight = true;
              const t0 = performance.now();
              const bmpPromise = captureDownscaledBitmap(video, getDetectInputMaxWidth());
              const b = performance.now() - t0;
              blockSamples.push(b);
              if (b > maxBlock) maxBlock = b;

              void bmpPromise
                .then((bmp) => {
                  if (benchDone) {
                    try {
                      bmp.close();
                    } catch {
                      // ignore
                    }
                    return null;
                  }
                  return detectInPoseWorker(bmp, runFace, runHand);
                })
                .then((res) => {
                  if (!res || benchDone) return;
                  if (res.runFace) faceSamples.push(res.faceMs);
                  if (res.runHand) handSamples.push(res.handMs);
                  const aiMs = res.faceMs + res.handMs;
                  simEmaAi = simEmaAi ? simEmaAi * 0.8 + aiMs * 0.2 : aiMs;
                  if (
                    !staggerUsed &&
                    PERF_CONFIG.STAGGER === 'auto' &&
                    simEmaAi > PERF_CONFIG.WORKER_AI_BUDGET_MS
                  ) {
                    staggerUsed = true;
                  }
                })
                .catch(() => {})
                .finally(() => {
                  benchInFlight = false;
                });
            } else {
              const t0 = performance.now();
              const inputSource = drawDownscaledToCanvas(video, getDetectInputMaxWidth());
              if (runFace && faceLM) {
                const fs0 = performance.now();
                lastFaceTs = nextMonotonicTs(lastFaceTs);
                faceLM.detectForVideo(inputSource, lastFaceTs);
                faceSamples.push(performance.now() - fs0);
              }
              if (runHand && handLM) {
                const hs0 = performance.now();
                lastHandTs = nextMonotonicTs(lastHandTs);
                handLM.detectForVideo(inputSource, lastHandTs);
                handSamples.push(performance.now() - hs0);
              }
              const b = performance.now() - t0;
              blockSamples.push(b);
              if (b > maxBlock) maxBlock = b;
              simEmaBlock = simEmaBlock ? simEmaBlock * 0.8 + b * 0.2 : b;
              if (!staggerUsed && PERF_CONFIG.STAGGER === 'auto' && simEmaBlock > budget) {
                staggerUsed = true;
              }
            }
          }
        }

        if (usingWorker) {
          const frameMainCost = performance.now() - frameStart;
          if (frameMainCost > maxBlock) maxBlock = frameMainCost;
        }

        benchRaf = requestAnimationFrame(stepBench);
      };

      benchRaf = requestAnimationFrame(stepBench);
    });

    onProgress?.(100);

    faceSamples.sort((a, b) => a - b);
    handSamples.sort((a, b) => a - b);
    const totalSec = durationMs / 1000;
    const faceP50 = percentile(faceSamples, 0.5);
    const faceP95 = percentile(faceSamples, 0.95);
    const handP50 = percentile(handSamples, 0.5);
    const handP95 = percentile(handSamples, 0.95);
    const cameraFps = Math.round(cameraFrames / totalSec);
    const gameFps = Math.round(gameFrames / totalSec);
    const effectiveDetectHz = Math.round(detectCount / totalSec);
    const droppedPct =
      gameFrames > 0 ? Math.round((droppedFrames * 100) / gameFrames) : 0;

    const findings: Array<{ reason: string; action: string }> = [];
    if (delegateUsed === 'CPU') {
      findings.push({
        reason: 'MediaPipe đang chạy bằng CPU thay vì GPU.',
        action:
          'Bật tăng tốc phần cứng (Hardware Acceleration) trong trình duyệt, dùng Chrome/Edge bản mới hoặc cập nhật driver đồ họa.',
      });
    }
    if (!usingWorker && faceP95 + handP95 > budget * 1.5) {
      findings.push({
        reason: `Thời gian xử lý Mặt + Tay p95 (${(faceP95 + handP95).toFixed(1)}ms) vượt ngân sách ${budget}ms trên luồng chính.`,
        action:
          'Bật ưu tiên "Mượt game", chế độ Tiết kiệm pin (giảm khung hình AI xuống 256px) hoặc để chế độ tự xen kẽ Face/Hand.',
      });
    }
    if (usingWorker && effectiveDetectHz < 12 && cameraFps >= 12) {
      findings.push({
        reason: `Web Worker đang giảm tải nhưng tốc độ suy luận AI thấp (${effectiveDetectHz} Hz).`,
        action:
          'Bật chế độ Tiết kiệm pin để giảm kích thước khung gửi vào AI còn 256px và giữ ưu tiên "Mượt game".',
      });
    }
    if (cameraFps > 0 && cameraFps < 24) {
      findings.push({
        reason: `FPS camera thực tế thấp (${cameraFps} fps < 24 fps), thường do thiếu sáng nên webcam tự tăng phơi sáng.`,
        action: 'Tăng ánh sáng chiếu vào khuôn mặt hoặc chọn webcam chuẩn 30fps.',
      });
    }
    if (droppedPct > 12 && (usingWorker || faceP95 + handP95 <= budget * 1.5)) {
      findings.push({
        reason: `% khung game rớt cao (${droppedPct}%) dù đã tách suy luận AI.`,
        action:
          'Tắt hiển thị khung xương trên camera, bật Tiết kiệm pin hoặc đóng bớt tab trình duyệt nặng khác.',
      });
    }

    let verdict: 'Tốt' | 'Chấp nhận được' | 'Nặng' = 'Tốt';
    if (droppedPct > 20 || maxBlock > 40 || (effectiveDetectHz < 12 && cameraFps >= 12)) {
      verdict = 'Nặng';
    } else if (droppedPct > 8 || findings.length > 0) {
      verdict = 'Chấp nhận được';
    }

    if (findings.length === 0) {
      findings.push({
        reason: usingWorker
          ? 'MediaPipe chạy mượt trong Web Worker nền và khung hình game đạt mục tiêu ổn định.'
          : 'Thời gian nhận diện ổn định và khung hình game đạt mục tiêu mượt.',
        action: 'Không cần chỉnh thêm — có thể chơi ngay ở cấu hình hiện tại.',
      });
    }

    return {
      durationMs,
      delegate: delegateUsed,
      faceP50,
      faceP95,
      handP50,
      handP95,
      effectiveDetectHz,
      cameraFps,
      gameFps,
      droppedPct,
      maxBlockMs: Math.round(maxBlock * 10) / 10,
      longTaskCount,
      staggerUsed,
      workerActive: usingWorker,
      workerStatus: usingWorker ? 'active' : 'fallback',
      workerFallbackReason,
      workerSelfTestMs,
      verdict,
      findings,
    };
  } finally {
    benchmarkActive = false;
    stopLongTaskObserver();
    releaseCamera();
    if (wasRunning) {
      start();
    }
  }
}

let staticEvalBusy = false;

export async function evaluateImage(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap
): Promise<StaticImageEvalResult> {
  while (staticEvalBusy) {
    await new Promise<void>((r) => window.setTimeout(r, 12));
  }
  staticEvalBusy = true;
  try {
    if (!isModelReady()) {
      await init();
    }

    const rawW =
      source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const rawH =
      source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    if (!rawW || !rawH) {
      throw new Error('Ảnh không có kích thước hợp lệ.');
    }

    let waitTicks = 0;
    while (busy && waitTicks < 30) {
      await new Promise<void>((r) => window.setTimeout(r, 10));
      waitTicks += 1;
    }

    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const tw = Math.max(64, Math.round(rawW * scale));
    const th = Math.max(64, Math.round(rawH * scale));

    const evalCanvas = document.createElement('canvas');
    evalCanvas.width = tw;
    evalCanvas.height = th;
    const evalCtx = evalCanvas.getContext('2d');
    if (!evalCtx) {
      throw new Error('Không khởi tạo được canvas đọc ảnh.');
    }
    evalCtx.drawImage(source, 0, 0, tw, th);

    // Canvas rỗng 64x64 để xóa ROI tracking cũ của VIDEO mode
    const resetCanvas = document.createElement('canvas');
    resetCanvas.width = 64;
    resetCanvas.height = 64;
    const resetCtx = resetCanvas.getContext('2d');
    if (resetCtx) {
      resetCtx.fillStyle = '#181820';
      resetCtx.fillRect(0, 0, 64, 64);
    }

    const tStart = performance.now();
    let fr: FaceResultLike = null;
    let hr: HandResultLike = null;

    if (usingWorker) {
      const resetBmp = await createImageBitmap(resetCanvas);
      await detectInPoseWorker(resetBmp, true, true, performance.now());

      const bmp1 = await createImageBitmap(evalCanvas);
      const r1 = await detectInPoseWorker(bmp1, true, true, performance.now());
      fr = r1.fr;
      hr = r1.hr;

      const bmp2 = await createImageBitmap(evalCanvas);
      const r2 = await detectInPoseWorker(bmp2, true, true, performance.now());
      if (r2.fr?.faceLandmarks?.length || !fr?.faceLandmarks?.length) {
        fr = r2.fr;
      }
      if (r2.hr?.landmarks?.length || !hr?.landmarks?.length) {
        hr = r2.hr;
      }
    } else if (faceLM || handLM) {
      if (faceLM) {
        lastFaceTs = nextMonotonicTs(lastFaceTs);
        faceLM.detectForVideo(resetCanvas, lastFaceTs);
      }
      if (handLM) {
        lastHandTs = nextMonotonicTs(lastHandTs);
        handLM.detectForVideo(resetCanvas, lastHandTs);
      }

      if (faceLM) {
        lastFaceTs = nextMonotonicTs(lastFaceTs);
        fr = faceLM.detectForVideo(evalCanvas, lastFaceTs);
        lastFaceTs = nextMonotonicTs(lastFaceTs);
        const fr2 = faceLM.detectForVideo(evalCanvas, lastFaceTs);
        if (fr2?.faceLandmarks?.length || !fr?.faceLandmarks?.length) {
          fr = fr2;
        }
      }
      if (handLM) {
        lastHandTs = nextMonotonicTs(lastHandTs);
        hr = handLM.detectForVideo(evalCanvas, lastHandTs);
        lastHandTs = nextMonotonicTs(lastHandTs);
        const hr2 = handLM.detectForVideo(evalCanvas, lastHandTs);
        if (hr2?.landmarks?.length || !hr?.landmarks?.length) {
          hr = hr2;
        }
      }
    } else {
      throw new Error('Model nhận diện chưa sẵn sàng.');
    }

    const prevAspect = ASPECT;
    ASPECT = tw / th;
    try {
      const effectiveMode: PoseMode =
        currentMode === 'knn' && !datasetLoaded ? 'rule' : currentMode;
      const needKnn = effectiveMode !== 'rule' && datasetLoaded;
      const ex = extract(fr, hr, false, needKnn);

      const ruleF = ex.face ? faceScores(ex.bl, ex.face, {}) : { ...ZERO_FACE };
      const ruleH = handScores(ex, {});

      let kf: { scores: Record<string, number>; nearest: number } | null = null;
      let kh: { scores: Record<string, number>; nearest: number } | null = null;
      if (needKnn) {
        kf = ex.blVec ? knnScores(ex.blVec, dataset.face, C.KNN_K) : null;
        kh = knnScores(handVec(ex), dataset.hand, C.KNN_K);
      }

      const fs = combine(ruleF, kf, FACE_KEYS, effectiveMode, {});
      const hs = combine(ruleH, kh, HAND_KEYS, effectiveMode, {});
      const [poseId, bestScore] = decidePose(fs, hs, null);

      const poses = {} as Record<PoseId, StaticPoseBreakdown>;
      for (const pid of [1, 2, 3, 4, 5] as PoseId[]) {
        const def = PD[pid];
        const f = fs[def.face] ?? 0;
        const h = def.hand ? (hs[def.hand] ?? 0) : null;
        const faceThr = thrOf(def.face);
        const handThr = def.hand ? thrOf(def.hand) : 0;
        const faceOk = f >= faceThr;
        const handOk = def.hand ? (h ?? 0) >= handThr : true;
        const passed = faceOk && handOk;
        const score = def.hand
          ? Math.sqrt(Math.max(0, f) * Math.max(0, h ?? 0))
          : f;
        poses[pid] = {
          score,
          face: f,
          hand: h,
          faceThr,
          handThr,
          faceOk,
          handOk,
          passed,
        };
      }

      const facePoints: Array<{ x: number; y: number }> = [];
      if (ex.face) {
        for (const i of [13, 14, 0, 17, 61, 291, 234, 454, 152, 10]) {
          const p = ex.face[i];
          if (p) facePoints.push({ x: p.x, y: p.y });
        }
      }
      const handPoints = ex.infos.map((info) =>
        info.lm.map((p) => ({ x: p.x, y: p.y }))
      );

      return {
        poseId,
        bestScore,
        hasFace: ex.face !== null,
        handCount: ex.infos.length,
        poses,
        mode: effectiveMode,
        threshold: C.THRESHOLD,
        delegate: delegateUsed,
        workerActive: usingWorker,
        processingMs: Math.round(performance.now() - tStart),
        facePoints,
        handPoints,
      };
    } finally {
      ASPECT = prevAspect;
    }
  } finally {
    staticEvalBusy = false;
  }
}

export const poseEngine = {
  init,
  startCamera,
  stopCamera,
  retainCamera,
  releaseCamera,
  getCameraStream,
  start,
  stop,
  setTarget,
  reset,
  setOptions,
  loadDataset,
  subscribe,
  setSkeletonCanvas,
  getHoldFrames,
  getDatasetCounts,
  getEngineStatus,
  getSettingsSnapshot,
  isModelReady,
  runBenchmark,
  evaluateImage,
  thrOf,
  FACE_KEYS,
  HAND_KEYS,
  PD,
};
