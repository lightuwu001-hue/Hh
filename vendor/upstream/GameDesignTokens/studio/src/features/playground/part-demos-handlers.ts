import type { StudioContext } from '../../app/context.js';

/** 카드 선택, 슬라이더 채움, 슬라이더 포커스 표시 */
export function bindPartDemos({ root, playSfx }: Pick<StudioContext, 'root' | 'playSfx'>): void {
  const toggleCard = (target: EventTarget | null): boolean => {
    const card = target instanceof Element ? target.closest<HTMLElement>('[data-lab-card]') : null;
    if (!card) return false;
    const next = card.getAttribute('aria-pressed') !== 'true';
    card.setAttribute('aria-pressed', String(next));
    playSfx(next ? 'ui.toggle' : 'ui.toggleOff', false);
    return true;
  };

  root.addEventListener('click', (ev) => {
    // Alt+클릭은 피드백 메모가 쓴다
    if (!ev.altKey) toggleCard(ev.target);
  });
  root.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat && toggleCard(ev.target)) ev.preventDefault();
  });

  root.addEventListener('input', (ev) => {
    const input = ev.target;
    if (!(input instanceof HTMLInputElement) || !input.dataset.labRange) return;
    const field = input.closest('.g-field');
    const out = field?.querySelector<HTMLElement>('[data-lab-range-out]');
    const fill = field?.querySelector<HTMLElement>('[data-lab-range-fill]');
    if (out) out.textContent = `${input.value}%`;
    if (fill) fill.style.width = `${input.value}%`;
  });

  // 포커스는 안쪽 input이 받지만 고리는 막대 전체에 그린다
  const syncSliderFocus = (ev: FocusEvent) => {
    if (!(ev.target instanceof HTMLInputElement) || !ev.target.dataset.labRange) return;
    const isFocused = ev.type === 'focusin' && ev.target.matches(':focus-visible');
    ev.target.closest('.g-slider')?.classList.toggle('is-focused', isFocused);
  };
  root.addEventListener('focusin', syncSliderFocus);
  root.addEventListener('focusout', syncSliderFocus);
}
