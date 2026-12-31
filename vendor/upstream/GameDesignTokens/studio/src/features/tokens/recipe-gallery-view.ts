import type { ResolvedDesignSystem } from '@gdt/core';
import { getRecipeTotalDurationMs } from '@gdt/director';
import type { SituationRecipe } from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import type { MotionGalleryColors } from './clip-gallery-view.js';
import { STAGGER_SAMPLE_COUNT, resolveRecipeStagger } from './motion-preview.js';
import { renderMotionUsageHtml } from './motion-usage-view.js';

function renderRecipeCard(
  recipe: SituationRecipe,
  ds: ResolvedDesignSystem,
  colors: MotionGalleryColors
): string {
  const isList = resolveRecipeStagger(recipe, ds) !== undefined;
  const itemCount = isList ? STAGGER_SAMPLE_COUNT : 1;
  const items = Array.from(
    { length: itemCount },
    (_, i) => `
      <div
        class="gdt-motion-demo-box ${isList ? 'is-list-item' : ''}"
        data-recipe-item="1"
        style="background:${colors.cardBg};border:1.5px solid ${colors.accentHex};color:${colors.textHex};"
      ><span>${isList ? i + 1 : '예시'}</span></div>
    `
  ).join('');
  return `
    <div class="gdt-motion-card">
      <div
        class="gdt-dark-stage gdt-motion-stage gdt-preview-stage is-recipe"
        data-recipe-stage="${escapeHtml(recipe.id)}"
        style="background:${colors.canvasHex};"
      >
        <div class="gdt-recipe-items" data-recipe-items="1">${items}</div>
        <canvas class="gdt-recipe-fx" data-recipe-fx="1"></canvas>
        <span class="gdt-preview-scale" data-recipe-scale="1" hidden></span>
        <button
          type="button"
          class="gdt-motion-play-btn"
          data-play-recipe="${escapeHtml(recipe.id)}"
          title="상황 연출 재생"
        >${icon('play', 10)}</button>
      </div>
      <div class="gdt-token-meta">
        <div class="row1"><strong>${escapeHtml(recipe.name ?? recipe.id)}</strong></div>
        <code>${escapeHtml(recipe.id)} · 강도 ${recipe.intensity}/5 · ${Math.round(getRecipeTotalDurationMs(recipe, ds))}ms${isList ? ' · 항목별 시차' : ''}</code>
      </div>
      ${
        renderMotionUsageHtml(recipe.usage) ||
        `<div class="gdt-motion-usage"><p>${escapeHtml(recipe.description ?? '')}</p></div>`
      }
    </div>
  `;
}

export function renderRecipeGalleryHtml(
  ds: ResolvedDesignSystem,
  recipes: Record<string, SituationRecipe>,
  colors: MotionGalleryColors
): string {
  return `
    <div class="gdt-subblock">
      <div class="gdt-subblock-head">
        <h3>상황 연출 (Situation Recipes · 동작 · 효과 · 소리 조합)</h3>
      </div>
      <div class="gdt-four-col-grid">
        ${Object.values(recipes)
          .map((recipe) => renderRecipeCard(recipe, ds, colors))
          .join('')}
      </div>
    </div>
  `;
}
