/* ============================================================================
 * 05_textures.js — code-grown PBR texture payload (injected by tools/build.mjs).
 * All PNGs are generated inside this repository by tools/make-textures.py
 * from the installed MapSynth pine_bark preset; nothing is downloaded.
 * ==========================================================================*/
'use strict';
const TEX = {
  bark: '/*__TEX_BARK__*/',
  stone: '/*__TEX_STONE__*/',
  pbr: '/*__TEX_PBR__*/',            // RGB = normal, A = roughness (pine bark)
  atlas: '/*__TEX_ATLAS__*/',        // 4 Mapsynth presets, RGB albedo
  atlasPBR: '/*__TEX_ATLAS_PBR__*/', // RGB = normal, A = roughness (4 quadrants)
};
