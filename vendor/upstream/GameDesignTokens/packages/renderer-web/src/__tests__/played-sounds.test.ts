import { describe, expect, it } from 'vitest';
import { findPlayedSounds } from '../played-sounds.js';

describe('sounds a script plays', () => {
  it('are the names in its calls', () => {
    const js = `gdtPlaySound('a'); window.gdtPlaySound( "b's" ); on(() => gdtPlaySound?.(\`c\`)); gdtPlaySound('d\\'e'); gdtPlaySound('a')`;
    expect(findPlayedSounds(js)).toEqual({ names: ['a', "b's", 'c', "d'e"], isComplete: true });
  });

  it('are not those in comments, strings and regular expressions', () => {
    const js = `// gdtPlaySound('no')
      /* gdtPlaySound('no') */ const s = "gdtPlaySound('no')", t = \`gdtPlaySound('no')\`, r = /gdtPlaySound\\('no'\\)/; click();`;
    expect(findPlayedSounds(js)).toEqual({ names: [], isComplete: true });
  });

  it('are found after a quote in a regular expression and an apostrophe in a template', () => {
    const js = "const r = /[\"']/; const t = `it's ${gdtPlaySound('inside')} /* `; gdtPlaySound('after');";
    expect(findPlayedSounds(js)).toEqual({ names: ['inside', 'after'], isComplete: true });
  });

  it('may be others too when the script does not say', () => {
    for (const js of ['gdtPlaySound(pick())', "gdtPlaySound('a' + b)", 'const play = gdtPlaySound;', "other.gdtPlaySound('a')", "gdtPlaySound('\\u0061')", "gdtPlaySound('a'); }"]) {
      expect(findPlayedSounds(js)).toEqual({ names: [], isComplete: false });
    }
  });

  it('are found without running the script', () => {
    const page = globalThis as { ran?: boolean };
    findPlayedSounds("globalThis.ran = true; gdtPlaySound('a')");
    findPlayedSounds("}); globalThis.ran = true; (function () { gdtPlaySound('a')");
    expect(page.ran).toBeUndefined();
  });
});
