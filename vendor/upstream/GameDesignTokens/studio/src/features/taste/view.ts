/**
 * @gdt/studio — Stage 01: Chat-First Concept Brief, Reference Images & 4-Branch Draft Studio
 * Natural AI chat composer (inline image chips + Enter to send) + Beginner Onboarding +
 * Reference-faithful 5-Pillar abbreviated draft comparison & cherry-picking.
 */

import {
  composeDesignSystem,
  draftToProjectSpec,
  type ResolvedDesignSystem,
} from '@gdt/core';
import { compileShapeCss, renderFrameOrnamentsSvg } from '@gdt/renderer-web';
import {
  type ConceptDraft,
  type ConceptDraftSession,
  type DimensionValue,
  type DraftContainerStyle,
  type GameFrameValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type GdtRegistry,
  type ProjectCompositionSpec,
  type ReferenceImageIntent,
} from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import { getFontStack, surfacePatternCss } from '../../shared/token-style.js';
import {
  getActiveCliInfo,
  getCliShortLabel,
  type AiConnectionMode,
  type AiStatusResponse,
  type LocalCliId,
} from '../../app/ai-client.js';

export const REFERENCE_INTENT_ORDER: readonly ReferenceImageIntent[] = [
  'all',
  'color',
  'structure',
  'typography',
  'mood',
];

const INTENT_LABELS: Record<ReferenceImageIntent, string> = {
  all: '전체 참고',
  color: '색감',
  structure: '형태',
  typography: '서체',
  mood: '질감',
};

const CONTAINER_LABELS: Record<DraftContainerStyle, string> = {
  solid: '면 채움',
  outlined: '선 중심',
  glass: '반투명',
  beveled: '입체 베벨',
  hardShadow: '하드 섀도우',
  minimal: '플랫 미니멀',
};

function shapeCss(shape: GameShapeValue): string {
  const s = compileShapeCss(shape);
  return [
    s.borderRadius && `border-radius:${s.borderRadius}`,
    s.clipPath && `clip-path:${s.clipPath}`,
    s.transformSkew && `transform:${s.transformSkew}`,
  ]
    .filter(Boolean)
    .join(';');
}

function renderAbbreviatedComponentBoard(
  ds: ResolvedDesignSystem,
  containerStyle: DraftContainerStyle,
  large = false
): string {
  const c = (path: string, fallback: string) => ds.compiledColors[path]?.hex ?? fallback;
  const rgba = (path: string, fallback: string) => ds.compiledColors[path]?.rgbaCss ?? fallback;
  const dim = (path: string, fb: number) => (ds.tokens[path]?.resolvedValue as DimensionValue | undefined)?.value ?? fb;

  const panelShape = (ds.tokens['shape.panel']?.resolvedValue as GameShapeValue | undefined) ?? {
    silhouette: 'rounded',
    corners: [10, 10, 10, 10],
  };
  const cardShape = (ds.tokens['shape.card']?.resolvedValue as GameShapeValue | undefined) ?? {
    silhouette: 'rounded',
    corners: [8, 8, 8, 8],
  };
  const btnShape = (ds.tokens['shape.button']?.resolvedValue as GameShapeValue | undefined) ?? {
    silhouette: 'rounded',
    corners: [8, 8, 8, 8],
  };
  const panelFrame = ds.tokens['frame.panel']?.resolvedValue as GameFrameValue | undefined;
  const btnFrame = ds.tokens['frame.button']?.resolvedValue as GameFrameValue | undefined;
  const panelSurface = ds.tokens['surface.panel']?.resolvedValue as GameSurfaceValue | undefined;

  const displayFont = getFontStack(ds, 'display');
  const uiFont = getFontStack(ds, 'ui');
  const monoFont = getFontStack(ds, 'mono');
  const headingWeight = Number(ds.tokens['typography.weight.bold']?.resolvedValue ?? 700);
  const spacingMd = dim('spacing.md', 12);
  const gapPx = Math.max(6, Math.min(16, Math.round(spacingMd * 0.72)));
  const padPx = Math.max(10, Math.min(20, Math.round(spacingMd * 1.05)));

  const panelBg = containerStyle === 'glass'
    ? rgba('color.surface.panelGlass', 'rgba(29,36,48,0.74)')
    : containerStyle === 'outlined'
      ? 'transparent'
      : c('color.surface.panel', '#1d2430');
  const cardBg = containerStyle === 'outlined'
    ? 'rgba(128,140,160,0.06)'
    : c('color.surface.card', '#242d3c');
  const border = c('color.border.default', '#3a4658');
  const borderSubtle = rgba('color.border.subtle', 'rgba(148,163,184,0.28)');
  const focusBorder = c('color.border.focus', c('color.accent.primary', '#5b8cff'));
  const textPrimary = c('color.text.primary', '#f4f7fb');
  const textSecondary = c('color.text.secondary', '#a3b1c6');
  const accent = c('color.accent.primary', '#5b8cff');
  const accentSec = c('color.accent.secondary', '#7fd1ae');
  const positive = c('color.accent.positive', '#22c55e');
  const warning = c('color.accent.warning', '#f59e0b');
  const danger = c('color.accent.danger', '#ef4444');
  const onAccent = c('color.text.onAccent', '#ffffff');

  const strokeW = panelFrame?.strokeWidth ?? 1.5;
  const lipDepth = panelFrame?.bottomLipDepth ?? 0;
  const btnLip = btnFrame?.bottomLipDepth ?? 0;
  const shadowOpacity = Number(ds.tokens['material.shadow.opacity']?.resolvedValue ?? 0.35);
  const sheen = panelSurface?.sheenIntensity ?? 0.16;

  // Glossy / tactile top sheen reflection for beveled / glossy 2D RPG styles
  const glossyOverlay =
    sheen > 0.15 && containerStyle !== 'outlined'
      ? `linear-gradient(180deg, rgba(255,255,255,${Math.min(0.45, sheen * 0.95).toFixed(2)}) 0%, rgba(255,255,255,0) 36%)`
      : '';

  const panelShadow =
    containerStyle === 'hardShadow'
      ? `box-shadow: 4px 4px 0 ${border};`
      : containerStyle === 'beveled' && lipDepth > 0
        ? `box-shadow: inset 0 2px 0 rgba(255,255,255,${Math.min(0.65, 0.22 + sheen).toFixed(2)}), 0 ${lipDepth}px 0 rgba(0,0,0,0.34), 0 10px 22px rgba(0,0,0,${(shadowOpacity * 0.55).toFixed(2)});`
        : containerStyle === 'glass'
          ? `backdrop-filter: blur(${panelSurface?.glassBlurPx ?? 12}px); -webkit-backdrop-filter: blur(${panelSurface?.glassBlurPx ?? 12}px); box-shadow: inset 0 1px 0 rgba(255,255,255,${((panelSurface?.sheenIntensity ?? 0.3) * 0.65).toFixed(2)}), 0 10px 24px rgba(0,0,0,${(shadowOpacity * 0.5).toFixed(2)});`
          : containerStyle === 'outlined'
            ? `box-shadow: none;`
            : `box-shadow: inset 0 1px 0 rgba(255,255,255,${(sheen * 0.5).toFixed(2)}), 0 6px 16px rgba(0,0,0,${(shadowOpacity * 0.4).toFixed(2)});`;

  const innerStrokeCss =
    panelFrame?.innerStrokeStyle === 'double'
      ? `outline: 1px solid ${borderSubtle}; outline-offset: -5px;`
      : panelFrame?.innerStrokeStyle === 'stitch' || panelFrame?.innerStrokeStyle === 'dashed'
        ? `outline: 1px dashed ${borderSubtle}; outline-offset: -5px;`
        : panelFrame?.innerStrokeStyle === 'solid'
          ? `outline: 1px solid ${borderSubtle}; outline-offset: -4px;`
          : '';

  const btnSheen =
    sheen > 0.14
      ? `background-image: linear-gradient(180deg, rgba(255,255,255,${Math.min(0.42, sheen * 0.9).toFixed(2)}) 0%, rgba(255,255,255,0) 52%);`
      : '';
  const btnShadow =
    containerStyle === 'hardShadow'
      ? `box-shadow: 3px 3px 0 rgba(0,0,0,0.55); border: ${Math.max(1.5, strokeW)}px solid ${border};`
      : btnLip > 0
        ? `box-shadow: inset 0 1px 0 rgba(255,255,255,${Math.min(0.55, 0.2 + sheen).toFixed(2)}), 0 ${Math.min(btnLip, 5)}px 0 rgba(0,0,0,0.34);`
        : '';

  const patternStyle = panelSurface ? surfacePatternCss(panelSurface) : '';
  const panelBgImage =
    !patternStyle && glossyOverlay ? `background-image:${glossyOverlay};` : patternStyle;

  const isLightCanvas = (ds.compiledColors['color.surface.canvas']?.oklch.l ?? 0.2) >= 0.57;
  const achromaticBackdrop = isLightCanvas ? '#e5e5e5' : '#1c1c1e';
  const trackBg = c('color.surface.canvas', '#141923');

  return `
    <div class="gdt-draft-board ${large ? 'is-large' : ''}" style="background-color:${achromaticBackdrop};color:${textPrimary};font-family:${uiFont};">
      <div
        class="gdt-draft-panel"
        style="background-color:${panelBg};border:${strokeW}px solid ${border};${shapeCss(panelShape)};${panelBgImage}${panelShadow}${innerStrokeCss}padding:${padPx}px;gap:${gapPx}px;"
      >
        ${panelFrame && panelFrame.ornamentKind !== 'none' ? renderFrameOrnamentsSvg(panelFrame, border) : ''}

        <div class="gdt-dp-head" style="border-bottom:1px ${panelFrame?.dividerStyle === 'perforated' ? 'dashed' : 'solid'} ${borderSubtle};padding-bottom:${Math.max(6, gapPx - 2)}px;">
          <div class="gdt-dp-title-wrap">
            <span class="gdt-dp-title" style="font-family:${displayFont};font-weight:${headingWeight};color:${textPrimary};">패널 제목</span>
            <span class="gdt-dp-sub" style="color:${textSecondary};">보조 설명 텍스트</span>
          </div>
          <span class="gdt-dp-stat" style="font-family:${monoFont};color:${accentSec};border:1px solid ${borderSubtle};background:${cardBg};${shapeCss(btnShape)}">
            1,280 / 1,500
          </span>
        </div>

        <div class="gdt-dp-body" style="gap:${gapPx}px;">
          <div class="gdt-dp-list" style="gap:${Math.max(5, gapPx - 3)}px;">
            <div class="gdt-dp-row is-active" style="background:${cardBg};border:${Math.max(1.5, strokeW)}px solid ${focusBorder};${shapeCss(cardShape)};padding:${Math.max(6, Math.round(gapPx * 0.72))}px ${Math.max(8, Math.round(gapPx * 0.9))}px;">
              <div>
                <strong style="color:${textPrimary};">선택된 항목</strong>
                <small style="color:${textSecondary};">보조 정보 · 강조 상태</small>
              </div>
              <span class="gdt-dp-tag" style="font-family:${monoFont};background:${accent};color:${onAccent};${btnSheen}${shapeCss(btnShape)}">선택</span>
            </div>
            <div class="gdt-dp-row" style="background:${cardBg};border:1px solid ${borderSubtle};${shapeCss(cardShape)};padding:${Math.max(6, Math.round(gapPx * 0.72))}px ${Math.max(8, Math.round(gapPx * 0.9))}px;">
              <div>
                <strong style="color:${textPrimary};">기본 항목</strong>
                <small style="color:${textSecondary};">보조 정보 · 기본 상태</small>
              </div>
              <span class="gdt-dp-num" style="font-family:${monoFont};color:${textSecondary};">02</span>
            </div>
          </div>

          <div class="gdt-dp-side" style="background:${cardBg};border:1px solid ${borderSubtle};${shapeCss(cardShape)};padding:${Math.max(8, Math.round(gapPx * 0.85))}px;gap:${Math.max(6, gapPx - 2)}px;">
            <div class="gdt-dp-meter-head">
              <span style="color:${textSecondary};">진행률</span>
              <strong style="font-family:${monoFont};color:${textPrimary};">78%</strong>
            </div>
            <div class="gdt-dp-track" style="background:${trackBg};border:1px solid ${borderSubtle};">
              <div class="gdt-dp-fill" style="width:78%;background:${accent};"></div>
            </div>
            <div class="gdt-dp-status-dots">
              <span style="color:${positive};"><i style="background:${positive};"></i>정상</span>
              <span style="color:${warning};"><i style="background:${warning};"></i>주의</span>
              <span style="color:${danger};"><i style="background:${danger};"></i>경고</span>
            </div>
            <div class="gdt-dp-actions">
              <span class="gdt-dp-btn-primary" style="background-color:${accent};color:${onAccent};${btnSheen}${shapeCss(btnShape)};${btnShadow}">확인</span>
              <span class="gdt-dp-btn-ghost" style="border:1px solid ${border};color:${textPrimary};${shapeCss(btnShape)}">취소</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function sanitizeClientHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(object|embed|meta|link|base)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function sanitizeClientCss(css: string): string {
  return css
    .replace(/<\/style>/gi, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/javascript:/gi, '');
}

const DEFAULT_NOTO_FONT =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap';

function buildSpecimenSrcdoc(draft: ConceptDraft): string {
  const urls = new Set<string>([DEFAULT_NOTO_FONT]);
  for (const rawUrl of draft.fontImports ?? []) {
    const u = String(rawUrl || '').trim();
    if (/^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)\//i.test(u)) {
      urls.add(u);
    }
  }
  const fontLinks = [...urls]
    .map((u) => `<link rel="stylesheet" href="${escapeHtml(u)}" />`)
    .join('\n');
  const safeCss = sanitizeClientCss(draft.previewCss ?? '');
  const safeHtml = sanitizeClientHtml(draft.previewHtml ?? '');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
${fontLinks}
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 640px;
  height: 400px;
  overflow: hidden;
  background: transparent;
  font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
${safeCss}
</style>
</head>
<body>${safeHtml}</body>
</html>`;
}

function renderSpecimenViewport(
  draft: ConceptDraft,
  ds: ResolvedDesignSystem,
  large = false
): string {
  if (draft.previewHtml && draft.previewCss) {
    const srcdoc = buildSpecimenSrcdoc(draft);
    return `
      <div class="gdt-specimen-stage ${large ? 'is-large' : ''}" data-specimen-stage="1">
        <iframe
          class="gdt-specimen-iframe"
          sandbox=""
          scrolling="no"
          title="${escapeHtml(draft.title)}"
          srcdoc="${escapeHtml(srcdoc)}"
        ></iframe>
      </div>
    `;
  }
  return renderAbbreviatedComponentBoard(ds, draft.pillars.shape.containerStyle, large);
}

function getDraftLetter(draft: ConceptDraft, index: number): string {
  const m = draft.title.match(/^([A-Z])\./);
  return m ? m[1]! : String.fromCharCode(65 + (index % 26));
}

function renderConfirmButton(isBusy: boolean): string {
  return `<button type="button" class="gdt-btn primary lg gdt-confirm-draft" data-confirm-draft="1" ${isBusy ? 'disabled' : ''}>
    이 시안으로 확정 ${icon('chevronRight', 14)}
  </button>`;
}

function renderDraftCard(
  draft: ConceptDraft,
  _index: number,
  registry: GdtRegistry,
  project: ProjectCompositionSpec,
  session: ConceptDraftSession,
  isBusy: boolean
): string {
  const ds = composeDesignSystem(registry, draftToProjectSpec(project, draft));
  const isPinned = session.pinnedDraftIds.includes(draft.id);
  const activeId = session.activeDraftId ?? session.pillarSelection.shape ?? session.drafts[0]?.id;
  const isSelected = activeId === draft.id;
  const swatchHexes = [
    ds.compiledColors['color.surface.canvas']?.hex,
    ds.compiledColors['color.surface.panel']?.hex,
    ds.compiledColors['color.accent.primary']?.hex,
    ds.compiledColors['color.accent.secondary']?.hex,
  ].filter((x): x is string => Boolean(x));

  const fontLabel = draft.pillars.typography.displayFamily[0] ?? 'Sans';
  const styleLabel = CONTAINER_LABELS[draft.pillars.shape.containerStyle];
  const densityLabel =
    draft.pillars.spacing.density === 'compact'
      ? '촘촘'
      : draft.pillars.spacing.density === 'airy'
        ? '여유'
        : '표준';

  return `
    <article class="gdt-draft-card ${isSelected ? 'is-whole-selected' : ''}">
      <header class="gdt-draft-card-head">
        <div class="gdt-draft-card-title">
          <h3>${escapeHtml(draft.title)}</h3>
          <span class="gdt-branch-tag">${escapeHtml(draft.branchTag)}</span>
        </div>
        <div class="gdt-draft-card-actions">
          <button
            type="button"
            class="gdt-mini-btn ${isPinned ? 'is-pinned' : ''}"
            data-draft-pin="${escapeHtml(draft.id)}"
            title="다음 채팅 수정 시 이 시안의 디자인 코드를 기준으로 발전시킵니다"
          >
            ${icon('pin', 12)} ${isPinned ? '기준 고정됨' : '기준 고정'}
          </button>
          <button
            type="button"
            class="gdt-mini-btn"
            data-draft-zoom="${escapeHtml(draft.id)}"
            title="이 시안을 큰 화면으로 자세히 보기"
          >
            ${icon('eye', 12)} 크게
          </button>
          ${
            isSelected
              ? renderConfirmButton(isBusy)
              : `<button type="button" class="gdt-btn lg" data-draft-select-all="${escapeHtml(draft.id)}">선택</button>`
          }
        </div>
      </header>

      <div class="gdt-draft-preview-wrap" data-draft-select-all="${escapeHtml(draft.id)}" title="클릭하면 이 시안을 선택합니다">
        ${renderSpecimenViewport(draft, ds, false)}
      </div>

      <div class="gdt-draft-meta">
        <p class="gdt-draft-rationale">${escapeHtml(draft.rationale)}</p>
        ${
          draft.borrowedTraits.length > 0
            ? `<div class="gdt-draft-traits">
                ${draft.borrowedTraits.slice(0, 3).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}
              </div>`
            : ''
        }
      </div>

      <div class="gdt-draft-token-strip" aria-label="${escapeHtml(draft.title)} 추출 토큰 요약">
        <div class="dts-swatches" title="추출된 핵심 팔레트">
          ${swatchHexes.map((h) => `<i class="dot" style="background:${h};" title="${h}"></i>`).join('')}
        </div>
        <span class="dts-chip">${escapeHtml(fontLabel)}</span>
        <span class="dts-chip">${escapeHtml(styleLabel)}</span>
        <span class="dts-chip">${densityLabel}</span>
      </div>
    </article>
  `;
}

function renderChatThreadHtml(opts: {
  session: ConceptDraftSession;
  hasDrafts: boolean;
  aiLabel: string;
}): string {
  const { session, hasDrafts, aiLabel } = opts;
  const bubbles: string[] = [];

  // Assistant welcome message
  bubbles.push(`
    <div class="gdt-chat-msg is-ai">
      <div class="chat-avatar">AI</div>
      <div class="chat-bubble">
        <strong>어떤 게임 UI를 만들고 싶으신가요?</strong>
        <p>만들고 싶은 게임의 장르·플랫폼·분위기나 핵심 인상을 자유롭게 적어주세요. 참고 이미지가 있으면 입력창에 끌어다 놓거나 <code>Ctrl+V</code>로 바로 붙여넣을 수 있습니다.</p>
      </div>
    </div>
  `);

  // Initial user brief bubble (once submitted / drafts exist)
  if (hasDrafts && session.prompt.trim()) {
    bubbles.push(`
      <div class="gdt-chat-msg is-user">
        <div class="chat-bubble">
          ${
            session.references.length > 0
              ? `<div class="chat-bubble-thumbs">
                  ${session.references
                    .map(
                      (r) =>
                        `<span class="cbt-item" title="${escapeHtml(r.name)} (${INTENT_LABELS[r.intent]})">${
                          r.previewUrl ? `<img src="${escapeHtml(r.previewUrl)}" alt="${escapeHtml(r.name)}" />` : ''
                        }</span>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <p>${escapeHtml(session.prompt)}</p>
        </div>
      </div>
    `);

    bubbles.push(`
      <div class="gdt-chat-msg is-ai">
        <div class="chat-avatar">AI</div>
        <div class="chat-bubble">
          <strong>Round 1 · 시안을 준비했어요</strong>
          <p>${escapeHtml(aiLabel)} 기준으로 컨셉에 맞는 시안을 만들었습니다. 오른쪽에서 마음에 드는 시안을 고르거나, 아래 채팅으로 수정 방향을 알려주세요.</p>
        </div>
      </div>
    `);
  }

  // Follow-up refinement bubbles
  for (const fb of session.feedbackHistory) {
    bubbles.push(`
      <div class="gdt-chat-msg is-user">
        <div class="chat-bubble">
          <p>${escapeHtml(fb.note)}</p>
        </div>
      </div>
    `);
    bubbles.push(`
      <div class="gdt-chat-msg is-ai">
        <div class="chat-avatar">AI</div>
        <div class="chat-bubble">
          <strong>Round ${fb.round} · 요청을 반영했어요</strong>
          <p>피드백을 반영해 오른쪽 시안을 업데이트했습니다.</p>
        </div>
      </div>
    `);
  }

  return bubbles.join('');
}

function renderComposerCardHtml(opts: {
  session: ConceptDraftSession;
  hasDrafts: boolean;
  composerValue: string;
  composerPlaceholder: string;
  friendlyAiLabel: string;
  aiReady: boolean;
  isBusy: boolean;
  isHero: boolean;
}): string {
  const {
    session,
    hasDrafts,
    composerValue,
    composerPlaceholder,
    friendlyAiLabel,
    aiReady,
    isBusy,
    isHero,
  } = opts;

  return `
    <div class="gdt-codex-composer ${isHero ? 'is-hero' : 'is-dock'}" id="gdt-ref-dropzone">
      ${
        session.references.length > 0
          ? `<div class="gdt-composer-attachments">
              ${session.references
                .map(
                  (ref) => `
                    <div class="gdt-att-chip">
                      ${ref.previewUrl ? `<img src="${escapeHtml(ref.previewUrl)}" alt="${escapeHtml(ref.name)}" />` : ''}
                      <div class="att-meta">
                        <span class="att-name" title="${escapeHtml(ref.name)}">${escapeHtml(ref.name)}</span>
                        <button
                          type="button"
                          class="att-intent-btn"
                          data-cycle-ref-intent="${escapeHtml(ref.id)}"
                          title="클릭해 참고 범위 변경 (전체 → 색감 → 형태 → 서체 → 질감)"
                        >${INTENT_LABELS[ref.intent]}</button>
                      </div>
                      <button
                        type="button"
                        class="att-del-btn"
                        data-ref-remove="${escapeHtml(ref.id)}"
                        aria-label="이미지 제거"
                      >${icon('close', 10)}</button>
                    </div>
                  `
                )
                .join('')}
            </div>`
          : ''
      }

      ${
        hasDrafts && session.pinnedDraftIds.length > 0
          ? `<div class="gdt-composer-pin-hint">
              ${icon('pin', 11)} 기준 고정된 시안 ${session.pinnedDraftIds.length}개를 중심으로 다음 라운드를 생성합니다
            </div>`
          : ''
      }

      <textarea
        id="gdt-concept-chat-input"
        class="gdt-codex-textarea"
        rows="${isHero ? 3 : 2}"
        placeholder="${escapeHtml(composerPlaceholder)}"
        ${isBusy ? 'disabled' : ''}
      >${escapeHtml(composerValue)}</textarea>

      <div class="gdt-codex-composer-bar">
        <div class="ccb-left">
          <label
            class="gdt-composer-attach-btn"
            for="gdt-ref-file-input"
            title="레퍼런스 이미지 첨부 (최대 4장 · 드래그 또는 Ctrl+V 가능)"
          >
            <input
              type="file"
              id="gdt-ref-file-input"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              hidden
            />
            ${icon('plus', 14)}
            <span>이미지 ${session.references.length > 0 ? `${session.references.length}/4` : '첨부'}</span>
          </label>
          <button
            type="button"
            class="gdt-chat-mode-pill ${aiReady ? 'is-ready' : ''}"
            data-open-ai-modal="1"
            title="클릭하여 AI 연결 방식 변경 또는 설치 가이드 보기"
          >
            <span class="dot"></span>
            ${escapeHtml(friendlyAiLabel)}
          </button>
        </div>

        <div class="ccb-right">
          <button
            type="button"
            class="gdt-btn primary sm gdt-codex-send-btn"
            data-chat-send="1"
            ${isBusy ? 'disabled' : ''}
          >
            ${icon('spark', 13)} ${hasDrafts ? '수정 반영' : '시안 만들기'}
          </button>
        </div>
      </div>
    </div>
  `;
}

/** What the whole way looks like. Stays while the first drafts are made, when a tour would be in the way */
function renderProcessHtml(isDrafting: boolean): string {
  const steps = [
    ['시안 고르기', '시안 4개를 비교해 고르고, 없으면 의견을 적어 다시 받습니다.'],
    ['토큰과 부품', '고른 시안에서 색·글꼴·소리와 함께 쓰는 버튼 같은 부품을 만듭니다.'],
    ['화면 만들기', '인벤토리, 상점처럼 필요한 화면을 고르면 하나씩 만듭니다.'],
    ['보면서 고치기', '고칠 곳을 클릭해 메모하면 AI가 고칩니다.'],
    ['구현 가이드', '개발에 넘길 화면별 구조와 동작을 정리합니다.'],
  ];
  return `
    <section class="gdt-process" aria-label="만드는 순서">
      <ol>
        ${steps.map(([name, text]) => `<li><strong>${name}</strong><span>${text}</span></li>`).join('')}
      </ol>
      <p>${
        isDrafting
          ? '참고 이미지를 더 넣고 싶다면, 시안이 나온 뒤 이미지를 붙여 다시 받을 수 있습니다.'
          : '직접 만든 시안이나 좋아하는 게임 스크린샷이 있으면 입력창에 붙여 주세요. 색감과 모양을 참고해 만듭니다.'
      }</p>
    </section>
  `;
}

export function renderConceptStudioHtml(opts: {
  registry: GdtRegistry;
  project: ProjectCompositionSpec;
  session: ConceptDraftSession;
  feedbackInput: string;
  showMixedPreview: boolean;
  chatHistoryOpen: boolean;
  localMode: boolean;
  canSkipToTokens: boolean;
  aiMode: AiConnectionMode;
  selectedCli: LocalCliId;
  aiStatus: AiStatusResponse | null;
  aiBusyLabel: string | null;
}): string {
  const {
    registry,
    project,
    session,
    feedbackInput,
    showMixedPreview,
    chatHistoryOpen,
    canSkipToTokens,
    aiMode,
    selectedCli,
    aiStatus,
    aiBusyLabel,
  } = opts;
  const hasDrafts = session.drafts.length > 0;
  const activeCli = getActiveCliInfo(aiStatus, selectedCli);
  const isBusy = Boolean(aiBusyLabel);
  const aiReady = (aiMode === 'cli' && Boolean(activeCli)) || aiMode === 'local-engine';

  const friendlyAiLabel =
    aiMode === 'cli' && activeCli
      ? getCliShortLabel(activeCli.id).replace(' CLI', '')
      : aiMode === 'mcp'
        ? '외부 AI'
        : '바로 체험 모드';

  const composerValue = hasDrafts ? feedbackInput : session.prompt;
  const composerPlaceholder = hasDrafts
    ? '색감, 형태, 여백, 분위기 등 수정 방향 입력... (Enter)'
    : '장르, 플랫폼, 분위기 입력 또는 Ctrl+V로 참고 이미지 첨부...';

  const activeDraftId = session.activeDraftId ?? session.pillarSelection.shape ?? session.drafts[0]?.id;
  const activeDraft = session.drafts.find((d) => d.id === activeDraftId) ?? session.drafts[0] ?? null;
  const activeDs = activeDraft ? composeDesignSystem(registry, draftToProjectSpec(project, activeDraft)) : null;
  const turnCount = (hasDrafts ? 1 : 0) + session.feedbackHistory.length;

  // Other work, such as making a screen, can run while there are no drafts
  const isDrafting = isBusy && Boolean(session.aiStatus?.pendingRequest);

  // 1. EMPTY STATE: Minimal centered hero chat landing (zero preset anchoring)
  if (!hasDrafts) {
    return `
      <main class="gdt-codex-shell is-landing">
        <div class="gdt-codex-landing-inner">
          <div class="gdt-codex-hero-head">
            <h1>${isDrafting ? '시안을 준비하고 있어요' : '어떤 게임 UI를 만들고 싶으신가요?'}</h1>
          </div>

          ${renderComposerCardHtml({
            session,
            hasDrafts: false,
            composerValue,
            composerPlaceholder,
            friendlyAiLabel,
            aiReady,
            isBusy,
            isHero: true,
          })}

          ${renderProcessHtml(isDrafting)}

          ${
            canSkipToTokens
              ? `<div class="gdt-codex-skip-row">
                  <button type="button" class="gdt-btn ghost sm" data-goto-stage="2">02 디자인 토큰으로 이동 →</button>
                </div>`
              : ''
          }
        </div>
      </main>
    `;
  }

  // 2. DRAFT COMPARISON STATE: Full-width 4-branch board + centered bottom floating Claude/Codex composer
  const activeColorChips = activeDs
    ? [
        { label: '배경', hex: activeDs.compiledColors['color.surface.canvas']?.hex },
        { label: '패널', hex: activeDs.compiledColors['color.surface.panel']?.hex },
        { label: '카드', hex: activeDs.compiledColors['color.surface.card']?.hex },
        { label: '테두리', hex: activeDs.compiledColors['color.border.default']?.hex },
        { label: '주강조', hex: activeDs.compiledColors['color.accent.primary']?.hex },
        { label: '보조강조', hex: activeDs.compiledColors['color.accent.secondary']?.hex },
      ].filter((x): x is { label: string; hex: string } => Boolean(x.hex))
    : [];

  return `
    <main class="gdt-codex-shell is-workspace">
      <div class="gdt-concept-topbar gdt-codex-topbar">
        <div class="ctb-left">
          <span class="ctb-round">ROUND ${session.round}</span>
          <strong>컨셉 시안 (${session.drafts.length}종)</strong>
          ${
            activeDraft
              ? `<div class="gdt-dock-mix">
                  <span class="dock-label">선택</span>
                  <span class="dock-chip"><b>${escapeHtml(activeDraft.title)}</b></span>
                </div>`
              : ''
          }
          ${
            session.pinnedDraftIds.length > 0
              ? `<span class="ctb-pin-badge">${icon('pin', 11)} 기준 고정 ${session.pinnedDraftIds.length}개</span>`
              : ''
          }
        </div>

        <div class="ctb-right">
          <button
            type="button"
            class="gdt-btn xs ${chatHistoryOpen ? 'active-toggle' : ''}"
            data-toggle-chat-history="1"
            title="지금까지 주고받은 컨셉 대화 기록 열기/접기"
          >
            대화 기록 (${turnCount})
          </button>
          <button
            type="button"
            class="gdt-btn xs ${showMixedPreview ? 'active-toggle' : ''}"
            data-toggle-mixed-preview="1"
          >
            ${icon('eye', 12)} ${showMixedPreview ? `${session.drafts.length}종 비교` : '크게 보기'}
          </button>
          <button
            type="button"
            class="gdt-btn xs ghost"
            data-reset-concept-chat="1"
            title="대화 및 시안을 초기화하고 새 주제로 시작"
          >
            ${icon('rotateCcw', 11)} 새 주제
          </button>
          ${
            aiMode === 'mcp'
              ? `<button
                  type="button"
                  class="gdt-btn xs"
                  data-copy-mcp-materialize="1"
                  title="외부 에이전트에게 토큰 구체화 요청 복사"
                >${icon('copy', 12)} 요청 복사</button>`
              : ''
          }
        </div>
      </div>

      <div class="gdt-concept-scroll gdt-codex-scroll" id="gdt-concept-scroll">
        ${
          showMixedPreview && activeDraft && activeDs
            ? `
              <section class="gdt-mixed-stage">
                <div class="gdt-mixed-head">
                  <div>
                    <span class="gdt-branch-tag">${escapeHtml(activeDraft.branchTag)}</span>
                    <h2>${escapeHtml(activeDraft.title)}</h2>
                    <p class="gdt-mixed-rationale">${escapeHtml(activeDraft.rationale)}</p>
                  </div>
                  <div class="gdt-large-switcher">
                    ${session.drafts
                      .map(
                        (d, idx) => `
                        <button
                          type="button"
                          class="gdt-mini-btn ${d.id === activeDraft.id ? 'is-selected' : ''}"
                          data-draft-zoom="${escapeHtml(d.id)}"
                        >${getDraftLetter(d, idx)}안</button>
                      `
                      )
                      .join('')}
                    <button
                      type="button"
                      class="gdt-mini-btn ${session.pinnedDraftIds.includes(activeDraft.id) ? 'is-pinned' : ''}"
                      data-draft-pin="${escapeHtml(activeDraft.id)}"
                    >${icon('pin', 12)} ${session.pinnedDraftIds.includes(activeDraft.id) ? '기준 고정됨' : '기준 고정'}</button>
                    ${renderConfirmButton(isBusy)}
                  </div>
                </div>
                <div class="gdt-large-specimen-frame">
                  ${renderSpecimenViewport(activeDraft, activeDs, true)}
                </div>
                ${
                  activeColorChips.length > 0
                    ? `<div class="gdt-large-palette-row">
                        ${activeColorChips
                          .map(
                            (ch) => `
                            <div class="glp-chip">
                              <i style="background:${ch.hex};"></i>
                              <span>${ch.label}</span>
                              <code>${ch.hex.toUpperCase()}</code>
                            </div>
                          `
                          )
                          .join('')}
                      </div>`
                    : ''
                }
                <div class="gdt-mixed-spec-strip">
                  <div><span>색상</span><strong>${escapeHtml(activeDraft.pillars.color.summaryLabel)}</strong></div>
                  <div><span>타이포</span><strong>${escapeHtml(activeDraft.pillars.typography.summaryLabel)}</strong></div>
                  <div><span>형태 · 프레임</span><strong>${escapeHtml(activeDraft.pillars.shape.summaryLabel)}</strong></div>
                  <div><span>표면 · 깊이</span><strong>${escapeHtml(activeDraft.pillars.surface.summaryLabel)}</strong></div>
                  <div><span>간격 · 밀도</span><strong>${escapeHtml(activeDraft.pillars.spacing.summaryLabel)}</strong></div>
                </div>
              </section>
            `
            : `
              <div class="gdt-draft-grid gdt-codex-draft-grid">
                ${session.drafts
                  .map((draft, i) => renderDraftCard(draft, i, registry, project, session, isBusy))
                  .join('')}
              </div>
            `
        }
      </div>

      <!-- BOTTOM CENTERED FLOATING CLAUDE/CODEX CHAT DOCK -->
      <div class="gdt-codex-bottom-dock">
        <div class="gdt-codex-dock-inner">
          ${
            chatHistoryOpen
              ? `<div class="gdt-codex-history-popover">
                  <div class="chp-head">
                    <strong>컨셉 대화 기록</strong>
                    <button type="button" class="gdt-icon-btn sm" data-toggle-chat-history="1" aria-label="대화 기록 닫기">${icon('close', 12)}</button>
                  </div>
                  <div class="gdt-chat-thread gdt-codex-thread" id="gdt-chat-thread">
                    ${renderChatThreadHtml({ session, hasDrafts: true, aiLabel: friendlyAiLabel })}
                  </div>
                </div>`
              : ''
          }
          ${renderComposerCardHtml({
            session,
            hasDrafts: true,
            composerValue,
            composerPlaceholder,
            friendlyAiLabel,
            aiReady,
            isBusy,
            isHero: false,
          })}
        </div>
      </div>
    </main>
  `;
}
