# Custom Game Widgets & Recipes (`gdt-workspace/`)

Screens are HTML files in `screens/`. Reusable compounds and choreography recipes are JSON files in `gdt-workspace/`. The validator checks all of them (zero literals, overflow policy, token tiers, behavior contracts).

---

## 1. Authoring a Reusable `CompoundComponentDef`

Save to `gdt-workspace/compounds/<id>.json` and validate/register via `gdt add-compound` or MCP `upsert_custom_artifact`:

```json
{
  "id": "BossEnrageBanner",
  "name": "보스 광폭화 경고 배너",
  "description": "월드 배경 위에서 높은 가독성을 보장하는 이중 부호화 경고 배너",
  "exposedProps": ["bossName", "phaseLabel"],
  "root": {
    "id": "enrage-root",
    "kind": "Frame",
    "layout": {
      "direction": "horizontal",
      "gapToken": "{spacing.sm}",
      "paddingToken": "{spacing.md}"
    },
    "styleTokens": {
      "surface": "{surface.hud}",
      "shape": "{shape.card}",
      "frame": "{frame.card}",
      "borderColor": "{color.accent.danger}"
    },
    "children": [
      {
        "id": "enrage-badge",
        "kind": "Badge",
        "label": "LETHAL THREAT",
        "overflowPolicy": "ellipsis",
        "props": { "iconId": "skull" },
        "styleTokens": {
          "semantic": "{domain.combat.danger}",
          "fontSize": "{typography.size.xs}"
        }
      }
    ]
  }
}
```

Register via CLI:
```bash
node packages/cli/dist/gdt.mjs add-compound gdt-workspace/compounds/BossEnrageBanner.json
```

---

## 2. Screens

A screen is `screens/<id>.html`: file layout in [`portable.md`](portable.md), behavior contract in [`implementation-guide.md`](implementation-guide.md).

A compound's node tree has these game arrangements as `ScreenNode.layout` topologies, besides stacks and grids. A screen's own HTML, CSS and SVG can use any layout.

- `ArcFan`: Curved card hand (`arcAngleDeg`, `radiusPx`, `hoverLiftPx`)
- `RadialWheel`: Weapon/quick-chat radial selector (`sectorCount`, `innerRadiusPx`, `outerRadiusPx`)
- `AnchorSockets`: Character paper-doll equipment or relic sockets
- `NodeGraph`: Constellation skill trees or roguelike map nodes
- `PerspectiveTilt`: Stylistic 2.5D angled command menus (`rotateYDeg`, `rotateXDeg`)
- `WorldFloatingLayer`: Diegetic damage numbers, target lock reticles, and boss telegraphs

---

## 3. Authoring a Custom `SituationRecipe`
Recipes combine tracks (`pose`, `surfaceFx`, `particle`, `flight`, `value`, `trauma`, `synth`). Check the recipe table in [`token-taxonomy.md`](token-taxonomy.md) first. Take movement from a clip (`clipToken`), other times from `durationToken`, sequence with `startAfterTrack`, set `holdEnd` on exits, and fill `usage` and `reducedFallback`. Fields: `docs/conventions.md` section 5. Register via:
```bash
node packages/cli/dist/gdt.mjs add-recipe gdt-workspace/recipes/parry-riposte-burst.json
```
