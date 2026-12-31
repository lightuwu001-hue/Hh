import type { TokenTree } from '@gdt/schema';
import { defineComponent, QUICK_TRANSITION, SELECTED_RING, SHARED_REACTIONS } from './define.js';

export const CONTAINER_STYLES: TokenTree = {
  card: defineComponent('카드 — 정보 묶음 하나', {
    focusable: true,
    states: {
      normal: {
        surface: '{surface.card}',
        shape: '{shape.card}',
        frame: '{frame.card}',
        borderColor: '{color.border.subtle}',
        textColor: '{color.text.primary}',
      },
      selected: SELECTED_RING,
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
  slot: defineComponent('슬롯 — 아이템·스킬을 담는 정사각 칸', {
    focusable: true,
    states: {
      normal: {
        background: '{color.surface.inset}',
        shape: '{shape.card}',
        borderColor: '{color.border.default}',
        borderWidth: '{material.stroke.thin}',
        textColor: '{color.text.primary}',
        size: '{sizing.slot.md}',
      },
      selected: SELECTED_RING,
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
};
