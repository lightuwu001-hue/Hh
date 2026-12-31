import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTasteComposition } from '@gdt/core';
import type { AuthoredSounds } from '@gdt/schema';
import { previewAuthoredDesign } from '../../../scripts/portable/host.mjs';

const require = createRequire(import.meta.url);
type Capture = ((options: Record<string, unknown>) => Promise<Record<string, unknown>>) & { isSealed?: boolean };
type AgentCall = { prompt: string; cwd: string; imagePaths: string[]; stage: string };
type Outcome = { ok: boolean; error?: string; canceled?: boolean; sounds?: AuthoredSounds; partsJs?: string; warnings?: string[] };
type Measured = {
  durationMs: number; peakDb: number; rmsDb: number; loudness: number | null; atFullScale: number; silenceBeforeMs: number;
  silenceAfterMs: number; strongestHz: number; halfBelowHz: number; bands: { fromHz: number; toHz: number; share: number }[];
};
const { createHeadlessCapture } = require('../headless-capture.cjs') as {
  createHeadlessCapture: () => { captureScreen: Capture; close: () => Promise<void> } | null;
};
const { runSoundWorkspaceTask } = require('../sound-workspace.cjs') as {
  runSoundWorkspaceTask: (options: Record<string, unknown>) => Promise<Outcome>;
};
const { encodeWav, renderSounds } = require('../sound-page.cjs') as {
  encodeWav: (samples: { sampleRate: number; channels: Float32Array[] }) => Buffer;
  renderSounds: (options: Record<string, unknown>) => Promise<{
    sounds: { name: string; description: string; wav: Buffer; durationMs: number }[]; problems: string[]; consoleText: string; hostError?: string;
  }>;
};
const { analyseAudio, describeMeasurements, measureSamples } = require('../sound-analysis.cjs') as {
  analyseAudio: (file: Buffer, options: { capture: Capture; timeLimitMs?: number }) => Promise<{ measured?: Measured; png?: Buffer; problem?: string; hostError?: string }>;
  describeMeasurements: (measured: Measured) => string[];
  measureSamples: (channels: Float32Array[], rate: number) => Measured;
};
const { MADE_HERE, storeSounds } = require('../sound-library.cjs') as {
  MADE_HERE: string;
  storeSounds: (dir: string, sounds: object[], current: object[]) => { items: { name: string; assetId: string }[]; added: string[]; error?: string };
};
const { readUsage } = require('../asset-files.cjs') as { readUsage: (dir: string) => { usage: Record<string, { type: string }[]> } };

const RATE = 48000;
/** 200 ms of a sine with 50 ms of silence before and 100 ms after */
const tone = (hz: number, level: number) =>
  Float32Array.from({ length: RATE * 0.35 }, (_, i) =>
    i >= 2400 && i < 12000 ? level * Math.sin((2 * Math.PI * hz * (i - 2400)) / RATE) : 0
  );
const TONE_JS = (hz: number, level: number) =>
  `Float32Array.from({ length: ${RATE * 0.35} }, (_, i) => i >= 2400 && i < 12000 ? ${level} * Math.sin((2 * Math.PI * ${hz} * (i - 2400)) / ${RATE}) : 0)`;
const samplesOf = (wav: Buffer) => new Float32Array(new Uint8Array(wav.subarray(58)).buffer);

describe('measurements', () => {
  it('are right for a known tone', () => {
    const m = measureSamples([tone(1000, 0.5)], RATE);
    expect(m.durationMs).toBeCloseTo(350, 3);
    expect(m.peakDb).toBeCloseTo(-6.02, 2);
    expect(m.rmsDb).toBeCloseTo(-6.02 - 3.01 + 10 * Math.log10(200 / 350), 1);
    expect(m.strongestHz).toBeCloseTo(1000, 0);
    expect([m.atFullScale, Math.round(m.silenceBeforeMs), Math.round(m.silenceAfterMs)]).toEqual([0, 50, 100]);
    expect(m.bands.reduce((sum, band) => sum + band.share, 0)).toBeCloseTo(1, 6);
    const high = measureSamples([tone(6000, 0.5)], RATE);
    expect(high.bands.find((band) => band.fromHz === 4000)!.share).toBeGreaterThan(0.99);
  });

  it('give the loudness the standard gives: a 997 Hz sine at full scale on one channel is -3.01 LUFS', () => {
    for (const rate of [44100, 48000]) {
      const sine = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / rate));
      expect(measureSamples([sine], rate).loudness).toBeCloseTo(-3.01, 1);
      expect(measureSamples([sine, sine], rate).loudness).toBeCloseTo(0, 1);
    }
  });

  it('count samples at full scale', () => {
    expect(measureSamples([new Float32Array([0, 1, -1.5, 0.5])], RATE).atFullScale).toBe(2);
  });
});

const capture = createHeadlessCapture();
// close() is bounded, but can take over 30 s on a busy machine
afterAll(() => capture?.close(), 60000);

describe.skipIf(!capture)('sounds.js in a real browser', () => {
  const render = (script: string, over: Record<string, unknown> = {}) => renderSounds({ script, capture: capture!.captureScreen, ...over });

  it('gives its samples untouched, and the file measures as the samples do', async () => {
    const script = `
      sound('tone', '음', { sampleRate: ${RATE}, channels: [${TONE_JS(1000, 0.5)}] });
      const context = new OfflineAudioContext(2, 4410, 44100);
      const source = new ConstantSourceNode(context, { offset: 1.25 });
      source.connect(context.destination);
      source.start();
      sound('buffer', '버퍼', await context.startRendering());`;
    const { sounds, problems } = await render(script);
    expect(problems).toEqual([]);
    expect(sounds.map((s) => [s.name, s.description, Math.round(s.durationMs)])).toEqual([['tone', '음', 350], ['buffer', '버퍼', 100]]);
    const expected = tone(1000, 0.5);
    expect(sounds[0]!.wav.equals(encodeWav({ sampleRate: RATE, channels: [expected] }))).toBe(true);
    expect(samplesOf(sounds[0]!.wav)).toEqual(expected);
    expect(samplesOf(sounds[1]!.wav)).toEqual(new Float32Array(8820).fill(1.25));

    const [first, second, third] = await Promise.all(
      [...sounds.map((s) => s.wav), Buffer.from('not a sound')].map((file) => analyseAudio(file, { capture: capture!.captureScreen }))
    );
    // Two engines differ in the last bits of a sine, not in anything that is said
    expect(describeMeasurements(first!.measured!)).toEqual(describeMeasurements(measureSamples([expected], RATE)));
    // Nothing on the way cuts off what lies over full scale
    expect(second!.measured).toMatchObject({ atFullScale: 8820, sampleRate: 44100, channelCount: 2 });
    expect(first!.png!.subarray(1, 4).toString()).toBe('PNG');
    expect(third!.problem).toContain('decode');
  }, 60000);

  it('names what is wrong and keeps the rest', async () => {
    const at = (channels: string) => `{ sampleRate: ${RATE}, channels: ${channels} }`;
    const { sounds, problems } = await render(`sound('ok', '음', ${at('[new Float32Array([0.5])]')});
      sound('nan', '음', ${at('[new Float32Array([NaN, 1])]')});
      sound('zero', '음', ${at('[new Float32Array(9)]')});
      sound('none', '음', ${at('[new Float32Array(0)]')});
      sound('promise', '음', Promise.resolve());
      sound('ok', '음', ${at('[new Float32Array([1])]')});
      sound('mute', '', null);
      missing();`);
    expect(sounds.map((s) => s.name)).toEqual(['ok']);
    expect(problems).toEqual([
      expect.stringContaining('sound(nan) has 1 samples that are not finite'),
      expect.stringContaining('sound(zero) is empty'),
      expect.stringContaining('sound(none)'),
      expect.stringContaining('sound(promise) takes an AudioBuffer'),
      expect.stringContaining('sound(ok) was handed over before'),
      expect.stringContaining('sound(mute) needs a description'),
      'ReferenceError: missing is not defined (line 8)',
    ]);
    // Neither their number nor their length grows with what the script does
    const many = await render(`for (let i = 0; i < 50000; i += 1) sound('x'.repeat(300) + i, '음', null); throw new Error('y'.repeat(100000));`);
    expect(many.problems).toHaveLength(31);
    expect(many.problems.at(-1)).toBe('(49971 more problems)');
    expect(many.problems.join('').length).toBeLessThan(20000);
    expect((await render(`throw new Error('y'.repeat(100000))`)).problems[0]!.length).toBeLessThan(600);
    expect((await render('let a = 1;\nlet b = ;')).problems).toEqual([expect.stringMatching(/SyntaxError.*line 2/)]);
  }, 60000);

  it('reaches nothing outside, and does not hold up the next script when it hangs', async () => {
    const { consoleText } = await render(`
      for (const url of ['https://fonts.googleapis.com/css2', 'http://127.0.0.1:1/api/assets/file/a']) await fetch(url).catch((err) => console.log(err));
      console.log(typeof require, new Uint8Array(await recording('a')));
      await recording('b').catch((err) => console.log(err));`, { readRecording: (id: string) => (id === 'a' ? { bytes: Buffer.from([1, 2]) } : { problem: 'Recording "b" was deleted during the run' }) });
    expect(consoleText.trim().split('\n')).toEqual([
      'TypeError: Failed to fetch', 'TypeError: Failed to fetch', 'undefined {"0":1,"1":2}', 'Error: Recording "b" was deleted during the run',
    ]);
    const hung = await render('for (;;) {}', { timeLimitMs: 2000 });
    expect(hung.problems).toEqual(['sounds.js did not end within 2 seconds.']);
    const left = await render(`location.href = 'https://fonts.googleapis.com/'; await new Promise(() => {});`, { timeLimitMs: 5000 });
    expect([left.hostError, left.problems.length]).toEqual([undefined, 1]);
    expect((await render(`sound('a', '음', { sampleRate: 48000, channels: [new Float32Array([1])] })`)).sounds).toHaveLength(1);
  }, 60000);
});

describe.skipIf(!capture)('sound workspace', () => {
  let workspaceDir: string;
  const files = () => join(workspaceDir, 'gdt-workspace/assets');
  const manifest = () => JSON.parse(readFileSync(join(workspaceDir, 'gdt-workspace/assets.json'), 'utf8')).items as Record<string, unknown>[];
  const parts = { html: '<button class="b">확인</button>', css: '.b{color:red}', js: `const b = document.querySelector('.b');` };
  const write = (cwd: string, script: string, js?: string) => {
    if (!existsSync(join(cwd, 'target/identity.md'))) writeFileSync(join(cwd, 'target/identity.md'), '젖은 붓과 벼루');
    writeFileSync(join(cwd, 'target/sounds.js'), script);
    if (js !== undefined) writeFileSync(join(cwd, 'target/parts.js'), js);
  };
  const press = (hz: number) => `sound('press', '누를 때', { sampleRate: ${RATE}, channels: [${TONE_JS(hz, 0.5)}] });`;
  const plays = (name: string) => `${parts.js} b.onclick = () => gdtPlaySound('${name}');`;

  /** Pictures of the parts take seconds each and tell these tests nothing; the sounds are always real */
  const soundsOnly: Capture = Object.assign(async (options: Record<string, unknown>) => {
    if (options.use) return capture!.captureScreen(options);
    const path = join(String(options.outDir), 'render-1.png');
    mkdirSync(String(options.outDir), { recursive: true });
    writeFileSync(path, 'png');
    return { ok: true, shots: [{ actId: 'default', path }], issues: [] };
  }, { isSealed: true });

  const run = (runAgent: (call: AgentCall) => Promise<object>, over: Record<string, unknown> = {}, sounds?: AuthoredSounds) =>
    runSoundWorkspaceTask({
      workspaceDir,
      payload: {
        project: { ...createTasteComposition('Test'), authoredDesign: { tokens: {}, parts, sounds }, conceptStyleReference: { title: '먹', previewHtml: '<b>먹</b>', previewCss: 'b{}' } },
        prompt: '수묵 액션',
        ...(over.payload as object),
      },
      previewDesign: previewAuthoredDesign,
      captureScreen: soundsOnly,
      runAgent,
      ...Object.fromEntries(Object.entries(over).filter(([key]) => key !== 'payload')),
    });

  beforeEach(() => {
    workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-sound-test-'));
    mkdirSync(join(files(), 'recordings'), { recursive: true });
  });
  afterEach(() => rmSync(workspaceDir, { recursive: true, force: true }));

  it('hands over the material, shows each sound, and stores what was looked at', async () => {
    const mine = encodeWav({ sampleRate: RATE, channels: [tone(300, 0.2)] });
    writeFileSync(join(files(), 'recordings/press.wav'), mine);
    writeFileSync(join(files(), 'bought.wav'), mine);
    const calls: AgentCall[] = [];
    let cwd = '';
    const res = await run(async (call) => {
      calls.push(call);
      cwd = call.cwd;
      if (call.stage === 'create') {
        expect(readFileSync(join(cwd, 'style/specimen.html'), 'utf8')).toBe('<b>먹</b>');
        expect(readFileSync(join(cwd, 'parts/parts.css'), 'utf8')).toBe(parts.css);
        expect(readFileSync(join(cwd, 'target/parts.js'), 'utf8')).toBe(parts.js);
        expect(existsSync(join(cwd, 'tokens.json'))).toBe(true);
        expect(readFileSync(join(cwd, 'recordings/press.wav')).equals(mine)).toBe(true);
        write(cwd, `console.log('메모'); ${press(1000)} const own = await recording('press'); sound('own', '녹음', await new OfflineAudioContext(1, 1, ${RATE}).decodeAudioData(own));`, plays('prass'));
      } else if (calls.length === 2) {
        write(cwd, press(6000), plays('press'));
      }
      return { ok: true };
    });
    expect(calls.map((call) => call.stage)).toEqual(['create', 'review', 'review']);
    expect(calls[0]!.prompt).toContain('수묵 액션');
    expect(calls[0]!.prompt).toContain('await recording(id) gives');
    expect(calls[0]!.prompt).not.toContain('bought');
    expect(calls[0]!.prompt).toMatch(/id "press" \(recordings\/press\.wav\)[\s\S]*strongest frequency 300 Hz/);
    expect(calls[1]!.prompt).toMatch(/"press": 누를 때 — review-1\/sound-1\.png[\s\S]*strongest frequency 1000 Hz/);
    expect(calls[1]!.prompt).toContain('parts.js plays "prass", but there is no such sound.');
    expect(calls[1]!.prompt).toContain('review-1/console.txt');
    expect(calls[1]!.imagePaths[0]).toContain('sound-1.png');
    expect(calls[2]!.prompt).toContain('strongest frequency 6000 Hz');
    expect(calls[2]!.prompt).toContain('last review');

    expect(res).toMatchObject({ ok: true, warnings: [], partsJs: plays('press'), sounds: { script: press(6000) } });
    const [item] = res.sounds!.items;
    expect(item).toEqual({ name: 'press', description: '누를 때', assetId: expect.not.stringMatching(/^press$/) });
    const stored = manifest().find((entry) => entry.id === item!.assetId)!;
    expect(stored).toMatchObject({ kind: 'audio', displayName: 'press', purpose: '누를 때', source: MADE_HERE, durationMs: 350 });
    expect(readFileSync(join(files(), String(stored.file))).equals(encodeWav({ sampleRate: RATE, channels: [tone(6000, 0.5)] }))).toBe(true);
    expect(readFileSync(join(files(), 'recordings/press.wav')).equals(mine)).toBe(true);
    expect(existsSync(cwd)).toBe(false);
  }, 120000);

  it('revises from its own script, keeps what did not change and adds the rest next to it', async () => {
    const both = (hz: number) => `${press(1000)} sound('open', '열 때', { sampleRate: ${RATE}, channels: [${TONE_JS(hz, 0.5)}] });`;
    const first = await run(async ({ cwd }) => (write(cwd, both(500), plays('press')), { ok: true }));
    const before = readdirSync(files());
    const prompts: string[] = [];
    const second = await run(
      async ({ prompt, cwd, stage }) => {
        prompts.push(prompt);
        if (stage === 'create') {
          expect(readFileSync(join(cwd, 'target/sounds.js'), 'utf8')).toBe(both(500));
          write(cwd, both(700));
        }
        return { ok: true };
      },
      { payload: { note: '더 낮게', about: 'open' } },
      first.sounds
    );
    // Nothing changed after the first review, so there is nothing new to look at
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('about the sound "open":\n더 낮게');
    expect(prompts[0]).toMatch(/"open": 열 때 — current-sounds\/sound-2\.png[\s\S]*strongest frequency 500 Hz/);
    expect(prompts[0]).not.toContain('recordings/');
    expect(prompts[1]).toContain('Sounds that target/parts.js does not play: "press", "open"');
    const [pressBefore, openBefore] = first.sounds!.items;
    const [pressAfter, openAfter] = second.sounds!.items;
    expect(pressAfter).toEqual(pressBefore);
    expect(openAfter!.assetId).not.toBe(openBefore!.assetId);
    expect(readdirSync(files())).toEqual(expect.arrayContaining(before));

    writeFileSync(join(workspaceDir, 'gdt.project.json'), JSON.stringify({ authoredDesign: { sounds: second.sounds } }));
    expect(readUsage(workspaceDir).usage[openAfter!.assetId]).toMatchObject([{ type: 'parts' }]);
  }, 120000);

  it('hands over the images of the user and the research, and keeps what the sounds are to be for the next run', async () => {
    mkdirSync(join(workspaceDir, 'gdt-workspace/references'), { recursive: true });
    writeFileSync(join(workspaceDir, 'gdt-workspace/references/ink.png'), 'png');
    writeFileSync(
      join(workspaceDir, 'gdt-workspace/draft-session.json'),
      JSON.stringify({ references: [{ workspacePath: 'gdt-workspace/references/ink.png', intent: 'material', note: '먹의 질감' }] })
    );
    const calls: AgentCall[] = [];
    const first = await run(async (call) => {
      calls.push(call);
      if (call.stage === 'create') {
        expect(readFileSync(join(call.cwd, 'research/ui-sounds.md'), 'utf8')).toContain('Civilization VII');
        writeFileSync(join(call.cwd, 'target/sounds.js'), press(1000));
        writeFileSync(join(call.cwd, 'target/parts.js'), plays('press'));
      } else writeFileSync(join(call.cwd, 'target/identity.md'), '마른 붓\n');
      return { ok: true };
    });
    expect(calls[0]!.prompt).toContain('references/reference-1.png — reference image the user gave for the look, use for: material (먹의 질감)');
    expect(calls[0]!.imagePaths.some((path) => path.endsWith('reference-1.png'))).toBe(true);
    expect(calls[0]!.prompt).not.toContain('what they were made to be');
    expect(calls[1]!.prompt).toContain('identity.md must be written.');
    expect(first).toMatchObject({ ok: true, warnings: [], sounds: { identity: '마른 붓' } });

    const second = await run(async ({ prompt, cwd, stage }) => {
      if (stage === 'create') {
        expect(prompt).toContain('identity.md, what they were made to be, written for the look there was at that time');
        expect(readFileSync(join(cwd, 'target/identity.md'), 'utf8')).toBe('마른 붓');
      }
      return { ok: true };
    }, {}, first.sounds);
    expect(second.sounds).toEqual(first.sounds);
  }, 120000);

  it('goes back to the earlier sounds when a review leaves more problems, and says what stays wrong', async () => {
    const res = await run(async ({ cwd, stage }) => {
      if (stage === 'create') write(cwd, press(1000), plays('nope'));
      else write(cwd, 'throw new Error("일부러")', '');
      return { ok: true };
    });
    expect(res.sounds?.script).toBe(press(1000));
    expect(res.partsJs).toBe(plays('nope'));
    expect(res.warnings).toEqual(['다듬기 결과에 문제가 늘어 이전 결과를 사용했습니다.', 'parts.js plays "nope", but there is no such sound.']);
  }, 120000);

  it('reports an error of the edited parts.js', async () => {
    const prompts: string[] = [];
    await run(async ({ prompt, cwd, stage }) => {
      prompts.push(prompt);
      write(cwd, press(1000), stage === 'create' ? `${plays('press')} nowhere();` : plays('press'));
      return { ok: true };
    }, { captureScreen: capture!.captureScreen });
    expect(prompts[1]).toContain('nowhere is not defined');
  }, 120000);

  it('stores nothing when it is canceled, fails or has no browser', async () => {
    let isCanceled = false;
    const canceled = await run(async ({ cwd }) => (write(cwd, press(1000)), (isCanceled = true), { ok: true }), { isCanceled: () => isCanceled });
    expect(canceled).toMatchObject({ ok: false, canceled: true });
    expect(await run(async () => ({ ok: false, error: '로그인 필요' }))).toEqual({ ok: false, error: '로그인 필요' });
    const empty = await run(async () => ({ ok: true }));
    expect(empty.error).toContain('sounds.js must be written');
    const blind = await run(async () => ({ ok: true }), { captureScreen: null });
    expect(blind.error).toContain('브라우저');
    expect(readdirSync(files())).toEqual(['recordings']);
  }, 120000);

  it('does not start the AI when it is canceled while the material is looked at', async () => {
    writeFileSync(join(files(), 'recordings/a.wav'), encodeWav({ sampleRate: RATE, channels: [tone(300, 0.2)] }));
    let isCanceled = false;
    let started = 0;
    const captureScreen = Object.assign((options: Record<string, unknown>) => {
      if (options.use) isCanceled = true;
      return soundsOnly(options);
    }, { isSealed: true });
    const res = await run(async () => ((started += 1), { ok: true }), { captureScreen, isCanceled: () => isCanceled });
    expect([res.canceled, started]).toEqual([true, 0]);
  }, 60000);

  it('goes on without a recording that cannot be looked at, and says which', async () => {
    for (const [name, hz] of [['a', 300], ['b', 400], ['c', 500]] as const) {
      writeFileSync(join(files(), `recordings/${name}.wav`), encodeWav({ sampleRate: RATE, channels: [tone(hz, 0.2)] }));
    }
    let looks = 0;
    const captureScreen = Object.assign(async (options: Record<string, unknown>) => {
      if (options.use && (looks += 1) <= 2) {
        const use = options.use as (evaluate: () => Promise<unknown>) => Promise<unknown>;
        await use(async () => true).catch(() => {});
        return { ok: false, error: 'the page is gone', timedOut: looks === 1 };
      }
      return soundsOnly(options);
    }, { isSealed: true });
    let prompt = '';
    const res = await run(async (call) => ((prompt ||= call.prompt), write(call.cwd, press(1000), plays('press')), { ok: true }), { captureScreen });
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([
      expect.stringMatching(/recordings\/a\.wav .*took over 60 seconds/),
      expect.stringMatching(/recordings\/b\.wav .*the page is gone/),
    ]);
    expect(prompt).toMatch(/id "a"[\s\S]*No picture: looking at it took over[\s\S]*id "c"[\s\S]*strongest frequency 500 Hz/);
  }, 60000);

  it('tells a recording that was deleted during the run apart from a page that is gone', async () => {
    writeFileSync(join(files(), 'recordings/a.wav'), encodeWav({ sampleRate: RATE, channels: [tone(300, 0.2)] }));
    const prompts: string[] = [];
    await run(async ({ prompt, cwd }) => {
      prompts.push(prompt);
      rmSync(join(files(), 'recordings/a.wav'), { force: true });
      write(cwd, `${press(1000)} await recording('a');`, plays('press'));
      return { ok: true };
    });
    expect(prompts[1]).toContain('- Error: Recording "a" was deleted during the run');
    expect(prompts[1]).not.toContain('was gone');
  }, 60000);

  it('gives no recording to a page that is not sealed, and says so to both', async () => {
    writeFileSync(join(files(), 'recordings/a.wav'), encodeWav({ sampleRate: RATE, channels: [tone(300, 0.2)] }));
    const prompts: string[] = [];
    const res = await run(async ({ prompt, cwd }) => {
      prompts.push(prompt);
      write(cwd, `${press(1000)} await recording('a').catch((err) => console.log(err.message));`, plays('press'));
      return { ok: true, note: readFileSync(join(cwd, 'recordings/a.wav')).length };
    }, { captureScreen: (options: Record<string, unknown>) => soundsOnly(options) });
    expect(prompts[0]).toContain('On this computer it cannot read the recordings.');
    expect(prompts[0]).not.toContain('await recording(id)');
    expect(prompts[0]).toContain('strongest frequency 300 Hz');
    expect(res.warnings).toEqual([expect.stringContaining('녹음을 넘기지 않았습니다')]);
  }, 60000);

  it('stores a sound under any name, and keeps what it stored when a later one fails', () => {
    const wav = encodeWav({ sampleRate: RATE, channels: [new Float32Array([0.5])] });
    const sound = (name: string) => ({ name, description: '음', wav, durationMs: 1 });
    const names = ['menu/', 'a\\', 'ui/open', '..', '/', 'con'];
    const { items, added, error } = storeSounds(workspaceDir, names.map(sound), []);
    expect([error, items.map((item) => item.name), added.length]).toEqual([undefined, names, names.length]);
    expect(added.slice(0, 3)).toEqual(['menu_.wav', 'a_.wav', 'ui_open.wav']);
    expect(manifest().map((entry) => entry.displayName)).toEqual(names);

    const failed = storeSounds(workspaceDir, [sound('kept'), { ...sound('bad'), wav: null }], []);
    expect(failed).toMatchObject({ items: [], added: ['kept.wav'], error: expect.any(String) });
    expect(existsSync(join(files(), 'kept.wav'))).toBe(true);
  });
});
