import { useCallback, useEffect, useRef, useState } from 'react';
import { PD, poseEngine } from '../lib/poseEngine';
import { loadPoseSettings, savePoseSettings } from '../lib/storage';
import type {
  DatasetCounts,
  DatasetLoadResult,
  ModelErrorCode,
  PoseSettings,
} from '../types';

export interface PoseEngineHookState {
  model: typeof poseEngine | null;
  modelLabels: string[];
  isLoading: boolean;
  loadingProgress: number;
  loadingStatus: string;
  errorCode: ModelErrorCode;
  errorMessage: string | null;
  poseWarning: string | null;
  delegateUsed: 'GPU' | 'CPU';
  poseAvailable: boolean;
  hasDataset: boolean;
  datasetCounts: DatasetCounts;
  settings: PoseSettings;
  ensureModelLoaded: () => Promise<typeof poseEngine | null>;
  retryLoad: () => Promise<typeof poseEngine | null>;
  updateSettings: (patch: Partial<PoseSettings>) => void;
  importDatasetJson: (
    jsonText: string,
    replace: boolean
  ) => { ok: true; result: DatasetLoadResult } | { ok: false; error: string };
}

const DEFAULT_POSE_LABELS = Object.values(PD).map((p) => p.name);

export function usePoseEngine(): PoseEngineHookState {
  const [settings, setSettings] = useState<PoseSettings>(() => {
    const initial = loadPoseSettings();
    poseEngine.setOptions({
      mode: initial.mode,
      threshold: initial.threshold,
      knnK: initial.knnK,
      usePose: initial.usePose,
      lowPower: initial.lowPower,
    });
    return initial;
  });

  const [model, setModel] = useState<typeof poseEngine | null>(() =>
    poseEngine.isModelReady() ? poseEngine : null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState('Đang tải MediaPipe...');
  const [errorCode, setErrorCode] = useState<ModelErrorCode>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [poseWarning, setPoseWarning] = useState<string | null>(null);
  const [delegateUsed, setDelegateUsed] = useState<'GPU' | 'CPU'>('GPU');
  const [poseAvailable, setPoseAvailable] = useState(false);
  const [hasDataset, setHasDataset] = useState(false);
  const [datasetCounts, setDatasetCounts] = useState<DatasetCounts>(() =>
    poseEngine.getDatasetCounts()
  );

  const loadPromiseRef = useRef<Promise<typeof poseEngine | null> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadInternal = useCallback(async (): Promise<typeof poseEngine | null> => {
    if (poseEngine.isModelReady()) {
      const status = poseEngine.getEngineStatus();
      setModel(poseEngine);
      setDelegateUsed(status.delegateUsed);
      setPoseAvailable(status.poseAvailable);
      setPoseWarning(status.poseWarning);
      setHasDataset(status.hasDataset);
      setDatasetCounts(status.counts);
      return poseEngine;
    }

    if (loadPromiseRef.current) {
      return loadPromiseRef.current;
    }

    setIsLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    setLoadingProgress(8);
    setLoadingStatus('Đang tải MediaPipe... (Lần đầu tải hơi lâu)');

    const promise = (async () => {
      try {
        const res = await poseEngine.init({
          usePose: settings.usePose,
          onStatus: (message, progress) => {
            if (!mountedRef.current) return;
            setLoadingStatus(message);
            setLoadingProgress(progress);
          },
        });
        if (!mountedRef.current) return poseEngine;

        setModel(poseEngine);
        setDelegateUsed(res.delegateUsed);
        setPoseAvailable(res.poseAvailable);
        setPoseWarning(res.poseWarning);
        setHasDataset(res.hasDataset);
        setDatasetCounts(res.counts);
        setLoadingProgress(100);
        setIsLoading(false);
        return poseEngine;
      } catch {
        if (!mountedRef.current) return null;
        setLoadingProgress(0);
        setIsLoading(false);
        setErrorCode('MEDIAPIPE_LOAD_ERROR');
        setErrorMessage(
          'Không tải được mô-đun MediaPipe (mất mạng hoặc CDN đang bị chặn). Hãy kiểm tra kết nối mạng rồi bấm THỬ TẢI LẠI.'
        );
        return null;
      } finally {
        loadPromiseRef.current = null;
      }
    })();

    loadPromiseRef.current = promise;
    return promise;
  }, [settings.usePose]);

  const retryLoad = useCallback(async () => {
    setModel(null);
    setErrorCode(null);
    setErrorMessage(null);
    return loadInternal();
  }, [loadInternal]);

  const updateSettings = useCallback((patch: Partial<PoseSettings>) => {
    setSettings((prev) => {
      const next: PoseSettings = {
        ...prev,
        ...patch,
      };
      savePoseSettings(next);
      poseEngine.setOptions({
        mode: next.mode,
        threshold: next.threshold,
        knnK: next.knnK,
        usePose: next.usePose,
        lowPower: next.lowPower,
      });
      return next;
    });
  }, []);

  const importDatasetJson = useCallback(
    (
      jsonText: string,
      replace: boolean
    ): { ok: true; result: DatasetLoadResult } | { ok: false; error: string } => {
      try {
        const parsed = JSON.parse(jsonText) as unknown;
        const result = poseEngine.loadDataset(parsed, {
          replace,
          loadConfig: false,
        });
        const counts = poseEngine.getDatasetCounts();
        setDatasetCounts(counts);
        setHasDataset(counts.face > 0 || counts.hand > 0);
        return { ok: true, result };
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'File JSON không hợp lệ.';
        return { ok: false, error: `File JSON không hợp lệ: ${msg}` };
      }
    },
    []
  );

  return {
    model,
    modelLabels: DEFAULT_POSE_LABELS,
    isLoading,
    loadingProgress,
    loadingStatus,
    errorCode,
    errorMessage,
    poseWarning,
    delegateUsed,
    poseAvailable,
    hasDataset,
    datasetCounts,
    settings,
    ensureModelLoaded: loadInternal,
    retryLoad,
    updateSettings,
    importDatasetJson,
  };
}
