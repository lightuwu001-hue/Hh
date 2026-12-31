/**
 * @gdt/core — Isomorphic Embedded Registry
 */

import type { GdtRegistry } from '@gdt/schema';
import {
  AUDIO_RULES,
  CORE_TOKENS,
  ERGONOMICS_PROFILES,
  SCRIPT_PROFILES,
  SOUND_EVENTS,
} from './foundations.js';
import { SITUATION_RECIPES } from './recipes.js';
import { COMPOUND_COMPONENTS, SCREEN_SPECS } from './screens.js';

export const DEFAULT_REGISTRY: GdtRegistry = {
  version: '2.0.0',
  coreTokens: CORE_TOKENS,
  ergonomicsProfiles: ERGONOMICS_PROFILES,
  scriptProfiles: SCRIPT_PROFILES,
  audioRules: AUDIO_RULES,
  soundEvents: SOUND_EVENTS,
  recipes: SITUATION_RECIPES,
  compounds: COMPOUND_COMPONENTS,
  screens: SCREEN_SPECS,
};

export function cloneDefaultRegistry(): GdtRegistry {
  return structuredClone(DEFAULT_REGISTRY);
}

export {
  AUDIO_RULES,
  COMPOUND_COMPONENTS,
  CORE_TOKENS,
  ERGONOMICS_PROFILES,
  SCRIPT_PROFILES,
  SCREEN_SPECS,
  SITUATION_RECIPES,
  SOUND_EVENTS,
};
