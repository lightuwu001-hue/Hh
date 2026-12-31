/**
 * @gdt/cli — Headless Agent-First & Developer CLI Engine (100% Usable Without GUI)
 * The page, the drafts-to-screens flow and file commands are added by scripts/portable/cli.mjs.
 * Supports: list, tweak, set-token, screen, add-compound, add-screen, add-recipe,
 *           scaffold, validate, audit, feedback, context, export, handoff
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import {
  DEFAULT_REGISTRY,
  GAME_UI_SCREEN_CATALOG,
  auditTokenMaturity,
  formatMaturityReport,
  buildScreenFlowGraph,
  composeDesignSystem,
  createEmptyFeedbackDoc,
  createTasteComposition,
  formatFeedbackForAgent,
  getPendingScreens,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
  normalizeScreenCategory,
  resetTokenOverrides,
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
import type {
  CompoundComponentDef,
  FeedbackDocument,
  GdtRegistry,
  ProjectCompositionSpec,
  ScreenSpec,
  SituationRecipe,
  TokenValue,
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
import { describeScreenProblem, openScreenFile } from './screen-command.js';

export { loadWorkspaceOverlay };

export interface CliRunOptions {
  cwd?: string;
  stdout?: (msg: string) => void;
  stderr?: (msg: string) => void;
}

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx > -1) {
        flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else {
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          flags[arg.slice(2)] = next;
          i++;
        } else {
          flags[arg.slice(2)] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

export function loadMergedRegistry(cwd: string): GdtRegistry {
  return mergeRegistryOverlay(DEFAULT_REGISTRY, loadWorkspaceOverlay(cwd));
}

export function saveWorkspaceCustomArtifact(
  cwd: string,
  kind: 'compounds' | 'recipes',
  id: string,
  payload: unknown
): string {
  const dir = resolve(cwd, 'gdt-workspace', kind);
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return file;
}

export function loadOrCreateProject(cwd: string): ProjectCompositionSpec {
  const file = resolve(cwd, 'gdt.project.json');
  if (existsSync(file)) {
    return JSON.parse(readFileSync(file, 'utf8')) as ProjectCompositionSpec;
  }
  return createTasteComposition('GameUIProject');
}

/** Saves the project and brings the token block of every screen file up to date with it. */
export function saveProject(
  cwd: string,
  spec: ProjectCompositionSpec,
  onProblem: (message: string) => void = () => {}
): string {
  const file = resolve(cwd, 'gdt.project.json');
  writeFileSync(file, JSON.stringify(spec, null, 2) + '\n', 'utf8');
  try {
    for (const problem of refreshScreens(cwd).problems) {
      onProblem(`[gdt] [${problem.severity.toUpperCase()}] ${describeScreenProblem(problem)}`);
    }
  } catch (error) {
    // The project is saved even when its tokens cannot be composed; the caller's validation explains why.
    onProblem(`[gdt] [ERROR] 화면 파일을 갱신하지 못했습니다. ${String(error)}`);
  }
  return file;
}

export function loadOrCreateFeedback(cwd: string, projectName: string): FeedbackDocument {
  const file = resolve(cwd, 'ui-feedback.json');
  if (existsSync(file)) {
    return JSON.parse(readFileSync(file, 'utf8')) as FeedbackDocument;
  }
  return createEmptyFeedbackDoc(projectName);
}

export function saveFeedback(cwd: string, doc: FeedbackDocument): string {
  const file = resolve(cwd, 'ui-feedback.json');
  writeFileSync(file, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  return file;
}

export async function runCli(argv: string[], opts: CliRunOptions = {}): Promise<number> {
  const out = opts.stdout ?? ((m: string) => console.log(m));
  const err = opts.stderr ?? ((m: string) => console.error(m));

  const { positional, flags } = parseFlags(argv);
  if (flags.workspace !== undefined && (typeof flags.workspace !== 'string' || !flags.workspace.trim())) {
    throw new Error('--workspace requires a folder');
  }
  const cwd = resolve(opts.cwd ?? process.cwd(), (flags.workspace as string) || (opts.cwd ? '.' : process.env.GDT_WORKSPACE_DIR || '.'));
  const cmd = positional[0] ?? 'help';
  const asJson = Boolean(flags.json);
  const registry = loadMergedRegistry(cwd);

  if (cmd === 'help' || flags.help) {
    out(`Game Design Tokens CLI (gdt) — Agent-First & Dual-Surface Game UI Toolkit

Usage: gdt [--workspace <directory>] <command>
  gdt list [recipes|screens|screen-catalog|compounds|sounds|tokens] [--json]
  gdt tweak [--sharpness <0..1>] [--ornament <0..1>] [--weight <0..1>] [--juice <0..1>] [--warmth <0..1>]
  gdt set-token <tokenPath> '<jsonOrPrimitiveValue>' | gdt set-token --reset <tokenPath>
  gdt screen <id> [--json]               Edit screens/<id>.html directly. Starts the file of a planned screen, checks an existing one
  gdt add-compound <jsonFile> [--json]
  gdt add-screen <jsonFile> [--select] [--json]   Import a ScreenSpec JSON (customHtml becomes screens/<id>.html)
  gdt add-recipe <jsonFile> [--json]     Take times from clipToken/durationToken, fill usage & reducedFallback
  gdt scaffold [--screens <id1,id2,...>] [--json]
  gdt validate [--registry] [--json]
  gdt audit [--json]                     Token maturity audit (tiers, names, usage, behavior & overflow coverage)
  gdt feedback [list|prompt|review|resolve|reopen] [--id <fbId>] [--summary "<fix note>"] [--note "<reopen reason>"] [--json]
  gdt context
  gdt export [--target web-css|unreal-cpp|godot-tres|unity-uss|all] [--out <dir>] [--json]   Token value reference files (not engine adapters)
  gdt handoff [--out <dir>] [--copy-assets] [--json]     Handoff pack with the engine-neutral implementation guide (guide/)`);
    return 0;
  }

  if (cmd === 'list') {
    const kind = positional[1] ?? 'recipes';
    const spec = loadOrCreateProject(cwd);
    const ds = kind === 'tokens' ? composeDesignSystem(registry, spec) : null;
    const map: Record<string, unknown> = {
      recipes: Object.values(registry.recipes).map((r) => ({
        id: r.id,
        domain: r.domain,
        intensity: r.intensity,
        name: r.name,
        trackCount: r.tracks.length,
      })),
      screens: (() => {
        const planned = getProjectPlannedScreens(spec, registry);
        const rows = planned.map((p) => {
          const authored = registry.screens[p.id];
          return {
            id: p.id,
            status: authored ? 'ready' : 'pending',
            catalogId: p.catalogId,
            category: p.category,
            layer: p.layer,
            name: `${p.name} [${authored ? 'ready' : 'pending'}]`,
            notes: p.notes ?? '',
            acts: authored ? authored.acts.map((a) => a.id) : [],
          };
        });
        return flags.pending ? rows.filter((r) => r.status === 'pending') : rows;
      })(),
      'screen-catalog': GAME_UI_SCREEN_CATALOG.map((c) => ({
        id: c.id,
        category: c.category,
        layer: c.defaultLayer,
        name: `${c.name} (${c.nameEn})`,
        summary: c.summary,
      })),
      compounds: Object.values(registry.compounds).map((c) => ({
        id: c.id,
        exposedProps: c.exposedProps,
        name: c.name,
      })),
      sounds: Object.values(registry.soundEvents).map((s) => ({
        id: s.id,
        tier: s.tier,
        channel: s.channel,
        name: s.name,
      })),
      tokens: ds
        ? Object.entries(ds.tokens).map(([path, entry]) => ({
            id: path,
            type: entry.type,
            name: ds.compiledColors[path]
              ? `${ds.compiledColors[path].hex} (OKLCH L=${ds.compiledColors[path].oklch.l.toFixed(2)})`
              : JSON.stringify(entry.resolvedValue),
          }))
        : [],
    };

    if (!Object.hasOwn(map, kind)) {
      err(`list에 없는 종류입니다: ${kind} (가능: ${Object.keys(map).join(', ')})`);
      return 1;
    }
    const items = map[kind] as Array<Record<string, unknown>>;
    if (asJson) {
      out(JSON.stringify({ kind, count: items.length, items }, null, 2));
    } else {
      out(`[gdt] ${kind.toUpperCase()} (${items.length}):`);
      for (const item of items) {
        out(`  - ${String(item.id).padEnd(28)} | ${String(item.name ?? '')}`);
      }
    }
    return 0;
  }

  if (cmd === 'tweak') {
    const spec = loadOrCreateProject(cwd);
    const macroMap: Array<[string, keyof ProjectCompositionSpec['vibeMacros']]> = [
      ['sharpness', 'sharpness'],
      ['ornament', 'ornamentDensity'],
      ['weight', 'motionWeight'],
      ['juice', 'juiceIntensity'],
      ['warmth', 'audioWarmth'],
    ];
    const known = new Set(['json', 'workspace', ...macroMap.map(([flagName]) => flagName)]);
    const unknown = Object.keys(flags).filter((name) => !known.has(name));
    if (unknown.length > 0) {
      err(`tweak에 없는 옵션입니다: ${unknown.map((name) => `--${name}`).join(', ')}`);
      return 1;
    }
    for (const [flagName, key] of macroMap) {
      if (flags[flagName] !== undefined) {
        spec.vibeMacros[key] = Math.max(0, Math.min(1, Number(flags[flagName])));
      }
    }
    const path = saveProject(cwd, spec, err);
    if (asJson) out(JSON.stringify({ savedTo: path, vibeMacros: spec.vibeMacros }, null, 2));
    else out(`[gdt] Updated Vibe Macros -> ${path}`);
    return 0;
  }

  if (cmd === 'set-token') {
    const spec = loadOrCreateProject(cwd);
    spec.tokenOverrides = spec.tokenOverrides ?? {};

    if (flags.reset) {
      const targetPath = typeof flags.reset === 'string' ? flags.reset : positional[1];
      if (!targetPath) {
        err('Missing token path for --reset');
        return 1;
      }
      const kept = resetTokenOverrides(registry, spec, targetPath).length === 0 && targetPath in spec.tokenOverrides;
      const saved = saveProject(cwd, spec, err);
      if (asJson) out(JSON.stringify({ reset: targetPath, ...(kept ? { kept } : {}), savedTo: saved }, null, 2));
      else if (kept) out(`[gdt] Kept '${targetPath}': only this project defines it, so it has no default to go back to`);
      else out(`[gdt] Reset token override '${targetPath}' -> ${saved}`);
      return 0;
    }

    const tokenPath = positional[1];
    const rawVal = positional[2];
    if (!tokenPath || rawVal === undefined) {
      err(`Usage: gdt set-token <tokenPath> '<jsonValue>'`);
      return 1;
    }

    let parsedVal: TokenValue;
    try {
      parsedVal = JSON.parse(rawVal) as TokenValue;
    } catch {
      const asNum = Number(rawVal);
      parsedVal = (Number.isFinite(asNum) ? asNum : rawVal) as TokenValue;
    }

    setTokenOverride(spec, tokenPath, parsedVal);
    const report = validateProject(registry, spec);
    const saved = saveProject(cwd, spec, err);
    if (asJson) {
      out(JSON.stringify({ tokenPath, value: parsedVal, valid: report.valid, report, savedTo: saved }, null, 2));
    } else {
      out(`[gdt] Overrode '${tokenPath}' -> ${saved} (Valid: ${report.valid ? 'PASS' : 'FAIL'})`);
      for (const iss of report.issues) {
        out(`  [${iss.severity.toUpperCase()}] (${iss.rule}) ${iss.path}: ${iss.message}`);
      }
    }
    return report.valid ? 0 : 1;
  }

  if (cmd === 'screen') {
    const id = positional[1];
    if (!id) {
      err('Usage: gdt screen <id>');
      return 1;
    }
    const result = openScreenFile(cwd, registry, loadOrCreateProject(cwd), id);
    const valid = !result.unreadable && Boolean(result.report?.valid);
    if (asJson) {
      out(JSON.stringify({ ...result, valid }, null, 2));
    } else {
      out(`[gdt] ${result.created ? 'Created' : 'Screen file'} ${result.path} (Valid: ${valid ? 'PASS' : 'FAIL'})`);
      if (result.unreadable) out(`  [ERROR] ${result.unreadable}`);
      for (const iss of result.report?.issues ?? []) {
        out(`  [${iss.severity.toUpperCase()}] (${iss.rule}) ${iss.path}: ${iss.message}`);
        out(`    -> Hint: ${iss.agentFixHint}`);
      }
    }
    return valid ? 0 : 1;
  }

  if (cmd === 'add-compound' || cmd === 'add-screen' || cmd === 'add-recipe') {
    const fileArg = positional[1];
    if (!fileArg) {
      err(`Missing JSON file path for '${cmd}'`);
      return 1;
    }
    const absFile = resolve(cwd, fileArg);
    if (!existsSync(absFile)) {
      err(`File not found: ${absFile}`);
      return 1;
    }
    const parsed = JSON.parse(readFileSync(absFile, 'utf8')) as Record<string, unknown>;
    const spec = loadOrCreateProject(cwd);

    if (cmd === 'add-compound') {
      const compound = parsed as unknown as CompoundComponentDef;
      const report = validateCustomCompound(registry, spec, compound);
      if (!report.valid) {
        if (asJson) out(JSON.stringify({ saved: false, report }, null, 2));
        else {
          err(`[gdt] Rejected custom compound '${compound.id}' (${report.errorCount} guardrail errors):`);
          for (const iss of report.issues) err(`  • (${iss.rule}) ${iss.path}: ${iss.message}\n    Hint: ${iss.agentFixHint}`);
        }
        return 1;
      }
      const saved = saveWorkspaceCustomArtifact(cwd, 'compounds', compound.id, compound);
      if (asJson) out(JSON.stringify({ saved: true, savedTo: saved, report }, null, 2));
      else out(`[gdt] Registered custom compound '${compound.id}' -> ${saved}`);
      return 0;
    }

    if (cmd === 'add-screen') {
      const screen = parsed as unknown as ScreenSpec;
      const report = validateCustomScreen(registry, spec, screen);
      if (!report.valid) {
        if (asJson) out(JSON.stringify({ saved: false, report }, null, 2));
        else {
          err(`[gdt] Rejected custom screen '${screen.id}' (${report.errorCount} guardrail errors):`);
          for (const iss of report.issues) err(`  • (${iss.rule}) ${iss.path}: ${iss.message}\n    Hint: ${iss.agentFixHint}`);
        }
        return 1;
      }
      if (!existsSync(resolve(cwd, 'gdt.project.json'))) saveProject(cwd, spec);
      const saved = saveScreen(cwd, screen).path;
      const planned = getProjectPlannedScreens(spec, registry);
      const existing = planned.find((p) => p.id === screen.id);
      if (flags.select || existing) {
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
        syncProjectPlannedScreens(spec, nextPlanned);
        saveProject(cwd, spec, err);
      }
      if (asJson) out(JSON.stringify({ saved: true, savedTo: saved, report }, null, 2));
      else out(`[gdt] Registered custom screen '${screen.id}' -> ${saved}`);
      return 0;
    }

    const recipe = parsed as unknown as SituationRecipe;
    const report = validateCustomRecipe(registry, spec, recipe);
    if (!report.valid) {
      if (asJson) out(JSON.stringify({ saved: false, report }, null, 2));
      else {
        err(`[gdt] Rejected custom recipe '${recipe.id}' (${report.errorCount} guardrail errors):`);
        for (const iss of report.issues) err(`  • (${iss.rule}) ${iss.path}: ${iss.message}\n    Hint: ${iss.agentFixHint}`);
      }
      return 1;
    }
    const saved = saveWorkspaceCustomArtifact(cwd, 'recipes', recipe.id, recipe);
    if (asJson) out(JSON.stringify({ saved: true, savedTo: saved, report }, null, 2));
    else out(`[gdt] Registered custom recipe '${recipe.id}' -> ${saved}`);
    return 0;
  }

  if (cmd === 'scaffold') {
    const spec = loadOrCreateProject(cwd);
    if (typeof flags.screens === 'string') {
      setScreenPlan(spec, registry, flags.screens.split(','));
      saveProject(cwd, spec, err);
    }
    const plannedScreens = getProjectPlannedScreens(spec, registry);
    const pendingScreens = getPendingScreens(spec, registry);
    const flow = buildScreenFlowGraph(registry, spec.selectedScreens);
    if (asJson) {
      out(JSON.stringify({ plannedScreens, pendingScreens, flowGraph: flow }, null, 2));
    } else {
      out(`[gdt] Screens — Planned: ${plannedScreens.length}, Ready: ${flow.screens.length}, Pending: ${pendingScreens.length}`);
      if (pendingScreens.length > 0) {
        out(`  Pending (awaiting AI mockup authoring):`);
        for (const p of pendingScreens) {
          out(`    - ${p.id} | ${p.name} (${p.category}, ${p.layer})${p.notes ? ` — ${p.notes}` : ''}`);
        }
      }
      for (const e of flow.edges) {
        out(`  ${e.fromScreenId} --[${e.triggerLabel}]--> ${e.toScreenId} (${e.transitionRecipeId})`);
      }
    }
    return 0;
  }

  if (cmd === 'validate') {
    if (flags.registry) {
      const report = validateProject(DEFAULT_REGISTRY, createTasteComposition('RegistryCheck'));
      if (asJson) {
        out(JSON.stringify({ valid: report.valid, report }, null, 2));
      } else {
        out(
          `[gdt] Registry ${report.valid ? 'PASSED' : 'FAILED'} — ${report.errorCount} errors, ${report.warningCount} warnings (${report.stats.tokenCount} tokens)`
        );
        for (const iss of report.issues) {
          out(`  [${iss.severity.toUpperCase()}] (${iss.rule}) ${iss.path}: ${iss.message}`);
        }
      }
      return report.valid ? 0 : 1;
    }

    const spec = loadOrCreateProject(cwd);
    const report = withRawValueWarnings(
      withScreenProblems(validateProject(registry, spec), readScreens(cwd).problems),
      registry,
      spec
    );
    if (asJson) {
      out(JSON.stringify(report, null, 2));
    } else {
      out(
        `[gdt] Validation ${report.valid ? 'PASSED' : 'FAILED'} — ${report.errorCount} errors, ${report.warningCount} warnings (${report.stats.tokenCount} tokens)`
      );
      for (const iss of report.issues) {
        out(`  [${iss.severity.toUpperCase()}] (${iss.rule}) ${iss.path}: ${iss.message}`);
        out(`    -> Hint: ${iss.agentFixHint}`);
      }
    }
    return report.valid ? 0 : 1;
  }

  if (cmd === 'audit') {
    const spec = loadOrCreateProject(cwd);
    const report = auditTokenMaturity(registry, spec);
    out(asJson ? JSON.stringify(report, null, 2) : formatMaturityReport(report));
    return 0;
  }

  if (cmd === 'feedback') {
    const sub = positional[1] ?? 'prompt';
    const spec = loadOrCreateProject(cwd);
    const doc = loadOrCreateFeedback(cwd, spec.projectName);

    if (sub === 'list') {
      out(JSON.stringify(doc, null, 2));
      return 0;
    }
    if (sub === 'prompt') {
      out(formatFeedbackForAgent(doc, 'open'));
      return 0;
    }
    if (sub === 'review') {
      const id = String(flags.id ?? positional[2] ?? '');
      if (!id) {
        err('Missing --id <feedbackItemId>');
        return 1;
      }
      const summary = String(flags.summary ?? 'Applied token/recipe adjustment via CLI');
      const ds = composeDesignSystem(registry, spec);
      const item = submitAgentFeedbackReview(doc, id, ds, summary);
      saveFeedback(cwd, doc);
      out(`[gdt] Marked feedback '${item.id}' as needs_review (Before/After snapshot captured).`);
      return 0;
    }
    if (sub === 'resolve') {
      const id = String(flags.id ?? positional[2] ?? '');
      if (!id) {
        err('Missing --id <feedbackItemId>');
        return 1;
      }
      const item = setFeedbackStatus(doc, id, 'resolved');
      saveFeedback(cwd, doc);
      out(`[gdt] Resolved feedback '${item.id}'.`);
      return 0;
    }
    if (sub === 'reopen') {
      const id = String(flags.id ?? positional[2] ?? '');
      if (!id) {
        err('Missing --id <feedbackItemId>');
        return 1;
      }
      const note = typeof flags.note === 'string' ? flags.note : '추가 보정 요청';
      const item = setFeedbackStatus(doc, id, 'open', note);
      saveFeedback(cwd, doc);
      out(`[gdt] Re-opened feedback '${item.id}' with note: ${note}`);
      return 0;
    }
  }

  if (cmd === 'context') {
    const spec = loadOrCreateProject(cwd);
    const fb = loadOrCreateFeedback(cwd, spec.projectName);
    out(generateCompactAgentContext(registry, spec, fb));
    return 0;
  }

  if (cmd === 'export') {
    const spec = loadOrCreateProject(cwd);
    const target = (typeof flags.target === 'string' ? flags.target : 'all') as ExportTargetId | 'all';
    const hasCustomOut = typeof flags.out === 'string';
    const outDir = resolve(cwd, hasCustomOut ? (flags.out as string) : 'design-handoff');
    const files = exportTargetTokens(registry, spec, target);
    const written: string[] = [];
    for (const f of files) {
      const subPath = hasCustomOut ? basename(f.relativePath) : f.relativePath;
      const dest = resolve(outDir, subPath);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, f.content, 'utf8');
      written.push(subPath);
    }
    if (asJson) {
      out(JSON.stringify({ target, outDir, files: written }, null, 2));
    } else {
      out(`[gdt] Exported ${files.length} token value reference file(s) -> ${outDir}`);
      for (const f of files) out(`  • [${f.target}] ${hasCustomOut ? basename(f.relativePath) : f.relativePath}`);
    }
    return 0;
  }

  if (cmd === 'handoff') {
    const spec = loadOrCreateProject(cwd);
    const fb = loadOrCreateFeedback(cwd, spec.projectName);
    const outDir = resolve(cwd, typeof flags.out === 'string' ? flags.out : 'design-handoff');
    const { bundle, files } = writeHandoffFiles(cwd, outDir, registry, spec, fb, {
      copyAssets: Boolean(flags['copy-assets']),
    });
    if (asJson) {
      out(JSON.stringify({ outDir, manifest: bundle.manifest, files }, null, 2));
    } else {
      out(`[gdt] Exported Handoff Pack with implementation guide (${files.length} files) -> ${outDir}`);
      for (const name of files) out(`  • ${name}`);
    }
    return 0;
  }

  err(`Unknown command '${cmd}'. Run 'gdt help' for usage.`);
  return 1;
}
