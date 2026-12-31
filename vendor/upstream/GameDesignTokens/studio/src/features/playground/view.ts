import type { ResolvedDesignSystem } from '@gdt/core';
import type {
  GameElevationValue,
  GameScrimValue,
  GameShapeValue,
  MotionAccessibilityValue,
  MotionFeedbackValue,
  MotionInputProfileValue,
  MotionLoopValue,
  MotionPhaseValue,
} from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import {
  elevationShadowCss,
  getColorHex,
  getColorRgba,
  getDimPx,
  getFontStack,
  shapeInlineCss,
} from '../../shared/token-style.js';
import { resolvePanelStyle } from './panel-style.js';
import { renderCardDemos, renderSliderDemos, renderSlotDemos, renderTabDemos, renderToggleDemos } from './part-demos-view.js';
import { buildLabPartsCss, labReactionVars } from './part-styles.js';
import type { PlaygroundState } from './state.js';
import { renderButtonStateMatrix } from './state-matrix.js';
import { LAB_GROUPS, renderTokenDock } from './token-panel-view.js';

export function renderInteractivePlaygroundHtml(
  ds: ResolvedDesignSystem,
  pg: PlaygroundState,
  editingPath: string | null,
  /** 상단 막대 오른쪽에 둘 버튼. 랩은 내용을 모른다. */
  barToolsHtml = ''
): string {
  const panelStyle = resolvePanelStyle(ds, 'panel', 'panel', 'panel');
  const cardStyle = resolvePanelStyle(ds, 'card', 'card', 'card');
  const elevatedStyle = resolvePanelStyle(
    ds,
    'panel',
    'panel',
    'panel',
    getColorRgba(ds, 'color.border.default', '#64748b')
  );
  const tooltipStyle = resolvePanelStyle(ds, 'card', 'card', 'tooltip');

  const btnShape = shapeInlineCss(ds.tokens['shape.button']?.resolvedValue as GameShapeValue | undefined);
  const inputShape = shapeInlineCss(ds.tokens['shape.input']?.resolvedValue as GameShapeValue | undefined);
  const badgeShape = shapeInlineCss(ds.tokens['shape.badge']?.resolvedValue as GameShapeValue | undefined);

  const controlPx = getDimPx(ds, 'sizing.control.md', 38);
  const spaceMd = getDimPx(ds, 'spacing.md', 14);
  const spaceSm = getDimPx(ds, 'spacing.sm', 8);

  const canvasHex = getColorHex(ds, 'color.surface.canvas', '#111827');
  const canvasL = ds.compiledColors['color.surface.canvas']?.oklch.l ?? 0.16;
  const isLightCanvas = canvasL > 0.62;

  const elev2 = ds.tokens['elevation.2']?.resolvedValue as GameElevationValue | undefined;
  const elev3 = ds.tokens['elevation.3']?.resolvedValue as GameElevationValue | undefined;
  const elev4 = ds.tokens['elevation.4']?.resolvedValue as GameElevationValue | undefined;
  const scrimMed = ds.tokens['scrim.medium']?.resolvedValue as GameScrimValue | undefined;

  const inPanel = ds.tokens['motion.in.panel']?.resolvedValue as MotionPhaseValue | undefined;
  const outPanel = ds.tokens['motion.out.panel']?.resolvedValue as MotionPhaseValue | undefined;
  const inModal = ds.tokens['motion.in.modal']?.resolvedValue as MotionPhaseValue | undefined;
  const outModal = ds.tokens['motion.out.modal']?.resolvedValue as MotionPhaseValue | undefined;
  const inItem = ds.tokens['motion.in.item']?.resolvedValue as MotionPhaseValue | undefined;

  const loopAmbient = ds.tokens['motion.loop.ambient']?.resolvedValue as MotionLoopValue | undefined;
  const loopFocus = ds.tokens['motion.loop.focus']?.resolvedValue as MotionLoopValue | undefined;
  const loopAttention = ds.tokens['motion.loop.attention']?.resolvedValue as MotionLoopValue | undefined;

  const fbHold = ds.tokens['motion.feedback.holdConfirm']?.resolvedValue as MotionFeedbackValue | undefined;
  const fbRepeat = ds.tokens['motion.feedback.repeatDamping']?.resolvedValue as MotionFeedbackValue | undefined;
  const fbLoading = ds.tokens['motion.feedback.loadingCrossfade']?.resolvedValue as MotionFeedbackValue | undefined;
  const fbBoundary = ds.tokens['motion.feedback.boundaryResistance']?.resolvedValue as MotionFeedbackValue | undefined;

  const activeInputProfile = ds.tokens[`motion.input.${pg.inputModality}`]?.resolvedValue as
    | MotionInputProfileValue
    | undefined;
  const a11yPolicy = ds.tokens['motion.accessibility.policy']?.resolvedValue as
    | MotionAccessibilityValue
    | undefined;

  const loopsEffectivelyPaused =
    pg.loopsPaused ||
    pg.motionTier === 'off' ||
    (pg.motionTier === 'reduced' && (a11yPolicy?.pauseAutonomousLoops ?? true));

  const cssVars = [
    `--lab-canvas:${getColorRgba(ds, 'color.surface.canvas', '#111827')}`,
    `--lab-panel:${getColorRgba(ds, 'color.surface.panel', '#1a2333')}`,
    `--lab-card:${getColorRgba(ds, 'color.surface.card', '#243044')}`,
    `--lab-elevated:${getColorRgba(ds, 'color.surface.elevated', '#28354b')}`,
    `--lab-inset:${getColorRgba(ds, 'color.surface.inset', '#0e1522')}`,
    `--lab-text:${getColorRgba(ds, 'color.text.primary', '#f8fafc')}`,
    `--lab-sub:${getColorRgba(ds, 'color.text.secondary', '#b6c1d0')}`,
    `--lab-muted:${getColorRgba(ds, 'color.text.muted', '#7c8ba1')}`,
    `--lab-accent:${getColorRgba(ds, 'color.accent.primary', '#60a5fa')}`,
    `--lab-accent2:${getColorRgba(ds, 'color.accent.secondary', '#818cf8')}`,
    `--lab-positive:${getColorRgba(ds, 'color.accent.positive', '#4ade80')}`,
    `--lab-warning:${getColorRgba(ds, 'color.accent.warning', '#fbbf24')}`,
    `--lab-danger:${getColorRgba(ds, 'color.accent.danger', '#f87171')}`,
    `--lab-border:${getColorRgba(ds, 'color.border.default', '#53677f')}`,
    `--lab-border-subtle:${getColorRgba(ds, 'color.border.subtle', '#334155')}`,
    `--lab-focus:${getColorRgba(ds, 'color.border.focus', '#facc15')}`,
    `--lab-font-display:${getFontStack(ds, 'display')}`,
    `--lab-font-ui:${getFontStack(ds, 'ui')}`,
    `--lab-font-mono:${getFontStack(ds, 'mono')}`,
    `--lab-control-h:${controlPx}px`,
    `--lab-space-md:${spaceMd}px`,
    `--lab-space-sm:${spaceSm}px`,
    `--lab-hairline:${isLightCanvas ? 'rgba(15, 23, 42, 0.14)' : 'rgba(248, 250, 252, 0.12)'}`,
    `--lab-elev-2:${elevationShadowCss(elev2)}`,
    `--lab-elev-3:${elevationShadowCss(elev3)}`,
    `--lab-elev-4:${elevationShadowCss(elev4)}`,
    `--lab-scrim-bg:rgba(0,0,0,${(scrimMed?.dimOpacity ?? 0.56).toFixed(2)})`,
    `--lab-scrim-blur:${scrimMed?.blurPx ?? 6}px`,
    `--lab-loop-ambient-dur:${(loopAmbient?.periodMs ?? 3600) + (loopAmbient?.restIntervalMs ?? 0)}ms`,
    `--lab-loop-ambient-amp:${loopAmbient?.amplitude ?? 0.22}`,
    `--lab-loop-focus-dur:${(loopFocus?.periodMs ?? 1800) + (loopFocus?.restIntervalMs ?? 0)}ms`,
    `--lab-loop-focus-amp:${loopFocus?.amplitude ?? 0.45}`,
    `--lab-loop-attention-dur:${(loopAttention?.periodMs ?? 1100) + (loopAttention?.restIntervalMs ?? 2200)}ms`,
    `--lab-loop-attention-amp:${loopAttention?.amplitude ?? 0.72}`,
    `--lab-shimmer-dur:${fbLoading?.secondaryDurationMs ?? 1500}ms`,
    ...labReactionVars(ds, activeInputProfile),
  ].join(';');

  const dynamicShapeCss = `
    .lab-canvas .g-menu-btn,
    .lab-canvas .g-stepper-btn,
    .lab-canvas .g-select-trigger { ${btnShape} }
    .lab-canvas .g-input,
    .lab-canvas .g-gauge-track,
    .lab-canvas .g-option-row { ${inputShape} }
    .lab-canvas .g-badge,
    .lab-canvas .g-gauge-fill,
    .lab-canvas .g-alert,
    .lab-canvas .g-keycap { ${badgeShape} }
  `;

  const sectionWrap = (id: string, bodyHtml: string, headerToolsHtml = '') => {
    const meta = LAB_GROUPS.find((g) => g.id === id)!;
    const isInspected = pg.selectedId === id;
    return `
      <section
        class="lab-showcase-group ${isInspected ? 'is-inspected' : ''}"
        id="lab-sec-${id}"
        data-lab-section="${id}"
      >
        <header class="lab-group-label" data-lab-section-head="${id}">
          <span class="num">${meta.num}</span>
          <h3>${meta.name}</h3>
          ${headerToolsHtml ? `<div class="lab-group-tools">${headerToolsHtml}</div>` : ''}
          <button
            type="button"
            class="lab-group-peek"
            data-lab-show-tokens="${id}"
            aria-controls="lab-token-dock"
            aria-pressed="${isInspected ? 'true' : 'false'}"
            aria-label="${meta.name} 토큰 보기"
          >토큰 보기</button>
        </header>
        <div class="lab-group-stage">
          ${bodyHtml}
        </div>
      </section>
    `;
  };

  const panelPhaseAttrs = `data-in-dur="${inPanel?.durationMs ?? 220}" data-in-y="${inPanel?.offsetYPx ?? 12}" data-in-scale="${inPanel?.scaleFrom ?? 0.97}" data-in-ease="cubic-bezier(${(inPanel?.easing ?? [0.18, 0.9, 0.24, 1]).join(',')})" data-out-dur="${outPanel?.durationMs ?? 160}" data-out-y="${outPanel?.offsetYPx ?? 8}" data-out-scale="${outPanel?.scaleFrom ?? 0.98}" data-out-ease="cubic-bezier(${(outPanel?.easing ?? [0.4, 0, 1, 1]).join(',')})"`;
  const modalPhaseAttrs = `data-in-dur="${inModal?.durationMs ?? 260}" data-in-y="${inModal?.offsetYPx ?? 16}" data-in-scale="${inModal?.scaleFrom ?? 0.94}" data-in-ease="cubic-bezier(${(inModal?.easing ?? [0.22, 1.12, 0.36, 1]).join(',')})" data-out-dur="${outModal?.durationMs ?? 180}" data-out-y="${outModal?.offsetYPx ?? 10}" data-out-scale="${outModal?.scaleFrom ?? 0.95}" data-out-ease="cubic-bezier(${(outModal?.easing ?? [0.4, 0, 1, 1]).join(',')})"`;
  const itemPhaseAttrs = `data-in-dur="${inItem?.durationMs ?? 180}" data-in-y="${inItem?.offsetYPx ?? 8}" data-in-scale="${inItem?.scaleFrom ?? 0.96}" data-in-stagger="${inItem?.staggerMs ?? 36}" data-in-max-stagger="${inItem?.maxTotalStaggerMs ?? 420}" data-in-stagger-curve="${inItem?.staggerCurve ?? 'easeOut'}" data-in-ease="cubic-bezier(${(inItem?.easing ?? [0.18, 0.9, 0.24, 1]).join(',')})"`;

  return `
    <main
      class="gdt-pg-shell ${loopsEffectivelyPaused ? 'is-loops-paused' : ''} tier-${pg.motionTier} input-${pg.inputModality}"
      data-motion-tier="${pg.motionTier}"
      data-loops-paused="${loopsEffectivelyPaused ? '1' : '0'}"
      data-input-modality="${pg.inputModality}"
      data-motion-scheme="${pg.motionScheme}"
    >
      <div class="lab-bar">
        <nav class="lab-jump-pills" aria-label="컴포넌트 바로가기">
          ${LAB_GROUPS.map(
            (g) => `
              <button
                type="button"
                class="lab-jump-pill ${pg.selectedId === g.id ? 'active' : ''}"
                data-lab-category="${g.id}"
                aria-pressed="${pg.selectedId === g.id ? 'true' : 'false'}"
              >
                <span class="num">${g.num}</span>
                <span>${g.shortName}</span>
              </button>
            `
          ).join('')}
        </nav>
        ${barToolsHtml}
      </div>

      <div class="lab-env-bar" aria-label="UX 모션 테스트 환경">
        <div class="lab-env-group">
          <span class="lab-env-lbl">모션 등급</span>
          <div class="lab-seg">
            <button type="button" class="lab-seg-btn ${pg.motionTier === 'full' ? 'active' : ''}" data-lab-env-tier="full">전체</button>
            <button type="button" class="lab-seg-btn ${pg.motionTier === 'reduced' ? 'active' : ''}" data-lab-env-tier="reduced">축소</button>
            <button type="button" class="lab-seg-btn ${pg.motionTier === 'off' ? 'active' : ''}" data-lab-env-tier="off">끔</button>
          </div>
        </div>

        <div class="lab-env-group">
          <span class="lab-env-lbl">자율 루프</span>
          <button
            type="button"
            class="lab-seg-toggle ${pg.loopsPaused ? 'active' : ''}"
            data-lab-env-loops="1"
            aria-pressed="${pg.loopsPaused ? 'true' : 'false'}"
          >${pg.loopsPaused ? '정지됨' : '재생 중'}</button>
        </div>

        <div class="lab-env-group">
          <span class="lab-env-lbl">입력 장치</span>
          <div class="lab-seg">
            <button type="button" class="lab-seg-btn ${pg.inputModality === 'pointer' ? 'active' : ''}" data-lab-env-input="pointer">Pointer</button>
            <button type="button" class="lab-seg-btn ${pg.inputModality === 'gamepad' ? 'active' : ''}" data-lab-env-input="gamepad">Gamepad</button>
            <button type="button" class="lab-seg-btn ${pg.inputModality === 'touch' ? 'active' : ''}" data-lab-env-input="touch">Touch</button>
          </div>
        </div>

        <div class="lab-env-group">
          <span class="lab-env-lbl">모션 스킴</span>
          <div class="lab-seg">
            <button type="button" class="lab-seg-btn ${pg.motionScheme === 'productive' ? 'active' : ''}" data-lab-env-scheme="productive">Productive</button>
            <button type="button" class="lab-seg-btn ${pg.motionScheme === 'expressive' ? 'active' : ''}" data-lab-env-scheme="expressive">Expressive</button>
          </div>
        </div>

        <span class="lab-env-meta">스케일 ${Math.round((activeInputProfile?.motionScale ?? 1) * 100)}% · 포커스 이동 ${activeInputProfile?.focusTravelMs ?? 0}ms</span>
      </div>

      <div class="lab-workspace">
      <div
        class="lab-canvas"
        id="gdt-pg-scroll"
        style="${escapeHtml(cssVars)};background-color:${escapeHtml(canvasHex)};"
      >
        <style>${dynamicShapeCss}${buildLabPartsCss(ds)}</style>

        <div class="lab-canvas-inner">
          ${sectionWrap(
            'buttons',
            `
              <div class="lab-flex-row">
                <button type="button" class="g-btn gdt-c-button-primary">확인</button>
                <button type="button" class="g-btn gdt-c-button">보조 동작</button>
                <button type="button" class="g-btn gdt-c-button-ghost">취소</button>
                <button type="button" class="g-btn gdt-c-button" data-lab-toggle="1" aria-pressed="true">선택됨</button>
                <button type="button" class="g-btn gdt-c-button icon-only" aria-label="설정">${icon('sliders', 15)}</button>
                <button type="button" class="g-btn gdt-c-button" disabled>비활성</button>
              </div>
              <div class="lab-subblock-bar">
                <span class="lab-sublabel">조작 안전장치</span>
                <div class="lab-flex-row">
                  <button
                    type="button"
                    class="g-btn gdt-c-button-danger g-hold-btn"
                    data-lab-hold-btn="1"
                    data-hold-dur="${fbHold?.durationMs ?? 720}"
                    data-hold-rollback="${fbHold?.secondaryDurationMs ?? 200}"
                  >
                    <span class="g-hold-fill gdt-c-button-danger-fill" data-lab-hold-fill="1"></span>
                    <span class="g-hold-label" data-lab-hold-label="1">길게 눌러 확정 (${fbHold?.durationMs ?? 720}ms)</span>
                  </button>
                  <button
                    type="button"
                    class="g-btn gdt-c-button g-repeat-btn"
                    data-lab-repeat-btn="1"
                    data-repeat-window="${fbRepeat?.durationMs ?? 1200}"
                    data-repeat-decay="${fbRepeat?.factor ?? 0.65}"
                    data-repeat-min="${fbRepeat?.minScale ?? 0.35}"
                  >
                    <span>연타 감쇠 테스트</span>
                    <code class="g-mono g-repeat-badge" data-lab-repeat-badge="1">100%</code>
                  </button>
                </div>
              </div>
              <div class="lab-subblock-bar">
                <span class="lab-sublabel">상태 반응</span>
                ${renderButtonStateMatrix(ds, pg.stylePart)}
              </div>
            `,
            `<button type="button" class="lab-mini-action" data-lab-reject-demo="1">${icon('spark', 11)} 거절 흔들림</button>`
          )}

          ${sectionWrap(
            'panels',
            `
              <div class="lab-two-col" data-lab-panel-stage="1" ${panelPhaseAttrs}>
                <div class="g-panel" style="${escapeHtml(panelStyle.style)};box-shadow:var(--lab-elev-2);">
                  ${panelStyle.ornamentsSvg}
                  <div class="g-panel-content">
                    <div class="g-panel-eyebrow">PANEL HEADER</div>
                    <h4 class="g-display-title">기본 패널 제목</h4>
                    <p class="g-body-copy">기본 컨테이너 패널은 표면 질감, 테두리, 고도 그림자, In/Loop/Out 전환 규격이 결합되어 동작합니다.</p>
                    <div class="g-stat-strip">
                      <span><small>항목 A</small><strong>142</strong></span>
                      <span><small>항목 B</small><strong>86</strong></span>
                      <span><small>비율</small><strong>24%</strong></span>
                    </div>
                  </div>
                </div>

                ${renderCardDemos(cardStyle.ornamentsSvg)}
              </div>
            `,
            `
              <button type="button" class="lab-mini-action" data-lab-panel-play="in">${icon('play', 10)} In</button>
              <button type="button" class="lab-mini-action" data-lab-panel-play="out">${icon('play', 10)} Out→In</button>
              <button type="button" class="lab-mini-action" data-lab-toggle-loop="ambient" aria-pressed="false">Loop: Ambient</button>
            `
          )}

          ${sectionWrap(
            'gauges',
            `
              <div class="lab-gauge-grid ${pg.loadingSkeleton ? 'is-skeleton' : ''}" data-lab-gauge-stage="1">
                <div class="g-gauge" data-gauge-id="primary">
                  <div class="g-gauge-head">
                    <span>정상 지표 (트레일 + 수치 롤링)</span>
                    <strong class="g-mono" data-gauge-label="primary" data-gauge-val="780">780 / 1,000</strong>
                  </div>
                  <div class="g-gauge-track">
                    <div class="g-gauge-lag" data-gauge-lag="primary" style="width:78%;"></div>
                    <div class="g-gauge-fill positive" data-gauge-fill="primary" style="width:78%;"></div>
                  </div>
                </div>

                <div class="g-gauge" data-gauge-id="accent">
                  <div class="g-gauge-head">
                    <span>진행 지표 (트레일 + 수치 롤링)</span>
                    <strong class="g-mono" data-gauge-label="accent" data-gauge-val="450">450 / 1,000</strong>
                  </div>
                  <div class="g-gauge-track">
                    <div class="g-gauge-lag" data-gauge-lag="accent" style="width:45%;"></div>
                    <div class="g-gauge-fill accent" data-gauge-fill="accent" style="width:45%;"></div>
                  </div>
                </div>

                <div class="g-gauge">
                  <div class="g-gauge-head">
                    <span>주의 지표</span>
                    <strong class="g-mono">32%</strong>
                  </div>
                  <div class="g-gauge-track">
                    <div class="g-gauge-fill warning" style="width:32%;"></div>
                  </div>
                </div>

                <div class="g-gauge">
                  <div class="g-gauge-head">
                    <span>경고 지표</span>
                    <strong class="g-mono">15%</strong>
                  </div>
                  <div class="g-gauge-track">
                    <div class="g-gauge-fill danger" style="width:15%;"></div>
                  </div>
                </div>
              </div>
            `,
            `
              <button type="button" class="lab-mini-action" data-lab-gauge-step="-22">-22% 감소</button>
              <button type="button" class="lab-mini-action" data-lab-gauge-step="22">+22% 회복</button>
              <button type="button" class="lab-mini-action" data-lab-skeleton-toggle="1" aria-pressed="${pg.loadingSkeleton ? 'true' : 'false'}">${pg.loadingSkeleton ? '로딩 중 → 라이브 전환' : '스켈레톤 로딩 전환'}</button>
            `
          )}

          ${sectionWrap(
            'slots',
            `
              <div class="lab-slot-stage-wrap" data-lab-slot-stage="1" ${itemPhaseAttrs}>
                <div class="g-focus-travel-ring" data-lab-focus-ring="1" aria-hidden="true"></div>
                <div class="lab-flex-row lab-slot-grid">
                  ${renderSlotDemos(pg.slotCount)}
                </div>
              </div>
            `,
            `
              <button type="button" class="lab-mini-action" data-lab-slot-count="1">${pg.slotCount}개 슬롯 (예산 ≤${inItem?.maxTotalStaggerMs ?? 420}ms)</button>
              <button type="button" class="lab-mini-action" data-lab-slot-stagger="1">${icon('play', 10)} 순차 등장 (Stagger)</button>
              <button type="button" class="lab-mini-action" data-lab-toggle-loop="focus" aria-pressed="false">Loop: Focus</button>
            `
          )}

          ${sectionWrap(
            'inputs',
            `
              <div class="lab-two-col">
                <div class="lab-form-stack">
                  <div class="g-option-row">
                    <div class="g-option-label">
                      <strong>품질 단계</strong>
                      <small>좌우 스텝퍼 선택 컨트롤</small>
                    </div>
                    <div class="g-stepper" data-lab-stepper="quality" data-options="낮음|보통|높음|최고" data-idx="2">
                      <button type="button" class="g-stepper-btn" data-stepper-dir="-1" aria-label="이전">‹</button>
                      <span class="g-stepper-val g-mono" data-stepper-out="1">높음</span>
                      <button type="button" class="g-stepper-btn" data-stepper-dir="1" aria-label="다음">›</button>
                    </div>
                  </div>

                  <div class="g-option-row">
                    <div class="g-option-label">
                      <strong>드롭다운 메뉴</strong>
                      <small>Floating 레이어 (L2 · E3)</small>
                    </div>
                    <div class="g-select-wrap" data-lab-dropdown="1">
                      <button type="button" class="g-select-trigger" data-dropdown-toggle="1" aria-expanded="false">
                        <span data-dropdown-label="1">표준 모드</span>
                        <span>▾</span>
                      </button>
                      <div class="g-select-menu" data-dropdown-menu="1" hidden>
                        <button type="button" class="g-select-opt active" data-dropdown-opt="표준 모드">표준 모드</button>
                        <button type="button" class="g-select-opt" data-dropdown-opt="고대비 모드">고대비 모드</button>
                        <button type="button" class="g-select-opt" data-dropdown-opt="컴팩트 모드">컴팩트 모드</button>
                      </div>
                    </div>
                  </div>

                  ${renderSliderDemos()}

                  <label class="g-field">
                    <span>텍스트 입력</span>
                    <input type="text" class="g-input" value="샘플 텍스트" placeholder="내용 입력" />
                  </label>
                </div>

                <div class="lab-form-stack">
                  ${renderToggleDemos(ds)}
                  <div class="g-option-row">
                    <div class="g-option-label">
                      <strong>체크박스 항목</strong>
                      <small>복수 선택 항목</small>
                    </div>
                    <input type="checkbox" class="g-checkbox" checked />
                  </div>
                  <div class="g-scroll-box">
                    <div class="g-scroll-head">스크롤 리스트 컨테이너 (Custom Scrollbar)</div>
                    <div class="g-scroll-list">
                      <div class="g-scroll-item active"><span>항목 01 · 활성 상태</span><code class="g-mono">ON</code></div>
                      <div class="g-scroll-item"><span>항목 02 · 기본 행</span><code class="g-mono">120</code></div>
                      <div class="g-scroll-item"><span>항목 03 · 보조 행</span><code class="g-mono">84</code></div>
                      <div class="g-scroll-item"><span>항목 04 · 확장 행</span><code class="g-mono">64</code></div>
                      <div class="g-scroll-item"><span>항목 05 · 하단 행</span><code class="g-mono">32</code></div>
                    </div>
                  </div>
                  <div
                    class="g-rubber-box"
                    data-lab-rubber-track="1"
                    data-rubber-coeff="${fbBoundary?.factor ?? 0.35}"
                    data-rubber-dur="${fbBoundary?.durationMs ?? 280}"
                  >
                    <div class="g-rubber-head">
                      <span>소프트 경계 저항 (드래그 후 놓아 스프링 복귀)</span>
                      <code class="g-mono" data-lab-rubber-out="1">0px</code>
                    </div>
                    <div class="g-rubber-rail">
                      <div class="g-rubber-pill" data-lab-rubber-pill="1">↔ 좌우로 당겨보기</div>
                    </div>
                  </div>
                </div>
              </div>
            `
          )}

          ${sectionWrap(
            'navigation',
            `
              <div class="lab-two-col">
                <div class="lab-form-stack">
                  ${renderTabDemos()}
                  <div class="g-tab-viewport">
                    <div class="g-tab-note" data-lab-tab-note="1" data-cur-idx="0">카테고리 A · 활성 항목 12건 (연속 클릭 시 즉시 방향 선회)</div>
                  </div>
                  <div class="g-keycap-bar">
                    <span class="g-keycap-hint"><kbd class="g-keycap">Enter</kbd> 확인</span>
                    <span class="g-keycap-hint"><kbd class="g-keycap">ESC</kbd> 뒤로</span>
                    <span class="g-keycap-hint"><kbd class="g-keycap">Tab</kbd> 카테고리 전환</span>
                    <span class="g-keycap-hint"><kbd class="g-keycap">Space</kbd> 적용</span>
                  </div>
                </div>

                <div class="lab-form-stack">
                  <div class="g-topo-demo-card">
                    <div class="g-topo-demo-head">
                      <span>계층 진입/복귀 (Hierarchical Push)</span>
                      <button type="button" class="lab-mini-action" data-lab-push-toggle="1">상세 진입 →</button>
                    </div>
                    <div class="g-topo-demo-stage" data-lab-push-stage="0">
                      <div class="g-topo-layer is-root" data-lab-push-root="1">상위 목록 화면</div>
                      <div class="g-topo-layer is-detail" data-lab-push-detail="1" hidden>하위 상세 화면</div>
                    </div>
                  </div>
                  <div class="g-topo-demo-card">
                    <div class="g-topo-demo-head">
                      <span>공유 컨테이너 변형 (Shared Container)</span>
                      <button type="button" class="lab-mini-action" data-lab-shared-toggle="1">확장 / 축소</button>
                    </div>
                    <div class="g-shared-box" data-lab-shared-box="collapsed">
                      <strong>선택 카드 → 상세 컨테이너</strong>
                      <small>위치와 크기가 끊기지 않고 동일 객체로 연속 변형됩니다.</small>
                    </div>
                  </div>
                </div>
              </div>
            `
          )}

          ${sectionWrap(
            'overlays',
            `
              <div class="lab-two-col">
                <div class="g-dialog" style="${escapeHtml(elevatedStyle.style)};background-color:var(--lab-elevated);box-shadow:var(--lab-elev-4);">
                  ${elevatedStyle.ornamentsSvg}
                  <div class="g-panel-content">
                    <h4 class="g-display-title">변경 사항을 적용할까요?</h4>
                    <p class="g-body-copy">현재 설정이 저장되며 이전 값으로 언제든 되돌릴 수 있습니다.</p>
                    <div class="lab-flex-row" style="margin-top:4px;">
                      <button type="button" class="g-btn gdt-c-button-primary" data-lab-open-modal="1">실제 모달로 열기</button>
                      <button type="button" class="g-btn gdt-c-button-ghost">취소</button>
                    </div>
                  </div>
                </div>

                <div class="g-tooltip" style="${escapeHtml(tooltipStyle.style)};background-color:var(--lab-elevated);box-shadow:var(--lab-elev-3);">
                  ${tooltipStyle.ornamentsSvg}
                  <div class="g-panel-content">
                    <div class="g-card-top">
                      <strong class="g-card-title">상세 정보 제목</strong>
                      <span class="g-mono" style="color:var(--lab-positive);">+28%</span>
                    </div>
                    <p class="g-body-copy">선택한 항목에 대한 보조 설명과 상태 요약이 표시되는 오버레이 카드입니다.</p>
                    <small class="g-muted-copy">보조 메타 · 4.2</small>
                  </div>
                </div>
              </div>
            `,
            `<button type="button" class="lab-mini-action" data-lab-open-modal="1">${icon('layers', 11)} 모달 + 스크림 체험</button>`
          )}

          ${sectionWrap(
            'feedback',
            `
              <div class="lab-form-stack">
                <div class="lab-flex-row">
                  <span class="g-badge accent" data-lab-attention-target="1">주요 강조 · 미확인</span>
                  <span class="g-badge positive">정상 · 완료</span>
                  <span class="g-badge warning">주의 · 대기</span>
                  <span class="g-badge danger">경고 · 오류</span>
                </div>
                <div class="lab-two-col">
                  <div class="g-alert positive"><strong>작업 완료</strong> · 변경 사항이 정상적으로 반영되었습니다.</div>
                  <div class="g-alert danger"><strong>처리 불가</strong> · 입력 조건을 확인한 뒤 다시 시도하세요.</div>
                </div>
              </div>
            `,
            `<button type="button" class="lab-mini-action" data-lab-toggle-loop="attention" aria-pressed="false">Loop: Attention</button>`
          )}
        </div>

        <div class="lab-live-modal-backdrop" data-lab-modal-backdrop="1" hidden>
          <div
            class="g-dialog lab-live-modal-box"
            data-lab-modal-box="1"
            ${modalPhaseAttrs}
            style="${escapeHtml(elevatedStyle.style)};background-color:var(--lab-elevated);box-shadow:var(--lab-elev-4);"
          >
            ${elevatedStyle.ornamentsSvg}
            <div class="g-panel-content">
              <div class="g-panel-eyebrow">L3 MODAL · SCRIM.MEDIUM · MOTION.IN/OUT.MODAL</div>
              <h4 class="g-display-title">모달 전환 · 분리막 테스트</h4>
              <p class="g-body-copy">배경 분리막(Scrim)의 어둡기·블러와 모달 진입(In)/퇴장(Out) 곡선, 그리고 모달 전용 사운드가 동시에 결합되어 재생됩니다.</p>
              <div class="lab-flex-row" style="margin-top:8px;justify-content:flex-end;">
                <button type="button" class="g-btn gdt-c-button-ghost" data-lab-close-modal="1">닫기 (Out)</button>
                <button type="button" class="g-btn gdt-c-button-primary" data-lab-close-modal="confirm">확인 적용</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      ${renderTokenDock(ds, pg, editingPath)}
      </div>
    </main>
  `;
}
