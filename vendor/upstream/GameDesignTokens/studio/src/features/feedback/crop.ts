import type { FeedbackSpatialTarget } from '@gdt/schema';

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;
/** Feedback coordinates are stored in 1920x1080 reference space; the stage itself is 1600x900 */
const REFERENCE_TO_STAGE = STAGE_WIDTH / 1920;
const PADDING = 32;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 200;

function fitSpan(center: number, size: number, limit: number): { start: number; size: number } {
  const span = Math.min(limit, Math.round(size));
  const start = Math.max(0, Math.min(limit - span, Math.round(center - span / 2)));
  return { start, size: span };
}

/**
 * Part of the 1600x900 stage a memo's picture shows: the target with some surroundings, or the
 * whole stage when the memo has no box. Before and after use the same part, so they line up.
 */
export function stageCropForTarget(
  spatial: Pick<FeedbackSpatialTarget, 'x' | 'y' | 'width' | 'height'>
): PixelRect {
  if (!spatial.width || !spatial.height) {
    return { x: 0, y: 0, width: STAGE_WIDTH, height: STAGE_HEIGHT };
  }
  const k = REFERENCE_TO_STAGE;
  const h = fitSpan(spatial.x * k, Math.max(MIN_WIDTH, spatial.width * k + PADDING * 2), STAGE_WIDTH);
  const v = fitSpan(spatial.y * k, Math.max(MIN_HEIGHT, spatial.height * k + PADDING * 2), STAGE_HEIGHT);
  return { x: h.start, y: v.start, width: h.size, height: v.size };
}

/** The visible part of `rect` inside `bounds`, or null when nothing useful is left */
export function intersectRects(rect: PixelRect, bounds: PixelRect): PixelRect | null {
  const x = Math.max(rect.x, bounds.x);
  const y = Math.max(rect.y, bounds.y);
  const width = Math.min(rect.x + rect.width, bounds.x + bounds.width) - x;
  const height = Math.min(rect.y + rect.height, bounds.y + bounds.height) - y;
  if (width < 8 || height < 8) return null;
  return { x, y, width, height };
}

/** Converts a stage crop to page pixels, for a stage drawn scaled at `stageOnPage` */
export function stageCropToPage(
  crop: PixelRect,
  stageOnPage: PixelRect,
  viewport: { width: number; height: number }
): PixelRect | null {
  const k = stageOnPage.width / STAGE_WIDTH;
  return intersectRects(
    {
      x: stageOnPage.x + crop.x * k,
      y: stageOnPage.y + crop.y * k,
      width: crop.width * k,
      height: crop.height * k,
    },
    { x: 0, y: 0, width: viewport.width, height: viewport.height }
  );
}
