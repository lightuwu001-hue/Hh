/**
 * @gdt/studio — Cuts the UI regions out of the user's reference images, for every host
 *
 * Owns: which regions are cut, their size and scale, the files and labels that come out.
 * Must not know: how an image is decoded or scaled (`openImage` is given by the host).
 */
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const MAX_REGIONS = 3;
const PADDING = 0.02;

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** @returns the pixels to cut and the size to save them in, or null when the region is not worth cutting */
function planCrop(region, { width, height }) {
  if (width < 64 || height < 64) return null;
  const x0 = clamp01(region.x);
  const y0 = clamp01(region.y);
  const w0 = clamp01(region.w);
  const h0 = clamp01(region.h);
  if (w0 < 0.05 || h0 < 0.05) return null;

  const nx = Math.max(0, x0 - PADDING);
  const ny = Math.max(0, y0 - PADDING);
  const nx2 = Math.min(1, x0 + w0 + PADDING);
  const ny2 = Math.min(1, y0 + h0 + PADDING);

  const rx = Math.max(0, Math.min(width - 1, Math.floor(nx * width)));
  const ry = Math.max(0, Math.min(height - 1, Math.floor(ny * height)));
  const rw = Math.max(1, Math.min(width - rx, Math.round((nx2 - nx) * width)));
  const rh = Math.max(1, Math.min(height - ry, Math.round((ny2 - ny) * height)));
  if (rw < 40 || rh < 40) return null;
  if (rw >= width * 0.94 && rh >= height * 0.94) return null;

  // Mildly upscale tiny UI crops so 1-2px borders & bevel highlights remain legible to VLMs
  const maxSide = Math.max(rw, rh);
  const scale = maxSide < 360 ? Math.min(2, 520 / maxSide) : 1;
  return {
    box: { x: rx, y: ry, width: rw, height: rh },
    size: { width: Math.max(1, Math.round(rw * scale)), height: Math.max(1, Math.round(rh * scale)) },
  };
}

/**
 * A region that cannot be cut is left out; nothing here fails the task.
 * @param openImage (path) => { width, height, crop(box, size) => PNG bytes }, or null when it cannot be read. May be async
 * @returns {Promise<{ path: string, label: string, refIndex: number }[]>}
 */
async function cropReferenceRegions(imagePaths, uiRegions, outDir, openImage) {
  if (!Array.isArray(imagePaths) || imagePaths.length === 0) return [];
  if (!Array.isArray(uiRegions) || uiRegions.length === 0) return [];
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    return [];
  }

  const results = [];
  for (const region of uiRegions.slice(0, MAX_REGIONS)) {
    if (!region || typeof region !== 'object') continue;
    const rawIdx = Number.isFinite(Number(region.refIndex)) ? Math.floor(Number(region.refIndex)) : 0;
    const refIndex = Math.max(0, Math.min(imagePaths.length - 1, rawIdx));
    const srcPath = imagePaths[refIndex];
    if (!srcPath || !existsSync(srcPath)) continue;
    try {
      const image = await openImage(srcPath);
      const plan = image && planCrop(region, image);
      if (!plan) continue;
      const png = await image.crop(plan.box, plan.size);
      if (!png?.length) continue;
      const path = join(outDir, `ui-crop-${results.length + 1}.png`);
      writeFileSync(path, png);
      results.push({
        path,
        label: String(region.label || `UI 크롬 영역 ${results.length + 1}`).slice(0, 60),
        refIndex,
      });
    } catch {
      // Ignore individual crop failure
    }
  }
  return results;
}

module.exports = { cropReferenceRegions };
