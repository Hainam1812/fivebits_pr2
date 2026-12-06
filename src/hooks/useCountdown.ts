import { useCallback, useEffect, useRef, useState } from 'react';
import { GAME_SECONDS } from '../config';
import { sfx } from '../lib/sfx';

export type PrepStep = '3' | '2' | '1' | 'GO!' | null;

interface UseCountdownOptions {
  onTimeUp: () => void;
}

export function useCountdown({ onTimeUp }: UseCountdownOptions) {
  const [prepStep, setPrepStep] = useState<PrepStep>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(GAME_SECONDS);
  const [isPlayingTimer, setIsPlayingTimer] = useState(false);

  const onTimeUpRef = useRef(onTimeUp);
  onTimeUpRef.current = onTimeUp;

  const prepTimersRef = useRef<number[]>([]);
  const intervalRef = useRef<number | null>(null);
  const startPerfRef = useRef<number>(0);
  const lastWholeSecondRef = useRef<number>(GAME_SECONDS);
  const stoppedRef = useRef<boolean>(false);

  const clearAllTimers = useCallback(() => {
    prepTimersRef.current.forEach((id) => window.clearTimeout(id));
    prepTimersRef.current = [];
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const stopTimer = useCallback((): number => {
    stoppedRef.current = true;
    clearAllTimers();
    setIsPlayingTimer(false);
    setPrepStep(null);

    if (startPerfRef.current === 0) return 0;
    const elapsed = Math.min(
      GAME_SECONDS,
      Math.max(0, (performance.now() - startPerfRef.current) / 1000)
    );
    return elapsed;
  }, [clearAllTimers]);

  const startMainTimer = useCallback(() => {
    if (stoppedRef.current) return;
    startPerfRef.current = performance.now();
    lastWholeSecondRef.current = GAME_SECONDS;
    setRemainingSeconds(GAME_SECONDS);
    setIsPlayingTimer(true);

    intervalRef.current = window.setInterval(() => {
      if (stoppedRef.current) return;
      const elapsed = (performance.now() - startPerfRef.current) / 1000;
      const left = Math.max(0, GAME_SECONDS - elapsed);
      setRemainingSeconds(left);

      const ceilSec = Math.ceil(left);
      if (ceilSec !== lastWholeSecondRef.current) {
        lastWholeSecondRef.current = ceilSec;
        if (ceilSec <= 5 && ceilSec >= 1) {
          sfx.playTimerTick();
        }
      }

      if (left <= 0) {
        stoppedRef.current = true;
        clearAllTimers();
        setIsPlayingTimer(false);
        setRemainingSeconds(0);
        onTimeUpRef.current();
      }
    }, 80);
  }, [clearAllTimers]);

  const startSequence = useCallback(
    (onGo?: () => void) => {
      clearAllTimers();
      stoppedRef.current = false;
      startPerfRef.current = 0;
      setRemainingSeconds(GAME_SECONDS);
      setIsPlayingTimer(false);

      const steps: Array<{ label: PrepStep; delay: number; isGo: boolean }> = [
        { label: '3', delay: 0, isGo: false },
        { label: '2', delay: 750, isGo: false },
        { label: '1', delay: 1500, isGo: false },
        { label: 'GO!', delay: 2250, isGo: true },
      ];

      steps.forEach(({ label, delay, isGo }) => {
        const id = window.setTimeout(() => {
          if (stoppedRef.current) return;
          setPrepStep(label);
          sfx.playCountdownBeep(isGo);
          if (isGo) {
            onGo?.();
            startMainTimer();
            const hideGoId = window.setTimeout(() => {
              if (!stoppedRef.current) {
                setPrepStep(null);
              }
            }, 600);
            prepTimersRef.current.push(hideGoId);
          }
        }, delay);
        prepTimersRef.current.push(id);
      });
    },
    [clearAllTimers, startMainTimer]
  );

  const getElapsedSeconds = useCallback((): number => {
    if (startPerfRef.current === 0) return 0;
    return Math.min(
      GAME_SECONDS,
      Math.max(0, (performance.now() - startPerfRef.current) / 1000)
    );
  }, []);

  useEffect(() => {
    return () => {
      stoppedRef.current = true;
      clearAllTimers();
    };
  }, [clearAllTimers]);

  return {
    prepStep,
    remainingSeconds,
    isPlayingTimer,
    startSequence,
    stopTimer,
    getElapsedSeconds,
  };
}
