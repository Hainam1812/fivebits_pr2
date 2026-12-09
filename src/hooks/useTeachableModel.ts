import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EMBEDDED_METADATA_JSON,
  EMBEDDED_MODEL_JSON,
  EMBEDDED_WEIGHTS_BASE64,
  HAS_EMBEDDED_MODEL,
} from 'virtual:embedded-model';
import { MODEL_URL } from '../config';
import type { ModelErrorCode } from '../types';

declare const tmImage: any;

export interface TeachableModelState {
  model: any | null;
  modelLabels: string[];
  isLoading: boolean;
  loadingProgress: number;
  errorCode: ModelErrorCode;
  errorMessage: string | null;
  isPlaceholderUrl: boolean;
  ensureModelLoaded: () => Promise<any | null>;
  retryLoad: () => Promise<any | null>;
}

function isLocalModelPath(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.startsWith('/') || trimmed.startsWith('./');
}

function isPlaceholderModelUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.includes('XXXXXXX')) return true;
  if (isLocalModelPath(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol !== 'https:' && parsed.protocol !== 'http:';
  } catch {
    return true;
  }
}

function decodeBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyLocalJsonExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return false;
    const text = await res.text();
    const parsed = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
}

export function useTeachableModel(): TeachableModelState {
  const [model, setModel] = useState<any | null>(null);
  const [modelLabels, setModelLabels] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [errorCode, setErrorCode] = useState<ModelErrorCode>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const modelRef = useRef<any | null>(null);
  const loadPromiseRef = useRef<Promise<any | null> | null>(null);
  const progressTimerRef = useRef<number | null>(null);

  const isPlaceholderUrl = isPlaceholderModelUrl(MODEL_URL);

  const clearProgressTimer = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearProgressTimer();
    };
  }, [clearProgressTimer]);

  const loadInternal = useCallback(async (): Promise<any | null> => {
    if (modelRef.current) {
      return modelRef.current;
    }

    if (isPlaceholderUrl) {
      setErrorCode('PLACEHOLDER_URL');
      setErrorMessage(
        'MODEL_URL vẫn đang là link mẫu (XXXXXXX). Hãy đặt 3 file model vào public/model/ hoặc dán link Teachable Machine vào src/config.ts.'
      );
      return null;
    }

    if (typeof tmImage === 'undefined') {
      setErrorCode('SCRIPT_NOT_LOADED');
      setErrorMessage(
        'Không nạp được thư viện Teachable Machine. Hãy kiểm tra lại trình duyệt hoặc tải lại trang.'
      );
      return null;
    }

    if (loadPromiseRef.current) {
      return loadPromiseRef.current;
    }

    setIsLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    setLoadingProgress(12);

    clearProgressTimer();
    progressTimerRef.current = window.setInterval(() => {
      setLoadingProgress((prev) => {
        if (prev >= 88) return prev;
        return Math.min(88, prev + Math.floor(Math.random() * 11) + 4);
      });
    }, 180);

    const trimmed = MODEL_URL.trim();
    const base = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
    const modelURL = `${base}model.json`;
    const metadataURL = `${base}metadata.json`;
    const isLocal = isLocalModelPath(trimmed);

    const promise = (async () => {
      try {
        let loadedModel: any;

        if (isLocal && HAS_EMBEDDED_MODEL) {
          // Nạp trực tiếp model đã nhúng sẵn trong bộ nhớ (hoạt động offline & 1 file HTML)
          const weightsBytes = decodeBase64ToBytes(EMBEDDED_WEIGHTS_BASE64);
          const modelFile = new File([EMBEDDED_MODEL_JSON], 'model.json', {
            type: 'application/json',
          });
          const weightsFile = new File([weightsBytes], 'weights.bin', {
            type: 'application/octet-stream',
          });
          const metadataFile = new File(
            [EMBEDDED_METADATA_JSON],
            'metadata.json',
            { type: 'application/json' }
          );
          loadedModel = await tmImage.loadFromFiles(
            modelFile,
            weightsFile,
            metadataFile
          );
        } else {
          if (isLocal) {
            const [hasModelJson, hasMetaJson] = await Promise.all([
              verifyLocalJsonExists(modelURL),
              verifyLocalJsonExists(metadataURL),
            ]);
            if (!hasModelJson || !hasMetaJson) {
              clearProgressTimer();
              setLoadingProgress(0);
              setIsLoading(false);
              setErrorCode('LOCAL_MODEL_MISSING');
              setErrorMessage(
                `Chưa tìm thấy file trong thư mục public/model/ (cần đủ model.json, metadata.json và weights.bin). Hãy chép 3 file vào public/model/ rồi bấm THỬ TẢI LẠI.`
              );
              return null;
            }
          }

          loadedModel = await tmImage.load(modelURL, metadataURL);
        }

        const labels: string[] =
          typeof loadedModel?.getClassLabels === 'function'
            ? loadedModel.getClassLabels()
            : [];

        clearProgressTimer();
        setLoadingProgress(100);
        modelRef.current = loadedModel;
        setModel(loadedModel);
        setModelLabels(labels);
        setIsLoading(false);
        return loadedModel;
      } catch {
        clearProgressTimer();
        setLoadingProgress(0);
        setIsLoading(false);
        setErrorCode('MODEL_LOAD_ERROR');
        setErrorMessage(
          isLocal
            ? 'Không nạp được model AI đã nhúng. Kiểm tra lại bộ 3 file model.json, metadata.json và weights.bin.'
            : 'Không tải được model từ MODEL_URL. Kiểm tra lại đường dẫn đã Upload (Shareable Link) và quyền truy cập mạng.'
        );
        return null;
      } finally {
        loadPromiseRef.current = null;
      }
    })();

    loadPromiseRef.current = promise;
    return promise;
  }, [clearProgressTimer, isPlaceholderUrl]);

  const retryLoad = useCallback(async () => {
    modelRef.current = null;
    setModel(null);
    setModelLabels([]);
    return loadInternal();
  }, [loadInternal]);

  return {
    model,
    modelLabels,
    isLoading,
    loadingProgress,
    errorCode,
    errorMessage,
    isPlaceholderUrl,
    ensureModelLoaded: loadInternal,
    retryLoad,
  };
}
