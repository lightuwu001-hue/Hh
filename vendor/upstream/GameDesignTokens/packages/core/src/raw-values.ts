/**
 * @gdt/core — Raw Value Check
 * Finds colours, fonts and times that parts and screens write directly instead of taking from a design token.
 * Reports only; the author decides whether to reuse a token, add one, or mark the place as scene art.
 */

import { readCss, readHtml, readJs, type SourceReader, type StyleDeclaration } from './raw-value-sources.js';

export interface RawValue {
  source: 'html' | 'css' | 'js';
  line: number;
  kind: 'color' | 'font' | 'time' | 'unknown-token';
  /** The declaration, or only its raw values when it is too long */
  text: string;
  property?: string;
}

export interface RawValueSources {
  html?: string;
  css?: string;
  js?: string;
}

const MAX_TEXT = 120;

const NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen'
  ).split(' ')
);
const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color']);
/** Properties where a word such as `gold` can only be the colour. Elsewhere it may be an area or animation name */
const TAKES_COLOR =
  /^--|color|background|^border|outline|shadow|^fill$|^stroke$|filter|text-(?:decoration|emphasis|fill|stroke)|^column-rule/;
const TAKES_TIME = /^--|^(?:-webkit-)?(?:animation|transition)/;
/** Only alpha counts in a mask, so its black is not a colour of the design */
const IS_MASK = /^(?:-webkit-)?mask/;

const VALUE_TOKEN =
  /"[^"\\]*(?:\\[\s\S][^"\\]*)*"?|'[^'\\]*(?:\\[\s\S][^'\\]*)*'?|#[\w\u0080-\uffff-]+|[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+(?![\w-]))?[%\w\u0080-\uffff-]*|[a-z_\u0080-\uffff-][\w\u0080-\uffff-]*\(?|[()/]/gi;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const TIME = /^([+-]?[\d.]+(?:e[+-]?\d+)?)(ms|s)$/i;

interface Frame {
  name: string;
  start: number;
  /** Colour channels before the alpha: true when written as a number */
  channels: boolean[];
  alpha: string | null;
  afterSlash: boolean;
  relative: boolean;
}

interface Judged {
  colors: string[];
  times: string[];
}

/** One pass over a CSS value. `var()` is skipped as a whole: its fallback only shows when the token is missing. */
function judgeValue(value: string, takesNames: boolean): Judged {
  const colors: string[] = [];
  const times: string[] = [];
  const stack: Frame[] = [];
  let varDepth = 0;

  for (const match of value.matchAll(VALUE_TOKEN)) {
    const token = match[0];
    const top = stack[stack.length - 1];
    if (varDepth > 0) {
      if (token.endsWith('(')) varDepth += 1;
      else if (token === ')') varDepth -= 1;
      continue;
    }
    if (token === ')') {
      const frame = stack.pop();
      if (frame && isLiteralColor(frame)) colors.push(value.slice(frame.start, match.index + 1));
      continue;
    }
    if (token.endsWith('(')) {
      top?.channels.push(false);
      const name = token.slice(0, -1).toLowerCase();
      if (name === 'var') varDepth = 1;
      else stack.push({ name, start: match.index, channels: [], alpha: null, afterSlash: false, relative: false });
      continue;
    }
    if (token === '/') {
      if (top) top.afterSlash = true;
      continue;
    }
    if (token[0] === '#') {
      if (HEX.test(token) && !isTransparentHex(token) && !(top?.name === 'color-mix' && /^#(?:0+|f+)$/i.test(token))) {
        colors.push(token);
      }
      continue;
    }
    if (/^[+-]?[\d.]/.test(token)) {
      if (top && (top.afterSlash || top.channels.length === 3)) top.alpha = token;
      else top?.channels.push(true);
      const time = TIME.exec(token);
      // 0.01ms is how reduced motion switches an animation off, not a duration anyone sees
      if (time && Math.abs(Number(time[1])) * (time[2]!.toLowerCase() === 's' ? 1000 : 1) > 1) times.push(token);
      continue;
    }
    if (token[0] === '"' || token[0] === "'") continue;
    const word = token.toLowerCase();
    if (top && COLOR_FUNCTIONS.has(top.name)) {
      if (word === 'from' && top.channels.length === 0) top.relative = true;
      // The first word of color() is the colour space
      else if (top.name !== 'color') top.channels.push(false);
    }
    if (!takesNames || !NAMED_COLORS.has(word)) continue;
    if (top?.name === 'color-mix' && (word === 'black' || word === 'white')) continue;
    colors.push(token);
  }
  return { colors, times };
}

/** `rgb(var(--rgb) / .5)` and `rgba(var(--rgb), .5)` take their colour from the variable */
function isLiteralColor({ name, channels, alpha, relative }: Frame): boolean {
  if (!COLOR_FUNCTIONS.has(name) || relative) return false;
  if (alpha !== null && parseFloat(alpha) === 0) return false;
  return channels[0] === true || channels.filter(Boolean).length >= 2;
}

const isTransparentHex = (hex: string) => (hex.length === 5 && hex[4] === '0') || (hex.length === 9 && hex.endsWith('00'));

const GENERIC_FONTS =
  /^(?:serif|sans-serif|monospace|cursive|fantasy|math|emoji|fangsong|system-ui|ui-(?:serif|sans-serif|monospace|rounded)|-apple-system|blinkmacsystemfont|inherit|initial|unset|revert|revert-layer)$/i;
const FONT_SHORTHAND_WORD =
  /^(?:normal|italic|oblique|bold|bolder|lighter|small-caps|(?:ultra|extra|semi)-(?:condensed|expanded)|condensed|expanded|(?:xx?-|xxx-)?(?:small|large)|medium|smaller|larger|caption|icon|menu|message-box|small-caption|status-bar)$/i;

function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (const { 0: token, index } of value.matchAll(/"[^"]*"?|'[^']*'?|[(),]/g)) {
    if (token === '(') depth += 1;
    else if (token === ')') depth -= 1;
    else if (token === ',' && depth === 0) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

/** What follows weight, size and line height: `700 48px/1.1 Arial Black` */
function shorthandFamily(text: string): string {
  const closed = /(?:"[^"]*"|'[^']*'|\([^()]*\))$/.exec(text);
  if (closed) return closed[0];
  const words = text.split(/\s+/);
  let from = words.length;
  while (from > 0 && /^[a-z_\u0080-\uffff-]/i.test(words[from - 1]!) && !FONT_SHORTHAND_WORD.test(words[from - 1]!)) from -= 1;
  return words.slice(from).join(' ');
}

/** Families named before the first variable; those after it only stand in for it. */
function rawFonts(property: string, value: string): string[] {
  const found: string[] = [];
  const parts = splitTopLevel(value.replace(/!\s*important\s*$/i, ''));
  for (const [index, part] of parts.entries()) {
    const family = index === 0 && property === 'font' ? shorthandFamily(part.trim()) : part.trim();
    if (family.includes('(') || HOLE_TEXT.test(family)) break;
    const name = family.replace(/^["']\s*|\s*["']$/g, '').trim();
    if (name && !GENERIC_FONTS.test(name)) found.push(family);
  }
  return found;
}

/** What a reader leaves where a script computes the text */
const HOLE_TEXT = /\ue000/;

const TOKEN_USE = /var\(\s*(--gdt-[\w-]+)\s*[,)]/gi;
/** `--gdt-x: 1` in CSS or a style attribute, `setProperty('--gdt-x', 1)` in script, `@property --gdt-x {` */
const TOKEN_DEFINITION = /(--gdt-[\w-]+)(?:['"`]?\s*:|['"`]\s*,|\s*\{)/gi;

/** @param options.knownVariables names such as '--gdt-color-x' that the project's tokens provide. Without it unknown-token is not checked. */
export function findRawValues(sources: RawValueSources, options: { knownVariables?: Iterable<string> } = {}): RawValue[] {
  const readers: Array<[RawValue['source'], (text: string, into: SourceReader) => void]> = [
    ['html', readHtml],
    ['css', readCss],
    ['js', readJs],
  ];
  const read = readers.map(([source, reader]) => {
    const text = sources[source] ?? '';
    const into: SourceReader = { declarations: [], literals: [] };
    if (text) reader(text, into);
    return { source, text, into };
  });

  let known: Set<string> | null = null;
  if (options.knownVariables) {
    known = new Set([...options.knownVariables].map((name) => name.toLowerCase()));
    for (const { text } of read) for (const m of text.matchAll(TOKEN_DEFINITION)) known.add(m[1]!.toLowerCase());
  }
  const unknownIn = (value: string): string[] =>
    known ? [...new Set([...value.matchAll(TOKEN_USE)].map((m) => m[1]!))].filter((name) => !known!.has(name.toLowerCase())) : [];

  const maskOnly = variablesOnlyMasksRead(read.flatMap(({ into }) => into.declarations));
  const found: RawValue[] = [];
  for (const { source, text, into } of read) {
    const lineAt = lineCounter(text);
    const here: Array<RawValue & { offset: number }> = [];
    const add = (offset: number, kind: RawValue['kind'], raw: string[], whole: string, property?: string) => {
      if (raw.length === 0) return;
      here.push({ source, line: lineAt(offset), kind, text: excerpt(whole, raw, property), ...(property ? { property } : {}), offset });
    };

    for (const { property, value, offset } of into.declarations) {
      const whole = `${property}: ${value.trim()}`;
      const { colors, times } = judgeValue(value, TAKES_COLOR.test(property));
      if (!IS_MASK.test(property) && !maskOnly.has(property)) add(offset, 'color', colors, whole, property);
      if (TAKES_TIME.test(property)) add(offset, 'time', times, whole, property);
      if (property === 'font' || property === 'font-family') add(offset, 'font', rawFonts(property, value), whole, property);
      add(offset, 'unknown-token', unknownIn(value), whole, property);
    }
    for (const { value, offset, takesColor } of into.literals) {
      if (takesColor) add(offset, 'color', judgeValue(value, false).colors, value.trim());
      add(offset, 'unknown-token', unknownIn(value), value.trim());
    }
    here.sort((a, b) => a.offset - b.offset);
    for (const { offset: _offset, ...item } of here) found.push(item);
  }
  return found;
}

/** `--fade: linear-gradient(#000, transparent)` that only a mask reads is part of that mask */
function variablesOnlyMasksRead(declarations: StyleDeclaration[]): Set<string> {
  const inMask = new Set<string>();
  const elsewhere = new Set<string>();
  for (const { property, value } of declarations) {
    for (const m of value.matchAll(/var\(\s*(--[\w\u0080-\uffff-]+)/gi)) (IS_MASK.test(property) ? inMask : elsewhere).add(m[1]!);
  }
  for (const name of elsewhere) inMask.delete(name);
  return inMask;
}

function excerpt(whole: string, raw: string[], property?: string): string {
  const oneLine = (text: string) => text.replace(/\ue000+/g, '${…}').replace(/\s+/g, ' ');
  const text = oneLine(whole);
  if (text.length <= MAX_TEXT) return text;
  const short = oneLine(`${property ? `${property}: ` : ''}… ${[...new Set(raw)].join(' … ')} …`);
  return short.length <= MAX_TEXT ? short : `${short.slice(0, MAX_TEXT - 1)}…`;
}

function lineCounter(text: string): (offset: number) => number {
  const starts = [0];
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return (offset) => {
    let low = 0;
    let high = starts.length;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle;
    }
    return low + 1;
  };
}
