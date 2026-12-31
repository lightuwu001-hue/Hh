import type { TokenTree } from '@gdt/schema';
import { defineComponent, QUICK_TRANSITION, SHARED_REACTIONS } from './define.js';

export const BUTTON_STYLES: TokenTree = {
  button: defineComponent('기본 버튼 — 화면 안의 일반 동작', {
    focusable: true,
    states: {
      normal: {
        background: '{color.surface.card}',
        shape: '{shape.button}',
        frame: '{frame.button}',
        borderColor: '{color.border.default}',
        textColor: '{color.text.primary}',
        accentColor: '{color.accent.primary}',
        fontFamily: '{typography.family.ui}',
        fontSize: '{typography.size.md}',
        minHeight: '{sizing.control.md}',
      },
      ...SHARED_REACTIONS,
    },
    transition: QUICK_TRANSITION,
  }),
  buttonPrimary: defineComponent('주요 버튼 — 화면에서 가장 중요한 동작 하나', {
    extends: '{component.button}',
    states: {
      normal: {
        background: '{color.accent.primary}',
        borderColor: '{color.accent.primary}',
        textColor: '{color.text.onAccent}',
        fontFamily: '{typography.family.display}',
      },
    },
  }),
  buttonDanger: defineComponent('위험 버튼 — 삭제·포기처럼 되돌리기 어려운 동작', {
    extends: '{component.button}',
    states: {
      normal: {
        background: '{color.accent.danger}',
        borderColor: '{color.accent.danger}',
        textColor: '{color.text.onAccent}',
      },
    },
  }),
  buttonGhost: defineComponent('보조 버튼 — 취소·닫기처럼 눈에 덜 띄어야 하는 동작', {
    extends: '{component.button}',
    states: {
      normal: {
        background: '{color.surface.panelGlass}',
        borderColor: '{color.border.subtle}',
        textColor: '{color.text.secondary}',
      },
      hovered: { borderColor: '{color.border.default}', textColor: '{color.text.primary}' },
    },
  }),
};
