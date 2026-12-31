import { describe, expect, it } from 'vitest';
import { CORE_TOKEN_PATHS, CORE_TOKEN_PILLARS, type ScreenSpec } from '@gdt/schema';
import {
  DEFAULT_REGISTRY,
  GAME_UI_SCREEN_CATALOG,
  SCREEN_CATALOG_CATEGORIES,
  addFeedbackItem,
  auditCustomCssMotion,
  auditMotionSafety,
  buildScreenFlowGraph,
  compileOklchColor,
  composeDesignSystem,
  computeBeforeAfterDiff,
  contrastRatio,
  createCustomPlannedScreen,
  createEmptyFeedbackDoc,
  createEmptyRegistryOverlay,
  createPlannedScreenFromCatalog,
  createTasteComposition,
  formatFeedbackForAgent,
  getPendingScreens,
  getReadyScreens,
  materializeDraftSelectionToProject,
  mergeRegistryOverlay,
  promoteCssAnimationsToTokens,
  removeFeedbackItem,
  resolveScreenState,
  setFeedbackStatus,
  submitAgentFeedbackReview,
  syncProjectPlannedScreens,
  synthesizeConceptDrafts,
  traceBoundTokens,
  updateFeedbackComment,
  validateCustomCompound,
  validateProject,
} from '../index.js';

function createSampleProjectScreens(): Record<string, ScreenSpec> {
  const titleScreen: ScreenSpec = {
    id: 'title-screen',
    name: '타이틀 화면',
    category: 'title-system',
    description: 'Neutral test title screen',
    defaultBackdrop: 'dark-dungeon',
    layer: 'menu',
    root: {
      id: 'title-root',
      kind: 'SafeZone',
      children: [
        {
          id: 'start-btn',
          kind: 'Button',
          label: '시작하기',
          overflowPolicy: 'ellipsis',
          styleTokens: {
            surface: '{surface.panel}',
            shape: '{shape.button}',
            borderColor: '{color.border.default}',
          },
          interaction: {
            focusable: true,
            focusOrder: 1,
            triggerAction: {
              type: 'navigateScreen',
              targetScreenId: 'main-gameplay-hud',
              transitionRecipeId: 'flow.transition.shutter',
            },
          },
        },
      ],
    },
    acts: [{ id: 'default', label: '기본', description: 'Default state' }],
    fixtures: {
      standard: {},
      empty: {},
      maxOverflow: {},
      longText: {},
      cjk: {},
    },
  };

  const mainHud: ScreenSpec = {
    id: 'main-gameplay-hud',
    name: '메인 게임플레이 HUD',
    category: 'gameplay-hud',
    description: 'Neutral test HUD with compound instance and overflow array',
    defaultBackdrop: 'neon-cyber-arena',
    layer: 'hud',
    root: {
      id: 'hud-root',
      kind: 'SafeZone',
      children: [
        {
          id: 'hud-header-bar',
          kind: 'Frame',
          styleTokens: {
            surface: '{surface.hud}',
            shape: '{shape.card}',
            frame: '{frame.card}',
            borderColor: '{color.border.default}',
          },
        },
        {
          id: 'hud-objective',
          kind: 'CompoundInstance',
          props: { compoundId: 'ObjectiveTracker' },
        },
      ],
    },
    acts: [
      { id: 'default', label: '기본 상태', description: 'Normal HUD' },
      { id: 'alert-state', label: '알림 상태', description: 'Alert state' },
    ],
    fixtures: {
      standard: {
        items: [
          { id: 'a', label: 'Item A' },
          { id: 'b', label: 'Item B' },
        ],
      },
      empty: {},
      maxOverflow: {},
      longText: {},
      cjk: {},
    },
  };

  return {
    'title-screen': titleScreen,
    'main-gameplay-hud': mainHud,
  };
}

describe('@gdt/core — Perceptual Color, Validator & Feedback Engine', () => {
  it('compiles OKLCH colors into valid sRGB gamut and simulates CVD / hue-strip modes', () => {
    const vividGold = compileOklchColor({ l: 0.85, c: 0.28, h: 82 });
    expect(vividGold.hex).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(vividGold.srgb.every((ch) => ch >= 0 && ch <= 1)).toBe(true);

    const stripped = compileOklchColor({ l: 0.72, c: 0.2, h: 30 }, 'normal', true);
    expect(Math.abs(stripped.srgb[0] - stripped.srgb[1])).toBeLessThan(0.02);
    expect(Math.abs(stripped.srgb[1] - stripped.srgb[2])).toBeLessThan(0.02);

    const darkBg = compileOklchColor({ l: 0.18, c: 0.015, h: 250 });
    const lightFg = compileOklchColor({ l: 0.95, c: 0.01, h: 250 });
    expect(contrastRatio(lightFg, darkBg)).toBeGreaterThan(10);
  });

  it('starts with 0 built-in sample screens and provides the full 7-category Game UI Database catalog', () => {
    expect(Object.keys(DEFAULT_REGISTRY.screens)).toHaveLength(0);
    expect(SCREEN_CATALOG_CATEGORIES.filter((c) => c.id !== 'custom')).toHaveLength(7);
    expect(GAME_UI_SCREEN_CATALOG.length).toBeGreaterThanOrEqual(48);

    const spec = createTasteComposition('EmptyStart');
    expect(spec.selectedScreens).toHaveLength(0);
    expect(spec.plannedScreens).toHaveLength(0);

    // Select catalog screens + add custom screen -> pending until authored in overlay
    const existingIds = new Set<string>();
    const titlePlan = createPlannedScreenFromCatalog('title-screen', existingIds);
    existingIds.add(titlePlan.id);
    const hudPlan = createPlannedScreenFromCatalog('main-gameplay-hud', existingIds);
    existingIds.add(hudPlan.id);
    const customPlan = createCustomPlannedScreen(
      { name: '낚시 미니게임', category: 'gameplay-hud', layer: 'overlay', notes: '하단 타이밍 게이지' },
      existingIds
    );
    syncProjectPlannedScreens(spec, [titlePlan, hudPlan, customPlan]);

    expect(getPendingScreens(spec, DEFAULT_REGISTRY)).toHaveLength(3);
    expect(getReadyScreens(spec, DEFAULT_REGISTRY)).toHaveLength(0);

    // Author one screen via workspace overlay -> transitions to ready
    const overlay = createEmptyRegistryOverlay();
    overlay.screens['title-screen'] = createSampleProjectScreens()['title-screen']!;
    const merged = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);
    expect(getReadyScreens(spec, merged)).toHaveLength(1);
    expect(getPendingScreens(spec, merged)).toHaveLength(2);
  });

  it('resolves all 5-pillar CORE_TOKEN_PILLARS cleanly without legacy bloat tokens', () => {
    const spec = createTasteComposition();
    spec.ergonomicsProfile = 'console-10ft';
    const ds = composeDesignSystem(DEFAULT_REGISTRY, spec);

    expect(CORE_TOKEN_PILLARS).toHaveLength(5);
    for (const path of CORE_TOKEN_PATHS) {
      expect(ds.tokens[path], `missing core token ${path}`).toBeDefined();
    }
    // Verify legacy bloat tiers are pruned
    expect(ds.tokens['primitive.color.neutral.500']).toBeUndefined();
    expect(ds.tokens['material.texture.hatch']).toBeUndefined();
    expect(ds.tokens['animation.enter.pop']).toBeUndefined();
    expect(ds.tokens['component.button.primaryBg']).toBeUndefined();
    // Verify surface fill references & ergonomics scaling still resolve cleanly
    expect(ds.tokens['surface.panel']?.type).toBe('game.surface');
    expect((ds.tokens['sizing.control.md']?.resolvedValue as { value: number }).value).toBeGreaterThanOrEqual(48);
  });

  it('transforms shapes, frames, springs, trauma, and synth warmth via the 5 Vibe Macros', () => {
    const softSpec = createTasteComposition();
    softSpec.vibeMacros = {
      sharpness: 0.1,
      ornamentDensity: 0.1,
      motionWeight: 0.15,
      juiceIntensity: 0.15,
      audioWarmth: 0.9,
    };
    const sharpSpec = createTasteComposition();
    sharpSpec.vibeMacros = {
      sharpness: 0.95,
      ornamentDensity: 0.9,
      motionWeight: 0.9,
      juiceIntensity: 0.95,
      audioWarmth: 0.1,
    };

    const softDs = composeDesignSystem(DEFAULT_REGISTRY, softSpec);
    const sharpDs = composeDesignSystem(DEFAULT_REGISTRY, sharpSpec);

    const softSpring = softDs.tokens['motion.spring.ui']?.resolvedValue as { responseMs: number; dampingRatio: number };
    const sharpSpring = sharpDs.tokens['motion.spring.ui']?.resolvedValue as { responseMs: number; dampingRatio: number };
    expect(sharpSpring.responseMs).toBeGreaterThan(softSpring.responseMs);
    expect(sharpSpring.dampingRatio).toBeLessThan(softSpring.dampingRatio);
    expect(softDs.synthPatch.tail.lowpassCutoffHz).toBeLessThan(sharpDs.synthPatch.tail.lowpassCutoffHz);
  });

  it('catches hardcoded CSS literals in ScreenNode styleTokens and props with actionable agentFixHints', () => {
    const screens = createSampleProjectScreens();
    screens['title-screen']!.root.children![0]!.styleTokens = {
      badColor: '#ff0055' as never,
    };
    const overlay = createEmptyRegistryOverlay();
    overlay.screens = screens;
    const customRegistry = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);

    const spec = createTasteComposition();
    spec.selectedScreens = ['title-screen'];
    const report = validateProject(customRegistry, spec);
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.rule === 'zero-hardcoded-literal')).toBe(true);
    expect(report.issues[0]?.agentFixHint.length).toBeGreaterThan(10);
  });

  it('expands CompoundInstances without ID collision, applies stress fixtures, and builds ScreenFlowGraph', () => {
    const overlay = createEmptyRegistryOverlay();
    overlay.screens = createSampleProjectScreens();
    const merged = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);

    const std = resolveScreenState(merged, 'main-gameplay-hud', 'alert-state', 'standard');
    expect(std.activeActId).toBe('alert-state');

    const overflow = resolveScreenState(merged, 'main-gameplay-hud', 'default', 'maxOverflow');
    const items = overflow.boundData.items as unknown[];
    expect(items.length).toBeGreaterThanOrEqual(15);

    const flow = buildScreenFlowGraph(merged, ['title-screen', 'main-gameplay-hud']);
    expect(flow.entryScreenId).toBe('title-screen');
    expect(flow.edges.length).toBe(1);
    expect(flow.edges[0]?.toScreenId).toBe('main-gameplay-hud');
  });

  it('executes the Spatiotemporal Feedback Loop (open -> needs_review -> before/after diff -> resolved)', () => {
    const overlay = createEmptyRegistryOverlay();
    overlay.screens = createSampleProjectScreens();
    const merged = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);

    const baseSpec = createTasteComposition();
    baseSpec.selectedScreens = ['main-gameplay-hud'];
    const dsBefore = composeDesignSystem(merged, baseSpec);

    const spatial = {
      kind: 'box' as const,
      x: 640,
      y: 40,
      width: 640,
      height: 120,
      hitNodeIds: ['hud-header-bar'],
      primaryNodeKind: 'Frame',
    };
    const temporal = {
      frozenAtMs: 112,
      rangeStartMs: 45,
      rangeEndMs: 220,
      totalDurationMs: 840,
      seed: 202,
      recipeId: 'ui.impactConfirm',
      phase: 'impact' as const,
      selectedTrackId: 'impact-hitstop-shake',
      activeTracksAtMoment: [
        {
          trackId: 'impact-hitstop-shake',
          label: '55ms Freeze + Heavy Impulse Shake',
          kind: 'trauma',
          phase: 'hitstop' as const,
        },
      ],
    };

    const tracedPaths = traceBoundTokens(
      merged,
      dsBefore,
      'main-gameplay-hud',
      spatial,
      temporal
    );
    expect(tracedPaths).toContain('juice.trauma.heavy');

    const doc = createEmptyFeedbackDoc('AetherVanguardUI');
    const item = addFeedbackItem(doc, merged, dsBefore, {
      priority: 'must',
      scope: 'timeline_span',
      screenId: 'main-gameplay-hud',
      actId: 'alert-state',
      fixtureVariant: 'standard',
      spatial,
      temporal,
      comment: '강조 확인 시 화면 흔들림이 조금 과해서 텍스트 가독성이 흔들립니다. 흔들림 강도를 낮춰주세요.',
      proposedDelta: {
        vibeMacroDeltas: { juiceIntensity: 0.35 },
      },
    });

    const agentPrompt = formatFeedbackForAgent(doc);
    expect(agentPrompt).toContain('#1 [필수]');
    expect(agentPrompt).toContain('ui.impactConfirm');

    const tweakedSpec = structuredClone(baseSpec);
    tweakedSpec.vibeMacros.juiceIntensity = 0.35;
    const dsAfter = composeDesignSystem(merged, tweakedSpec);

    submitAgentFeedbackReview(
      doc,
      item.id,
      dsAfter,
      'Lowered juiceIntensity macro from 0.55 to 0.35 to reduce heavy trauma shake amplitude.',
      ['juice.trauma.heavy']
    );
    expect(doc.items[0]?.status).toBe('needs_review');

    const diff = computeBeforeAfterDiff(doc.items[0]!);
    expect(diff?.macroChanges.some((d) => d.key === 'juiceIntensity')).toBe(true);
    expect(diff?.tokenChanges.some((d) => d.path === 'juice.trauma.heavy')).toBe(true);

    setFeedbackStatus(doc, item.id, 'resolved');
    expect(doc.items[0]?.status).toBe('resolved');
  });

  it('merges gdt-workspace overlays, rejects hardcoded literals in custom compounds, and traces expanded CompoundInstance tokens', () => {
    const spec = createTasteComposition();
    const badCompound = {
      id: 'BadBanner',
      name: 'Hardcoded Banner',
      description: 'Violates zero-literal rule',
      exposedProps: [],
      root: {
        id: 'bad-root',
        kind: 'Frame' as const,
        styleTokens: {
          borderColor: '#ff0000' as never,
        },
      },
    };
    const badCheck = validateCustomCompound(DEFAULT_REGISTRY, spec, badCompound);
    expect(badCheck.valid).toBe(false);
    expect(badCheck.issues.some((i) => i.rule === 'zero-hardcoded-literal')).toBe(true);

    const validCompound = {
      id: 'CleanAlertBanner',
      name: 'Clean Alert Banner',
      description: 'Uses strictly semantic token refs',
      exposedProps: ['title'],
      root: {
        id: 'clean-root',
        kind: 'Frame' as const,
        styleTokens: {
          surface: '{surface.hud}' as const,
          shape: '{shape.card}' as const,
          frame: '{frame.card}' as const,
          borderColor: '{color.accent.danger}' as const,
        },
      },
    };
    const goodCheck = validateCustomCompound(DEFAULT_REGISTRY, spec, validCompound);
    expect(goodCheck.valid).toBe(true);

    const overlay = createEmptyRegistryOverlay();
    overlay.compounds[validCompound.id] = validCompound;
    overlay.screens = createSampleProjectScreens();
    const merged = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);
    expect(merged.compounds['CleanAlertBanner']).toBeDefined();

    const ds = composeDesignSystem(merged, createTasteComposition());
    const hudState = resolveScreenState(merged, 'main-gameplay-hud');
    const collectIds = (n: { id: string; children?: Array<{ id: string; children?: unknown[] }> }): string[] => [
      n.id,
      ...(n.children ? n.children.flatMap((c) => collectIds(c as never)) : []),
    ];
    const allHudIds = collectIds(hudState.root);
    const expandedChildId = allHudIds.find((id) => id.includes('__'));
    expect(expandedChildId).toBeDefined();

    const traced = traceBoundTokens(
      merged,
      ds,
      'main-gameplay-hud',
      {
        kind: 'node',
        x: 400,
        y: 300,
        width: 240,
        height: 120,
        hitNodeIds: [expandedChildId!],
      },
      undefined
    );
    expect(traced.length).toBeGreaterThan(0);
  });

  it('synthesizes 4 structurally diverse concept drafts and materializes cherry-picked 5 pillars cleanly', () => {
    const drafts = synthesizeConceptDrafts({
      prompt: '어두운 고딕 던전 덱빌더, 황동 프레임과 세리프',
      references: [
        {
          id: 'ref-1',
          name: 'gothic-mood.png',
          intent: 'color',
          extractedHexes: ['#1c1816', '#c89b3c', '#7a2e2e'],
          extractedOklch: [
            { l: 0.21, c: 0.015, h: 45 },
            { l: 0.72, c: 0.14, h: 80 },
            { l: 0.44, c: 0.12, h: 24 },
          ],
          luminance: 0.22,
        },
      ],
      round: 1,
    });

    expect(drafts).toHaveLength(4);
    // All 4 branches should expose distinct container styles or silhouettes rather than identical clones
    const containerStyles = new Set(drafts.map((d) => d.pillars.shape.containerStyle));
    expect(containerStyles.size).toBeGreaterThanOrEqual(3);
    expect(drafts[0]!.borrowedTraits.some((t) => t.includes('gothic-mood.png'))).toBe(true);

    // Cherry-pick pillars across multiple drafts (A color + B shape + C surface + D typography + B spacing)
    const baseProj = createTasteComposition('GothicDeck');
    const materialized = materializeDraftSelectionToProject(baseProj, drafts, {
      color: drafts[0]!.id,
      typography: drafts[3]!.id,
      shape: drafts[1]!.id,
      surface: drafts[2]!.id,
      spacing: drafts[1]!.id,
    });

    expect(materialized.taste?.displayFontFamily).toEqual(drafts[3]!.pillars.typography.displayFamily);
    expect(materialized.taste?.silhouette).toBe(drafts[1]!.pillars.shape.silhouette);
    expect(materialized.taste?.glassBlurPx).toBe(drafts[2]!.pillars.surface.glassBlurPx);
    expect(materialized.taste?.spacing).toBe(drafts[1]!.pillars.spacing.spacingScale);

    const ds = composeDesignSystem(DEFAULT_REGISTRY, materialized);
    for (const path of CORE_TOKEN_PATHS) {
      expect(ds.tokens[path], `missing core token ${path}`).toBeDefined();
    }
    expect(ds.tokens['typography.family.display']?.resolvedValue).toEqual(
      drafts[3]!.pillars.typography.displayFamily
    );
    expect((ds.tokens['surface.panel']?.resolvedValue as { glassBlurPx: number }).glassBlurPx).toBe(14);
  });

  it('resolves genre-neutral UX choreography tokens (layer, elevation, scrim, interaction, motion In/Loop/Out) and scales them with Vibe Macros', () => {
    const baseSpec = createTasteComposition('NeutralUX');
    const ds = composeDesignSystem(DEFAULT_REGISTRY, baseSpec);

    const expectedPaths = [
      'opacity.disabled',
      'opacity.muted',
      'typography.lineHeight.normal',
      'typography.letterSpacing.wide',
      'layer.hud',
      'layer.panel',
      'layer.floating',
      'layer.modal',
      'layer.toast',
      'layer.tooltip',
      'layer.critical',
      'elevation.0',
      'elevation.2',
      'elevation.4',
      'scrim.light',
      'scrim.medium',
      'scrim.heavy',
      'interaction.hover',
      'interaction.pressed',
      'interaction.focused',
      'interaction.selected',
      'interaction.disabled',
      'motion.in.panel',
      'motion.in.modal',
      'motion.in.item',
      'motion.out.panel',
      'motion.out.modal',
      'motion.out.item',
      'motion.loop.ambient',
      'motion.loop.focus',
      'motion.loop.attention',
    ];

    for (const p of expectedPaths) {
      expect(ds.tokens[p], `missing UX choreography token ${p}`).toBeDefined();
    }

    const inPanel = ds.tokens['motion.in.panel']?.resolvedValue as { durationMs: number };
    const outPanel = ds.tokens['motion.out.panel']?.resolvedValue as { durationMs: number };
    expect(outPanel.durationMs).toBeLessThan(inPanel.durationMs);

    const heavySpec = structuredClone(baseSpec);
    heavySpec.vibeMacros.motionWeight = 0.9;
    heavySpec.vibeMacros.juiceIntensity = 0.9;
    const heavyDs = composeDesignSystem(DEFAULT_REGISTRY, heavySpec);
    const heavyInPanel = heavyDs.tokens['motion.in.panel']?.resolvedValue as { durationMs: number };
    const heavyLoop = heavyDs.tokens['motion.loop.attention']?.resolvedValue as { periodMs: number; amplitude: number };
    const baseLoop = ds.tokens['motion.loop.attention']?.resolvedValue as { periodMs: number; amplitude: number };
    expect(heavyInPanel.durationMs).toBeGreaterThan(inPanel.durationMs);
    expect(heavyLoop.periodMs).toBeGreaterThan(baseLoop.periodMs);
    expect(heavyLoop.amplitude).toBeGreaterThan(baseLoop.amplitude);
  });

  it('preserves Effects spring zero-overshoot under extreme Vibe Macros/Taste and audits motion safety violations', () => {
    const spec = createTasteComposition('UniversalUXSafety');
    spec.vibeMacros.juiceIntensity = 1.0;
    spec.vibeMacros.motionWeight = 0.95;
    if (spec.taste) {
      spec.taste.motionFeel = 'bouncy';
    }
    const ds = composeDesignSystem(DEFAULT_REGISTRY, spec);

    // Universal engine-agnostic motion tokens exist
    for (const p of [
      'motion.spring.spatialFast',
      'motion.spring.spatialDefault',
      'motion.spring.spatialSlow',
      'motion.spring.effectsFast',
      'motion.spring.effectsDefault',
      'motion.spring.effectsSlow',
      'motion.spring.productive',
      'motion.spring.expressive',
      'motion.transition.lateralPeer',
      'motion.transition.hierarchicalPush',
      'motion.transition.sharedContainer',
      'motion.transition.overlayModal',
      'motion.feedback.holdConfirm',
      'motion.feedback.valueDelta',
      'motion.feedback.loadingCrossfade',
      'motion.feedback.boundaryResistance',
      'motion.feedback.repeatDamping',
      'motion.input.pointer',
      'motion.input.gamepad',
      'motion.input.touch',
      'motion.accessibility.policy',
    ]) {
      expect(ds.tokens[p], `missing universal motion token ${p}`).toBeDefined();
    }

    // Effects springs MUST remain critically damped (>= 1.0, bounce = 0)
    for (const ep of [
      'motion.spring.effectsFast',
      'motion.spring.effectsDefault',
      'motion.spring.effectsSlow',
    ]) {
      const sp = ds.tokens[ep]?.resolvedValue as { dampingRatio: number; bounce?: number };
      expect(sp.dampingRatio).toBeGreaterThanOrEqual(1.0);
      expect(sp.bounce ?? 0).toBe(0);
    }

    // Clean baseline passes all 6 motion safety checks
    const cleanAudit = auditMotionSafety(ds);
    expect(cleanAudit.passed).toBe(true);
    expect(cleanAudit.errorCount).toBe(0);
    expect(cleanAudit.checks).toHaveLength(6);

    // Inject intentional violations: >3Hz pulse loop, Effects overshoot, stagger budget overrun, exit > in
    const brokenSpec = structuredClone(spec);
    brokenSpec.tokenOverrides['motion.loop.attention'] = {
      periodMs: 180,
      restIntervalMs: 0,
      amplitude: 0.9,
      waveform: 'pulse',
      phaseOffsetMs: 0,
      reducedMotionFallback: 'static',
    };
    brokenSpec.tokenOverrides['motion.spring.effectsDefault'] = {
      responseMs: 200,
      dampingRatio: 0.55,
      bounce: 0.45,
      domain: 'effects',
      scheme: 'productive',
    };
    brokenSpec.tokenOverrides['motion.in.item'] = {
      durationMs: 180,
      offsetYPx: 8,
      scaleFrom: 0.96,
      easing: [0.18, 0.9, 0.24, 1],
      staggerMs: 80,
      maxTotalStaggerMs: 800,
      staggerCurve: 'linear',
    };
    brokenSpec.tokenOverrides['motion.out.panel'] = {
      durationMs: 600,
      offsetYPx: 8,
      scaleFrom: 0.98,
      easing: [0.4, 0, 1, 1],
      staggerMs: 40,
      applyStaggerOnExit: true,
    };

    const brokenDs = composeDesignSystem(DEFAULT_REGISTRY, brokenSpec);
    const brokenAudit = auditMotionSafety(brokenDs);
    expect(brokenAudit.passed).toBe(false);
    expect(brokenAudit.errorCount).toBeGreaterThanOrEqual(2);
    expect(brokenAudit.warningCount).toBeGreaterThanOrEqual(2);
    expect(brokenAudit.checks.find((c) => c.id === 'flash-cap')?.status).toBe('error');
    expect(brokenAudit.checks.find((c) => c.id === 'effects-zero-overshoot')?.status).toBe('error');
    expect(brokenAudit.checks.find((c) => c.id === 'stagger-budget')?.status).toBe('warning');
    expect(brokenAudit.checks.find((c) => c.id === 'asymmetric-exit')?.status).toBe('warning');
  });

  it('ships 8 foundation motion.clip tokens and audits/promotes raw CSS animations into design tokens', () => {
    const spec = createTasteComposition('CssMotionBridgeTest');
    const ds = composeDesignSystem(DEFAULT_REGISTRY, spec);

    for (const clipPath of [
      'motion.clip.hoverLift',
      'motion.clip.pressRecoil',
      'motion.clip.rejectShake',
      'motion.clip.attentionPop',
      'motion.clip.sheenSweep',
      'motion.clip.floatIdle',
      'motion.clip.glowBreath',
      'motion.clip.focusPulse',
    ]) {
      expect(ds.tokens[clipPath], `missing foundation clip ${clipPath}`).toBeDefined();
    }

    const rawCss = `
      @keyframes badgeWiggle {
        0% { transform: translateY(0px) scale(1); opacity: 0.85; clip-path: inset(0 0 0 0); }
        50% { transform: translateY(-4px) scale(1.06); opacity: 1; clip-path: inset(0 4px 0 0); }
        100% { transform: translateY(0px) scale(1); opacity: 0.85; clip-path: inset(0 0 0 0); }
      }
      @keyframes fastStrobe {
        0% { opacity: 0.2; }
        50% { opacity: 1; }
        100% { opacity: 0.2; }
      }
      .card {
        transition: transform 180ms ease-out;
      }
      .badge {
        animation: badgeWiggle 420ms ease-in-out infinite;
      }
      .danger {
        animation: fastStrobe 200ms linear infinite;
      }
    `;

    const beforeAudit = auditCustomCssMotion(rawCss, ds, 'screens.sample.customCss');
    const kfNames = beforeAudit.unregisteredKeyframes.map((k) => k.name);
    expect(kfNames).toContain('badgeWiggle');
    expect(kfNames).toContain('fastStrobe');
    expect(beforeAudit.hardcodedTransitions.length).toBeGreaterThanOrEqual(1);
    expect(beforeAudit.hardcodedAnimations.length).toBeGreaterThanOrEqual(1);
    expect(beforeAudit.webOnlyWarnings.some((w) => w.properties.includes('clip-path'))).toBe(true);
    // fastStrobe at 200ms infinite = 5Hz > 3Hz -> error
    expect(beforeAudit.issues.some((i) => i.severity === 'error')).toBe(true);

    // Promote raw CSS animations into motion.clip tokens & rewrite CSS
    const safeRawCss = `
      @keyframes badgeWiggle {
        0% { transform: translateY(0px) scale(1); opacity: 0.85; }
        50% { transform: translateY(-4px) scale(1.06); opacity: 1; }
        100% { transform: translateY(0px) scale(1); opacity: 0.85; }
      }
      .card {
        transition: transform 180ms ease-out;
      }
      .badge {
        animation: badgeWiggle 420ms ease-in-out infinite;
      }
    `;
    const promo = promoteCssAnimationsToTokens(safeRawCss, ds);
    expect(promo.promotedTokens['motion.clip.badgeWiggle']).toBeDefined();
    expect(promo.promotedTokens['motion.clip.badgeWiggle']?.$type).toBe('motion.clip');
    expect(promo.rewrittenCss).not.toContain('@keyframes badgeWiggle');
    expect(promo.rewrittenCss).toContain('gdt-clip-badge-wiggle');
    expect(promo.rewrittenCss).toContain('var(--gdt-');

    // Merge promoted tokens into spec.tokenOverrides and verify clean re-composition + re-audit
    const promotedSpec = structuredClone(spec);
    for (const [k, v] of Object.entries(promo.promotedTokens)) {
      promotedSpec.tokenOverrides[k] = v;
    }
    const promotedDs = composeDesignSystem(DEFAULT_REGISTRY, promotedSpec);
    expect(promotedDs.tokens['motion.clip.badgeWiggle']).toBeDefined();

    const afterAudit = auditCustomCssMotion(promo.rewrittenCss, promotedDs, 'screens.sample.customCss');
    expect(afterAudit.unregisteredKeyframes).toHaveLength(0);
    expect(afterAudit.hardcodedTransitions).toHaveLength(0);
    expect(afterAudit.hardcodedAnimations).toHaveLength(0);
    expect(afterAudit.issues).toHaveLength(0);
  });

  it('formats deep element picker selectors/hints for agents and supports updating & removing feedback items', () => {
    const overlay = createEmptyRegistryOverlay();
    overlay.screens = createSampleProjectScreens();
    const merged = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);
    const spec = createTasteComposition();
    spec.selectedScreens = ['title-screen'];
    const ds = composeDesignSystem(merged, spec);

    const doc = createEmptyFeedbackDoc('DeepPickerTest');
    const first = addFeedbackItem(doc, merged, ds, {
      priority: 'should',
      scope: 'component',
      screenId: 'title-screen',
      actId: 'default',
      fixtureVariant: 'standard',
      spatial: {
        kind: 'node',
        x: 320,
        y: 180,
        width: 24,
        height: 24,
        hitNodeIds: ['pick:svg-icon-1', 'start-btn'],
        primaryNodeKind: '아이콘',
        cssSelector: '#start-btn > svg.btn-icon:nth-of-type(1)',
        elementTag: 'svg',
        computedStyleHint: 'color: rgb(255, 215, 0); width: 24px; height: 24px',
      },
      comment: '아이콘 크기를 조금 키워주세요.',
    });
    const second = addFeedbackItem(doc, merged, ds, {
      priority: 'nice',
      scope: 'component',
      screenId: 'title-screen',
      actId: 'default',
      fixtureVariant: 'standard',
      spatial: {
        kind: 'node',
        x: 360,
        y: 180,
        hitNodeIds: ['start-btn'],
        primaryNodeKind: '버튼',
      },
      comment: '버튼 여백 조정',
    });

    const formatted = formatFeedbackForAgent(doc);
    expect(formatted).toContain('#start-btn > svg.btn-icon:nth-of-type(1)');
    expect(formatted).toContain('svg');
    expect(formatted).toContain('color: rgb(255, 215, 0)');

    const updated = updateFeedbackComment(doc, first.id, '아이콘을 28px로 키우고 밝기를 올려주세요.');
    expect(updated?.id).toBe(first.id);
    expect(updated?.comment).toBe('아이콘을 28px로 키우고 밝기를 올려주세요.');
    expect(doc.items.find((i) => i.id === first.id)?.comment).toBe('아이콘을 28px로 키우고 밝기를 올려주세요.');
    expect(updateFeedbackComment(doc, first.id, '   ')).toBeNull();
    expect(updateFeedbackComment(doc, 'non-existent', 'test')).toBeNull();

    const removed = removeFeedbackItem(doc, second.id);
    expect(removed).toBe(true);
    expect(doc.items).toHaveLength(1);
    expect(doc.items[0]?.id).toBe(first.id);
    expect(removeFeedbackItem(doc, 'non-existent')).toBe(false);
  });
});




