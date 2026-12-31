import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY } from '@gdt/core';
import { previewAuthoredDesign } from '../../../scripts/portable/host.mjs';
import { buildScreenPreviewShell } from '../../src/features/screen-viewer/preview-shell.js';

const require = createRequire(import.meta.url);
type AgentCall = { prompt: string; cwd: string; imagePaths: string[]; stage: string };
type Outcome = {
  ok: boolean;
  error?: string;
  canceled?: boolean;
  warnings?: string[];
  newTokens?: Record<string, unknown>;
  rawValueCount?: number;
  parsed?: { summary?: string; screen: Record<string, unknown> };
};
const { buildPreviewDocument, runScreenWorkspaceTask, MAX_SOURCE_CHARS } = require('../screen-workspace.cjs') as {
  buildPreviewDocument: (shell: string, src: Record<string, unknown>) => string;
  runScreenWorkspaceTask: (opts: Record<string, unknown>) => Promise<Outcome>;
  MAX_SOURCE_CHARS: Record<'html' | 'css' | 'js', number>;
};

const plan = { id: 'inventory', name: '인벤토리', catalogId: 'inventory', category: 'custom', layer: 'menu' } as const;
const project = createTasteComposition('Test');
const ds = composeDesignSystem(DEFAULT_REGISTRY, project);
const previewShell = buildScreenPreviewShell(ds, plan);
const longCss = `.specimen{color:red}${'/* detail */'.repeat(1500)}.last-rule{color:blue}`;

let workspaceDir: string;
let screens: Record<string, Record<string, unknown>>;

function saveScreen(id: string, html: string) {
  screens[id] = { id, name: '설정', customHtml: html, customCss: '.back{}', customJs: '', acts: [] };
}

function run(over: Record<string, unknown> = {}, payload: Record<string, unknown> = {}) {
  return runScreenWorkspaceTask({
    workspaceDir,
    payload: {
      screenPlan: plan,
      plannedScreens: [plan, { id: 'settings', name: '설정' }],
      conceptStyleReference: {
        title: '먹',
        rationale: '번지는 먹',
        fontImports: ['https://fonts.googleapis.com/css2?family=Ink'],
        styleContract: { designThesis: '하단 상태 바' },
        previewHtml: '<b>먹</b>',
        previewCss: longCss,
      },
      previewShell,
      ...payload,
    },
    cleanSources: (s: unknown) => s,
    readScreens: () => ({ screens }),
    ...over,
  });
}

const write = (cwd: string, html: string, extra: Record<string, string> = {}) => {
  writeFileSync(join(cwd, 'target/screen.html'), html);
  for (const [name, text] of Object.entries(extra)) writeFileSync(join(cwd, 'target', name), text);
};

/** Stands in for the Electron capture; reports a script error whenever the page contains BROKEN */
const fakeCapture = async ({ documentHtml, outDir, actIds }: { documentHtml: string; outDir: string; actIds: string[] }) => {
  mkdirSync(outDir, { recursive: true });
  const shots = actIds.map((actId, i) => {
    const path = join(outDir, `render-${i + 1}.png`);
    writeFileSync(path, 'png');
    return { actId, path };
  });
  return { ok: true, shots, issues: documentHtml.includes('BROKEN') ? [{ kind: 'error', message: '스크립트 오류' }] : [] };
};

beforeEach(() => {
  workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-ws-test-'));
  screens = {};
});
afterEach(() => rmSync(workspaceDir, { recursive: true, force: true }));

describe('screen mockup workspace', () => {
  it('gives the agent the whole style, tokens and finished screens, then cleans up', async () => {
    saveScreen('settings', '<button class="back">뒤로</button>');
    let cwd = '';
    const res = await run({
      runAgent: async (call: AgentCall) => {
        cwd = call.cwd;
        expect(readFileSync(join(cwd, 'style/specimen.css'), 'utf8')).toBe(longCss);
        // The style analysis is about the drafts the user did not pick too, so it stays out
        expect(readFileSync(join(cwd, 'style/notes.md'), 'utf8')).toBe(
          '# 먹\n\n번지는 먹\n\nFonts:\nhttps://fonts.googleapis.com/css2?family=Ink'
        );
        expect(readFileSync(join(cwd, 'screens/settings/screen.html'), 'utf8')).toContain('뒤로');
        expect(readFileSync(join(cwd, 'tokens.css'), 'utf8')).toMatch(/--gdt-color-accent-primary:/);
        expect(call.prompt).toContain('settings (설정)');
        write(cwd, '<main>가방</main>', { 'meta.json': '{"summary":"가방 화면"}' });
        return { ok: true };
      },
    });
    expect(res.ok).toBe(true);
    expect(res.parsed?.summary).toBe('가방 화면');
    expect(res.parsed?.screen.customHtml).toBe('<main>가방</main>');
    expect(existsSync(cwd)).toBe(false);
  });

  it('asks for the behavior contract the validator checks, and passes it on', async () => {
    const behavior = {
      checks: { hoverFocusSplit: true, valueCommit: 'notApplicable', disabledFocusable: false, focusRestore: 'invoker' },
      rules: [{ id: 'buy', target: '구매', input: 'confirm', result: '구매한다' }],
    };
    const res = await run({
      runAgent: async (call: AgentCall) => {
        for (const key of ['rules', ...Object.keys(behavior.checks)]) expect(call.prompt).toContain(`"${key}"`);
        write(call.cwd, '<button>구매</button>', { 'meta.json': JSON.stringify({ summary: '상점', behavior }) });
        return { ok: true };
      },
    });
    expect(res.parsed?.screen.behavior).toEqual(behavior);
    expect.assertions(6);
  });

  it('hands over the shared parts as they are, with pictures of them', async () => {
    const sharedParts = { html: '<b class="ink-btn">확인</b>', css: '.ink-btn{}', js: '', documentHtml: '<html>parts</html>' };
    const captured: Record<string, unknown>[] = [];
    await run(
      {
        captureScreen: async (options: Parameters<typeof fakeCapture>[0]) => {
          captured.push(options);
          return fakeCapture(options);
        },
        runAgent: async (call: AgentCall) => {
          expect(readFileSync(join(call.cwd, 'parts/parts.html'), 'utf8')).toBe(sharedParts.html);
          expect(readFileSync(join(call.cwd, 'parts/parts.css'), 'utf8')).toBe(sharedParts.css);
          expect(existsSync(join(call.cwd, 'parts/render-1.png'))).toBe(true);
          expect(call.prompt).toContain('parts/render-1.png');
          write(call.cwd, '<b class="ink-btn">구매</b>');
          return { ok: true };
        },
      },
      { sharedParts }
    );
    expect(captured[0]).toMatchObject({ documentHtml: '<html>parts</html>', fitHeight: true });
    expect.assertions(9);
  });

  it('shows the agent its render and returns the revised screen', async () => {
    const stages: string[] = [];
    const res = await run({
      captureScreen: fakeCapture,
      runAgent: async (call: AgentCall) => {
        stages.push(call.stage);
        if (call.stage === 'review') expect(call.imagePaths[0]).toContain('render-1');
        write(call.cwd, call.stage === 'create' ? '<i>BROKEN</i>' : '<i>고침</i>');
        return { ok: true };
      },
    });
    expect(stages).toEqual(['create', 'review']);
    expect(res.parsed?.screen.customHtml).toBe('<i>고침</i>');
    expect(res.warnings).toEqual([]);
  });

  it('tells the agent which code is blocked, and the user about what is left of it', async () => {
    const prompts: string[] = [];
    const res = await run({
      captureScreen: fakeCapture,
      runAgent: async (call: AgentCall) => {
        prompts.push(call.prompt);
        if (call.stage === 'create') write(call.cwd, '<style>.a{}</style><i>처음</i>', { 'screen.css': '@import "x.css";' });
        // One blocked thing more than before is no reason to drop the revision
        else write(call.cwd, '<iframe></iframe><object></object><i>고침</i>', { 'screen.css': '@import "x.css";' });
        return { ok: true };
      },
    });
    expect(prompts[1]).toContain('- screen.html의 <style> 태그는');
    expect(prompts[1]).toContain('- screen.css의 @import는');
    expect(res.parsed?.screen.customHtml).toContain('고침');
    expect(res.warnings).toHaveLength(3);
    expect(res.warnings?.join()).not.toContain('<style>');
  });

  it.each([
    ['introduces an error', '<i>BROKEN</i>', { ok: true }],
    ['fails midway', '<i>반쯤</i>', { ok: false, error: '시간 초과' }],
  ])('keeps the first result when the revision %s', async (_name, html, outcome) => {
    const res = await run({
      captureScreen: fakeCapture,
      runAgent: async (call: AgentCall) => {
        write(call.cwd, call.stage === 'create' ? '<i>처음</i>' : html);
        return call.stage === 'create' ? { ok: true } : outcome;
      },
    });
    expect(res.parsed?.screen.customHtml).toBe('<i>처음</i>');
    expect(res.warnings).toHaveLength(1);
  });

  it('warns about links to screens that do not exist and rejects oversized files instead of cutting them', async () => {
    const linked = await run({
      runAgent: async ({ cwd }: AgentCall) => {
        write(cwd, '<a data-nav-target="settings"></a><a data-nav-target="ghost"></a>');
        return { ok: true };
      },
    });
    expect(linked.warnings?.join()).toContain('ghost');
    expect(linked.warnings?.join()).not.toContain('settings');

    const huge = await run({
      runAgent: async ({ cwd }: AgentCall) => {
        write(cwd, '<i></i>', { 'screen.js': 'x'.repeat(MAX_SOURCE_CHARS.js + 1) });
        return { ok: true };
      },
    });
    expect(huge.ok).toBe(false);
  });

  it('does not report success when a revision leaves the screen unchanged', async () => {
    const res = await run({ runAgent: async () => ({ ok: true }) }, { existingScreen: { ...plan, customHtml: '<p>현재</p>' } });
    expect(res.ok).toBe(false);
  });

  it('does not start the review when canceled during the render', async () => {
    let canceled = false;
    const stages: string[] = [];
    const res = await run({
      isCanceled: () => canceled,
      captureScreen: async (o: Parameters<typeof fakeCapture>[0]) => {
        canceled = true;
        return fakeCapture(o);
      },
      runAgent: async (call: AgentCall) => {
        stages.push(call.stage);
        write(call.cwd, '<i>처음</i>');
        return { ok: true };
      },
    });
    expect(stages).toEqual(['create']);
    expect(res.canceled).toBe(true);
  });

  it('leaves out screens the user removed from the project', async () => {
    saveScreen('removed', '<p>예전 화면</p>');
    await run({
      runAgent: async ({ cwd }: AgentCall) => {
        expect(existsSync(join(cwd, 'screens/removed'))).toBe(false);
        return { ok: false, error: 'stop' };
      },
    });
  });

  it('lists the most recently edited screen first, whichever format its file has', async () => {
    const files = { shop: ['screens', 'html', 100], quests: ['gdt-workspace/screens', 'json', 300], map: ['screens', 'html', 200] } as const;
    for (const [id, [folder, ext, editedAt]] of Object.entries(files)) {
      saveScreen(id, '<p></p>');
      mkdirSync(join(workspaceDir, folder), { recursive: true });
      const path = join(workspaceDir, folder, `${id}.${ext}`);
      writeFileSync(path, '');
      utimesSync(path, editedAt, editedAt);
    }
    let prompt = '';
    await run(
      {
        runAgent: async (call: AgentCall) => {
          prompt = call.prompt;
          return { ok: false, error: 'stop' };
        },
      },
      { plannedScreens: [plan, ...Object.keys(files).map((id) => ({ id, name: id }))] }
    );
    expect(prompt).toContain('quests (설정), map (설정), shop (설정)');
  });

  it('starts a revision from the current screen and reports failures', async () => {
    const res = await run(
      {
        runAgent: async ({ cwd }: AgentCall) => {
          expect(readFileSync(join(cwd, 'target/screen.html'), 'utf8')).toBe('<p>현재</p>');
          return { ok: false, error: '로그인 필요' };
        },
      },
      { existingScreen: { ...plan, customHtml: '<p>현재</p>' } }
    );
    expect(res).toMatchObject({ ok: false, error: '로그인 필요' });
  });

  it('shows the agent memo pictures and lets memos without a usable one through', async () => {
    const pictures = join(workspaceDir, 'ui-feedback-pictures');
    mkdirSync(pictures);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    writeFileSync(join(pictures, 'good-before.png'), png);
    writeFileSync(join(pictures, 'cut-before.png'), png.subarray(0, 40));
    mkdirSync(join(pictures, 'folder-before.png'));
    const memo = (id: string) => ({ id, comment: `메모 ${id}`, picturePath: `ui-feedback-pictures/${id}-before.png` });
    const res = await run(
      {
        runAgent: async ({ cwd, prompt, imagePaths }: AgentCall) => {
          expect(readFileSync(join(cwd, 'feedback/good-before.png'))).toEqual(png);
          expect(imagePaths).toEqual([join(cwd, 'feedback/good-before.png')]);
          expect(prompt.match(/"picturePath"/g)).toHaveLength(1);
          for (const id of ['good', 'none', 'cut', 'folder', 'gone']) expect(prompt).toContain(`메모 ${id}`);
          write(cwd, '<i>고침</i>');
          return { ok: true };
        },
      },
      { openFeedback: [memo('good'), { id: 'none', comment: '메모 none' }, memo('cut'), memo('folder'), memo('gone')] }
    );
    expect(res.ok).toBe(true);
  });

  it('offers the listed assets, renders them, and warns about ids that are not listed', async () => {
    const documents: string[] = [];
    const res = await run(
      {
        captureScreen: async (o: Parameters<typeof fakeCapture>[0] & { assetOrigin?: string }) => {
          documents.push(o.documentHtml);
          expect(o.assetOrigin).toBe('http://127.0.0.1:5177');
          return fakeCapture(o);
        },
        runAgent: async ({ cwd, prompt }: AgentCall) => {
          expect(prompt).toContain('asset://sword | icon');
          expect(prompt).toContain('Use only listed ids');
          write(cwd, '<img src="asset://sword"><img src="asset://ghost">', {
            'screen.css': '.a{background:url("asset://sword")} .b{background:url(https://evil.example/x.png)}',
          });
          return { ok: true };
        },
      },
      { assets: { prompt: 'USER ASSETS\nasset://sword | icon', ids: ['sword'], baseUrl: 'http://127.0.0.1:5177' } }
    );
    expect(documents[0]).toContain('<img src="http://127.0.0.1:5177/api/assets/file/sword">');
    expect(documents[0]).toContain('url("http://127.0.0.1:5177/api/assets/file/sword")');
    expect(documents[0]).not.toContain('evil.example');
    expect(res.warnings?.join()).toContain('asset://ghost');
    expect(res.warnings?.join()).not.toContain('asset://sword');
    // Stored as references, not as addresses of this run's server
    expect(res.parsed?.screen.customHtml).toContain('asset://sword');
  });

  describe('values that do not come from a token', () => {
    const ink = { $type: 'color', $value: '#ff0000', $description: '먹' };
    const inkOklch = { l: 0.628, c: 0.258, h: 29.2 };
    /** Stands in for the checker of @gdt/core */
    const findRawValues = ({ css }: { css: string }, { knownVariables }: { knownVariables: Set<string> }) => [
      ...(css.match(/#[0-9a-f]{6}/g) ?? []).map((text) => ({ source: 'css', line: 1, kind: 'color', text })),
      ...[...css.matchAll(/var\((--gdt-[\w-]+)/g)]
        .filter((m) => !knownVariables.has(m[1]))
        .map((m) => ({ source: 'css', line: 1, kind: 'unknown-token', text: m[1] })),
    ];
    const over = {
      captureScreen: fakeCapture,
      previewDesign: previewAuthoredDesign,
      hexToOklch: (hex: string) => (hex === '#ff0000' ? inkOklch : null),
      findRawValues,
    };
    /** Each round writes the next set of target files */
    const rounds = (calls: AgentCall[], files: Record<string, string>[]) => async (call: AgentCall) => {
      write(call.cwd, '<i>가방</i>', files[calls.length]);
      calls.push(call);
      return { ok: true };
    };

    it('renders a screen with the tokens it adds, and hands them over', async () => {
      const documents: string[] = [];
      const calls: AgentCall[] = [];
      const res = await run(
        {
          ...over,
          captureScreen: async (o: Parameters<typeof fakeCapture>[0]) => {
            documents.push(o.documentHtml);
            return fakeCapture(o);
          },
          runAgent: rounds(calls, [
            {
              'screen.css': '.a{color:var(--gdt-color-ink-soft)}',
              'tokens.json': JSON.stringify({ 'color.ink.soft': { ...ink, $value: '{color.ink.deep}' }, 'color.ink.deep': ink }),
            },
          ]),
        },
        { project }
      );
      expect(calls.map((c) => c.stage)).toEqual(['create', 'review']);
      expect(calls[0].prompt).toContain('target/tokens.json');
      expect(documents[0].match(/:root \{[^}]*\}/)?.[0]).toMatch(/--gdt-color-ink-soft: rgb/);
      expect(res.newTokens).toMatchObject({ 'color.ink.deep': { $type: 'color', $value: inkOklch } });
      expect(Object.keys(res.newTokens ?? {})).toEqual(['color.ink.soft', 'color.ink.deep']);
      expect(res).toMatchObject({ rawValueCount: 0, warnings: [] });
    });

    it('reports tokens the game already has or that cannot work, and keeps the others', async () => {
      const calls: AgentCall[] = [];
      const res = await run(
        {
          ...over,
          runAgent: rounds(calls, [
            {
              'tokens.json': JSON.stringify({
                'color.accent.primary': ink,
                'color.ink.soft': { ...ink, $value: '{color.ink.deep}' },
                'color.ink.lost': { ...ink, $value: '{color.nowhere}' },
                'color.ink.bad': { ...ink, $value: 'red' },
                'color.ink.deep': ink,
              }),
            },
          ]),
        },
        { project }
      );
      expect(Object.keys(res.newTokens ?? {}).sort()).toEqual(['color.ink.deep', 'color.ink.soft']);
      expect(calls[1].prompt).toContain('이미 있는 토큰이라 바꾸지 않았습니다: color.accent.primary');
      expect(calls[1].prompt).toContain('color.nowhere');
      expect(calls[1].prompt).toContain("'color.ink.bad' (color)");
    });

    it('reports new tokens whose variable another token already provides', async () => {
      const calls: AgentCall[] = [];
      const tokens = {
        'duration.fast': { $type: 'duration', $value: { value: 999, unit: 'ms' } },
        'color.surface-panel': ink,
        'color.ink.deep': ink,
        'color.ink-deep': ink,
      };
      const res = await run(
        { ...over, runAgent: rounds(calls, [{ 'tokens.json': JSON.stringify(tokens) }]) },
        { project }
      );
      expect(Object.keys(res.newTokens ?? {})).toEqual(['color.ink.deep']);
      expect(calls[1].prompt).toContain('duration.fast의 CSS 변수 --gdt-duration-fast는 이미');
      expect(calls[1].prompt).toContain('color.surface-panel의 CSS 변수 --gdt-color-surface-panel는 이미');
      expect(calls[1].prompt).toContain('color.ink-deep의 CSS 변수 --gdt-color-ink-deep는 새 토큰 color.ink.deep도');
    });

    it('keeps correct replacements that come with an unused token that cannot work', async () => {
      const calls: AgentCall[] = [];
      const raw = { 'screen.css': '.a{color:#111111}' };
      const fixed = {
        'screen.css': '.a{color:var(--gdt-color-ink-deep)}',
        'tokens.json': JSON.stringify({ 'color.ink.deep': ink, 'color.ink.bad': { ...ink, $value: 'red' } }),
      };
      const res = await run({ ...over, runAgent: rounds(calls, [raw, raw, fixed]) }, { project });
      expect(res.parsed?.screen.customCss).toBe(fixed['screen.css']);
      expect(Object.keys(res.newTokens ?? {})).toEqual(['color.ink.deep']);
      expect(res.rawValueCount).toBe(0);
      expect(res.warnings?.join()).toContain('color.ink.bad');
    });

    it('names them in the review, gives them one round of their own, and counts what is left', async () => {
      const calls: AgentCall[] = [];
      const res = await run({
        ...over,
        runAgent: rounds(calls, [
          { 'screen.css': '.a{color:#111111}' },
          // More values than before do not cost the user a better screen
          { 'screen.css': '.a{color:#111111;background:#222222}' },
          { 'screen.css': '.a{color:var(--gdt-color-text-primary);background:#222222}' },
        ]),
      });
      expect(calls.map((c) => c.stage)).toEqual(['create', 'review', 'review']);
      expect(calls[1].prompt).toContain('- target/screen.css:1 #111111');
      expect(calls[2].prompt).toContain('- target/screen.css:1 #222222');
      expect(calls[2].imagePaths[0]).toContain('render-2');
      expect(res.parsed?.screen.customCss).toContain('--gdt-color-text-primary');
      expect(res.rawValueCount).toBe(1);
      expect(res.warnings).toEqual(['토큰을 쓰지 않은 값이 1곳 남았습니다.']);
    });

    it('starts the last round from the kept files, and drops a round that breaks the screen', async () => {
      const seen: string[] = [];
      const res = await run({
        ...over,
        runAgent: async ({ cwd }: AgentCall) => {
          const path = join(cwd, 'target/screen.html');
          seen.push(existsSync(path) ? readFileSync(path, 'utf8') : '');
          write(cwd, seen.length === 1 ? '<i>처음</i>' : '<i>BROKEN</i>', { 'screen.css': '.a{color:#111111}' });
          return { ok: true };
        },
      });
      expect(seen).toEqual(['', '<i>처음</i>', '<i>처음</i>']);
      expect(res.parsed?.screen.customHtml).toBe('<i>처음</i>');
      expect(res.rawValueCount).toBe(1);
      expect(res.warnings).toHaveLength(3);
    });

    it('works without pictures, and lists the values a revision starts with', async () => {
      const calls: AgentCall[] = [];
      let list = '';
      const res = await run(
        {
          ...over,
          captureScreen: null,
          runAgent: async (call: AgentCall) => {
            if (calls.length === 0) list = readFileSync(join(call.cwd, 'raw-values.txt'), 'utf8');
            return rounds(calls, [{ 'screen.css': '.a{color:#222222}' }, { 'screen.css': '.a{}' }])(call);
          },
        },
        { existingScreen: { ...plan, customHtml: '<p>현재</p>', customCss: '.a{color:#111111}' } }
      );
      expect(list).toBe('- target/screen.css:1 #111111');
      expect(calls).toHaveLength(2);
      expect(res.rawValueCount).toBe(0);
    });
  });

  it('fills the Studio document without treating $ in sources as a pattern', () => {
    const doc = buildPreviewDocument(previewShell, { html: '<b>$&</b>', css: '.x{}', js: 'const a = "$1";' });
    expect(doc).toContain('<b>$&</b>');
    expect(doc).toContain('const a = "$1";');
    expect(doc).not.toMatch(/GDT_SLOT_/);
  });

  it('links every font of an allowed host', () => {
    const fonts = Array.from({ length: 9 }, (_, i) => `https://fonts.googleapis.com/css2?family=F${i}`);
    const doc = buildPreviewDocument(previewShell, { fontImports: [...fonts, 'https://unpkg.com/f.css'] });
    for (const url of fonts) expect(doc).toContain(`href="${url}"`);
    expect(doc).not.toContain('unpkg.com');
  });
});
