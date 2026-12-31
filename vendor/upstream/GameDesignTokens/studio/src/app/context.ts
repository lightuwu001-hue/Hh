import type { MasterClock } from '@gdt/director';
import type { ProceduralSynthEngine } from '@gdt/renderer-web';
import type { AppState } from './state.js';

export interface StudioContext {
  root: HTMLElement;
  state: AppState;
  clock: MasterClock;
  synth: ProceduralSynthEngine;
  render(): void;
  syncClockFrameToDom(): void;
  playSfx(eventId: string, bypassThrottle?: boolean): void;
  showToast(message: string): void;
  recomputeAndPersist(): void;
}
