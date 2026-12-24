import { useEffect, useRef } from 'react';
import { useTradingStore } from '../store/useTradingStore';

/**
 * High-precision requestAnimationFrame replay loop.
 * Decouples timing ticks from React component renders for smooth multi-speed playback.
 */
export function useReplayLoop(): void {
  const isPlaying = useTradingStore((s) => s.replay.isPlaying);
  const speed = useTradingStore((s) => s.replay.speed);
  const active = useTradingStore((s) => s.replay.active);
  const rafRef = useRef<number | null>(null);
  const lastStepTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!active || !isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const intervalMs = 1000 / speed;
    lastStepTimeRef.current = performance.now();

    const tick = (now: number) => {
      const store = useTradingStore.getState();
      if (!store.replay.active || !store.replay.isPlaying) {
        return;
      }
      if (now - lastStepTimeRef.current >= intervalMs) {
        // Advance 1 bar (keep timing steady without runaway catch-up bursts)
        lastStepTimeRef.current = now;
        store.stepForward(1);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [active, isPlaying, speed]);
}
