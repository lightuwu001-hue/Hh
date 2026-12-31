import { describe, expect, it } from 'vitest';
import { PARTS_SOUND_JS } from '../parts-sound-bridge.js';

/** The page as the script sees it. A buffer is decoded to the text it was made from */
function openPage({ state = 'running', hasBeenActive = true } = {}) {
  const sent: unknown[] = [];
  const started: string[] = [];
  const warnings: string[] = [];
  const contexts: { state: string; gain: { value: number } }[] = [];
  let receive: (event: unknown) => void = () => {};
  const parent = { postMessage: (message: unknown) => sent.push(message) };
  class AudioContext {
    state = state;
    destination = {};
    gain = { value: 1 };
    constructor() {
      contexts.push(this);
    }
    createGain = () => ({ gain: this.gain, connect() {} });
    createBufferSource = () => ({ buffer: '', connect() {}, start(this: { buffer: string }) { started.push(this.buffer); } });
    decodeAudioData = async (bytes: string) => bytes;
    resume() {}
  }
  const page: Record<string, unknown> & { gdtPlaySound?: (name: string) => void } = {
    parent,
    addEventListener: (_name: string, listener: typeof receive) => (receive = listener),
  };
  new Function('window', 'AudioContext', 'navigator', 'console', PARTS_SOUND_JS)(
    page, AudioContext, { userActivation: { hasBeenActive } }, { warn: (text: string) => warnings.push(text) }
  );
  const send = (data: object, source: unknown = parent) => receive({ source, data: { __gdtParent: true, ...data } });
  return { play: page.gdtPlaySound!, send, sent, started, warnings, contexts };
}
const give = async (page: ReturnType<typeof openPage>) => {
  page.send({ type: 'gdt:set-sounds', files: { press: 'P', open: 'O' } });
  await Promise.resolve();
};

describe('sound on the parts page', () => {
  it('asks for its sounds, and is silent without any', () => {
    const page = openPage();
    expect(page.sent).toEqual([{ __gdtParts: true, type: 'gdt:parts-ready' }]);
    page.play('press');
    page.send({ type: 'gdt:set-muted', muted: true });
    expect([page.contexts.length, page.started, page.warnings]).toEqual([0, [], []]);
  });

  it('plays by name, also the same sound over itself, and names one there is not', async () => {
    const page = openPage();
    await give(page);
    page.play('press');
    page.play('press');
    page.play('open');
    page.play('nope');
    expect(page.started).toEqual(['P', 'P', 'O']);
    expect(page.warnings).toEqual(['[GDT] There is no sound "nope"']);
  });

  it('follows the mute, whether it comes before the sounds or while they play', async () => {
    const page = openPage();
    page.send({ type: 'gdt:set-muted', muted: true });
    await give(page);
    const { gain } = page.contexts[0]!;
    expect(gain.value).toBe(0);
    page.send({ type: 'gdt:set-muted', muted: false });
    expect(gain.value).toBe(1);
    page.send({ type: 'gdt:set-muted', muted: true }, {});
    expect(gain.value).toBe(1);
  });

  it('does not save up sounds the browser holds back, but plays one asked for from outside', async () => {
    const page = openPage({ state: 'suspended', hasBeenActive: false });
    await give(page);
    page.play('press');
    expect(page.started).toEqual([]);
    page.send({ type: 'gdt:play-sound', name: 'open' });
    expect(page.started).toEqual(['O']);
  });
});
