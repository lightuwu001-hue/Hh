/**
 * @gdt/renderer-web — 5 Live Simulated In-Game 3D World Backdrops
 * Tests UI legibility over blinding white snowfields, dark dungeons, neon cyber combat,
 * sunlit meadows, and boss citadels — never over sterile white/gray web backgrounds.
 */

import type { BackdropSceneId } from '@gdt/schema';

export interface BackdropSceneMeta {
  id: BackdropSceneId;
  name: string;
  challengeNote: string;
  cssBackground: string;
  svgDecor: string;
}

export const BACKDROP_SCENES: Record<BackdropSceneId, BackdropSceneMeta> = {
  'dark-dungeon': {
    id: 'dark-dungeon',
    name: 'Abyssal Crypt (Dark Low-Light)',
    challengeNote: 'Tests subtle dark border visibility and HDR bloom balance.',
    cssBackground:
      'radial-gradient(circle at 50% 38%, #222938 0%, #111520 55%, #07090f 100%)',
    svgDecor: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;opacity:0.45;">
      <defs>
        <radialGradient id="torchA" cx="25%" cy="42%" r="30%"><stop offset="0%" stop-color="#ff8a3d" stop-opacity="0.38"/><stop offset="100%" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
        <radialGradient id="torchB" cx="76%" cy="38%" r="28%"><stop offset="0%" stop-color="#4cc9f0" stop-opacity="0.28"/><stop offset="100%" stop-color="#4cc9f0" stop-opacity="0"/></radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#torchA)"/>
      <rect width="1600" height="900" fill="url(#torchB)"/>
      <path d="M0 900 L220 320 L340 900 Z M1600 900 L1340 280 L1210 900 Z" fill="#090c14" opacity="0.8"/>
      <ellipse cx="800" cy="770" rx="520" ry="70" fill="none" stroke="#3c4b6e" stroke-width="2" stroke-dasharray="14 10" opacity="0.5"/>
    </svg>`,
  },

  'bright-snowfield': {
    id: 'bright-snowfield',
    name: 'Whitecrest Snowfield (Extreme Glare)',
    challengeNote: 'Stress-tests white text & HUD bars over 92% luminance snow glare!',
    cssBackground:
      'linear-gradient(180deg, #dff1ff 0%, #f4f9ff 48%, #d6e6f5 100%)',
    svgDecor: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;opacity:0.75;">
      <polygon points="0,620 340,260 690,620" fill="#c3d9ee"/>
      <polygon points="480,640 880,190 1280,640" fill="#d3e5f6"/>
      <polygon points="1020,620 1390,300 1600,540 1600,620" fill="#bfd5eb"/>
      <path d="M0 600 Q 450 540 900 610 T 1600 580 L 1600 900 L 0 900 Z" fill="#f9fcff"/>
    </svg>`,
  },

  'neon-cyber-arena': {
    id: 'neon-cyber-arena',
    name: 'Neon Cyber Arena (High-Chroma Noise)',
    challengeNote: 'Tests semantic dual-encoding against saturated magenta/cyan arena lights.',
    cssBackground:
      'radial-gradient(circle at 50% 45%, #24133d 0%, #0e1329 58%, #060814 100%)',
    svgDecor: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;opacity:0.55;">
      <g stroke="#00f5d4" stroke-opacity="0.22" stroke-width="1.5">
        <line x1="800" y1="450" x2="0" y2="900"/><line x1="800" y1="450" x2="400" y2="900"/>
        <line x1="800" y1="450" x2="800" y2="900"/><line x1="800" y1="450" x2="1200" y2="900"/>
        <line x1="800" y1="450" x2="1600" y2="900"/>
        <line x1="0" y1="560" x2="1600" y2="560"/><line x1="0" y1="670" x2="1600" y2="670"/><line x1="0" y1="800" x2="1600" y2="800"/>
      </g>
      <circle cx="800" cy="400" r="165" fill="none" stroke="#ff2a85" stroke-width="4" stroke-opacity="0.45"/>
      <circle cx="800" cy="400" r="230" fill="none" stroke="#00bbf9" stroke-width="2" stroke-dasharray="22 14" stroke-opacity="0.4"/>
    </svg>`,
  },

  'sunlit-meadow': {
    id: 'sunlit-meadow',
    name: 'Sunlit Highland (Warm Mid-Tone)',
    challengeNote: 'Tests green/gold rarity & buff badges over warm foliage.',
    cssBackground:
      'linear-gradient(180deg, #6bb6d6 0%, #b7e2c4 52%, #598c58 100%)',
    svgDecor: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;opacity:0.55;">
      <circle cx="1260" cy="180" r="140" fill="#fff4bd" opacity="0.65"/>
      <path d="M0 650 Q 420 530 880 640 T 1600 590 L 1600 900 L 0 900 Z" fill="#467549"/>
      <path d="M0 740 Q 520 660 1080 750 T 1600 710 L 1600 900 L 0 900 Z" fill="#325938"/>
    </svg>`,
  },

  'boss-citadel': {
    id: 'boss-citadel',
    name: 'Shattered Citadel (Ember & Obsidian)',
    challengeNote: 'Dramatic boss arena silhouette with central focal space.',
    cssBackground:
      'radial-gradient(circle at 50% 34%, #3d1e24 0%, #19131d 55%, #09080d 100%)',
    svgDecor: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;opacity:0.55;">
      <circle cx="800" cy="310" r="190" fill="none" stroke="#f4a261" stroke-width="3" stroke-opacity="0.38"/>
      <polygon points="800,110 960,390 640,390" fill="none" stroke="#e76f51" stroke-width="2" stroke-opacity="0.3"/>
      <path d="M140 900 L260 220 L350 900 Z M1460 900 L1340 220 L1250 900 Z" fill="#0d0a12"/>
    </svg>`,
  },
};
