# Rebuild the farm and plaza

These scripts generate the original Blender scenes, sound effects and base and dressed takes. They are optional. The [skill](../skills/level-atmosphere/SKILL.md) works without them.

Use Blender 5.2 with Workbench, Python 3 with NumPy and Pillow, and FFmpeg with ffprobe. Run the commands from the repository root in a scratch copy. Generated outputs can overwrite existing files. Choose a new frame directory for each run because the renderer skips existing frames.

## Build and check the scenes

```sh
python -W error source/sound.py
python source/test_audio.py Audio
blender -b --factory-startup --python-exit-code 1 -P source/build.py
blender -b --factory-startup Level-Atmosphere.blend --python-exit-code 1 -P source/pack_audio.py -- Level-Atmosphere.blend
blender -b --factory-startup Level-Atmosphere.blend --python-exit-code 1 -P source/check_blend.py -- media/verification.json
```

Open the generated `Level-Atmosphere.blend` and choose one of the eight scenes. A is the base layout. B adds atmosphere. The camera and cube follow the same route within each pair.

## Render the clips

```sh
blender -b --factory-startup Level-Atmosphere.blend --python-exit-code 1 -P source/render.py -- ../new-frames
python source/check_frames.py ../new-frames
python source/encode.py ../new-frames
```

This writes eight clips to `Clips/` and a 32-second reel to `Level-Atmosphere.mp4`. Each scene runs for 192 frames at 24 fps. To compare the farm takes with the original B sound, run this command in the same directory.

```sh
ffmpeg -i Clips/02-Farm-3D-A.mp4 -i Clips/02-Farm-3D-B.mp4 -filter_complex "[0:v]crop=640:720:0:0[a];[1:v]crop=640:720:640:0[b];[a][b]hstack,drawbox=x=639:y=0:w=2:h=ih:color=white:t=fill[v]" -map "[v]" -map 1:a:0 -c:v libx264 -crf 23 -tune animation -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart Farm-Split.mp4
```

The published previews use compressed copies. The split-screen cover also has A and B labels. Generated Blender files, frame sequences and audio masters stay in your working copy.
