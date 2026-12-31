import type { MasterClock } from '@gdt/director';
import type { AppState } from './state.js';
import type { StudioContext } from './context.js';
import { syncScreenFrame } from '../features/screen-viewer/viewport.js';

export function syncActiveClockFrame(state: AppState, clock: MasterClock): void {
  if (state.stage === 4) {
    syncScreenFrame(state, clock.getState());
  }
}

export function startStudioAnimation(context: StudioContext): void {
  const { clock, syncClockFrameToDom, render } = context;
  let prevRafNow = performance.now();
  function mainAnimationLoop(now: number): void {
    const dtMs = Math.min(64, Math.max(0, now - prevRafNow));
    prevRafNow = now;

    if (clock.getState().playing) {
      clock.tick(dtMs, now);
      syncClockFrameToDom();
      if (!clock.getState().playing) {
        // Recipe finished -> update play/pause button icon cleanly
        render();
      }
    }

    requestAnimationFrame(mainAnimationLoop);
  }
  requestAnimationFrame(mainAnimationLoop);
}
