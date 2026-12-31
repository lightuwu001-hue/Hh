import type { TokenTree } from '@gdt/schema';
import { defineComponent, QUICK_TRANSITION, SHARED_REACTIONS } from './define.js';

export const CONTROL_STYLES: TokenTree = {
  tab: defineComponent('탭 — 여러 보기 중 하나를 고르는 항목', {
    focusable: true,
    states: {
      normal: {
        background: '{color.surface.card}',
        shape: '{shape.button}',
        borderColor: '{color.border.subtle}',
        borderWidth: '{material.stroke.hairline}',
        textColor: '{color.text.secondary}',
        labelColor: '{color.text.secondary}',
      },
      selected: {
        background: '{color.accent.primary}',
        borderColor: '{color.accent.primary}',
        textColor: '{color.text.onAccent}',
      },
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
  toggle: defineComponent('토글 — 켬(selected)과 끔(normal)', {
    focusable: true,
    states: {
      normal: { textColor: '{color.text.primary}', labelColor: '{color.text.primary}' },
      selected: { background: '{color.accent.positive}', textColor: '{color.text.onAccent}' },
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
  slider: defineComponent('슬라이더 — 막대(background)와 채워진 값(accentColor)', {
    focusable: true,
    states: {
      normal: {
        background: '{color.surface.inset}',
        accentColor: '{color.accent.primary}',
        borderColor: '{color.border.subtle}',
        borderWidth: '{material.stroke.hairline}',
        labelColor: '{color.text.primary}',
      },
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
};
