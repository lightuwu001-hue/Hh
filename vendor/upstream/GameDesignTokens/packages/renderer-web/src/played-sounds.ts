/**
 * @gdt/renderer-web — Which sounds a script of the parts plays
 *
 * Owns: telling a call of gdtPlaySound from the same words in a comment, a string or a regular expression.
 * Must not know: which sounds there are.
 */

const MENTION = /(?<![\w$])gdtPlaySound(?![\w$])/g;
const NAMED_CALL = /^\s*(?:\?\.\s*)?\(\s*(?:"((?:\\["'`\\]|[^"\\\n])*)"|'((?:\\["'`\\]|[^'\\\n])*)'|`((?:\\["'`\\]|[^`\\$])*)`)\s*[,)]/;
/** A property of something else that has the same name */
const OTHER_OWNER = /(?<!(?<![\w$.])(?:window|self|globalThis)\s*\??)\.\s*$/;
/** No script may hold this outside a comment, a string or a regular expression */
const NOT_CODE = ' # ';

/** Compiles only; nothing of the script runs */
function parses(js: string): boolean {
  try {
    new Function(js);
    return true;
  } catch {
    return false;
  }
}

export interface PlayedSounds {
  /** Names written directly in a call */
  names: string[];
  /** false when the script may play others too: it puts a name together, passes the function on, or does not parse */
  isComplete: boolean;
}

/** The browser's own parser decides what is code: breaking the script at a mention stops it from parsing only there */
export function findPlayedSounds(js: string): PlayedSounds {
  const names = new Set<string>();
  if (!js.includes('gdtPlaySound')) return { names: [], isComplete: true };
  if (!parses(js)) return { names: [], isComplete: false };
  let isComplete = true;
  for (const mention of js.matchAll(MENTION)) {
    const end = mention.index + mention[0].length;
    const call = OTHER_OWNER.test(js.slice(Math.max(0, mention.index - 40), mention.index)) ? null : NAMED_CALL.exec(js.slice(end));
    const name = (call?.[1] ?? call?.[2] ?? call?.[3])?.replace(/\\(.)/g, '$1');
    // Already settled, whatever this mention is
    if (name === undefined ? !isComplete : names.has(name)) continue;
    if (parses(js.slice(0, end) + NOT_CODE + js.slice(end))) continue;
    if (name === undefined) isComplete = false;
    else names.add(name);
  }
  return { names: [...names], isComplete };
}
