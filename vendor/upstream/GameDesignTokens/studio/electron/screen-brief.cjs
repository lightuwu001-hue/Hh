/**
 * @gdt/studio — What the AI is told in each round of a screen run
 * Goal, material and file formats only; how to design is the model's decision.
 *
 * Must not know: how the work folder is filled, or which round comes next.
 */
const { SCENE_ART_NOTE, describeRawValues } = require('./token-values.cjs');

function buildScreenBrief({ payload, finishedScreens, references, hasStyle, partsShots = [], isRevision, openFeedback, canAddTokens = false, hasRawValues = false }) {
  const plan = payload.screenPlan ?? {};
  const others = (payload.plannedScreens ?? []).filter((p) => p.id !== plan.id);
  const hasParts = Boolean(payload.sharedParts);
  const concept = payload.conceptStyleReference?.prompt || payload.conceptPrompt;
  const folder = [
    hasStyle && '- style/ — the confirmed look: specimen.html, specimen.css, notes.md, and specimen.png when present',
    hasParts &&
      `- parts/ — the parts every screen of this game shares: parts.html shows them in their states, parts.css is already loaded on the page, parts.js is how they behave there${partsShots.length > 0 ? `. Rendered top to bottom: ${partsShots.join(', ')}` : ''}`,
    finishedScreens.length > 0 &&
      `- screens/ — finished screens of this game: ${finishedScreens.map((s) => `${s.id} (${s.name})`).join(', ')}. The most recent ones have shot.png`,
    ...references.map((r) => `- ${r.file} — reference image, use for: ${r.intent}${r.note ? ` (${r.note})` : ''}`),
    '- tokens.css — the design tokens, already loaded on the page',
    canAddTokens && '- tokens.json — the same tokens with their $type, value and description',
    hasRawValues && '- raw-values.txt — values of the current screen that do not come from a token',
    `- target/ — ${isRevision ? 'the screen as it is now; edit it in place' : 'write the new screen here'}`,
  ].filter(Boolean);

  return [
    `You are the art director and builder of a game's UI. ${isRevision ? 'Revise' : 'Create'} one screen that looks and feels like a finished, shipped game. Take the time and space it needs.`,
    [
      `Screen: ${plan.name} (${plan.id}, ${plan.layer})`,
      plan.summary && `Purpose: ${plan.summary}`,
      plan.notes && `The user asked for: ${plan.notes}`,
      concept && `Game concept:\n${concept}`,
    ]
      .filter(Boolean)
      .join('\n'),
    `Look through this folder before designing:\n${folder.join('\n')}`,
    [
      'What matters:',
      `1. It is recognisably the same game as ${finishedScreens.length > 0 ? 'style/ and screens/' : 'style/'}.`,
      hasParts &&
        '- A control that is in parts/ is the same control on every screen, and follows when the user later edits the part; a copy of its rules in screen.css would not. Whatever only this screen needs is yours to design.',
      finishedScreens.length > 0 &&
        '- What the player has learned to do in screens/ works the same way here. What belongs on this screen follows from its own purpose.',
      '2. Composition and expression are yours. Shape them around what this screen is for.',
      `3. The user retunes the game through its tokens, so colours, fonts and times come from the variables in tokens.css; mixing and shading them is fine. ${canAddTokens ? 'Where none fits, add a token with a meaningful name in target/tokens.json. ' : ''}${SCENE_ART_NOTE}`,
      '4. What looks interactive works, with believable Korean content that fits the game concept.',
    ]
      .filter(Boolean)
      .join('\n'),
    [
      'Files in target/:',
      '- screen.html — body markup for a 1600x900 stage; screen.css; screen.js — plain script that runs after the markup',
      '- meta.json — {"summary": "한 문장", "name": "...", "description": "한 문장", "fontImports": [], "acts": [{"id": "default", "label": "기본 상태", "description": "..."}], "behavior": {...}}',
      '- behavior in meta.json — what the finished screen really does when used, for whoever rebuilds it in a game engine: {"initialFocus": "...", "cancelAction": "...", "checks": {"hoverFocusSplit": true | false, "valueCommit": "continuous" | "onRelease" | "perStep" | "onConfirm" | "notApplicable", "disabledFocusable": true | false | "notApplicable", "focusRestore": "invoker" | "stableItemId" | "firstItem" | "none"}, "rules": [{"id": "...", "target": "element name or CSS selector", "input": "confirm, cancel, left/right, a key, ...", "condition": "only when there is one", "result": "...", "feedback": {"notice": "..."}, "focus": "where focus is afterwards"}]}. checks: hover and keyboard focus look different; when a changed value takes effect; disabled items can be focused; where focus returns after something closes or is removed. Written in Korean, except the fixed values.',
      canAddTokens &&
        '- tokens.json (optional) — new tokens only: {"token.path": {"$type": "...", "$value": ..., "$description": "한국어 설명"}}, with a $type found in ../tokens.json. Colours may be hex, and "{other.token}" refers to another token. color.ink.deep becomes var(--gdt-color-ink-deep), and so does any token that holds a colour, number, size, time, easing curve or font. Tokens the game already has stay as they are, because every screen uses them.',
      payload.assets?.prompt
        ? '- Artwork is inline SVG, CSS, canvas or the user assets listed below, written as asset://<id>. Use only listed ids and no other image URL or file path. Fonts may also come from Google Fonts through fontImports.'
        : '- Artwork is inline SVG, CSS or canvas; fonts may come from Google Fonts through fontImports.',
      '- Extra states such as an open dialog are acts: the page receives a "gdt:act-change" window event with detail.actId.',
      '- Give the main areas and controls data-node-id and a Korean data-node-label, so the user can comment on them.',
      others.length > 0 &&
        `- Buttons that open another screen use data-nav-target with one of: ${others.map((p) => `${p.id} (${p.name})`).join(', ')}`,
      plan.sceneBackdrop
        ? '- Paint a scene behind the UI that suits this screen, as the first element, marked data-gdt-backdrop.'
        : '- Leave the stage background transparent; the game world is shown behind it.',
    ]
      .filter(Boolean)
      .join('\n'),
    payload.assets?.prompt,
    openFeedback.length > 0 &&
      `Feedback to resolve. picturePath, when given, shows the screen at the moment the memo was made:\n${JSON.stringify(openFeedback, null, 2)}`,
    payload.overallNote && `Revision note from the user:\n${payload.overallNote}`,
    'Finish by saving the files. A short closing sentence is enough as your reply.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildReviewBrief({ brief, shots, issues, rawValues }) {
  return [
    brief,
    '---',
    `The screen in target/ has been written and rendered: ${shots.map((s) => `${s.file} (${s.actId})`).join(', ')}.`,
    'Look at the render as the art director would, next to the material in this folder. Edit target/ to fix what falls short: weak hierarchy, clumsy spacing, clipped or colliding elements, flat or generic parts, drift from the established look. Keep what already works.',
    issues.length > 0 &&
      `Automatic checks found the following. Fix the real ones; an intentional effect can stay.\n${issues.map((i) => `- ${i.message}`).join('\n')}`,
    rawValues.length > 0 && describeRawValues(rawValues, 'target/screen'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildTokenBrief({ brief, shots, tokenIssues, rawValues }) {
  return [
    brief,
    '---',
    `The screen in target/ is finished${shots.length > 0 ? ` and rendered: ${shots.map((s) => `${s.file} (${s.actId})`).join(', ')}` : ''}. What is left is only the values below. Bring them to tokens in target/, and keep the screen looking and working as it does now.`,
    describeRawValues(rawValues, 'target/screen'),
    tokenIssues.length > 0 && `About target/tokens.json:\n${tokenIssues.map((i) => `- ${i.message}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

module.exports = { buildReviewBrief, buildScreenBrief, buildTokenBrief };
