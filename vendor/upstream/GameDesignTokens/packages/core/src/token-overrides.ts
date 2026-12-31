/**
 * @gdt/core — Changing `tokenOverrides`, for the Studio, the CLI and the MCP server alike.
 * They hold two things: edits of a token that lies below, and whole nodes that define a token of this project only.
 * Changing a definition changes the token itself, so there is nothing to put back and a reset leaves it alone.
 */

import { isTokenNode, type GdtRegistry, type ProjectCompositionSpec } from '@gdt/schema';
import { listTokenEdits } from './composer.js';

export function setTokenOverride(project: ProjectCompositionSpec, path: string, value: unknown): void {
  project.tokenOverrides ??= {};
  const current = project.tokenOverrides[path];
  // The bare value of a definition would no longer be a token
  project.tokenOverrides[path] = isTokenNode(current) && !isTokenNode(value) ? { ...current, $value: value } : value;
}

/**
 * @param path leave it out to reset every edit
 * @returns the paths that were reset
 */
export function resetTokenOverrides(registry: GdtRegistry, project: ProjectCompositionSpec, path?: string): string[] {
  const reset = listTokenEdits(registry, project).filter((edited) => path === undefined || edited === path);
  for (const edited of reset) delete project.tokenOverrides[edited];
  return reset;
}
