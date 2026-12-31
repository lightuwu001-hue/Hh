# Game Design Tokens (`gdt`) — Authoring Conventions & Invariants

This document defines the strict architectural invariants enforced by `@gdt/core` (`validateProject`, `auditTokenMaturity`) across all built-in registry packs and user/agent workspace files (`screens/`, `gdt-workspace/`).

---

## 1. Zero Hardcoded Literals (`zero-hardcoded-literal`)

Every `ScreenSpec` and `CompoundComponentDef` **must** bind visual, spatial, and temporal properties exclusively through `{token.path}` references inside `styleTokens`.

- **Forbidden**: Raw hex/RGB colors (`#ff3b30`, `rgb(...)`), raw pixel dimensions (`16px`), or raw millisecond durations (`250ms`) in `styleTokens` or `props`.
- **Required**: Semantic token paths such as `"{color.surface.panel}"`, `"{color.text.primary}"`, `"{space.md}"`, `"{motion.spring.snappy}"`, or `"{semantic.rarity.legendary}"`.

## 2. Perceptual OKLCH & 3D World-Backdrop Readability

- All color tokens are authored in **perceptual OKLCH** (`{ l: 0..1, c: 0..0.37, h: 0..360, alpha?: 0..1 }`) and compiled deterministically into `sRGB Hex`, `CSS oklch()`, and `Linear RGBA (0..1)` with binary-search chroma gamut clamping.
- Text over UI surfaces must pass `panel-text-contrast` (`>= 4.5:1` WCAG contrast).
- Diegetic and HUD elements (`layer: "hud"`) must define `hud.readability.backplate` and `hud.readability.textHalo` so UI remains legible across both blinding `bright-snowfield` (`L ≈ 0.92`) and pitch-black `dark-dungeon` (`L ≈ 0.08`) backdrops (`hud-world-backdrop-contrast`).

## 3. 4-Mode Color-Vision Deficiency (CVD) & Dual Encoding

- Semantic game states (`semantic.rarity.*`, `semantic.element.*`, `semantic.status.*`) must use `$type: "semantic.dual"` (`DualEncodedSemanticValue`), pairing `color` with `iconId`, `pattern`, and `badgeShape`.
- Distinct semantic states must never collapse under Protanopia, Deuteranopia, Tritanopia, or Achromatopsia (`cvd-dual-encoding`).

## 4. Form-Factor Ergonomics & Localization Resilience

- `steam-deck-handheld` (`7"–8"`) and `mobile-touch` form factors enforce minimum font size and hit-target minimums (`form-factor-min-size`).
- Every text-bearing `ScreenNode` must declare an explicit `overflowPolicy` (`wrap`, `ellipsis`, `marquee`, or `autoShrink`) so German (`+35%` expansion), CJK, and `maxOverflow` (`999,999,999`) fixtures never clip or break layout. A missing policy is an **error** (`localization-overflow`).
- Text boxes grow with content: a `wrap` node with a `fixed` size inside a `vertical` parent is a warning. Long lists live inside a `ScrollView`.
- Use `ellipsis` only where the mockup itself truncates; never add truncation, auto-shrink, or negative spacing to hide clipping. `autoShrink` must be a deliberate design choice (the guide flags it for review).

## 5. Pure Deterministic Choreography (`state = evaluate(t, seed)`)

- Situation recipes (`SituationRecipe`) are pure functions of `(elapsedMs, seed)` evaluated by `@gdt/director`.
- **Forbidden**: `setTimeout`, `setInterval`, stateful frame accumulators that break arbitrary scrubbing, or unseeded `Math.random()`.
- **Clock Domains**: Hitstop (`realTimeClock` freeze) pauses `simulationClock` tracks while `uiUnscaledClock` tracks (such as damage popups, parry flashes, or UI highlights) remain responsive (`hitstop-budget` <= `220ms`).
- **Stepped Pixel Quantization**: Pixel-art designs (`taste.motionSteps` above 0) use `motion.stepped.default` (`fps`, `pixelSnap`, `scaleSteps`) so `@gdt/director` snaps `translateX`/`translateY` to integer pixel grids and quantizes scale steps cleanly without subpixel shimmer.

### Values are tokens, structure is a definition

A recipe, clip or screen is a **definition**: it says which parts exist and in what order. Every value inside it (time, easing, color, stagger) is a **token reference**. Changing the design's tokens then changes the values without touching the structure.

**Clips** (`motion.clip.*`) are authored as `tracks`: one property moving from A to B with its own time and easing. The composer bakes them into plain keyframes.

```json
"motion.clip.emphasis.tap": {
  "$type": "motion.clip",
  "$value": {
    "trigger": "event", "domain": "spatial", "iterations": 1, "reducedFallback": "opacityOnly",
    "tracks": [
      { "prop": "scale", "from": 1, "to": 1.08, "duration": "{motion.duration.instant}", "ease": "{motion.easing.snappy}" },
      { "prop": "scale", "from": 1.08, "to": 1, "after": "previous", "duration": "{motion.duration.fast}", "ease": "{motion.easing.smooth}" }
    ],
    "usage": { "when": "…", "avoid": "…", "interrupt": "retarget" }
  }
}
```

- `after: "previous"` starts a track when the previous track of the same property ends, at any project speed. `from` must equal that track's `to`. Use `delay` for a plain wait.
- `tracks` and `keyframes` are mutually exclusive.
- No millisecond literals, except loop periods (`iterations: 0`): duration tokens are too short to repeat.
- Name clips by purpose (`enter.rise`), never by screen (`inventoryOpen`).
- Fill `usage` (`when`, `avoid`, `interrupt`) and `reducedFallback`. The implementation guide prints them.

**Recipes** combine clips with effects and sound, and take their timing from tokens:

| Field | On | Meaning |
|---|---|---|
| `clipToken` | pose track | Keyframes and duration come from a clip; leave `keyframes: []` |
| `durationToken` | any track | Overrides `durationMs` |
| `startAfterTrack` | any track | `startMs` counts from the end of that track |
| `holdEnd` | pose track | Keeps the final pose until the recipe ends. Set it on exits, or the target reappears while a longer track is still playing |
| `staggerToken` | recipe | `motion.phase` token with the step and cap when the recipe plays per list item |
| `usage`, `reducedFallback` | recipe | Same as on clips |

`durationMs` stays required as a fallback for readers that do not resolve tokens; write the foundation value there. `resolveRecipeTiming(recipe, ds)` returns the plain numbers for a theme. The full clip and recipe tables are in [`token-taxonomy.md`](../skills/game-design-tokens/references/token-taxonomy.md).

### Component styles: how a part looks in each state

UI data has two core concepts. A **token** is a named value. A **component style** (`component.*`, type `component.style`) says which token each slot of a part uses in each state. It holds token references only.

```json
"component.buttonDanger": {
  "$type": "component.style",
  "$value": {
    "extends": "{component.button}",
    "states": {
      "normal": { "background": "{color.accent.danger}", "textColor": "{color.text.onAccent}" }
    }
  }
}
```

- States merge slot by slot in one fixed order, later wins: `normal → selected → hovered → focused → pressed → disabled`.
- A style without `extends` declares `focusable`, `states.normal` and `transition`. A variant inherits whatever it leaves out.
- A focusable part without `focused`, a raw value in a slot, a wrong-type reference or an `extends` cycle is an error.
- Define common parts only (button, card, slot, tab, toggle, slider). Never name one after a screen. A node's own `styleTokens` still win.
- Each part declares which slots it supports; an unsupported slot is a warning, because the mockup would ignore it.
- The part name becomes the class name (`buttonDanger` → `.gdt-c-button-danger`), so empty, duplicate and `-label`/`-fill` clashing names are errors.
- `props.variant` on a button picks `component.button<Variant>` when it exists (`gold` → `component.buttonGold`) and falls back to `component.button`.
- `interaction` is the value to implement. The mockup stage plays its own hover and press reaction on node screens.
- The mockup renderer, the `.gdt-c-*` classes for custom HTML and the guide's state table all read the same data.

## 6. Workspace Files (`screens/`, `gdt-workspace/`)

```text
<workspace>/
├── screens/*.html          # One file per screen: the only source of a screen
├── gdt.project.json        # Style, tokens, screen plan
├── ui-feedback.json        # Review comments
├── gdt-workspace/
│   ├── compounds/*.json    # CompoundComponentDef (validated via validateCustomCompound)
│   ├── recipes/*.json      # SituationRecipe (validated via validateCustomRecipe)
│   ├── assets/             # Images, video and sound, registered with `gdt assets`
│   ├── screen-history/     # Earlier versions; legacy/ keeps converted JSON screens
│   ├── screen-conflicts/   # Studio saves not applied because the file had changed meanwhile
│   ├── .work/              # Work in progress of the AI in the conversation; temporary
│   └── .studio-server.json # The page server running for this folder; temporary
└── mockups/share/          # Copies for viewing, made by `gdt share`
```

**Screens**

- CLI agents, chat apps and the Studio page all edit `screens/<id>.html`. The usual way there is one flow: drafts, tokens and parts, choosing screens, screens (`gdt drafts`, `pick`, `screens`, with `next` and `done`). Direct edits stay possible at any time.
- `gdt html` refreshes the generated blocks and checks every screen (exit code 1 on errors). It writes no other page; screens are viewed in the Studio page.
- Edit the `gdt-screen`, `gdt-screen-css`, `gdt-stage-root` and `gdt-screen-js` blocks. `gdt-tokens` and `gdt-runtime` are generated; never edit them by hand.
- Change a value by changing its token in `gdt.project.json`, then run `gdt html`.
- Reference assets as `../gdt-workspace/assets/<file>`, which also works when the page is opened directly, or as `asset://<id>`.
- `gdt-workspace/screens/*.json` is the legacy format. It is still read, and `gdt html` converts it. Screens built only from a node tree stay JSON.

**Compounds and recipes** extend the registry without mutating core packages. The `gdt` CLI (`add-compound`, `add-recipe`) and MCP (`upsert_custom_artifact`) run the validator before persisting.

## 7. Scope: Mockup + Implementation Guide (No Engine Adapters)

- `@gdt/schema`, `@gdt/core`, `@gdt/director`, and `@gdt/renderer-web` remain **100% engine-agnostic**.
- `screens/<id>.html` is the source of truth for re-implementation. The guide points at it and must not contain guessed details.
- GDT's output ends at the engine-neutral implementation guide (`gdt handoff` → `design-handoff/guide/`). It does not generate engine widgets, layout, focus, or behavior code.
- `gdt export --target web-css|unreal-cpp|godot-tres|unity-uss` writes **token value reference files** only (`@gdt/handoff/exporters.ts`). Do not extend them into adapters.

## 8. Token Tiers & Meaningful Names (`token-tier-direction`, `token-naming`)

- Tiers: `ref` (raw palette under `ref.*`), `sys` (semantic role, the default), `comp` (component families `shape.*`, `frame.*`, `surface.*`, `component.*`). An explicit `$tier` overrides the path-based inference.
- References flow **comp → sys → ref** only. A `sys` token referencing a `comp` token, or a `ref` token referencing anything but `ref`, is a warning.
- Screens and compounds bind `sys`/`comp` tokens, never `ref` tokens (warning).
- Token names describe meaning, never values: segments such as `size-46q`, `gap16`, `250ms` are warnings. Single-digit scale ordinals (`elevation.0`, `spacing.2xl`) and ref palette steps (`ref.color.amber.500`) are allowed.
- `gdt audit` grades token maturity against explicit criteria (tier direction, value names, ref bindings, unused and single-screen custom tokens, behavior and overflow coverage, color literals in free-form mockups).

## 9. Behavior Contracts (`behavior-contract`)

- Every selected screen should define `ScreenSpec.behavior`, stored in the `gdt-screen` block of its HTML file: the four checks (`hoverFocusSplit`, `valueCommit`, `disabledFocusable`, `focusRestore`), a rule table (`input → condition → result → sound/notice → focus`), and optional control overrides.
- Write it from the real handlers: a screen's behavior otherwise exists only in script and browser defaults and is lost in the guide.
- Missing contracts, empty checks or rules, unknown node targets and uncovered focusable nodes are warnings; unknown `soundEventId` / `recipeId` / `holdDurationToken` references are errors.

## 10. Acceptance Criteria & Feedback Defect Classes

- The guide carries an acceptance table: allowed differences (`tolerance`) versus failures (`text-break`, `layout-break`, `aesthetic-loss`, `missing-or-malfunction`).
- Feedback items may carry `defectClass`. Agents must not spend fix time on `tolerance` items; they confirm with the human instead.
