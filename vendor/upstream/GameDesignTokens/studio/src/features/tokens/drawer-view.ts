import { hasClipTracks, type FlatTokenEntry, type ResolvedDesignSystem } from '@gdt/core';
import { dampingRatioToBounce, sampleSpringCurve } from '@gdt/director';
import {
  isTokenRef,
  type CubicBezierValue,
  type DimensionValue,
  type DualEncodedSemanticValue,
  type DurationValue,
  type GameElevationValue,
  type GameFrameValue,
  type GameHudContrastValue,
  type GameInteractionStateValue,
  type GameScrimValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type InnerStrokeStyle,
  type InterruptPolicyKind,
  type LayerRelationKind,
  type LoopWaveformKind,
  type MotionAccessibilityTier,
  type MotionAccessibilityValue,
  type MotionClipTrigger,
  type MotionClipValue,
  type MotionFeedbackValue,
  type MotionInputProfileValue,
  type MotionLoopValue,
  type MotionPhaseValue,
  type MotionSchemeKind,
  type MotionTransitionValue,
  type OklchColorValue,
  type OrnamentKind,
  type ReducedMotionFallbackKind,
  type ShapeSilhouette,
  type SpringDomainKind,
  type SpringPhysicsValue,
  type StaggerCurveKind,
  type SteppedMotionValue,
  type SurfacePatternKind,
  type TraumaBudgetValue,
} from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';

export function renderSlideOverTokenDrawer(ds: ResolvedDesignSystem, path: string): string {
  const entry: FlatTokenEntry | undefined = ds.tokens[path];
  if (!entry) return '';

  const isOverridden = ds.tokenEdits.includes(path);
  const aliasTarget = isTokenRef(entry.rawValue) ? entry.rawValue.slice(1, -1) : null;
  const aliasBannerHtml = aliasTarget
    ? `
      <div class="gdt-drawer-alias-box">
        <div class="alias-head">
          <span>참조 연결 (Alias)</span>
          <button type="button" class="gdt-btn xs" data-edit-token="${escapeHtml(aliasTarget)}">원본 열기 →</button>
        </div>
        <code>{${escapeHtml(aliasTarget)}}</code>
      </div>
    `
    : '';

  let controlsHtml = '';

  if (entry.type === 'color' || entry.type === 'semantic.dual') {
    const compiled = ds.compiledColors[path];
    const dualVal = entry.type === 'semantic.dual' ? (entry.resolvedValue as DualEncodedSemanticValue) : null;
    const oklch: OklchColorValue =
      entry.type === 'color'
        ? (entry.resolvedValue as OklchColorValue)
        : (dualVal!.color as OklchColorValue);
    const hex = compiled?.hex ?? '#3b82f6';
    const alpha = oklch?.alpha ?? 1;
    const hdr = oklch?.hdrMultiplier ?? 1;

    const shapes: DualEncodedSemanticValue['badgeShape'][] = ['circle', 'diamond', 'hexagon', 'shield', 'triangle', 'star', 'pill'];
    const patterns: DualEncodedSemanticValue['pattern'][] = ['solid', 'diagonalStripe', 'dots', 'doubleRing', 'chevronUp', 'chevronDown', 'pulseOutline'];

    controlsHtml = `
      <div class="gdt-drawer-swatch" style="background:${compiled?.rgbaCss ?? hex};">
        <span>${hex.toUpperCase()}</span>
      </div>
      <div class="gdt-field-group">
        <label>HEX 색상</label>
        <div class="gdt-hex-row">
          <input type="color" value="${hex}" data-tok-color-hex="${path}" />
          <input type="text" value="${hex.toUpperCase()}" data-tok-color-text="${path}" spellcheck="false" />
        </div>
      </div>
      <div class="gdt-field-group">
        <label>명도 (L) <span>${(oklch?.l ?? 0.5).toFixed(2)}</span></label>
        <input type="range" min="0.04" max="0.98" step="0.01" value="${oklch?.l ?? 0.5}" data-tok-oklch="${path}" data-ch="l" />
      </div>
      <div class="gdt-field-group">
        <label>채도 (C) <span>${(oklch?.c ?? 0.1).toFixed(3)}</span></label>
        <input type="range" min="0" max="0.32" step="0.005" value="${oklch?.c ?? 0.1}" data-tok-oklch="${path}" data-ch="c" />
      </div>
      <div class="gdt-field-group">
        <label>색상각 (H) <span>${Math.round(oklch?.h ?? 240)}°</span></label>
        <input type="range" min="0" max="360" step="1" value="${Math.round(oklch?.h ?? 240)}" data-tok-oklch="${path}" data-ch="h" />
      </div>
      <div class="gdt-field-group">
        <label>투명도 (Alpha) <span>${Math.round(alpha * 100)}%</span></label>
        <input type="range" min="0.1" max="1" step="0.02" value="${alpha}" data-tok-oklch="${path}" data-ch="alpha" />
      </div>
      <div class="gdt-field-group">
        <label>HDR 발광 배율 <span>${hdr.toFixed(2)}x</span></label>
        <input type="range" min="1" max="2" step="0.05" value="${hdr}" data-tok-oklch="${path}" data-ch="hdrMultiplier" />
      </div>
      ${
        dualVal
          ? `
            <div class="gdt-field-group">
              <label>이중 부호화 배지 도형</label>
              <select data-tok-dual="${path}" data-dprop="badgeShape">
                ${shapes.map((s) => `<option value="${s}" ${dualVal.badgeShape === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="gdt-field-group">
              <label>이중 부호화 내부 패턴</label>
              <select data-tok-dual="${path}" data-dprop="pattern">
                ${patterns.map((p) => `<option value="${p}" ${dualVal.pattern === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
          `
          : ''
      }
    `;
  } else if (entry.type === 'game.surface') {
    const sf = entry.resolvedValue as GameSurfaceValue;
    const rawSf = entry.rawValue as GameSurfaceValue | undefined;
    const rawFill = rawSf && typeof rawSf === 'object' && typeof rawSf.fill === 'string' ? rawSf.fill : null;
    const kinds: SurfacePatternKind[] = ['none', 'diagonalHatch', 'scanline', 'linen', 'noise', 'halftone', 'arcaneGrid'];
    controlsHtml = `
      ${
        rawFill
          ? `<div class="gdt-drawer-alias-box">
              <div class="alias-head">
                <span>바탕 표면 색상 (Fill)</span>
                <button type="button" class="gdt-btn xs" data-edit-token="${escapeHtml(rawFill.slice(1, -1))}">색상 열기 →</button>
              </div>
              <code>${escapeHtml(rawFill)}</code>
            </div>`
          : ''
      }
      <div class="gdt-field-group">
        <label>표면 텍스처 패턴</label>
        <select data-tok-surface="${path}" data-sfprop="kind">
          ${kinds.map((k) => `<option value="${k}" ${sf.pattern.kind === k ? 'selected' : ''}>${k}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>패턴 간격 <span>${sf.pattern.spacingPx}px</span></label>
        <input type="range" min="4" max="28" step="1" value="${sf.pattern.spacingPx}" data-tok-surface="${path}" data-sfprop="spacingPx" />
      </div>
      <div class="gdt-field-group">
        <label>패턴 불투명도 <span>${Math.round(sf.pattern.opacity * 100)}%</span></label>
        <input type="range" min="0" max="0.25" step="0.01" value="${sf.pattern.opacity}" data-tok-surface="${path}" data-sfprop="opacity" />
      </div>
      <div class="gdt-field-group">
        <label>유리 굴절 블러 (Glass Blur) <span>${sf.glassBlurPx}px</span></label>
        <input type="range" min="0" max="24" step="1" value="${sf.glassBlurPx}" data-tok-surface="${path}" data-sfprop="glassBlurPx" />
      </div>
      <div class="gdt-field-group">
        <label>상단 정반사 광택 (Sheen) <span>${Math.round(sf.sheenIntensity * 100)}%</span></label>
        <input type="range" min="0" max="0.6" step="0.02" value="${sf.sheenIntensity}" data-tok-surface="${path}" data-sfprop="sheenIntensity" />
      </div>
    `;
  } else if (entry.type === 'game.hudContrast') {
    const hc = entry.resolvedValue as GameHudContrastValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>텍스트 외곽 Halo 두께 <span>${hc.textHaloWidthPx}px</span></label>
        <input type="range" min="0" max="6" step="0.5" value="${hc.textHaloWidthPx}" data-tok-hud="${path}" data-hprop="textHaloWidthPx" />
      </div>
      <div class="gdt-field-group">
        <label>백플레이트 불투명도 <span>${Math.round(hc.backplateOpacity * 100)}%</span></label>
        <input type="range" min="0.2" max="0.98" step="0.02" value="${hc.backplateOpacity}" data-tok-hud="${path}" data-hprop="backplateOpacity" />
      </div>
    `;
  } else if (entry.type === 'game.shape') {
    const sh = entry.resolvedValue as GameShapeValue;
    const silhouettes: ShapeSilhouette[] = ['rect', 'rounded', 'chamfer', 'notch', 'octagon', 'skew'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label>모서리 실루엣</label>
        <select data-tok-shape-sil="${path}">
          ${silhouettes.map((s) => `<option value="${s}" ${sh.silhouette === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>모서리 챔퍼 / 반경 <span>${sh.corners[0]}px</span></label>
        <input type="range" min="0" max="28" step="1" value="${sh.corners[0]}" data-tok-shape-corner="${path}" />
      </div>
      <div class="gdt-field-group">
        <label>기울기 (Skew) <span>${sh.skewDeg ?? 0}°</span></label>
        <input type="range" min="-16" max="16" step="1" value="${sh.skewDeg ?? 0}" data-tok-shape-skew="${path}" />
      </div>
    `;
  } else if (entry.type === 'game.frame') {
    const fr = entry.resolvedValue as GameFrameValue;
    const innerStyles: InnerStrokeStyle[] = ['none', 'solid', 'dashed', 'double', 'stitch'];
    const ornaments: OrnamentKind[] = ['none', 'bracket', 'diamond', 'tack', 'filigree', 'rune', 'stepped', 'crosshair'];
    const dividers: GameFrameValue['dividerStyle'][] = ['line', 'perforated', 'diamondRule', 'techTick', 'ornateCrest'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label>외곽선 두께 <span>${fr.strokeWidth}px</span></label>
        <input type="range" min="0" max="4" step="0.5" value="${fr.strokeWidth}" data-tok-frame="${path}" data-fprop="strokeWidth" />
      </div>
      <div class="gdt-field-group">
        <label>하단 3D 입체 베벨 (Lip) <span>${fr.bottomLipDepth}px</span></label>
        <input type="range" min="0" max="10" step="1" value="${fr.bottomLipDepth}" data-tok-frame="${path}" data-fprop="bottomLipDepth" />
      </div>
      <div class="gdt-field-group">
        <label>내부 인셋 라인</label>
        <select data-tok-frame="${path}" data-fprop="innerStrokeStyle">
          ${innerStyles.map((s) => `<option value="${s}" ${fr.innerStrokeStyle === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>코너 장식 (Ornament)</label>
        <select data-tok-frame="${path}" data-fprop="ornamentKind">
          ${ornaments.map((o) => `<option value="${o}" ${fr.ornamentKind === o ? 'selected' : ''}>${o}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>디바이더 문양</label>
        <select data-tok-frame="${path}" data-fprop="dividerStyle">
          ${dividers.map((d) => `<option value="${d}" ${fr.dividerStyle === d ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
    `;
  } else if (entry.type === 'motion.spring') {
    const sp = entry.resolvedValue as SpringPhysicsValue;
    const domain: SpringDomainKind = sp.domain ?? (path.includes('effects') ? 'effects' : 'spatial');
    const scheme: MotionSchemeKind = sp.scheme ?? 'productive';
    const isEffects = domain === 'effects';
    const bounceVal = isEffects ? 0 : (typeof sp.bounce === 'number' ? sp.bounce : dampingRatioToBounce(sp.dampingRatio));
    const sampled = sampleSpringCurve(sp, 28);
    const svgPoints = sampled.points
      .map((pt) => {
        const x = (pt.t * 240).toFixed(1);
        const y = (66 - pt.value * 44).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
    controlsHtml = `
      <div class="gdt-drawer-curve-box">
        <svg viewBox="0 0 240 76" width="100%" height="76" aria-label="스프링 응답 곡선">
          <line x1="0" y1="22" x2="240" y2="22" stroke="rgba(148,163,184,0.35)" stroke-dasharray="3 3" stroke-width="1" />
          <line x1="0" y1="66" x2="240" y2="66" stroke="rgba(148,163,184,0.22)" stroke-width="1" />
          <polyline fill="none" stroke="${isEffects ? '#38bdf8' : '#f59e0b'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${svgPoints}" />
        </svg>
        <div class="gdt-drawer-curve-meta">
          <span>${isEffects ? 'Effects (임계감쇠 · 오버슈트 0)' : 'Spatial (공간 변형)'}</span>
          <code>정착 ≈ ${sampled.durationMs}ms</code>
        </div>
      </div>
      <div class="gdt-field-group">
        <label>적용 영역 (Motion Domain)</label>
        <select data-tok-spring="${path}" data-sprop="domain">
          <option value="spatial" ${domain === 'spatial' ? 'selected' : ''}>Spatial · 위치/크기/회전 (탄성 허용)</option>
          <option value="effects" ${domain === 'effects' ? 'selected' : ''}>Effects · 투명도/색상/표면 (오버슈트 금지)</option>
        </select>
      </div>
      <div class="gdt-field-group">
        <label>빈도 스킴 (Intent Scheme)</label>
        <select data-tok-spring="${path}" data-sprop="scheme">
          <option value="productive" ${scheme === 'productive' ? 'selected' : ''}>Productive · 고빈도 실무 조작</option>
          <option value="expressive" ${scheme === 'expressive' ? 'selected' : ''}>Expressive · 주요 전환·강조</option>
        </select>
      </div>
      <div class="gdt-field-group">
        <label>체감 응답 시간 (Response) <span>${sp.responseMs}ms</span></label>
        <input type="range" min="60" max="500" step="10" value="${sp.responseMs}" data-tok-spring="${path}" data-sprop="responseMs" />
      </div>
      <div class="gdt-field-group">
        <label>직관적 탄성 (Bounce) <span>${bounceVal.toFixed(2)}${isEffects ? ' (Effects 잠금)' : ''}</span></label>
        <input type="range" min="-0.3" max="0.55" step="0.02" value="${bounceVal}" ${isEffects ? 'disabled' : ''} data-tok-spring="${path}" data-sprop="bounce" />
      </div>
      <div class="gdt-field-group">
        <label>물리 감쇠비 (Damping ζ) <span>${sp.dampingRatio.toFixed(2)}</span></label>
        <input type="range" min="${isEffects ? '1.0' : '0.32'}" max="1.4" step="0.02" value="${sp.dampingRatio}" data-tok-spring="${path}" data-sprop="dampingRatio" />
      </div>
    `;
  } else if (entry.type === 'cubicBezier') {
    const bz = entry.resolvedValue as CubicBezierValue;
    controlsHtml = [0, 1, 2, 3]
      .map(
        (idx) => `
      <div class="gdt-field-group">
        <label>${['x1', 'y1', 'x2', 'y2'][idx]} <span>${bz[idx]!.toFixed(2)}</span></label>
        <input type="range" min="${idx % 2 === 0 ? 0 : -0.4}" max="${idx % 2 === 0 ? 1 : 1.6}" step="0.02" value="${bz[idx]}" data-tok-bezier="${path}" data-bidx="${idx}" />
      </div>
    `
      )
      .join('');
  } else if (entry.type === 'motion.stepped') {
    const st = entry.resolvedValue as SteppedMotionValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>픽셀 이동 스냅 <span>${st.pixelSnap}px</span></label>
        <input type="range" min="0" max="8" step="1" value="${st.pixelSnap}" data-tok-stepped="${path}" data-stprop="pixelSnap" />
      </div>
      <div class="gdt-field-group">
        <label>스케일 프레임 분할 <span>${st.scaleSteps}단</span></label>
        <input type="range" min="0" max="12" step="1" value="${st.scaleSteps}" data-tok-stepped="${path}" data-stprop="scaleSteps" />
      </div>
    `;
  } else if (entry.type === 'juice.trauma') {
    const tr = entry.resolvedValue as TraumaBudgetValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>임펄스 추가량 <span>${tr.addTrauma.toFixed(2)}</span></label>
        <input type="range" min="0.05" max="1" step="0.02" value="${tr.addTrauma}" data-tok-trauma="${path}" data-trprop="addTrauma" />
      </div>
      <div class="gdt-field-group">
        <label>최대 변위 (Offset) <span>±${tr.maxOffsetPx}px</span></label>
        <input type="range" min="0" max="42" step="1" value="${tr.maxOffsetPx}" data-tok-trauma="${path}" data-trprop="maxOffsetPx" />
      </div>
      <div class="gdt-field-group">
        <label>최대 회전각 <span>±${tr.maxAngleDeg}°</span></label>
        <input type="range" min="0" max="6" step="0.2" value="${tr.maxAngleDeg}" data-tok-trauma="${path}" data-trprop="maxAngleDeg" />
      </div>
      <div class="gdt-field-group">
        <label>진동 주파수 <span>${tr.frequencyHz}Hz</span></label>
        <input type="range" min="10" max="50" step="1" value="${tr.frequencyHz}" data-tok-trauma="${path}" data-trprop="frequencyHz" />
      </div>
    `;
  } else if (entry.type === 'game.elevation') {
    const el = entry.resolvedValue as GameElevationValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>수직 그림자 거리 (Offset Y) <span>${el.offsetY}px</span></label>
        <input type="range" min="0" max="40" step="1" value="${el.offsetY}" data-tok-elev="${path}" data-eprop="offsetY" />
      </div>
      <div class="gdt-field-group">
        <label>그림자 블러 반경 (Blur) <span>${el.blurPx}px</span></label>
        <input type="range" min="0" max="64" step="1" value="${el.blurPx}" data-tok-elev="${path}" data-eprop="blurPx" />
      </div>
      <div class="gdt-field-group">
        <label>확산 보정 (Spread) <span>${el.spreadPx}px</span></label>
        <input type="range" min="-12" max="12" step="1" value="${el.spreadPx}" data-tok-elev="${path}" data-eprop="spreadPx" />
      </div>
      <div class="gdt-field-group">
        <label>그림자 불투명도 <span>${Math.round(el.opacity * 100)}%</span></label>
        <input type="range" min="0" max="0.95" step="0.02" value="${el.opacity}" data-tok-elev="${path}" data-eprop="opacity" />
      </div>
      <div class="gdt-field-group">
        <label>그림자 경계 스타일</label>
        <select data-tok-elev="${path}" data-eprop="hardEdge">
          <option value="false" ${!el.hardEdge ? 'selected' : ''}>부드러운 확산 그림자 (Soft)</option>
          <option value="true" ${el.hardEdge ? 'selected' : ''}>단단한 오프셋 그림자 (Hard Edge)</option>
        </select>
      </div>
    `;
  } else if (entry.type === 'game.scrim') {
    const sc = entry.resolvedValue as GameScrimValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>배경 어둡기 (Dim Opacity) <span>${Math.round(sc.dimOpacity * 100)}%</span></label>
        <input type="range" min="0" max="0.92" step="0.02" value="${sc.dimOpacity}" data-tok-scrim="${path}" data-scprop="dimOpacity" />
      </div>
      <div class="gdt-field-group">
        <label>배경 블러 (Backdrop Blur) <span>${sc.blurPx}px</span></label>
        <input type="range" min="0" max="28" step="1" value="${sc.blurPx}" data-tok-scrim="${path}" data-scprop="blurPx" />
      </div>
    `;
  } else if (entry.type === 'game.interactionState') {
    const st = entry.resolvedValue as GameInteractionStateValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>명도 변화 (OKLCH ΔL) <span>${st.lightnessDelta >= 0 ? '+' : ''}${Math.round(st.lightnessDelta * 100)}%</span></label>
        <input type="range" min="-0.2" max="0.2" step="0.01" value="${st.lightnessDelta}" data-tok-interact="${path}" data-iprop="lightnessDelta" />
      </div>
      <div class="gdt-field-group">
        <label>스케일 배율 (Scale) <span>${st.scale.toFixed(2)}x</span></label>
        <input type="range" min="0.88" max="1.12" step="0.01" value="${st.scale}" data-tok-interact="${path}" data-iprop="scale" />
      </div>
      <div class="gdt-field-group">
        <label>수직 이동 (Offset Y) <span>${st.offsetYPx > 0 ? '+' : ''}${st.offsetYPx}px</span></label>
        <input type="range" min="-6" max="6" step="0.5" value="${st.offsetYPx}" data-tok-interact="${path}" data-iprop="offsetYPx" />
      </div>
      <div class="gdt-field-group">
        <label>테두리 강조도 (Border Boost) <span>${Math.round(st.borderBoost * 100)}%</span></label>
        <input type="range" min="0" max="1" step="0.05" value="${st.borderBoost}" data-tok-interact="${path}" data-iprop="borderBoost" />
      </div>
      <div class="gdt-field-group">
        <label>포커스·선택 링 두께 <span>${st.ringWidthPx}px</span></label>
        <input type="range" min="0" max="5" step="0.5" value="${st.ringWidthPx}" data-tok-interact="${path}" data-iprop="ringWidthPx" />
      </div>
      <div class="gdt-field-group">
        <label>링 외곽 간격 (Ring Offset) <span>${st.ringOffsetPx}px</span></label>
        <input type="range" min="0" max="6" step="0.5" value="${st.ringOffsetPx}" data-tok-interact="${path}" data-iprop="ringOffsetPx" />
      </div>
      <div class="gdt-field-group">
        <label>글로우 강도 (Glow) <span>${Math.round(st.glowIntensity * 100)}%</span></label>
        <input type="range" min="0" max="1" step="0.02" value="${st.glowIntensity}" data-tok-interact="${path}" data-iprop="glowIntensity" />
      </div>
      <div class="gdt-field-group">
        <label>전체 불투명도 (Opacity) <span>${Math.round(st.opacity * 100)}%</span></label>
        <input type="range" min="0.15" max="1" step="0.02" value="${st.opacity}" data-tok-interact="${path}" data-iprop="opacity" />
      </div>
      <div class="gdt-field-group">
        <label>채도 배율 (Saturation) <span>${Math.round(st.saturationScale * 100)}%</span></label>
        <input type="range" min="0" max="1.4" step="0.04" value="${st.saturationScale}" data-tok-interact="${path}" data-iprop="saturationScale" />
      </div>
    `;
  } else if (entry.type === 'motion.phase') {
    const ph = entry.resolvedValue as MotionPhaseValue;
    const curves: StaggerCurveKind[] = ['linear', 'easeOut', 'easeIn'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label>전환 지속시간 (Duration) <span>${ph.durationMs}ms</span></label>
        <input type="range" min="40" max="800" step="10" value="${ph.durationMs}" data-tok-phase="${path}" data-pprop="durationMs" />
      </div>
      <div class="gdt-field-group">
        <label>이동 거리 (Offset Y) <span>${ph.offsetYPx}px</span></label>
        <input type="range" min="-32" max="32" step="1" value="${ph.offsetYPx}" data-tok-phase="${path}" data-pprop="offsetYPx" />
      </div>
      <div class="gdt-field-group">
        <label>시작/종료 스케일 (Scale) <span>${ph.scaleFrom.toFixed(2)}x</span></label>
        <input type="range" min="0.75" max="1.15" step="0.01" value="${ph.scaleFrom}" data-tok-phase="${path}" data-pprop="scaleFrom" />
      </div>
      <div class="gdt-field-group">
        <label>항목당 순차 지연 (Stagger) <span>${ph.staggerMs}ms</span></label>
        <input type="range" min="0" max="120" step="4" value="${ph.staggerMs}" data-tok-phase="${path}" data-pprop="staggerMs" />
      </div>
      <div class="gdt-field-group">
        <label>총 스태거 예산 상한 (Max Total) <span>${ph.maxTotalStaggerMs ?? 0}ms</span></label>
        <input type="range" min="0" max="700" step="20" value="${ph.maxTotalStaggerMs ?? 0}" data-tok-phase="${path}" data-pprop="maxTotalStaggerMs" />
      </div>
      <div class="gdt-field-group">
        <label>스태거 분포 곡선 (Stagger Curve)</label>
        <select data-tok-phase="${path}" data-pprop="staggerCurve">
          ${curves.map((c) => `<option value="${c}" ${(ph.staggerCurve ?? 'linear') === c ? 'selected' : ''}>${c === 'easeOut' ? 'easeOut (후반부 압축 · 권장)' : c === 'easeIn' ? 'easeIn (초반부 밀집)' : 'linear (균등 간격)'}</option>`).join('')}
        </select>
      </div>
    `;
  } else if (entry.type === 'motion.loop') {
    const lp = entry.resolvedValue as MotionLoopValue;
    const waveforms: LoopWaveformKind[] = ['sine', 'pulse', 'sweep', 'stepped'];
    const fallbacks: ReducedMotionFallbackKind[] = ['static', 'opacityOnly', 'borderOnly'];
    const hz = 1000 / Math.max(1, lp.periodMs + lp.restIntervalMs);
    controlsHtml = `
      <div class="gdt-drawer-alias-box">
        <div class="alias-head">
          <span>실효 반복 주파수 (XAG 118 광과민성 검사)</span>
          <strong>${hz.toFixed(2)} Hz</strong>
        </div>
        <p>${hz <= 3.0 ? '안전 기준(≤ 3.0 Hz) 이내입니다.' : '주의: 3.0 Hz를 초과합니다. 주기 또는 휴지기를 늘리세요.'}</p>
      </div>
      <div class="gdt-field-group">
        <label>1회 주기 시간 (Period) <span>${lp.periodMs}ms</span></label>
        <input type="range" min="250" max="6000" step="50" value="${lp.periodMs}" data-tok-loop="${path}" data-lprop="periodMs" />
      </div>
      <div class="gdt-field-group">
        <label>반복 휴지기 (Rest Interval) <span>${lp.restIntervalMs}ms</span></label>
        <input type="range" min="0" max="5000" step="100" value="${lp.restIntervalMs}" data-tok-loop="${path}" data-lprop="restIntervalMs" />
      </div>
      <div class="gdt-field-group">
        <label>연출 진폭 (Amplitude) <span>${Math.round(lp.amplitude * 100)}%</span></label>
        <input type="range" min="0.05" max="1" step="0.05" value="${lp.amplitude}" data-tok-loop="${path}" data-lprop="amplitude" />
      </div>
      <div class="gdt-field-group">
        <label>파형 곡선 (Waveform)</label>
        <select data-tok-loop="${path}" data-lprop="waveform">
          ${waveforms.map((w) => `<option value="${w}" ${lp.waveform === w ? 'selected' : ''}>${w}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>위상 오프셋 (Phase Offset) <span>${lp.phaseOffsetMs}ms</span></label>
        <input type="range" min="0" max="1200" step="20" value="${lp.phaseOffsetMs}" data-tok-loop="${path}" data-lprop="phaseOffsetMs" />
      </div>
      <div class="gdt-field-group">
        <label>모션 축소(Reduced Motion) 대체</label>
        <select data-tok-loop="${path}" data-lprop="reducedMotionFallback">
          ${fallbacks.map((fb) => `<option value="${fb}" ${lp.reducedMotionFallback === fb ? 'selected' : ''}>${fb}</option>`).join('')}
        </select>
      </div>
    `;
  } else if (entry.type === 'motion.transition') {
    const tr = entry.resolvedValue as MotionTransitionValue;
    const policies: InterruptPolicyKind[] = ['retarget', 'reverse', 'snap', 'queue'];
    const layers: LayerRelationKind[] = ['sameLayerPush', 'higherLayerOverlay'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label>레이어 공간 관계 (Layer Relation)</label>
        <select data-tok-transition="${path}" data-trprop="layerRelation">
          ${layers.map((lr) => `<option value="${lr}" ${tr.layerRelation === lr ? 'selected' : ''}>${lr === 'sameLayerPush' ? '동일 레이어 밀어내기 (Push)' : '상위 레이어 덮기 (Overlay)'}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>퇴장·진입 중첩 비율 (Overlap) <span>${Math.round(tr.overlapRatio * 100)}%</span></label>
        <input type="range" min="0" max="0.9" step="0.05" value="${tr.overlapRatio}" data-tok-transition="${path}" data-trprop="overlapRatio" />
      </div>
      <div class="gdt-field-group">
        <label>축 이동 거리 (Travel) <span>${tr.travelPx}px</span></label>
        <input type="range" min="0" max="96" step="2" value="${tr.travelPx}" data-tok-transition="${path}" data-trprop="travelPx" />
      </div>
      <div class="gdt-field-group">
        <label>깊이/컨테이너 스케일 변화 <span>${tr.scaleDelta.toFixed(2)}x</span></label>
        <input type="range" min="0.82" max="1.08" step="0.01" value="${tr.scaleDelta}" data-tok-transition="${path}" data-trprop="scaleDelta" />
      </div>
      <div class="gdt-field-group">
        <label>중간 입력 인터럽트 정책 (Interrupt Policy)</label>
        <select data-tok-transition="${path}" data-trprop="interruptPolicy">
          ${policies.map((p) => `<option value="${p}" ${tr.interruptPolicy === p ? 'selected' : ''}>${p === 'retarget' ? 'retarget (속도 유지 선회)' : p === 'reverse' ? 'reverse (즉시 역재생)' : p === 'snap' ? 'snap (즉시 완료 후 전환)' : 'queue (대기열 순차)'}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>전환 중 입력 허용 (Mid-Flight Input)</label>
        <select data-tok-transition="${path}" data-trprop="allowMidFlightInput">
          <option value="true" ${tr.allowMidFlightInput ? 'selected' : ''}>허용 (입력 차단 없음 · 권장)</option>
          <option value="false" ${!tr.allowMidFlightInput ? 'selected' : ''}>차단 (완료 대기)</option>
        </select>
      </div>
      <div class="gdt-field-group">
        <label>최소 완료 비율 (Exit Time) <span>${Math.round(tr.exitTimeRatio * 100)}%</span></label>
        <input type="range" min="0" max="0.8" step="0.05" value="${tr.exitTimeRatio}" data-tok-transition="${path}" data-trprop="exitTimeRatio" />
      </div>
    `;
  } else if (entry.type === 'motion.feedback') {
    const fb = entry.resolvedValue as MotionFeedbackValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>주 지속시간 (Primary Duration) <span>${fb.durationMs}ms</span></label>
        <input type="range" min="80" max="1800" step="20" value="${fb.durationMs}" data-tok-feedback="${path}" data-fbprop="durationMs" />
      </div>
      <div class="gdt-field-group">
        <label>보조/복귀 시간 (Secondary Duration) <span>${fb.secondaryDurationMs}ms</span></label>
        <input type="range" min="60" max="2400" step="20" value="${fb.secondaryDurationMs}" data-tok-feedback="${path}" data-fbprop="secondaryDurationMs" />
      </div>
      <div class="gdt-field-group">
        <label>강도/저항/감쇠 계수 (Factor) <span>${Math.round(fb.factor * 100)}%</span></label>
        <input type="range" min="0.05" max="1" step="0.02" value="${fb.factor}" data-tok-feedback="${path}" data-fbprop="factor" />
      </div>
      <div class="gdt-field-group">
        <label>최소 스케일 하한 (Min Scale) <span>${fb.minScale.toFixed(2)}x</span></label>
        <input type="range" min="0.15" max="1" step="0.02" value="${fb.minScale}" data-tok-feedback="${path}" data-fbprop="minScale" />
      </div>
      <div class="gdt-field-group">
        <label>최대 갱신 주파수 (Max Hz · 0=연속) <span>${fb.maxUpdateHz}Hz</span></label>
        <input type="range" min="0" max="60" step="5" value="${fb.maxUpdateHz}" data-tok-feedback="${path}" data-fbprop="maxUpdateHz" />
      </div>
    `;
  } else if (entry.type === 'motion.inputProfile') {
    const ip = entry.resolvedValue as MotionInputProfileValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>공간 모션 배율 (Motion Scale) <span>${Math.round(ip.motionScale * 100)}%</span></label>
        <input type="range" min="0.4" max="1.4" step="0.04" value="${ip.motionScale}" data-tok-inputprof="${path}" data-ipprop="motionScale" />
      </div>
      <div class="gdt-field-group">
        <label>호버 피드백 가중치 (Hover Weight) <span>${Math.round(ip.hoverWeight * 100)}%</span></label>
        <input type="range" min="0" max="1" step="0.1" value="${ip.hoverWeight}" data-tok-inputprof="${path}" data-ipprop="hoverWeight" />
      </div>
      <div class="gdt-field-group">
        <label>이동 포커스 링 시간 (Focus Travel) <span>${ip.focusTravelMs}ms</span></label>
        <input type="range" min="0" max="280" step="10" value="${ip.focusTravelMs}" data-tok-inputprof="${path}" data-ipprop="focusTravelMs" />
      </div>
      <div class="gdt-field-group">
        <label>눌림 압축 배율 (Press Weight) <span>${ip.pressScaleWeight.toFixed(2)}x</span></label>
        <input type="range" min="0.6" max="1.5" step="0.05" value="${ip.pressScaleWeight}" data-tok-inputprof="${path}" data-ipprop="pressScaleWeight" />
      </div>
    `;
  } else if (entry.type === 'motion.accessibility') {
    const ac = entry.resolvedValue as MotionAccessibilityValue;
    const tiers: MotionAccessibilityTier[] = ['full', 'reduced', 'minimal'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label>기본 모션 접근성 등급</label>
        <select data-tok-a11y="${path}" data-aprop="defaultTier">
          ${tiers.map((t) => `<option value="${t}" ${ac.defaultTier === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>축소 모드 변위 배율 <span>${Math.round(ac.reducedMotionScale * 100)}%</span></label>
        <input type="range" min="0" max="0.5" step="0.02" value="${ac.reducedMotionScale}" data-tok-a11y="${path}" data-aprop="reducedMotionScale" />
      </div>
      <div class="gdt-field-group">
        <label>축소 모드 크로스페이드 시간 <span>${ac.reducedCrossfadeMs}ms</span></label>
        <input type="range" min="60" max="300" step="10" value="${ac.reducedCrossfadeMs}" data-tok-a11y="${path}" data-aprop="reducedCrossfadeMs" />
      </div>
      <div class="gdt-field-group">
        <label>축소 시 자율 루프 자동 정지 (XAG 117)</label>
        <select data-tok-a11y="${path}" data-aprop="pauseAutonomousLoops">
          <option value="true" ${ac.pauseAutonomousLoops ? 'selected' : ''}>자동 정지 (권장)</option>
          <option value="false" ${!ac.pauseAutonomousLoops ? 'selected' : ''}>유지</option>
        </select>
      </div>
      <div class="gdt-field-group">
        <label>광과민성 점멸 상한 (XAG 118) <span>${ac.maxFlashHz.toFixed(1)}Hz</span></label>
        <input type="range" min="1" max="3" step="0.2" value="${ac.maxFlashHz}" data-tok-a11y="${path}" data-aprop="maxFlashHz" />
      </div>
      <div class="gdt-field-group">
        <label>스태거 총 예산 상한 <span>${ac.maxTotalStaggerMs}ms</span></label>
        <input type="range" min="200" max="600" step="20" value="${ac.maxTotalStaggerMs}" data-tok-a11y="${path}" data-aprop="maxTotalStaggerMs" />
      </div>
      <div class="gdt-field-group">
        <label>고빈도 Productive 응답 상한 <span>${ac.maxProductiveDurationMs}ms</span></label>
        <input type="range" min="140" max="340" step="10" value="${ac.maxProductiveDurationMs}" data-tok-a11y="${path}" data-aprop="maxProductiveDurationMs" />
      </div>
    `;
  } else if (entry.type === 'motion.clip') {
    const cl = entry.resolvedValue as MotionClipValue;
    const triggers: MotionClipTrigger[] = ['state', 'event', 'loop', 'enter', 'exit'];
    const fallbacks: Array<ReducedMotionFallbackKind | 'none'> = ['static', 'opacityOnly', 'borderOnly', 'none'];
    const cycleMs = cl.durationMs + (cl.iterations === 0 ? (cl.restIntervalMs ?? 0) : 0);
    const hz = cl.iterations === 0 ? 1000 / Math.max(1, cycleMs) : 0;
    const kfList = Array.isArray(cl.keyframes) ? cl.keyframes : [];
    const kfSummary = kfList
      .map((kf) => {
        const parts: string[] = [`${Math.round(kf.at * 100)}%`];
        if (kf.translateX) parts.push(`X:${kf.translateX}px`);
        if (kf.translateY) parts.push(`Y:${kf.translateY}px`);
        if (kf.scaleX !== undefined && kf.scaleX !== 1) parts.push(`S:${kf.scaleX}`);
        if (kf.rotateDeg) parts.push(`R:${kf.rotateDeg}°`);
        if (kf.opacity !== undefined) parts.push(`Op:${kf.opacity}`);
        if (kf.brightness !== undefined && kf.brightness !== 1) parts.push(`Br:${kf.brightness}`);
        if (kf.glow !== undefined) parts.push(`Gl:${kf.glow}`);
        if (kf.sheenProgress !== undefined) parts.push(`Sh:${kf.sheenProgress}`);
        return parts.join(' ');
      })
      .join(' → ');
    controlsHtml = `
      ${
        hasClipTracks(entry.rawValue)
          ? '<div class="gdt-drawer-alias-box"><p>이 클립은 테마의 시간 토큰을 따라 움직입니다. 여기서 수정하면 지금 값으로 고정됩니다.</p></div>'
          : ''
      }
      <div class="gdt-field-group">
        <label>트리거 유형 (Trigger)</label>
        <select data-tok-clip="${path}" data-clprop="trigger">
          ${triggers.map((t) => `<option value="${t}" ${cl.trigger === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="gdt-field-group">
        <label>모션 도메인 (Domain)</label>
        <select data-tok-clip="${path}" data-clprop="domain">
          <option value="spatial" ${cl.domain === 'spatial' ? 'selected' : ''}>Spatial (위치·크기·회전 허용)</option>
          <option value="effects" ${cl.domain === 'effects' ? 'selected' : ''}>Effects (투명도·광량·스윕 전용)</option>
        </select>
      </div>
      <div class="gdt-field-group">
        <label>재생 시간 (Duration) <span>${cl.durationMs}ms</span></label>
        <input type="range" min="80" max="4000" step="20" value="${cl.durationMs}" data-tok-clip="${path}" data-clprop="durationMs" />
      </div>
      <div class="gdt-field-group">
        <label>반복 횟수 (0 = 무한 루프) <span>${cl.iterations === 0 ? '무한' : `${cl.iterations}회`}</span></label>
        <input type="range" min="0" max="5" step="1" value="${cl.iterations}" data-tok-clip="${path}" data-clprop="iterations" />
      </div>
      <div class="gdt-field-group">
        <label>루프 휴식 간격 (Rest Interval) <span>${cl.restIntervalMs ?? 0}ms</span></label>
        <input type="range" min="0" max="4000" step="100" value="${cl.restIntervalMs ?? 0}" data-tok-clip="${path}" data-clprop="restIntervalMs" />
      </div>
      <div class="gdt-field-group">
        <label>모션 축소 대체 (XAG 117)</label>
        <select data-tok-clip="${path}" data-clprop="reducedFallback">
          ${fallbacks.map((f) => `<option value="${f}" ${cl.reducedFallback === f ? 'selected' : ''}>${f}</option>`).join('')}
        </select>
      </div>
      ${
        cl.iterations === 0
          ? `<div class="gdt-drawer-audit-box ${hz > 3.0 ? 'is-danger' : 'is-safe'}">
              <span>XAG 118 점멸 주파수</span>
              <strong>${hz.toFixed(2)}Hz ${hz > 3.0 ? '⚠ 3Hz 초과' : '✓ 안전'}</strong>
            </div>`
          : ''
      }
      <div class="gdt-field-group">
        <label>정규화 키프레임 (${kfList.length} stops · 엔진 공용 JSON)</label>
        <div class="gdt-drawer-kf-summary">${escapeHtml(kfSummary)}</div>
        <textarea rows="5" class="gdt-code-textarea" data-tok-clip="${path}" data-clprop="keyframesJson">${escapeHtml(JSON.stringify(kfList, null, 2))}</textarea>
      </div>
    `;
  } else if (entry.type === 'dimension') {
    const dim = entry.resolvedValue as DimensionValue;
    const isLetterSpacing = path.startsWith('typography.letterSpacing.');
    const isFractional = path.startsWith('material.stroke.') || isLetterSpacing;
    const minPx = isLetterSpacing ? -2 : 0;
    const maxPx = isLetterSpacing
      ? 6
      : path.includes('card')
        ? 360
        : path.includes('slot')
          ? 140
          : path.startsWith('material.')
            ? 28
            : 96;
    const step = isLetterSpacing ? 0.1 : isFractional ? 0.5 : 1;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>크기 수치 (${dim.unit}) <span>${dim.value}${dim.unit}</span></label>
        <input type="range" min="${minPx}" max="${maxPx}" step="${step}" value="${dim.value}" data-tok-dim="${path}" data-unit="${dim.unit}" />
      </div>
    `;
  } else if (entry.type === 'duration') {
    const dur = entry.resolvedValue as DurationValue;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>지속 시간 (ms) <span>${dur.value}ms</span></label>
        <input type="range" min="20" max="1200" step="10" value="${dur.value}" data-tok-dur="${path}" />
      </div>
    `;
  } else if (entry.type === 'number') {
    const num = typeof entry.resolvedValue === 'number' ? entry.resolvedValue : 0;
    const isLayer = path.startsWith('layer.');
    const isLineHeight = path.startsWith('typography.lineHeight.');
    const minN = isLayer ? 0 : isLineHeight ? 1.0 : 0;
    const maxN = isLayer ? 1000 : isLineHeight ? 2.2 : 1;
    const stepN = isLayer ? 10 : isLineHeight ? 0.05 : 0.02;
    const displayVal = isLayer
      ? `z-${Math.round(num)}`
      : isLineHeight
        ? `${num.toFixed(2)}×`
        : `${Math.round(num * 100)}% (${num.toFixed(2)})`;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>${isLayer ? '레이어 Z-Index' : isLineHeight ? '행간 배율 (Line Height)' : '수치 값'} <span>${displayVal}</span></label>
        <input type="range" min="${minN}" max="${maxN}" step="${stepN}" value="${num}" data-tok-num="${path}" />
      </div>
    `;
  } else if (entry.type === 'fontWeight') {
    const fw = typeof entry.resolvedValue === 'number' ? entry.resolvedValue : 600;
    controlsHtml = `
      <div class="gdt-field-group">
        <label>글꼴 굵기 (Font Weight) <span>${fw}</span></label>
        <input type="range" min="300" max="900" step="100" value="${fw}" data-tok-fw="${path}" />
      </div>
    `;
  } else if (entry.type === 'fontFamily') {
    const arr = Array.isArray(entry.resolvedValue) ? (entry.resolvedValue as string[]) : ['Pretendard', 'sans-serif'];
    controlsHtml = `
      <div class="gdt-field-group">
        <label for="gdt-token-font">서체 패밀리 (쉼표로 구분)</label>
        <input id="gdt-token-font" type="text" data-tok-font="${path}" value="${escapeHtml(arr.join(', '))}" />
      </div>
    `;
  } else {
    controlsHtml = `<pre class="gdt-drawer-json">${escapeHtml(JSON.stringify(entry.resolvedValue, null, 2))}</pre>`;
  }

  return `
    <aside class="gdt-token-drawer">
      <div class="gdt-drawer-head">
        <div>
          <span class="type-pill">${entry.type}</span>
          <h3>${escapeHtml(path)}</h3>
          ${entry.description ? `<p class="gdt-drawer-desc">${escapeHtml(entry.description)}</p>` : ''}
        </div>
        <button type="button" class="gdt-icon-btn" data-close-drawer="1" title="닫기">${icon('close', 15)}</button>
      </div>
      <div class="gdt-drawer-body">
        ${aliasBannerHtml}
        ${controlsHtml}
      </div>
      <div class="gdt-drawer-foot">
        ${
          isOverridden
            ? `<button type="button" class="gdt-btn sm ghost" data-reset-token="${path}">${icon('rotateCcw', 13)} 기본값 복원</button>`
            : `<span>${aliasTarget ? '원본 토큰 참조 중' : '현재 프로젝트 기본값'}</span>`
        }
        <button type="button" class="gdt-btn sm primary" data-close-drawer="1">완료</button>
      </div>
    </aside>
  `;
}
