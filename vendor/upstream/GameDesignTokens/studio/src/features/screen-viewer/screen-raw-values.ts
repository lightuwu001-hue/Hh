/**
 * @gdt/studio — Values of a screen that are not tokens: the line above it and its one button.
 */

import type { ResolvedDesignSystem } from '@gdt/core';
import type { ScreenSpec } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { escapeHtml } from '../../shared/html.js';
import { countRawValues, renderRawValuesLine } from '../tokens/raw-values-line.js';
import { runScreenTask } from './screen-run.js';

export function renderScreenRawValues(
  ds: ResolvedDesignSystem,
  screen: ScreenSpec,
  { canFix, isBusy }: { canFix: boolean; isBusy: boolean }
): string {
  const { customHtml: html, customCss: css, customJs: js } = screen;
  const count = countRawValues(ds, `screen:${screen.id}`, { html, css, js }, ds.spec.authoredDesign?.parts.css);
  const button = `<button type="button" class="gdt-btn xs" data-fix-raw-values="${escapeHtml(screen.id)}"
    title="이 화면에 남긴 열린 메모가 있으면 함께 반영합니다" ${isBusy ? 'disabled' : ''}>AI로 고치기</button>`;
  return renderRawValuesLine(count, canFix ? button : '');
}

/** The run itself lists where the values are */
export function fixScreenRawValues(context: StudioContext, screenId: string): void {
  const note = '직접 적은 색·글꼴·시간 값이 디자인 토큰에서 오게 해 주세요. 화면의 모습은 그대로여야 합니다.';
  void runScreenTask(context, screenId, 'apply-feedback', { note });
}
