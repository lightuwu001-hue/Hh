import type { FlatTokenEntry, ResolvedDesignSystem } from '@gdt/core';
import type { MotionClipValue } from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import { CLIP_REFERENCE_STAGE, resolveClipCover } from './motion-preview.js';
import { renderMotionUsageHtml } from './motion-usage-view.js';

export interface MotionGalleryColors {
  canvasHex: string;
  cardBg: string;
  accentHex: string;
  textHex: string;
}

/** Purpose groups by the path segment after `motion.clip.`; anything else counts as a basic reaction. */
const CLIP_GROUPS = [
  { id: 'basic', title: '기본 반응', sample: '반응' },
  { id: 'enter', title: '등장', sample: '등장' },
  { id: 'exit', title: '퇴장', sample: '퇴장' },
  { id: 'emphasis', title: '강조', sample: '강조' },
  { id: 'loop', title: '반복', sample: '반복' },
  { id: 'scene', title: '장면', sample: '장면' },
] as const;

type ClipGroup = (typeof CLIP_GROUPS)[number];

function clipGroupId(path: string): ClipGroup['id'] {
  const [segment, ...rest] = path.replace(/^motion\.clip\./, '').split('.');
  const group = rest.length > 0 ? CLIP_GROUPS.find((g) => g.id === segment) : undefined;
  return group?.id ?? 'basic';
}

/** Descriptions read "<이름> 클립 — <설명>"; other wordings fall back to the token key. */
function clipLabel(path: string, description: string | undefined): string {
  const [name, detail] = (description ?? '').split(' 클립 —');
  return detail !== undefined && name ? name : path.replace(/^motion\.clip\./, '');
}

function renderClipCard(
  path: string,
  entry: FlatTokenEntry,
  group: ClipGroup,
  ds: ResolvedDesignSystem,
  editingPath: string | null,
  colors: MotionGalleryColors
): string {
  const cl = entry.resolvedValue as MotionClipValue;
  const isLoop = cl.iterations === 0;
  const restMs = isLoop ? (cl.restIntervalMs ?? 0) : 0;
  const cover = resolveClipCover(cl);
  const hasSheen = (cl.keyframes ?? []).some((kf) => kf.sheenProgress !== undefined);
  return `
    <div class="gdt-motion-card ${editingPath === path ? 'editing' : ''}">
      <div class="gdt-dark-stage gdt-motion-stage gdt-preview-stage" style="background:${colors.canvasHex};">
        <div
          class="gdt-motion-demo-box gdt-clip-sample ${cover ? `is-cover cover-${cover}` : ''}"
          data-clip-box="${escapeHtml(path)}"
          style="background:${colors.cardBg};border:1.5px solid ${colors.accentHex};color:${colors.textHex};"
        >
          ${cover ? '' : `<span>${group.sample}</span>`}
          ${hasSheen ? '<i class="gdt-clip-sheen" data-clip-sheen="1"></i>' : ''}
        </div>
        ${cover ? `<span class="gdt-preview-scale">${CLIP_REFERENCE_STAGE.width}×${CLIP_REFERENCE_STAGE.height} 화면을 축소해 표시</span>` : ''}
        <button
          type="button"
          class="gdt-motion-play-btn"
          data-replay-clip="${escapeHtml(path)}"
          title="클립 재생"
        >${icon('play', 10)}</button>
      </div>
      <button type="button" class="gdt-motion-meta-btn" data-edit-token="${escapeHtml(path)}">
        <div class="row1">
          <strong>${escapeHtml(clipLabel(path, entry.description))}</strong>
          ${path in ds.spec.tokenOverrides ? '<span class="gdt-custom-dot"></span>' : ''}
        </div>
        <code>${escapeHtml(path.replace(/^motion\.clip\./, ''))} · ${cl.durationMs}ms${restMs > 0 ? `+${restMs}ms` : ''} · ${cl.trigger} · ${cl.domain}</code>
      </button>
      ${renderMotionUsageHtml(cl.usage)}
    </div>
  `;
}

export function renderClipGalleryHtml(
  ds: ResolvedDesignSystem,
  editingPath: string | null,
  colors: MotionGalleryColors
): string {
  const clips = Object.entries(ds.tokens).filter(([, entry]) => entry.type === 'motion.clip');
  return `
    <div class="gdt-subblock">
      <div class="gdt-subblock-head">
        <h3>마이크로 모션 클립 (Micro-Motion Clips · 엔진 공용 키프레임)</h3>
      </div>
      ${CLIP_GROUPS.map((group) => {
        const own = clips.filter(([path]) => clipGroupId(path) === group.id);
        if (own.length === 0) return '';
        return `
          <h4 class="gdt-motion-group-title">${group.title} <span>${own.length}</span></h4>
          <div class="gdt-four-col-grid">
            ${own.map(([path, entry]) => renderClipCard(path, entry, group, ds, editingPath, colors)).join('')}
          </div>
        `;
      }).join('')}
    </div>
  `;
}
