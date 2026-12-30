# Screens and Drafts Without the Flow

The work printed by `gdt next` brings its own material and formats. This file is for working on files directly or through MCP.

---

## 1. Material for a screen

| Where | What |
|---|---|
| `gdt.project.json` → `conceptStyleReference` | The confirmed look: specimen HTML/CSS, concept text, style contract |
| `gdt.project.json` → `authoredDesign` | The tokens and parts (HTML, CSS, JS) made from it |
| `screens/*.html` | Finished screens of the same game |
| `gdt scaffold --json` | The plan entry: name, layer, `notes` (what the user asked for), `sceneBackdrop` |
| `gdt-workspace/draft-session.json` | The user's brief and reference images, each with the aspect to borrow (`intent`) |
| `gdt feedback prompt` | Open comments |

Facts of the format:

- The stage is 1600x900. The script is plain JavaScript that runs after the markup.
- Token values are CSS variables: `color.surface.panel` is `var(--gdt-color-surface-panel)`. A value written as a variable follows the token when the user retunes it; a literal does not.
- Artwork is inline SVG, CSS, canvas or registered assets. Remote images do not load.
- Extra states, such as an open dialog, are acts declared in the `acts` list of `gdt-screen`.
- `data-node-id` with a short `data-node-label` lets the user comment on an element by name.
- The game world sits behind the stage, so a transparent background shows it. When the plan says `sceneBackdrop: true`, the screen paints its own scene in a first element marked `data-gdt-backdrop`.
- `data-nav-target` may only name planned screens.
- The `behavior` contract is written from the finished handlers ([implementation-guide.md](implementation-guide.md)).

Run `gdt html`, open the file at 1600x900, look at every act and operate the controls. If you cannot render, say so instead of claiming the screen was checked.

---

## 2. Drafts through MCP

A concept draft is one candidate look: five **pillars** of values that become tokens, plus an optional 640x400 specimen that shows them. Read the brief, references, pins and feedback with `get_draft_session`, then send any number of drafts with `submit_concept_drafts`.

The specimen has a transparent root, nothing outside 640x400, no script and no external images. The first tokens are made from the pillars, not from the specimen's CSS, so the two should agree.

### Shape

Arguments of `submit_concept_drafts`: `drafts` (required), `prompt` (replaces the stored brief), `message` (status text shown on the page). A minimal draft, with placeholder values:

```json
{
  "drafts": [
    {
      "id": "r1-a",
      "title": "A. 남색 이중 테두리",
      "branchTag": "정통",
      "rationale": "짙은 남색 판과 황동 강조로 차분하게 읽히는 기준안",
      "borrowedTraits": ["이중 테두리", "황동 강조"],
      "pillars": {
        "color": {
          "palette": {
            "canvas": { "l": 0.16, "c": 0.03, "h": 255 },
            "panel": { "l": 0.22, "c": 0.035, "h": 255 },
            "card": { "l": 0.28, "c": 0.04, "h": 255 },
            "border": { "l": 0.48, "c": 0.05, "h": 250 },
            "text": { "l": 0.96, "c": 0.01, "h": 90 },
            "secondaryText": { "l": 0.78, "c": 0.02, "h": 250 },
            "accent": { "l": 0.78, "c": 0.13, "h": 82 },
            "secondaryAccent": { "l": 0.72, "c": 0.1, "h": 200 }
          },
          "summaryLabel": "남색 + 황동"
        },
        "typography": {
          "displayFamily": ["Pretendard", "sans-serif"],
          "bodyFamily": ["Pretendard", "Malgun Gothic", "sans-serif"],
          "monoFamily": ["Consolas", "monospace"],
          "scale": 1, "headingWeight": 700, "summaryLabel": "또렷한 고딕"
        },
        "shape": {
          "containerStyle": "beveled", "silhouette": "chamfer",
          "corners": 8, "strokeWidth": 2, "innerStrokeStyle": "double",
          "ornamentKind": "bracket", "dividerStyle": "line",
          "bottomLipDepth": 3, "summaryLabel": "모서리를 깎은 이중 테두리"
        },
        "surface": {
          "patternKind": "none", "patternOpacity": 0, "glassBlurPx": 0,
          "sheenIntensity": 0.2, "depth": 0.4, "shadowOpacity": 0.35,
          "summaryLabel": "무광 금속"
        },
        "spacing": { "density": "balanced", "spacingScale": 1, "summaryLabel": "보통 간격" }
      }
    }
  ]
}
```

Optional per draft: `previewHtml` and `previewCss` (the specimen; supply both, or the confirmed look is not carried into the project), `fontImports` (Google Fonts or jsDelivr stylesheet URLs), `tokenOverrides` (token path → value), and `pillars.color.semantic` with `positive`, `warning`, `danger`.

| Field | Values |
|---|---|
| `containerStyle` | `solid` `outlined` `glass` `beveled` `hardShadow` `minimal` |
| `silhouette` | `rect` `rounded` `chamfer` `notch` `octagon` `skew` |
| `innerStrokeStyle` | `none` `solid` `dashed` `double` `stitch` |
| `ornamentKind` | `none` `bracket` `diamond` `tack` `filigree` `rune` `stepped` `crosshair` |
| `dividerStyle` | `line` `perforated` `diamondRule` `techTick` `ornateCrest` |
| `patternKind` | `none` `diagonalHatch` `scanline` `linen` `noise` `halftone` `arcaneGrid` |
| `density` | `compact` `balanced` `airy` |

Units: `corners`, `strokeWidth`, `bottomLipDepth` and `glassBlurPx` are pixels; `scale` and `spacingScale` multiply the base size; `patternOpacity`, `sheenIntensity`, `depth` and `shadowOpacity` run from 0 to 1.

### What the tool does not do for you

- It does **not** check or correct pillars. Send every field, colours as `{ "l", "c", "h" }` objects (hex strings are not converted).
- It **replaces** the whole draft list and starts a new round. Send pinned drafts again, with the same `id`, to keep them.
- It does not change the project's tokens.

### After the user chooses

On the page, the user confirms and the tokens and parts are made in the flow. Without a page, call `materialize_draft_tokens` with `pillarSelection`, a map of pillar → draft `id`. This **resets** existing token overrides and vibe macros, makes tokens only (no parts), and also writes `design-handoff/` unless `writeBundle` is `false`.
