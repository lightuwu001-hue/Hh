import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, createTasteComposition, synthesizeConceptDrafts } from '@gdt/core';
import { exportTargetTokens } from '@gdt/handoff';
import { runCli } from '../index.js';
import { handleMcpRequest } from '../../../mcp/src/server.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gdt-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('@gdt/cli, @gdt/handoff & @gdt/mcp — Agent-First Ecosystem', () => {
  it('runs full CLI workflow headlessly: tweak -> set-token -> add-compound -> export -> handoff', async () => {
    const cwd = createTempWorkspace();
    const logs: string[] = [];
    const stdout = (m: string) => logs.push(m);

    const code2 = await runCli(['tweak', '--juice', '0.72', '--weight', '0.80'], { cwd, stdout });
    expect(code2).toBe(0);
    expect(existsSync(join(cwd, 'gdt.project.json'))).toBe(true);
    expect(await runCli(['tweak', '--palette', 'old'], { cwd, stdout, stderr: stdout })).toBe(1);

    // Per-token OKLCH override via CLI
    const codeToken = await runCli(
      ['set-token', 'color.accent.primary', '{"l":0.78,"c":0.16,"h":64}'],
      { cwd, stdout }
    );
    expect(codeToken).toBe(0);

    // Custom compound registration into gdt-workspace/compounds/
    const sampleCompoundPath = join(cwd, 'sample-compound.json');
    writeFileSync(
      sampleCompoundPath,
      JSON.stringify(
        {
          id: 'RelicToast',
          name: 'Relic Pickup Toast',
          description: 'Custom zero-literal toast compound',
          exposedProps: ['relicName'],
          root: {
            id: 'relic-toast-root',
            kind: 'Frame',
            styleTokens: {
              surface: '{surface.hud}',
              shape: '{shape.card}',
              frame: '{frame.card}',
              borderColor: '{color.accent.primary}',
            },
          },
        },
        null,
        2
      ),
      'utf8'
    );
    const codeComp = await runCli(['add-compound', sampleCompoundPath], { cwd, stdout });
    expect(codeComp).toBe(0);
    expect(existsSync(join(cwd, 'gdt-workspace', 'compounds', 'RelicToast.json'))).toBe(true);

    const code3 = await runCli(['validate'], { cwd, stdout });
    expect(code3).toBe(0);

    // Downstream Unreal C++ CommonUI header adapter export
    const codeExport = await runCli(['export', '--target', 'unreal-cpp', '--out', 'exports'], {
      cwd,
      stdout,
    });
    expect(codeExport).toBe(0);
    const unrealHeaderPath = join(cwd, 'exports', 'GDTStyleTokens.h');
    expect(existsSync(unrealHeaderPath)).toBe(true);
    const headerContent = readFileSync(unrealHeaderPath, 'utf8');
    expect(headerContent).toContain('FLinearColor');
    expect(headerContent).toContain('FGdtSpringParams');

    // Full 10-file behavioral handoff bundle
    const code4 = await runCli(['handoff', '--out', 'design-handoff'], { cwd, stdout });
    expect(code4).toBe(0);
    expect(existsSync(join(cwd, 'design-handoff', 'AGENT_HANDOFF.md'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'tokens.resolved.json'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'flow-graph.json'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'recipes.bundle.json'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'exports', 'GDTStyleTokens.h'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'exports', 'gdt-tokens.css'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'exports', 'gdt_tokens.gd'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'exports', 'gdt-tokens.uss'))).toBe(true);
  });

  it('serves all 13 progressive-disclosure MCP JSON-RPC tools with zero API keys', () => {
    const cwd = createTempWorkspace();

    const initResp = handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' }, cwd);
    expect(initResp?.error).toBeUndefined();

    const toolsResp = handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, cwd);
    const tools = (toolsResp?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.length).toBe(13);
    expect(tools.some((t) => t.name === 'audit_token_maturity')).toBe(true);

    const tweakResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'tweak_vibe_macros', arguments: { vibeMacros: { juiceIntensity: 0.7 } } },
      },
      cwd
    );
    expect(tweakResp?.error).toBeUndefined();
    expect(JSON.parse(readFileSync(join(cwd, 'gdt.project.json'), 'utf8')).vibeMacros).toMatchObject({
      sharpness: 0.5,
      juiceIntensity: 0.7,
    });
    expect(existsSync(join(cwd, 'gdt.project.json'))).toBe(true);

    // Override a token via MCP (contrast-safe warm accent on the default dark surface)
    const overrideResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'set_token_override',
          arguments: {
            tokenPath: 'color.accent.primary',
            value: { l: 0.78, c: 0.14, h: 38 },
          },
        },
      },
      cwd
    );
    expect(overrideResp?.error).toBeUndefined();

    // Upsert a custom compound via MCP
    const upsertResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'upsert_custom_artifact',
          arguments: {
            kind: 'compound',
            artifact: {
              id: 'QuestStamp',
              name: 'Quest Completion Stamp',
              description: 'Paper stamp compound',
              exposedProps: ['stampText'],
              root: {
                id: 'stamp-root',
                kind: 'Frame',
                styleTokens: {
                  surface: '{surface.inset}',
                  shape: '{shape.badge}',
                  frame: '{frame.card}',
                  borderColor: '{color.accent.primary}',
                },
              },
            },
          },
        },
      },
      cwd
    );
    expect(upsertResp?.error).toBeUndefined();
    expect(existsSync(join(cwd, 'gdt-workspace', 'compounds', 'QuestStamp.json'))).toBe(true);

    // Export Unreal C++ header via MCP
    const expResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'export_target_adapter',
          arguments: { target: 'unreal-cpp' },
        },
      },
      cwd
    );
    const expText = (expResp?.result as { content: Array<{ text: string }> }).content[0]!.text;
    expect(expText).toContain('FLinearColor');

    const valResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'validate_project', arguments: {} },
      },
      cwd
    );
    const contentText = (valResp?.result as { content: Array<{ text: string }> }).content[0]!.text;
    const parsedReport = JSON.parse(contentText) as { valid: boolean; errorCount: number };
    expect(parsedReport.valid).toBe(true);
    expect(parsedReport.errorCount).toBe(0);

    // Register a planned screen (pending) in gdt.project.json and verify scaffold_screens surfaces it as pending
    const projectPath = join(cwd, 'gdt.project.json');
    const projectJson = JSON.parse(readFileSync(projectPath, 'utf8')) as Record<string, unknown>;
    projectJson.plannedScreens = [
      {
        id: 'title-screen',
        name: '타이틀 화면',
        catalogId: 'title-screen',
        category: 'title-system',
        layer: 'menu',
        notes: '좌측 메뉴, 중앙 로고',
      },
    ];
    projectJson.selectedScreens = ['title-screen'];
    writeFileSync(projectPath, JSON.stringify(projectJson, null, 2) + '\n', 'utf8');

    const scafBefore = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: { name: 'scaffold_screens', arguments: { includeCatalog: true } },
      },
      cwd
    );
    const scafBeforeData = JSON.parse(
      (scafBefore?.result as { content: Array<{ text: string }> }).content[0]!.text
    ) as {
      pendingScreens: Array<{ id: string }>;
      readyScreenIds: string[];
      catalog: Array<{ id: string }>;
    };
    expect(scafBeforeData.pendingScreens.map((s) => s.id)).toEqual(['title-screen']);
    expect(scafBeforeData.readyScreenIds).toEqual([]);
    expect(scafBeforeData.catalog.length).toBeGreaterThanOrEqual(48);

    // Author the pending screen via MCP -> transitions from pending to ready
    const upsertScreenResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {
          name: 'upsert_custom_artifact',
          arguments: {
            kind: 'screen',
            selectScreen: true,
            spec: {
              id: 'title-screen',
              name: '타이틀 화면',
              category: 'title-system',
              description: 'Neutral title screen mockup',
              defaultBackdrop: 'dark-dungeon',
              layer: 'menu',
              root: {
                id: 'title-root',
                kind: 'SafeZone',
                children: [
                  {
                    id: 'title-start-btn',
                    kind: 'Button',
                    label: '시작',
                    overflowPolicy: 'ellipsis',
                    styleTokens: {
                      surface: '{surface.panel}',
                      shape: '{shape.button}',
                      borderColor: '{color.border.default}',
                    },
                  },
                ],
              },
              acts: [{ id: 'default', label: '기본', description: 'Default' }],
              fixtures: { standard: {}, empty: {}, maxOverflow: {}, longText: {}, cjk: {} },
            },
          },
        },
      },
      cwd
    );
    expect(upsertScreenResp?.error).toBeUndefined();
    expect(existsSync(join(cwd, 'gdt-workspace', 'screens', 'title-screen.json'))).toBe(true);

    const scafAfter = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'scaffold_screens', arguments: {} },
      },
      cwd
    );
    const scafAfterData = JSON.parse(
      (scafAfter?.result as { content: Array<{ text: string }> }).content[0]!.text
    ) as { pendingScreens: Array<{ id: string }>; readyScreenIds: string[] };
    expect(scafAfterData.pendingScreens).toEqual([]);
    expect(scafAfterData.readyScreenIds).toEqual(['title-screen']);
  });

  it('supports Stage 01 MCP flow: get_draft_session -> submit_concept_drafts -> materialize_draft_tokens', () => {
    const cwd = createTempWorkspace();

    const emptyResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: { name: 'get_draft_session', arguments: {} },
      },
      cwd
    );
    expect(emptyResp?.error).toBeUndefined();
    const emptyData = JSON.parse(
      (emptyResp?.result as { content: Array<{ text: string }> }).content[0]!.text
    ) as { session: { round: number; drafts: unknown[] }; corePillars: unknown[] };
    expect(emptyData.session.round).toBe(0);
    expect(emptyData.corePillars.length).toBe(5);

    const drafts = synthesizeConceptDrafts({
      prompt: '사이버펑크 택티컬 로그라이크 카드 RPG',
      references: [],
      round: 1,
    });

    const submitResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 22,
        method: 'tools/call',
        params: {
          name: 'submit_concept_drafts',
          arguments: {
            prompt: '사이버펑크 택티컬 로그라이크 카드 RPG',
            drafts,
            message: 'MCP 에이전트 시안 4종 생성 완료',
          },
        },
      },
      cwd
    );
    expect(submitResp?.error).toBeUndefined();
    expect(existsSync(join(cwd, 'gdt-workspace', 'draft-session.json'))).toBe(true);

    const matResp = handleMcpRequest(
      {
        jsonrpc: '2.0',
        id: 23,
        method: 'tools/call',
        params: {
          name: 'materialize_draft_tokens',
          arguments: {
            pillarSelection: {
              color: drafts[0]!.id,
              typography: drafts[1]!.id,
              shape: drafts[0]!.id,
              surface: drafts[2]!.id,
              spacing: drafts[0]!.id,
            },
            summary: '5대 핵심 필라 조합으로 디자인 토큰 구체화 완료',
          },
        },
      },
      cwd
    );
    expect(matResp?.error).toBeUndefined();
    const matData = JSON.parse(
      (matResp?.result as { content: Array<{ text: string }> }).content[0]!.text
    ) as { saved: boolean; valid: boolean; tokenCount: number };
    expect(matData.saved).toBe(true);
    expect(matData.valid).toBe(true);
    expect(matData.tokenCount).toBeGreaterThanOrEqual(80);
    expect(existsSync(join(cwd, 'gdt.project.json'))).toBe(true);
    expect(existsSync(join(cwd, 'design-handoff', 'AGENT_HANDOFF.md'))).toBe(true);
  });

  it('compiles engine-agnostic UX motion grammar across Web CSS, Unreal C++, Godot 4, and Unity USS', () => {
    const spec = createTasteComposition('UniversalUXProject');
    const exports = exportTargetTokens(DEFAULT_REGISTRY, spec, 'all');
    expect(exports).toHaveLength(4);

    const byTarget = Object.fromEntries(exports.map((e) => [e.target, e.content]));

    // Web CSS: analytical linear() curves + compiled motion.clip @keyframes + automatic prefers-reduced-motion override
    expect(byTarget['web-css']).toContain('linear(');
    expect(byTarget['web-css']).toContain('@media (prefers-reduced-motion: reduce)');
    expect(byTarget['web-css']).toContain('--gdt-motion-transition-lateral-peer-overlap');
    expect(byTarget['web-css']).toContain('--gdt-motion-feedback-hold-confirm-duration');
    expect(byTarget['web-css']).toContain('--gdt-motion-input-gamepad-focus-travel-ms');
    expect(byTarget['web-css']).toContain('--gdt-motion-accessibility-policy-max-flash-hz');
    expect(byTarget['web-css']).toContain('--gdt-motion-clip-reject-shake-duration');
    expect(byTarget['web-css']).toContain('@keyframes gdt-clip-reject-shake');
    expect(byTarget['web-css']).toContain('.gdt-clip-reject-shake');

    // Unreal C++ CommonUI header: engine-native structs, domain lock & compiled motion.clip keyframe tables
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionTransition');
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionFeedback');
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionInputProfile');
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionAccessibility');
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionClipKey');
    expect(byTarget['unreal-cpp']).toContain('struct FGdtMotionClipMeta');
    expect(byTarget['unreal-cpp']).toContain('MotionClipRejectShakeKeys');
    expect(byTarget['unreal-cpp']).toContain('bIsEffectsDomain');

    // Godot 4 GDScript: Dictionary constants for spring domains, transitions, feedback, input, a11y & clips
    expect(byTarget['godot-tres']).toContain('MOTION_SPRING_SPATIAL_DEFAULT');
    expect(byTarget['godot-tres']).toContain('MOTION_TRANSITION_LATERAL_PEER');
    expect(byTarget['godot-tres']).toContain('MOTION_FEEDBACK_HOLD_CONFIRM');
    expect(byTarget['godot-tres']).toContain('MOTION_INPUT_GAMEPAD');
    expect(byTarget['godot-tres']).toContain('MOTION_ACCESSIBILITY_POLICY');
    expect(byTarget['godot-tres']).toContain('MOTION_CLIP_REJECT_SHAKE');

    // Unity UI Toolkit USS: custom variables for universal motion tokens & clips
    expect(byTarget['unity-uss']).toContain('--gdt-motion-spring-spatial-default-response');
    expect(byTarget['unity-uss']).toContain('--gdt-motion-transition-lateral-peer-overlap');
    expect(byTarget['unity-uss']).toContain('--gdt-motion-feedback-hold-confirm-duration');
    expect(byTarget['unity-uss']).toContain('--gdt-motion-input-gamepad-focus-travel');
    expect(byTarget['unity-uss']).toContain('--gdt-motion-accessibility-policy-reduced-crossfade');
    expect(byTarget['unity-uss']).toContain('--gdt-motion-clip-reject-shake-duration');
  });
});
