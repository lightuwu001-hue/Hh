import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTasteComposition,
  materializeDraftSelectionToProject,
  synthesizeConceptDrafts,
} from '@gdt/core';
import type { UiStyleContract } from '@gdt/schema';

const require = createRequire(import.meta.url);
const aiBridge = require('../ai-bridge.cjs') as {
  buildScreenResult: (run: Record<string, unknown>) => { ok: boolean; screen: Record<string, unknown> };
  buildStyleContractPrompt: (
    payload: Record<string, unknown>,
    workspaceDir: string,
    cliId: string,
    resolvedImageRefs?: Array<Record<string, unknown>>
  ) => string;
  normalizeStyleContract: (raw: unknown) => UiStyleContract | null;
  sanitizeDraftCss: (css: string) => string | undefined;
};
const draftPrompts = require('../draft-prompts.cjs') as {
  DRAFT_SLOTS: { letter: string }[];
  buildSingleDraftPrompt: (payload: Record<string, unknown>, slot: unknown, opts?: Record<string, unknown>) => string;
  buildVisualCriticPrompt: (opts: Record<string, unknown>) => string;
};

describe('what is taken out of generated code', () => {
  const FONT = 'https://fonts.googleapis.com/css2?family=A:wght@400;700&display=swap';
  it.each([`@import url('${FONT}');`, `@import url(${FONT});`, `@import "${FONT}";`])(
    'keeps the web font of a draft whole: %s',
    (rule) => {
      const css = `${rule}\n.a{color:red}`;
      expect(aiBridge.sanitizeDraftCss(css)).toBe(css);
    }
  );

  it('takes other imports out of a draft, and only those', () => {
    const css = `/* no @import here */ .a{color:red} @import url("https://a.example/x;y.css"); .b{color:blue}`;
    expect(aiBridge.sanitizeDraftCss(css)).toBe('/* no @import here */ .a{color:red}  .b{color:blue}');
    expect(aiBridge.sanitizeDraftCss('@import "https://fonts.googleapis.com.a.example/x.css";')).toBe('');
  });

  it('does not hang on tags and imports that are never closed', () => {
    const half = 7000;
    const customHtml = `<p>a</p>${'<script>'.repeat(half)}${'</script '.repeat(half)}`;
    const customCss = `.a{} ${'@import url(a '.repeat(half)}`;
    const startedAt = performance.now();
    const { screen } = aiBridge.buildScreenResult({
      parsed: { screen: { customHtml, customCss } },
      payload: { screenPlan: { id: 'title' } },
      task: 'screen-mockup',
    });
    expect(screen.customHtml).toBe('<p>a</p>');
    expect(screen.customCss).toBe('.a{}');
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });
});

describe('Stage 01 UI visual grammar pipeline helpers (ai-bridge.cjs)', () => {
  it('normalizes UiStyleContract, clamps uiRegions, and preserves sanitized variationBriefs', () => {
    const normalized = aiBridge.normalizeStyleContract({
      sourceSummary: '  글로시 다중 베벨 캐주얼 UI 크롬  ',
      designThesis: '외곽 2px 다크 네이비 키라인 + 상단 50% 광택 끊김 + 3px 하단 베벨 립',
      uiPalette: {
        outerKeyline: '#1a2f52',
        frameFill: '#f4f8ff',
        activeAccent: '#ff9b1a',
        ignoredExtraKey: '#000000',
      },
      frameStack: {
        borderLayers: '2px #1a2f52 외곽선 + 2px #ffffff 상단 림 + 내부 인셋 웰',
        cornerGeometry: '14px 라운드 코너',
      },
      materialAndLight: {
        materiality: '글로시 아크릴 플라스틱',
        glossOrGradient: '상단 0~48% 화이트 틴트, 50% 샤프 글로스 브레이크',
      },
      componentRecipes: {
        primaryButton: '2px 외곽선 + 3px 하단 베벨 립 + 텍스트 1px 외곽선',
        gauges: '인셋 홈 트랙 + 상단 하이라이트 필',
      },
      forbiddenAntiPatterns: ['단일 1px 회색 SaaS 테두리', '', '  플랫 무광 버튼  '],
      observedVsInferred: {
        observed: ['외곽 키라인과 3px 하단 립 확인'],
        inferred: ['웹폰트 Jua/Black Han Sans 근사'],
      },
      uiRegions: [
        { refIndex: 0, label: '헤더+패널', x: -0.1, y: 0.2, w: 0.5, h: 0.6 },
        { refIndex: 0, label: '너무 작음', x: 0.1, y: 0.1, w: 0.01, h: 0.02 },
        { refIndex: 1, label: '하단 바', x: 0.2, y: 0.75, w: 0.9, h: 0.4 },
        { refIndex: 0, label: '슬롯 클러스터', x: 0.3, y: 0.3, w: 0.3, h: 0.3 },
        { refIndex: 0, label: '초과 4번째', x: 0.1, y: 0.1, w: 0.4, h: 0.4 },
      ],
      variationBriefs: {
        A: {
          label: '정통 글로시 베벨',
          paletteShift: '원본 #f4f8ff 라이트 프레임 유지',
          extraIgnored: 'should-drop',
        },
        b: {
          label: '경량 컴팩트 정제',
          geometryAndOrnament: '1.5px 슬림 키라인, 8px 코너, 장식 제거',
        },
        D: {
          label: '다크 옵시디언 반전',
          paletteShift: '다크 #141c2c 프레임 반전 + 네온 앰버 강조',
          layoutAndDensity: '좌측 세로 탭 레일 스플릿',
        },
        Z: { label: 'invalid slot' },
      },
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.sourceSummary).toBe('글로시 다중 베벨 캐주얼 UI 크롬');
    expect(normalized?.uiPalette?.outerKeyline).toBe('#1a2f52');
    expect((normalized?.uiPalette as Record<string, string>)?.ignoredExtraKey).toBeUndefined();
    expect(normalized?.forbiddenAntiPatterns).toEqual(['단일 1px 회색 SaaS 테두리', '플랫 무광 버튼']);
    expect(normalized?.uiRegions).toHaveLength(3);
    expect(normalized?.uiRegions?.[0]).toEqual({
      refIndex: 0,
      label: '헤더+패널',
      x: 0,
      y: 0.2,
      w: 0.5,
      h: 0.6,
    });
    expect(normalized?.uiRegions?.[1]).toEqual({
      refIndex: 1,
      label: '하단 바',
      x: 0.2,
      y: 0.75,
      w: 0.8,
      h: 0.25,
    });
    expect(normalized?.variationBriefs?.A?.label).toBe('정통 글로시 베벨');
    expect((normalized?.variationBriefs?.A as Record<string, string>)?.extraIgnored).toBeUndefined();
    expect(normalized?.variationBriefs?.B?.label).toBe('경량 컴팩트 정제');
    expect(normalized?.variationBriefs?.D?.paletteShift).toContain('#141c2c');
    expect((normalized?.variationBriefs as Record<string, unknown>)?.Z).toBeUndefined();

    expect(aiBridge.normalizeStyleContract({})).toBeNull();
    expect(aiBridge.normalizeStyleContract(null)).toBeNull();
  });

  it('builds differentiated Step 1/2/3 prompts that protect B/C/D variations from critic re-convergence', () => {
    const contract = aiBridge.normalizeStyleContract({
      sourceSummary: '글로시 다중 베벨 캐주얼 UI',
      designThesis: '2px 다크 키라인 + 상단 광택 브레이크 + 3px 하단 립',
      uiPalette: { outerKeyline: '#1a2f52', frameFill: '#f4f8ff', activeAccent: '#ff9b1a' },
      frameStack: { borderLayers: '2px #1a2f52 + 2px #ffffff 림', cornerGeometry: '14px 라운드' },
      materialAndLight: { materiality: '글로시 플라스틱' },
      componentRecipes: { primaryButton: '3px 하단 베벨 립' },
      forbiddenAntiPatterns: ['단일 1px 회색 SaaS 보더'],
      variationBriefs: {
        A: { label: '정통 기준안', paletteShift: '라이트 #f4f8ff 원형' },
        B: { label: '경량 컴팩트 HUD', paletteShift: '고대비 #eef2f7 슬림', layoutAndDensity: '인라인 슬림 헤더 + 가로 4슬롯' },
        C: { label: '장식 입체 쇼케이스', geometryAndOrnament: '삼중 림 + SVG 코너 장식' },
        D: { label: '다크 반전 스플릿', paletteShift: '다크 #121a2a 반전', layoutAndDensity: '좌측 세로 탭 레일' },
      },
    });
    expect(contract).not.toBeNull();

    const step1 = aiBridge.buildStyleContractPrompt({ prompt: '캐주얼 2D RPG UI', round: 1 }, '.', 'codex', []);
    expect(step1).toContain('"variationBriefs"');
    expect(step1).toContain('4-WAY VARIATION MATRIX');

    const slotA = draftPrompts.DRAFT_SLOTS[0]!;
    const slotB = draftPrompts.DRAFT_SLOTS[1]!;
    const slotD = draftPrompts.DRAFT_SLOTS[3]!;

    const draftPromptA = draftPrompts.buildSingleDraftPrompt(
      { prompt: '캐주얼 2D RPG UI', round: 1 },
      slotA,
      { styleContract: contract }
    );
    const draftPromptD = draftPrompts.buildSingleDraftPrompt(
      { prompt: '캐주얼 2D RPG UI', round: 1 },
      slotD,
      { styleContract: contract }
    );

    expect(draftPromptA).toContain('CANONICAL UI STYLE CONTRACT (OPTION A');
    expect(draftPromptD).toContain('SHARED UI STYLE DNA');
    expect(draftPromptD).toContain('VARIATION CONTRACT TAKES PRECEDENCE');
    expect(draftPromptD).toContain('다크 #121a2a 반전');
    expect(draftPromptD).toContain('CONTRAST MATRIX — OTHER 3 OPTIONS');
    expect(draftPromptD).toContain('Option B (경량 컴팩트 HUD)');
    expect(draftPromptD).not.toContain('"variationBriefs"');

    const criticPromptA = draftPrompts.buildVisualCriticPrompt({
      slot: slotA,
      styleContract: contract,
      visualRefs: [{ file: 'references/reference-1.png', label: 'UI Ref' }],
      renderFile: 'render.png',
    });
    const criticPromptB = draftPrompts.buildVisualCriticPrompt({
      slot: slotB,
      styleContract: contract,
      visualRefs: [{ file: 'references/reference-1.png', label: 'UI Ref' }],
      renderFile: 'render.png',
    });

    expect(criticPromptA).toContain('OPTION A CANONICAL FIDELITY');
    expect(criticPromptA).toContain('REFERENCE UI CHROME — MATCH CLOSELY');
    expect(criticPromptB).toContain('ANTI-CONVERGENCE GUARDRAIL');
    expect(criticPromptB).toContain('NEVER REVERT TO OPTION A / ORIGINAL REFERENCE');
    expect(criticPromptB).toContain("DO NOT REVERT OPTION B'S VARIATION BACK TO THIS");
    expect(criticPromptB).toContain('고대비 #eef2f7 슬림');
  });

  it('persists UiStyleContract onto project.conceptStyleReference during materializeDraftSelectionToProject', () => {
    const baseSpec = createTasteComposition('StyleContractTest');
    const drafts = synthesizeConceptDrafts({ prompt: '글로시 캐주얼 베벨 UI', references: [], round: 1 });
    const firstId = drafts[0]!.id;
    const contract: UiStyleContract = {
      sourceSummary: '글로시 베벨 캐주얼 UI',
      designThesis: '이중 키라인 + 하단 베벨 립',
      uiPalette: { outerKeyline: '#1a2f52', frameFill: '#f4f8ff' },
      frameStack: { borderLayers: '2px 외곽선 + 2px 내부 림' },
      materialAndLight: { materiality: '글로시 플라스틱' },
      componentRecipes: { primaryButton: '3px 하단 베벨 립' },
      forbiddenAntiPatterns: ['단일 1px 회색 SaaS 보더'],
    };

    const next = materializeDraftSelectionToProject(
      baseSpec,
      drafts,
      { color: firstId, typography: firstId, shape: firstId, surface: firstId, spacing: firstId },
      '글로시 캐주얼 베벨 UI',
      contract
    );

    expect(next.conceptStyleReference?.styleContract).toEqual(contract);
  });
});

describe('screen result of an AI run', () => {
  const behavior = { rules: [{ id: 'buy', target: '구매', input: 'confirm', result: '구매한다' }] };
  const acts = [{ id: 'default', label: '기본', description: '진열대' }, { id: 'confirm', label: '확인 창', description: '구매 확인' }];
  const existingScreen = { acts, description: '물건을 산다', behavior, fixtures: { standard: { gold: 10 }, empty: { gold: 0 } }, defaultBackdrop: 'town' };
  const result = (screen: Record<string, unknown>) =>
    aiBridge.buildScreenResult({
      parsed: { screen: { customHtml: '<b>상점</b>', ...screen } },
      payload: { screenPlan: { id: 'shop', name: '상점' }, existingScreen },
    }).screen;

  it('keeps what the AI did not return', () => {
    expect(result({})).toMatchObject(existingScreen);
  });

  it('stores a long screen whole, without its style and script blocks', () => {
    const body = '<p>상점</p>'.repeat(12000);
    const fontImports = Array.from({ length: 9 }, (_, i) => `https://fonts.googleapis.com/css2?family=F${i}`);
    const screen = result({
      customHtml: `<!-- no <style> here -->${body}<style>.a{color:red}</style><script>x()</script>`,
      customCss: `/* no @import here */ .a{color:red;top:0}${'.b{}'.repeat(30000)}@import url("https://a.example/x;y");.c{}`,
      customJs: '1;'.repeat(50000),
      fontImports,
    });
    expect(screen.customHtml).toBe(`<!-- no  here -->${body}`);
    expect(screen.customCss).toBe(`/* no @import here */ .a{color:red;top:0}${'.b{}'.repeat(30000)}.c{}`);
    expect(screen.customJs).toHaveLength(100000);
    expect(screen.fontImports).toEqual(fontImports);
  });

  it('hands over new tokens and the count of values outside tokens next to the screen', () => {
    const newTokens = { 'color.ink.deep': { $type: 'color', $value: { l: 0.2, c: 0, h: 0 } } };
    const run = { parsed: { screen: { customHtml: '<b>상점</b>' } }, payload: { screenPlan: { id: 'shop' } } };
    expect(aiBridge.buildScreenResult({ ...run, newTokens, rawValueCount: 0 })).toMatchObject({ newTokens, rawValueCount: 0 });
    expect(aiBridge.buildScreenResult(run)).not.toHaveProperty('newTokens');
  });

  it('takes what the AI did return', () => {
    const changed = result({ behavior: { rules: [] }, fixtures: { standard: { gold: 99 } } });
    expect(changed.behavior).toEqual({ rules: [] });
    expect(changed.fixtures).toMatchObject({ standard: { gold: 99 }, empty: { gold: 0 } });
  });
});

describe('a workspace module from before the token check', () => {
  const { setMockupsLoader } = require('../workspace-files.cjs') as { setMockupsLoader: (loader: () => unknown) => void };
  const { runAiCliTask, setChatAgent } = require('../ai-bridge.cjs') as {
    runAiCliTask: (run: Record<string, unknown>) => Promise<{ ok: boolean; warnings?: string[] }>;
    setChatAgent: (agent: unknown) => void;
  };
  const readScreens = () => ({ screens: {} });
  const run = async (bundle: Record<string, unknown>) => {
    const workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-bridge-test-'));
    setMockupsLoader(() => bundle);
    setChatAgent({
      isWaiting: () => false,
      run: async ({ cwd }: { cwd: string }) => {
        writeFileSync(join(cwd, 'target/screen.html'), '<b>상점</b>');
        return { ok: true };
      },
    });
    try {
      const payload = { screenPlan: { id: 'shop', name: '상점' }, previewShell: '<style>:root { }</style>' };
      return await runAiCliTask({ cliId: 'chat', task: 'screen-mockup', workspaceDir, payload });
    } finally {
      setChatAgent(null);
      rmSync(workspaceDir, { recursive: true, force: true });
    }
  };

  it('says in the result that the values were not checked', async () => {
    const old = await run({ readScreens });
    expect(old.ok).toBe(true);
    expect(old.warnings?.join()).toContain('검사하지 못했습니다');
    expect((await run({ readScreens, findRawValues: () => [] })).warnings?.join()).not.toContain('검사하지 못했습니다');
  }, 30000);
});

describe('concept drafts by the AI of the conversation', () => {
  type Piece = { id: string; dir: string; prompt: string; stage: string; images: string[] };
  const { runAiCliTask, setChatAgent, setVisualHelpers } = require('../ai-bridge.cjs') as {
    runAiCliTask: (run: Record<string, unknown>) => Promise<{
      ok: boolean;
      canceled?: boolean;
      drafts?: { id: string; previewCss: string }[];
      styleContract?: { designThesis: string };
    }>;
    setChatAgent: (agent: unknown) => void;
    setVisualHelpers: (helpers: Record<string, unknown>) => void;
  };
  const { createChatAgent } = require('../chat-agent.cjs') as {
    createChatAgent: () => {
      next: (waitMs: number) => Promise<{ work: Piece[] | null }>;
      finish: (answer: { id: string; ok: boolean }) => boolean;
      cancel: (jobId: string) => number;
    };
  };
  const css = (color: string) => `.panel { color: ${color}; padding: 8px; }\n`.repeat(4);
  const contract = {
    sourceSummary: '요약',
    designThesis: '굵은 외곽선',
    uiRegions: [{ refIndex: 0, x: 0.1, y: 0.1, w: 0.4, h: 0.4, label: '버튼' }],
  };

  let workspaceDir: string;
  let agent: ReturnType<typeof createChatAgent>;
  let done: ReturnType<typeof runAiCliTask>;
  beforeEach(() => {
    workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-bridge-drafts-'));
    writeFileSync(join(workspaceDir, 'ref.png'), 'reference');
    agent = createChatAgent();
    setChatAgent(agent);
    const save = (path: string) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, 'picture');
    };
    setVisualHelpers({
      cropReferenceRegions: async (_images: string[], _regions: unknown[], outDir: string) => {
        save(join(outDir, 'ui-crop-1.png'));
        return [{ path: join(outDir, 'ui-crop-1.png'), label: '버튼', refIndex: 0 }];
      },
      captureSpecimenPng: async ({ outPath }: { outPath: string }) => {
        save(outPath);
        return { ok: true, path: outPath };
      },
    });
    done = runAiCliTask({
      cliId: 'chat',
      task: 'drafts',
      jobId: 'job',
      workspaceDir,
      payload: { prompt: '낚시 게임', round: 1, references: [{ workspacePath: 'ref.png', name: 'ref' }] },
    });
  });
  afterEach(() => {
    setChatAgent(null);
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  /** Takes what is in line, checks that every picture is there, and writes the files */
  const answer = async (write: (piece: Piece, index: number) => Record<string, string>) => {
    const work = (await agent.next(5000)).work!;
    for (const [index, piece] of work.entries()) {
      for (const image of piece.images) {
        expect(existsSync(image)).toBe(true);
        expect(image.startsWith(workspaceDir)).toBe(true);
        const isInFolder = image.startsWith(piece.dir);
        const named = isInFolder ? relative(piece.dir, image).replace(/\\/g, '/') : image;
        expect(piece.prompt).toContain(`filePath="${named}"`);
      }
      expect(piece.prompt).not.toContain('Do NOT run any tools');
      for (const [file, text] of Object.entries(write(piece, index))) writeFileSync(join(piece.dir, file), text);
    }
    for (const { id } of work) expect(agent.finish({ id, ok: true })).toBe(true);
    return work;
  };
  const materialOf = (work: Piece[]) => work.map((piece) => [piece.stage, piece.images.map((path) => basename(path))]);

  it('goes through contract, crops, four drafts and four corrections', async () => {
    const first = await answer(() => ({ 'answer.txt': JSON.stringify(contract) }));
    expect(first[0]!.prompt).toContain('answer.txt');
    expect(materialOf(first)).toEqual([['create', ['ref.png']]]);

    const drafts = await answer(
      (_piece, i) => ({
        'target/meta.json': JSON.stringify({ title: `시안 ${i}`, pillars: {} }),
        'target/specimen.html': `<div class="panel">${i}</div>`,
        'target/specimen.css': css('red'),
      })
    );
    expect(materialOf(drafts)).toEqual(Array(4).fill(['create', ['reference-1.png']]));
    expect(drafts.every((piece) => piece.prompt.includes('굵은 외곽선'))).toBe(true);

    expect(drafts.every((piece) => !piece.prompt.includes('answer.txt'))).toBe(true);

    const reviews = await answer((_piece, i) => ({ 'target/specimen.css': css(`#00000${i}`) }));
    expect(materialOf(reviews)).toEqual(Array(4).fill(['review', ['reference-1.png', 'render.png']]));
    expect(reviews.map((piece) => piece.dir)).toEqual(drafts.map((piece) => piece.dir));

    const result = await done;
    expect(result.ok).toBe(true);
    expect(result.styleContract?.designThesis).toBe('굵은 외곽선');
    expect(result.drafts?.map((draft) => draft.id)).toEqual(['r1-a', 'r1-b', 'r1-c', 'r1-d']);
    result.drafts?.forEach((draft, i) => expect(draft.previewCss).toContain(`#00000${i}`));
    expect(readdirSync(join(workspaceDir, 'gdt-workspace/.work'))).toEqual([]);
  }, 30000);

  it('drops all four drafts when it is canceled', async () => {
    await answer(() => ({ 'answer.txt': JSON.stringify(contract) }));
    expect((await agent.next(5000)).work).toHaveLength(4);
    expect(agent.cancel('job')).toBe(4);
    expect(await done).toMatchObject({ ok: false, canceled: true });
    expect(readdirSync(join(workspaceDir, 'gdt-workspace/.work'))).toEqual([]);
  }, 30000);
});
