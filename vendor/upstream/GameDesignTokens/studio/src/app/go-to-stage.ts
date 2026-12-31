import type { StudioContext } from './context.js';
import type { StudioStage } from './state.js';

export function goToStage({ state, clock, playSfx, render }: StudioContext, stage: StudioStage): void {
  state.stage = stage;
  state.editingTokenPath = null;
  state.exportModalOpen = false;
  state.aiModalOpen = false;
  state.coachmarkStep = 0;
  state.coachmarkForcedOpen = false;
  state.pendingPinCoords = null;
  if (stage === 4) {
    const rec = state.registry.recipes[state.stageRecipeId];
    if (rec) clock.triggerRecipe(rec, { autoPlay: false });
  }
  playSfx('ui.tabSwitch');
  render();
}
