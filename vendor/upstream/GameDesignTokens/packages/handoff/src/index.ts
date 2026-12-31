/**
 * @gdt/handoff — Mockup Handoff Pack: engine-neutral Implementation Guide, Progressive-Disclosure
 * Agent Context, and token value reference files. GDT does not ship engine adapters.
 * Works isomorphically in Browser Studio AND Node CLI / MCP Server.
 */

import {
  auditTokenMaturity,
  buildScreenFlowGraph,
  composeDesignSystem,
  createEmptyFeedbackDoc,
  formatFeedbackForAgent,
  getPendingScreens,
  getProjectPlannedScreens,
  resolveScreenState,
  validateProject,
} from '@gdt/core';
import type {
  FeedbackDocument,
  GdtRegistry,
  ProjectCompositionSpec,
  ScreenNode,
} from '@gdt/schema';
import { exportTargetTokens } from './exporters.js';
import { generateImplementationGuide, type GuideAssets } from './guide.js';
import { summarizeRecipeTiming, type RecipeTimingSummary } from './guide-motion.js';

export * from './exporters.js';
export * from './guide.js';
export * from './guide-assets.js';

export interface HandoffBundle {
  manifest: {
    generator: string;
    version: string;
    generatedAt: string;
    projectName: string;
    valid: boolean;
    errorCount: number;
    warningCount: number;
    screenCount: number;
    recipeCount: number;
    maturityGrade: 'mature' | 'developing' | 'immature';
  };
  files: Record<string, string>;
}

function collectFocusableChecklist(node: ScreenNode, out: Array<{ id: string; kind: string; order: number; action: string }> = []) {
  if (node.interaction?.focusable) {
    const trig = node.interaction.triggerAction;
    const actionDesc =
      trig?.type === 'navigateScreen'
        ? `Navigate -> ${trig.targetScreenId} (${trig.transitionRecipeId ?? 'shutter'})`
        : trig?.type === 'playRecipe'
          ? `Play Recipe -> ${trig.recipeId}`
          : node.interaction.confirmRecipeId
            ? `Hold Confirm -> ${node.interaction.confirmRecipeId}`
            : `Press -> ${node.interaction.pressRecipeId ?? 'ui.pressConfirm'}`;
    out.push({
      id: node.id,
      kind: node.kind,
      order: node.interaction.focusOrder ?? 99,
      action: actionDesc,
    });
  }
  node.children?.forEach((c) => collectFocusableChecklist(c, out));
  return out.sort((a, b) => a.order - b.order);
}

function collectReferencedRecipes(registry: GdtRegistry, spec: ProjectCompositionSpec): string[] {
  const ids = new Set<string>(['ui.focusHover', 'ui.pressConfirm', 'flow.transition.shutter']);

  const walk = (n: ScreenNode) => {
    if (n.interaction?.hoverRecipeId) ids.add(n.interaction.hoverRecipeId);
    if (n.interaction?.pressRecipeId) ids.add(n.interaction.pressRecipeId);
    if (n.interaction?.confirmRecipeId) ids.add(n.interaction.confirmRecipeId);
    if (n.interaction?.rejectRecipeId) ids.add(n.interaction.rejectRecipeId);
    if (n.interaction?.triggerAction?.type === 'playRecipe') {
      ids.add(n.interaction.triggerAction.recipeId);
    }
    if (n.interaction?.triggerAction?.type === 'navigateScreen' && n.interaction.triggerAction.transitionRecipeId) {
      ids.add(n.interaction.triggerAction.transitionRecipeId);
    }
    n.children?.forEach(walk);
  };

  for (const scrId of spec.selectedScreens) {
    const scr = registry.screens[scrId];
    if (!scr) continue;
    walk(scr.root);
    for (const act of scr.acts) {
      act.recipes?.forEach((r) => ids.add(r.recipeId));
    }
    for (const rule of scr.behavior?.rules ?? []) if (rule.feedback?.recipeId) ids.add(rule.feedback.recipeId);
  }
  return [...ids].filter((id) => Boolean(registry.recipes[id]));
}

/** Generates a concise, token-budget-friendly (~1.5K tokens) Markdown context for AI Coding Agents */
export function generateCompactAgentContext(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  feedbackDoc?: FeedbackDocument
): string {
  const ds = composeDesignSystem(registry, spec);
  const report = validateProject(registry, spec);
  const flow = buildScreenFlowGraph(registry, spec.selectedScreens);

  const lines: string[] = [
    `# Game Design Tokens — Agent Implementation Briefing: ${spec.projectName}`,
    '',
    `## 1. Aesthetic & Ergonomic Identity`,
    ...(spec.taste ? [`- **Taste Settings**: \`${JSON.stringify(spec.taste)}\``] : []),
    `- **5 Vibe Macros**: Sharpness=${spec.vibeMacros.sharpness.toFixed(2)}, Ornament=${spec.vibeMacros.ornamentDensity.toFixed(2)}, Weight=${spec.vibeMacros.motionWeight.toFixed(2)}, Juice=${spec.vibeMacros.juiceIntensity.toFixed(2)}, AudioWarmth=${spec.vibeMacros.audioWarmth.toFixed(2)}`,
    `- **Form-Factor Ergonomics**: \`${ds.ergonomics.id}\` (Min Font: **${ds.ergonomics.minFontPx}px**, Min Hit Target: **${ds.ergonomics.minHitTargetPx}px**, HUD Max Aspect: **${ds.ergonomics.hudMaxAspectRatio}**)`,
    `- **Validator Status**: ${report.valid ? 'PASS' : 'FAIL'} (${report.errorCount} errors, ${report.warningCount} warnings across ${report.stats.tokenCount} tokens)`,
    '',
  ];

  lines.push(`## 2. Key Perceptual Color & Physics Tokens`);
  const keyColorPaths = [
    'color.surface.canvas',
    'color.surface.panel',
    'color.surface.card',
    'color.text.primary',
    'color.text.secondary',
    'color.accent.primary',
    'color.accent.secondary',
    'color.accent.danger',
    'color.border.focus',
  ];
  for (const p of keyColorPaths) {
    const c = ds.compiledColors[p];
    if (c) {
      lines.push(
        `- \`${p}\`: HEX \`${c.hex}\` | OKLCH(${c.oklch.l.toFixed(2)}, ${c.oklch.c.toFixed(3)}, ${c.oklch.h}°) | LinearRGBA(${c.linear.map((v) => v.toFixed(3)).join(', ')})`
      );
    }
  }
  const uiSpring = ds.tokens['motion.spring.ui']?.resolvedValue as { responseMs: number; dampingRatio: number } | undefined;
  if (uiSpring) {
    lines.push(`- \`motion.spring.ui\`: response=${uiSpring.responseMs}ms, dampingRatio=${uiSpring.dampingRatio}`);
  }
  lines.push(
    `- \`synthPatch (${ds.synthPatch.id})\`: waveform=${ds.synthPatch.body.waveform}, baseHz=${ds.synthPatch.body.baseHz}Hz, fmRatio=${ds.synthPatch.body.fmRatio}, lowpass=${ds.synthPatch.tail.lowpassCutoffHz}Hz`
  );
  lines.push('');

  const plannedScreens = getProjectPlannedScreens(spec, registry);
  const pendingScreens = getPendingScreens(spec, registry);

  lines.push(`## 3. Project Screen Plan & Mockup Status (Planned: ${plannedScreens.length}, Ready: ${flow.screens.length}, Pending: ${pendingScreens.length})`);
  if (pendingScreens.length > 0) {
    lines.push(`### Pending Screens (Author with current Design Tokens -> \`screens/<id>.html\`)`);
    for (const p of pendingScreens) {
      const noteText = p.notes ? ` — Notes: ${p.notes}` : '';
      lines.push(`- \`${p.id}\` **${p.name}** (Category: \`${p.category}\`, Catalog: \`${p.catalogId}\`, Layer: \`${p.layer}\`)${noteText}`);
    }
    lines.push('');
  }
  if (flow.screens.length > 0) {
    lines.push(`### Ready Screens (Entry: \`${flow.entryScreenId}\`)`);
    for (const scrId of flow.screens) {
      const scr = registry.screens[scrId];
      if (!scr) continue;
      const focusables = collectFocusableChecklist(scr.root);
      const actsList = scr.acts.map((a) => `\`${a.id}\`(${a.label})`).join(', ');
      lines.push(`#### Screen \`${scr.id}\` — ${scr.name} (Layer: \`${scr.layer}\`, Backdrop: \`${scr.defaultBackdrop}\`)`);
      lines.push(`- **States / Acts**: ${actsList}`);
      for (const f of focusables) {
        lines.push(`  - Focus #${f.order} \`${f.id}\` (\`${f.kind}\`): ${f.action}`);
      }
    }
  } else if (pendingScreens.length === 0) {
    lines.push(`- No screens selected yet. Choose screens in Studio Stage 04 or register \`plannedScreens\` in \`gdt.project.json\`.`);
  }
  lines.push('');

  const maturity = auditTokenMaturity(registry, spec);
  const notPassing = maturity.criteria.filter((c) => c.status !== 'pass');
  lines.push(`## 4. Implementation Guide & Token Maturity`);
  lines.push(`- **Guide**: \`guide/README.md\` + \`guide/screens/<id>.md\` (structure as size rules, tokens by role, states, behavior table, overflow, choreography, acceptance criteria). Implement from the guide, not by eyeballing the mockup.`);
  lines.push(`- **Token Maturity**: \`${maturity.grade}\`${notPassing.length ? ` — open: ${notPassing.map((c) => `${c.label}(${c.detail})`).join(', ')}` : ''}`);
  lines.push(`- **Engine Files**: \`exports/*\` are token value reference files, not engine adapters.`);
  lines.push('');

  lines.push(`## 5. Strict Implementation Guardrails`);
  lines.push(`1. **Zero Hardcoded Literals**: Never hardcode hex colors, pixel paddings, or millisecond durations in UI widgets; bind strictly to \`tokens.resolved.json\`.`);
  lines.push(`2. **Deterministic Juice**: Drive animations from time-functions (\`evaluate(t)\`) rather than \`setTimeout\` chains so hitstop, pause, and rapid input interrupts never drift.`);
  lines.push(`3. **Dual-Encoded Accessibility**: Preserve icon + badgeShape + pattern alongside color for all rarity, elemental, and status indicators.`);
  lines.push(`4. **Behavior Contract First**: Screens without \`behavior\` are marked in the guide; fill focus/commit/restore behavior from the mockup before building, never by guessing.`);
  lines.push(`5. **One Screen at a Time**: Ship the first screen of each family through human review before widening; when the same defect cause appears twice, fix the shared component or token instead of the screen.`);
  lines.push('');

  if (feedbackDoc && feedbackDoc.items.length > 0) {
    lines.push(formatFeedbackForAgent(feedbackDoc, 'open'));
  }

  return lines.join('\n');
}

/** Generates the multi-file handoff bundle: implementation guide, resolved data, and token value reference files */
export function buildHandoffBundle(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  feedbackDoc?: FeedbackDocument,
  assets?: GuideAssets
): HandoffBundle {
  const ds = composeDesignSystem(registry, spec);
  const report = validateProject(registry, spec);
  const flow = buildScreenFlowGraph(registry, spec.selectedScreens);
  const referencedRecipeIds = collectReferencedRecipes(registry, spec);
  const fb = feedbackDoc ?? createEmptyFeedbackDoc(spec.projectName);
  const now = new Date().toISOString();

  const resolvedTokensExport: Record<string, unknown> = {};
  for (const [path, entry] of Object.entries(ds.tokens)) {
    resolvedTokensExport[path] = {
      type: entry.type,
      value: entry.resolvedValue,
      ...(ds.compiledColors[path] ? { compiledColor: ds.compiledColors[path] } : {}),
    };
  }

  const expandedScreens: Record<string, unknown> = {};
  for (const scrId of spec.selectedScreens) {
    if (registry.screens[scrId]) {
      const inst = resolveScreenState(registry, scrId);
      expandedScreens[scrId] = {
        spec: inst.spec,
        expandedRoot: inst.root,
      };
    }
  }

  const filteredRecipes: Record<string, unknown> = {};
  const resolvedTiming: Record<string, RecipeTimingSummary> = {};
  const referencedSoundIds = new Set<string>();
  for (const rId of referencedRecipeIds) {
    const r = registry.recipes[rId];
    if (r) {
      filteredRecipes[rId] = r;
      resolvedTiming[rId] = summarizeRecipeTiming(r, ds);
      for (const t of r.tracks) {
        if (t.kind === 'synth') referencedSoundIds.add(t.soundEventId);
      }
    }
  }

  const filteredSoundEvents: Record<string, unknown> = {};
  for (const sId of referencedSoundIds) {
    if (registry.soundEvents[sId]) filteredSoundEvents[sId] = registry.soundEvents[sId];
  }

  const manifest = {
    generator: '@gdt/handoff',
    version: registry.version,
    generatedAt: now,
    projectName: spec.projectName,
    valid: report.valid,
    errorCount: report.errorCount,
    warningCount: report.warningCount,
    screenCount: spec.selectedScreens.length,
    recipeCount: referencedRecipeIds.length,
    maturityGrade: auditTokenMaturity(registry, spec).grade,
  };

  const agentMarkdown = generateCompactAgentContext(registry, spec, fb);

  const files: Record<string, string> = {
    'gdt.manifest.json': JSON.stringify({ ...manifest, composition: spec, validation: report }, null, 2) + '\n',
    'tokens.resolved.json':
      JSON.stringify(
        {
          projectName: spec.projectName,
          ergonomics: ds.ergonomics,
          scriptProfile: ds.scriptProfile,
          synthPatch: ds.synthPatch,
          audioRules: registry.audioRules,
          tokens: resolvedTokensExport,
        },
        null,
        2
      ) + '\n',
    'flow-graph.json': JSON.stringify({ flowGraph: flow, screens: expandedScreens }, null, 2) + '\n',
    'recipes.bundle.json':
      JSON.stringify({ recipes: filteredRecipes, resolvedTiming, soundEvents: filteredSoundEvents }, null, 2) + '\n',
    'ui-feedback.json': JSON.stringify(fb, null, 2) + '\n',
    'AGENT_HANDOFF.md': agentMarkdown + '\n',
  };

  Object.assign(files, generateImplementationGuide(registry, spec, assets));

  for (const exp of exportTargetTokens(registry, spec, 'all')) {
    files[exp.relativePath] = exp.content;
  }

  return { manifest, files };
}
