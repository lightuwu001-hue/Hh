/**
 * @gdt/studio — What is known about the sounds of game UIs
 * Material for the author of the sounds: cases, findings and what others report, each with where it comes from.
 *
 * Owns: the facts and their sources. A module and not a .md file, because the programs are bundled into single files.
 * Must not know: the game at hand. It says what others did and found, never what to do here.
 */
const SOUND_RESEARCH = `# Sounds of game UIs: cases and findings

Collected in December 2026. "Interview" is what the makers said, partly read as a summary. "Study" is an experiment. "Guideline" and "devlog" are the views of their authors.

## What games made their UI sounds from

- Civilization VII (interview): recordings of a chess set, for a natural and tactile feel, with less synthesis and heavy layering than before. Technologies and civics share the start of their selection sound, followed by a layer of their own. The makers asked of each sound where and how often it is triggered and how vital it is. The global confirm sound is short, a low punchy hit with a subtle high layer and little tonal content. A snare drum stands for treaties, a harp for other diplomacy.
  https://www.asoundeffect.com/civilization-vii-game-audio/
- Ghost of Yotei (interview): recordings of a shamisen, the instrument of the main character. Sounds that are not instruments were often run through the impulse response of the same shamisen, and samples came from the players of the score, so that the UI blends with the music.
  https://www.asoundeffect.com/ghost-of-yotei-game-audio/
- Jurassic World Evolution (interview): modems, old clocks, antique machinery, bleeps and button presses, for the command centre of the films. Sources were combined at random for hours of material, from which happy accidents were picked. Rewards were made to stand out from the interaction sounds. Pacing and weight were tuned together with the people who made the visuals.
  https://www.asoundeffect.com/jurassic-world-evolution-sound/
- Planet Coaster (mentioned in the same interview): small objects, such as shot glasses rubbed together and folded cloth and paper.
- Star Wars: Galactic Racer (interview): warm analogue synthesizers, played through poor loudspeakers and recorded again, best of all through a baby monitor, for consoles that look like worn 1970s machines.
  https://www.asoundeffect.com/star-wars-galactic-racer-game-audio/
- BestLuck (interview): bed sheets, a meditation pillow hit with a metal bat, one layer reversed, softened "to almost a button click", because the menu is about drifting off to sleep. The story advances with deep exhales instead of the usual swooshes. A failed puzzle is a heavy door slam with a pneumatic hiss.
  https://www.asoundeffect.com/bestluck-sound/
- The Blood of Dawnwalker (interview): parchment, leather bags, belt buckles and coins for clicks, gunshots as the body of equipping and upgrading, whale and seal voices cut into grains for tones, and whispers that return through all menus. A colleague said it was like interacting with an occult artifact.
  https://www.asoundeffect.com/blood-of-dawnwalker-game-audio/
- BioShock (article): one piano note for each change of the selection, in the key of the menu music.
  https://gamedeveloper.com/audio/memorable-main-menu-sound-design
- Roustabout (devlog): fully synthetic. Turning a piece sweeps noise over two octaves, up for clockwise and down for counter-clockwise. The score builds up chords, and only a perfect one gets the biggest chord and a drum.
  https://itch.io/devlog/60756/sound-effects-dont-fear-the-synthesizer.amp

## What generic UI sounds are made of

Two makers of sound packs who generate their sounds with code describe a similar construction:

- click: a few milliseconds of filtered noise with a fast exponential decay, in one of them with a short falling sine under it
- hover (one of them), toggle and pop (the other): a short sine with a small glide
- success: two rising notes in one, an FM bell in the other
- cancel (one of them): two falling notes in the timbre of the success sound
- swipe (the other): band-passed noise with a moving filter

One of them reports that a click of noise alone is thin, that an attack of zero length clicks by itself, that harmonics above about 8 kHz tire the listener, that a click that is fine alone can be lost under music, and that this way of working is "weak at foley".
https://yetiancai.itch.io/cozy-ui-sfx-190/devlog/1730801/synthesizing-game-ui-sound-effects-with-code
https://retrosfxlab.itch.io/200-ui-sounds/devlog/1824713/how-the-200-ui-sounds-were-made

## How a computed sound gets a material

- A struck object can be computed as a set of damped modes, each with a frequency, a strength and a decay, that a contact force sets off. The same model was used for scraping, sliding and rolling, where the force goes on and carries the roughness of the surface.
  van den Doel, Kry, Pai 2001, https://www.cs.mcgill.ca/~kry/pubs/foleyautomatic/foleyautomatic.pdf
- Listeners judged the material of computed impacts mostly by how fast they decay, relative to frequency, and less by frequency. Fast decay was heard as rubber and wood, slow decay as steel and glass; high frequency as glass and wood, low frequency as steel and rubber.
  Study: Klatzky, Pai, Krotkov 2000, https://www.cs.ubc.ca/labs/lci/papers/docs2000/pai-KlaPai00.pdf
- With real struck plates, listeners never confused steel or glass with wood or plexiglass. Within each pair they often did, and went by the size of the plate, which they heard as frequency. Duration, attack loudness and the decay of brightness told the pairs apart as well as damping did.
  Study: Giordano, McAdams 2006, https://brungio.github.io/BLG_SMC_2006_JASA.pdf

## What is reported about hearing them in use

- The more often a sound is played, the less obtrusive it should be; important ones slightly louder, frequent ones slightly softer; the ideal one is barely noticed and missed when absent (guideline, Microsoft, written for Windows 7).
  https://learn.microsoft.com/en-us/windows/win32/uxguide/vis-sound
- Intensity is the main cause of annoyance by sound. Timbre, register and rhythm make a family of sounds recognisable; register alone is weak unless it differs by octaves (guideline based on experiments, Brewster and others).
  https://www.dcs.gla.ac.uk/~stephen/earcon_guidelines.shtml
- Sounds that follow each other share timbre, melody or envelope. Upward motion is commonly heard as starting or positive, downward as ending, and a switch reverses the direction. In many places no sound is needed (guideline, Material Design). Another author calls such meanings learned conventions, not universal laws.
  https://m2.material.io/design/sound/applying-sound-to-ui.html
  https://m2.material.io/design/sound/sound-attributes.html
  https://medium.com/design-bootcamp/earcons-infrastructure-of-accessible-interfaces-d9261311fcf5
- Varying a sound is a quick way against exhausting repetition, yet endless variations of every button probably add nothing. Screens can have a palette of layers of their own that hints at each other (article, Audiokinetic).
  https://www.audiokinetic.com/en/blog/approaching-ui-audio-ui-design-perspective-1
`;

module.exports = { SOUND_RESEARCH };
