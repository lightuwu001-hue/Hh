/**
 * @gdt/renderer-web — Authored Parts Board
 * The page that shows the parts made from a concept draft. The Studio and the capture that the author checks
 * its work against use this same document, so both see the same thing.
 */

import { tokenPathToCssVar, type ResolvedDesignSystem } from '@gdt/core';
import type { AuthoredParts } from '@gdt/schema';
import { PARTS_SOUND_JS } from './parts-sound-bridge.js';
import {
  IFRAME_BASE_CSS,
  buildCompiledMotionClipsCss,
  buildDesignSystemCssVars,
  buildDesignSystemCssVarsMap,
  safeFontLinks,
  sanitizeCustomScreenJs,
} from './stage-renderer.js';

/** Unlike a screen, the board is as wide as its frame and scrolls as far as its content */
const BOARD_CSS = `
html, body { width: auto; height: auto; overflow: visible; }
#gdt-stage-root { width: auto; height: auto; overflow: visible; }`;

/**
 * Same hosts the capture session allows. This policy and the sandboxed frame are what contain model-written code,
 * so the parts go in as written.
 */
const BOARD_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://fastly.jsdelivr.net",
  'font-src data: https://fonts.gstatic.com https://cdn.jsdelivr.net https://fastly.jsdelivr.net',
  'img-src data: blob:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Live token updates. The event is for scripts that have read a variable, since CSS follows by itself */
const BOARD_BRIDGE_JS = `(function () {
  window.addEventListener('message', function (ev) {
    var msg = ev.data;
    if (ev.source !== window.parent || !msg || !msg.__gdtParent || msg.type !== 'gdt:set-tokens') return;
    for (var name in msg.vars) document.documentElement.style.setProperty(name, msg.vars[name]);
    window.dispatchEvent(new Event('gdt:tokens-changed'));
  });
})();`;

export function buildAuthoredPartsDocument(ds: ResolvedDesignSystem, parts: AuthoredParts): string {
  const js = sanitizeCustomScreenJs(parts.js ?? '');
  return `<!DOCTYPE html>
<html lang="ko" dir="${ds.scriptProfile.direction}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${BOARD_CSP}" />
${safeFontLinks(parts.fontImports ?? [])}
<style>
:root { ${buildDesignSystemCssVars(ds).replace(/</g, '\\3c ')} }
${IFRAME_BASE_CSS}
${BOARD_CSS}
${buildCompiledMotionClipsCss(ds).replace(/<\/style/gi, '')}
${parts.css.replace(/<\/style/gi, '<\\/style')}
</style>
</head>
<body>
<div id="gdt-stage-root">
${parts.html}
</div>
<script>${BOARD_BRIDGE_JS}</script>
<script>${PARTS_SOUND_JS}</script>
${js && `<script>(function () { try {\n${js}\n} catch (err) { console.warn('[GDT Screen JS]', err); } })();</script>`}
</body>
</html>`;
}

const VAR_USE = /var\(\s*(--gdt-[a-z0-9-]+)/gi;
/** `--gdt-x: 1` in CSS or a style attribute, `setProperty('--gdt-x', 1)` in script */
const VAR_DEFINITION = /(--gdt-[a-z0-9-]+)(?:['"]?\s*:|['"]\s*,)/gi;

const allSource = ({ html, css, js = '' }: AuthoredParts) => `${html}\n${css}\n${js}`;

function usedVariables(parts: AuthoredParts): string[] {
  const names = [...allSource(parts).matchAll(VAR_USE)].map((m) => m[1].toLowerCase());
  return [...new Set(names)];
}

/** `var(--gdt-*)` names the parts read that no token provides */
export function findUnknownPartVariables(ds: ResolvedDesignSystem, parts: AuthoredParts): string[] {
  const known = new Set(Object.keys(buildDesignSystemCssVarsMap(ds)));
  for (const match of allSource(parts).matchAll(VAR_DEFINITION)) known.add(match[1].toLowerCase());
  return usedVariables(parts).filter((name) => !known.has(name));
}

/** Short variable families whose names differ from the token path they come from */
const SHORT_FAMILIES: ReadonlyArray<[prefix: string, path: string]> = [
  ['--gdt-hex-', 'color.'],
  ['--gdt-radius-', 'shape.'],
  ['--gdt-font-size-', 'typography.size.'],
  ['--gdt-font-weight-', 'typography.weight.'],
  ['--gdt-font-', 'typography.family.'],
  ['--gdt-line-height-', 'typography.lineHeight.'],
  ['--gdt-letter-spacing-', 'typography.letterSpacing.'],
  ['--gdt-control-', 'sizing.control.'],
  ['--gdt-duration-', 'motion.duration.'],
  ['--gdt-easing-', 'motion.easing.'],
  ['--gdt-stroke-width', 'frame.panel'],
  ['--gdt-bottom-lip', 'frame.panel'],
  ['--gdt-glass-blur', 'surface.panel'],
  ['--gdt-sheen-intensity', 'surface.panel'],
  ['--gdt-shadow-opacity', 'material.shadow.opacity'],
];

/** Tokens the parts read, in the order the design system lists them */
export function listPartTokenPaths(ds: ResolvedDesignSystem, parts: AuthoredParts): string[] {
  const pathByVar = new Map(Object.keys(ds.tokens).map((path) => [tokenPathToCssVar(path), path]));
  const found = new Set<string>();
  for (const name of usedVariables(parts)) {
    const family = SHORT_FAMILIES.find(([prefix]) => name.startsWith(prefix));
    let candidate = family && !pathByVar.has(name) ? tokenPathToCssVar(family[1] + name.slice(family[0].length)) : name;
    // A field of a composite token (`--gdt-interaction-hover-scale`) belongs to the token its name starts with
    while (candidate.length > '--gdt-'.length && !pathByVar.has(candidate)) {
      candidate = candidate.slice(0, Math.max(candidate.lastIndexOf('-'), 0));
    }
    const path = pathByVar.get(candidate);
    if (path) found.add(path);
  }
  return Object.keys(ds.tokens).filter((path) => found.has(path));
}
