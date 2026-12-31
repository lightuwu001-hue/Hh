#!/usr/bin/env node
/**
 * @gdt/mcp — Zero-Dependency Progressive-Disclosure Model Context Protocol (MCP) Server
 * Speaks standard JSON-RPC 2.0 over stdio (compatible with Claude Code, Cursor, Antigravity, Gemini CLI).
 * Exposes 13 tools covering Concept Drafts, Vibe Macros, Granular Token Overrides,
 * Custom Compound/Screen/Recipe Authoring (with pre-commit guardrails), Token Maturity Audit,
 * Spatiotemporal Feedback, the engine-neutral Implementation Guide handoff, and token value reference files.
 * Requires ZERO API keys.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  DEFAULT_REGISTRY,
  GAME_UI_SCREEN_CATALOG,
  auditTokenMaturity,
  buildScreenFlowGraph,
  composeDesignSystem,
  createEmptyDraftSession,
  createEmptyFeedbackDoc,
  createTasteComposition,
  formatFeedbackForAgent,
  formatMaturityReport,
  getPendingScreens,
  getProjectPlannedScreens,
  keepScreenTokens,
  materializeDraftSelectionToProject,
  mergeRegistryOverlay,
  normalizeScreenCategory,
  pillarsToDesignTaste,
  resetTokenOverrides,
  resolveMixedDraftPillars,
  resolveScreenState,
  setFeedbackStatus,
  setScreenPlan,
  setTokenOverride,
  submitAgentFeedbackReview,
  syncProjectPlannedScreens,
  validateCustomCompound,
  validateCustomRecipe,
  validateCustomScreen,
  validateProject,
} from '@gdt/core';
import {
  exportTargetTokens,
  generateCompactAgentContext,
  type ExportTargetId,
} from '@gdt/handoff';
import {
  CORE_TOKEN_PATHS,
  CORE_TOKEN_PILLARS,
  DEFAULT_VIBE_MACROS,
  type CompoundComponentDef,
  type ConceptDraft,
  type ConceptDraftSession,
  type DraftPillars,
  type DraftPillarSelection,
  type FeedbackDocument,
  type GdtRegistry,
  type ProjectCompositionSpec,
  type ScreenSpec,
  type SituationRecipe,
  type VibeMacros,
} from '@gdt/schema';
import {
  loadWorkspaceOverlay,
  readScreens,
  refreshScreens,
  saveScreen,
  withRawValueWarnings,
  withScreenProblems,
  writeHandoffFiles,
} from '@gdt/workspace';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const MCP_TOOLS = [
  {
    name: 'get_draft_session',
    description:
      'Reads Stage 01 concept brief, reference image absolute paths, current 5-pillar abbreviated drafts, pinned drafts, pillar selections, and feedback history from gdt-workspace/draft-session.json.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'submit_concept_drafts',
    description:
      'Writes every given 5-Pillar abbreviated ConceptDraft into gdt-workspace/draft-session.json so Game Design Tokens Studio immediately hot-reloads Stage 01 cards.',
    inputSchema: {
      type: 'object',
      properties: {
        drafts: {
          type: 'array',
          description: 'ConceptDraft objects (id, title, branchTag, rationale, borrowedTraits, pillars: { color, typography, shape, surface, spacing })',
          items: { type: 'object' },
        },
        prompt: { type: 'string', description: 'Optional updated concept prompt text' },
        message: { type: 'string', description: 'Short status message shown in Studio Stage 01' },
      },
      required: ['drafts'],
    },
  },
  {
    name: 'materialize_draft_tokens',
    description:
      'Elaborates the user-confirmed Stage 01 5-Pillar draft selection (or supplied refined pillars + tokenOverrides) into the full gdt.project.json Design Token system for Stage 02 & Stage 03, validates it, and refreshes design-handoff/.',
    inputSchema: {
      type: 'object',
      properties: {
        pillarSelection: {
          type: 'object',
          description: 'Optional override map of { color, typography, shape, surface, spacing } -> draftId',
        },
        pillars: {
          type: 'object',
          description: 'Optional AI-refined full DraftPillars object to materialize directly',
        },
        tokenOverrides: {
          type: 'object',
          description: 'Optional fine-tuned token path overrides (OKLCH colors, radii, stroke widths, spacing, etc.)',
        },
        summary: { type: 'string', description: 'Short Korean/English summary of materialization decisions' },
        writeBundle: { type: 'boolean', description: 'Write design-handoff/ bundle after saving (default true)' },
      },
    },
  },
  {
    name: 'tweak_vibe_macros',
    description:
      'Adjusts the 5 Semantic Vibe Macros (sharpness, ornamentDensity, motionWeight, juiceIntensity, audioWarmth; 0..1, neutral 0.5) of gdt.project.json. Macros left out keep their value.',
    inputSchema: {
      type: 'object',
      properties: {
        vibeMacros: {
          type: 'object',
          properties: {
            sharpness: { type: 'number' },
            ornamentDensity: { type: 'number' },
            motionWeight: { type: 'number' },
            juiceIntensity: { type: 'number' },
            audioWarmth: { type: 'number' },
          },
        },
      },
      required: ['vibeMacros'],
    },
  },
  {
    name: 'set_token_override',
    description:
      'Overrides or resets an individual perceptual OKLCH color, spring, dimension, or shake token path in gdt.project.json and immediately validates against the 10-Rule Guardrail.',
    inputSchema: {
      type: 'object',
      properties: {
        tokenPath: { type: 'string', description: 'Token path such as color.accent.primary or motion.spring.ui' },
        value: { description: 'TokenValue object/number/string (e.g., { l: 0.74, c: 0.16, h: 42 })' },
        reset: { type: 'boolean', description: 'If true, removes the override for tokenPath' },
      },
      required: ['tokenPath'],
    },
  },
  {
    name: 'get_recipe',
    description:
      'Retrieves a deterministic multi-track SituationRecipe (pose, surfaceFx, particles, flight, lagGauge, trauma^2 shake, procedural synth) or lists all available recipes. `usage` says when to use it and when not to. Tracks with clipToken/durationToken take their time from the theme; their durationMs is only a fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        recipeId: { type: 'string', description: 'Optional specific recipe ID (e.g., ui.pressConfirm, ui.modalClose, ui.listEnter, flow.saveProgress)' },
      },
    },
  },
  {
    name: 'scaffold_screens',
    description:
      'Returns the project planned screens, pending screens awaiting AI mockup authoring (author each as ./screens/<id>.html), ready ScreenFlowGraph, and optional resolved ScreenSpec (plus optional Game UI Database catalog listing).',
    inputSchema: {
      type: 'object',
      properties: {
        screenId: { type: 'string', description: 'Optional screen ID to inspect if already authored' },
        selectedScreens: { type: 'array', items: { type: 'string' }, description: 'Optional updated selected screen IDs' },
        includeCatalog: { type: 'boolean', description: 'If true, include the standard Game UI Database screen catalog' },
      },
    },
  },
  {
    name: 'upsert_custom_artifact',
    description:
      'Validates and persists a custom genre-specific CompoundComponentDef, ScreenSpec, or SituationRecipe (with live Studio SSE hot-reload). A screen with customHtml is written to ./screens/<id>.html, the readable file it is edited in (one built only from nodes stays JSON); with file access, edit that file directly and call validate_project instead of sending the whole spec again. Compounds and recipes go to ./gdt-workspace/. Rejects hardcoded hex/px/ms literals with actionable agentFixHint.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['compound', 'screen', 'recipe'] },
        spec: { type: 'object', description: 'Full CompoundComponentDef, ScreenSpec, or SituationRecipe JSON object' },
        selectScreen: { type: 'boolean', description: 'When kind=screen, append screen.id into gdt.project.json selectedScreens' },
      },
      required: ['kind', 'spec'],
    },
  },
  {
    name: 'validate_project',
    description:
      'Runs the Guardrail Validator (zero hardcoded literals, OKLCH contrast, 4-mode CVD dual-encoding, sensory hierarchy, ergonomics floors, focus graph, overflow policies, token tier direction & names, screen behavior contracts) and reports screens/*.html files that cannot be read.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'audit_token_maturity',
    description:
      'Audits token maturity with explicit criteria: tier reference direction (comp -> sys -> ref), value-named tokens, screens binding raw ref tokens, unused or single-screen custom tokens, behavior-contract coverage, overflow-policy coverage, and color literals in free-form mockups. Returns a grade (mature | developing | immature).',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['json', 'markdown'], description: 'Default: json' },
      },
    },
  },
  {
    name: 'manage_feedback',
    description:
      'Reads open Spatiotemporal Feedback items from ui-feedback.json, submits an AI Agent fix as needs_review (capturing Before/After snapshots for human replay), or reopens items. Only the user resolves items, in the studio.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['prompt', 'list', 'submit_review', 'reopen'] },
        itemId: { type: 'string' },
        summary: { type: 'string' },
        note: { type: 'string' },
        modifiedPaths: { type: 'array', items: { type: 'string' } },
      },
      required: ['action'],
    },
  },
  {
    name: 'export_target_adapter',
    description:
      'Writes resolved token values as reference files in common syntaxes (web-css variables, unreal-cpp value constants, godot GDScript constants, unity USS variables). These are value references, not engine adapters; implementation follows the handoff guide.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', enum: ['web-css', 'unreal-cpp', 'godot-tres', 'unity-uss', 'all'] },
        writeFiles: { type: 'boolean', description: 'Write compiled files into ./design-handoff/exports/' },
      },
      required: ['target'],
    },
  },
  {
    name: 'get_handoff_context',
    description:
      'Generates the progressive-disclosure AGENT_HANDOFF.md briefing and optionally writes the full handoff bundle (engine-neutral implementation guide under guide/ with the assets the screens use, resolved tokens, flow graph, recipes, token value reference files) to ./design-handoff/.',
    inputSchema: {
      type: 'object',
      properties: {
        writeBundle: { type: 'boolean' },
      },
    },
  },
];

function loadMergedRegistry(cwd: string): GdtRegistry {
  return mergeRegistryOverlay(DEFAULT_REGISTRY, loadWorkspaceOverlay(cwd));
}

function loadProject(cwd: string): ProjectCompositionSpec {
  const p = resolve(cwd, 'gdt.project.json');
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8')) as ProjectCompositionSpec;
  return createTasteComposition('GameUIProject');
}

/** Saves the project and brings the token block of every screen file up to date with it. The result is spread into the reply. */
function saveProject(cwd: string, spec: ProjectCompositionSpec): { screenProblems?: string[] } {
  writeFileSync(resolve(cwd, 'gdt.project.json'), JSON.stringify(spec, null, 2) + '\n', 'utf8');
  let screenProblems: string[];
  try {
    screenProblems = refreshScreens(cwd).problems.map((p) => `[${p.severity}] ${p.file}: ${p.message}`);
  } catch (error) {
    // The project is saved even when its tokens cannot be composed; the validation in the reply explains why.
    screenProblems = [`[error] 화면 파일을 갱신하지 못했습니다. ${String(error)}`];
  }
  return screenProblems.length > 0 ? { screenProblems } : {};
}

function loadFeedback(cwd: string, projectName: string): FeedbackDocument {
  const p = resolve(cwd, 'ui-feedback.json');
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8')) as FeedbackDocument;
  return createEmptyFeedbackDoc(projectName);
}

function saveFeedback(cwd: string, doc: FeedbackDocument): void {
  writeFileSync(resolve(cwd, 'ui-feedback.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8');
}

function getAppConfigDir(): string {
  if (process.platform === 'win32' && process.env.APPDATA) {
    return join(process.env.APPDATA, 'GameDesignTokensStudio');
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'GameDesignTokensStudio');
  }
  return join(homedir(), '.config', 'GameDesignTokensStudio');
}

export function resolveMcpWorkspaceDir(argv = process.argv): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--workspace' && argv[i + 1]) {
      return resolve(argv[i + 1]!);
    }
    if (arg.startsWith('--workspace=')) {
      const val = arg.slice('--workspace='.length).trim();
      if (val) return resolve(val);
    }
  }
  if (process.env.GDT_WORKSPACE_DIR) {
    return resolve(process.env.GDT_WORKSPACE_DIR);
  }
  const cwd = process.cwd();
  if (existsSync(resolve(cwd, 'gdt.project.json')) || existsSync(resolve(cwd, 'gdt-workspace'))) {
    return cwd;
  }
  try {
    const pointerPath = join(getAppConfigDir(), 'active-workspace.json');
    if (existsSync(pointerPath)) {
      const parsed = JSON.parse(readFileSync(pointerPath, 'utf8')) as { workspaceDir?: string };
      if (parsed.workspaceDir && existsSync(parsed.workspaceDir)) {
        return resolve(parsed.workspaceDir);
      }
    }
  } catch {
    // Fallback to process.cwd()
  }
  return cwd;
}

function loadDraftSession(cwd: string): ConceptDraftSession {
  const p = resolve(cwd, 'gdt-workspace', 'draft-session.json');
  if (existsSync(p)) {
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as ConceptDraftSession;
      if (parsed && parsed.version === 1) return parsed;
    } catch {
      // Fallback to empty session
    }
  }
  return createEmptyDraftSession();
}

function saveDraftSession(cwd: string, session: ConceptDraftSession): void {
  const dest = resolve(cwd, 'gdt-workspace', 'draft-session.json');
  mkdirSync(dirname(dest), { recursive: true });
  session.updatedAt = new Date().toISOString();
  writeFileSync(dest, JSON.stringify(session, null, 2) + '\n', 'utf8');
}

export function handleMcpRequest(req: JsonRpcRequest, cwd = resolveMcpWorkspaceDir()): JsonRpcResponse | null {
  if (req.id === undefined) return null;

  try {
    const registry = loadMergedRegistry(cwd);

    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: req.id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'game-design-tokens-mcp',
            version: registry.version,
          },
        },
      };
    }

    if (req.method === 'ping') {
      return { jsonrpc: '2.0', id: req.id, result: {} };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id: req.id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (req.method === 'tools/call') {
      const name = String(req.params?.name ?? '');
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      const textReply = (obj: unknown) => ({
        jsonrpc: '2.0' as const,
        id: req.id!,
        result: {
          content: [
            {
              type: 'text',
              text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2),
            },
          ],
        },
      });

      if (name === 'get_draft_session') {
        const session = loadDraftSession(cwd);
        const references = session.references.map((ref) => ({
          ...ref,
          absoluteImagePath: ref.workspacePath ? resolve(cwd, ref.workspacePath) : undefined,
        }));
        return textReply({
          workspaceDir: cwd,
          session: {
            ...session,
            references,
          },
          corePillars: CORE_TOKEN_PILLARS,
          coreTokenPaths: CORE_TOKEN_PATHS,
        });
      }

      if (name === 'submit_concept_drafts') {
        const rawDrafts = Array.isArray(args.drafts) ? (args.drafts as ConceptDraft[]) : [];
        if (rawDrafts.length === 0) {
          return textReply({ saved: false, error: 'drafts array must contain at least one ConceptDraft object.' });
        }
        const session = loadDraftSession(cwd);
        const nextRound = (session.round || 0) + 1;
        const normalizedDrafts: ConceptDraft[] = rawDrafts.map((d, idx) => ({
          ...d,
          id: typeof d.id === 'string' && d.id.trim() ? d.id.trim() : `mcp-r${nextRound}-${idx + 1}`,
          title: typeof d.title === 'string' && d.title.trim() ? d.title.trim() : `시안 ${idx + 1}`,
          branchTag: typeof d.branchTag === 'string' ? d.branchTag : '외부 MCP 시안',
          rationale: typeof d.rationale === 'string' ? d.rationale : '',
          borrowedTraits: Array.isArray(d.borrowedTraits) ? d.borrowedTraits.map(String) : [],
          source: 'mcp-agent',
        }));

        if (typeof args.prompt === 'string') {
          session.prompt = args.prompt;
        }
        session.round = nextRound;
        session.drafts = normalizedDrafts;

        const validIds = new Set(normalizedDrafts.map((d) => d.id));
        const fallbackId = normalizedDrafts[0]!.id;
        const nextSel: DraftPillarSelection = { ...session.pillarSelection };
        for (const p of ['color', 'typography', 'shape', 'surface', 'spacing'] as const) {
          if (!nextSel[p] || !validIds.has(nextSel[p]!)) {
            nextSel[p] = fallbackId;
          }
        }
        session.pillarSelection = nextSel;
        session.pinnedDraftIds = session.pinnedDraftIds.filter((id) => validIds.has(id));
        session.aiStatus = {
          mode: 'mcp-agent',
          pendingRequest: false,
          lastMessage:
            typeof args.message === 'string' && args.message.trim()
              ? args.message.trim()
              : `외부 AI 에이전트(MCP)가 라운드 ${nextRound} 시안 ${normalizedDrafts.length}종을 반영했습니다.`,
        };

        saveDraftSession(cwd, session);
        return textReply({
          saved: true,
          round: session.round,
          draftCount: normalizedDrafts.length,
          draftIds: normalizedDrafts.map((d) => d.id),
          savedTo: resolve(cwd, 'gdt-workspace', 'draft-session.json'),
        });
      }

      if (name === 'materialize_draft_tokens') {
        const session = loadDraftSession(cwd);
        const baseProject = loadProject(cwd);
        const selectionOverride =
          args.pillarSelection && typeof args.pillarSelection === 'object'
            ? (args.pillarSelection as DraftPillarSelection)
            : session.pillarSelection;

        let nextProject: ProjectCompositionSpec;
        if (args.pillars && typeof args.pillars === 'object') {
          const { authoredDesign, ...rest } = baseProject;
          nextProject = {
            ...rest,
            taste: pillarsToDesignTaste(args.pillars as DraftPillars, baseProject.taste),
            vibeMacros: { ...DEFAULT_VIBE_MACROS },
            tokenOverrides: {},
          };
        } else {
          const mixed = resolveMixedDraftPillars(session.drafts, selectionOverride);
          if (!mixed) {
            return textReply({
              saved: false,
              error: 'No drafts found in draft-session.json and no pillars object was provided.',
            });
          }
          nextProject = materializeDraftSelectionToProject(baseProject, session.drafts, selectionOverride);
        }

        nextProject = keepScreenTokens(registry, baseProject, nextProject);
        if (args.tokenOverrides && typeof args.tokenOverrides === 'object') {
          for (const [path, value] of Object.entries(args.tokenOverrides)) setTokenOverride(nextProject, path, value);
        }

        const refresh = saveProject(cwd, nextProject);

        session.pillarSelection = selectionOverride;
        session.aiStatus = {
          mode: 'mcp-agent',
          pendingRequest: false,
          lastMessage:
            typeof args.summary === 'string' && args.summary.trim()
              ? args.summary.trim()
              : '외부 AI 에이전트(MCP)가 5대 핵심 필라 디자인 토큰으로 구체화를 완료했습니다.',
        };
        saveDraftSession(cwd, session);

        const ds = composeDesignSystem(registry, nextProject);
        const report = validateProject(registry, nextProject);
        if (args.writeBundle !== false) {
          const fb = loadFeedback(cwd, nextProject.projectName);
          writeHandoffFiles(cwd, resolve(cwd, 'design-handoff'), registry, nextProject, fb);
        }

        return textReply({
          saved: true,
          ...refresh,
          projectName: nextProject.projectName,
          valid: report.valid,
          errorCount: report.errorCount,
          warningCount: report.warningCount,
          tokenCount: Object.keys(ds.tokens).length,
          issues: report.issues,
        });
      }

      if (name === 'tweak_vibe_macros') {
        const spec = loadProject(cwd);
        spec.vibeMacros = { ...spec.vibeMacros, ...(args.vibeMacros as Partial<VibeMacros>) };
        const refresh = saveProject(cwd, spec);
        return textReply({ saved: true, ...refresh, vibeMacros: spec.vibeMacros });
      }

      if (name === 'set_token_override') {
        const spec = loadProject(cwd);
        const tokenPath = String(args.tokenPath ?? '');
        spec.tokenOverrides = spec.tokenOverrides ?? {};
        let kept = false;
        if (args.reset) {
          // Only this project defines such a token, so it has no default to go back to
          kept = resetTokenOverrides(registry, spec, tokenPath).length === 0 && tokenPath in spec.tokenOverrides;
        } else if (args.value !== undefined) {
          setTokenOverride(spec, tokenPath, args.value);
        }
        const refresh = saveProject(cwd, spec);
        const report = validateProject(registry, spec);
        return textReply({
          saved: true,
          ...refresh,
          tokenPath,
          ...(kept ? { kept } : {}),
          valid: report.valid,
          errorCount: report.errorCount,
          issues: report.issues,
        });
      }

      if (name === 'get_recipe') {
        const rid = typeof args.recipeId === 'string' ? args.recipeId : '';
        if (rid && registry.recipes[rid]) {
          return textReply(registry.recipes[rid]);
        }
        return textReply(
          Object.values(registry.recipes).map((r) => ({
            id: r.id,
            domain: r.domain,
            intensity: r.intensity,
            name: r.name,
            description: r.description,
          }))
        );
      }

      if (name === 'scaffold_screens') {
        const spec = loadProject(cwd);
        if (Array.isArray(args.selectedScreens)) {
          setScreenPlan(spec, registry, args.selectedScreens as string[]);
          saveProject(cwd, spec);
        }
        const plannedScreens = getProjectPlannedScreens(spec, registry);
        const pendingScreens = getPendingScreens(spec, registry);
        const flow = buildScreenFlowGraph(registry, spec.selectedScreens);
        const sid = typeof args.screenId === 'string' ? args.screenId : '';
        const payload: Record<string, unknown> = {
          plannedScreens,
          pendingScreens,
          readyScreenIds: flow.screens,
          flowGraph: flow,
        };
        if (sid && registry.screens[sid]) {
          payload.screen = resolveScreenState(registry, sid);
        }
        if (args.includeCatalog) {
          payload.catalog = GAME_UI_SCREEN_CATALOG;
        }
        return textReply(payload);
      }

      if (name === 'upsert_custom_artifact') {
        const kind = String(args.kind ?? '');
        const artifact = (args.spec ?? args.artifact) as Record<string, unknown> | undefined;
        if (!artifact || typeof artifact.id !== 'string') {
          return textReply({ saved: false, error: 'spec.id is required' });
        }
        const projectSpec = loadProject(cwd);

        if (kind === 'compound') {
          const compound = artifact as unknown as CompoundComponentDef;
          const report = validateCustomCompound(registry, projectSpec, compound);
          if (!report.valid) return textReply({ saved: false, report });
          const dest = resolve(cwd, 'gdt-workspace/compounds', `${compound.id}.json`);
          mkdirSync(dirname(dest), { recursive: true });
          writeFileSync(dest, JSON.stringify(compound, null, 2) + '\n', 'utf8');
          return textReply({ saved: true, kind, id: compound.id, savedTo: dest, report });
        }

        if (kind === 'screen') {
          const screen = artifact as unknown as ScreenSpec;
          const report = validateCustomScreen(registry, projectSpec, screen);
          if (!report.valid) return textReply({ saved: false, report });
          if (!existsSync(resolve(cwd, 'gdt.project.json'))) saveProject(cwd, projectSpec);
          const { path: dest } = saveScreen(cwd, screen);
          const planned = getProjectPlannedScreens(projectSpec, registry);
          const existing = planned.find((p) => p.id === screen.id);
          if (args.selectScreen || existing) {
            const nextPlanned = existing
              ? planned
              : [
                  ...planned,
                  {
                    id: screen.id,
                    name: screen.name,
                    catalogId: 'custom',
                    category: normalizeScreenCategory(screen.category),
                    layer: screen.layer,
                  },
                ];
            syncProjectPlannedScreens(projectSpec, nextPlanned);
            saveProject(cwd, projectSpec);
          }
          return textReply({ saved: true, kind, id: screen.id, savedTo: dest, report });
        }

        if (kind === 'recipe') {
          const recipe = artifact as unknown as SituationRecipe;
          const report = validateCustomRecipe(registry, projectSpec, recipe);
          if (!report.valid) return textReply({ saved: false, report });
          const dest = resolve(cwd, 'gdt-workspace/recipes', `${recipe.id}.json`);
          mkdirSync(dirname(dest), { recursive: true });
          writeFileSync(dest, JSON.stringify(recipe, null, 2) + '\n', 'utf8');
          return textReply({ saved: true, kind, id: recipe.id, savedTo: dest, report });
        }

        return textReply({ saved: false, error: `Unsupported kind '${kind}'` });
      }

      if (name === 'validate_project') {
        const spec = loadProject(cwd);
        return textReply(
          withRawValueWarnings(
            withScreenProblems(validateProject(registry, spec), readScreens(cwd).problems),
            registry,
            spec
          )
        );
      }

      if (name === 'audit_token_maturity') {
        const spec = loadProject(cwd);
        const report = auditTokenMaturity(registry, spec);
        return textReply(args.format === 'markdown' ? formatMaturityReport(report) : report);
      }

      if (name === 'manage_feedback') {
        const spec = loadProject(cwd);
        const doc = loadFeedback(cwd, spec.projectName);
        const action = String(args.action ?? 'prompt');
        if (action === 'list') return textReply(doc);
        if (action === 'prompt') return textReply(formatFeedbackForAgent(doc, 'open'));
        if (action === 'submit_review') {
          const ds = composeDesignSystem(registry, spec);
          const item = submitAgentFeedbackReview(
            doc,
            String(args.itemId ?? ''),
            ds,
            String(args.summary ?? 'Updated tokens via MCP'),
            Array.isArray(args.modifiedPaths) ? (args.modifiedPaths as string[]) : []
          );
          saveFeedback(cwd, doc);
          return textReply(item);
        }
        if (action === 'reopen') {
          const item = setFeedbackStatus(
            doc,
            String(args.itemId ?? ''),
            'open',
            typeof args.note === 'string' ? args.note : '추가 수정 요청'
          );
          saveFeedback(cwd, doc);
          return textReply(item);
        }
      }

      if (name === 'export_target_adapter') {
        const spec = loadProject(cwd);
        const target = (typeof args.target === 'string' ? args.target : 'all') as ExportTargetId | 'all';
        const files = exportTargetTokens(registry, spec, target);
        if (args.writeFiles) {
          const outDir = resolve(cwd, 'design-handoff');
          for (const f of files) {
            const dest = resolve(outDir, f.relativePath);
            mkdirSync(dirname(dest), { recursive: true });
            writeFileSync(dest, f.content, 'utf8');
          }
        }
        return textReply({ target, count: files.length, files });
      }

      if (name === 'get_handoff_context') {
        const spec = loadProject(cwd);
        const fb = loadFeedback(cwd, spec.projectName);
        if (args.writeBundle) {
          writeHandoffFiles(cwd, resolve(cwd, 'design-handoff'), registry, spec, fb);
        }
        return textReply(generateCompactAgentContext(registry, spec, fb));
      }

      return {
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32601, message: `Unknown tool '${name}'` },
      };
    }

    return {
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

const isDirectEntry =
  process.argv[1] &&
  (process.argv[1].endsWith('server.js') ||
    process.argv[1].endsWith('server.ts'));

if (isDirectEntry) {
  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('Content-Length:')) continue;
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = handleMcpRequest(req, resolveMcpWorkspaceDir());
        if (resp) {
          process.stdout.write(JSON.stringify(resp) + '\n');
        }
      } catch {
        // Ignore partial header lines
      }
    }
  });
}
