import { composeDesignSystem } from '@gdt/core';
import { buildHandoffBundle } from '@gdt/handoff';
import { saveWorkspaceState } from '../workspace-sync.js';
import type { StudioContext } from './context.js';
import { getKnownAssetIds, getUsableAssets } from '../features/assets/known-assets.js';

export function createWorkspaceActions({ root, state, clock, synth }: Pick<StudioContext, 'root' | 'state' | 'clock' | 'synth'>) {
  let toastTimer: number | null = null;

  function playSfx(eventId: string, bypassThrottle = true): void {
    const ev = state.registry.soundEvents[eventId];
    if (!ev) return;
    synth.playEvent(ev, state.ds.synthPatch, state.registry.audioRules, {
      bypassThrottle,
    });
  }

  function showToast(msg: string): void {
    state.toastText = msg;
    const existing = document.getElementById('gdt-toast-banner');
    if (existing) {
      existing.textContent = msg;
    } else {
      const div = document.createElement('div');
      div.id = 'gdt-toast-banner';
      div.className = 'gdt-toast';
      div.textContent = msg;
      // A partial render replaces only the slot, so a message outside it would stay
      (document.getElementById('gdt-toast-slot') ?? root).appendChild(div);
    }
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      state.toastText = null;
      document.getElementById('gdt-toast-banner')?.remove();
    }, 2200);
  }

  function recomputeAndPersist(): void {
    state.ds = composeDesignSystem(state.registry, state.project);
    clock.setDesignSystem(state.ds);
    const bundle = buildHandoffBundle(
      state.registry,
      state.project,
      state.feedback,
      // Before the library is loaded every used id would look unknown
      getKnownAssetIds() ? { manifest: { version: '1.0', items: [...getUsableAssets()] } } : undefined
    );
    void saveWorkspaceState(
      state.localMode,
      state.project,
      state.feedback,
      bundle.files,
      state.overlay
    );
  }

  return { playSfx, showToast, recomputeAndPersist };
}
