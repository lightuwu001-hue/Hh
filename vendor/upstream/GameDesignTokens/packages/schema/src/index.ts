export * from './tokens.js';
export * from './component-styles.js';
export * from './audio.js';
export * from './taste.js';
export * from './recipes.js';
export * from './screens.js';
export * from './feedback.js';
export * from './drafts.js';
export * from './assets.js';
export * from './authored-design.js';

import type { AudioRulesSpec, SoundEventSpec } from './audio.js';
import type { SituationRecipe } from './recipes.js';
import type { CompoundComponentDef, ScreenSpec } from './screens.js';
import type { ErgonomicsProfile, ScriptTypographyProfile, TokenTree } from './tokens.js';

/** Complete in-memory representation of the Game Design Tokens Registry */
export interface GdtRegistry {
  version: string;
  coreTokens: TokenTree;
  ergonomicsProfiles: Record<string, ErgonomicsProfile>;
  scriptProfiles: Record<string, ScriptTypographyProfile>;
  audioRules: AudioRulesSpec;
  soundEvents: Record<string, SoundEventSpec>;
  recipes: Record<string, SituationRecipe>;
  compounds: Record<string, CompoundComponentDef>;
  screens: Record<string, ScreenSpec>;
}

/** Workspace-level custom additions layered over the base GdtRegistry */
export interface RegistryOverlay {
  compounds?: Record<string, CompoundComponentDef>;
  screens?: Record<string, ScreenSpec>;
  recipes?: Record<string, SituationRecipe>;
}

