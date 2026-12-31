import { describe, expect, it } from 'vitest';
import { renderMotionUsageHtml } from '../motion-usage-view.js';

const render = (usage: unknown) => renderMotionUsageHtml(usage as never);

describe('motion usage note', () => {
  it('shows every valid field, escaped', () => {
    const html = render({ when: 'a < b', avoid: '주의할 점', interrupt: 'queue' });
    expect(html).toContain('a &lt; b');
    expect(html).toContain('주의할 점');
    expect(html).toContain('끝난 뒤 이어서 재생');
  });

  it('leaves out malformed fields instead of throwing', () => {
    expect(render({ when: 'x' })).not.toMatch(/<details>|undefined/);
    expect(render({ when: 1, avoid: 'y', interrupt: 'nope' })).not.toContain('중단 시:');
    for (const usage of [undefined, null, 'text', {}, { when: 1 }]) expect(render(usage)).toBe('');
  });
});
