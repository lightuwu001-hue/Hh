import type { ScreenSpec } from '@gdt/schema';

export { COMPOUND_COMPONENTS } from './screens/compounds.js';

/**
 * Built-in registry starts with 0 screens.
 * Project screens are selected from GAME_UI_SCREEN_CATALOG (or added as custom)
 * and authored per-project inside `gdt-workspace/screens/`.
 */
export const SCREEN_SPECS: Record<string, ScreenSpec> = {};
