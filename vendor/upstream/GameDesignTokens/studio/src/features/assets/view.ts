import { assetKindLabel, assetRef, describeAssetSize } from '@gdt/core';
import { ASSET_KINDS, type AssetListItem } from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import { filterAssets, type AssetLibraryState } from './state.js';

const ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.ico,.mp4,.webm,.mp3,.wav,.ogg,.m4a,.flac,.ttf,.otf,.woff,.woff2';

export function assetFontFamily(id: string): string {
  return `gdt-asset-${id}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

export function describeAssetFacts(item: AssetListItem): string {
  return [assetKindLabel(item.kind), describeAssetSize(item), formatBytes(item.bytes)].filter(Boolean).join(' · ');
}

function renderThumb(item: AssetListItem): string {
  const url = escapeHtml(item.url);
  if (item.missing) return '<span class="gdt-as-thumb-note">파일 없음</span>';
  switch (item.kind) {
    case 'image':
    case 'icon':
      return `<img src="${url}" alt="" loading="lazy" draggable="false" />`;
    case 'video':
      return `<video src="${url}#t=0.1" preload="metadata" muted playsinline></video>`;
    case 'font':
      return `<span class="gdt-as-font" style="font-family:'${escapeHtml(assetFontFamily(item.id))}'">가 Ag</span>`;
    case 'audio':
      return icon('waveform', 26);
  }
}

function renderPreview(item: AssetListItem): string {
  const url = escapeHtml(item.url);
  if (item.missing) {
    return '<p class="gdt-as-thumb-note">파일을 찾을 수 없습니다. 작업 폴더의 gdt-workspace/assets/에 같은 이름으로 다시 넣으면 연결됩니다.</p>';
  }
  if (item.kind === 'video') return `<video src="${url}" controls preload="metadata" playsinline></video>`;
  if (item.kind === 'audio') return `<audio src="${url}" controls preload="metadata"></audio>`;
  if (item.kind === 'font') {
    return `<p class="gdt-as-font lg" style="font-family:'${escapeHtml(assetFontFamily(item.id))}'">다람쥐 헌 쳇바퀴<br />Ag 0123456789</p>`;
  }
  return `<img src="${url}" alt="${escapeHtml(item.displayName)}" />`;
}

/** Static frame. The regions inside are filled separately, so typing in the search box keeps its focus. */
export function renderAssetLibraryShell(localMode: boolean): string {
  const body = localMode
    ? `
      <div class="gdt-as-toolbar">
        <label class="gdt-as-search">${icon('search', 13)}
          <input type="search" data-asset-search placeholder="이름, 용도, 태그 검색" aria-label="리소스 검색" />
        </label>
        <div class="gdt-seg-group" data-asset-region="kinds"></div>
        <button type="button" class="gdt-btn sm" data-asset-refresh>${icon('rotateCcw', 12)} 폴더 다시 읽기</button>
        <button type="button" class="gdt-btn primary sm" data-asset-pick>${icon('plus', 12)} 파일 추가</button>
        <input type="file" multiple hidden data-asset-file accept="${ACCEPT}" />
      </div>
      <div class="gdt-as-body">
        <div class="gdt-as-grid" data-asset-region="grid"></div>
        <aside class="gdt-as-detail" data-asset-region="detail" aria-label="선택한 리소스"></aside>
      </div>
      <div class="gdt-as-notice" data-asset-region="notice" role="status"></div>`
    : `<p class="gdt-as-empty">리소스 보관함은 작업 폴더에 파일을 저장하므로 데스크톱 앱이나 로컬 서버에서만 사용할 수 있습니다.</p>`;
  return `
    <section class="gdt-as-dialog" role="dialog" aria-modal="true" aria-labelledby="gdt-as-title" tabindex="-1">
      <header class="gdt-as-head">
        <div>
          <h2 id="gdt-as-title">리소스 보관함</h2>
          <span>가지고 있는 이미지, 아이콘, 영상, 소리, 폰트를 넣어 두고 목업에서 사용합니다.</span>
        </div>
        <button type="button" class="gdt-icon-btn" data-asset-close aria-label="리소스 보관함 닫기">${icon('close', 15)}</button>
      </header>
      ${body}
      <div class="gdt-as-drop" aria-hidden="true">여기에 놓으면 보관함에 추가됩니다</div>
    </section>
  `;
}

export function renderKindFilter(state: AssetLibraryState): string {
  const count = (kind: string) =>
    kind === 'all' ? state.items.length : state.items.filter((item) => item.kind === kind).length;
  return (['all', ...ASSET_KINDS] as const)
    .map(
      (kind) => `
        <button type="button" class="gdt-seg-btn ${state.kind === kind ? 'active' : ''}" data-asset-kind="${kind}" aria-pressed="${state.kind === kind}">
          ${kind === 'all' ? '전체' : assetKindLabel(kind)} <span class="count-pill">${count(kind)}</span>
        </button>`
    )
    .join('');
}

export function renderAssetGrid(state: AssetLibraryState): string {
  if (state.loading) return '<p class="gdt-as-empty">리소스를 읽는 중입니다.</p>';
  if (state.items.length === 0) {
    return '<p class="gdt-as-empty">아직 리소스가 없습니다. 파일을 여기로 끌어다 놓거나, 작업 폴더의 <code>gdt-workspace/assets/</code>에 복사한 뒤 [폴더 다시 읽기]를 누르세요.</p>';
  }
  const items = filterAssets(state);
  if (items.length === 0) return '<p class="gdt-as-empty">조건에 맞는 리소스가 없습니다.</p>';
  return items
    .map((item) => {
      const useCount = state.usage[item.id]?.length ?? 0;
      return `
        <button type="button" class="gdt-as-card ${state.selectedId === item.id ? 'active' : ''}" data-asset-select="${escapeHtml(item.id)}" aria-pressed="${state.selectedId === item.id}">
          <span class="gdt-as-thumb">${renderThumb(item)}</span>
          <strong title="${escapeHtml(item.displayName)}">${escapeHtml(item.displayName)}</strong>
          <small>${escapeHtml(describeAssetFacts(item))}</small>
          <span class="gdt-as-flags">
            ${useCount ? `<em>화면 ${useCount}곳</em>` : ''}
            ${item.license ? '' : '<em class="warn">라이선스 미확인</em>'}
          </span>
        </button>`;
    })
    .join('');
}

function renderField(field: string, label: string, value: string, placeholder: string): string {
  return `
    <label class="gdt-as-field"><span>${label}</span>
      <input type="text" data-asset-field="${field}" value="${escapeHtml(value)}" placeholder="${placeholder}" maxlength="500" />
    </label>`;
}

function renderDeleteArea(state: AssetLibraryState, item: AssetListItem): string {
  const prompt = state.deletePrompt;
  if (prompt?.id !== item.id) {
    return `<button type="button" class="gdt-btn ghost sm" data-asset-delete>${icon('trash', 12)} 삭제</button>`;
  }
  const users = prompt.usedBy.map((user) => escapeHtml(user.name)).join(', ');
  const isInScreens = prompt.usedBy.some((user) => user.type !== 'parts');
  const isInParts = prompt.usedBy.some((user) => user.type === 'parts');
  return `
    <div class="gdt-as-confirm" role="alert">
      <p>파일을 작업 폴더에서 지웁니다. 되돌릴 수 없습니다.</p>
      ${users ? `<p><strong>사용 중:</strong> ${users}.${isInScreens ? ' 지우면 이 화면에서 보이지 않게 됩니다.' : ''}${isInParts ? ' 지우면 부품에서 이 소리가 나지 않습니다.' : ''}</p>` : ''}
      ${prompt.unreadable.length ? `<p>읽지 못한 화면 파일이 있어 사용 여부를 확인하지 못했습니다: ${escapeHtml(prompt.unreadable.join(', '))}</p>` : ''}
      <button type="button" class="gdt-btn sm" data-asset-delete-cancel>취소</button>
      <button type="button" class="gdt-btn primary sm" data-asset-delete-confirm>삭제</button>
    </div>`;
}

export function renderAssetDetail(state: AssetLibraryState): string {
  const item = state.items.find((entry) => entry.id === state.selectedId);
  if (!item) return '<p class="gdt-as-empty">리소스를 선택하면 정보와 사용 방법이 표시됩니다.</p>';
  const usage = state.usage[item.id] ?? [];
  const isPicture = item.kind === 'image' || item.kind === 'icon';
  const shown = (field: string, saved: string) => state.unsaved[`${item.id}/${field}`] ?? saved;
  return `
    <div class="gdt-as-preview">${renderPreview(item)}</div>
    <p class="gdt-as-facts"><code>${escapeHtml(item.file)}</code><br /><span data-asset-facts>${escapeHtml(describeAssetFacts(item))}</span></p>
    <div class="gdt-as-ref">
      <code>${escapeHtml(assetRef(item.id))}</code>
      <button type="button" class="gdt-btn xs" data-asset-copy>${icon('copy', 11)} 참조 복사</button>
    </div>
    ${renderField('displayName', '이름', shown('displayName', item.displayName), '')}
    ${renderField('purpose', '용도', shown('purpose', item.purpose), '예: 공격 스킬 아이콘')}
    ${renderField('source', '출처', shown('source', item.source), '예: 직접 제작, 구매처, 주소')}
    ${renderField('license', '라이선스', shown('license', item.license), '예: CC0, 상업 이용 가능')}
    ${renderField('tags', '태그 (쉼표로 구분)', shown('tags', item.tags.join(', ')), '예: 무기, 전투')}
    ${
      isPicture
        ? `<label class="gdt-as-field"><span>종류</span>
            <select data-asset-field="kind">
              ${(['image', 'icon'] as const).map((kind) => `<option value="${kind}" ${shown('kind', item.kind) === kind ? 'selected' : ''}>${assetKindLabel(kind)}</option>`).join('')}
            </select>
          </label>`
        : ''
    }
    <p class="gdt-as-usage">${usage.length ? `사용 중: ${usage.map((user) => escapeHtml(user.name)).join(', ')}` : '아직 사용하는 화면이 없습니다.'}</p>
    ${renderDeleteArea(state, item)}
  `;
}

export function renderAssetNotice(state: AssetLibraryState): string {
  if (!state.notice) return '';
  return `<span class="${state.notice.isError ? 'is-error' : ''}">${escapeHtml(state.notice.text)}</span>`;
}
