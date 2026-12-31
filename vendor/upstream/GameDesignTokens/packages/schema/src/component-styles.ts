/**
 * @gdt/schema — Component Styles
 * How a reusable part looks in each state, composed only of token references.
 */

import type { TokenRef, TokenType } from './tokens.js';

/**
 * Every state a part can be in, in precedence order. This order IS the combined-state rule:
 * a part starts from `normal`, then every active state is layered on in this order, slot by slot,
 * so the later state wins (selected + focused: `focused` wins, slots it leaves out keep `selected`).
 * A reaction whose ring width is 0 leaves the ring alone: a disabled part that has focus still shows it.
 */
export const COMPONENT_STATES = ['normal', 'selected', 'hovered', 'focused', 'pressed', 'disabled'] as const;
export type ComponentStateId = (typeof COMPONENT_STATES)[number];

/** Visual slots of a part and the token type each one accepts. */
export const COMPONENT_SLOT_TYPES = {
  /** Material of a container part */
  surface: 'game.surface',
  /** Flat fill. Wins over the fill of `surface` when both are set */
  background: 'color',
  shape: 'game.shape',
  /** Outline width and bottom lip */
  frame: 'game.frame',
  borderColor: 'color',
  /** Outline width for parts without a `frame` */
  borderWidth: 'dimension',
  /** Text on the part itself */
  textColor: 'color',
  /** Caption beside the part (toggle and slider rows, tab group heading) */
  labelColor: 'color',
  /** Progress or value fill drawn inside the part */
  accentColor: 'color',
  /** Color of the focus / selection ring. The ring itself comes from `interaction` */
  ringColor: 'color',
  fontFamily: 'fontFamily',
  fontSize: 'dimension',
  fontWeight: 'fontWeight',
  minHeight: 'dimension',
  /** Both sides of a square part */
  size: 'dimension',
  /**
   * Shared reaction delta: scale, travel, brightness, ring, opacity. This is the value to implement.
   * On node-based mockups the stage plays its own hover, focus and press reaction instead of this one;
   * `.gdt-c-*` classes in custom HTML mockups play this one.
   */
  interaction: 'game.interactionState',
} as const satisfies Record<string, TokenType>;

export type ComponentSlotId = keyof typeof COMPONENT_SLOT_TYPES;

/** The slots one state changes. Token references only, never raw values. */
export type ComponentStateStyle = Partial<Record<ComponentSlotId, TokenRef>>;

export interface ComponentTransition {
  durationRef: TokenRef;
  easingRef: TokenRef;
}

/** A complete part. States list only what differs from `normal`. */
export interface ComponentStyleBaseValue {
  extends?: undefined;
  /** Whether focus can land on the part. A focusable part must define `focused` */
  focusable: boolean;
  states: { normal: ComponentStateStyle } & Partial<Record<ComponentStateId, ComponentStateStyle>>;
  transition: ComponentTransition;
}

/** A variant: everything left out is inherited from `extends`, state by state and slot by slot. */
export interface ComponentStyleVariantValue {
  extends: TokenRef;
  focusable?: boolean;
  states?: Partial<Record<ComponentStateId, ComponentStateStyle>>;
  transition?: ComponentTransition;
}

export type ComponentStyleValue = ComponentStyleBaseValue | ComponentStyleVariantValue;
