# Token Value Reference Files (`exports/`)

GDT does **not** ship engine adapters. Its output ends at the engine-neutral implementation guide (`design-handoff/guide/`, see [`implementation-guide.md`](implementation-guide.md)).

The files below only write resolved token values in common syntaxes so an implementer can copy values instead of re-typing them. They do not build widgets, layout, focus, or behavior, and they do not guarantee that an engine renders the same result as the mockup.

---

## Writing the reference files

```bash
# All four into ./exports/
node packages/cli/dist/gdt.mjs export --target all --out exports

# One syntax only
node packages/cli/dist/gdt.mjs export --target web-css --out src/styles
```

Or via MCP tool `export_target_adapter` (`target`: `"web-css"` | `"unreal-cpp"` | `"godot-tres"` | `"unity-uss"` | `"all"`). The tool keeps its historical name for compatibility.

`gdt handoff` always includes them under `design-handoff/exports/`.

---

## What each file contains

| File | Syntax | Values |
|---|---|---|
| `gdt-tokens.css` | CSS custom properties | `oklch(...)` + gamut-clamped `#hex` colors, dimensions, durations, spring `linear()` curves. Also consumed by the web mockup renderer (`var(--gdt-*)`). |
| `GDTStyleTokens.h` | C++ constants | Linear RGBA colors (gamma-decoded from OKLCH), spring / stepped-motion / trauma / elevation parameter structs. |
| `gdt_tokens.gd` | GDScript constants | sRGB/Linear `Color(...)`, spring constants, stepped motion, trauma parameters. |
| `gdt-tokens.uss` | USS custom variables | Colors, spacing, durations. |

## How to use them

- Copy values from these files; build the UI by following `guide/screens/<id>.md` (structure as size rules, states, behavior table, overflow policies, acceptance criteria).
- Keep the token **role names** when you re-create them in an engine, so a later token change can be applied in one place.
- When a value looks wrong in the engine, check the guide's "엔진에서 달라지기 쉬운 지점" table before changing the value — layout, text metrics, effects, motion interruption and focus differ by engine even when values match.
