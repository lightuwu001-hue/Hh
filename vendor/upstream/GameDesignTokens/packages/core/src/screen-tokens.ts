/**
 * @gdt/core — Tokens that were added while a screen was made.
 * Puts them into a project, and keeps them there while finished screens use them.
 */

import {
  type GdtRegistry,
  type ProjectCompositionSpec,
  type ScreenSpec,
  type TokenNode,
} from '@gdt/schema';
import { composeDesignSystem, readTokenNodes } from './composer.js';
import { collectTokenRefs, tokenPathToCssVar } from './tiers.js';

/** Under the user's own edits when the project has a design of its own; there is no such layer otherwise */
function withTokens<P extends ProjectCompositionSpec>(project: P, tokens: Record<string, unknown>): P {
  const { authoredDesign } = project;
  return authoredDesign
    ? { ...project, authoredDesign: { ...authoredDesign, tokens: { ...authoredDesign.tokens, ...tokens } } }
    : { ...project, tokenOverrides: { ...project.tokenOverrides, ...tokens } };
}

/** Adds only paths the project does not have, so doing it twice changes nothing. The project given is not touched. */
export function addNewTokens(
  registry: GdtRegistry,
  project: ProjectCompositionSpec,
  newTokens: Record<string, unknown> = {}
): { project: ProjectCompositionSpec; problem?: string } {
  if (Object.keys(newTokens).length === 0) return { project };
  const existing = readTokenNodes(registry, project);
  const added = Object.entries(newTokens).filter(([path]) => !Object.hasOwn(existing, path));
  if (added.length === 0) return { project };
  const next = withTokens(project, Object.fromEntries(added));
  try {
    // A token they refer to may have been removed during the run, and then nothing could be composed any more
    composeDesignSystem(registry, next);
    return { project: next };
  } catch (err) {
    return { project, problem: err instanceof Error ? err.message : String(err) };
  }
}

const clipClassName = (path: string) => tokenPathToCssVar(path.replace(/^motion\.clip\./, '')).replace('--gdt-', 'gdt-clip-');

function listUsedPaths(nodes: Record<string, TokenNode>, screens: readonly ScreenSpec[]): string[] {
  const pathByName = new Map<string, string>();
  for (const path of Object.keys(nodes)) {
    const name = tokenPathToCssVar(path);
    pathByName.set(name, path);
    if (path.startsWith('color.')) pathByName.set(name.replace('--gdt-color-', '--gdt-hex-'), path);
    if (path.startsWith('motion.clip.')) pathByName.set(clipClassName(path), path);
  }
  const source = screens.map((s) => [s.customHtml, s.customCss, s.customJs].join('\n')).join('\n');
  const used = new Set<string>();
  // A script reads a variable by its bare name, so every mention counts
  for (const mention of new Set(source.match(/--gdt-[a-z0-9-]+|gdt-clip-[a-z0-9-]+/gi))) {
    // A field of a composite token (`--gdt-fx-rim-width`) belongs to the token its name starts with
    let name = mention.toLowerCase();
    while (name && !pathByName.has(name)) name = name.slice(0, Math.max(name.lastIndexOf('-'), 0));
    if (name) used.add(pathByName.get(name)!);
  }
  return [...used];
}

/** Carries over the tokens that finished screens use and `to`, a project with a new look, would no longer have */
export function keepScreenTokens<P extends ProjectCompositionSpec>(
  registry: GdtRegistry,
  from: ProjectCompositionSpec,
  to: P
): P {
  const before = readTokenNodes(registry, from);
  const after = readTokenNodes(registry, to);
  const kept: Record<string, TokenNode> = {};
  const waiting = listUsedPaths(before, Object.values(registry.screens));
  while (waiting.length > 0) {
    const path = waiting.pop()!;
    if (path in kept || path in after || !(path in before)) continue;
    kept[path] = before[path]!;
    waiting.push(...collectTokenRefs(kept[path].$value));
  }
  return Object.keys(kept).length > 0 ? withTokens(to, kept) : to;
}
