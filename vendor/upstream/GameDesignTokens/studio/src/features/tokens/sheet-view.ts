import {
  DEFAULT_DESIGN_TASTE,
  SOUND_MATERIAL_LIST,
  auditMotionSafety,
  resolveSoundMaterialId,
  type ResolvedDesignSystem,
} from '@gdt/core';
import { dampingRatioToBounce, sampleSpringCurve } from '@gdt/director';
import { renderFrameOrnamentsSvg } from '@gdt/renderer-web';
import {
  type CoreTokenPillarId,
  type DimensionValue,
  type DurationValue,
  type GameElevationValue,
  type GameFrameValue,
  type GameInteractionStateValue,
  type GameScrimValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type MotionAccessibilityValue,
  type MotionFeedbackValue,
  type MotionInputProfileValue,
  type MotionLoopValue,
  type MotionPhaseValue,
  type MotionTransitionValue,
  type SituationRecipe,
  type SpringPhysicsValue,
} from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import {
  contrastRatio,
  elevationShadowCss,
  getColorHex,
  getColorRgba,
  getDimPx,
  getFontStack,
  getNumberToken,
  shapeInlineCss,
  surfacePatternCss,
} from '../../shared/token-style.js';
import { renderClipGalleryHtml } from './clip-gallery-view.js';
import { renderSlideOverTokenDrawer } from './drawer-view.js';
import { renderRecipeGalleryHtml } from './recipe-gallery-view.js';

export type CoreTokenSectionId =
  | `core-${CoreTokenPillarId}`
  | 'core-layer'
  | 'core-motion'
  | 'core-audio';

export const CORE_TOKEN_SECTIONS: ReadonlyArray<{
  id: CoreTokenSectionId;
  num: string;
  labelKo: string;
  shortKo: string;
}> = [
  { id: 'core-color', num: '01', labelKo: '색상 · 불투명도', shortKo: '색상' },
  { id: 'core-typography', num: '02', labelKo: '타이포그래피', shortKo: '타이포' },
  { id: 'core-shape', num: '03', labelKo: '형태 · 프레임', shortKo: '형태' },
  { id: 'core-surface', num: '04', labelKo: '표면 · 상태 반응', shortKo: '표면·상태' },
  { id: 'core-spacing', num: '05', labelKo: '간격 · 인체공학', shortKo: '간격' },
  { id: 'core-layer', num: '06', labelKo: '레이어 · 고도 · 분리막', shortKo: '레이어' },
  { id: 'core-motion', num: '07', labelKo: '애니메이션 (In·Loop·Out)', shortKo: '애니메이션' },
  { id: 'core-audio', num: '08', labelKo: '사운드', shortKo: '사운드' },
];

export interface TokenSheetRenderOptions {
  ds: ResolvedDesignSystem;
  recipes: Record<string, SituationRecipe>;
  activeSection: CoreTokenSectionId;
  editingTokenPath: string | null;
}

function renderColorSection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const textPrimary = ds.compiledColors['color.text.primary'];

  const surfaceStack = [
    { path: 'color.surface.canvas', role: '배경', note: '화면 기본 바닥' },
    { path: 'color.surface.inset', role: '오목', note: '입력창 · 슬롯 · 트랙' },
    { path: 'color.surface.panel', role: '패널', note: '기본 컨테이너' },
    { path: 'color.surface.card', role: '카드', note: '항목 · 선택 레이어' },
    { path: 'color.surface.elevated', role: '팝업', note: '모달 · 툴팁 최상단' },
    { path: 'color.surface.hudBackplate', role: '분리막', note: '오버레이 배경 보호막' },
  ] as const;

  const semanticGroups: Array<{
    title: string;
    items: ReadonlyArray<{ path: string; label: string }>;
  }> = [
    {
      title: 'UI 예약 강조 · 상태',
      items: [
        { path: 'color.accent.primary', label: '주요 강조' },
        { path: 'color.accent.secondary', label: '보조 강조' },
        { path: 'color.accent.positive', label: '정상 · 완료' },
        { path: 'color.accent.warning', label: '주의 · 경고' },
        { path: 'color.accent.danger', label: '위험 · 오류' },
      ],
    },
    {
      title: '글자 · 경계선',
      items: [
        { path: 'color.text.primary', label: '기본 글자' },
        { path: 'color.text.secondary', label: '보조 글자' },
        { path: 'color.text.muted', label: '비활성 · 약함' },
        { path: 'color.text.onAccent', label: '강조 위 글자' },
        { path: 'color.border.subtle', label: '약한 경계선' },
        { path: 'color.border.default', label: '기본 경계선' },
        { path: 'color.border.focus', label: '포커스 링' },
      ],
    },
  ];

  const opacityItems = [
    { path: 'opacity.disabled', label: '비활성 (Disabled)' },
    { path: 'opacity.muted', label: '보조 약함 (Muted)' },
    { path: 'opacity.subtle', label: '미세 투명 (Subtle)' },
    { path: 'opacity.overlay', label: '표준 오버레이 (Overlay)' },
  ] as const;

  return `
    <section class="gdt-core-section" id="core-color">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">01</span>
          <h2>색상 · 불투명도</h2>
        </div>
      </header>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>표면 계층 (Surface Stack)</h3>
        </div>
        <div class="gdt-core-surface-grid">
          ${surfaceStack
            .map((item) => {
              const c = ds.compiledColors[item.path];
              const ratio = contrastRatio(textPrimary, c);
              const ink = (c?.oklch.l ?? 0.2) > 0.62 ? '#0f172a' : '#f8fafc';
              const isEditing = editingPath === item.path;
              const isOverridden = item.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-elevation-card ${isEditing ? 'editing' : ''}"
                  data-edit-token="${item.path}"
                >
                  <div class="gdt-elevation-preview" style="background:${c?.rgbaCss ?? '#18202c'};color:${ink};">
                    <span class="role">${item.role}</span>
                    <div class="contrast-chip">${ratio.toFixed(1)}:1</div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${item.note}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${c?.hex.toUpperCase() ?? ''} · α${Math.round((c?.oklch.alpha ?? 1) * 100)}%</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      ${semanticGroups
        .map(
          (grp) => `
          <div class="gdt-subblock">
            <div class="gdt-subblock-head">
              <h3>${grp.title}</h3>
            </div>
            <div class="gdt-core-swatch-grid">
              ${grp.items
                .map((it) => {
                  const c = ds.compiledColors[it.path];
                  const isEditing = editingPath === it.path;
                  const isOverridden = it.path in ds.spec.tokenOverrides;
                  return `
                    <button
                      type="button"
                      class="gdt-swatch-tile ${isEditing ? 'editing' : ''}"
                      data-edit-token="${it.path}"
                    >
                      <div class="gdt-swatch-chip" style="background:${c?.rgbaCss ?? '#334155'};"></div>
                      <div class="gdt-token-meta">
                        <div class="row1">
                          <strong>${it.label}</strong>
                          ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                        </div>
                        <code>${c?.hex.toUpperCase() ?? ''}</code>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        )
        .join('')}

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>불투명도 스케일 (Opacity)</h3>
        </div>
        <div class="gdt-four-col-grid">
          ${opacityItems
            .map((it) => {
              const val = getNumberToken(ds, it.path, 0.8);
              const accent = getColorHex(ds, 'color.accent.primary', '#38bdf8');
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-swatch-tile ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-opacity-checker">
                    <div class="gdt-opacity-fill" style="background:${accent};opacity:${val};"></div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${Math.round(val * 100)}% (${val.toFixed(2)})</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </section>
  `;
}

function renderTypographySection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const displayFont = getFontStack(ds, 'display');
  const uiFont = getFontStack(ds, 'ui');
  const monoFont = getFontStack(ds, 'mono');

  const families = [
    {
      path: 'typography.family.display',
      role: 'Display · 제목 / 강조',
      stack: displayFont,
      sample: '메인 타이틀 · DISPLAY',
    },
    {
      path: 'typography.family.ui',
      role: 'Interface · 본문 / 메뉴',
      stack: uiFont,
      sample: '항목 설명 · 기본 본문 가독성 확인 문구',
    },
    {
      path: 'typography.family.mono',
      role: 'Numeric · 고정폭 수치',
      stack: monoFont,
      sample: '1,280 / 1,500 · 98.4%',
    },
  ] as const;

  const scaleRoles = [
    { key: '2xl', label: 'Display', isDisplay: true, sample: '대표 화면 제목' },
    { key: 'xl', label: 'Title', isDisplay: true, sample: '섹션 · 패널 제목' },
    { key: 'lg', label: 'Heading', isDisplay: false, sample: '서브 헤더 및 그룹 제목' },
    { key: 'md', label: 'Body', isDisplay: false, sample: '기본 본문 텍스트의 줄간격과 자간 가독성을 확인합니다.' },
    { key: 'sm', label: 'Label', isDisplay: false, sample: '보조 라벨 · 상태 안내 8.5초' },
    { key: 'xs', label: 'Caption', isDisplay: false, sample: '메타 정보 · 01 · 보조 캡션' },
  ] as const;

  const lineHeights = [
    { path: 'typography.lineHeight.tight', label: 'tight (밀착)' },
    { path: 'typography.lineHeight.normal', label: 'normal (표준)' },
    { path: 'typography.lineHeight.relaxed', label: 'relaxed (여유)' },
  ] as const;

  const letterSpacings = [
    { path: 'typography.letterSpacing.tight', label: 'tight (조임)' },
    { path: 'typography.letterSpacing.normal', label: 'normal (기본)' },
    { path: 'typography.letterSpacing.wide', label: 'wide (확장)' },
  ] as const;

  return `
    <section class="gdt-core-section" id="core-typography">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">02</span>
          <h2>타이포그래피</h2>
        </div>
      </header>

      <div class="gdt-type-families">
        ${families
          .map((f) => {
            const rawArr = (ds.tokens[f.path]?.resolvedValue as string[]) ?? [];
            const isEditing = editingPath === f.path;
            const isOverridden = f.path in ds.spec.tokenOverrides;
            return `
              <button
                type="button"
                class="gdt-family-card ${isEditing ? 'editing' : ''}"
                data-edit-token="${f.path}"
              >
                <span class="role-tag">${f.role}</span>
                <div class="sample" style="font-family:${f.stack};font-variant-numeric:tabular-nums;">${f.sample}</div>
                <div class="foot">
                  <strong>${escapeHtml(rawArr[0] ?? 'Sans')}${isOverridden ? ' *' : ''}</strong>
                  <span>편집</span>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>역할별 크기 스케일</h3>
        </div>
        <div class="gdt-type-scale-list">
          ${scaleRoles
            .map((r) => {
              const path = `typography.size.${r.key}`;
              const px = getDimPx(ds, path, 16);
              const isEditing = editingPath === path;
              return `
                <button
                  type="button"
                  class="gdt-type-row ${isEditing ? 'editing' : ''}"
                  data-edit-token="${path}"
                >
                  <code class="tok-name">${r.label}</code>
                  <code class="tok-px">${px}px</code>
                  <span
                    class="tok-sample"
                    style="font-family:${r.isDisplay ? displayFont : uiFont};font-size:${Math.min(30, px)}px;font-weight:${r.isDisplay ? 700 : 500};"
                  >
                    ${r.sample}
                  </span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-two-col-layout">
        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>행간 스케일 (Line Height)</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${lineHeights
              .map((it) => {
                const lh = getNumberToken(ds, it.path, 1.4);
                const isEditing = editingPath === it.path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${it.path}"
                  >
                    <code>${it.label}</code>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(100, Math.round(((lh - 0.9) / 1.1) * 100))}%;"></span></div>
                    <strong>${lh.toFixed(2)}×</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>자간 스케일 (Letter Spacing)</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${letterSpacings
              .map((it) => {
                const px = getDimPx(ds, it.path, 0);
                const isEditing = editingPath === it.path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${it.path}"
                  >
                    <code>${it.label}</code>
                    <span style="font-size:12px;letter-spacing:${px}px;color:var(--st-ink-sub);">UI LABEL · 가독성</span>
                    <strong>${px > 0 ? `+${px}` : px}px</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderShapeSection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const canvasHex = getColorHex(ds, 'color.surface.canvas', '#0d121b');
  const panelBg = getColorRgba(ds, 'color.surface.panel', '#1a2230');
  const cardBg = getColorRgba(ds, 'color.surface.card', '#243044');
  const borderDefault = getColorHex(ds, 'color.border.default', '#64748b');
  const accentHex = getColorHex(ds, 'color.accent.primary', '#38bdf8');
  const textHex = getColorHex(ds, 'color.text.primary', '#f8fafc');

  const shapes = [
    { path: 'shape.panel', label: '패널' },
    { path: 'shape.card', label: '카드 · 슬롯' },
    { path: 'shape.button', label: '버튼' },
    { path: 'shape.input', label: '입력창' },
    { path: 'shape.badge', label: '배지 · 게이지' },
  ] as const;

  const frames = [
    { path: 'frame.panel', shapePath: 'shape.panel', label: '패널 프레임', fill: panelBg },
    { path: 'frame.card', shapePath: 'shape.card', label: '카드 프레임', fill: cardBg },
    { path: 'frame.button', shapePath: 'shape.button', label: '버튼 프레임', fill: panelBg },
  ] as const;

  return `
    <section class="gdt-core-section" id="core-shape">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">03</span>
          <h2>형태 언어 · 테두리</h2>
        </div>
      </header>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>실루엣 · 모서리 기하학</h3>
        </div>
        <div class="gdt-five-col-grid">
          ${shapes
            .map((it) => {
              const sh = ds.tokens[it.path]?.resolvedValue as GameShapeValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage" style="background:${canvasHex};">
                    <div
                      style="width:100%;height:56px;background:${panelBg};border:1.5px solid ${borderDefault};color:${textHex};${shapeInlineCss(sh)}display:grid;place-items:center;"
                    >
                      <code style="font-size:11px;color:inherit;">${sh?.silhouette ?? 'rounded'}</code>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${sh?.corners[0] ?? 8}px</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>테두리 · 입체 립 · 코너 장식</h3>
        </div>
        <div class="gdt-three-col-grid">
          ${frames
            .map((it) => {
              const fr = ds.tokens[it.path]?.resolvedValue as GameFrameValue | undefined;
              const sh = ds.tokens[it.shapePath]?.resolvedValue as GameShapeValue | undefined;
              const strokeW = fr?.strokeWidth ?? 1.5;
              const lip = fr?.bottomLipDepth ?? 0;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage" style="background:${canvasHex};padding:14px;">
                    <div
                      style="position:relative;width:100%;height:68px;background:${it.fill};border:${strokeW}px solid ${borderDefault};box-shadow:0 ${lip}px 0 rgba(0,0,0,0.48);color:${textHex};${shapeInlineCss(sh)}display:grid;place-items:center;"
                    >
                      ${renderFrameOrnamentsSvg(fr, accentHex)}
                      <code style="position:relative;font-size:11px;color:inherit;">${fr?.ornamentKind ?? 'none'}</code>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>선 ${strokeW}px · 립 ${lip}px · ${fr?.ornamentKind ?? 'none'}</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </section>
  `;
}

function renderSurfaceSection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const canvasHex = getColorHex(ds, 'color.surface.canvas', '#0d121b');
  const panelBg = getColorRgba(ds, 'color.surface.panel', '#1a2230');
  const cardBg = getColorRgba(ds, 'color.surface.card', '#243044');
  const borderDefault = getColorHex(ds, 'color.border.default', '#64748b');
  const borderFocus = getColorHex(ds, 'color.border.focus', '#38bdf8');
  const accentHex = getColorHex(ds, 'color.accent.primary', '#38bdf8');
  const textHex = getColorHex(ds, 'color.text.primary', '#f8fafc');
  const btnShape = ds.tokens['shape.button']?.resolvedValue as GameShapeValue | undefined;

  const surfaces = [
    { path: 'surface.panel', colorPath: 'color.surface.panel', label: '기본 패널' },
    { path: 'surface.card', colorPath: 'color.surface.card', label: '카드' },
    { path: 'surface.elevated', colorPath: 'color.surface.elevated', label: '팝업 · 모달' },
    { path: 'surface.inset', colorPath: 'color.surface.inset', label: '오목 입력 · 슬롯' },
    { path: 'surface.panelGlass', colorPath: 'color.surface.panelGlass', label: '반투명 글래스' },
  ] as const;

  const stateTokens = [
    { path: 'interaction.hover', label: 'Hover', note: '포인터 진입' },
    { path: 'interaction.pressed', label: 'Pressed', note: '클릭 침강' },
    { path: 'interaction.focused', label: 'Focused', note: '키·패드 포커스' },
    { path: 'interaction.selected', label: 'Selected', note: '활성 선택' },
    { path: 'interaction.disabled', label: 'Disabled', note: '비활성 감쇄' },
  ] as const;

  const bevels = ['flat', 'subtle', 'raised', 'deep'] as const;
  const strokes = ['hairline', 'thin', 'medium', 'bold'] as const;

  return `
    <section class="gdt-core-section" id="core-surface">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">04</span>
          <h2>표면 · 재질 · 상태 반응</h2>
        </div>
      </header>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>표면 재질 성격</h3>
        </div>
        <div class="gdt-five-col-grid">
          ${surfaces
            .map((it) => {
              const sf = ds.tokens[it.path]?.resolvedValue as GameSurfaceValue | undefined;
              const fillCss = getColorRgba(ds, it.colorPath, panelBg);
              const patCss = surfacePatternCss(sf);
              const sheen = sf?.sheenIntensity ?? 0;
              const blur = sf?.glassBlurPx ?? 0;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage" style="background:${canvasHex};">
                    <div
                      style="width:100%;height:62px;border-radius:6px;background-color:${fillCss};${patCss}border:1px solid ${borderDefault};box-shadow:inset 0 1.5px 0 rgba(255,255,255,${Math.min(0.65, sheen * 1.4).toFixed(2)});${blur > 0 ? `backdrop-filter:blur(${blur}px);` : ''}color:${textHex};display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;"
                    >
                      <code style="font-size:11px;color:inherit;">${sf?.pattern.kind ?? 'none'}</code>
                      <span style="font-size:10px;opacity:0.78;font-family:var(--font-mono);">광택 ${Math.round(sheen * 100)}%${blur > 0 ? ` · 블러 ${blur}px` : ''}</span>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${it.path}</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>인터랙션 상태 반응 델타 (5-State Reaction)</h3>
        </div>
        <div class="gdt-five-col-grid">
          ${stateTokens
            .map((it) => {
              const st = ds.tokens[it.path]?.resolvedValue as GameInteractionStateValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              const brightness = Math.max(0.55, Math.min(1.4, 1 + (st?.lightnessDelta ?? 0) * 2.2));
              const sat = st?.saturationScale ?? 1;
              const ringCss =
                st && st.ringWidthPx > 0
                  ? `outline:${st.ringWidthPx}px solid ${borderFocus};outline-offset:${st.ringOffsetPx}px;`
                  : '';
              const glowCss =
                st && st.glowIntensity > 0.02
                  ? `box-shadow:0 0 ${Math.round(st.glowIntensity * 18)}px ${accentHex}${Math.round(st.glowIntensity * 120)
                      .toString(16)
                      .padStart(2, '0')};`
                  : '';
              const borderCol = st && st.borderBoost >= 0.7 ? borderFocus : borderDefault;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage" style="background:${canvasHex};min-height:74px;">
                    <div
                      style="padding:7px 14px;background:${cardBg};border:1.5px solid ${borderCol};color:${textHex};${shapeInlineCss(btnShape)}font-size:11.5px;font-weight:600;transform:translateY(${st?.offsetYPx ?? 0}px) scale(${st?.scale ?? 1});filter:brightness(${brightness.toFixed(2)}) saturate(${sat.toFixed(2)});opacity:${st?.opacity ?? 1};${ringCss}${glowCss}"
                    >
                      ${it.label}
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.note}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>×${(st?.scale ?? 1).toFixed(2)} · ΔY${st?.offsetYPx ?? 0}px · ΔL${(st?.lightnessDelta ?? 0) >= 0 ? '+' : ''}${Math.round((st?.lightnessDelta ?? 0) * 100)}%</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-two-col-layout">
        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>입체 깊이 스케일</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${bevels
              .map((key) => {
                const path = `material.bevel.${key}`;
                const px = (ds.tokens[path]?.resolvedValue as DimensionValue | undefined)?.value ?? 0;
                const isEditing = editingPath === path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${path}"
                  >
                    <code>${key}</code>
                    <div class="bevel-preview-pill" style="box-shadow:0 ${px}px 0 rgba(15,23,42,0.45);">입체감</div>
                    <strong>${px}px</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>외곽선 굵기 스케일</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${strokes
              .map((key) => {
                const path = `material.stroke.${key}`;
                const px = (ds.tokens[path]?.resolvedValue as DimensionValue | undefined)?.value ?? 1;
                const isEditing = editingPath === path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${path}"
                  >
                    <code>${key}</code>
                    <div style="width:100%;height:0;border-top:${px}px solid var(--st-ink);"></div>
                    <strong>${px}px</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderSpacingSection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const spacingKeys = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
  const controlMetrics = [
    { path: 'sizing.control.sm', label: '소형 컨트롤' },
    { path: 'sizing.control.md', label: '기본 컨트롤' },
    { path: 'sizing.control.lg', label: '대형 컨트롤' },
    { path: 'sizing.icon.md', label: '기본 아이콘' },
    { path: 'sizing.slot.md', label: '그리드 슬롯' },
  ] as const;

  const ergo = ds.ergonomics;

  return `
    <section class="gdt-core-section" id="core-spacing">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">05</span>
          <h2>간격 · 인체공학</h2>
        </div>
      </header>

      <div class="gdt-two-col-layout">
        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>여백 스케일 (5단계)</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${spacingKeys
              .map((k) => {
                const path = `spacing.${k}`;
                const px = getDimPx(ds, path, 8);
                const isEditing = editingPath === path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${path}"
                  >
                    <code>${k}</code>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(220, px * 4)}px;"></span></div>
                    <strong>${px}px</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>컨트롤 · 슬롯 기준 크기</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${controlMetrics
              .map((it) => {
                const px = getDimPx(ds, it.path, 40);
                const isEditing = editingPath === it.path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${it.path}"
                  >
                    <code>${it.label}</code>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(220, px * 2.4)}px;"></span></div>
                    <strong>${px}px</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="gdt-ergo-strip">
        <div class="gdt-ergo-chip">
          <span>현재 폼팩터</span>
          <strong>${escapeHtml(ergo.name)}</strong>
        </div>
        <div class="gdt-ergo-chip">
          <span>최소 글자 크기</span>
          <strong>${ergo.minFontPx}px</strong>
        </div>
        <div class="gdt-ergo-chip">
          <span>최소 히트 타겟</span>
          <strong>${ergo.minHitTargetPx}px</strong>
        </div>
        <div class="gdt-ergo-chip">
          <span>안전 여백 (Safe Margin)</span>
          <strong>${ergo.safeMarginPx.top} / ${ergo.safeMarginPx.end} / ${ergo.safeMarginPx.bottom} / ${ergo.safeMarginPx.start}px</strong>
        </div>
      </div>
    </section>
  `;
}

function renderLayerSection(ds: ResolvedDesignSystem, editingPath: string | null): string {
  const canvasHex = getColorHex(ds, 'color.surface.canvas', '#0d121b');
  const panelBg = getColorRgba(ds, 'color.surface.panel', '#1a2230');
  const elevatedBg = getColorRgba(ds, 'color.surface.elevated', '#263248');
  const borderDefault = getColorHex(ds, 'color.border.default', '#64748b');
  const textHex = getColorHex(ds, 'color.text.primary', '#f8fafc');
  const accentHex = getColorHex(ds, 'color.accent.primary', '#38bdf8');

  const layers = [
    { path: 'layer.hud', label: 'L0 · HUD', role: '상시 오버레이 정보' },
    { path: 'layer.panel', label: 'L1 · Panel', role: '기본 화면 · 메뉴' },
    { path: 'layer.floating', label: 'L2 · Floating', role: '드롭다운 · 팝오버' },
    { path: 'layer.modal', label: 'L3 · Modal', role: '확인 창 · 설정 모달' },
    { path: 'layer.toast', label: 'L4 · Toast', role: '비차단 알림 배너' },
    { path: 'layer.tooltip', label: 'L5 · Tooltip', role: '포인터 · 포커스 툴팁' },
    { path: 'layer.critical', label: 'L6 · Critical', role: '시스템 긴급 경고' },
  ] as const;

  const elevations = [
    { path: 'elevation.0', label: 'E0 · Flat' },
    { path: 'elevation.1', label: 'E1 · Card' },
    { path: 'elevation.2', label: 'E2 · Panel' },
    { path: 'elevation.3', label: 'E3 · Floating' },
    { path: 'elevation.4', label: 'E4 · Modal' },
  ] as const;

  const scrims = [
    { path: 'scrim.light', label: 'Light Scrim', note: '서브메뉴 · 사이드 패널' },
    { path: 'scrim.medium', label: 'Medium Scrim', note: '표준 모달 · 설정 창' },
    { path: 'scrim.heavy', label: 'Heavy Scrim', note: '긴급 경고 · 배경 차단' },
  ] as const;

  return `
    <section class="gdt-core-section" id="core-layer">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">06</span>
          <h2>레이어 · 고도 · 분리막</h2>
        </div>
      </header>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>Z-레이어 계층 규격 (Z-Index Hierarchy)</h3>
        </div>
        <div class="gdt-ruler-stack">
          ${layers
            .map((it) => {
              const z = Math.round(getNumberToken(ds, it.path, 100));
              const isEditing = editingPath === it.path;
              return `
                <button
                  type="button"
                  class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <code>${it.label}</code>
                  <div class="gdt-layer-bar-wrap">
                    <span class="gdt-layer-role">${it.role}</span>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(100, Math.round((z / 900) * 100))}%;"></span></div>
                  </div>
                  <strong>z-${z}</strong>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>고도 그림자 스케일 (Elevation)</h3>
        </div>
        <div class="gdt-five-col-grid">
          ${elevations
            .map((it) => {
              const el = ds.tokens[it.path]?.resolvedValue as GameElevationValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage" style="background:${canvasHex};min-height:80px;">
                    <div
                      style="width:82%;height:46px;border-radius:6px;background:${elevatedBg};border:1px solid ${borderDefault};box-shadow:${elevationShadowCss(el)};color:${textHex};display:grid;place-items:center;"
                    >
                      <code style="font-size:10.5px;color:inherit;">${el?.hardEdge ? 'hard' : `blur ${el?.blurPx ?? 0}px`}</code>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>Y${el?.offsetY ?? 0}px · α${Math.round((el?.opacity ?? 0) * 100)}%</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>배경 분리막 (Backdrop Scrim)</h3>
        </div>
        <div class="gdt-three-col-grid">
          ${scrims
            .map((it) => {
              const sc = ds.tokens[it.path]?.resolvedValue as GameScrimValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-scrim-stage" style="background:linear-gradient(135deg, ${panelBg}, ${accentHex}55, ${canvasHex});">
                    <div class="gdt-scrim-under-bars">
                      <span style="background:${textHex}66;"></span>
                      <span style="background:${accentHex}aa;width:62%;"></span>
                      <span style="background:${textHex}44;width:44%;"></span>
                    </div>
                    <div
                      class="gdt-scrim-overlay"
                      style="background:rgba(0,0,0,${(sc?.dimOpacity ?? 0.5).toFixed(2)});backdrop-filter:blur(${sc?.blurPx ?? 0}px);"
                    >
                      <div class="gdt-scrim-mini-modal" style="background:${elevatedBg};border:1px solid ${borderDefault};color:${textHex};">
                        Modal
                      </div>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${it.note} · dim ${Math.round((sc?.dimOpacity ?? 0) * 100)}% · blur ${sc?.blurPx ?? 0}px</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </section>
  `;
}

function renderSpringSparklineSvg(sp: SpringPhysicsValue, strokeHex: string): string {
  const sampled = sampleSpringCurve(sp, 22);
  const w = 136;
  const h = 42;
  const pts = sampled.points
    .map((p) => {
      const x = 4 + p.t * (w - 8);
      const y = h - 6 - Math.max(-0.1, Math.min(1.25, p.value)) * (h - 14);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const y1 = h - 6 - 1.0 * (h - 14);
  return `
    <svg viewBox="0 0 ${w} ${h}" class="gdt-spring-spark" aria-hidden="true">
      <line x1="4" y1="${y1.toFixed(1)}" x2="${w - 4}" y2="${y1.toFixed(1)}" stroke="rgba(148,163,184,0.32)" stroke-dasharray="3 3" stroke-width="1" />
      <polyline fill="none" stroke="${strokeHex}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
    </svg>
  `;
}

function renderMotionSection(
  ds: ResolvedDesignSystem,
  recipes: Record<string, SituationRecipe>,
  editingPath: string | null
): string {
  const motionWeight = ds.spec.vibeMacros?.motionWeight ?? 0.5;
  const activePresetId =
    motionWeight <= 0.34 ? 'snappy' : motionWeight >= 0.68 ? 'weighty' : 'balanced';

  const canvasHex = getColorHex(ds, 'color.surface.canvas', '#0d121b');
  const cardBg = getColorRgba(ds, 'color.surface.card', '#243044');
  const borderDefault = getColorHex(ds, 'color.border.default', '#64748b');
  const accentHex = getColorHex(ds, 'color.accent.primary', '#38bdf8');
  const textHex = getColorHex(ds, 'color.text.primary', '#f8fafc');
  const galleryColors = { canvasHex, cardBg, accentHex, textHex };
  const safety = auditMotionSafety(ds);

  const feelPresets = [
    {
      id: 'snappy',
      title: '경쾌 · 즉각',
      desc: '짧은 반응 시간과 절제된 탄성 · 빠른 메뉴 전환과 민첩한 조작감',
      metrics: '반응 빠름 · 탄성 낮음 · 맑은 톤',
    },
    {
      id: 'balanced',
      title: '표준 균형',
      desc: '범용 UI 기준 타이밍과 자연스러운 스프링 · 대부분의 프로젝트 기본값',
      metrics: '반응 표준 · 탄성 균형 · 중립 톤',
    },
    {
      id: 'weighty',
      title: '묵직 · 시네마틱',
      desc: '여유 있는 감속과 깊은 울림 · 존재감 있는 전환과 확정 연출',
      metrics: '반응 묵직 · 탄성 강함 · 따뜻한 톤',
    },
  ] as const;

  const springMatrix = [
    { path: 'motion.spring.spatialFast', label: 'Spatial · Fast', role: '고빈도 위치·포커스 이동' },
    { path: 'motion.spring.spatialDefault', label: 'Spatial · Default', role: '일반 패널·카드 배치' },
    { path: 'motion.spring.spatialSlow', label: 'Spatial · Slow', role: '대형 모달·컨테이너 전환' },
    { path: 'motion.spring.expressive', label: 'Expressive · 강조', role: '주요 화면 전환·보상 강조' },
    { path: 'motion.spring.effectsFast', label: 'Effects · Fast', role: '즉각 투명도·호버 색변화' },
    { path: 'motion.spring.effectsDefault', label: 'Effects · Default', role: '표준 페이드·스크림 전환' },
    { path: 'motion.spring.effectsSlow', label: 'Effects · Slow', role: '서서히 감쇠하는 배경 연출' },
    { path: 'motion.spring.productive', label: 'Productive · 실무', role: '반복 입력·목록 탐색' },
  ] as const;

  const phaseCards = [
    { path: 'motion.in.panel', phase: 'in', label: 'In · 패널 진입', role: '화면·컨테이너 등장' },
    { path: 'motion.in.modal', phase: 'in', label: 'In · 모달 팝인', role: '다이얼로그 집중 진입' },
    { path: 'motion.in.item', phase: 'in', label: 'In · 목록 스태거', role: '예산 상한 포함 순차 등장' },
    { path: 'motion.out.panel', phase: 'out', label: 'Out · 패널 퇴장', role: '진입보다 빠른 정리' },
    { path: 'motion.out.modal', phase: 'out', label: 'Out · 모달 닫힘', role: '즉각적인 조작 복귀' },
    { path: 'motion.out.item', phase: 'out', label: 'Out · 항목 퇴장', role: '스태거 0 · 즉시 해제' },
  ] as const;

  const loopCards = [
    {
      path: 'motion.loop.ambient',
      kind: 'ambient',
      label: 'Loop · Ambient (상시 호흡)',
      role: '무조작 상태의 저주파 배경·쉬머 순환',
    },
    {
      path: 'motion.loop.focus',
      kind: 'focus',
      label: 'Loop · Focus (포커스 유지)',
      role: '선택·포커스 대상의 테두리/글로우 맥동',
    },
    {
      path: 'motion.loop.attention',
      kind: 'attention',
      label: 'Loop · Attention (주의 환기)',
      role: '미확인 알림·핵심 CTA의 휴지기 포함 펄스',
    },
  ] as const;

  const transitionCards = [
    {
      path: 'motion.transition.lateralPeer',
      label: '동위 탭 전환 (Lateral Peer)',
      role: '동일 계층 좌우 이동 · 중첩 교차',
    },
    {
      path: 'motion.transition.hierarchicalPush',
      label: '계층 진입·복귀 (Hierarchical Push)',
      role: '하위 상세 진입 · 축 이동 + 미세 깊이 스케일',
    },
    {
      path: 'motion.transition.sharedContainer',
      label: '공유 컨테이너 변형 (Shared Container)',
      role: '카드→상세 기하 연속 모핑',
    },
    {
      path: 'motion.transition.overlayModal',
      label: '상위 레이어 모달 (Overlay Modal)',
      role: '배경 유지 + 상위 레이어 독립 진입',
    },
  ] as const;

  const feedbackCards = [
    { path: 'motion.feedback.holdConfirm', label: '길게 눌러 확정 (Hold Guard)', unitNote: '확정 / 롤백' },
    { path: 'motion.feedback.valueDelta', label: '수치 변화 추적 (Value Delta)', unitNote: '트레일 / 롤링' },
    { path: 'motion.feedback.loadingCrossfade', label: '로딩 교차 페이드 (Crossfade)', unitNote: '전환 / 쉬머 주기' },
    { path: 'motion.feedback.boundaryResistance', label: '경계 탄성 저항 (Rubber-Band)', unitNote: '복원 / 감쇠' },
    { path: 'motion.feedback.repeatDamping', label: '연타 감쇠 (Repeat Damping)', unitNote: '감지 창 / 회복' },
  ] as const;

  const inputProfiles = [
    { path: 'motion.input.pointer', label: 'Pointer (마우스 · 키보드)', role: '호버 활성 · 최소 변위 · 즉각 반응' },
    { path: 'motion.input.gamepad', label: 'Gamepad (패드 · D-Pad)', role: '이동 포커스 링 · 뚜렷한 시선 추적' },
    { path: 'motion.input.touch', label: 'Touch (모바일 · 터치)', role: '호버 없음 · 확실한 눌림 압축 피드백' },
  ] as const;

  const a11yPolicy = ds.tokens['motion.accessibility.policy']?.resolvedValue as
    | MotionAccessibilityValue
    | undefined;

  const durationItems = [
    { path: 'motion.duration.instant', label: '즉시 (instant)' },
    { path: 'motion.duration.fast', label: '빠름 (fast)' },
    { path: 'motion.duration.normal', label: '표준 (normal)' },
    { path: 'motion.duration.deliberate', label: '여유 (deliberate)' },
    { path: 'motion.duration.dramatic', label: '강조 (dramatic)' },
  ] as const;

  const springItems = [
    { path: 'motion.spring.snappy', label: 'snappy · 즉각 반응' },
    { path: 'motion.spring.ui', label: 'ui · 일반 UI 전환' },
    { path: 'motion.spring.bouncy', label: 'bouncy · 탄성 강조' },
    { path: 'motion.spring.heavy', label: 'heavy · 묵직한 안착' },
  ] as const;

  return `
    <section class="gdt-core-section" id="core-motion">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">07</span>
          <h2>애니메이션 · 범용 UX 모션 문법</h2>
        </div>
      </header>

      <div class="gdt-safety-strip ${safety.errorCount > 0 ? 'has-error' : safety.warningCount > 0 ? 'has-warn' : 'is-pass'}">
        <div class="gdt-safety-head">
          <div>
            <strong>모션 안전성 · 인체공학 자동 감사 (6항목)</strong>
            <span>Unreal · Unity · Godot · Web 공통 기준 (XAG 117/118 · WCAG 2.3 · Spatial/Effects 분리)</span>
          </div>
          <span class="gdt-safety-badge ${safety.errorCount > 0 ? 'err' : safety.warningCount > 0 ? 'warn' : 'ok'}">
            ${safety.errorCount > 0 ? `오류 ${safety.errorCount}` : safety.warningCount > 0 ? `경고 ${safety.warningCount}` : '전체 통과'}
          </span>
        </div>
        <div class="gdt-safety-checks">
          ${safety.checks
            .map(
              (chk) => `
                <button
                  type="button"
                  class="gdt-safety-pill ${chk.status}"
                  data-edit-token="${chk.targetPath}"
                  title="${escapeHtml(chk.detail)} (클릭하여 관련 토큰 편집)"
                >
                  <span class="dot"></span>
                  <strong>${escapeHtml(chk.label)}</strong>
                  <code>${escapeHtml(chk.standard)}</code>
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>인터랙션 감각 프리셋</h3>
        </div>
        <div class="gdt-feel-preset-grid">
          ${feelPresets
            .map(
              (preset) => `
                <button
                  type="button"
                  class="gdt-feel-preset-card ${activePresetId === preset.id ? 'active' : ''}"
                  data-apply-feel-preset="${preset.id}"
                >
                  <div class="gdt-feel-preset-head">
                    <strong>${preset.title}</strong>
                    <span class="gdt-feel-preset-tag">${activePresetId === preset.id ? '적용 중' : '선택'}</span>
                  </div>
                  <p>${preset.desc}</p>
                  <small>${preset.metrics}</small>
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>Spatial vs. Effects 스프링 매트릭스 · Productive / Expressive</h3>
        </div>
        <div class="gdt-four-col-grid">
          ${springMatrix
            .map((it) => {
              const sp = (ds.tokens[it.path]?.resolvedValue as SpringPhysicsValue | undefined) ?? {
                responseMs: 240,
                dampingRatio: 0.82,
                domain: 'spatial',
              };
              const isEffects = sp.domain === 'effects' || it.path.includes('effects');
              const bounce = isEffects ? 0 : (sp.bounce ?? dampingRatioToBounce(sp.dampingRatio));
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              const curveColor = isEffects ? '#38bdf8' : '#f59e0b';
              return `
                <div class="gdt-motion-card ${isEditing ? 'editing' : ''}">
                  <div class="gdt-dark-stage gdt-spring-stage" style="background:${canvasHex};">
                    ${renderSpringSparklineSvg(sp, curveColor)}
                    <div class="gdt-spring-track">
                      <span
                        class="gdt-spring-dot"
                        data-spring-dot="${it.path}"
                        style="background:${curveColor};"
                      ></span>
                    </div>
                    <button
                      type="button"
                      class="gdt-motion-play-btn"
                      data-replay-spring="${it.path}"
                      title="스프링 물리 곡선 재생"
                    >${icon('play', 10)}</button>
                  </div>
                  <button type="button" class="gdt-motion-meta-btn" data-edit-token="${it.path}">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${sp.responseMs}ms · B${bounce.toFixed(2)} · ζ${sp.dampingRatio.toFixed(2)}</code>
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>진입 · 퇴장 전환 (In / Out · 스태거 예산 &amp; 퇴장 비대칭)</h3>
        </div>
        <div class="gdt-three-col-grid">
          ${phaseCards
            .map((it) => {
              const ph = ds.tokens[it.path]?.resolvedValue as MotionPhaseValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              const dur = ph?.durationMs ?? 200;
              const offY = ph?.offsetYPx ?? 10;
              const sc = ph?.scaleFrom ?? 0.96;
              const bz = ph?.easing ? `cubic-bezier(${ph.easing.join(',')})` : 'ease-out';
              const stagInfo =
                ph?.staggerMs && ph.staggerMs > 0
                  ? ` · +${ph.staggerMs}ms${ph.maxTotalStaggerMs ? ` (≤${ph.maxTotalStaggerMs}ms ${ph.staggerCurve ?? 'linear'})` : ''}`
                  : '';
              return `
                <div class="gdt-motion-card ${isEditing ? 'editing' : ''}">
                  <div class="gdt-dark-stage gdt-motion-stage" style="background:${canvasHex};">
                    <div
                      class="gdt-motion-demo-box"
                      data-phase-box="${it.path}"
                      data-phase-dir="${it.phase}"
                      data-phase-dur="${dur}"
                      data-phase-y="${offY}"
                      data-phase-scale="${sc}"
                      data-phase-ease="${bz}"
                      style="background:${cardBg};border:1.5px solid ${it.phase === 'in' ? accentHex : borderDefault};color:${textHex};"
                    >
                      <span>${it.phase.toUpperCase()}</span>
                    </div>
                    <button
                      type="button"
                      class="gdt-motion-play-btn"
                      data-replay-phase="${it.path}"
                      title="전환 애니메이션 재생"
                    >${icon('play', 10)}</button>
                  </div>
                  <button type="button" class="gdt-motion-meta-btn" data-edit-token="${it.path}">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${dur}ms · Y${offY}px · ×${sc.toFixed(2)}${stagInfo}</code>
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>자율 반복 루프 (Autonomous Loop · 비조작 상시 연출)</h3>
        </div>
        <div class="gdt-three-col-grid">
          ${loopCards
            .map((it) => {
              const lp = ds.tokens[it.path]?.resolvedValue as MotionLoopValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              const totalMs = (lp?.periodMs ?? 2000) + (lp?.restIntervalMs ?? 0);
              const hz = 1000 / Math.max(1, totalMs);
              const timingFn =
                lp?.waveform === 'stepped'
                  ? 'steps(4, end)'
                  : lp?.waveform === 'pulse'
                    ? 'cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'ease-in-out';
              return `
                <button
                  type="button"
                  class="gdt-specimen-box ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-dark-stage gdt-motion-stage" style="background:${canvasHex};">
                    <div
                      class="gdt-loop-demo-box gdt-loop-${it.kind}"
                      style="background:${cardBg};border:1.5px solid ${accentHex};color:${textHex};--loop-dur:${totalMs}ms;--loop-amp:${lp?.amplitude ?? 0.4};--loop-ease:${timingFn};--loop-accent:${accentHex};"
                    >
                      <span>${it.kind.toUpperCase()}</span>
                    </div>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${hz.toFixed(2)}Hz · ${lp?.periodMs ?? 1800}ms${lp?.restIntervalMs ? `+${lp.restIntervalMs}ms` : ''} · ${lp?.waveform ?? 'sine'} · 축소:${lp?.reducedMotionFallback ?? 'static'}</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>화면 전환 토폴로지 · 중간 입력 인터럽트 정책</h3>
        </div>
        <div class="gdt-four-col-grid">
          ${transitionCards
            .map((it) => {
              const tr = ds.tokens[it.path]?.resolvedValue as MotionTransitionValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <div class="gdt-motion-card ${isEditing ? 'editing' : ''}">
                  <div class="gdt-dark-stage gdt-topo-stage" style="background:${canvasHex};">
                    <div class="gdt-topo-boxes" data-topo-stage="${it.path}">
                      <div class="gdt-topo-panel is-out" style="background:${cardBg};border:1px solid ${borderDefault};color:${textHex};">A</div>
                      <div class="gdt-topo-panel is-in" style="background:${cardBg};border:1.5px solid ${accentHex};color:${textHex};">B</div>
                    </div>
                    <button
                      type="button"
                      class="gdt-motion-play-btn"
                      data-replay-transition="${it.path}"
                      title="전환 토폴로지 미리보기"
                    >${icon('play', 10)}</button>
                  </div>
                  <button type="button" class="gdt-motion-meta-btn" data-edit-token="${it.path}">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>${tr?.interruptPolicy ?? 'retarget'} · 중첩 ${Math.round((tr?.overlapRatio ?? 0.5) * 100)}% · 이동 ${tr?.travelPx ?? 0}px</code>
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>상호작용 안전장치 · 수치 델타 마이크로 연출</h3>
        </div>
        <div class="gdt-five-col-grid">
          ${feedbackCards
            .map((it) => {
              const fb = ds.tokens[it.path]?.resolvedValue as MotionFeedbackValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box gdt-feedback-spec ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-feedback-kpi">
                    <strong>${fb?.durationMs ?? 0}ms</strong>
                    <span>보조 ${fb?.secondaryDurationMs ?? 0}ms</span>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>계수 ${Math.round((fb?.factor ?? 0) * 100)}% · 하한 ${(fb?.minScale ?? 1).toFixed(2)}×${fb?.maxUpdateHz ? ` · ${fb.maxUpdateHz}Hz` : ''}</code>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>입력 장치별 모션 스케일 · 접근성 안전 정책</h3>
        </div>
        <div class="gdt-four-col-grid">
          ${inputProfiles
            .map((it) => {
              const ip = ds.tokens[it.path]?.resolvedValue as MotionInputProfileValue | undefined;
              const isEditing = editingPath === it.path;
              const isOverridden = it.path in ds.spec.tokenOverrides;
              return `
                <button
                  type="button"
                  class="gdt-specimen-box gdt-feedback-spec ${isEditing ? 'editing' : ''}"
                  data-edit-token="${it.path}"
                >
                  <div class="gdt-feedback-kpi">
                    <strong>${Math.round((ip?.motionScale ?? 1) * 100)}%</strong>
                    <span>포커스 이동 ${ip?.focusTravelMs ?? 0}ms</span>
                  </div>
                  <div class="gdt-token-meta">
                    <div class="row1">
                      <strong>${it.label}</strong>
                      ${isOverridden ? '<span class="gdt-custom-dot"></span>' : ''}
                    </div>
                    <code>호버 ${Math.round((ip?.hoverWeight ?? 0) * 100)}% · 눌림 ×${(ip?.pressScaleWeight ?? 1).toFixed(2)}</code>
                  </div>
                </button>
              `;
            })
            .join('')}
          <button
            type="button"
            class="gdt-specimen-box gdt-feedback-spec ${editingPath === 'motion.accessibility.policy' ? 'editing' : ''}"
            data-edit-token="motion.accessibility.policy"
          >
            <div class="gdt-feedback-kpi">
              <strong>≤ ${(a11yPolicy?.maxFlashHz ?? 3.0).toFixed(1)}Hz</strong>
              <span>축소 페이드 ${a11yPolicy?.reducedCrossfadeMs ?? 150}ms</span>
            </div>
            <div class="gdt-token-meta">
              <div class="row1">
                <strong>접근성 · 안전 정책</strong>
                ${'motion.accessibility.policy' in ds.spec.tokenOverrides ? '<span class="gdt-custom-dot"></span>' : ''}
              </div>
              <code>축소 ${Math.round((a11yPolicy?.reducedMotionScale ?? 0.12) * 100)}% · 루프정지 ${a11yPolicy?.pauseAutonomousLoops ? 'ON' : 'OFF'} · 스태거≤${a11yPolicy?.maxTotalStaggerMs ?? 500}ms</code>
            </div>
          </button>
        </div>
      </div>

      ${renderClipGalleryHtml(ds, editingPath, galleryColors)}

      ${renderRecipeGalleryHtml(ds, recipes, galleryColors)}

      <div class="gdt-two-col-layout">
        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>모션 지속시간 (Duration)</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${durationItems
              .map((it) => {
                const dur = ds.tokens[it.path]?.resolvedValue as DurationValue | undefined;
                const ms = Math.round(dur?.value ?? 180);
                const isEditing = editingPath === it.path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${it.path}"
                  >
                    <code>${it.label}</code>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(100, Math.max(6, Math.round((ms / 600) * 100)))}%;"></span></div>
                    <strong>${ms}ms</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="gdt-subblock">
          <div class="gdt-subblock-head">
            <h3>기본 스프링 프리셋</h3>
          </div>
          <div class="gdt-ruler-stack">
            ${springItems
              .map((it) => {
                const sp = ds.tokens[it.path]?.resolvedValue as SpringPhysicsValue | undefined;
                const damping = sp ? sp.dampingRatio.toFixed(2) : '0.80';
                const respMs = Math.round(sp?.responseMs ?? 250);
                const isEditing = editingPath === it.path;
                return `
                  <button
                    type="button"
                    class="gdt-ruler-row ${isEditing ? 'editing' : ''}"
                    data-edit-token="${it.path}"
                  >
                    <code>${it.label}</code>
                    <div class="ruler-track"><span class="ruler-fill" style="width:${Math.min(100, Math.max(12, Math.round((sp?.dampingRatio ?? 0.8) * 100)))}%;"></span></div>
                    <strong>ζ${damping} · ${respMs}ms</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderAudioSection(ds: ResolvedDesignSystem): string {
  const sfxItems = [
    { id: 'ui.hover', label: '포커스 · 호버' },
    { id: 'ui.sliderTick', label: '슬라이더 틱' },
    { id: 'ui.press', label: '버튼 클릭' },
    { id: 'ui.cancel', label: '취소 · 뒤로' },
    { id: 'ui.toggle', label: '토글 켜기' },
    { id: 'ui.toggleOff', label: '토글 끄기' },
    { id: 'ui.tabSwitch', label: '탭 이동' },
    { id: 'ui.modalOpen', label: '모달 열기' },
    { id: 'ui.modalClose', label: '모달 닫기' },
    { id: 'ui.toast', label: '알림 토스트' },
    { id: 'ui.confirmMajor', label: '주요 확정' },
    { id: 'ui.reject', label: '거절 · 불가' },
    { id: 'ui.stepComplete', label: '단계 완료' },
    { id: 'ui.alertCritical', label: '긴급 경고' },
  ] as const;

  const activeSoundMaterialId = resolveSoundMaterialId({
    ...DEFAULT_DESIGN_TASTE,
    ...(ds.spec.taste ?? {}),
  });

  return `
    <section class="gdt-core-section" id="core-audio">
      <header class="gdt-core-head">
        <div>
          <span class="gdt-spec-num">08</span>
          <h2>사운드 · 음향 질감</h2>
        </div>
      </header>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>UI 사운드 질감 (Material)</h3>
        </div>
        <div class="gdt-sound-material-grid">
          ${SOUND_MATERIAL_LIST.map(
            (mat) => `
              <button
                type="button"
                class="gdt-feel-preset-card ${activeSoundMaterialId === mat.id ? 'active' : ''}"
                data-apply-sound-material="${mat.id}"
              >
                <div class="gdt-feel-preset-head">
                  <strong>${mat.titleKo}</strong>
                  <span class="gdt-feel-preset-tag">${activeSoundMaterialId === mat.id ? '적용 중' : '선택'}</span>
                </div>
                <p>${mat.descKo}</p>
                <small>${mat.referenceKo}</small>
              </button>
            `
          ).join('')}
        </div>
      </div>

      <div class="gdt-subblock">
        <div class="gdt-subblock-head">
          <h3>UI 프로시저럴 사운드 미리듣기</h3>
        </div>
        <div class="gdt-sfx-grid">
          ${sfxItems
            .map(
              (sfx) => `
                <button type="button" class="gdt-sfx-chip" data-preview-sfx="${sfx.id}">
                  <span class="gdt-sfx-play">${icon('play', 10)}</span>
                  <span class="gdt-sfx-meta">
                    <strong>${sfx.label}</strong>
                    <code>${sfx.id}</code>
                  </span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>
    </section>
  `;
}

export function renderTokenSystemSheetHtml(opts: TokenSheetRenderOptions): string {
  const { ds, recipes, activeSection, editingTokenPath } = opts;
  const overrideCount = ds.tokenEdits.length;

  return `
    <div class="gdt-sheet-shell ${editingTokenPath ? 'drawer-open' : ''}">
      <div class="gdt-sheet-bar">
        <nav class="gdt-core-pills" aria-label="핵심 디자인 토큰 섹션">
          ${CORE_TOKEN_SECTIONS.map(
            (s) => `
              <button
                type="button"
                class="gdt-core-pill ${activeSection === s.id ? 'active' : ''}"
                data-scroll-sec="${s.id}"
              >
                <span class="num">${s.num}</span>
                <span>${s.shortKo}</span>
              </button>
            `
          ).join('')}
        </nav>

        <div class="gdt-sheet-bar-right">
          ${
            overrideCount > 0
              ? `<button type="button" class="gdt-btn sm ghost" data-reset-all-overrides="1">${icon('rotateCcw', 13)} 초기화 (${overrideCount})</button>`
              : ''
          }
        </div>
      </div>

      <main class="gdt-sheet-main" id="gdt-sheet-scroll">
        <div class="gdt-sheet-stack">
          ${renderColorSection(ds, editingTokenPath)}
          ${renderTypographySection(ds, editingTokenPath)}
          ${renderShapeSection(ds, editingTokenPath)}
          ${renderSurfaceSection(ds, editingTokenPath)}
          ${renderSpacingSection(ds, editingTokenPath)}
          ${renderLayerSection(ds, editingTokenPath)}
          ${renderMotionSection(ds, recipes, editingTokenPath)}
          ${renderAudioSection(ds)}
        </div>
      </main>

      ${editingTokenPath ? renderSlideOverTokenDrawer(ds, editingTokenPath) : ''}
    </div>
  `;
}
