import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

type AgentCall = { prompt: string; cwd: string; imagePaths: string[]; stage: string };
type Draft = { id: string; title: string; previewHtml: string; previewCss: string };
type Outcome = { ok: boolean; canceled?: boolean; error?: string; drafts?: Draft[]; warnings?: string[] };
const { MAX_DRAFT_CHARS, runDraftWorkspaceTask } = require('../draft-workspace.cjs') as {
  MAX_DRAFT_CHARS: number;
  runDraftWorkspaceTask: (options: Record<string, unknown>) => Promise<Outcome>;
};

const HTML = '<div class="panel">시안</div>';
const LONG_CSS = `${'.panel { color: red; }\n'.repeat(2500)}.tail { color: blue; }`;

/** The real one is tested through ai-bridge; this one removes scripts only */
const normalizeDraft = (raw: Record<string, unknown>) => ({
  ...raw,
  previewHtml: String(raw.previewHtml).replace(/<script>.*?<\/script>/g, '').trim(),
  previewCss: String(raw.previewCss).trim(),
});
const write = (cwd: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, 'target', name), text);
};
const writeDraft = (cwd: string, css = '.panel { color: red; }', html = HTML) =>
  write(cwd, { 'specimen.html': html, 'specimen.css': css, 'meta.json': JSON.stringify({ title: basename(cwd) }) });
const slotOf = (cwd: string) => basename(cwd);
const captureSpecimen = async ({ outPath }: { outPath: string }) => {
  writeFileSync(outPath, 'picture');
  return { ok: true };
};

describe('concept draft workspace', () => {
  let workRoot: string;
  beforeEach(() => {
    workRoot = mkdtempSync(join(tmpdir(), 'gdt-draft-test-'));
  });
  afterEach(() => {
    expect(readdirSync(workRoot).filter((name) => name.startsWith('gdt-drafts-'))).toEqual([]);
    rmSync(workRoot, { recursive: true, force: true });
  });
  const run = (runAgent: (call: AgentCall) => Promise<unknown>, options: Record<string, unknown> = {}) =>
    runDraftWorkspaceTask({
      payload: { prompt: '낚시 게임', round: 2 },
      runAgent,
      normalizeDraft,
      captureSpecimen,
      workRoot,
      ...options,
    });

  it('reads files that start with a byte order mark', async () => {
    const res = await run(async ({ cwd, stage }) => {
      if (stage === 'create') write(cwd, { 'specimen.html': HTML, 'specimen.css': '.panel{}', 'meta.json': '\uFEFF{"title":"표시"}' });
      return { ok: true };
    });
    expect(res.warnings ?? []).toEqual([]);
    expect(res.drafts?.map((draft) => draft.title)).toEqual(['표시', '표시', '표시', '표시']);
  });

  it('hands over a long pinned draft whole, and copies the reference pictures in', async () => {
    const picture = join(workRoot, 'crop.png');
    writeFileSync(picture, 'crop');
    const pinned = { id: 'r1-a', title: 'A. 나무', branchTag: '나무결', rationale: '설명', previewHtml: HTML, previewCss: LONG_CSS };
    let checked = 0;
    const res = await run(
      async ({ prompt, cwd, imagePaths, stage }) => {
        if (stage !== 'create') return { ok: true };
        checked += 1;
        expect(readFileSync(join(cwd, 'pinned/1/specimen.css'), 'utf8')).toBe(LONG_CSS);
        expect(readFileSync(join(cwd, 'pinned/1/specimen.html'), 'utf8')).toBe(HTML);
        expect(JSON.parse(readFileSync(join(cwd, 'pinned/1/meta.json'), 'utf8'))).toEqual({
          title: 'A. 나무',
          branchTag: '나무결',
          rationale: '설명',
        });
        expect(prompt).toContain('pinned/1/specimen.html, pinned/1/specimen.css, pinned/1/meta.json');
        expect(prompt).toContain('filePath="references/reference-1.png"');
        expect(imagePaths).toEqual([join(cwd, 'references/reference-1.png')]);
        expect(readFileSync(imagePaths[0]!, 'utf8')).toBe('crop');
        writeDraft(cwd);
        return { ok: true };
      },
      { payload: { prompt: '낚시', round: 2, pinnedDrafts: [pinned] }, visualRefs: [{ path: picture, label: '버튼' }] }
    );
    expect(checked).toBe(4);
    expect(res.drafts?.map((draft) => draft.id)).toEqual(['r2-a', 'r2-b', 'r2-c', 'r2-d']);
    expect(res.warnings).toEqual([]);
  });

  it('keeps a long draft whole through a correction of the same files', async () => {
    expect(LONG_CSS.length).toBeGreaterThan(40000);
    const res = await run(async ({ cwd, imagePaths, stage }) => {
      const css = join(cwd, 'target/specimen.css');
      if (stage === 'create') writeDraft(cwd, LONG_CSS);
      else {
        expect(imagePaths.map((path) => basename(path))).toEqual(['render.png']);
        expect(existsSync(imagePaths[0]!)).toBe(true);
        writeFileSync(css, `.first { color: green; }\n${readFileSync(css, 'utf8')}`);
      }
      return { ok: true };
    });
    for (const draft of res.drafts!) expect(draft.previewCss).toBe(`.first { color: green; }\n${LONG_CSS}`);
    expect(res.drafts).toHaveLength(4);
  });

  it('keeps the draft from before a correction that failed or left it broken', async () => {
    const res = await run(async ({ cwd, stage }) => {
      if (stage === 'create') {
        writeDraft(cwd);
        return { ok: true };
      }
      if (slotOf(cwd) === 'a') {
        write(cwd, { 'specimen.css': '.half {' });
        return { ok: false, error: '연결 끊김' };
      }
      if (slotOf(cwd) === 'b') rmSync(join(cwd, 'target/specimen.css'));
      if (slotOf(cwd) === 'c') write(cwd, { 'meta.json': '{' });
      if (slotOf(cwd) === 'd') write(cwd, { 'specimen.css': '.better { color: blue; }' });
      return { ok: true };
    });
    expect(res.drafts?.map((draft) => draft.previewCss)).toEqual([
      ...Array(3).fill('.panel { color: red; }'),
      '.better { color: blue; }',
    ]);
    expect(res.warnings).toHaveLength(3);
    expect(res.warnings?.[0]).toContain('연결 끊김');
  });

  it('reports a draft over the limit instead of cutting it, and keeps the others', async () => {
    const tooLong = 'x'.repeat(MAX_DRAFT_CHARS + 1);
    const told: Record<string, string> = {};
    const res = await run(async ({ prompt, cwd, stage }) => {
      const slot = slotOf(cwd);
      if (stage === 'create') writeDraft(cwd, slot === 'a' || slot === 'b' ? tooLong : undefined);
      else told[slot] = prompt;
      if (stage === 'review' && slot === 'b') write(cwd, { 'specimen.css': '.short { color: red; }' });
      return { ok: true };
    });
    expect(told.a).toContain(`${MAX_DRAFT_CHARS + 1} characters`);
    expect(told.c).not.toContain('characters.');
    expect(res.ok).toBe(true);
    expect(res.drafts?.map((draft) => draft.id)).toEqual(['r2-b', 'r2-c', 'r2-d']);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings?.[0]).toMatch(/^시안 A를 만들지 못했습니다: specimen\.css가 저장 한도/);
  });

  it('tells the author what was missing, unreadable or removed', async () => {
    const told: Record<string, string> = {};
    const res = await run(
      async ({ prompt, cwd, stage }) => {
        const slot = slotOf(cwd);
        if (stage === 'review') {
          told[slot] = prompt;
          writeDraft(cwd);
        } else if (slot === 'a') writeDraft(cwd, undefined, `${HTML}<script>1</script>`);
        else if (slot === 'b') write(cwd, { 'specimen.html': HTML, 'specimen.css': '.a {}', 'meta.json': '{' });
        else if (slot === 'd') writeDraft(cwd);
        return { ok: true };
      },
      { captureSpecimen: null }
    );
    expect(Object.keys(told).sort()).toEqual(['a', 'b', 'c']);
    expect(told.a).toContain('target/specimen.html holds something that is removed');
    expect(told.b).toContain('meta.json is not valid JSON');
    expect(told.b).toContain('"containerStyle"');
    expect(told.c).toContain('target/specimen.css is missing');
    expect(res).toMatchObject({ ok: true, warnings: [] });
  });

  it('goes on with the others when one AI run throws, and fails when all do', async () => {
    const one = await run(async ({ cwd }) => {
      if (slotOf(cwd) === 'c') throw new Error('실행 실패');
      writeDraft(cwd);
      return { ok: true };
    });
    expect(one.drafts).toHaveLength(3);
    expect(one.warnings).toEqual(['시안 C를 만들지 못했습니다: 실행 실패']);
    const none = await run(async () => ({ ok: false, error: '로그인 필요' }));
    expect(none).toMatchObject({ ok: false });
    expect(none.error).toContain('로그인 필요');
  });

  it.each(['create', 'review'])('stops and cleans up when it is canceled during %s', async (during) => {
    const res = await run(async ({ cwd, stage }) => {
      writeDraft(cwd);
      return stage === during ? { ok: false, canceled: true, error: '취소' } : { ok: true };
    });
    expect(res).toMatchObject({ ok: false, canceled: true });
  });
});
