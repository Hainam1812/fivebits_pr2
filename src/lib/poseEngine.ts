import * as mpVision from '@mediapipe/tasks-vision';
import { POSE_CONFIG } from '../config';
import type {
  DatasetCounts,
  DatasetLoadResult,
  PoseEngineSnapshot,
  PoseId,
  PoseMode,
  PoseSettings,
} from '../types';

export const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
export const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
export const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';
export const POSE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

const POSE_ONLY_WHEN_NEEDED = true;

interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

// =====================================================================
// ===================== CHỈNH HỆ SỐ Ở ĐÂY =============================
// =====================================================================
export const C: {
  THRESHOLD: number;
  CLASS_THR_OFFSET: Record<string, number>;
  SMOOTH_ALPHA: number;
  KNN_K: number;
  HOLD: Record<number, number>;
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
  HANDS_TO_HEAD: [number, number];
  HEAD_MIN_HEIGHT: [number, number];
  POSE_WRIST_MIN_HEIGHT: [number, number];
  ONE_HAND_BEHIND_HEAD_FACTOR: number;
  POSE_WRIST_TO_HEAD: [number, number];
  POSE_ELBOW_RAISE: [number, number];
  POSE_BASED_FACTOR: number;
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
  SMOOTH_ALPHA: 0.5, // làm mượt điểm (nhỏ = mượt hơn nhưng trễ hơn)
  KNN_K: POSE_CONFIG.KNN_K,

  // Số frame liên tiếp phải đúng thì mới công nhận từng pose
  HOLD: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 4 }, // Pose 5 (nhíu mày) chỉ cần 4 frame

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

  HANDS_TO_HEAD: [0.60, 0.20], // Pose 1: khoảng cách bất kỳ điểm nào của bàn tay tới tai/đỉnh đầu (xa, gần)
  HEAD_MIN_HEIGHT: [-0.15, 0.10], // Pose 1: điểm cao nhất của bàn tay so với đường mắt / bề rộng mặt (<=lo: 0, >=hi: 1)
  POSE_WRIST_MIN_HEIGHT: [-0.35, -0.05], // Pose 1 (PoseLandmarker): cổ tay so với đường mắt
  ONE_HAND_BEHIND_HEAD_FACTOR: 0.5, // Pose 1 chỉ thấy 1 tay (tay kia bị che) -> nhân hệ số này
  POSE_WRIST_TO_HEAD: [0.90, 0.40], // Pose 1 (PoseLandmarker): cổ tay tới tai/đỉnh đầu
  POSE_ELBOW_RAISE: [0.00, 0.40], // Pose 1 (PoseLandmarker): khuỷu tay cao hơn vai bao nhiêu / bề rộng mặt
  POSE_BASED_FACTOR: 0.95,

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
export const PD: Record<PoseId, { name: string; face: string; hand: string }> = {
  1: { name: 'Ngạc nhiên + 2 tay sau đầu', face: 'surprise', hand: 'hands_behind_head' },
  2: { name: 'Im lặng + 1 ngón tay lên miệng', face: 'silent', hand: 'finger_mouth' },
  3: { name: 'Cười thấy răng + tay alo', face: 'smile_teeth', hand: 'phone_hand' },
  4: { name: 'Chắp tay + nhắm 2 mắt', face: 'eyes_closed', hand: 'prayer' },
  5: { name: 'Nhíu mày + nắm đấm (ready)', face: 'frown', hand: 'fight_fists' },
};
export const BG = { name: 'Nền', face: 'neutral', hand: 'none' }; // lớp phụ giúp KNN biết "không phải pose nào"
export const FACE_KEYS = ['surprise', 'silent', 'smile_teeth', 'eyes_closed', 'frown'] as const;
export const HAND_KEYS = ['hands_behind_head', 'finger_mouth', 'phone_hand', 'prayer', 'fight_fists'] as const;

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
const meanPoint = (lm: LandmarkPoint[]) => ({
  x: mean(lm.map((p) => p.x)),
  y: mean(lm.map((p) => p.y)),
});

// ----------------------------- BIỂU CẢM ------------------------------
function faceScores(bl: Record<string, number>, face: LandmarkPoint[] | null): Record<string, number> {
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
  return {
    surprise:
      0.45 * norm(g('browInnerUp'), C.SURPRISE_BROW_INNER) +
      0.45 * norm(g('jawOpen'), C.SURPRISE_JAW_OPEN) +
      0.10 * norm(eyeWide, C.SURPRISE_EYE_WIDE),
    silent: Math.min(1 - norm(g('jawOpen'), C.SILENT_JAW_OPEN), 1 - smileScore),
    smile_teeth: Math.min(smileScore, teeth),
    eyes_closed: norm(eyesClosedMin, C.EYES_CLOSED),
    frown: norm(browDown, C.FROWN),
  };
}

// ------------------------------ TAY ----------------------------------
// wrist=0 | thumb 1-4 | index 5-8 | middle 9-12 | ring 13-16 | pinky 17-20
const FINGERS = {
  index: [8, 5],
  middle: [12, 9],
  ring: [16, 13],
  pinky: [20, 17],
} as const; // [tip, mcp]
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
function smoothVal(key: string, v: number, a = 0.4) {
  const now = performance.now(),
    s = emaState[key];
  const out = s && now - s.t < 300 ? a * v + (1 - a) * s.v : v; // mất tay > 0.3s thì reset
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
  pose: LandmarkPoint[] | null;
}

// ------------- Gom toàn bộ dữ liệu 1 khung hình vào 1 object -------------
function extract(
  fr: { faceLandmarks?: LandmarkPoint[][]; faceBlendshapes?: Array<{ categories?: BlendshapeCategory[] }> } | null,
  hr: { landmarks?: LandmarkPoint[][]; worldLandmarks?: LandmarkPoint[][]; handedness?: Array<Array<{ categoryName?: string }>>; handednesses?: Array<Array<{ categoryName?: string }>> } | null,
  pr: { landmarks?: LandmarkPoint[][] } | null,
  smooth = true
): ExtractedFrame {
  const face = fr?.faceLandmarks?.[0] ?? null;
  const cats = fr?.faceBlendshapes?.[0]?.categories ?? null;
  const bl: Record<string, number> = {};
  let blVec: number[] | null = null;
  if (cats) {
    blVec = cats.map((c) => c.score);
    for (const c of cats) bl[c.categoryName] = c.score;
  }

  const hands = hr?.landmarks ?? [];
  const worlds = hr?.worldLandmarks ?? [];
  const hd = hr?.handedness ?? hr?.handednesses ?? [];
  const infos: HandInfo[] = hands.map((lm, i) => {
    const w =
      worlds[i] ??
      lm.map((p) => ({ x: p.x * ASPECT, y: p.y, z: (p.z || 0) * ASPECT }));
    const lab = hd[i]?.[0]?.categoryName ?? 'Right';
    const ext = {} as Record<FingerName, number>;
    const fold = {} as Record<FingerName, number>;
    for (const n of Object.keys(FINGERS) as FingerName[]) {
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
      label: hd[i]?.[0]?.categoryName ?? 'Right',
      ext,
      fold,
      thumb: thumbExt(w),
      center: meanPoint(lm),
      up: handUp(lm),
    };
  });
  infos.sort((a, b) => a.center.x - b.center.x); // tay bên trái ảnh trước
  const pose = pr?.landmarks?.[0] ?? null;
  return { face, bl, blVec, infos, pose };
}

// ----------- Pose 1: 2 tay sau đầu (thấy hay không thấy lòng bàn tay đều được) -----------
function headScore(ex: ExtractedFrame) {
  const { face, infos, pose } = ex;
  if (!face) return 0;
  const faceW = FW(face);
  const ears = [face[234], face[454]].sort((a, b) => a.x - b.x);
  const top = face[10];
  const midX = (ears[0].x + ears[1].x) / 2;

  // độ cao của 1 điểm so với đường mắt, đo dọc theo trục dọc của MẶT (cằm -> đỉnh đầu)
  const eyeMid = {
    x: (face[33].x + face[263].x) / 2,
    y: (face[33].y + face[263].y) / 2,
  };
  const ux = (face[10].x - face[152].x) * ASPECT,
    uy = face[10].y - face[152].y;
  const ul = Math.hypot(ux, uy) + 1e-6;
  const heightOf = (p: LandmarkPoint) =>
    ((p.x - eyeMid.x) * ASPECT * ux + (p.y - eyeMid.y) * uy) / ul / faceW;
  const topOfHand = (h: HandInfo) => Math.max(...h.lm.map(heightOf));

  const nearTo = (h: HandInfo, ear: LandmarkPoint) => {
    let best = 1e9;
    for (const p of h.lm) best = Math.min(best, dist(p, ear), dist(p, top));
    return Math.min(
      norm(best / faceW, C.HANDS_TO_HEAD),
      norm(topOfHand(h), C.HEAD_MIN_HEIGHT)
    );
  };
  let handBased = 0;
  if (infos.length >= 2) {
    handBased = Math.min(
      nearTo(infos[0], ears[0]),
      nearTo(infos[infos.length - 1], ears[1])
    );
  } else if (infos.length === 1) {
    const h = infos[0];
    handBased =
      nearTo(h, h.center.x < midX ? ears[0] : ears[1]) *
      C.ONE_HAND_BEHIND_HEAD_FACTOR;
  }

  let poseBased = 0;
  if (pose) {
    const sides = [
      [11, 13, 15],
      [12, 14, 16],
    ]
      .map(([s, e, w]) => ({ s: pose[s], e: pose[e], w: pose[w] }))
      .sort((a, b) => a.w.x - b.w.x);
    const sc = sides.map((o, i) => {
      const wr = Math.min(
        norm(
          Math.min(dist(o.w, ears[i]), dist(o.w, top)) / faceW,
          C.POSE_WRIST_TO_HEAD
        ),
        norm(heightOf(o.w), C.POSE_WRIST_MIN_HEIGHT)
      );
      const el = norm((o.s.y - o.e.y) / faceW, C.POSE_ELBOW_RAISE);
      return Math.min(wr, el);
    });
    poseBased = Math.min(...sc) * C.POSE_BASED_FACTOR;
  }
  return Math.max(handBased, poseBased);
}

// ------------------------- ĐIỂM THEO LUẬT (RULE) -------------------------
function handScores(ex: ExtractedFrame): Record<string, number> {
  const { face, infos } = ex;
  const s: Record<string, number> = {
    hands_behind_head: headScore(ex),
    finger_mouth: 0,
    phone_hand: 0,
    prayer: 0,
    fight_fists: 0,
  };
  if (!infos.length) return s;
  const faceW = face ? FW(face) : 1;
  const mouthIdx = [13, 14, 0, 17, 61, 291]; // môi trong, môi ngoài, 2 khoé miệng

  for (const h of infos) {
    const { lm, w, ext, fold, thumb } = h;

    // Pose 2: ngón trỏ duỗi, 3 ngón còn lại gập, ngón trỏ (đầu/đốt giữa/đốt gốc) sát vùng miệng
    if (face) {
      let dmin = 1e9;
      for (const fi of [8, 7, 6])
        for (const mi of mouthIdx) dmin = Math.min(dmin, dist(lm[fi], face[mi]));
      const near = norm(dmin / faceW, C.FINGER_TO_MOUTH);
      const shape = Math.min(
        ext.index,
        mean([fold.middle, fold.ring, fold.pinky])
      );
      s.finger_mouth = Math.max(s.finger_mouth, Math.min(shape, near));
    }

    // Pose 3: tay alo = ngón cái + ngón út duỗi và xòe, 3 ngón giữa gập
    const spread = norm(
      dist3(w[4], w[20]) / (dist3(w[5], w[17]) + 1e-6),
      C.PHONE_SPREAD
    );
    const open2 = mean([thumb, spread]);
    const fold3 = mean([fold.index, fold.middle, fold.ring]);
    s.phone_hand = Math.max(
      s.phone_hand,
      Math.min(ext.pinky, 1 - fold.pinky, open2, fold3)
    );
  }

  // Pose 5: 2 nắm đấm
  const fists = infos
    .map((h) => mean(Object.values(h.fold)))
    .sort((a, b) => b - a);
  s.fight_fists =
    fists.length >= 2 ? fists[1] : fists[0] * C.ONE_HAND_FIST_FACTOR;

  // Pose 4: chắp tay (2 tay sát nhau, hoặc chỉ thấy 1 tay vì 2 tay chồng lên nhau)
  let two = 0,
    one = 0;
  if (infos.length >= 2) {
    const a = infos[0],
      b = infos[infos.length - 1];
    const d =
      dist(a.center, b.center) / ((handSize(a.lm) + handSize(b.lm)) / 2);
    two = Math.min(
      mean(Object.values(a.ext)),
      mean(Object.values(b.ext)),
      Math.min(a.up, b.up),
      norm(d, C.PRAYER_DISTANCE)
    );
  }
  if (face) {
    const midX = (face[234].x + face[454].x) / 2;
    for (const h of infos) {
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
          Math.min(mean(Object.values(h.ext)), h.up, onAxis, below)
      );
    }
  }
  s.prayer = Math.max(two, one);
  return s;
}

// ------------------------ VECTOR ĐẶC TRƯNG CHO KNN ------------------------
// Mặt: 52 điểm blendshape.
// Tay: 2 "slot" tay (trái ảnh / phải ảnh), mỗi slot = [có tay, 60 số hình dạng, 5 số vị trí so với mặt]
//      + 7 số từ PoseLandmarker (cổ tay/khuỷu tay so với đầu).  Tay trái được lật gương để giống tay phải.
const HAND_SLOT = 1 + 60 + 5;
const POSE_FEAT = 7;
export const HAND_DIM = 2 * HAND_SLOT + POSE_FEAT;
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
  const { infos, face, pose } = ex;
  const v: number[] = [];
  const slots =
    infos.length >= 2 ? [infos[0], infos[infos.length - 1]] : [infos[0]];
  for (let i = 0; i < 2; i++) {
    if (slots[i]) v.push(...handSlotVec(slots[i], face));
    else v.push(...new Array<number>(HAND_SLOT).fill(0));
  }
  if (pose && face) {
    const faceW = FW(face);
    const ears = [face[234], face[454]].sort((a, b) => a.x - b.x);
    const sides = [
      [11, 13, 15],
      [12, 14, 16],
    ]
      .map(([s, e, w]) => ({ s: pose[s], e: pose[e], w: pose[w] }))
      .sort((a, b) => a.w.x - b.w.x);
    v.push(1);
    sides.forEach((o, i) =>
      v.push(
        ((o.w.x - ears[i].x) * ASPECT) / faceW,
        (o.w.y - ears[i].y) / faceW,
        (o.s.y - o.e.y) / faceW
      )
    );
  } else v.push(...new Array<number>(POSE_FEAT).fill(0));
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
const topOf = (sc: Record<string, number>): [string, number] =>
  Object.entries(sc).sort((a, b) => b[1] - a[1])[0];

// ------------------------- QUYẾT ĐỊNH POSE ----------------------------
function makeSmoother() {
  const v: Record<string, number> = {};
  return (d: Record<string, number>) => {
    for (const k in d)
      v[k] = k in v ? C.SMOOTH_ALPHA * d[k] + (1 - C.SMOOTH_ALPHA) * v[k] : d[k];
    return { ...v };
  };
}
function combine(
  rule: Record<string, number>,
  knn: { scores: Record<string, number>; nearest: number } | null,
  keys: readonly string[],
  mode: PoseMode
) {
  const out: Record<string, number> = {};
  for (const k of keys) {
    const r = rule[k],
      n = knn ? knn.scores[k] || 0 : null;
    if (mode === 'rule' || (mode === 'hybrid' && n === null)) out[k] = r;
    else if (mode === 'knn') out[k] = n ?? 0;
    else out[k] = (r + (n ?? 0)) / 2;
  }
  return out;
}
export const thrOf = (k: string) =>
  Math.max(0.2, C.THRESHOLD + (C.CLASS_THR_OFFSET[k] ?? 0));
function decidePose(
  fs: Record<string, number>,
  hs: Record<string, number>
): [PoseId | null, number] {
  let best: PoseId | null = null,
    bestScore = 0;
  for (const pidStr in PD) {
    const pid = Number(pidStr) as PoseId;
    const f = fs[PD[pid].face],
      h = hs[PD[pid].hand];
    if (f >= thrOf(PD[pid].face) && h >= thrOf(PD[pid].hand)) {
      const sc = Math.sqrt(f * h);
      if (sc > bestScore) {
        best = pid;
        bestScore = sc;
      }
    }
  }
  return [best, bestScore];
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
let poseLM: mpVision.PoseLandmarker | null = null;

let delegateUsed: 'GPU' | 'CPU' = 'GPU';
let gpuFallbackTriggered = false;
let poseWarning: string | null = null;
let hasLoadedModels = false;
let hasAttemptedDefaultDataset = false;
let datasetLoaded = false;

let currentMode: PoseMode = POSE_CONFIG.MODE;
let usePoseOpt: boolean = POSE_CONFIG.USE_POSE_LANDMARKER;
let lowPowerOpt = false;
let holdFramesOverride: Partial<Record<PoseId, number>> | null = null;

let targetId: PoseId | null = null;
let smoothF = makeSmoother();
let smoothH = makeSmoother();
const history: Array<PoseId | null> = [];

let sharedStream: MediaStream | null = null;
let engineVideo: HTMLVideoElement | null = null;
let cameraPromise: Promise<MediaStream> | null = null;
let cameraRetainCount = 0;
let releaseCameraTimer: number | null = null;

let running = false;
let busy = false;
let activeIntervalMs: number = POSE_CONFIG.PREDICT_INTERVAL_MS_MIMIC;
let timeSliceOpt = false;
let rafId: number | null = null;
let lastProcessAt = 0;
let adaptiveCooldownMs = 0;
let lastVideoTime = -1;
let runEpoch = 0;
let lastFaceTs = 0;
let lastHandTs = 0;
let lastPoseTs = 0;

let fpsFrameCount = 0;
let fpsWindowStart = 0;
let measuredFps = 0;

let lastExtract: ExtractedFrame | null = null;
let skeletonCanvas: HTMLCanvasElement | null = null;

let initPromise: Promise<{
  delegateUsed: 'GPU' | 'CPU';
  poseAvailable: boolean;
  poseWarning: string | null;
  hasDataset: boolean;
  counts: DatasetCounts;
}> | null = null;

const subscribers = new Set<(snap: PoseEngineSnapshot) => void>();

let logFilterInstalled = false;

function isBenignMediaPipeStderr(args: unknown[]): boolean {
  if (args.length === 0 || typeof args[0] !== 'string') return false;
  const msg = args[0];
  return (
    msg.startsWith('INFO: Created TensorFlow Lite') ||
    msg.startsWith('WARNING: All log messages before absl::InitializeLog()') ||
    /^W\d{4}\s.*Feedback manager requires a model/.test(msg)
  );
}

function installMediaPipeLogFilter(): void {
  if (logFilterInstalled || typeof console === 'undefined') return;
  logFilterInstalled = true;
  try {
    const prevError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      if (isBenignMediaPipeStderr(args)) {
        console.debug(...args);
        return;
      }
      prevError(...args);
    };
  } catch {
    // Ignore if console.error is non-configurable
  }
}

async function loadVisionModule(): Promise<VisionModule> {
  installMediaPipeLogFilter();
  if (visionMod) return visionMod;
  if (mpVision && mpVision.FilesetResolver && mpVision.FaceLandmarker && mpVision.HandLandmarker) {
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

async function ensurePose(): Promise<boolean> {
  if (poseLM) return true;
  if (!fileset) return false;
  try {
    const mod = await loadVisionModule();
    poseLM = await mod.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate: delegateUsed },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    poseWarning = null;
    return true;
  } catch (e) {
    console.warn('Không tải được PoseLandmarker', e);
    usePoseOpt = false;
    poseWarning = 'Không tải được PoseLandmarker, Pose 1 chỉ dùng HandLandmarker.';
    return false;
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
    nh = mergeInto(
      dataset.hand,
      (inc.hand as Record<string, unknown>) || {},
      HAND_DIM,
      skipped
    );
    if (loadConfig && inc.config && typeof inc.config === 'object') {
      applyConfig(inc.config as Record<string, unknown>);
    }
  } else {
    const mapped: Record<string, unknown> = {};
    for (const l in inc) mapped[LEGACY_MAP[l] ?? l] = inc[l];
    nf = mergeInto(dataset.face, mapped, FACE_DIM, skipped);
  }
  const counts = getDatasetCounts();
  datasetLoaded = counts.face > 0 || counts.hand > 0;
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
  usePose?: boolean;
} = {}): Promise<{
  delegateUsed: 'GPU' | 'CPU';
  poseAvailable: boolean;
  poseWarning: string | null;
  hasDataset: boolean;
  counts: DatasetCounts;
}> {
  if (hasLoadedModels) {
    const counts = getDatasetCounts();
    return {
      delegateUsed,
      poseAvailable: Boolean(poseLM),
      poseWarning,
      hasDataset: datasetLoaded,
      counts,
    };
  }

  if (initPromise) return initPromise;

  const { onStatus } = opts;
  if (typeof opts.usePose === 'boolean') {
    usePoseOpt = opts.usePose;
  }

  initPromise = (async () => {
    onStatus?.('Đang chuẩn bị MediaPipe... (Lần đầu tải hơi lâu)', 12);
    const mod = await loadVisionModule();
    fileset = fileset ?? (await mod.FilesetResolver.forVisionTasks(WASM_URL));

    onStatus?.('Đang tải FaceLandmarker...', 35);
    const loadWithDelegate = async (delegate: 'GPU' | 'CPU') => {
      faceLM = await mod.FaceLandmarker.createFromOptions(fileset!, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: C.MIN_DETECT_CONF,
        minFacePresenceConfidence: C.MIN_DETECT_CONF,
        minTrackingConfidence: C.MIN_TRACK_CONF,
      });
      onStatus?.('Đang tải HandLandmarker...', 62);
      handLM = await mod.HandLandmarker.createFromOptions(fileset!, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: C.MIN_DETECT_CONF,
        minHandPresenceConfidence: C.MIN_DETECT_CONF,
        minTrackingConfidence: C.MIN_TRACK_CONF,
      });
    };

    try {
      delegateUsed = 'GPU';
      gpuFallbackTriggered = false;
      await loadWithDelegate('GPU');
    } catch (err) {
      console.warn('GPU lỗi, chuyển sang CPU', err);
      delegateUsed = 'CPU';
      gpuFallbackTriggered = true;
      faceLM?.close?.();
      handLM?.close?.();
      faceLM = null;
      handLM = null;
      await loadWithDelegate('CPU');
    }

    if (usePoseOpt) {
      onStatus?.('Đang tải PoseLandmarker...', 82);
      await ensurePose();
    }

    onStatus?.('Đang kiểm tra dataset...', 94);
    await tryLoadDefaultDataset();

    hasLoadedModels = Boolean(faceLM && handLM);
    onStatus?.('Sẵn sàng!', 100);

    return {
      delegateUsed,
      poseAvailable: Boolean(poseLM),
      poseWarning,
      hasDataset: datasetLoaded,
      counts: getDatasetCounts(),
    };
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

export function isModelReady(): boolean {
  return hasLoadedModels && Boolean(faceLM && handLM);
}

export function getEngineStatus() {
  return {
    modelReady: isModelReady(),
    delegateUsed,
    gpuFallbackTriggered,
    poseAvailable: Boolean(poseLM),
    poseWarning,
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
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
    sharedStream = stream;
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
  }
}

export function getHoldFrames(poseId: PoseId): number {
  return holdFramesOverride?.[poseId] ?? C.HOLD[poseId] ?? 5;
}

export function reset(): void {
  runEpoch += 1;
  smoothF = makeSmoother();
  smoothH = makeSmoother();
  history.length = 0;
  for (const k in emaState) {
    delete emaState[k];
  }
}

export function setOptions(opts: {
  mode?: PoseMode;
  threshold?: number;
  knnK?: number;
  usePose?: boolean;
  lowPower?: boolean;
  holdFrames?: Partial<Record<PoseId, number>> | null;
}): void {
  if (opts.mode) {
    currentMode = opts.mode;
  }
  if (typeof opts.threshold === 'number' && Number.isFinite(opts.threshold)) {
    C.THRESHOLD = Math.min(0.99, Math.max(0.3, opts.threshold));
  }
  if (typeof opts.knnK === 'number' && Number.isFinite(opts.knnK)) {
    C.KNN_K = Math.min(25, Math.max(1, Math.round(opts.knnK)));
  }
  if (typeof opts.usePose === 'boolean') {
    usePoseOpt = opts.usePose;
    if (usePoseOpt && !poseLM && fileset) {
      void ensurePose();
    }
  }
  if (typeof opts.lowPower === 'boolean') {
    lowPowerOpt = opts.lowPower;
  }
  if (opts.holdFrames !== undefined) {
    holdFramesOverride = opts.holdFrames;
  }
}

export function getSettingsSnapshot(): PoseSettings {
  return {
    mode: currentMode,
    threshold: C.THRESHOLD,
    knnK: C.KNN_K,
    usePose: usePoseOpt,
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
  for (const h of ex.infos) {
    for (const p of h.lm) {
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
  if (ex.pose) {
    ctx.fillStyle = '#22c55e';
    for (const i of [11, 12, 13, 14, 15, 16]) {
      const p = ex.pose[i];
      ctx.fillRect(Math.round(p.x * W) - 4, Math.round(p.y * H) - 4, 8, 8);
    }
  }
}

export function subscribe(cb: (snap: PoseEngineSnapshot) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function yieldToNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function nextMonotonicTs(prev: number): number {
  return Math.max(prev + 1, Math.floor(performance.now()));
}

async function stepFrame(now: number): Promise<void> {
  if (!running || !faceLM || !handLM) return;
  const video = engineVideo;
  if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  if (busy) return;

  const baseInterval = lowPowerOpt
    ? Math.max(activeIntervalMs, 110)
    : activeIntervalMs;
  const effectiveInterval = timeSliceOpt
    ? Math.max(baseInterval, adaptiveCooldownMs)
    : baseInterval;
  if (now - lastProcessAt < effectiveInterval) return;

  busy = true;
  const epoch = runEpoch;
  lastProcessAt = now;
  lastVideoTime = video.currentTime;
  if (video.videoWidth > 0 && video.videoHeight > 0) {
    ASPECT = video.videoWidth / video.videoHeight;
  }

  let syncWorkMs = 0;

  try {
    const faceStart = performance.now();
    lastFaceTs = nextMonotonicTs(lastFaceTs);
    const fr = faceLM.detectForVideo(video, lastFaceTs);
    const faceMs = performance.now() - faceStart;
    syncWorkMs += faceMs;

    if (timeSliceOpt && faceMs >= 4) {
      await yieldToNextFrame();
      if (!running || epoch !== runEpoch || !faceLM || !handLM || video.readyState < 2) {
        return;
      }
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        ASPECT = video.videoWidth / video.videoHeight;
      }
    }

    const handStart = performance.now();
    lastHandTs = nextMonotonicTs(lastHandTs);
    const hr = handLM.detectForVideo(video, lastHandTs);
    const handMs = performance.now() - handStart;
    syncWorkMs += handMs;

    const needPose =
      usePoseOpt &&
      !lowPowerOpt &&
      poseLM !== null &&
      (!POSE_ONLY_WHEN_NEEDED || targetId === 1);

    let pr: { landmarks?: LandmarkPoint[][] } | null = null;
    if (needPose) {
      if (timeSliceOpt) {
        await yieldToNextFrame();
        if (!running || epoch !== runEpoch || video.readyState < 2) {
          return;
        }
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          ASPECT = video.videoWidth / video.videoHeight;
        }
      }
      const activePoseLM = poseLM;
      if (activePoseLM) {
        const poseStart = performance.now();
        lastPoseTs = nextMonotonicTs(lastPoseTs);
        pr = activePoseLM.detectForVideo(video, lastPoseTs);
        syncWorkMs += performance.now() - poseStart;
      }
    }

    const postStart = performance.now();
    const ex = extract(fr, hr, pr);
    lastExtract = ex;

    // --- điểm theo luật ---
    const ruleF = ex.face ? faceScores(ex.bl, ex.face) : ZERO_FACE;
    const ruleH = handScores(ex);

    // --- điểm theo KNN ---
    const k = C.KNN_K;
    const kf = ex.blVec ? knnScores(ex.blVec, dataset.face, k) : null;
    const kh = knnScores(handVec(ex), dataset.hand, k);

    const fs = smoothF(combine(ruleF, kf, FACE_KEYS, currentMode));
    const hs = smoothH(combine(ruleH, kh, HAND_KEYS, currentMode));
    const [pid, bestScore] = decidePose(fs, hs);

    history.push(pid);
    if (history.length > 10) history.shift();
    let stable: PoseId | null = null;
    if (pid) {
      const n = getHoldFrames(pid);
      if (history.length >= n && history.slice(-n).every((p) => p === pid)) {
        stable = pid;
      }
    }

    if (skeletonCanvas) {
      drawOverlayToCanvas(skeletonCanvas, lastExtract);
    }

    syncWorkMs += performance.now() - postStart;
    const inferMs = Math.round(syncWorkMs);

    const finishedAt = performance.now();
    if (timeSliceOpt) {
      lastProcessAt = finishedAt;
      adaptiveCooldownMs = Math.min(200, Math.round(syncWorkMs * 0.85));
    }

    fpsFrameCount += 1;
    if (fpsWindowStart === 0) fpsWindowStart = finishedAt;
    const elapsedFps = finishedAt - fpsWindowStart;
    if (elapsedFps >= 500) {
      measuredFps = Math.round((fpsFrameCount * 1000) / elapsedFps);
      fpsFrameCount = 0;
      fpsWindowStart = finishedAt;
    }

    let targetFace = 0;
    let targetHand = 0;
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
      targetHand = hs[def.hand] ?? 0;
      targetFaceThr = thrOf(def.face);
      targetHandThr = thrOf(def.hand);
      targetScore = Math.sqrt(Math.max(0, targetFace) * Math.max(0, targetHand));
      faceOk = targetFace >= targetFaceThr;
      handOk = targetHand >= targetHandThr;
      passedRaw = pid === targetId;
      passed = stable === targetId;
      holdNeeded = getHoldFrames(targetId);
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i] === targetId) streak += 1;
        else break;
      }
      streak = Math.min(streak, holdNeeded);
    }

    const faceKnn: Record<string, number | null> = {};
    for (const key of FACE_KEYS) {
      faceKnn[key] = kf ? (kf.scores[key] ?? 0) : null;
    }
    const handKnn: Record<string, number | null> = {};
    for (const key of HAND_KEYS) {
      handKnn[key] = kh ? (kh.scores[key] ?? 0) : null;
    }

    const snap: PoseEngineSnapshot = {
      hasFace: Boolean(ex.face),
      handCount: ex.infos.length,
      hasPose: Boolean(ex.pose),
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
        passedRaw,
        passed,
      },
      scores: {
        faceFinal: fs,
        faceRule: ruleF,
        faceKnn,
        handFinal: hs,
        handRule: ruleH,
        handKnn,
        knnFaceTop: kf ? topOf(kf.scores) : null,
        knnHandTop: kh ? topOf(kh.scores) : null,
        knnActive: Boolean(kf || kh),
      },
      inferMs,
      fps: measuredFps,
      mode: currentMode,
      threshold: C.THRESHOLD,
      delegateUsed,
      poseAvailable: Boolean(poseLM),
      usePose: usePoseOpt,
      lowPower: lowPowerOpt,
    };

    subscribers.forEach((cb) => {
      try {
        cb(snap);
      } catch {
        // Ignore subscriber exception
      }
    });
  } catch {
    // Bỏ qua lỗi frame đơn lẻ để giữ vòng lặp ổn định
  } finally {
    busy = false;
  }
}

function tick(now: number): void {
  if (!running) return;
  void stepFrame(now);
  rafId = requestAnimationFrame(tick);
}

export function start(opts: { intervalMs?: number; timeSlice?: boolean } = {}): void {
  activeIntervalMs = Math.max(
    16,
    opts.intervalMs ?? POSE_CONFIG.PREDICT_INTERVAL_MS_MIMIC
  );
  timeSliceOpt = Boolean(opts.timeSlice);
  adaptiveCooldownMs = 0;
  if (running) return;
  running = true;
  lastProcessAt = 0;
  fpsFrameCount = 0;
  fpsWindowStart = 0;
  rafId = requestAnimationFrame(tick);
}

export function stop(): void {
  running = false;
  runEpoch += 1;
  adaptiveCooldownMs = 0;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (skeletonCanvas) {
    const ctx = skeletonCanvas.getContext('2d');
    ctx?.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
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
  thrOf,
  FACE_KEYS,
  HAND_KEYS,
  PD,
};
