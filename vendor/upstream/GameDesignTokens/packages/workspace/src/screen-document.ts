/**
 * The format of `screens/<id>.html`: one readable page that is both the mockup people open and the source
 * tools edit. Pure text in, text out.
 *
 * Generated parts (`gdt-tokens`, `gdt-runtime`, font links) are replaced in place, so refreshing them never
 * rewrites what an author wrote. Any plain HTML page is accepted; extra <style>/<script> blocks count as source.
 */

import type { FixtureVariantKind, ScreenNode, ScreenSpec } from '@gdt/schema';
import type { ResolvedDesignSystem } from '@gdt/core';
import {
  IFRAME_BASE_CSS,
  buildCompiledComponentsCss,
  buildCompiledMotionClipsCss,
  buildDesignSystemCssVars,
  buildDesignSystemCssVarsMap,
  buildSharedPartsCss,
} from '@gdt/renderer-web';
import { SCREEN_RUNTIME_JS } from './screen-runtime.js';

export interface ScreenProblem {
  /** Path relative to the project folder */
  file: string;
  message: string;
  /** 'error': the file could not be read as a screen. 'warning': it loads, but something will not work */
  severity: 'error' | 'warning';
}

/** What the generated blocks are built from */
export interface GeneratedParts {
  ds: ResolvedDesignSystem;
  /** Screens that exist next to this file */
  screenIds: readonly string[];
}

export interface ParsedScreen {
  spec: ScreenSpec;
  warnings: string[];
}

/** Values for a page that does not carry its own `gdt-screen` data */
export type ScreenDefaults = Partial<Pick<ScreenSpec, 'name' | 'category' | 'layer' | 'description'>>;

const BLOCK = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
/** A block that ran past its own missing closing tag into the next one */
const SWALLOWED = /<(?:script|style)\b[^>]*\bid=["']gdt-/i;
const UNCLOSED = /<(script|style)\b[^>]*>/i;
const FONT_HOST = /^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net)\//i;
const JS_WRAPPER = /^\s*\(function \(\) \{\n([\s\S]*)\n\}\)\(\);\s*$/;
const FIXTURES: FixtureVariantKind[] = ['standard', 'empty', 'maxOverflow', 'longText', 'cjk'];

const attr = (attrs: string, name: string): string | undefined => {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? match[1] ?? match[2] ?? match[3] : undefined;
};
const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unescapeHtml = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const trimLines = (text: string) => text.replace(/^(?:[ \t]*\n)+/, '').trimEnd();

/** Keeps a script from ending, or hiding, the block it is written in */
function escapeScript(code: string): string {
  const js = trimLines(code).replace(/<\/script/gi, '<\\/script');
  return /<script/i.test(js) ? js.replace(/<!--/g, '<\\!--') : js;
}

function defaultRoot(id: string): ScreenNode {
  return { id: `${id}-root`, kind: 'SafeZone', children: [] };
}

function defaultFixtures(): ScreenSpec['fixtures'] {
  return Object.fromEntries(FIXTURES.map((kind) => [kind, {}])) as ScreenSpec['fixtures'];
}

const DEFAULT_ACTS: ScreenSpec['acts'] = [{ id: 'default', label: '기본', description: '' }];

function generatedCss({ ds }: GeneratedParts): string {
  const page =
    'html{width:100%;height:100%;background:#17191f}body{position:absolute;left:0;top:0;transform-origin:0 0}';
  // One line per part, so the generated block does not push the author's own code out of view
  const fold = (css: string) => css.trim().replace(/\s*\n\s*/g, ' ');
  // Imports only work before any rule, and a font <link> would be read back as the screen's own
  const partFonts = (ds.spec.authoredDesign?.parts.fontImports ?? []).filter((url) => FONT_HOST.test(url));
  return [
    '/* 자동 생성: gdt.project.json의 토큰과 공통 부품입니다. 직접 고치면 다음 갱신 때 사라집니다. */',
    ...partFonts.map((url) => `@import url(${JSON.stringify(url)});`),
    `:root{${buildDesignSystemCssVars(ds)}}`,
    fold(buildSharedPartsCss(ds)),
    fold(IFRAME_BASE_CSS),
    page,
    fold(buildCompiledMotionClipsCss(ds)),
    fold(buildCompiledComponentsCss(ds, buildDesignSystemCssVarsMap(ds))),
  ]
    .join('\n')
    .replace(/<\/style/gi, '');
}

const tokensBlock = (parts: GeneratedParts) => `<style id="gdt-tokens">\n${generatedCss(parts)}\n</style>`;
const fontLinks = (urls: unknown) =>
  (Array.isArray(urls) ? urls : [])
    .filter((url): url is string => typeof url === 'string' && FONT_HOST.test(url))
    .map((url) => `<link rel="stylesheet" data-gdt-font href="${escapeHtml(url)}">\n`)
    .join('');
const runtimeBlock = (parts: GeneratedParts) =>
  `<script id="gdt-runtime" data-screens="${[...parts.screenIds].sort().join(',')}">\n${SCREEN_RUNTIME_JS}\n</script>`;

export function serializeScreen(screen: ScreenSpec, parts: GeneratedParts): string {
  const { customHtml = '', customCss = '', customJs = '', root, fixtures, ...meta } = screen;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const data = {
    ...meta,
    ...(same(root, defaultRoot(screen.id)) ? {} : { root }),
    ...(same(fixtures, defaultFixtures()) ? {} : { fixtures }),
  };
  const css = trimLines(customCss).replace(/<\/style/gi, '');
  const js = escapeScript(customJs);

  return `<!doctype html>
<html lang="ko" dir="${parts.ds.scriptProfile.direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(screen.name)}</title>
${fontLinks(screen.fontImports)}<script type="application/json" id="gdt-screen">
${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}
</script>
${tokensBlock(parts)}
<style id="gdt-screen-css">
${css}
</style>
</head>
<body>
<div id="gdt-stage-root" class="gdt-custom-screen-root" data-screen-id="${escapeHtml(screen.id)}" data-active-act="${escapeHtml(screen.acts[0]?.id ?? 'default')}">
${trimLines(customHtml)}
</div>
${runtimeBlock(parts)}
<script id="gdt-screen-js">
(function () {
${js}
})();
</script>
</body>
</html>
`;
}

/** Replaces only the generated blocks. Null when the page does not have the standard parts yet. */
export function refreshGeneratedBlocks(text: string, parts: GeneratedParts): string | null {
  const found = { tokens: false, runtime: false, meta: false };
  const withoutFonts = text.replace(/<link\b[^>]*\bdata-gdt-font\b[^>]*>\r?\n?/gi, '');
  const next = withoutFonts.replace(BLOCK, (block, tag?: string, attrs = '', content = '') => {
    const id = tag && attr(attrs, 'id');
    if (id === 'gdt-screen') {
      found.meta = true;
      return fontLinks((JSON.parse(content) as Partial<ScreenSpec>).fontImports) + block;
    }
    if (id === 'gdt-tokens') {
      found.tokens = true;
      return tokensBlock(parts);
    }
    if (id === 'gdt-runtime') {
      found.runtime = true;
      return runtimeBlock(parts);
    }
    return block;
  });
  if (!found.tokens || !found.runtime || !found.meta || !/<div\b[^>]*\bid="gdt-stage-root"/.test(next)) return null;
  return next.replace(/(<html\b[^>]*\bdir=")[^"]*/i, `$1${parts.ds.scriptProfile.direction}`);
}

/** Puts omitted and default values in one form, so a screen compares equal however it was stored. */
export function normalizeScreen(id: string, screen: Partial<ScreenSpec>, defaults: ScreenDefaults = {}): ScreenSpec {
  const { fontImports, customHtml, customCss, customJs, ...rest } = screen;
  return {
    ...rest,
    id,
    name: screen.name || defaults.name || id,
    category: screen.category ?? defaults.category ?? 'custom',
    description: screen.description ?? defaults.description ?? '',
    defaultBackdrop: screen.defaultBackdrop ?? 'dark-dungeon',
    layer: screen.layer ?? defaults.layer ?? 'menu',
    root: screen.root ?? defaultRoot(id),
    acts: Array.isArray(screen.acts) && screen.acts.length > 0 ? screen.acts : DEFAULT_ACTS,
    fixtures: screen.fixtures ?? defaultFixtures(),
    ...(Array.isArray(fontImports) && fontImports.length > 0 ? { fontImports } : {}),
    customHtml: trimLines(customHtml ?? ''),
    customCss: trimLines(customCss ?? ''),
    customJs: escapeScript(customJs ?? ''),
  };
}

/** @throws when the `gdt-screen` data is not valid JSON or a block has lost its closing tag */
export function parseScreen(id: string, source: string, defaults: ScreenDefaults = {}): ParsedScreen {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const warnings: string[] = [];
  const css: string[] = [];
  const js: string[] = [];
  const fonts: string[] = [];
  let meta: Partial<ScreenSpec> = {};

  const markup = text.replace(BLOCK, (block, tag?: string, attrs = '', content = '') => {
    if (!tag) return block;
    const blockId = attr(attrs, 'id');
    if (SWALLOWED.test(content)) throw new Error(`<${tag}${blockId ? ` id="${blockId}"` : ''}>의 닫는 태그가 없습니다.`);
    if (blockId === 'gdt-tokens' || blockId === 'gdt-runtime') return '';
    if (blockId === 'gdt-screen') {
      try {
        meta = JSON.parse(content) as Partial<ScreenSpec>;
      } catch (error) {
        throw new Error(`gdt-screen 정보가 올바른 JSON이 아닙니다. ${String((error as Error).message)}`);
      }
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('gdt-screen 정보는 객체여야 합니다.');
      return '';
    }
    if (tag.toLowerCase() === 'style') {
      const media = attr(attrs, 'media');
      css.push(media ? `@media ${media} {\n${trimLines(content)}\n}` : trimLines(content));
      return '';
    }
    const src = attr(attrs, 'src');
    const type = attr(attrs, 'type');
    if (src) warnings.push(`외부 스크립트는 실행되지 않습니다: ${src}`);
    else if (type && !/^(text|application)\/javascript$|^module$/i.test(type)) {
      warnings.push(`지원하지 않는 script 형식이라 제외했습니다: ${type}`);
    } else {
      const wrapped = blockId === 'gdt-screen-js' ? content.match(JS_WRAPPER) : null;
      const code = trimLines(wrapped ? wrapped[1]! : content);
      if (code) js.push(code);
    }
    return '';
  });

  const unclosed = markup.replace(/<!--[\s\S]*?-->/g, '').match(UNCLOSED);
  if (unclosed) throw new Error(`<${unclosed[1]}>의 닫는 태그가 없습니다.`);

  for (const [tag] of markup.matchAll(/<link\b[^>]*>/gi)) {
    const href = unescapeHtml(attr(tag, 'href') ?? '');
    if (FONT_HOST.test(href)) fonts.push(href);
    else if (/stylesheet/i.test(attr(tag, 'rel') ?? '')) {
      warnings.push(`외부 스타일 파일은 적용되지 않습니다. 화면 파일 안에 넣어 주세요: ${href}`);
    }
  }

  const open = markup.match(/<body\b([^>]*)>/i);
  if (open?.[1]!.trim()) warnings.push(`<body>의 속성은 유지되지 않습니다. 안쪽 요소로 옮겨 주세요: ${open[1]!.trim()}`);
  let html = open ? markup.slice(open.index! + open[0].length) : markup.replace(/<head\b[\s\S]*?<\/head>/i, '');
  html = html.replace(/<\/body>[\s\S]*$/i, '').replace(/<!doctype[^>]*>|<\/?(?:html|link|meta|base)\b[^>]*>/gi, '');
  // What follows the stage in the page follows it again when written back, so the last closing tag is the stage's.
  const stage = html.match(/<div\b[^>]*\bid=["']gdt-stage-root["'][^>]*>/i);
  if (stage) html = html.slice(stage.index! + stage[0].length).replace(/<\/div>\s*$/i, '');

  if (/<[a-z][^<>]*\son[a-z]+\s*=/i.test(html)) {
    warnings.push('onclick 같은 태그 속 이벤트는 화면 스크립트의 함수를 부르지 못합니다. addEventListener를 사용하세요.');
  }
  if (meta.id && meta.id !== id) warnings.push(`파일 이름을 화면 ID로 사용합니다: ${id} (파일 안에는 ${meta.id})`);
  const title = markup.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const fontImports = [...new Set([...(Array.isArray(meta.fontImports) ? meta.fontImports : []), ...fonts])];
  const spec = normalizeScreen(
    id,
    {
      ...meta,
      name: meta.name || defaults.name || (title ? unescapeHtml(title) : id),
      fontImports,
      customHtml: html,
      customCss: css.filter(Boolean).join('\n\n'),
      customJs: js.join('\n\n'),
    },
    defaults
  );
  return { spec, warnings };
}
