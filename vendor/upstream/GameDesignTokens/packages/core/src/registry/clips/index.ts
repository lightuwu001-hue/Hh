import type { TokenTree } from '@gdt/schema';
import { EMPHASIS_CLIPS } from './emphasis.js';
import { ENTER_CLIPS, EXIT_CLIPS } from './enter-exit.js';
import { LOOP_CLIPS } from './loop.js';
import { SCENE_CLIPS } from './scene.js';

/** Purpose-named reusable clips, merged under `motion.clip` in CORE_TOKENS. */
export const PURPOSE_CLIPS: TokenTree = {
  enter: ENTER_CLIPS,
  exit: EXIT_CLIPS,
  emphasis: EMPHASIS_CLIPS,
  loop: LOOP_CLIPS,
  scene: SCENE_CLIPS,
};
