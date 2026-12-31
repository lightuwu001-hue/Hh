import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { buildAgyArgs, buildAgyInput, createAgyReader } = require('../antigravity-cli.cjs') as {
  buildAgyArgs: (o: { canWrite: boolean }) => string[];
  buildAgyInput: (prompt: string, imageNames?: string[]) => string;
  createAgyReader: () => { run: { text: string; error: string; ended: boolean }; readLine: (line: string) => string | null };
};
const { detectLocalClis, runAiCliTask, setVisualHelpers } = require('../ai-bridge.cjs') as {
  detectLocalClis: () => { id: string; commandPath?: string }[];
  runAiCliTask: (run: Record<string, unknown>) => Promise<Record<string, any>>;
  setVisualHelpers: (helpers: Record<string, unknown>) => void;
};
const { setMockupsLoader } = require('../workspace-files.cjs') as { setMockupsLoader: (loader: () => unknown) => void };

describe('Antigravity CLI arguments and messages', () => {
  it('denies commands, web and MCP, and writing where there is nothing to edit', () => {
    const settings = (canWrite: boolean) => JSON.parse(buildAgyArgs({ canWrite }).at(-1)!);
    expect(settings(true).permissions.deny).toEqual(['command(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)']);
    expect(settings(false).permissions.deny).toContain('write_file(*)');
    expect(settings(true).allowNonWorkspaceAccess).toBe(false);
    expect(buildAgyArgs({ canWrite: true })).not.toContain('--dangerously-skip-permissions');
  });

  it('sends the prompt unchanged as one line', () => {
    const prompt = '첫 줄\n"둘째" 줄';
    const input = buildAgyInput(prompt);
    expect(input.trimEnd()).not.toContain('\n');
    expect(JSON.parse(input).message.content).toBe(prompt);
    const content = JSON.parse(buildAgyInput(prompt, ['img-1.png', 'img-2.png'])).message.content as string;
    expect(content).toContain('@img-1.png @img-2.png');
    expect(content.endsWith(prompt)).toBe(true);
  });

  it('reads the answer, the tools and a failed run', () => {
    const { run, readLine } = createAgyReader();
    const step = (step_update: object) => readLine(JSON.stringify({ event: 'step_update', step_update }));
    expect(readLine('not json')).toBeNull();
    expect(step({ step_type: 'tool', tool_name: 'write_to_file' })).toBe('write');
    expect(step({ step_type: 'tool', tool_name: 'view_file' })).toBe('read');
    step({ step_type: 'agent_response', text_delta: '반' });
    step({ step_type: 'agent_response', text_delta: '쪽' });
    expect(run).toEqual({ text: '반쪽', error: '', ended: false });
    readLine(JSON.stringify({ event: 'result', result: { status: 'ERROR', response: '', error: 'quota' } }));
    expect(run).toEqual({ text: '반쪽', error: 'quota', ended: true });
  });
});

/** Stands in for `agy`: notes what it was given, and answers like it. No model runs. */
const FAKE_AGY = `
const { appendFileSync, existsSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
let input = '';
process.stdin.on('data', (chunk) => (input += chunk)).on('end', () => {
  const { content } = JSON.parse(input).message;
  const files = readdirSync('.');
  appendFileSync(join(__dirname, 'calls.jsonl'), JSON.stringify({ content, files }) + '\\n');
  const say = (event) => console.log(JSON.stringify(event));
  say({ event: 'init', init: {} });
  if (process.env.FAKE_AGY_ERROR === 'cut') return;
  if (process.env.FAKE_AGY_ERROR) return say({ event: 'result', result: { status: 'ERROR', response: '', error: process.env.FAKE_AGY_ERROR } });
  if (existsSync('target')) {
    writeFileSync('target/screen.html', '<b>상점</b>');
    writeFileSync('target/parts.html', '<button class="btn">확인</button>');
    writeFileSync('target/parts.css', '.btn { padding: 1px; }');
    writeFileSync('target/tokens.json', '{}');
  }
  say({ event: 'result', result: { status: 'SUCCESS', response: '{"designThesis":"굵은 외곽선"}' } });
});
`;

describe('Gemini goes through the same process as the other AIs', () => {
  const oldPath = process.env.PATH;
  let bin: string;
  let workspaceDir: string;
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'gdt-fake-agy-'));
    workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-agy-work-'));
    writeFileSync(join(bin, 'fake.cjs'), FAKE_AGY);
    writeFileSync(join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0fake.cjs"\r\n`);
    writeFileSync(join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'fake.cjs')}"\n`);
    chmodSync(join(bin, 'agy'), 0o755);
    process.env.PATH = `${bin}${delimiter}${oldPath}`;
    const command = detectLocalClis().find(({ id }) => id === 'gemini')?.commandPath;
    // Never the real one, which would spend the user's quota
    if (!command?.startsWith(bin)) throw new Error(`the fake agy is not the one found: ${command}`);
    setMockupsLoader(() => ({
      readScreens: () => ({ screens: {} }),
      findRawValues: () => [],
      previewAuthoredDesign: () => ({ tokens: {}, tokensCss: '', documentHtml: '<b></b>', problems: [] }),
    }));
  });
  afterEach(() => {
    process.env.PATH = oldPath;
    delete process.env.FAKE_AGY_ERROR;
    setVisualHelpers({});
    for (const dir of [bin, workspaceDir]) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const calls = (): { content: string; files: string[] }[] =>
    readFileSync(join(bin, 'calls.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const run = (task: string, payload: object) => runAiCliTask({ cliId: 'gemini', task, workspaceDir, payload });
  const screen = { screenPlan: { id: 'shop', name: '상점' }, previewShell: '<style>:root { }</style>' };

  it('makes a screen as files in the prepared folder', async () => {
    const result = await run('screen-mockup', screen);
    expect(result).toMatchObject({ ok: true, rawValueCount: 0, screen: { id: 'shop', customHtml: '<b>상점</b>' } });
    expect(calls()[0]!.files).toEqual(expect.arrayContaining(['target', 'tokens.css']));
  }, 30000);

  it('makes tokens and parts from the whole draft', async () => {
    const previewCss = `.a { padding: 1px; }\n`.repeat(400);
    const result = await run('materialize', {
      baseProject: { authoredDesign: { tokens: {}, parts: { html: '', css: '' } } },
      sources: [{ title: '시안', previewHtml: '<b>시안</b>', previewCss, pillars: [] }],
    });
    expect(result).toMatchObject({ ok: true, authoredDesign: { parts: { css: '.btn { padding: 1px; }' } } });
    expect(calls()[0]!.files).toEqual(expect.arrayContaining(['style', 'target', 'tokens.json']));
  }, 30000);

  it('gives the reference pictures of a draft as files', async () => {
    mkdirSync(join(workspaceDir, 'refs'));
    writeFileSync(join(workspaceDir, 'refs/ref.png'), 'reference');
    await run('drafts', { prompt: '낚시 게임', round: 1, references: [{ workspacePath: 'refs/ref.png', name: 'ref' }] });
    expect(calls()[0]!.files).toEqual(['img-1.png']);
    expect(calls()[0]!.content).toContain('@img-1.png');
  }, 30000);

  it('does not take an answer that was cut off', async () => {
    process.env.FAKE_AGY_ERROR = 'cut';
    expect(await run('screen-mockup', screen)).toMatchObject({ ok: false, error: 'Gemini의 답이 끝나기 전에 끊겼습니다.' });
  }, 30000);

  it('passes on why a run failed', async () => {
    process.env.FAKE_AGY_ERROR = 'quota exceeded';
    expect(await run('screen-mockup', screen)).toMatchObject({ ok: false, error: 'quota exceeded' });
  }, 30000);
});
