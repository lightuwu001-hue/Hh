/**
 * @gdt/studio — Design workspace
 * Hands the confirmed concept to a local AI CLI in a throwaway folder. The model makes the project's tokens and
 * parts there as files, sees them rendered, and fixes them.
 *
 * Owns: the folder, the brief (goal, material and file formats only; how to design is the model's decision),
 * reading the result back.
 * Must not know: how a CLI is spawned, how a page is captured, how tokens are composed (all are injected).
 */
const { existsSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, relative } = require('node:path');
const { PARTS_PAGE_WIDTH, copyReferences, readText, writeSpecimen, writeText } = require('./agent-folder.cjs');
const { parseMoments } = require('./moments.cjs');
const {
  SCENE_ART_NOTE,
  convertHex,
  describeClash,
  describeRawValues,
  findVariableClashes,
  listRawValues,
  rawValueWarning,
  readJson,
} = require('./token-values.cjs');

/** Looks at the render once, then once more only while something does not work or does not come from a token */
const MAX_REVIEWS = 2;

/** Kinds of issues from the capture that do not mean the design is broken */
const NOT_AN_ERROR = new Set(['layout', 'state', 'moment', 'moment-note', 'input', 'console']);

/** A longer console message is handed over as a file, with this much of it in the prompt */
const CONSOLE_PREVIEW = 1000;

/** What is in a <style> of parts.html styles only the page that shows the parts, and reaches no screen */
const PAGE_STYLE = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const blank = (text) => text.replace(/[^\n]/g, ' ');

/** Unknown variables are left out: the preview already reports them */
function findPartValues(parts, findRawValues) {
  if (!findRawValues) return { rawValues: [], pageRawValues: [] };
  let pageOnly = '';
  let end = 0;
  for (const { 0: style, index } of parts.html.matchAll(PAGE_STYLE)) {
    pageOnly += blank(parts.html.slice(end, index)) + style;
    end = index + style.length;
  }
  return {
    rawValues: findRawValues({ html: parts.html.replace(PAGE_STYLE, blank), css: parts.css, js: parts.js }),
    pageRawValues: pageOnly ? findRawValues({ html: pageOnly }) : [],
  };
}

/** CSS without the text a selector or brace search must not look into */
const bareCss = (css) =>
  css.replace(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\([^)"']*\)/g, ' ');

const classNames = (css) => new Set([...bareCss(css).matchAll(/\.(-?[a-z_][\w-]*)/gi)].map((m) => m[1]));

/** Classes of the current parts that finished screens are built with */
function findClassesInUse(parts, screens) {
  if (!parts?.css) return [];
  const known = classNames(parts.css);
  // Class attributes, and the strings a script can put a class name in
  const sources = screens.flatMap((s) => [
    ...String(s.customHtml ?? '').matchAll(/\bclass\s*=\s*("[^"]*"|'[^']*')/gi),
    ...String(s.customJs ?? '').matchAll(/("[^"\n]*"|'[^'\n]*'|`[^`]*`)/g),
  ]);
  const words = sources.flatMap((match) => match[1].match(/-?[a-z_][\w-]*/gi) ?? []);
  return [...new Set(words)].filter((word) => known.has(word)).sort();
}

const MOMENTS_FORMAT =
  '- moments.json (optional) — what you want to see of the page while it is used: {"name": [step, ...]}. Each name starts on a freshly loaded page and plays its steps in order with a real pointer and keyboard. Its pictures, with the time that really passed, come back to you in a review of your work. There are at most two reviews, the second only when something does not work yet, the console has a new message or moments.json has changed. A step is one of {"hover": "css selector"}, {"press": "css selector"} (the button stays down), {"release": true}, {"leave": true} (the pointer leaves the page), {"focus": "css selector"}, {"key": "Enter"} (a KeyboardEvent.key), {"wait": milliseconds}, {"picture": "css selector"} (the area of that element) or {"picture": true} (the page in view). Warnings and errors in the browser console come back too.';

function buildDesignBrief({ payload, references, borrowed, classesInUse, canCapture }) {
  const userTokens = Object.keys(payload.baseProject.tokenOverrides ?? {});
  return [
    'The user has confirmed the look of their game UI. Turn it into the design system the whole game will be built from: its tokens, and its reusable parts with every state they need. These are the common parts any screen can use. Whole screens, and whatever belongs to one kind of screen or to the story of the game, are made later, each in its own screen. Someone who sees your parts next to the confirmed look should take them for the same design. Take the time and space it needs.',
    payload.prompt && `Game concept:\n${payload.prompt}`,
    [
      'In this folder:',
      '- style/ — the confirmed look: specimen.html, specimen.css, notes.md, and specimen.png when present',
      ...borrowed.map((b) => `- ${b.dir}/ — another draft; the user chose its ${b.pillars.join(', ')} over the one in style/`),
      ...references.map((r) => `- ${r.file} — reference image, use for: ${r.intent}${r.note ? ` (${r.note})` : ''}`),
      '- tokens.json — the current tokens, a rough first estimate from the draft. tokens.css — the same as CSS variables',
      classesInUse.length > 0 &&
        `- current-parts/ — the parts the finished screens are built with. Those screens follow parts.css by class name, so a name you keep brings your new look to them and a name you drop leaves them unstyled. Names in use: ${classesInUse.join(', ')}`,
      '- target/ — write your work here',
    ]
      .filter(Boolean)
      .join('\n'),
    [
      'Files in target/:',
      '- tokens.json — {"token.path": value} for each token you change. A new token is {"token.path": {"$type": "...", "$value": ..., "$description": "한국어 설명"}}, with a $type found in ../tokens.json. Colours may be hex, and "{other.token}" refers to another token.',
      '- parts.html, parts.css, parts.js (optional) — one page that shows every part in its states. It is a reference: a sample of a state keeps showing that state, also under the pointer, and a part to try out is separate from the samples. The parts may answer the player with materials of their own, made with whatever runs on this page; its policy blocks eval, WebAssembly, workers, nested frames, media files and fetching.',
      canCapture && MOMENTS_FORMAT,
      `- meta.json — {"summary": "한국어 한 문장", "fontImports": []}. Fonts come from Google Fonts or jsDelivr.`,
      'A token is available in CSS as a variable named after its path: color.surface.panel is var(--gdt-color-surface-panel), and so does a new token that holds a colour, number, size, time, easing curve or font. tokens.css lists every variable there is now. Users later edit tokens to retune the design, so the colours, fonts and times of the parts come from tokens; where none fits, add one with a meaningful name. ' +
        SCENE_ART_NOTE,
      'When a token is edited while the page is open, its variable changes in place and window gets a "gdt:tokens-changed" event.',
      `Every game screen loads parts.css next to its own CSS, but not parts.js. So its rules hold without the page that shows them, its class names share one prefix that a screen would not use by chance, and what only this page needs goes in a <style> in parts.html. The page is viewed about ${PARTS_PAGE_WIDTH}px wide and can be as tall as you like. Apart from the fonts, external URLs do not load.`,
    ]
      .filter(Boolean)
      .join('\n'),
    userTokens.length > 0 &&
      `The user set these tokens by hand. Their values are already in tokens.json and win over yours: ${userTokens.join(', ')}`,
    'Finish by saving the files. A short closing sentence is enough as your reply.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** What moments that changed have shown, or console messages, since the last review */
function hasUnseen(result, seen) {
  return (
    (result.moments.length + result.momentNotes.length > 0 && result.momentsAsked !== seen.momentsAsked) ||
    result.consoleIssues.some((message) => !seen.consoleIssues.includes(message))
  );
}

function buildReviewBrief(brief, result, isLast) {
  const { shots, moments, uncapturedHeight, errors, clashes, layoutIssues, stateIssues, rawValues, pageRawValues } = result;
  const { momentIssues, momentNotes, inputIssues, consoleLines } = result;
  const aboutMoments = [...momentIssues, ...momentNotes, ...inputIssues];
  const problems = [...errors, ...clashes];
  const noticed = [...stateIssues, ...layoutIssues];
  return [
    brief,
    '---',
    shots.length > 0
      ? `Your work in target/ has been rendered, top to bottom, to ${shots.map((s) => s.file).join(', ')}. Compare it with style/ and improve whatever does not hold up.`
      : 'Your work in target/ has been checked.',
    isLast && 'This is the last review.',
    uncapturedHeight > 0 && `The last ${uncapturedHeight}px of the page did not fit in the pictures.`,
    moments.length > 0 &&
      `Pictures of target/moments.json:\n${moments.map((m) => `- ${m.file} — "${m.name}", ${m.time}`).join('\n')}`,
    aboutMoments.length > 0 && `About target/moments.json:\n${aboutMoments.map((p) => `- ${p}`).join('\n')}`,
    problems.length > 0 && `These do not work yet:\n${problems.map((p) => `- ${p}`).join('\n')}`,
    rawValues.length > 0 && describeRawValues(rawValues, 'target/parts'),
    pageRawValues.length > 0 &&
      `So do these, but they style only the page that shows the parts, so they matter less:\n${listRawValues(pageRawValues, 'target/parts')}`,
    consoleLines.length > 0 && `The browser console said:\n${consoleLines.map((p) => `- ${p}`).join('\n')}`,
    noticed.length > 0 &&
      `An automatic check, which can be wrong, noticed:\n${noticed.map((p) => `- ${p}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * @param runAgent ({ prompt, cwd, imagePaths, stage }) => Promise<{ ok, error?, canceled? }>
 * @param previewDesign (project) => { documentHtml?, tokensCss?, tokens?, problems }
 * @param readScreens (workspaceDir) => { screens: Record<id, ScreenSpec> }
 * @param hexToOklch (hex) => OKLCH value, or null
 * @param findRawValues optional ({ html, css, js }) => RawValue[], values that do not come from a token
 * @param captureScreen, captureSpecimen optional, as in screen-workspace.cjs
 * @param workRoot optional folder to make the work folder in, for an AI that cannot reach the OS temp folder
 */
async function runDesignWorkspaceTask({
  workspaceDir,
  payload,
  runAgent,
  previewDesign,
  hexToOklch,
  findRawValues = null,
  readScreens = () => ({ screens: {} }),
  captureScreen = null,
  captureSpecimen = null,
  report = () => {},
  isCanceled = () => false,
  workRoot = tmpdir(),
}) {
  const dir = mkdtempSync(join(workRoot, 'gdt-design-'));
  const canceled = { ok: false, canceled: true, error: '사용자가 AI 작업을 취소했습니다.' };
  try {
    report('확정 시안 준비 중');
    const base = payload.baseProject;
    const start = previewDesign(base);
    if (!start.tokens) return { ok: false, error: `시안의 토큰을 읽지 못했습니다: ${start.problems.join(' / ')}` };
    writeText(join(dir, 'tokens.json'), JSON.stringify(start.tokens, null, 1));
    writeText(join(dir, 'tokens.css'), start.tokensCss);
    mkdirSync(join(dir, 'target'));

    const [main, ...others] = payload.sources;
    await writeSpecimen(join(dir, 'style'), main, captureSpecimen);
    const borrowed = [];
    for (const [index, source] of others.entries()) {
      const name = `style-${index + 2}`;
      await writeSpecimen(join(dir, name), source, captureSpecimen);
      borrowed.push({ dir: name, pillars: source.pillars });
    }
    const references = copyReferences(workspaceDir, join(dir, 'references'));
    const { currentParts } = payload;
    const classesInUse = findClassesInUse(currentParts, Object.values(readScreens(workspaceDir).screens));
    if (classesInUse.length > 0) {
      mkdirSync(join(dir, 'current-parts'));
      writeText(join(dir, 'current-parts', 'parts.html'), currentParts.html);
      writeText(join(dir, 'current-parts', 'parts.css'), currentParts.css);
      writeText(join(dir, 'current-parts', 'parts.js'), currentParts.js);
    }
    const brief = buildDesignBrief({ payload, references, borrowed, classesInUse, canCapture: Boolean(captureScreen) });
    const contextImages = [
      join(dir, 'style', 'specimen.png'),
      ...borrowed.map((b) => join(dir, b.dir, 'specimen.png')),
      ...references.map((r) => join(dir, r.file)),
    ].filter((path) => existsSync(path));

    const inspect = async (outName) => {
      const target = join(dir, 'target');
      const errors = [];
      const tokens = convertHex(readJson(join(target, 'tokens.json'), errors), hexToOklch);
      const meta = readJson(join(target, 'meta.json'), errors);
      const parts = {
        html: readText(join(target, 'parts.html')),
        css: readText(join(target, 'parts.css')),
        js: readText(join(target, 'parts.js')),
        fontImports: Array.isArray(meta.fontImports) ? meta.fontImports : main.fontImports ?? [],
      };
      if (!parts.html.trim() || !parts.css.trim()) errors.push('parts.html and parts.css must both be written.');
      const design = {
        ...base.authoredDesign,
        tokens: { ...base.authoredDesign.tokens, ...tokens },
        parts,
      };
      const newPaths = Object.keys(tokens).filter((path) => !Object.hasOwn(start.tokens, path));
      // Kept apart from the errors: such a token breaks nothing, so it is no reason to drop a review
      const clashes = findVariableClashes(base, start.tokensCss, newPaths, previewDesign).map(describeClash);
      const preview = previewDesign({ ...base, authoredDesign: design });
      errors.push(...preview.problems);
      const bare = bareCss(parts.css);
      if (bare.includes('/*') || bare.split('{').length !== bare.split('}').length) {
        errors.push('parts.css has a brace or comment that is not closed, which breaks the CSS that follows it on a screen.');
      }
      const known = classNames(parts.css);
      const dropped = classesInUse.filter((name) => !known.has(name));
      if (dropped.length > 0) errors.push(`Finished screens use classes that parts.css no longer has: ${dropped.join(', ')}`);
      const usable = Boolean(preview.documentHtml && parts.html.trim() && parts.css.trim());
      const result = { design, summary: meta.summary, errors, clashes, layoutIssues: [], stateIssues: [], momentIssues: [], momentNotes: [], inputIssues: [], consoleIssues: [], consoleLines: [], moreConsole: 0, moments: [], momentsAsked: '', ...findPartValues(parts, findRawValues), usable, shots: [], uncapturedHeight: 0 };
      if (!usable || !captureScreen || isCanceled()) return result;

      // Kept apart from the errors: they are about looking at the design, not about the design
      const momentIssues = [];
      const { moments, problems } = parseMoments(readJson(join(target, 'moments.json'), momentIssues));
      momentIssues.push(...problems);
      const fileOf = (path) => relative(dir, path).replace(/\\/g, '/');
      const captured = await captureScreen({
        documentHtml: preview.documentHtml,
        outDir: join(dir, outName),
        actIds: ['default'],
        width: PARTS_PAGE_WIDTH,
        fitHeight: true,
        checkStates: true,
        reportConsole: true,
        moments,
        isCanceled,
      });
      if (!captured.ok) return { ...result, momentIssues, captureError: captured.error };
      const noticed = (kind) => captured.issues.filter((issue) => issue.kind === kind).map((issue) => issue.message);
      const consoleIssues = noticed('console');
      const moreConsole = captured.moreConsole ?? 0;
      const consoleLines = consoleIssues.map((message, index) => {
        if (message.length <= CONSOLE_PREVIEW) return message;
        const path = join(dir, outName, `console-${index + 1}.txt`);
        writeText(path, message);
        return `${message.slice(0, CONSOLE_PREVIEW)}… (the beginning; all ${message.length} characters are in ${fileOf(path)})`;
      });
      if (moreConsole > 0) consoleLines.push(`(${moreConsole} more different messages)`);
      errors.push(...captured.issues.filter(({ kind }) => !NOT_AN_ERROR.has(kind)).map((issue) => issue.message));
      return {
        ...result,
        layoutIssues: noticed('layout'),
        stateIssues: noticed('state'),
        momentIssues: [...momentIssues, ...noticed('moment')],
        momentNotes: noticed('moment-note'),
        inputIssues: noticed('input'),
        consoleIssues,
        consoleLines,
        moreConsole,
        momentsAsked: JSON.stringify(moments),
        shots: captured.shots.map(({ path }) => ({ path, file: fileOf(path) })),
        moments: (captured.moments ?? []).map((moment) => ({ ...moment, file: fileOf(moment.path) })),
        uncapturedHeight: captured.uncapturedHeight ?? 0,
      };
    };

    const created = await runAgent({ prompt: brief, cwd: dir, imagePaths: contextImages, stage: 'create' });
    if (isCanceled()) return canceled;
    if (!created.ok) return created;
    report('만든 부품 확인 중');
    let result = await inspect('render-1');
    const warnings = [];
    let seen = null;

    for (let review = 1; review <= MAX_REVIEWS; review += 1) {
      const worthReviewing = result.errors.length + result.clashes.length + result.rawValues.length + result.momentIssues.length > 0 || (seen ? hasUnseen(result, seen) : result.shots.length > 0);
      if (!worthReviewing) break;
      if (isCanceled()) return canceled;
      seen = result;
      const reviewed = await runAgent({
        prompt: buildReviewBrief(brief, result, review === MAX_REVIEWS),
        cwd: dir,
        imagePaths: [...result.shots, ...result.moments].map((picture) => picture.path).concat(contextImages),
        stage: 'review',
      });
      if (isCanceled()) return canceled;
      if (!reviewed.ok) {
        warnings.push(`다듬기를 완료하지 못했습니다: ${reviewed.error}`);
        break;
      }
      report('다듬은 부품 확인 중');
      const next = await inspect(`render-${review + 1}`);
      if (result.usable && (!next.usable || next.errors.length > result.errors.length)) {
        warnings.push('다듬기 결과에 오류가 늘어 이전 결과를 사용했습니다.');
        break;
      }
      result = next;
    }
    if (isCanceled()) return canceled;
    if (!result.usable) return { ok: false, error: `토큰과 부품을 완성하지 못했습니다: ${result.errors.join(' / ')}` };

    if (result.captureError) warnings.push(`렌더링 확인에 실패했습니다: ${result.captureError}`);
    if (!captureScreen) warnings.push('이 환경에서는 화면을 찍을 수 없어 렌더링 확인을 건너뛰었습니다.');
    warnings.push(...result.errors, ...result.clashes, ...result.stateIssues, ...result.inputIssues);
    if (result.layoutIssues.length > 0) {
      warnings.push(`글자가 잘리거나 화면 밖으로 나간 것으로 보이는 곳 ${result.layoutIssues.length}개`);
    }
    if (result.momentIssues.length > 0) warnings.push(`움직임을 확인하려던 장면에 남은 문제 ${result.momentIssues.length}개`);
    const consoleCount = result.consoleIssues.length + result.moreConsole;
    if (consoleCount > 0) warnings.push(`부품 페이지의 브라우저 콘솔에 남은 경고와 오류 ${consoleCount}개`);
    const rawValueCount = result.rawValues.length;
    if (rawValueCount > 0) warnings.push(rawValueWarning(rawValueCount));
    return { ok: true, authoredDesign: result.design, summary: result.summary, warnings, rawValueCount };
  } finally {
    try {
      // A CLI that was just killed can hold the folder for a moment on Windows
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (err) {
      console.warn(`[gdt] 임시 작업 폴더를 지우지 못했습니다: ${dir} (${err.message})`);
    }
  }
}

module.exports = { buildDesignBrief, runDesignWorkspaceTask };
