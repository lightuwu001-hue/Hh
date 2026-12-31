/**
 * @gdt/studio — Crisp 1.5px-Stroke Monochrome SVG Iconography
 * Zero emojis across the entire Studio UI.
 */

export type StudioIconName =
  | 'swatch'
  | 'sliders'
  | 'grid'
  | 'layers'
  | 'volume'
  | 'volumeOff'
  | 'download'
  | 'plus'
  | 'check'
  | 'close'
  | 'chevronRight'
  | 'chevronLeft'
  | 'play'
  | 'rotateCcw'
  | 'pin'
  | 'copy'
  | 'folder'
  | 'cursor'
  | 'waveform'
  | 'spark'
  | 'lock'
  | 'shield'
  | 'sword'
  | 'bolt'
  | 'star'
  | 'diamond'
  | 'trash'
  | 'eye'
  | 'layout'
  | 'search'
  | 'pause'
  | 'stepBack'
  | 'stepForward'
  | 'wand'
  | 'arrowUp'
  | 'clock'
  | 'edit'
  | 'panelLeft'
  | 'help';

const PATHS: Record<StudioIconName, string> = {
  swatch:
    '<path d="M4 5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v11a3 3 0 0 1-6 0V5Z"/><path d="M11 7.5 14.3 4.2a2 2 0 0 1 2.8 0l2.7 2.7a2 2 0 0 1 0 2.8L13 16.5"/><path d="M13 19h6a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2h-2.5"/><circle cx="7.5" cy="16.5" r=".8" fill="currentColor"/>',
  sliders:
    '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="var(--st-surface, #fff)"/><circle cx="15" cy="12" r="2" fill="var(--st-surface, #fff)"/><circle cx="10" cy="18" r="2" fill="var(--st-surface, #fff)"/>',
  grid:
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  layers:
    '<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 12.5 12 17.5 21 12.5"/><polyline points="3 16.5 12 21.5 21 16.5"/>',
  volume:
    '<polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  volumeOff:
    '<polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><line x1="21" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="21" y2="15"/>',
  download:
    '<path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  check: '<polyline points="4.5 12.5 9.5 17.5 19.5 6.5"/>',
  close: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  chevronRight: '<polyline points="9 6 15 12 9 18"/>',
  chevronLeft: '<polyline points="15 6 9 12 15 18"/>',
  play: '<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/>',
  stepBack: '<line x1="6" y1="5" x2="6" y2="19"/><polygon points="18 5 9 12 18 19 18 5"/>',
  stepForward: '<line x1="18" y1="5" x2="18" y2="19"/><polygon points="6 5 15 12 6 19 6 5"/>',
  wand: '<path d="m15 4-1 1 5 5 1-1a2.8 2.8 0 0 0-4-4Z"/><path d="m13 6-9 9a2 2 0 0 0 0 3l1 1a2 2 0 0 0 3 0l9-9"/><line x1="19" y1="14" x2="21" y2="14"/><line x1="20" y1="13" x2="20" y2="15"/>',
  rotateCcw: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>',
  pin: '<path d="M12 17v5"/><path d="M8 3h8l-1 6 3 3v2H6v-2l3-3-1-6Z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2H19.5A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-12Z"/>',
  cursor: '<path d="M5 3l14 7.5-6.2 1.8L10.5 19 5 3Z"/>',
  waveform: '<line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="6" x2="8" y2="18"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="16" y1="7" x2="16" y2="17"/><line x1="20" y1="10" x2="20" y2="14"/>',
  spark: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 3l7 3v5c0 4.8-3 8.8-7 10-4-1.2-7-5.2-7-10V6l7-3Z"/>',
  sword: '<path d="M14.5 4.5 19.5 4.5 19.5 9.5 9.5 19.5 4.5 14.5 14.5 4.5Z"/><line x1="4" y1="20" x2="8" y2="16"/>',
  bolt: '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  star: '<polygon points="12 3 14.8 8.7 21 9.6 16.5 14 17.6 20.2 12 17.3 6.4 20.2 7.5 14 3 9.6 9.2 8.7 12 3"/>',
  diamond: '<polygon points="12 3 20 12 12 21 4 12 12 3"/>',
  trash: '<polyline points="4 7 20 7"/><path d="M9 7V4h6v3"/><path d="M6.5 7l1 13h9l1-13"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9.5" x2="21" y2="9.5"/><line x1="9.5" y1="9.5" x2="9.5" y2="20"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16" y2="16"/>',
  arrowUp: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  panelLeft: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 1c0 1.6-2.5 2-2.5 3.3"/><circle cx="12" cy="17" r=".7" fill="currentColor"/>',
};

export function icon(name: StudioIconName, size = 15, extraClass = ''): string {
  const cls = extraClass ? ` class="gdt-svg-icon ${extraClass}"` : ' class="gdt-svg-icon"';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}
