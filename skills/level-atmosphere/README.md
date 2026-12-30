# ![Level Atmosphere by LordRasier. The cube hero passes a windmill, a barn and a flock of chickens at harvest time.](media/banner.webp)

**Level Atmosphere** is a Codex skill for building and reviewing 2D and 3D game environments. Give it a place and a moment. It helps you show who works there, what just happened and what keeps moving when the player stops.

**[Install](#installation)** · [Prompts](#usage) · [54 techniques](#54-techniques) · [Mill Lights demo](demo/mill-lights.html)

## Showcase

<a name="what-changes-in-the-scene"></a>

### Harvest farm · What changes along the same route?

[![The cube crosses a split-screen 3D farm. The left side shows the base layout, the right a working mill and wheat field.](media/harvest-farm.webp)](media/farm-3d-comparison.mp4)

[Watch the crossing with sound](media/farm-3d-comparison.mp4). Follow the cube through the divider. The jump, path and camera stay the same. On the right, hens peck at spilled grain and a gust runs through the wheat one row at a time. Watch the landing again to check that the crop leaves its edge visible.

### Mill Lights

[![Two views of a mill at blue hour with the gray cube crossing the water.](media/mill-lights.jpg)](demo/mill-lights.html)

Save [Mill Lights](demo/mill-lights.html) and open it in a WebGL 2 browser. Choose **2D** or **3D**, pause at **Jump** and select **B lighting**. Move **Local lights** and watch which surfaces pick up lantern light. The left view keeps only ambient light.

**A vs B** compares two independent interpretations of the same brief. A used v1.9 and B used the v1.10.0 release candidate. Models, placement and palette differ. Use **B lighting** to isolate the lamps in one scene.

## Features

| Design question | What the skill helps you do |
| --- | --- |
| Who was here? | Connect [objects and wear](skills/level-atmosphere/references/techniques-01-objects.md) to a specific activity, such as unloading a cart. |
| What keeps moving? | Give [residents](skills/level-atmosphere/references/techniques-06-residents.md) routines and link a task to its [visible consequences](skills/level-atmosphere/references/techniques-08-processes.md). |
| Can I still see the landing? | Review [depth and composition](skills/level-atmosphere/references/techniques-02-depth.md) from the gameplay camera during the jump. |
| Which detail made the difference? | [Replay the same route](skills/level-atmosphere/references/validation.md) with one change and compare what the player sees or hears. |

For a whole scene, the skill first refines composition and materials, then adds activity, sound and traces of use. It checks the result in motion. For a focused edit, it isolates the requested change.

<a name="try-it-in-your-project"></a>

## Installation

1. Extract [level-atmosphere.zip](level-atmosphere.zip) into `~/.codex/skills/`.
2. Check that `~/.codex/skills/level-atmosphere/SKILL.md` exists alongside the `references` and `assets` folders.
3. Start a new Codex session. The skill works independently of Blender and the videos.

## Usage

### Dress a scene

```text
$level-atmosphere Dress this medieval market at dawn, just before opening.
Keep the current paths, collisions and camera. Check the approach to
the first stall and the turn into the square from the player's view.
```

**Expected result** · Half-open stalls and carts being unloaded suggest a market about to open. The first turn stays visible while the player moves.

### Adjust one layer

```text
$level-atmosphere Make the dock lanterns light the planks at dusk.
Keep the time of day, route, props and camera fixed. Compare the same
moment with the lamps on and off.
```

**Expected result** · The comparison shows where each lamp lights the wood and whether the edge of the dock stays readable.

### Review without editing

```text
$level-atmosphere Diagnose why this fishing port feels deserted during
unloading. Suggest two changes I can test separately. Leave the scene
untouched.
```

**Expected result** · The review separates what is visible from possible causes and gives you two independent tests.

## Documentation

[Skill entry](skills/level-atmosphere/SKILL.md) · [Review worksheet](skills/level-atmosphere/assets/worksheet.md) · [Research index with 122 links](skills/level-atmosphere/references/sources.md) · [Release notes for v1.10.0](CHANGELOG.md)

### 54 techniques

[![The same farm and evening plaza in side view and perspective.](media/four-views.webp)](media/level-atmosphere.mp4)

[Watch all four scenes with sound](media/level-atmosphere.mp4) · 32 seconds

Every technique includes a 2D example, a 3D example and a way to test one change at a time.

<details>
<summary><strong>Browse all nine technique families</strong></summary>

| Explore | Look for |
| --- | --- |
| [01–08 · Objects and traces](skills/level-atmosphere/references/techniques-01-objects.md) | Tools and wear that reveal a task |
| [09–13 · Depth and composition](skills/level-atmosphere/references/techniques-02-depth.md) | A clear route through a busy frame |
| [14–19 · Light and air](skills/level-atmosphere/references/techniques-03-light.md) | Light sources that fit the time and place |
| [20–27 · Wind and water](skills/level-atmosphere/references/techniques-04-flow.md) | A gust passing through separate rows |
| [28–33 · Weather and wildlife](skills/level-atmosphere/references/techniques-05-weather.md) | Local conditions that shape animal activity |
| [34–41 · Residents and crowds](skills/level-atmosphere/references/techniques-06-residents.md) | Routines, pauses and reactions |
| [42–48 · Environmental sound](skills/level-atmosphere/references/techniques-07-sound.md) | Sounds with a clear source and distance |
| [49–51 · Linked processes](skills/level-atmosphere/references/techniques-08-processes.md) | One event setting another in motion |
| [52–54 · Visual finish](skills/level-atmosphere/references/techniques-09-finish.md) | Ground detail, edges and material changes |

</details>

<details>
<summary><strong>Rebuild the farm and plaza</strong></summary>

The [Blender source and build guide](source/README.md) covers the eight scenes, their audio and the split-screen comparison. Use a scratch copy to avoid overwriting existing renders.

</details>

## License

© 2026 **LordRasier** · [MIT License](LICENSE)
