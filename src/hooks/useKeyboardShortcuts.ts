import { useEffect } from 'react';
import { useTradingStore } from '../store/useTradingStore';

/**
 * TradingView-style keyboard shortcuts:
 * - Alt+H: Horizontal Line
 * - Alt+T: Trendline
 * - Alt+F: Fibonacci Retracement
 * - Alt+R: Rectangle (Supply/Demand Zone)
 * - Space: Play / Pause Replay
 * - ArrowRight: Step forward 1 bar
 * - Shift+ArrowRight: Fast-forward 5 bars
 * - ArrowLeft: Step back 1 bar
 * - Delete / Backspace: Delete selected drawing
 * - Ctrl+Z / Cmd+Z: Undo drawing
 * - Ctrl+Y / Ctrl+Shift+Z: Redo drawing
 * - Escape: Cancel tool / deselect
 */
export function useKeyboardShortcuts(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditing || document.getElementById('drill-root')) return;

      const store = useTradingStore.getState();

      // Drawing tool shortcuts (Alt + key)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'h') {
          e.preventDefault();
          store.setActiveTool('hline');
          return;
        }
        if (key === 't') {
          e.preventDefault();
          store.setActiveTool('trendline');
          return;
        }
        if (key === 'f') {
          e.preventDefault();
          store.setActiveTool('fib');
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          store.setActiveTool('rectangle');
          return;
        }
        if (key === 'm') {
          e.preventDefault();
          store.toggleMagnet();
          return;
        }
      }

      // Undo / Redo drawings
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          store.undoDrawing();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          store.redoDrawing();
          return;
        }
      }

      // Escape: cancel cut/tool or deselect drawing
      if (e.key === 'Escape') {
        if (store.replay.selectingCut) {
          store.cancelCutMode();
        } else if (store.activeTool !== 'cursor') {
          store.setActiveTool('cursor');
        } else if (store.selectedDrawingId) {
          store.selectDrawing(null);
        }
        return;
      }

      // Delete selected drawing
      if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedDrawingId) {
        const selected = store.drawings.find((d) => d.id === store.selectedDrawingId);
        if (selected && !selected.locked) {
          e.preventDefault();
          store.deleteDrawing(selected.id);
        }
        return;
      }

      // Replay transport controls
      if (e.code === 'Space') {
        e.preventDefault();
        store.togglePlayPause();
        return;
      }

      if (e.key === 'ArrowRight' && store.replay.active) {
        e.preventDefault();
        store.stepForward(e.shiftKey ? 5 : 1);
        return;
      }

      if (e.key === 'ArrowLeft' && store.replay.active) {
        e.preventDefault();
        store.stepBackward();
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
