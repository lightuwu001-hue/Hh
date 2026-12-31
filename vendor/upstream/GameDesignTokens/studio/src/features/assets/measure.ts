import type { AssetListItem, AssetMetadataPatch } from '@gdt/schema';

/** True when the browser can still find out the size or length of this asset */
export function needsMeasuring(item: AssetListItem): boolean {
  if (item.missing || item.kind === 'font') return false;
  return item.kind === 'audio' ? !item.durationMs : !item.width;
}

/** Size in pixels and length of an asset. Null when the browser cannot read the file. */
export function measureAsset(item: AssetListItem): Promise<AssetMetadataPatch | null> {
  return new Promise((done) => {
    if (item.kind === 'image' || item.kind === 'icon') {
      const img = new Image();
      img.onload = () => done(img.naturalWidth ? { width: img.naturalWidth, height: img.naturalHeight } : null);
      img.onerror = () => done(null);
      img.src = item.url;
      return;
    }
    const media = document.createElement(item.kind === 'video' ? 'video' : 'audio');
    media.preload = 'metadata';
    media.onloadedmetadata = () => {
      const size =
        media instanceof HTMLVideoElement && media.videoWidth
          ? { width: media.videoWidth, height: media.videoHeight }
          : {};
      const length = Number.isFinite(media.duration) && media.duration > 0 ? { durationMs: media.duration * 1000 } : {};
      const patch = { ...size, ...length };
      media.removeAttribute('src');
      done(Object.keys(patch).length > 0 ? patch : null);
    };
    media.onerror = () => done(null);
    media.src = item.url;
  });
}
