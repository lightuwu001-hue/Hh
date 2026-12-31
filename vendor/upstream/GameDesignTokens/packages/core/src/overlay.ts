/**
 * @gdt/core — Workspace Custom Registry Overlay & Pre-Commit Custom Widget/Screen Validator
 * Enables AI Agents & Studio users to author genre-specific CompoundComponentDefs, ScreenSpecs,
 * and SituationRecipes while strictly enforcing the 10-Rule Zero-Literal Validator.
 */

import type {
  CompoundComponentDef,
  GdtRegistry,
  ProjectCompositionSpec,
  RegistryOverlay,
  ScreenSpec,
  SituationRecipe,
  ValidationReport,
} from '@gdt/schema';
import { validateProject } from './validator.js';

export function createEmptyRegistryOverlay(): RegistryOverlay {
  return {
    compounds: {},
    screens: {},
    recipes: {},
  };
}

/** Immutably merges custom workspace screens, compounds and recipes onto a base registry */
export function mergeRegistryOverlay(
  base: GdtRegistry,
  overlay?: RegistryOverlay | null
): GdtRegistry {
  if (!overlay) return base;
  return {
    ...base,
    recipes: {
      ...base.recipes,
      ...(overlay.recipes ?? {}),
    },
    compounds: {
      ...base.compounds,
      ...(overlay.compounds ?? {}),
    },
    screens: {
      ...base.screens,
      ...(overlay.screens ?? {}),
    },
  };
}

/** Validates a candidate custom CompoundComponentDef against the 10-Rule Guardrail before saving */
export function validateCustomCompound(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  compound: CompoundComponentDef
): ValidationReport {
  const candidateRegistry = mergeRegistryOverlay(registry, {
    compounds: { [compound.id]: compound },
  });
  return validateProject(candidateRegistry, spec);
}

/** Validates a candidate custom ScreenSpec against the 10-Rule Guardrail before saving */
export function validateCustomScreen(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  screen: ScreenSpec
): ValidationReport {
  const candidateRegistry = mergeRegistryOverlay(registry, {
    screens: { [screen.id]: screen },
  });
  const candidateSpec: ProjectCompositionSpec = {
    ...spec,
    selectedScreens: spec.selectedScreens.includes(screen.id)
      ? spec.selectedScreens
      : [...spec.selectedScreens, screen.id],
  };
  return validateProject(candidateRegistry, candidateSpec);
}

/** Validates a candidate custom SituationRecipe against sensory hierarchy & token reference rules */
export function validateCustomRecipe(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  recipe: SituationRecipe
): ValidationReport {
  const candidateRegistry = mergeRegistryOverlay(registry, {
    recipes: { [recipe.id]: recipe },
  });
  return validateProject(candidateRegistry, spec);
}
