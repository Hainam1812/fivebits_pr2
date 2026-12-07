import { useCallback, useEffect, useState, type RefObject } from 'react';

interface FullscreenDoc extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function useFullscreen(targetRef: RefObject<HTMLElement | null>) {
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);

  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;

  useEffect(() => {
    const syncNativeState = () => {
      const doc = document as FullscreenDoc;
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setIsNativeFullscreen(Boolean(fsEl && fsEl === targetRef.current));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPseudoFullscreen) {
        setIsPseudoFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', syncNativeState);
    document.addEventListener('webkitfullscreenchange', syncNativeState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', syncNativeState);
      document.removeEventListener('webkitfullscreenchange', syncNativeState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [targetRef, isPseudoFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const el = targetRef.current as FullscreenEl | null;
    if (!el) return;

    const canNative =
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function';

    if (canNative) {
      try {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
        return;
      } catch {
        // Fallback smoothly to CSS pseudo-fullscreen (e.g. iOS Safari or iframe blocks)
      }
    }

    setIsPseudoFullscreen(true);
  }, [targetRef]);

  const exitFullscreen = useCallback(async () => {
    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
    }

    const doc = document as FullscreenDoc;
    const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    if (fsEl) {
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore exit errors
      }
    }
  }, [isPseudoFullscreen]);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      void exitFullscreen();
    } else {
      void enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  return {
    isFullscreen,
    isPseudoFullscreen,
    toggleFullscreen,
    exitFullscreen,
  };
}
