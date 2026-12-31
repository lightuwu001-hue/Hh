/**
 * @gdt/core — Authored Design Check
 * Tells the author of a design which of its tokens would not take effect. Reports only; it never rewrites a value.
 */

import { isTokenNode, type AuthoredDesign, type GdtRegistry, type ProjectCompositionSpec } from '@gdt/schema';
import { composeDesignSystem, type ResolvedDesignSystem } from './composer.js';
import { describeTokenValueShape, isTokenValueWellFormed } from './token-value-shape.js';

export interface AuthoredDesignCheck {
  /** Missing when the project cannot be composed at all, for example because a reference points nowhere */
  ds?: ResolvedDesignSystem;
  problems: string[];
}

export function checkAuthoredDesign(
  registry: GdtRegistry,
  project: ProjectCompositionSpec & { authoredDesign: AuthoredDesign }
): AuthoredDesignCheck {
  let ds: ResolvedDesignSystem;
  try {
    ds = composeDesignSystem(registry, project);
  } catch (err) {
    return { problems: [err instanceof Error ? err.message : String(err)] };
  }
  const problems: string[] = [];
  for (const [path, value] of Object.entries(project.authoredDesign.tokens)) {
    const entry = ds.tokens[path];
    if (!entry) {
      problems.push(`'${path}' is a new token, so it needs both $type and $value.`);
    } else if (!isTokenValueWellFormed(entry.type, entry.resolvedValue)) {
      const given = JSON.stringify(isTokenNode(value) ? value.$value : value);
      problems.push(`'${path}' (${entry.type}) cannot use ${given}. Expected: ${describeTokenValueShape(entry.type)}`);
    }
  }
  return { ds, problems };
}
