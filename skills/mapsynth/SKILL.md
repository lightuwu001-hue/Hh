# mapsynth (WUXIA build)

Generates code-grown PBR textures for the game; installs the upstream Rust crate
into `vendor/mapsynth/` (MPL-2.0) and provides a Python port that needs no Rust
toolchain so `tools/make-textures.py` can grow a deterministic 2048² pine_bark.

## Commands
```sh
node tools/install-skills.mjs        # install / refresh vendored sources
python3 tools/make-textures.py       # grow assets/pine_bark.png (+ PBR maps)
python3 tools/mapsynth_trace.py      # trace a 1 m² sett scan -> assets/setts.trace
node tools/build.mjs                 # embeds the PNG into the single-file game
```

## Rules
- Only the `presets/pine_bark.preset` numbers, tone curves and the physical
  process (girth-growth splits, interlacing furrows, fibre strips) are used.
- No photo/scan image is downloaded: the reference sett "scan" is grown by
  code, read once, and reduced to outlines, colours and roughness.
- Everything baked into `index.html` is generated inside this repository.
