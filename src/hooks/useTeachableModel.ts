import { useCallback, useEffect, useRef, useState } from 'react';
import { MODEL_URL } from '../config';
import type { ModelErrorCode } from '../types';

declare const tmImage: any;

export interface TeachableModelState {
  model: any | null;
  isLoading: boolean;
  loadingProgress: number;
  errorCode: ModelErrorCode;
  errorMessage: string | null;
  isPlaceholderUrl: boolean;
  ensureModelLoaded: () => Promise<any | null>;
  retryLoad: () => Promise<any | null>;
}

function isPlaceholderModelUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.includes('XXXXXXX')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol !== 'https:' && parsed.protocol !== 'http:';
  } catch {
    return true;
  }
}

export function useTeachableModel(): TeachableModelState {
  const [model, setModel] = useState<any | null>(null);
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
        'MODEL_URL vẫn đang là link mẫu (XXXXXXX). Hãy xuất model từ Google Teachable Machine và dán link vào src/config.ts để AI chấm điểm thật!'
      );
      return null;
    }

    if (typeof tmImage === 'undefined') {
      setErrorCode('SCRIPT_NOT_LOADED');
      setErrorMessage(
        'Không nạp được thư viện Teachable Machine từ CDN. Kiểm tra kết nối mạng và tải lại trang.'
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

    const base = MODEL_URL.trim().endsWith('/')
      ? MODEL_URL.trim()
      : `${MODEL_URL.trim()}/`;
    const modelURL = `${base}model.json`;
    const metadataURL = `${base}metadata.json`;

    const promise = (async () => {
      try {
        const loadedModel = await tmImage.load(modelURL, metadataURL);
        clearProgressTimer();
        setLoadingProgress(100);
        modelRef.current = loadedModel;
        setModel(loadedModel);
        setIsLoading(false);
        return loadedModel;
      } catch {
        clearProgressTimer();
        setLoadingProgress(0);
        setIsLoading(false);
        setErrorCode('MODEL_LOAD_ERROR');
        setErrorMessage(
          'Không tải được model từ MODEL_URL. Kiểm tra lại đường dẫn đã Upload (Shareable Link) và quyền truy cập mạng.'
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
    return loadInternal();
  }, [loadInternal]);

  return {
    model,
    isLoading,
    loadingProgress,
    errorCode,
    errorMessage,
    isPlaceholderUrl,
    ensureModelLoaded: loadInternal,
    retryLoad,
  };
}
