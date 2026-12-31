/**
 * @gdt/core — Raw Value Sources
 * Reads HTML, CSS and JS just far enough to know where style values are written. Scene art is left out here.
 * Masked text keeps its length, so an offset in it is an offset in the source.
 */

export interface StyleDeclaration {
  /** Lower case, except custom properties */
  property: string;
  value: string;
  offset: number;
}

export interface SourceReader {
  declarations: StyleDeclaration[];
  /** Script strings that are not markup or CSS */
  literals: Array<{ value: string; offset: number; takesColor: boolean }>;
}

const blank = (text: string) => text.replace(/[^\n]/g, ' ');

const ART_START = /^\/\*\s*gdt-art\s*\*\/$/;
const ART_END = /\/\*\s*\/gdt-art\s*\*\//g;

/** Tells where the scene art that starts with a comment ends, or -1. Without an end mark nothing is art. */
function artFinder(text: string): (commentStart: number, commentEnd: number) => number {
  const ends = [...text.matchAll(ART_END)].map((m) => m.index + m[0].length);
  let at = 0;
  return (commentStart, commentEnd) => {
    if (commentEnd - commentStart > 40 || !ART_START.test(text.slice(commentStart, commentEnd))) return -1;
    while (at < ends.length && ends[at]! <= commentEnd) at += 1;
    return ends[at] ?? -1;
  };
}

/** Blanks comments, scene art and what is inside url(), so that none of it reads as a value */
function maskCss(text: string): string {
  const out: string[] = [];
  const artEnd = artFinder(text);
  let done = 0;
  const next = /"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'?|\/\*|\burl\(\s*/gi;
  for (let m = next.exec(text); m; m = next.exec(text)) {
    if (m[0][0] === '"' || m[0][0] === "'") continue;
    let from = m.index;
    let end: number;
    if (m[0] === '/*') {
      const close = text.indexOf('*/', from + 2);
      end = close === -1 ? text.length : close + 2;
      const art = artEnd(from, end);
      if (art !== -1) end = art;
    } else {
      from = next.lastIndex;
      const quote = text[from];
      const close = quote === '"' || quote === "'" ? text.indexOf(quote, from + 1) + 1 : text.indexOf(')', from);
      end = close <= 0 ? text.length : close;
    }
    out.push(text.slice(done, from), blank(text.slice(from, end)));
    done = end;
    next.lastIndex = end;
  }
  out.push(text.slice(done));
  return out.join('');
}

const DECLARATION = /^\s*(--[\w\u0080-\uffff-]+|-?[a-z][\w-]*)\s*:/i;
/** These describe a font or a variable; `var()` does not work in them */
const DEFINITION_BLOCK = /^\s*@(?:font-face|property|counter-style|font-palette-values)\b/i;

/** @param insideBlock true for a style attribute, which is a declaration list without braces */
function readDeclarations(masked: string, base: number, into: SourceReader, insideBlock: boolean): void {
  const blocks: boolean[] = insideBlock ? [true] : [];
  let start = 0;
  let paren = 0;
  const flush = (end: number) => {
    if (!blocks[blocks.length - 1]) return;
    const chunk = masked.slice(start, end);
    const m = DECLARATION.exec(chunk);
    if (!m) return;
    const name = m[1]!;
    into.declarations.push({
      property: name.startsWith('--') ? name : name.toLowerCase(),
      value: chunk.slice(m[0].length),
      offset: base + start + chunk.length - chunk.trimStart().length,
    });
  };
  for (const { 0: token, index } of masked.matchAll(/"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'?|[(){};]/g)) {
    if (token === '(') paren += 1;
    else if (token === ')') paren = Math.max(0, paren - 1);
    else if (token === '{') {
      blocks.push(!DEFINITION_BLOCK.test(masked.slice(start, index)));
      start = index + 1;
      paren = 0;
    } else if (token === '}') {
      flush(index);
      blocks.pop();
      start = index + 1;
      paren = 0;
    } else if (token === ';' && paren === 0) {
      flush(index);
      start = index + 1;
    }
  }
  flush(masked.length);
}

export function readCss(text: string, into: SourceReader, base = 0): void {
  readDeclarations(maskCss(text), base, into, false);
}

const ENTITIES: Record<string, string> = { '&quot;': '"', '&#34;': '"', '&#39;': "'", '&apos;': "'", '&amp;': '&' };

function readStyleAttribute(value: string, base: number, into: SourceReader): void {
  const plain = value.replace(/&(?:quot|#34|#39|apos|amp);/g, (entity) => ENTITIES[entity]!.padEnd(entity.length));
  readDeclarations(maskCss(plain), base, into, true);
}

const COLOR_ATTRIBUTE = /^(?:fill|stroke|stop-color|flood-color|lighting-color|color)$/i;

function readAttribute(name: string, value: string, base: number, into: SourceReader): void {
  if (/^style$/i.test(name)) readStyleAttribute(value, base, into);
  else if (COLOR_ATTRIBUTE.test(name)) {
    into.declarations.push({ property: name.toLowerCase(), value: maskCss(value), offset: base });
  }
}

const VOID_TAGS = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
const JS_TYPE = /^(?:module|(?:text|application)\/(?:java|ecma)script)?$/i;

export function readHtml(text: string, into: SourceReader, base = 0): void {
  const tag = /<!--|<(\/?)([a-z][^\s/>]*)/gi;
  const attribute = /[\s/]*([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
  // Inside scene art, or an SVG mask where only light and alpha count: its tag name and how many are open
  let skipped: { name: string; depth: number } | null = null;

  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    if (m[0] === '<!--') {
      const close = text.indexOf('-->', tag.lastIndex);
      tag.lastIndex = close === -1 ? text.length : close + 3;
      continue;
    }
    const name = m[2]!.toLowerCase();
    if (m[1]) {
      if (skipped?.name === name && (skipped.depth -= 1) === 0) skipped = null;
      continue;
    }

    const attributes: Array<{ name: string; value: string; offset: number }> = [];
    let at = tag.lastIndex;
    for (;;) {
      attribute.lastIndex = at;
      const a = attribute.exec(text);
      if (!a) break;
      at = attribute.lastIndex;
      const value = a[2] ?? a[3] ?? a[4] ?? '';
      attributes.push({ name: a[1]!, value, offset: at - value.length - (a[2] !== undefined || a[3] !== undefined ? 1 : 0) });
    }
    const close = text.indexOf('>', at);
    const end = close === -1 ? text.length : close + 1;
    const selfClosing = text[end - 2] === '/' || VOID_TAGS.test(name);
    tag.lastIndex = end;

    const isArt =
      name === 'mask' || name === 'clippath' || attributes.some((a) => /^data-gdt-(?:backdrop|art)$/i.test(a.name));
    if (skipped) {
      if (skipped.name === name && !selfClosing) skipped.depth += 1;
    } else if (isArt) {
      if (!selfClosing) skipped = { name, depth: 1 };
    } else {
      for (const a of attributes) readAttribute(a.name, a.value, base + a.offset, into);
    }

    if (name !== 'style' && name !== 'script') continue;
    const closing = new RegExp(`</${name}`, 'gi');
    closing.lastIndex = end;
    const stop = closing.exec(text)?.index ?? text.length;
    tag.lastIndex = stop;
    if (skipped) continue;
    const content = text.slice(end, stop);
    if (name === 'style') readCss(content, into, base + end);
    else if (JS_TYPE.test(attributes.find((a) => /^type$/i.test(a.name))?.value ?? '')) readJs(content, into, base + end);
  }
}

/** Stands for `${...}`. Reads as part of a name, so `${n}ms` and `#${hex}` are computed, not raw. */
const HOLE = '\ue000';

const REGEX_CAN_START = /(?:^|[=(,:;!&|?{}[+\-*%~^<>])$|\b(?:return|typeof|case|in|of|do|else|void|delete|throw|new|yield|await)$/;
const REGEX_LITERAL = /^\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/;

interface JsString {
  value: string;
  offset: number;
  /** Code just before the quote */
  before: string;
}

function findJsStrings(text: string): JsString[] {
  const found: JsString[] = [];
  const artEnd = artFinder(text);
  /** Templates being read: their pieces so far, and the open braces inside the current `${` */
  const templates: Array<{ start: number; pieces: string[]; braces: number; hole: number }> = [];
  const before = (at: number) => text.slice(Math.max(0, at - 80), at);
  const next = /"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'?|\/\/[^\n]*|\/\*|[`{}/]/g;

  const readTemplate = (from: number): number => {
    const template = templates[templates.length - 1]!;
    const stop = /\\[\s\S]|`|\$\{/g;
    stop.lastIndex = from;
    let m = stop.exec(text);
    while (m && m[0][0] === '\\') m = stop.exec(text);
    template.pieces.push(text.slice(from, m ? m.index : text.length));
    if (m?.[0] === '${') {
      template.hole = m.index;
      template.braces = 1;
      return stop.lastIndex;
    }
    templates.pop();
    found.push({ value: template.pieces.join(''), offset: template.start + 1, before: before(template.start) });
    return m ? stop.lastIndex : text.length;
  };

  for (let m = next.exec(text); m; m = next.exec(text)) {
    const token = m[0];
    const open = templates[templates.length - 1];
    if (token === '`') {
      templates.push({ start: m.index, pieces: [], braces: 0, hole: 0 });
      next.lastIndex = readTemplate(m.index + 1);
    } else if (token === '{') {
      if (open) open.braces += 1;
    } else if (token === '}') {
      if (open && (open.braces -= 1) === 0) {
        open.pieces.push(text.slice(open.hole, m.index + 1).replace(/[^\n]/g, HOLE));
        next.lastIndex = readTemplate(m.index + 1);
      }
    } else if (token === '/*') {
      const close = text.indexOf('*/', m.index + 2);
      const end = close === -1 ? text.length : close + 2;
      const art = artEnd(m.index, end);
      next.lastIndex = art === -1 ? end : art;
    } else if (token === '/') {
      if (!REGEX_CAN_START.test(before(m.index).trimEnd())) continue;
      const literal = REGEX_LITERAL.exec(text.slice(m.index, m.index + 1000));
      if (literal) next.lastIndex = m.index + literal[0].length;
    } else if (token[0] === '"' || token[0] === "'") {
      found.push({ value: token.slice(1, token.length > 1 && token.endsWith(token[0]!) ? -1 : undefined), offset: m.index + 1, before: before(m.index) });
    }
  }
  return found;
}

const STYLE_ASSIGNMENT = /\.style\.([a-z]+)\s*\+?=\s*$/i;
const SET_PROPERTY = /\bsetProperty\(\s*["'`]([\w-]+)["'`]\s*,\s*$/;
const STYLE_TEXT = /(?:\bcssText\s*\+?=|\bsetAttribute\(\s*["'`]style["'`]\s*,)\s*$/;
/** `#add` here names an element or an address */
const NAMES_ELEMENT =
  /(?:\b(?:querySelector|querySelectorAll|closest|matches|getElementById)|\$\$?)\(\s*$|\b(?:href|hash)["'`]?\s*(?:[:,]|[=!]?={1,2})\s*$/i;
const INLINE_ATTRIBUTE = /(?<![\w-])(style|fill|stroke|stop-color|flood-color|lighting-color|color)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const DECLARATION_TEXT = /^\s*(?:--[\w-]+|(?:-webkit-)?(?:color|background|border|outline|box-shadow|text-shadow|fill|stroke|animation|transition|font)[\w-]*)\s*:/i;
const STYLE_VALUE = /\bgradient\(|\d(?:px|r?em)\b|\b(?:solid|dashed|dotted|inset)\b/i;

const isHexList = (text: string) => {
  const parts = text.split(/[\s,;|]+/).filter(Boolean);
  return parts.length > 0 && parts.every((part) => /^#[0-9a-f]{3,8}$/i.test(part));
};

/** `q('#bed')` is a selector as far as anyone can tell; `parse('#1b1f1d')` and `parse('#fff')` are colours */
const looksLikeSelectorArgument = ({ value, before }: JsString) =>
  /[\w$]\(\s*$/.test(before) && /^#[a-f]+$/i.test(value) && !/^#(.)\1+$/i.test(value) && !/colou?r|fill|rgb|hex/i.test(before.slice(-24));

export function readJs(text: string, into: SourceReader, base = 0): void {
  for (const literal of findJsStrings(text)) {
    const offset = base + literal.offset;
    const value = literal.value.replace(/\\[^\n]/g, (escape) => (/["'`]/.test(escape[1]!) ? ` ${escape[1]}` : '  '));

    const property = STYLE_ASSIGNMENT.exec(literal.before)?.[1]?.replace(/[A-Z]|^webkit/g, (c) => `-${c.toLowerCase()}`)
      ?? SET_PROPERTY.exec(literal.before)?.[1];
    if (property && property !== 'css-text') {
      into.declarations.push({ property, value: maskCss(value), offset });
    } else if (STYLE_TEXT.test(literal.before)) {
      readStyleAttribute(value, offset, into);
    } else if (/<[a-z]/i.test(value)) {
      readHtml(value, into, offset);
    } else if (/\{[^{}]*:[^{}]*\}/.test(value)) {
      readCss(value, into, offset);
    } else if (DECLARATION_TEXT.test(value)) {
      readStyleAttribute(value, offset, into);
    } else {
      const attributes = [...value.matchAll(INLINE_ATTRIBUTE)];
      for (const a of attributes) {
        const content = a[2] ?? a[3] ?? '';
        readAttribute(a[1]!, content, offset + a.index + a[0].length - content.length - 1, into);
      }
      if (attributes.length > 0) continue;
      const masked = maskCss(value);
      const names = NAMES_ELEMENT.test(literal.before) || looksLikeSelectorArgument(literal);
      const takesColor = !names && (isHexList(masked) || STYLE_VALUE.test(masked) || !masked.includes('#'));
      into.literals.push({ value: masked, offset, takesColor });
    }
  }
}
