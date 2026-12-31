/**
 * @gdt/schema — Game-Native Screen Topologies, Composable Primitives, FlowGraph, and Stress Fixtures
 * Breaks out of flat SaaS web boxes to support curved card hands, radial wheels, skill graphs,
 * 2.5D perspective panels, character equipment silhouettes, and world-projected HUDs.
 */

import type { TokenRef } from './tokens.js';

export type TopologyKind =
  | 'SafeZone'
  | 'Overlay'
  | 'Stack'
  | 'Grid'
  | 'ScrollView'
  | 'ArcFan'
  | 'RadialWheel'
  | 'NodeGraph'
  | 'PerspectiveTilt'
  | 'AnchorSockets'
  | 'WorldFloatingLayer';

export type PrimitiveKind =
  | 'Frame'
  | 'Divider'
  | 'Button'
  | 'HoldButton'
  | 'Tabs'
  | 'SegmentedControl'
  | 'Slider'
  | 'Toggle'
  | 'Slot'
  | 'Card'
  | 'StatGauge'
  | 'CurrencyRoller'
  | 'Badge'
  | 'DialogBox'
  | 'ChoiceDeck'
  | 'InputPrompt'
  | 'CutinBanner'
  | 'Text'
  | 'Icon'
  | 'VectorCrest'
  | 'CompoundInstance';

export type ScreenNodeKind = TopologyKind | PrimitiveKind;

/** Logical flow alignment supporting automatic RTL mirroring */
export type LogicalAnchor =
  | 'topStart'
  | 'topCenter'
  | 'topEnd'
  | 'centerStart'
  | 'center'
  | 'centerEnd'
  | 'bottomStart'
  | 'bottomCenter'
  | 'bottomEnd'
  | 'stretch';

export type SlotSizeRule =
  | { mode: 'auto' }
  | { mode: 'fill'; weight: number }
  | { mode: 'fixed'; tokenOrRatio: TokenRef | string };

export type TextOverflowPolicy = 'autoShrink' | 'ellipsis' | 'wrap' | 'marquee';

export interface TopologyLayoutConfig {
  anchor?: LogicalAnchor;
  sizeRule?: SlotSizeRule;
  direction?: 'horizontal' | 'vertical';
  gapToken?: TokenRef;
  paddingToken?: TokenRef;
  columns?: number;
  /** ArcFan parameters (deckbuilding card hand) */
  arcSpreadDeg?: number;
  arcRadiusPx?: number;
  hoverLiftPx?: number;
  /** RadialWheel parameters (quick-wheel / weapon wheel) */
  wheelRadiusPx?: number;
  innerDeadzonePx?: number;
  /** PerspectiveTilt parameters (2.5D Persona / Arknights tactical tilt) */
  tiltXDeg?: number;
  tiltYDeg?: number;
  /** AnchorSockets / NodeGraph normalized coordinates [0..1, 0..1] */
  socketCoords?: Array<{ id: string; label: string; x: number; y: number; connectTo?: string[] }>;
}

export interface NodeInteractionSpec {
  focusable?: boolean;
  focusOrder?: number;
  nav?: {
    up?: string;
    down?: string;
    start?: string;
    end?: string;
  };
  hoverRecipeId?: string;
  pressRecipeId?: string;
  confirmRecipeId?: string;
  rejectRecipeId?: string;
  /** Navigate to another screen or trigger a screen act in the FlowGraph */
  triggerAction?:
    | { type: 'navigateScreen'; targetScreenId: string; transitionRecipeId?: string }
    | { type: 'activateAct'; actId: string }
    | { type: 'playRecipe'; recipeId: string; targetNodeId?: string };
}

export interface ScreenNode {
  id: string;
  kind: ScreenNodeKind;
  label?: string;
  layout?: TopologyLayoutConfig;
  /** Data-binding key into ScreenFixtureSet (e.g., "player.hp", "handCards", "lootItems") */
  bindDataKey?: string;
  /** Mandatory for text-bearing nodes to guarantee German/CJK/overflow resilience */
  overflowPolicy?: TextOverflowPolicy;
  /** Semantic token bindings ONLY — raw hex/px/ms literals are strictly forbidden by Validator! */
  styleTokens?: Record<string, TokenRef>;
  /** Semantic state & configuration properties (e.g., variant, iconId, holdDurationToken, rarityKey) */
  props?: Record<string, string | number | boolean>;
  interaction?: NodeInteractionSpec;
  children?: ScreenNode[];
}

/** Allows AI agents & users to compose brand-new game widgets strictly out of tokens + primitives */
export interface CompoundComponentDef {
  id: string;
  name: string;
  description: string;
  exposedProps: string[];
  root: ScreenNode;
}

export interface ScreenActSpec {
  id: string;
  label: string;
  description: string;
  /** Fixture override when this act is active */
  fixtureVariant?: FixtureVariantKind;
  /** Node property patches applied in this state (e.g., boss warning banner visible, button locked) */
  nodePatches?: Array<{
    nodeId: string;
    props?: Record<string, string | number | boolean>;
    styleTokens?: Record<string, TokenRef>;
  }>;
  /** Recipes automatically fired on entering or testing this act */
  recipes?: Array<{
    recipeId: string;
    targetNodeId: string;
    offsetMs?: number;
  }>;
}

export type FixtureVariantKind = 'standard' | 'empty' | 'maxOverflow' | 'longText' | 'cjk';

export type BackdropSceneId =
  | 'dark-dungeon'
  | 'bright-snowfield'
  | 'neon-cyber-arena'
  | 'sunlit-meadow'
  | 'boss-citadel';

export type ScreenCatalogCategoryId =
  | 'title-system'
  | 'game-states'
  | 'gameplay-hud'
  | 'stats-resources'
  | 'information'
  | 'modals-overlays'
  | 'online-live'
  | 'custom';

export type LegacyScreenCategory =
  | 'lobby-flow'
  | 'combat-hud'
  | 'inventory-craft'
  | 'loot-draft'
  | 'card-tactical'
  | 'narrative-world'
  | 'system';

export type ScreenCategory = ScreenCatalogCategoryId | LegacyScreenCategory;

export type ScreenLayer = 'hud' | 'menu' | 'modal' | 'dialogue' | 'overlay' | 'cutin';

export interface ScreenCatalogEntry {
  id: string;
  name: string;
  nameEn: string;
  category: Exclude<ScreenCatalogCategoryId, 'custom'>;
  defaultLayer: ScreenLayer;
  summary: string;
}

export interface PlannedScreenSpec {
  id: string;
  name: string;
  catalogId: string;
  category: ScreenCatalogCategoryId;
  layer: ScreenLayer;
  notes?: string;
  /** Paint a scene behind the UI in this screen's mockup (default: transparent stage) */
  sceneBackdrop?: boolean;
}

/**
 * Behavior contract — what a mockup does that its markup/styles do not say.
 * Captures the information that gets lost when another person or engine re-implements the screen:
 * focus movement, state changes, and behavior the browser performs implicitly (e.g. range sliders).
 */

/** How a value-changing control commits: continuous change vs confirmed change */
export type ValueCommitMode =
  /** Every intermediate value is applied and committed immediately (drag = live) */
  | 'continuous'
  /** Values preview while dragging/holding and commit on release */
  | 'onRelease'
  /** Each discrete key/pad step changes and commits the value at once */
  | 'perStep'
  /** Values stay pending until an explicit confirm action */
  | 'onConfirm';

/** Where focus returns after a modal closes or a list is rebuilt */
export type FocusRestoreMode =
  /** The widget that opened the modal */
  | 'invoker'
  /** The same item by stable data ID (survives list rebuild/sort/removal; falls back to neighbor) */
  | 'stableItemId'
  /** The first item of the list/screen */
  | 'firstItem'
  /** Focus is not restored (screen closes entirely) */
  | 'none';

export type BehaviorControlKind =
  | 'button'
  | 'holdButton'
  | 'slider'
  | 'toggle'
  | 'stepper'
  | 'tabs'
  | 'segmented'
  | 'list'
  | 'textInput'
  | 'keyBinding'
  | 'modal'
  | 'custom';

/** One line of the behavior table: input -> condition -> result -> sound/notice -> focus */
export interface BehaviorRule {
  id: string;
  /** Node ID, or a human-readable element name / CSS selector for free-form (customHtml) mockups */
  target: string;
  /** Input, e.g. 'confirm', 'cancel', 'left/right', 'pointer.click', 'pointer.drag', 'hold' */
  input: string;
  /** Guard condition, e.g. 'not enough money', 'item locked' (omit when always) */
  condition?: string;
  /** What changes */
  result: string;
  /** Sound / recipe / notice that accompanies the result */
  feedback?: {
    soundEventId?: string;
    recipeId?: string;
    notice?: string;
  };
  /** Focus after the result, e.g. 'stay', 'move: confirm-btn', 'restore', 'first item' */
  focus?: string;
}

/** Per-control behavior that the browser (or engine) would otherwise decide silently */
export interface BehaviorControlSpec {
  target: string;
  control: BehaviorControlKind;
  valueCommit?: ValueCommitMode;
  /** Step size or step rule, e.g. 5, '10%' or 'one item' */
  step?: number | string;
  /** Wrap around at the ends */
  wrap?: boolean;
  /** Hold-to-confirm duration token, e.g. '{motion.duration.deliberate}' */
  holdDurationToken?: TokenRef;
  notes?: string;
}

/** The four checks that were most often missed when re-implementing mockups */
export interface BehaviorChecks {
  /** ① Mouse hover highlight and keyboard/pad focus are separate states */
  hoverFocusSplit: boolean;
  /** ② How value-changing controls commit (continuous change vs confirm) */
  valueCommit: ValueCommitMode | 'notApplicable';
  /** ③ Disabled/locked items can still receive focus and show their description */
  disabledFocusable: boolean | 'notApplicable';
  /** ④ Where focus returns after modal cancel or list item removal */
  focusRestore: FocusRestoreMode;
}

export interface ScreenBehaviorContract {
  /** Node ID or element name that receives focus when the screen opens */
  initialFocus?: string;
  /** What back/cancel does on this screen */
  cancelAction?: string;
  checks: BehaviorChecks;
  controls?: BehaviorControlSpec[];
  rules: BehaviorRule[];
  notes?: string[];
}

export interface ScreenSpec {
  id: string;
  name: string;
  category: ScreenCategory;
  description: string;
  defaultBackdrop: BackdropSceneId;
  layer: ScreenLayer;
  root: ScreenNode;
  acts: ScreenActSpec[];
  fixtures: Record<FixtureVariantKind, Record<string, unknown>>;
  /** Behavior contract used by the implementation guide. Strongly recommended for customHtml mockups. */
  behavior?: ScreenBehaviorContract;
  /** Optional free-form token-driven 1600x900 HTML/CSS/SVG/JS game UI mockup */
  customHtml?: string;
  customCss?: string;
  customJs?: string;
  fontImports?: string[];
}

export interface FlowEdge {
  id: string;
  fromScreenId: string;
  triggerLabel: string;
  toScreenId: string;
  transitionRecipeId: string;
}

export interface ScreenFlowGraph {
  entryScreenId: string;
  screens: string[];
  edges: FlowEdge[];
}
