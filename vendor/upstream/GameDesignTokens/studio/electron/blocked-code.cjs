/**
 * @gdt/studio — Code that a screen file holds but the screen does not get
 * Names what sanitizeScreenHtml/Css in ai-bridge.cjs and buildPreviewDocument in screen-workspace.cjs take out,
 * so its author can write it another way.
 *
 * Must not know: who reads the messages, or how the code is taken out.
 */

/** Stylesheet hosts a screen document links to, as safeFontLinks in packages/renderer-web allows */
const FONT_URL_RE = /^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net)\//i;

/** A comment, a script or style block, or one opening tag with its attributes */
const HTML_PART =
  /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style)\b[^>]*>[\s\S]*?<\/\1\b[^>]*(?:>|$)|<([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi;
const BLOCKED_TAG = /^(?:script|iframe|object|embed|link|meta|base|style)\b/;
const ATTRIBUTE = /([^\s"'=/]+)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/g;

/** Comments and strings are matched so that what they mention is passed over */
const CSS_PART =
  /\/\*[\s\S]*?(?:\*\/|$)|(@import)\b(?:url\([^)]*(?:\)|$)|"[^"]*"|'[^']*'|[^;"'])+|url\s*\((\s*"(?:\\[\s\S]|[^"\\])*"\s*|\s*'(?:\\[\s\S]|[^'\\])*'\s*|[^()"']*)\)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|(expression)\s*\(/gi;

const FONT_PLACE = '웹폰트는 meta.json의 fontImports에 적습니다.';
const PLACE_BY_TAG = {
  script: '스크립트는 screen.js에 적습니다.',
  style: 'CSS는 screen.css에 적습니다.',
  link: FONT_PLACE,
};

const list = (found) => [...found].join(', ');

function findInHtml(html) {
  const tags = new Set();
  const scriptUrls = new Set();
  for (const [, block, name, attributes] of html.matchAll(HTML_PART)) {
    const tag = (block ?? name)?.toLowerCase();
    if (!tag) continue;
    if (BLOCKED_TAG.test(tag)) {
      tags.add(tag);
      continue;
    }
    for (const [text, attribute, value] of attributes.matchAll(ATTRIBUTE)) {
      if (/(?:href|src)$/i.test(attribute) && /^["']\s*javascript:/i.test(value)) scriptUrls.add(text);
    }
  }
  const messages = [...tags].map((tag) =>
    [`screen.html의 <${tag}> 태그는 화면에서 제거됩니다.`, PLACE_BY_TAG[tag]].filter(Boolean).join(' ')
  );
  if (scriptUrls.size > 0) {
    messages.push(`screen.html의 javascript: 주소는 화면에서 제거됩니다: ${list(scriptUrls)}`);
  }
  return messages;
}

function findInCss(css) {
  const messages = new Set();
  const remoteUrls = new Set();
  for (const [, atImport, rawUrl, expression] of css.matchAll(CSS_PART)) {
    if (atImport) messages.add(`screen.css의 @import는 화면에서 제거됩니다. ${FONT_PLACE}`);
    if (expression) messages.add('screen.css의 expression()은 화면에서 차단됩니다.');
    const url = rawUrl?.trim().replace(/^["']|["']$/g, '').trim() ?? '';
    if (/^https?:\/\//i.test(url)) remoteUrls.add(url);
    if (/^javascript\s*:/i.test(url)) messages.add('screen.css의 javascript: 주소는 화면에서 제거됩니다.');
  }
  if (remoteUrls.size > 0) messages.add(`screen.css의 외부 url()은 화면에서 불러오지 않습니다: ${list(remoteUrls)}`);
  return [...messages];
}

function findBlockedFonts(fontImports) {
  const blocked = (Array.isArray(fontImports) ? fontImports : [])
    .filter((url) => typeof url === 'string' && url.trim() && !FONT_URL_RE.test(url.trim()))
    .map((url) => url.trim());
  if (blocked.length === 0) return [];
  return [
    `meta.json의 fontImports는 https로 된 Google Fonts(fonts.googleapis.com)와 jsDelivr 주소만 불러옵니다. 제외된 주소: ${list(new Set(blocked))}`,
  ];
}

/** @returns one message for each kind of blocked code */
function findBlockedCode({ html = '', css = '', fontImports }) {
  return [...findInHtml(html), ...findInCss(css), ...findBlockedFonts(fontImports)];
}

module.exports = { FONT_URL_RE, findBlockedCode };
