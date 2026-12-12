import type * as mpVision from '@mediapipe/tasks-vision';

export interface WorkerDetectResult {
  runFace: boolean;
  runHand: boolean;
  fr: mpVision.FaceLandmarkerResult | null;
  hr: mpVision.HandLandmarkerResult | null;
  faceMs: number;
  handMs: number;
  frameT: number;
}

const VISION_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const VISION_ESM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';

function buildWorkerSource(): string {
  return `
    (function () {
      var origError = console.error.bind(console);
      console.error = function () {
        var first = typeof arguments[0] === 'string' ? arguments[0] : '';
        if (/Created TensorFlow Lite XNNPACK delegate|^\\s*(INFO|WARNING):\\s*(Created TensorFlow Lite|Feedback manager|All log messages before absl|GL version|Graph successfully)/i.test(first)) {
          return;
        }
        origError.apply(console, arguments);
      };

      var faceLM = null;
      var handLM = null;
      var lastFaceTs = 0;
      var lastHandTs = 0;
      var delegateUsed = 'GPU';

      function nextTs(prev) {
        return Math.max(prev + 1, Math.floor(performance.now()));
      }

      async function loadMod() {
        try {
          return await import(${JSON.stringify(VISION_BUNDLE_URL)});
        } catch (e) {
          return await import(${JSON.stringify(VISION_ESM_URL)});
        }
      }

      async function createModels(mod, fileset, delegate, cfg) {
        faceLM = await mod.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: cfg.faceModel, delegate: delegate },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: cfg.minDetectConf,
          minFacePresenceConfidence: cfg.minDetectConf,
          minTrackingConfidence: cfg.minTrackConf,
        });
        handLM = await mod.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: cfg.handModel, delegate: delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: cfg.minDetectConf,
          minHandPresenceConfidence: cfg.minDetectConf,
          minTrackingConfidence: cfg.minTrackConf,
        });
      }

      function warmup() {
        if (!faceLM || !handLM || typeof OffscreenCanvas === 'undefined') return;
        try {
          var c = new OffscreenCanvas(64, 64);
          var ctx = c.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#181820';
            ctx.fillRect(0, 0, 64, 64);
          }
          for (var i = 0; i < 4; i++) {
            lastFaceTs = nextTs(lastFaceTs);
            faceLM.detectForVideo(c, lastFaceTs);
            lastHandTs = nextTs(lastHandTs);
            handLM.detectForVideo(c, lastHandTs);
          }
        } catch (e) {
          // Ignore warmup failure
        }
      }

      self.onmessage = async function (ev) {
        var msg = ev.data;
        if (!msg || !msg.type) return;

        if (msg.type === 'init') {
          try {
            var mod = await loadMod();
            var fileset = await mod.FilesetResolver.forVisionTasks(msg.wasmUrl);
            try {
              delegateUsed = 'GPU';
              await createModels(mod, fileset, 'GPU', msg);
            } catch (gpuErr) {
              if (faceLM && faceLM.close) faceLM.close();
              if (handLM && handLM.close) handLM.close();
              faceLM = null;
              handLM = null;
              delegateUsed = 'CPU';
              await createModels(mod, fileset, 'CPU', msg);
            }
            warmup();
            self.postMessage({ type: 'ready', delegateUsed: delegateUsed });
          } catch (err) {
            self.postMessage({
              type: 'init-error',
              error: err && err.message ? err.message : String(err),
            });
          }
          return;
        }

        if (msg.type === 'detect') {
          var reqId = msg.reqId;
          var bitmap = msg.bitmap;
          var runFace = Boolean(msg.runFace);
          var runHand = Boolean(msg.runHand);
          var frameT = typeof msg.frameT === 'number' ? msg.frameT : 0;
          var frOut = null;
          var hrOut = null;
          var faceMs = 0;
          var handMs = 0;

          try {
            if (bitmap) {
              if (runFace && faceLM) {
                var fs0 = performance.now();
                lastFaceTs = nextTs(lastFaceTs);
                var fr = faceLM.detectForVideo(bitmap, lastFaceTs);
                faceMs = performance.now() - fs0;
                if (fr) {
                  frOut = {
                    faceLandmarks: fr.faceLandmarks || [],
                    faceBlendshapes: fr.faceBlendshapes || [],
                  };
                }
              }
              if (runHand && handLM) {
                var hs0 = performance.now();
                lastHandTs = nextTs(lastHandTs);
                var hr = handLM.detectForVideo(bitmap, lastHandTs);
                handMs = performance.now() - hs0;
                if (hr) {
                  hrOut = {
                    landmarks: hr.landmarks || [],
                    worldLandmarks: hr.worldLandmarks || [],
                    handedness: hr.handedness || hr.handednesses || [],
                  };
                }
              }
            }
            self.postMessage({
              type: 'result',
              reqId: reqId,
              runFace: runFace,
              runHand: runHand,
              fr: frOut,
              hr: hrOut,
              faceMs: faceMs,
              handMs: handMs,
              frameT: frameT,
            });
          } catch (err) {
            self.postMessage({
              type: 'detect-error',
              reqId: reqId,
              error: err && err.message ? err.message : String(err),
            });
          } finally {
            if (bitmap && bitmap.close) {
              try { bitmap.close(); } catch (e) {}
            }
          }
          return;
        }

        if (msg.type === 'dispose') {
          try { if (faceLM && faceLM.close) faceLM.close(); } catch (e) {}
          try { if (handLM && handLM.close) handLM.close(); } catch (e) {}
          faceLM = null;
          handLM = null;
        }
      };
    })();
  `;
}

let worker: Worker | null = null;
let blobUrl: string | null = null;
let ready = false;
let nextReqId = 1;
let fallbackCanvas: HTMLCanvasElement | null = null;
let resizeOptionsSupported: boolean | null = null;

const pending = new Map<
  number,
  {
    resolve: (res: WorkerDetectResult) => void;
    reject: (err: Error) => void;
  }
>();

export function canUsePoseWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function'
  );
}

export function isPoseWorkerReady(): boolean {
  return ready && worker !== null;
}

export function disposePoseWorker(): void {
  ready = false;
  if (worker) {
    try {
      worker.postMessage({ type: 'dispose' });
      worker.terminate();
    } catch {
      // ignore
    }
    worker = null;
  }
  if (blobUrl) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
    blobUrl = null;
  }
  pending.forEach((p) => p.reject(new Error('Worker disposed')));
  pending.clear();
}

export async function initPoseWorker(opts: {
  wasmUrl: string;
  faceModel: string;
  handModel: string;
  minDetectConf: number;
  minTrackConf: number;
}): Promise<{ ok: true; delegateUsed: 'GPU' | 'CPU' } | { ok: false; reason: string }> {
  if (!canUsePoseWorker()) {
    return { ok: false, reason: 'Trình duyệt không hỗ trợ OffscreenCanvas/Worker.' };
  }

  disposePoseWorker();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (
      res: { ok: true; delegateUsed: 'GPU' | 'CPU' } | { ok: false; reason: string }
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!res.ok) {
        disposePoseWorker();
      }
      resolve(res);
    };

    const timer = window.setTimeout(() => {
      finish({ ok: false, reason: 'Worker init timeout' });
    }, 22000);

    try {
      const blob = new Blob([buildWorkerSource()], { type: 'text/javascript' });
      blobUrl = URL.createObjectURL(blob);
      const w = new Worker(blobUrl);
      worker = w;

      w.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as {
          type?: string;
          delegateUsed?: 'GPU' | 'CPU';
          error?: string;
          reqId?: number;
          runFace?: boolean;
          runHand?: boolean;
          fr?: mpVision.FaceLandmarkerResult | null;
          hr?: mpVision.HandLandmarkerResult | null;
          faceMs?: number;
          handMs?: number;
          frameT?: number;
        };
        if (!msg || !msg.type) return;

        if (msg.type === 'ready') {
          ready = true;
          finish({ ok: true, delegateUsed: msg.delegateUsed === 'CPU' ? 'CPU' : 'GPU' });
          return;
        }

        if (msg.type === 'init-error') {
          finish({ ok: false, reason: msg.error ?? 'Worker init failed' });
          return;
        }

        if (msg.type === 'result' && typeof msg.reqId === 'number') {
          const entry = pending.get(msg.reqId);
          if (entry) {
            pending.delete(msg.reqId);
            entry.resolve({
              runFace: Boolean(msg.runFace),
              runHand: Boolean(msg.runHand),
              fr: msg.fr ?? null,
              hr: msg.hr ?? null,
              faceMs: msg.faceMs ?? 0,
              handMs: msg.handMs ?? 0,
              frameT: typeof msg.frameT === 'number' ? msg.frameT : performance.now(),
            });
          }
          return;
        }

        if (msg.type === 'detect-error' && typeof msg.reqId === 'number') {
          const entry = pending.get(msg.reqId);
          if (entry) {
            pending.delete(msg.reqId);
            entry.reject(new Error(msg.error ?? 'Worker detect failed'));
          }
        }
      };

      w.onerror = (err) => {
        if (!settled) {
          finish({ ok: false, reason: err?.message || 'Worker error' });
        } else {
          pending.forEach((p) => p.reject(new Error('Worker runtime error')));
          pending.clear();
        }
      };

      w.postMessage({
        type: 'init',
        wasmUrl: opts.wasmUrl,
        faceModel: opts.faceModel,
        handModel: opts.handModel,
        minDetectConf: opts.minDetectConf,
        minTrackConf: opts.minTrackConf,
      });
    } catch (err: unknown) {
      finish({
        ok: false,
        reason: err instanceof Error ? err.message : 'Cannot spawn Worker',
      });
    }
  });
}

export async function captureDownscaledBitmap(
  video: HTMLVideoElement,
  maxWidth: number
): Promise<ImageBitmap> {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const targetW = Math.min(vw, maxWidth);
  const targetH = Math.max(120, Math.round(targetW * (vh / vw)));

  if (resizeOptionsSupported !== false) {
    try {
      const bmp = await createImageBitmap(video, {
        resizeWidth: targetW,
        resizeHeight: targetH,
        resizeQuality: 'low',
      });
      resizeOptionsSupported = true;
      return bmp;
    } catch {
      resizeOptionsSupported = false;
    }
  }

  if (!fallbackCanvas) {
    fallbackCanvas = document.createElement('canvas');
  }
  if (fallbackCanvas.width !== targetW || fallbackCanvas.height !== targetH) {
    fallbackCanvas.width = targetW;
    fallbackCanvas.height = targetH;
  }
  const ctx = fallbackCanvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(video, 0, 0, targetW, targetH);
  }
  return createImageBitmap(fallbackCanvas);
}

export function detectInPoseWorker(
  bitmap: ImageBitmap,
  runFace: boolean,
  runHand: boolean,
  frameT: number = performance.now()
): Promise<WorkerDetectResult> {
  if (!worker || !ready) {
    try {
      bitmap.close();
    } catch {
      // ignore
    }
    return Promise.reject(new Error('Worker not ready'));
  }

  const reqId = nextReqId++;
  return new Promise((resolve, reject) => {
    pending.set(reqId, { resolve, reject });
    try {
      worker!.postMessage(
        {
          type: 'detect',
          reqId,
          bitmap,
          runFace,
          runHand,
          frameT,
        },
        [bitmap]
      );
    } catch (err: unknown) {
      pending.delete(reqId);
      try {
        bitmap.close();
      } catch {
        // ignore
      }
      reject(err instanceof Error ? err : new Error('postMessage failed'));
    }
  });
}
