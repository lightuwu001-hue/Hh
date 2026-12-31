import { buildDesignSystemCssVarsMap } from '@gdt/renderer-web';
import type { StudioContext } from '../../app/context.js';
import type { AppState } from '../../app/state.js';
import { authoredPartsSignature, renderAuthoredDockContent, showsAuthoredParts } from './authored-parts-view.js';
import { sendMuted } from './part-sounds-frame.js';
import { renderPartSounds } from './part-sounds-view.js';
import type { PlaygroundState } from './state.js';

const partsFrame = () => document.getElementById('gdt-parts-iframe') as HTMLIFrameElement | null;

/** 부품이 그대로면 iframe을 두고 토큰 값과 토큰 패널만 바꾼다. 새로 그려야 하면 false. */
export function patchAuthoredParts(state: AppState): boolean {
  const frame = partsFrame();
  const dock = document.getElementById('lab-token-dock');
  if (!frame || !dock || !showsAuthoredParts(state.ds, state.pg)) return false;
  if (frame.dataset.partsSig !== authoredPartsSignature(state.ds)) return false;
  frame.contentWindow?.postMessage(
    { __gdtParent: true, type: 'gdt:set-tokens', vars: buildDesignSystemCssVarsMap(state.ds) },
    '*'
  );
  sendMuted(frame, state.muted);
  dock.innerHTML = renderAuthoredDockContent(state.ds, state.editingTokenPath, renderPartSounds(state));
  return true;
}

export function bindAuthoredParts({ root, state, render }: Pick<StudioContext, 'root' | 'state' | 'render'>): void {
  root.addEventListener('click', (ev) => {
    const source = (ev.target as HTMLElement).closest<HTMLElement>('[data-part-source]')?.dataset.partSource;
    if (!source || source === state.pg.partSource) return;
    state.pg.partSource = source as PlaygroundState['partSource'];
    state.pg.selectedId = '';
    state.editingTokenPath = null;
    render();
  });
}
