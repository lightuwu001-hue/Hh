/**
 * @gdt/studio — 시안 부품의 소리 목록과 메모
 *
 * Owns: 이 구역의 모습.
 * Must not know: 소리를 어떻게 만들고 들려주는지.
 */
import { findPlayedSounds } from '@gdt/renderer-web';
import type { AuthoredSound } from '@gdt/schema';
import type { AppState } from '../../app/state.js';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';

function renderSound({ name, description }: AuthoredSound, isAbout: boolean, isMissing: boolean): string {
  return `
    <li class="lab-sound ${isAbout ? 'active' : ''}">
      <button type="button" class="gdt-icon-btn" data-play-sound="${escapeHtml(name)}" ${isMissing ? 'disabled' : ''}
        aria-label="${escapeHtml(name)} 듣기" title="${isMissing ? '리소스에 파일이 없습니다' : '듣기'}">${icon('play', 13)}</button>
      <button type="button" class="lab-sound-name" data-sound-about="${escapeHtml(name)}" aria-pressed="${isAbout}"
        title="${isAbout ? '메모를 전체 소리로 되돌리기' : '이 소리에 대해 메모하기'}">
        <strong>${escapeHtml(name)}</strong>
        <small>${escapeHtml(description)}${isMissing ? ' · 파일 없음' : ''}</small>
      </button>
    </li>`;
}

export function renderPartSounds({ ds, pg, aiBusyLabel }: Pick<AppState, 'ds' | 'pg' | 'aiBusyLabel'>): string {
  const design = ds.spec.authoredDesign;
  const items = design?.sounds?.items ?? [];
  const busy = aiBusyLabel ? 'disabled' : '';
  const recordingsNote = '<p class="lab-sound-note">직접 녹음한 파일은 gdt-workspace/assets/recordings/에 넣으면 재료가 됩니다.</p>';
  if (items.length === 0) {
    return `
      <section class="lab-tok-role lab-sounds">
        <h4>소리</h4>
        <button type="button" class="gdt-btn sm" data-make-sounds="1" ${busy}>${icon('waveform', 13)} 소리 만들기</button>
        ${recordingsNote}
      </section>`;
  }
  const played = findPlayedSounds(design?.parts.js ?? '');
  const isConnected = !played.isComplete || items.some(({ name }) => played.names.includes(name));
  const placeholder = pg.soundAbout ? `'${pg.soundAbout}' 소리를 어떻게 바꿀까요?` : '소리를 어떻게 바꿀까요?';
  return `
    <section class="lab-tok-role lab-sounds">
      <h4>소리 <span>${items.length}</span></h4>
      ${isConnected ? '' : '<p class="lab-sound-note">지금 부품은 이 소리를 쓰지 않습니다. 다시 만들면 연결됩니다.</p>'}
      <ul>${items.map((item) => renderSound(item, item.name === pg.soundAbout, pg.missingSounds.includes(item.name))).join('')}</ul>
      <textarea data-sound-note="1" rows="2" aria-label="소리 메모" placeholder="${escapeHtml(placeholder)}">${escapeHtml(pg.soundNote)}</textarea>
      <button type="button" class="gdt-btn sm" data-make-sounds="1" ${busy}>${icon('waveform', 13)} 다시 만들기</button>
      ${recordingsNote}
    </section>`;
}
