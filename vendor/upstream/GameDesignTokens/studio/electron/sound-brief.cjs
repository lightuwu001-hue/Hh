/**
 * @gdt/studio — What the AI is told in each round of a sound run
 * Goal, material and file formats only; how a sound is made, how many there are and what they are like is the model's decision.
 *
 * Must not know: how the work folder is filled, or which round comes next.
 */
const { PICTURE_NOTE, describeMeasurements } = require('./sound-analysis.cjs');
const { TIME_LIMIT_MS } = require('./sound-page.cjs');

const indent = (lines) => lines.map((line) => `  ${line}`).join('\n');

function describeSound({ picture, measured, problem }, title) {
  if (problem) return `- ${title}\n  No picture: ${problem}`;
  return `- ${title} — ${picture}\n${indent(describeMeasurements(measured))}`;
}

function buildSoundBrief({ payload, hasStyle, references, partsShots, hasScript, hasIdentity, currentSounds, recordings, canReadRecordings }) {
  const concept = payload.prompt || payload.project.conceptStyleReference?.prompt;
  const recordingNote =
    recordings.length === 0
      ? ''
      : canReadRecordings
        ? 'await recording(id) gives the file of one of the recordings as an ArrayBuffer. '
        : 'On this computer it cannot read the recordings. ';
  const kept = [hasScript && 'sounds.js, which makes the sounds there are now', hasIdentity && 'identity.md, what they were made to be, written for the look there was at that time, which the user may have replaced since', 'parts.js, how the parts behave now'].filter(Boolean);
  const about = payload.about ? ` about the sound "${payload.about}"` : '';
  return [
    'The parts of this game UI are finished. Give them their sounds. Someone who hears the parts while using them should take the look and the sounds for the same game, and for no other game. Take the time and space it needs.',
    concept && `Game concept:\n${concept}`,
    payload.note && `The user asked for this${about}:\n${payload.note}`,
    [
      'In this folder:',
      hasStyle && '- style/ — the confirmed look: specimen.html, specimen.css, notes.md, and specimen.png when present',
      ...references.map((r) => `- ${r.file} — reference image the user gave for the look, use for: ${r.intent}${r.note ? ` (${r.note})` : ''}`),
      `- parts/ — the parts: parts.html shows them in their states, parts.css is their look. Rendered top to bottom: ${partsShots.join(', ')}`,
      '- tokens.json — the design tokens. tokens.css — the same as CSS variables',
      '- research/ui-sounds.md — how the UI sounds of some games came about, what generic ones consist of, and what is known about hearing a material. Background, not a style to follow',
      currentSounds.length > 0 && '- current-sounds/ — a picture of each sound the parts have now, listed below',
      recordings.length > 0 && "- recordings/ — the user's own recordings, listed below",
      `- target/ — your work. It holds ${kept.join('; ')}`,
    ]
      .filter(Boolean)
      .join('\n'),
    [
      'Files in target/:',
      '- identity.md — in Korean: what this UI is made of and what it sounds like to touch it, in this game and no other. The sounds come from it. It is kept with them, and a later run starts from it.',
      `- sounds.js — a plain script that makes the sounds. It runs once in a browser page of its own, as the body of an async function, so await works everywhere in it. sound(name, description, samples) hands over one sound: the name parts.js plays it by, one line in Korean that tells the user what it is, and an AudioBuffer or {sampleRate, channels: [Float32Array, ...]}. ${recordingNote}The samples are stored and played exactly as handed over. The page has no network and no AudioWorklet, and the script may take ${TIME_LIMIT_MS / 1000} seconds.`,
      '- parts.js — edit it so that the parts play the sounds. gdtPlaySound(name) is there on the page of the parts: it plays that sound from its start, together with any that still play. The user can mute the page, and where it is shown without sound the call does nothing. Of the parts, only parts.js is taken over.',
    ].join('\n'),
    `When you finish, sounds.js is run and each sound comes back to you as a picture and measurements, with what the script wrote to the console. There are at most two reviews, the second only when a sound or the console has changed or something does not work.`,
    (currentSounds.length > 0 || recordings.length > 0) && PICTURE_NOTE,
    currentSounds.length > 0 &&
      `The sounds the parts have now:\n${currentSounds.map((sound) => describeSound(sound, `"${sound.name}": ${sound.description}`)).join('\n')}`,
    recordings.length > 0 &&
      `The user's recordings:\n${recordings.map((item) => describeSound(item, `id "${item.id}"${item.file ? ` (${item.file})` : ''}: ${[item.displayName, item.purpose].filter(Boolean).join(', ')}`)).join('\n')}`,
    'Finish by saving the files. A short closing sentence is enough as your reply.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildSoundReviewBrief(brief, { sounds, problems, unplayed, consoleFile }, isLast) {
  return [
    brief,
    '---',
    'Your target/sounds.js has been run.',
    isLast && 'This is the last review.',
    sounds.length > 0 &&
      `${PICTURE_NOTE} These are the sounds as they would be stored:\n${sounds.map((sound) => describeSound(sound, `"${sound.name}": ${sound.description}`)).join('\n')}`,
    problems.length > 0 && `These do not work yet:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    unplayed.length > 0 && `Sounds that target/parts.js does not play: ${unplayed.map((name) => `"${name}"`).join(', ')}`,
    consoleFile && `What sounds.js wrote to the console is in ${consoleFile}.`,
    'Improve whatever does not hold up.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

module.exports = { buildSoundBrief, buildSoundReviewBrief };
