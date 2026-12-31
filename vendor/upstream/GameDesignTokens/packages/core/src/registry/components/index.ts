import type { TokenTree } from '@gdt/schema';
import { BUTTON_STYLES } from './buttons.js';
import { CONTAINER_STYLES } from './containers.js';
import { CONTROL_STYLES } from './controls.js';

/** Common parts only, merged under `component` in CORE_TOKENS. Never screen-specific. */
export const COMPONENT_STYLES: TokenTree = {
  ...BUTTON_STYLES,
  ...CONTAINER_STYLES,
  ...CONTROL_STYLES,
};
