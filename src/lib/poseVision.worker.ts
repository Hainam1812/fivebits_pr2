import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
} from '@mediapipe/tasks-vision';

// Lọc log INFO/WARNING vô hại từ TFLite XNNPACK đẩy ra console.error trong Worker
const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const first = typeof args[0] === 'string' ? args[0] : '';
  if (
    /Created TensorFlow Lite XNNPACK delegate|^\s*(INFO|WARNING):\s*(Created TensorFlow Lite|Feedback manager|All log messages before absl|GL version|Graph successfully)/i.test(
      first
    )
  ) {
    return;
  }
  origConsoleError(...args);
};

interface WorkerGlobalShim {
  importScripts?: (...urls: string[]) => void;
  import?: (url: string) => Promise<void>;
  ModuleFactory?: unknown;
}

interface InitMessage {
  type: 'init';
  wasmUrl: string;
  faceModel: string;
  handModel: string;
  minDetectConf: number;
  minTrackConf: number;
}

interface DetectMessage {
  type: 'detect';
  reqId: number;
  bitmap: ImageBitmap;
  runFace: boolean;
  runHand: boolean;
}

interface DisposeMessage {
  type: 'dispose';
}

type WorkerInboundMessage = InitMessage | DetectMessage | DisposeMessage;

let faceLM: FaceLandmarker | null = null;
let handLM: HandLandmarker | null = null;
let lastFaceTs = 0;
let lastHandTs = 0;
let delegateUsed: 'GPU' | 'CPU' = 'GPU';
let shimInstalled = false;

function nextTs(prev: number): number {
  return Math.max(prev + 1, Math.floor(performance.now()));
}

function isCspEvalError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    err instanceof EvalError ||
    /unsafe-eval|content security policy|csp|eval|function/i.test(msg)
  );
}

/**
 * Kiểm tra xem trình duyệt/CSP có cho phép eval / new Function trong Worker hay không,
 * đồng thời cài đặt shim `self.import` + `self.importScripts` để nạp `vision_wasm_internal.js`
 * bên trong ES Module Worker (?worker&inline).
 */
function ensureModuleWorkerImportShim(): void {
  // Kiểm tra quyền eval / new Function trước khi tải WASM
  try {
    const probe = new Function('return 1') as () => number;
    if (probe() !== 1) {
      throw new Error('Probe mismatch');
    }
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `[CSP_EVAL_BLOCKED] Trình duyệt/CSP chặn eval/new Function trong ES Module Worker (${detail}).`
    );
  }

  if (shimInstalled) return;
  const g = self as unknown as WorkerGlobalShim;

  const execClassicScriptSync = (url: string): void => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send();

    if (!(xhr.status >= 200 && xhr.status < 300) && !(xhr.status === 0 && xhr.responseText)) {
      throw new Error(
        `Không tải được script WASM (${xhr.status || 'network error'}): ${url}`
      );
    }

    const source = `${xhr.responseText}\n;if (typeof ModuleFactory !== "undefined") { self.ModuleFactory = ModuleFactory; }`;
    try {
      const fn = new Function(source);
      fn();
    } catch (err: unknown) {
      if (isCspEvalError(err)) {
        const detail = err instanceof Error ? err.message : String(err);
        throw new Error(
          `[CSP_EVAL_BLOCKED] Trình duyệt/CSP chặn eval/new Function khi nạp vision_wasm_internal.js (${detail}).`
        );
      }
      throw err;
    }
  };

  if (typeof g.importScripts !== 'function') {
    g.importScripts = (...urls: string[]) => {
      for (let i = 0; i < urls.length; i++) {
        execClassicScriptSync(String(urls[i]));
      }
    };
  }

  // Cung cấp thêm shim `self.import` cho luồng nạp script WASM trong ES Module Worker
  if (typeof g.import !== 'function') {
    g.import = async (url: string) => {
      execClassicScriptSync(String(url));
    };
  }

  shimInstalled = true;
}

async function createModels(
  fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  delegate: 'GPU' | 'CPU',
  cfg: InitMessage
): Promise<void> {
  faceLM = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: cfg.faceModel, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    minFaceDetectionConfidence: cfg.minDetectConf,
    minFacePresenceConfidence: cfg.minDetectConf,
    minTrackingConfidence: cfg.minTrackConf,
  });

  handLM = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: cfg.handModel, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: cfg.minDetectConf,
    minHandPresenceConfidence: cfg.minDetectConf,
    minTrackingConfidence: cfg.minTrackConf,
  });
}

function warmupModels(): void {
  if (!faceLM || !handLM || typeof OffscreenCanvas === 'undefined') return;
  try {
    const c = new OffscreenCanvas(64, 64);
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#181820';
      ctx.fillRect(0, 0, 64, 64);
    }
    for (let i = 0; i < 4; i++) {
      lastFaceTs = nextTs(lastFaceTs);
      faceLM.detectForVideo(c, lastFaceTs);
      lastHandTs = nextTs(lastHandTs);
      handLM.detectForVideo(c, lastHandTs);
    }
  } catch {
    // Bỏ qua lỗi warm-up nhẹ; khung tự kiểm tra sẽ xác nhận khả năng suy luận thật
  }
}

function closeModels(): void {
  try {
    faceLM?.close?.();
  } catch {
    // ignore
  }
  try {
    handLM?.close?.();
  } catch {
    // ignore
  }
  faceLM = null;
  handLM = null;
}

self.onmessage = async (ev: MessageEvent<WorkerInboundMessage>) => {
  const msg = ev.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'init') {
    try {
      ensureModuleWorkerImportShim();
      const fileset = await FilesetResolver.forVisionTasks(msg.wasmUrl);
      try {
        delegateUsed = 'GPU';
        await createModels(fileset, 'GPU', msg);
      } catch {
        closeModels();
        delegateUsed = 'CPU';
        await createModels(fileset, 'CPU', msg);
      }
      warmupModels();
      self.postMessage({ type: 'models-ready', delegateUsed });
    } catch (err: unknown) {
      closeModels();
      const errorText = err instanceof Error ? err.message : String(err);
      self.postMessage({
        type: 'init-error',
        error: errorText,
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    const { reqId, bitmap, runFace, runHand } = msg;
    let frOut: {
      faceLandmarks: unknown[];
      faceBlendshapes: unknown[];
    } | null = null;
    let hrOut: {
      landmarks: unknown[];
      worldLandmarks: unknown[];
      handedness: unknown[];
    } | null = null;
    let faceMs = 0;
    let handMs = 0;

    try {
      if (bitmap) {
        if (runFace && faceLM) {
          const fs0 = performance.now();
          lastFaceTs = nextTs(lastFaceTs);
          const fr = faceLM.detectForVideo(bitmap, lastFaceTs);
          faceMs = performance.now() - fs0;
          if (fr) {
            frOut = {
              faceLandmarks: fr.faceLandmarks || [],
              faceBlendshapes: fr.faceBlendshapes || [],
            };
          }
        }
        if (runHand && handLM) {
          const hs0 = performance.now();
          lastHandTs = nextTs(lastHandTs);
          const hr = handLM.detectForVideo(bitmap, lastHandTs);
          handMs = performance.now() - hs0;
          if (hr) {
            hrOut = {
              landmarks: hr.landmarks || [],
              worldLandmarks: hr.worldLandmarks || [],
              handedness: hr.handedness || [],
            };
          }
        }
      }

      self.postMessage({
        type: 'result',
        reqId,
        runFace,
        runHand,
        fr: frOut,
        hr: hrOut,
        faceMs,
        handMs,
      });
    } catch (err: unknown) {
      self.postMessage({
        type: 'detect-error',
        reqId,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        try {
          bitmap.close();
        } catch {
          // ignore
        }
      }
    }
    return;
  }

  if (msg.type === 'dispose') {
    closeModels();
  }
};
