import { readMotionUsage } from '@gdt/core';
import type { InterruptPolicyKind, MotionUsageNote } from '@gdt/schema';
import { escapeHtml } from '../../shared/html.js';

const INTERRUPT_LABELS: Record<InterruptPolicyKind, string> = {
  retarget: '현재 위치에서 새 목표로 이어감',
  reverse: '그 자리에서 되돌아감',
  snap: '즉시 끝낸 뒤 다음으로',
  queue: '끝난 뒤 이어서 재생',
};

/** Always-visible purpose line; cautions open on click so nothing depends on hover. */
export function renderMotionUsageHtml(usage: MotionUsageNote | undefined): string {
  // Notes come from project JSON, so only well-formed fields are shown
  const { when, avoid, interrupt } = readMotionUsage(usage);
  const cautions = [
    avoid ? `<p>${escapeHtml(avoid)}</p>` : '',
    interrupt ? `<p>중단 시: ${INTERRUPT_LABELS[interrupt]}</p>` : '',
  ].join('');
  if (!when && !cautions) return '';
  return `
    <div class="gdt-motion-usage">
      ${when ? `<p>${escapeHtml(when)}</p>` : ''}
      ${cautions ? `<details><summary>주의 · 중단 시</summary>${cautions}</details>` : ''}
    </div>
  `;
}
