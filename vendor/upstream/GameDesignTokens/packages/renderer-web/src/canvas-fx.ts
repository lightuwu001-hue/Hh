/**
 * @gdt/renderer-web — Deterministic Canvas 2D Situation FX Overlay Renderer
 * Draws SurfaceFX (flash, sheen, shockwaveRing, vignettePulse, letterbox, scanlineSweep),
 * ballistic Particles, and Bezier Fly-to-HUD Orbs purely from `EvaluatedRecipeFrame`.
 */

import type { EvaluatedRecipeFrame } from '@gdt/director';

export interface AnchorPointPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

function resolveLogicalAnchorPx(anchor: string, stageW: number, stageH: number): { x: number; y: number } {
  switch (anchor) {
    case 'topStart':
      return { x: stageW * 0.12, y: stageH * 0.1 };
    case 'topCenter':
      return { x: stageW * 0.5, y: stageH * 0.1 };
    case 'topEnd':
      return { x: stageW * 0.88, y: stageH * 0.08 };
    case 'bottomStart':
      return { x: stageW * 0.14, y: stageH * 0.86 };
    case 'bottomEnd':
      return { x: stageW * 0.86, y: stageH * 0.86 };
    default:
      return { x: stageW * 0.5, y: stageH * 0.5 };
  }
}

export function renderCanvasFxOverlay(
  ctx: CanvasRenderingContext2D,
  stageW: number,
  stageH: number,
  frame: EvaluatedRecipeFrame | null,
  targetBox?: AnchorPointPx | null
): void {
  ctx.clearRect(0, 0, stageW, stageH);
  if (!frame) return;

  const originX = targetBox ? targetBox.x + targetBox.width / 2 : stageW / 2;
  const originY = targetBox ? targetBox.y + targetBox.height / 2 : stageH / 2;
  const boxW = targetBox ? targetBox.width : stageW * 0.36;
  const boxH = targetBox ? targetBox.height : stageH * 0.22;

  // 1. Surface FX Layers
  for (const fx of frame.surfaceFx) {
    if (fx.intensity <= 0.005) continue;
    ctx.save();

    if (fx.fxKind === 'letterbox') {
      const barH = fx.radiusOrThicknessPx * fx.intensity;
      ctx.fillStyle = fx.colorCss;
      ctx.globalAlpha = 0.94;
      ctx.fillRect(0, 0, stageW, barH);
      ctx.fillRect(0, stageH - barH, stageW, barH);
    } else if (fx.fxKind === 'vignettePulse') {
      const grad = ctx.createRadialGradient(
        stageW / 2,
        stageH / 2,
        stageH * 0.25,
        stageW / 2,
        stageH / 2,
        stageW * 0.68
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, fx.colorCss);
      ctx.globalAlpha = fx.intensity * 0.65;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, stageW, stageH);
    } else if (fx.fxKind === 'scanlineSweep') {
      const sweepY = fx.progress * stageH;
      const grad = ctx.createLinearGradient(0, sweepY - 90, 0, sweepY + 30);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.75, fx.colorCss);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = fx.intensity * 0.55;
      ctx.fillStyle = grad;
      ctx.fillRect(0, Math.max(0, sweepY - 90), stageW, 120);
    } else if (fx.fxKind === 'flash') {
      ctx.globalAlpha = fx.intensity * 0.62;
      ctx.fillStyle = fx.colorCss;
      if (targetBox) {
        ctx.beginPath();
        ctx.roundRect(targetBox.x - 4, targetBox.y - 4, targetBox.width + 8, targetBox.height + 8, 10);
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, stageW, stageH);
      }
    } else if (fx.fxKind === 'sheenSweep') {
      const x0 = originX - boxW * 0.65 + fx.progress * boxW * 1.3;
      const grad = ctx.createLinearGradient(x0 - 48, originY - 40, x0 + 48, originY + 40);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, fx.colorCss);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = fx.intensity * 0.7;
      ctx.fillStyle = grad;
      ctx.fillRect(originX - boxW / 2, originY - boxH / 2, boxW, boxH);
    } else if (fx.fxKind === 'shockwaveRing') {
      const radius = 14 + fx.progress * fx.radiusOrThicknessPx;
      ctx.globalAlpha = fx.intensity;
      ctx.strokeStyle = fx.colorCss;
      ctx.lineWidth = Math.max(1.5, (1 - fx.progress) * 7);
      ctx.beginPath();
      ctx.arc(originX, originY, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 2. Deterministic Ballistic Particles
  for (const pt of frame.particles) {
    if (pt.alpha <= 0.01) continue;
    ctx.save();
    ctx.translate(originX + pt.x, originY + pt.y);
    ctx.rotate((pt.rotationDeg * Math.PI) / 180);
    ctx.globalAlpha = pt.alpha;
    ctx.fillStyle = pt.colorCss;
    ctx.strokeStyle = pt.colorCss;

    const r = pt.size;
    if (pt.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.3);
      ctx.lineTo(r * 0.75, r * 0.4);
      ctx.lineTo(-r * 0.55, r * 0.9);
      ctx.closePath();
      ctx.fill();
    } else if (pt.shape === 'spark') {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.6, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.shape === 'plus') {
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.stroke();
    } else if (pt.shape === 'rune') {
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.stroke();
    } else if (pt.shape === 'confetti') {
      ctx.fillRect(-r * 0.7, -r * 0.4, r * 1.4, r * 0.8);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // 3. Bezier Fly-to-HUD Orbs
  for (const orb of frame.flights) {
    const startPt = targetBox
      ? { x: originX, y: originY }
      : resolveLogicalAnchorPx(orb.fromAnchor, stageW, stageH);
    const endPt = resolveLogicalAnchorPx(orb.toAnchor, stageW, stageH);
    const ctrlX = (startPt.x + endPt.x) / 2;
    const ctrlY = Math.min(startPt.y, endPt.y) + orb.arcHeightPx;

    const evalQuad = (t: number) => {
      const inv = 1 - t;
      return {
        x: inv * inv * startPt.x + 2 * inv * t * ctrlX + t * t * endPt.x,
        y: inv * inv * startPt.y + 2 * inv * t * ctrlY + t * t * endPt.y,
      };
    };

    ctx.save();
    ctx.fillStyle = orb.colorCss;
    for (let s = 0; s < orb.trailProgresses.length; s++) {
      const tp = evalQuad(orb.trailProgresses[s]!);
      ctx.globalAlpha = orb.alpha * (0.45 * (1 - s / (orb.trailProgresses.length + 1)));
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, Math.max(2, 6 - s * 0.8), 0, Math.PI * 2);
      ctx.fill();
    }

    const head = evalQuad(orb.progress);
    ctx.globalAlpha = orb.alpha;
    ctx.shadowColor = orb.colorCss;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hitstop micro-indicator border flash
  if (frame.shake.inHitstop) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 245, 200, 0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, stageW - 4, stageH - 4);
    ctx.restore();
  }
}
