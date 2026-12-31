import type { ComponentStateStyle, ComponentStyleValue, ComponentTransition, TokenNode } from '@gdt/schema';

export function defineComponent(description: string, value: ComponentStyleValue): TokenNode<'component.style'> {
  return { $type: 'component.style', $value: value, $description: description };
}

export const QUICK_TRANSITION: ComponentTransition = {
  durationRef: '{motion.duration.fast}',
  easingRef: '{motion.easing.smooth}',
};

/** Reactions every operable part shares, so parts only spell out what is their own. */
export const SHARED_REACTIONS = {
  hovered: { interaction: '{interaction.hover}' },
  focused: { ringColor: '{color.border.focus}', interaction: '{interaction.focused}' },
  pressed: { interaction: '{interaction.pressed}' },
  disabled: { interaction: '{interaction.disabled}' },
} satisfies Record<string, ComponentStateStyle>;

/** Whole-part selection, for parts that have no selected colors of their own. */
export const SELECTED_RING: ComponentStateStyle = {
  ringColor: '{color.border.focus}',
  interaction: '{interaction.selected}',
};
