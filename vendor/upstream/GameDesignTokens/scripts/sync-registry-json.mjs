/**
 * Materializes the strongly-typed @gdt/core registry into clean, inspectable JSON files
 * under `registry/` AND formal JSON Schemas under `registry/schemas/` at the repository root
 * so external users, IDEs, and AI agents get autocomplete & structural validation out of the box.
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_REGISTRY, DESIGN_PALETTE_TOKEN_PATHS } from '../packages/core/dist/index.js';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const regDir = join(rootDir, 'registry');

/** Every file this run writes; any other JSON under registry/ no longer has a source and is removed at the end */
const written = new Set();
// Windows file names ignore case, so a written id whose case changed still lands on the old file name
const pathKey = (fullPath) => (process.platform === 'win32' ? fullPath.toLowerCase() : fullPath);

function writeJson(relPath, data) {
  const fullPath = join(regDir, relPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  written.add(pathKey(fullPath));
}

function removeStaleJson(dir) {
  const removed = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      removed.push(...removeStaleJson(fullPath));
      if (readdirSync(fullPath).length === 0) rmSync(fullPath, { recursive: true });
    } else if (entry.name.endsWith('.json') && !written.has(pathKey(fullPath))) {
      rmSync(fullPath);
      removed.push(relative(regDir, fullPath).replaceAll('\\', '/'));
    }
  }
  return removed;
}

writeJson('core/foundations.json', DEFAULT_REGISTRY.coreTokens);
writeJson('core/ergonomics.json', DEFAULT_REGISTRY.ergonomicsProfiles);
writeJson('core/scripts.json', DEFAULT_REGISTRY.scriptProfiles);
writeJson('core/audio-rules.json', DEFAULT_REGISTRY.audioRules);
writeJson('core/sound-events.json', DEFAULT_REGISTRY.soundEvents);

for (const [id, rec] of Object.entries(DEFAULT_REGISTRY.recipes)) {
  writeJson(`recipes/${id}.json`, rec);
}
for (const [id, comp] of Object.entries(DEFAULT_REGISTRY.compounds)) {
  writeJson(`compounds/${id}.json`, comp);
}
for (const [id, scr] of Object.entries(DEFAULT_REGISTRY.screens)) {
  writeJson(`screens/${id}.json`, scr);
}

// Formal JSON Schemas (Draft 2020-12) for IDE autocomplete & AI Agent authoring
const tokenRefSchema = {
  type: 'string',
  pattern: '^\\{[a-zA-Z0-9_.-]+\\}$',
  description: 'Strict Game Design Token reference in {path.to.token} form (zero raw CSS/px/hex literals allowed).',
};

const screenNodeSchema = {
  $id: 'https://gamedesigntokens.dev/schemas/screen-node.schema.json',
  type: 'object',
  required: ['id', 'kind'],
  properties: {
    id: { type: 'string', minLength: 1 },
    kind: {
      type: 'string',
      enum: [
        'SafeZone',
        'Frame',
        'Stack',
        'Grid',
        'ArcFan',
        'RadialWheel',
        'NodeGraph',
        'PerspectiveTilt',
        'AnchorSockets',
        'WorldFloatingLayer',
        'Text',
        'Button',
        'HoldButton',
        'Card',
        'ChoiceDeck',
        'StatGauge',
        'CurrencyRoller',
        'Slot',
        'Badge',
        'DialogBox',
        'CutinBanner',
        'InputPrompt',
        'Tabs',
        'Slider',
        'Toggle',
        'SegmentedControl',
        'Divider',
        'VectorCrest',
        'CompoundInstance',
      ],
    },
    label: { type: 'string' },
    bindDataKey: { type: 'string' },
    overflowPolicy: {
      type: 'string',
      enum: ['ellipsis', 'wrap', 'autoShrink', 'marquee', 'clip'],
    },
    layout: {
      type: 'object',
      properties: {
        anchor: {
          type: 'string',
          enum: [
            'topStart',
            'topCenter',
            'topEnd',
            'centerStart',
            'center',
            'centerEnd',
            'bottomStart',
            'bottomCenter',
            'bottomEnd',
            'stretch',
          ],
        },
        direction: { type: 'string', enum: ['horizontal', 'vertical'] },
        gapToken: tokenRefSchema,
        paddingToken: tokenRefSchema,
        columns: { type: 'integer', minimum: 1 },
        tiltXDeg: { type: 'number' },
        tiltYDeg: { type: 'number' },
        arcSpreadDeg: { type: 'number' },
        arcRadiusPx: { type: 'number' },
        hoverLiftPx: { type: 'number' },
        innerDeadzonePx: { type: 'number' },
        outerRadiusPx: { type: 'number' },
      },
    },
    styleTokens: {
      type: 'object',
      additionalProperties: tokenRefSchema,
    },
    props: { type: 'object' },
    interaction: {
      type: 'object',
      properties: {
        focusable: { type: 'boolean' },
        focusOrder: { type: 'integer' },
        hoverRecipeId: { type: 'string' },
        pressRecipeId: { type: 'string' },
        confirmRecipeId: { type: 'string' },
        rejectRecipeId: { type: 'string' },
        nav: {
          type: 'object',
          properties: {
            up: { type: 'string' },
            down: { type: 'string' },
            left: { type: 'string' },
            right: { type: 'string' },
          },
        },
      },
    },
    children: {
      type: 'array',
      items: { $ref: '#' },
    },
  },
};

const paletteRoles = Object.keys(DESIGN_PALETTE_TOKEN_PATHS);

writeJson('schemas/project.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://gamedesigntokens.dev/schemas/project.schema.json',
  title: 'GDT Project Composition Spec (gdt.project.json)',
  type: 'object',
  required: [
    'projectName',
    'taste',
    'vibeMacros',
    'ergonomicsProfile',
    'localeScript',
    'colorVisionMode',
    'inputGlyphMode',
    'selectedScreens',
    'tokenOverrides',
  ],
  properties: {
    taste: {
      type: 'object',
      required: [
        'hue', 'chroma', 'brightness', 'contrast', 'silhouette', 'corners',
        'ornament', 'pattern', 'texture', 'depth', 'fontFamily', 'typeScale',
        'spacing', 'motionSpeed', 'bounce', 'motionSteps', 'waveform', 'pitchHz', 'soundTail',
      ],
      properties: {
        palette: {
          type: 'object',
          required: paletteRoles,
          properties: Object.fromEntries(paletteRoles.map((role) => [role, { $ref: '#/$defs/paletteColor' }])),
        },
        hue: { type: 'number', minimum: 0, maximum: 359 },
        secondaryHue: { type: 'number', minimum: 0, maximum: 359 },
        chroma: { type: 'number', minimum: 0, maximum: 0.25 },
        brightness: { type: 'number', minimum: 0.08, maximum: 0.96 },
        contrast: { type: 'number', minimum: 0, maximum: 1 },
        silhouette: { enum: ['rect', 'rounded', 'chamfer', 'notch', 'octagon', 'skew'] },
        corners: { type: 'number', minimum: 0, maximum: 28 },
        ornament: { enum: ['none', 'bracket', 'diamond', 'tack', 'filigree', 'rune', 'stepped', 'crosshair'] },
        pattern: { enum: ['none', 'diagonalHatch', 'linen', 'noise', 'scanline', 'halftone', 'arcaneGrid'] },
        texture: { type: 'number', minimum: 0, maximum: 1 },
        depth: { type: 'number', minimum: 0, maximum: 1 },
        fontFamily: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
        typeScale: { type: 'number', minimum: 0.8, maximum: 1.4 },
        spacing: { type: 'number', minimum: 0.6, maximum: 1.6 },
        motionSpeed: { type: 'number', minimum: 0.5, maximum: 2 },
        bounce: { type: 'number', minimum: 0, maximum: 1 },
        motionSteps: { type: 'integer', minimum: 0, maximum: 12 },
        waveform: { enum: ['sine', 'triangle', 'square', 'sawtooth'] },
        pitchHz: { type: 'number', minimum: 180, maximum: 1200 },
        soundTail: { type: 'number', minimum: 0, maximum: 1 },
      },
    },
    tasteSelections: {
      type: 'object',
      additionalProperties: { type: 'array', items: { type: 'string' }, uniqueItems: true },
    },
    projectName: { type: 'string', minLength: 1 },
    vibeMacros: {
      type: 'object',
      required: ['sharpness', 'ornamentDensity', 'motionWeight', 'juiceIntensity', 'audioWarmth'],
      properties: {
        sharpness: { type: 'number', minimum: 0, maximum: 1 },
        ornamentDensity: { type: 'number', minimum: 0, maximum: 1 },
        motionWeight: { type: 'number', minimum: 0, maximum: 1 },
        juiceIntensity: { type: 'number', minimum: 0, maximum: 1 },
        audioWarmth: { type: 'number', minimum: 0, maximum: 1 },
      },
    },
    ergonomicsProfile: { type: 'string', enum: Object.keys(DEFAULT_REGISTRY.ergonomicsProfiles) },
    localeScript: { type: 'string', enum: Object.keys(DEFAULT_REGISTRY.scriptProfiles) },
    colorVisionMode: {
      type: 'string',
      enum: ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'],
    },
    semanticHueStripTest: { type: 'boolean' },
    inputGlyphMode: {
      type: 'string',
      enum: ['keyboard-mouse', 'gamepad-xbox', 'gamepad-playstation', 'gamepad-switch', 'touch'],
    },
    selectedScreens: { type: 'array', items: { type: 'string' } },
    plannedScreens: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'name', 'catalogId', 'category', 'layer'],
        properties: {
          id: { type: 'string', pattern: '^[a-z0-9-]+$' },
          name: { type: 'string', minLength: 1 },
          catalogId: { type: 'string', minLength: 1 },
          category: {
            type: 'string',
            enum: [
              'title-system',
              'game-states',
              'gameplay-hud',
              'stats-resources',
              'information',
              'modals-overlays',
              'online-live',
              'custom',
            ],
          },
          layer: { type: 'string', enum: ['hud', 'menu', 'modal', 'overlay', 'cutin', 'dialogue'] },
          notes: { type: 'string' },
          sceneBackdrop: { type: 'boolean' },
        },
      },
    },
    authoredDesign: {
      type: 'object',
      description: 'Tokens and parts made from the confirmed draft. tokenOverrides win over its tokens',
      required: ['tokens', 'parts'],
      properties: {
        draftId: { type: 'string' },
        tokens: { type: 'object' },
        parts: {
          type: 'object',
          required: ['html', 'css'],
          properties: {
            html: { type: 'string' },
            css: { type: 'string' },
            js: { type: 'string' },
            fontImports: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
    tokenOverrides: { type: 'object' },
  },
  $defs: {
    paletteColor: {
      type: 'object',
      required: ['l', 'c', 'h'],
      properties: {
        l: { type: 'number', minimum: 0, maximum: 1 },
        c: { type: 'number', minimum: 0 },
        h: { type: 'number', minimum: 0, maximum: 360 },
        alpha: { type: 'number', minimum: 0, maximum: 1 },
      },
    },
  },
});

writeJson('schemas/screen.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://gamedesigntokens.dev/schemas/screen.schema.json',
  title: 'GDT Game-Native ScreenSpec',
  type: 'object',
  required: ['id', 'name', 'category', 'description', 'defaultBackdrop', 'layer', 'root', 'acts', 'fixtures'],
  properties: {
    id: { type: 'string', pattern: '^[a-z0-9-]+$' },
    name: { type: 'string' },
    category: {
      type: 'string',
      enum: [
        'title-system',
        'game-states',
        'gameplay-hud',
        'stats-resources',
        'information',
        'modals-overlays',
        'online-live',
        'custom',
        'lobby-flow',
        'combat-hud',
        'inventory-craft',
        'card-tactical',
        'loot-draft',
        'narrative-world',
        'system',
      ],
    },
    description: { type: 'string' },
    defaultBackdrop: {
      type: 'string',
      enum: ['dark-dungeon', 'bright-snowfield', 'neon-cyber-arena', 'sunlit-meadow', 'boss-citadel'],
    },
    layer: { type: 'string', enum: ['hud', 'menu', 'modal', 'overlay', 'cutin', 'dialogue'] },
    root: screenNodeSchema,
    acts: { type: 'array', minItems: 1 },
    fixtures: { type: 'object', required: ['standard'] },
    behavior: {
      type: 'object',
      description:
        'Behavior contract for the implementation guide: what the mockup does that its markup does not say (focus, commit, restore, browser-implicit control behavior).',
      required: ['checks', 'rules'],
      properties: {
        initialFocus: { type: 'string' },
        cancelAction: { type: 'string' },
        checks: {
          type: 'object',
          required: ['hoverFocusSplit', 'valueCommit', 'disabledFocusable', 'focusRestore'],
          properties: {
            hoverFocusSplit: { type: 'boolean', description: 'Mouse hover highlight and keyboard/pad focus are separate states' },
            valueCommit: {
              enum: ['continuous', 'onRelease', 'perStep', 'onConfirm', 'notApplicable'],
              description: 'How value-changing controls commit (continuous change vs confirm)',
            },
            disabledFocusable: {
              enum: [true, false, 'notApplicable'],
              description: 'Disabled/locked items can still receive focus and show their description',
            },
            focusRestore: {
              enum: ['invoker', 'stableItemId', 'firstItem', 'none'],
              description: 'Where focus returns after modal cancel or list item removal',
            },
          },
        },
        controls: {
          type: 'array',
          items: {
            type: 'object',
            required: ['target', 'control'],
            properties: {
              target: { type: 'string' },
              control: {
                enum: ['button', 'holdButton', 'slider', 'toggle', 'stepper', 'tabs', 'segmented', 'list', 'textInput', 'keyBinding', 'modal', 'custom'],
              },
              valueCommit: { enum: ['continuous', 'onRelease', 'perStep', 'onConfirm'] },
              step: { type: ['number', 'string'] },
              wrap: { type: 'boolean' },
              holdDurationToken: tokenRefSchema,
              notes: { type: 'string' },
            },
          },
        },
        rules: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'target', 'input', 'result'],
            description: 'input -> condition -> result -> sound/notice -> focus',
            properties: {
              id: { type: 'string' },
              target: { type: 'string' },
              input: { type: 'string' },
              condition: { type: 'string' },
              result: { type: 'string' },
              feedback: {
                type: 'object',
                properties: {
                  soundEventId: { type: 'string' },
                  recipeId: { type: 'string' },
                  notice: { type: 'string' },
                },
              },
              focus: { type: 'string' },
            },
          },
        },
        notes: { type: 'array', items: { type: 'string' } },
      },
    },
  },
});

writeJson('schemas/compound.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://gamedesigntokens.dev/schemas/compound.schema.json',
  title: 'GDT Custom CompoundComponentDef',
  type: 'object',
  required: ['id', 'name', 'description', 'exposedProps', 'root'],
  properties: {
    id: { type: 'string', minLength: 1 },
    name: { type: 'string' },
    description: { type: 'string' },
    exposedProps: { type: 'array', items: { type: 'string' } },
    root: screenNodeSchema,
  },
});

writeJson('schemas/recipe.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://gamedesigntokens.dev/schemas/recipe.schema.json',
  title: 'GDT Multi-Track SituationRecipe',
  type: 'object',
  required: ['id', 'name', 'domain', 'description', 'intensity', 'clockDomain', 'defaultSeed', 'tracks'],
  properties: {
    id: { type: 'string', minLength: 1 },
    name: { type: 'string' },
    domain: {
      type: 'string',
      enum: ['core-ui', 'combat', 'loot-progression', 'card-strategy', 'rhythm-arcade', 'narrative-world'],
    },
    description: { type: 'string' },
    intensity: { type: 'integer', minimum: 1, maximum: 5 },
    clockDomain: { type: 'string', enum: ['unscaledUI', 'hitstopAware', 'worldScaled'] },
    antiOverlapPolicy: { type: 'string', enum: ['none', 'verticalStack', 'fountainSpread', 'mergeSum'] },
    defaultSeed: { type: 'integer' },
    tags: { type: 'array', items: { type: 'string' } },
    usage: {
      type: 'object',
      description: 'Purpose note printed in the implementation guide',
      required: ['when', 'avoid', 'interrupt'],
      properties: {
        when: { type: 'string', minLength: 1 },
        avoid: { type: 'string', minLength: 1 },
        interrupt: { enum: ['retarget', 'reverse', 'snap', 'queue'], description: 'What happens when it is interrupted' },
      },
    },
    reducedFallback: {
      enum: ['static', 'opacityOnly', 'borderOnly', 'none'],
      description: 'Replacement when the player turns on reduced motion',
    },
    staggerToken: {
      ...tokenRefSchema,
      description: 'motion.phase token whose stagger settings apply when the recipe plays per list item, e.g. {motion.in.item}',
    },
    tracks: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['id', 'label', 'kind', 'phase', 'startMs', 'durationMs'],
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          kind: { type: 'string', enum: ['pose', 'surfaceFx', 'particle', 'flight', 'value', 'trauma', 'synth'] },
          phase: { type: 'string', enum: ['anticipation', 'hitstop', 'impact', 'followThrough'] },
          startMs: { type: 'number', minimum: 0 },
          durationMs: { type: 'number', minimum: 0, description: 'Overridden by durationToken or clipToken' },
          durationToken: { ...tokenRefSchema, description: 'duration token, so the track follows theme timing' },
          startAfterTrack: {
            type: 'string',
            description: 'Id of the track this one follows; startMs then counts from the end of that track',
          },
          clipToken: {
            ...tokenRefSchema,
            description: 'Pose tracks only: motion.clip token supplying keyframes and duration (keyframes may then be [])',
          },
          holdEnd: {
            type: 'boolean',
            description: 'Pose tracks only: keep the final pose until the recipe ends. Use it for exits',
          },
        },
      },
    },
  },
});

writeJson('schemas/feedback.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://gamedesigntokens.dev/schemas/feedback.schema.json',
  title: 'GDT Spatiotemporal Feedback Document (ui-feedback.json)',
  type: 'object',
  required: ['version', 'projectName', 'items'],
  properties: {
    version: { const: '1.0' },
    projectName: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'no', 'status', 'priority', 'scope', 'screenId', 'actId', 'spatial', 'comment', 'beforeSnapshot'],
        properties: {
          id: { type: 'string' },
          no: { type: 'integer' },
          status: { type: 'string', enum: ['open', 'needs_review', 'resolved'] },
          priority: { type: 'string', enum: ['must', 'nice'] },
          scope: { type: 'string', enum: ['node', 'region', 'timeline_span', 'screen', 'global_tokens'] },
          defectClass: {
            type: 'string',
            enum: ['text-break', 'layout-break', 'aesthetic-loss', 'missing-or-malfunction', 'tolerance'],
            description: 'Acceptance-criteria class; tolerance = allowed difference, not a defect',
          },
          screenId: { type: 'string' },
          actId: { type: 'string' },
          comment: { type: 'string' },
        },
      },
    },
  },
});

const removed = removeStaleJson(regDir);
if (removed.length > 0) {
  console.log(`[gdt] Removed ${removed.length} registry file(s) with no source: ${removed.join(', ')}`);
}

console.log(
  `[gdt] Synced registry JSON & 5 JSON Schemas -> ${Object.keys(DEFAULT_REGISTRY.recipes).length} recipes, ${Object.keys(DEFAULT_REGISTRY.compounds).length} compounds, ${Object.keys(DEFAULT_REGISTRY.screens).length} screens.`
);
