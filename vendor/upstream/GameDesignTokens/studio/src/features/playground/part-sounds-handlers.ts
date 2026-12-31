import type { StudioContext } from '../../app/context.js';
import { playInFrame, sendMuted, sendSounds } from './part-sounds-frame.js';
import { runSoundTask } from './part-sounds-run.js';

const partsFrame = () => document.getElementById('gdt-parts-iframe') as HTMLIFrameElement | null;

export function bindPartSounds(context: StudioContext): void {
  const { root, state, render, showToast } = context;

  async function giveSounds(frame: HTMLIFrameElement): Promise<void> {
    sendMuted(frame, state.muted);
    const items = state.localMode ? state.project.authoredDesign?.sounds?.items ?? [] : [];
    if (items.length === 0) return;
    try {
      const missing = await sendSounds(frame, items);
      if (!frame.isConnected || missing.join() === state.pg.missingSounds.join()) return;
      state.pg.missingSounds = missing;
      render();
    } catch (err) {
      showToast(`소리 파일을 읽지 못했습니다: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // The page asks by itself once it can take them, so it does not matter how long it loads
  window.addEventListener('message', (ev) => {
    const frame = partsFrame();
    if (!frame || ev.source !== frame.contentWindow) return;
    if (ev.data?.__gdtParts && ev.data.type === 'gdt:parts-ready') void giveSounds(frame);
  });

  root.addEventListener('click', (ev) => {
    const button = (ev.target as HTMLElement).closest<HTMLElement>('[data-play-sound], [data-sound-about], [data-make-sounds]');
    if (!button) return;
    const { playSound, soundAbout } = button.dataset;
    if (playSound !== undefined) {
      const frame = partsFrame();
      if (frame) playInFrame(frame, playSound);
    } else if (soundAbout !== undefined) {
      state.pg.soundAbout = state.pg.soundAbout === soundAbout ? '' : soundAbout;
      render();
      root.querySelector<HTMLTextAreaElement>('[data-sound-note]')?.focus();
    } else {
      void runSoundTask(context);
    }
  });

  root.addEventListener('input', (ev) => {
    if (ev.target instanceof HTMLTextAreaElement && ev.target.dataset.soundNote) state.pg.soundNote = ev.target.value;
  });
}
