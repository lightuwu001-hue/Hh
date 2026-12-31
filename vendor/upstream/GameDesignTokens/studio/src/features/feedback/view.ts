import type { FeedbackDocument, FeedbackItem, FeedbackSnapshot, FeedbackStatus } from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import {
  countByStatus,
  describeTarget,
  getPicturePath,
  groupByScreen,
  isLabItem,
  listTokenChanges,
} from './model.js';
import type { FeedbackUiState, LabMemoDraft } from './state.js';

const PICTURE_URL_PREFIX = '/api/feedback-pictures/';

const FILTERS: ReadonlyArray<{ status: FeedbackStatus; label: string; empty: string }> = [
  { status: 'open', label: '열림', empty: '열린 메모가 없습니다.' },
  { status: 'needs_review', label: '확인 필요', empty: '확인할 메모가 없습니다.' },
  { status: 'resolved', label: '해결됨', empty: '해결된 메모가 없습니다.' },
];

export function renderListButtonHtml(doc: FeedbackDocument): string {
  const counts = countByStatus(doc);
  return `
    <button type="button" class="gdt-btn xs" data-fb-open-list="1" title="모든 화면의 메모 보기">
      메모 ${counts.open}${counts.needs_review > 0 ? ` · 확인 ${counts.needs_review}` : ''}
    </button>
  `;
}

function renderRowBody(item: FeedbackItem, ui: FeedbackUiState): string {
  const id = escapeHtml(item.id);
  if (ui.edit?.itemId === item.id) {
    return `
      <textarea data-fb-edit-comment="1" rows="3" aria-label="메모 수정">${escapeHtml(ui.edit.comment)}</textarea>
      <div class="fb-row-foot">
        <span class="fb-grow"></span>
        <button type="button" class="gdt-btn xs ghost" data-fb-cancel-row="1">취소</button>
        <button type="button" class="gdt-btn xs primary" data-fb-save-edit="1">저장</button>
      </div>`;
  }
  if (ui.deleteItemId === item.id) {
    return `
      <p>${escapeHtml(item.comment)}</p>
      <div class="fb-row-foot" role="alert">
        <strong>메모와 그림을 지울까요? 되돌릴 수 없습니다.</strong>
        <span class="fb-grow"></span>
        <button type="button" class="gdt-btn xs ghost" data-fb-cancel-row="1">취소</button>
        <button type="button" class="gdt-btn xs primary" data-fb-confirm-delete="${id}">삭제</button>
      </div>`;
  }
  return `
      <p>${escapeHtml(item.comment)}</p>
      <div class="fb-row-foot">
        <button type="button" class="gdt-btn xs ghost" data-fb-delete="${id}">삭제</button>
        <span class="fb-grow"></span>
        <button type="button" class="gdt-btn xs ghost" data-fb-jump="${id}">화면으로</button>
        ${
          item.status === 'open'
            ? `<button type="button" class="gdt-btn xs ghost" data-fb-edit="${id}">수정</button>
               <button type="button" class="gdt-btn xs" data-fb-close-own="${id}" title="AI에게 보내지 않고 직접 해결한 메모로 옮깁니다">직접 해결함</button>`
            : `<button type="button" class="gdt-btn xs ${item.status === 'needs_review' ? 'primary' : ''}" data-fb-review="${id}">전후 보기</button>`
        }
      </div>`;
}

function renderRow(item: FeedbackItem, ui: FeedbackUiState): string {
  return `
    <article class="fb-row">
      <div class="fb-row-top">
        <b>#${item.no}</b>
        <span class="fb-row-target">${escapeHtml(item.actLabel)} · ${escapeHtml(describeTarget(item))}</span>
      </div>
      ${renderRowBody(item, ui)}
    </article>
  `;
}

function renderList(doc: FeedbackDocument, ui: FeedbackUiState): string {
  const counts = countByStatus(doc);
  const groups = groupByScreen(doc, ui.filter);
  const filter = FILTERS.find((f) => f.status === ui.filter)!;
  return `
    <aside class="fb-list" aria-label="모든 화면의 메모">
      <header>
        <strong>모든 메모</strong>
        <button type="button" class="gdt-icon-btn xs" data-fb-close-list="1" title="닫기 (Esc)" aria-label="닫기">${icon('close', 13)}</button>
      </header>
      <div class="fb-seg fb-filters" role="group" aria-label="메모 상태">
        ${FILTERS.map(
          (f) =>
            `<button type="button" class="${f.status === ui.filter ? 'is-on' : ''}" data-fb-filter="${f.status}" aria-pressed="${f.status === ui.filter}">${f.label} ${counts[f.status]}</button>`
        ).join('')}
      </div>
      <div class="fb-list-body">
        ${
          groups.length === 0
            ? `<p class="fb-empty">${filter.empty}</p>`
            : groups
                .map(
                  (g) => `
                    <section>
                      <h4>${escapeHtml(g.screenName)} <small>${g.items.length}</small></h4>
                      ${g.items.map((item) => renderRow(item, ui)).join('')}
                    </section>`
                )
                .join('')
        }
      </div>
      <footer>
        <button type="button" class="gdt-btn xs" data-fb-copy-list="1" ${groups.length === 0 ? 'disabled' : ''}>${icon('copy', 12)} 글로 복사</button>
      </footer>
    </aside>
  `;
}

function renderPicture(label: string, snapshot: FeedbackSnapshot | undefined, missingText: string): string {
  const fileName = getPicturePath(snapshot)?.split('/').pop();
  // capturedAt keeps a retaken picture from showing the old one
  const src = fileName
    ? `${PICTURE_URL_PREFIX}${encodeURIComponent(fileName)}?t=${encodeURIComponent(snapshot!.capturedAt)}`
    : '';
  return `
    <figure>
      <figcaption>${label}</figcaption>
      ${
        src
          ? `<img src="${escapeHtml(src)}" alt="${label} 그림" data-fb-picture="1" />`
          : `<p class="fb-no-picture">${missingText}</p>`
      }
    </figure>
  `;
}

export const PICTURE_LOAD_ERROR_TEXT = '그림 파일을 불러올 수 없습니다.';

function renderReview(item: FeedbackItem, ui: FeedbackUiState, canCapture: boolean): string {
  const id = escapeHtml(item.id);
  const changes = listTokenChanges(item);
  const missing = canCapture ? '저장된 그림이 없습니다.' : '그림은 데스크톱 앱에서만 저장됩니다.';
  const missingAfter = isLabItem(item)
    ? '컴포넌트 랩은 바뀐 뒤 그림을 자동으로 찍지 않습니다. [화면으로]를 눌러 확인하세요.'
    : missing;
  const summary = item.resolution?.summary;
  return `
    <div class="fb-review-backdrop">
      <section class="fb-review" role="dialog" aria-modal="true" aria-label="반영 결과 확인">
        <header>
          <strong>#${item.no} ${escapeHtml(item.screenName)}</strong>
          <span>${escapeHtml(item.actLabel)} · ${escapeHtml(describeTarget(item))}</span>
          <span class="fb-grow"></span>
          <button type="button" class="gdt-icon-btn xs" data-fb-close-review="1" title="닫기 (Esc)" aria-label="닫기">${icon('close', 13)}</button>
        </header>
        <div class="fb-review-body">
          <p class="fb-review-comment">${escapeHtml(item.comment)}</p>
          ${summary ? `<p class="fb-review-summary">${escapeHtml(summary)}</p>` : ''}
          <div class="fb-pictures">
            ${renderPicture('메모할 때', item.beforeSnapshot, missing)}
            ${renderPicture('반영 뒤', item.afterSnapshot, missingAfter)}
          </div>
          <h4>바뀐 토큰</h4>
          ${
            changes.length === 0
              ? '<p class="fb-empty">연결된 토큰 값은 바뀌지 않았습니다.</p>'
              : `<table class="fb-tokens"><tbody>${changes
                  .map(
                    (c) =>
                      `<tr><th scope="row"><code>${escapeHtml(c.path)}</code></th><td>${escapeHtml(c.before)}</td><td aria-hidden="true">→</td><td>${escapeHtml(c.after)}</td></tr>`
                  )
                  .join('')}</tbody></table>`
          }
        </div>
        <footer>
          <textarea data-fb-reopen-note="1" rows="2" aria-label="다시 요청할 내용" placeholder="아직 고칠 점이 있으면 적어 주세요">${escapeHtml(ui.reopenNote)}</textarea>
          <button type="button" class="gdt-btn sm" data-fb-jump="${id}">화면으로</button>
          <button type="button" class="gdt-btn sm" data-fb-reopen="${id}">${icon('rotateCcw', 12)} 다시 열기</button>
          ${
            item.status === 'needs_review'
              ? `<button type="button" class="gdt-btn sm primary" data-fb-approve="${id}">${icon('check', 12)} 승인</button>`
              : ''
          }
        </footer>
      </section>
    </div>
  `;
}

function renderLabComposer(draft: LabMemoDraft): string {
  return `
    <section class="fb-lab-composer" role="dialog" aria-label="컴포넌트 메모" style="left:${Math.round(draft.left)}px;top:${Math.round(draft.top)}px;">
      <header>
        <strong>${escapeHtml(draft.target.elementLabel || draft.target.groupLabel)}</strong>
        <button type="button" class="gdt-icon-btn xs" data-fb-close-lab="1" title="닫기 (Esc)" aria-label="닫기">${icon('close', 12)}</button>
      </header>
      <textarea data-fb-lab-comment="1" rows="3" aria-label="메모" placeholder="수정할 내용을 입력하세요 · Enter">${escapeHtml(draft.comment)}</textarea>
      <button type="button" class="gdt-btn primary xs" data-fb-save-lab="1">추가</button>
    </section>
  `;
}

export function renderFeedbackLayerHtml(doc: FeedbackDocument, ui: FeedbackUiState, canCapture: boolean): string {
  const reviewItem = ui.reviewItemId ? doc.items.find((x) => x.id === ui.reviewItemId) : undefined;
  return [
    ui.listOpen ? renderList(doc, ui) : '',
    reviewItem ? renderReview(reviewItem, ui, canCapture) : '',
    ui.labDraft ? renderLabComposer(ui.labDraft) : '',
  ].join('');
}
