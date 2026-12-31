# Token Taxonomy Reference

A project's tokens come from the draft the user confirms (`taste` and `authoredDesign` in `gdt.project.json`). `gdt tweak` adjusts the vibe macros and `gdt set-token` a single token.

## 1. Motion Clips & Recipes

Values are tokens; structure is a definition that references tokens. Pick by purpose, not by look. Clips and newer recipes carry a `usage` note: when to use it, when not to, and what happens on interruption. Authoring format and rules: `docs/conventions.md` section 5. Durations below are foundation values; the project's taste and macros change them.

### Clips (`motion.clip.*`)
| Clip | ms | Use when |
| :--- | :--- | :--- |
| `enter.fade` | 240 | Backdrops, helper text, content whose place is already set |
| `enter.rise` | 240 | Default entrance for panels, cards, list items |
| `enter.slideStart` / `enter.slideEnd` | 240 | Left-attached content or going back / right-attached content or going forward |
| `enter.pop` | 240 | Small welcome elements: badges, reward icons, bubbles |
| `enter.stamp` | 280 | Confirming a result: grade, verdict, completion |
| `enter.titleSettle` | 660 | A large chapter, area or result title, once |
| `exit.fade` | 140 | Clearing what came in with `enter.fade`, `enter.pop`, `enter.titleSettle` |
| `exit.sink` | 140 | Closing what came in with `enter.rise` |
| `exit.slideStart` / `exit.slideEnd` | 140 | Closing left- / right-attached content |
| `emphasis.bump` | 210 | A number changed |
| `emphasis.flash` | 310 | Gain or success without moving the element |
| `emphasis.ring` | 420 | Marking a confirmed point; apply to a ring shape behind the target |
| `emphasis.nudgeShake` | 210 | Gently pointing at something missed (rejection: `rejectShake`) |
| `emphasis.quake` | 280 | One decisive impact; the stage root only |
| `loop.blink` | 1000 | Waiting for input |
| `loop.nudge` | 800 | Continue or more-below arrow |
| `loop.spin` | 1200 | Waiting with no known end |
| `loop.signal` | 1400 | Keeping a location visible; ring shape behind the target |
| `scene.wipeIn` → `scene.wipeOut` | 760 → 420 | Covering the screen, then revealing the next scene |
| `scene.splitUp` + `scene.splitDown` | 420 | Opening the screen, played together on the two halves |

### Recipes
| Recipe | Use when |
| :--- | :--- |
| `ui.focusHover`, `ui.pressConfirm`, `ui.holdConfirm`, `ui.impactConfirm` | Focus, press, hold to confirm, major confirm |
| `ui.reject` | Input refused or invalid |
| `ui.modalOpen` → `ui.modalClose` | A dialog or popover opens → closes |
| `ui.pageSwitch` | Next tab or page in one screen; for the previous one swap the clip to `enter.slideStart` |
| `ui.listEnter` | Once per item when a list first opens; stagger from `motion.in.item` |
| `ui.itemRemove` | One item deleted, sold or unequipped |
| `ui.toggleChange` | A switch or checkbox flips; use sound `ui.toggleOff` when turning off |
| `ui.valueChange` | The number or gauge itself updates |
| `ui.deltaFloat` | The amount of change (+10) rises beside the number, on its own text |
| `ui.newBadge` | A badge is attached for the first time |
| `ui.toastEnter`, `ui.alertBanner`, `ui.milestoneReveal` | Notice, critical warning, major header |
| `flow.saveProgress` | Saving, then saved, in one place |
| `flow.transition.shutter` | Moving between screens |
| `dialog.typewriter` | Text printed over time |

## 2. Component Styles (`component.*`)
How a common part looks in each state, written only as token references. Rules and format: `docs/conventions.md` section 5.

| Path | Class for custom HTML | Use for |
| :--- | :--- | :--- |
| `component.button` | `.gdt-c-button` | Ordinary actions |
| `component.buttonPrimary` | `.gdt-c-button-primary` | The one most important action on a screen |
| `component.buttonDanger` | `.gdt-c-button-danger` | Actions that are hard to undo |
| `component.buttonGhost` | `.gdt-c-button-ghost` | Cancel, close and other quiet actions |
| `component.card` | `.gdt-c-card` | One bundle of information |
| `component.slot` | `.gdt-c-slot` | Item and skill cells |
| `component.tab` | `.gdt-c-tab` | One choice among several views |
| `component.toggle` | `.gdt-c-toggle` | On is `selected`, off is `normal` |
| `component.slider` | `.gdt-c-slider` | `background` is the track, `accentColor` the fill |

## 3. Fine-Grained Token Overrides (`tokenOverrides`)
When the 5 Vibe Macros (`sharpness`, `ornament`, `weight`, `juice`, `warmth`) need surgical per-token refinement, override individual token paths without breaking references:

```bash
# Override an OKLCH color token via CLI
node packages/cli/dist/gdt.mjs set-token color.accent.primary '{"l":0.76,"c":0.18,"h":55}'

# Override a spring physics token
node packages/cli/dist/gdt.mjs set-token motion.spring.snappy '{"stiffness":460,"damping":24,"mass":0.9}'

# Reset a token override back to the computed value
node packages/cli/dist/gdt.mjs set-token --reset color.accent.primary
```
