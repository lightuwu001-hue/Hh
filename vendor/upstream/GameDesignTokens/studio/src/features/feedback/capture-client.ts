import { resolveScreenState } from '@gdt/core';
import { buildCustomScreenSrcdoc } from '@gdt/renderer-web';
import type { FeedbackItem } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { getKnownAssetIds } from '../assets/known-assets.js';
import { intersectRects, stageCropForTarget, stageCropToPage, type PixelRect } from './crop.js';
import { isLabItem, setPicturePath } from './model.js';

type CaptureReply = { ok: true; path: string } | { ok: false; error: string };
type AfterShot = { itemId: string; actId: string; crop: PixelRect };
type AfterReply =
  | { ok: true; pictures: Array<{ itemId: string; path: string }>; errors: string[] }
  | { ok: false; error: string };

/** Added to window.gdtDesktop by studio/electron/preload.cjs */
interface FeedbackCaptureBridge {
  captureFeedbackPicture(request: { itemId: string; rect: PixelRect }): Promise<CaptureReply>;
  captureFeedbackAfter(request: { documentHtml: string; shots: AfterShot[] }): Promise<AfterReply>;
}

function getBridge(): FeedbackCaptureBridge | null {
  const desktop = window.gdtDesktop as Partial<FeedbackCaptureBridge> | undefined;
  return desktop?.captureFeedbackPicture && desktop.captureFeedbackAfter
    ? (desktop as FeedbackCaptureBridge)
    : null;
}

export function canCapturePictures(): boolean {
  return getBridge() !== null;
}

function toPixelRect(el: Element): PixelRect {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

function findPageRect(item: FeedbackItem): PixelRect | null {
  if (isLabItem(item)) {
    const section = document.getElementById(`lab-sec-${item.actId}`);
    const scroller = document.getElementById('gdt-pg-scroll');
    return section && scroller ? intersectRects(toPixelRect(section), toPixelRect(scroller)) : null;
  }
  const stage = document.getElementById('gdt-screen-stage-outer');
  if (!stage) return null;
  return stageCropToPage(stageCropForTarget(item.spatial), toPixelRect(stage), {
    width: window.innerWidth,
    height: window.innerHeight,
  });
}

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

const CAPTURING_CLASS = 'gdt-fb-capturing';
let hiddenCount = 0;

/** Hides memo pins and panels while the picture is taken, so it shows only the UI itself */
async function withoutFeedbackUi<T>(run: () => Promise<T>): Promise<T> {
  hiddenCount++;
  document.documentElement.classList.add(CAPTURING_CLASS);
  try {
    await nextFrame();
    await nextFrame();
    return await run();
  } finally {
    hiddenCount--;
    if (hiddenCount === 0) document.documentElement.classList.remove(CAPTURING_CLASS);
  }
}

/** Removes the picture files of a memo that no longer exists */
export async function deletePictures({ state, showToast }: StudioContext, itemId: string): Promise<void> {
  if (!state.localMode) return;
  try {
    const res = await fetch(`/api/feedback-pictures/${itemId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(await res.text());
  } catch (err) {
    showToast(`메모는 지웠지만 그림 파일을 지우지 못했습니다: ${errorText(err)}`);
  }
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Takes the picture of a memo that was just saved, then stores its path on the memo.
 * The memo itself is already saved, so a failure only costs the picture and is reported.
 */
export async function attachBeforePicture(context: StudioContext, item: FeedbackItem): Promise<void> {
  const { state, showToast, recomputeAndPersist } = context;
  const bridge = getBridge();
  if (!bridge) {
    showToast('메모를 저장했습니다.');
    return;
  }
  let reply: CaptureReply;
  try {
    reply = await withoutFeedbackUi<CaptureReply>(async () => {
      const rect = findPageRect(item);
      if (!rect) return { ok: false, error: '대상이 화면에 보이지 않습니다' };
      return bridge.captureFeedbackPicture({ itemId: item.id, rect });
    });
  } catch (err) {
    reply = { ok: false, error: errorText(err) };
  }
  if (!reply.ok) {
    showToast(`메모는 저장했지만 그림을 찍지 못했습니다: ${reply.error}`);
    return;
  }
  // state.feedback may have been reloaded meanwhile, so the memo is looked up again
  if (setPicturePath(state.feedback, item.id, 'before', reply.path)) recomputeAndPersist();
  else await deletePictures(context, item.id);
}

/** Renders the revised screen off screen and stores one picture per memo, cut at the same place as before */
export async function attachAfterPictures(
  context: StudioContext,
  screenId: string,
  items: readonly FeedbackItem[]
): Promise<void> {
  const { state, showToast, recomputeAndPersist } = context;
  const bridge = getBridge();
  const spec = state.registry.screens[screenId];
  if (!bridge || !spec?.customHtml || items.length === 0) return;

  const firstActId = spec.acts[0]?.id ?? 'default';
  // The off-screen renderer never switches to 'default', so the document must start there if it exists
  const startActId = spec.acts.some((a) => a.id === 'default') ? 'default' : firstActId;
  const documentHtml = buildCustomScreenSrcdoc({
    ds: state.ds,
    screen: resolveScreenState(state.registry, screenId, startActId, 'standard'),
    frame: null,
    assetIds: getKnownAssetIds(),
    assetBaseUrl: window.location.origin,
  });
  const shots = items.map((it) => ({
    itemId: it.id,
    actId: spec.acts.some((a) => a.id === it.actId) ? it.actId : firstActId,
    crop: stageCropForTarget(it.spatial),
  }));

  let reply: AfterReply;
  try {
    reply = await bridge.captureFeedbackAfter({ documentHtml, shots });
  } catch (err) {
    reply = { ok: false, error: errorText(err) };
  }
  if (!reply.ok) {
    showToast(`반영 뒤 그림을 찍지 못했습니다: ${reply.error}`);
    return;
  }
  let storedAny = false;
  for (const { itemId, path } of reply.pictures) {
    if (setPicturePath(state.feedback, itemId, 'after', path)) storedAny = true;
    else if (!state.feedback.items.some((x) => x.id === itemId)) await deletePictures(context, itemId);
  }
  if (storedAny) recomputeAndPersist();
  if (reply.errors.length > 0) showToast(`일부 그림을 찍지 못했습니다: ${reply.errors[0]}`);
}
