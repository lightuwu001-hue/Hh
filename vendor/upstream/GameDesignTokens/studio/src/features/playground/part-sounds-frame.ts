/**
 * @gdt/studio — Hands the sounds and the mute to the parts page, which can load nothing itself.
 *
 * Owns: the messages to that page.
 * Must not know: when a part plays a sound, or how the page plays it.
 */
import type { AuthoredSound } from '@gdt/schema';

const post = (frame: HTMLIFrameElement, message: Record<string, unknown>, transfer: Transferable[] = []) =>
  frame.contentWindow?.postMessage({ __gdtParent: true, ...message }, '*', transfer);

export const sendMuted = (frame: HTMLIFrameElement, muted: boolean) => post(frame, { type: 'gdt:set-muted', muted });

export const playInFrame = (frame: HTMLIFrameElement, name: string) => post(frame, { type: 'gdt:play-sound', name });

/** @returns the names whose file the asset library does not have */
export async function sendSounds(frame: HTMLIFrameElement, items: readonly AuthoredSound[]): Promise<string[]> {
  const files: Record<string, ArrayBuffer> = {};
  const missing: string[] = [];
  await Promise.all(
    items.map(async ({ name, assetId }) => {
      const res = await fetch(`/api/assets/file/${assetId}`, { cache: 'no-store' });
      if (res.ok) files[name] = await res.arrayBuffer();
      else missing.push(name);
    })
  );
  post(frame, { type: 'gdt:set-sounds', files }, Object.values(files));
  return missing;
}
