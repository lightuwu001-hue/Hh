/**
 * @gdt/studio — The line that says how many values of a screen or of the parts are not tokens.
 *
 * Owns: counting them in the stored source, and the look of the line.
 * Must not know: what fixing them does.
 */

import { findRawValues, type RawValueSources, type ResolvedDesignSystem } from '@gdt/core';
import { buildDesignSystemCssVarsMap } from '@gdt/renderer-web';

const variablesOf = new WeakMap<ResolvedDesignSystem, string[]>();
/** The page is drawn far more often than a source or the list of tokens changes */
const lastCounts = new Map<string, { inputs: unknown[]; count: number }>();

/**
 * @param owner whose source this is, e.g. a screen id
 * @param alsoLoaded CSS on the same page, whose own variables are known too
 */
export function countRawValues(
  ds: ResolvedDesignSystem,
  owner: string,
  sources: RawValueSources,
  alsoLoaded = ''
): number {
  let variables = variablesOf.get(ds);
  if (!variables) variablesOf.set(ds, (variables = Object.keys(buildDesignSystemCssVarsMap(ds))));
  const own = alsoLoaded.match(/--gdt-[\w-]+(?=\s*:)/g) ?? [];
  const knownVariables = [...variables, ...own];
  const inputs = [sources.html, sources.css, sources.js, knownVariables.join()];
  const last = lastCounts.get(owner);
  if (last?.inputs.every((input, i) => input === inputs[i])) return last.count;
  const count = findRawValues(sources, { knownVariables }).length;
  lastCounts.set(owner, { inputs, count });
  return count;
}

/** @param buttonHtml left out where there is nothing to press */
export function renderRawValuesLine(count: number, buttonHtml = ''): string {
  return count > 0 ? `<div class="gdt-raw-line"><span>토큰 밖 값 ${count}곳</span>${buttonHtml}</div>` : '';
}
