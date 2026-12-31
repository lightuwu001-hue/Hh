/**
 * @gdt/studio — Screen mockup workspace
 * Collects the project's existing work (confirmed style, tokens, finished screens, references) into a
 * throwaway folder so a local AI CLI can read it, edit files, and revise from a real render.
 *
 * Owns: file collection, the rounds of a run, reading results back.
 * Must not know: what the AI is told (screen-brief.cjs), how a CLI process is spawned, how a render is captured,
 * how a screen file is laid out (all are injected).
 */

const {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { basename, join, relative } = require('node:path');
const { PARTS_PAGE_WIDTH, copyReferences, readText, writeSpecimen, writeText } = require('./agent-folder.cjs');
const { FONT_URL_RE, findBlockedCode } = require('./blocked-code.cjs');
const { copyFeedbackPictures } = require('./feedback-capture.cjs');
const { buildReviewBrief, buildScreenBrief, buildTokenBrief } = require('./screen-brief.cjs');
const {
  addVariables,
  convertHex,
  definedVariables,
  describeClash,
  listRawValues,
  openProjectTokens,
  rawValueWarning,
  readJson,
} = require('./token-values.cjs');

/** Slots written by studio/src/features/screen-viewer/preview-shell.ts */
const SHELL_SLOTS = { html: 'GDT_SLOT_HTML', css: '/*GDT_SLOT_CSS*/', js: '/*GDT_SLOT_JS*/' };
const RENDERED_CONTEXT_SCREENS = 4;
const MAX_SOURCE_CHARS = { html: 300000, css: 300000, js: 300000 };

const TARGET_FILES = ['screen.html', 'screen.css', 'screen.js', 'meta.json', 'tokens.json'];

/** Same pattern as packages/core/src/assets.ts */
const ASSET_REF = /\basset:\/\/([a-z0-9][a-z0-9-]*)/g;

function screenMeta(screen) {
  return {
    name: screen.name,
    description: screen.description,
    fontImports: screen.fontImports ?? [],
    acts: screen.acts ?? [],
    ...(screen.behavior ? { behavior: screen.behavior } : {}),
  };
}

function writeScreenSources(dir, screen) {
  mkdirSync(dir, { recursive: true });
  writeText(join(dir, 'screen.html'), screen.customHtml);
  writeText(join(dir, 'screen.css'), screen.customCss);
  writeText(join(dir, 'screen.js'), screen.customJs);
  writeText(join(dir, 'meta.json'), JSON.stringify(screenMeta(screen), null, 2));
}

/** @returns the pictures of the parts page, as paths in the work folder */
async function writeSharedParts(dir, parts, captureScreen) {
  if (!parts) return [];
  mkdirSync(dir, { recursive: true });
  writeText(join(dir, 'parts.html'), parts.html);
  writeText(join(dir, 'parts.css'), parts.css);
  writeText(join(dir, 'parts.js'), parts.js);
  if (!captureScreen) return [];
  const res = await captureScreen({
    documentHtml: parts.documentHtml,
    outDir: dir,
    actIds: ['default'],
    width: PARTS_PAGE_WIDTH,
    fitHeight: true,
  });
  return res.ok ? res.shots.map((shot) => `parts/${basename(shot.path)}`) : [];
}

function screenEditedAt(workspaceDir, id) {
  const paths = [join(workspaceDir, 'screens', `${id}.html`), join(workspaceDir, 'gdt-workspace', 'screens', `${id}.json`)];
  const path = paths.find((candidate) => existsSync(candidate));
  return path ? statSync(path).mtimeMs : 0;
}

/** Finished screens still in the project, other than the target, most recently edited first */
function loadFinishedScreens(workspaceDir, targetId, plannedIds, readScreens) {
  return Object.values(readScreens(workspaceDir).screens)
    .filter((screen) => /^[a-z0-9-]+$/i.test(String(screen.id)) && screen.id !== targetId)
    .filter((screen) => plannedIds.has(screen.id) && screen.customHtml?.trim())
    .map((screen) => ({ screen, editedAt: screenEditedAt(workspaceDir, screen.id) }))
    .sort((a, b) => b.editedAt - a.editedAt)
    .map((f) => f.screen);
}

function extractTokensCss(previewShell) {
  const match = String(previewShell).match(/:root\s*\{([^}]*)\}/);
  return match ? `:root {\n  ${match[1].trim().replace(/;\s*/g, ';\n  ').trim()}\n}\n` : '';
}

/** Puts screen sources into the Studio's own iframe document, so renders match what the user sees */
function buildPreviewDocument(previewShell, { html, css, js, fontImports }, assets) {
  const known = new Set(assets?.ids);
  const withAssets = (text) =>
    text.replace(ASSET_REF, (ref, id) => (known.has(id) ? `${assets.baseUrl}/api/assets/file/${id}` : ref));
  const fontLinks = (Array.isArray(fontImports) ? fontImports : [])
    .filter((u) => typeof u === 'string' && FONT_URL_RE.test(u.trim()))
    .map((u) => `<link rel="stylesheet" href="${u.trim().replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" />`)
    .join('\n');
  return String(previewShell)
    .replace('</head>', () => `${fontLinks}\n</head>`)
    .replace(SHELL_SLOTS.html, () => withAssets(html || ''))
    // The Studio's renderer drops remote CSS images; drop them here too so the render matches
    .replace(SHELL_SLOTS.css, () => withAssets((css || '').replace(/url\s*\(\s*(['"]?)\s*https?:\/\/[^)]+\)/gi, 'none')))
    .replace(SHELL_SLOTS.js, () => withAssets(js || ''));
}

function readTarget(dir) {
  const html = readText(join(dir, 'target', 'screen.html'));
  const css = readText(join(dir, 'target', 'screen.css'));
  const js = readText(join(dir, 'target', 'screen.js'));
  let meta = {};
  let metaError = '';
  try {
    meta = JSON.parse(readText(join(dir, 'target', 'meta.json')) || '{}');
  } catch (err) {
    metaError = `meta.json을 읽을 수 없습니다: ${err.message}`;
  }
  const files = Object.fromEntries(TARGET_FILES.map((name) => [name, readText(join(dir, 'target', name))]));
  return { html, css, js, meta: meta && typeof meta === 'object' ? meta : {}, metaError, files };
}

/** Puts back the files of a kept result, so the next round does not start from a dropped one */
function restoreTarget(dir, target) {
  for (const [name, text] of Object.entries(target.files)) writeText(join(dir, 'target', name), text);
}

/** Tries the tokens in target/tokens.json on the project */
function readNewTokens(dir, projectTokens, hexToOklch) {
  const unreadable = [];
  const written = convertHex(readJson(join(dir, 'target', 'tokens.json'), unreadable), hexToOklch);
  const { tokens, tokensCss, taken, clashes, problems } = projectTokens.add(written);
  return {
    tokens,
    tokensCss,
    // Not errors of the screen: one that uses a token that does not work has an unknown variable
    issues: [
      ...[...unreadable, ...problems].map((p) => `새 토큰을 쓸 수 없습니다: ${p}`),
      ...taken.map((path) => `이미 있는 토큰이라 바꾸지 않았습니다: ${path}`),
      ...clashes.map(describeClash),
    ].map((message) => ({ kind: 'token', message })),
  };
}

function checkTarget(target, plannedIds, assetIds) {
  const issues = [];
  if (target.metaError) issues.push({ kind: 'error', message: target.metaError });
  for (const key of ['html', 'css', 'js']) {
    if (target[key].length > MAX_SOURCE_CHARS[key]) {
      issues.push({ kind: 'error', message: `screen.${key}가 저장 한도(${MAX_SOURCE_CHARS[key]}자)를 넘습니다.` });
    }
  }
  const navTargets = new Set(
    [...`${target.html}\n${target.js}`.matchAll(/data-nav-target=["']([\w-]+)["']/g)].map((m) => m[1])
  );
  for (const id of navTargets) {
    if (!plannedIds.has(id)) issues.push({ kind: 'nav', message: `존재하지 않는 화면으로 이동합니다: ${id}` });
  }
  const assetRefs = new Set([...`${target.html}\n${target.css}\n${target.js}`.matchAll(ASSET_REF)].map((m) => m[1]));
  for (const id of assetRefs) {
    if (!assetIds.has(id)) issues.push({ kind: 'asset', message: `목록에 없는 리소스를 사용합니다: asset://${id}` });
  }
  // Not errors: the screen works without them, so they are no reason to drop a revision
  const blocked = findBlockedCode({ html: target.html, css: target.css, fontImports: target.meta.fontImports });
  issues.push(...blocked.map((message) => ({ kind: 'blocked', message })));
  return issues;
}

/**
 * Runs create → render → revise once, then once more only for values that still do not come from a token.
 * @param runAgent ({ prompt, cwd, imagePaths, stage }) => Promise<{ ok, error?, canceled? }>
 * @param readScreens (workspaceDir) => { screens: Record<id, ScreenSpec> }
 * @param captureScreen optional ({ documentHtml, outDir, actIds, assetOrigin }) => Promise<{ ok, shots, issues, error? }>
 * @param captureSpecimen optional ({ html, css, fontImports, outPath }) => Promise<{ ok }>
 * @param previewDesign optional (project) => { tokensCss?, tokens?, problems }. With payload.project, lets the screen add tokens
 * @param hexToOklch (hex) => OKLCH value, or null
 * @param findRawValues optional ({ html, css, js }, { knownVariables }) => RawValue[]
 * @param cleanSources ({ html, css, js }) => same shape, sanitised exactly as it will be stored
 * @param workRoot optional folder to make the work folder in, for an AI that cannot reach the OS temp folder
 */
async function runScreenWorkspaceTask({
  workspaceDir,
  workRoot = tmpdir(),
  payload,
  runAgent,
  readScreens,
  captureScreen = null,
  captureSpecimen = null,
  cleanSources,
  previewDesign = null,
  hexToOklch = () => null,
  findRawValues = null,
  report = () => {},
  isCanceled = () => false,
}) {
  const dir = mkdtempSync(join(workRoot, 'gdt-screen-'));
  const canceled = { ok: false, canceled: true, error: '사용자가 AI 작업을 취소했습니다.' };
  try {
    report('기존 작업물 준비 중');
    const targetId = payload.screenPlan?.id;
    const isRevision = Boolean(payload.existingScreen?.customHtml?.trim());
    const plannedIds = new Set((payload.plannedScreens ?? []).map((p) => p.id));

    writeText(join(dir, 'tokens.css'), extractTokensCss(payload.previewShell));
    mkdirSync(join(dir, 'target'), { recursive: true });
    if (isRevision) writeScreenSources(join(dir, 'target'), payload.existingScreen);
    const projectTokens = payload.project && previewDesign ? openProjectTokens(payload.project, previewDesign) : null;
    if (projectTokens) writeText(join(dir, 'tokens.json'), JSON.stringify(projectTokens.tokens, null, 1));
    const rawValuesOf = ({ html, css, js }, shell) =>
      findRawValues ? findRawValues({ html, css, js }, { knownVariables: definedVariables(shell) }) : [];
    const startRawValues = isRevision ? rawValuesOf(readTarget(dir), payload.previewShell) : [];
    if (startRawValues.length > 0) writeText(join(dir, 'raw-values.txt'), listRawValues(startRawValues, 'target/screen'));

    const style = payload.conceptStyleReference;
    const hasStyle = Boolean(style?.previewHtml);
    if (hasStyle) {
      await writeSpecimen(join(dir, 'style'), style, captureSpecimen);
    }

    const partsShots = await writeSharedParts(join(dir, 'parts'), payload.sharedParts, captureScreen);
    const references = copyReferences(workspaceDir, join(dir, 'references'));
    const openFeedback = copyFeedbackPictures({
      workspaceDir,
      outDir: join(dir, 'feedback'),
      openFeedback: payload.openFeedback ?? [],
    });
    const assetOrigin = payload.assets?.baseUrl;
    const finishedScreens = loadFinishedScreens(workspaceDir, targetId, plannedIds, readScreens);
    for (const [index, screen] of finishedScreens.entries()) {
      const screenDir = join(dir, 'screens', screen.id);
      writeScreenSources(screenDir, screen);
      if (!captureScreen || index >= RENDERED_CONTEXT_SCREENS || isCanceled()) continue;
      const shot = await captureScreen({
        documentHtml: buildPreviewDocument(payload.previewShell, {
          ...cleanSources({ html: screen.customHtml, css: screen.customCss, js: screen.customJs }),
          fontImports: screen.fontImports,
        }, payload.assets),
        outDir: screenDir,
        actIds: ['default'],
        assetOrigin,
      });
      if (shot.ok) {
        copyFileSync(shot.shots[0].path, join(screenDir, 'shot.png'));
        rmSync(shot.shots[0].path, { force: true });
      }
    }
    if (isCanceled()) return canceled;

    const brief = buildScreenBrief({
      payload,
      finishedScreens,
      references,
      hasStyle,
      partsShots,
      isRevision,
      openFeedback,
      canAddTokens: Boolean(projectTokens),
      hasRawValues: startRawValues.length > 0,
    });
    const contextImages = [
      join(dir, 'style', 'specimen.png'),
      ...openFeedback.flatMap((f) => [f.picturePath, f.previousAttemptPicturePath]).filter(Boolean).map((p) => join(dir, p)),
      ...references.map((r) => join(dir, r.file)),
      ...finishedScreens.slice(0, 2).map((s) => join(dir, 'screens', s.id, 'shot.png')),
    ].filter((p) => existsSync(p));

    const inspect = async (outName) => {
      const target = readTarget(dir);
      const added = projectTokens ? readNewTokens(dir, projectTokens, hexToOklch) : { tokens: {}, tokensCss: '', issues: [] };
      const shell = addVariables(payload.previewShell, added.tokensCss);
      const issues = [...checkTarget(target, plannedIds, new Set(payload.assets?.ids)), ...added.issues];
      const checked = {
        target,
        issues,
        shots: [],
        newTokens: added.tokens,
        tokenIssues: added.issues,
        rawValues: rawValuesOf(target, shell),
      };
      if (!captureScreen) return checked;
      const actIds = ['default'];
      for (const act of Array.isArray(target.meta.acts) ? target.meta.acts : []) {
        if (typeof act?.id === 'string' && !actIds.includes(act.id)) actIds.push(act.id);
      }
      const res = await captureScreen({
        documentHtml: buildPreviewDocument(shell, {
          ...cleanSources(target),
          fontImports: target.meta.fontImports ?? style?.fontImports,
        }, payload.assets),
        outDir: join(dir, outName),
        actIds,
        assetOrigin,
      });
      if (!res.ok) return { ...checked, captureError: res.error };
      return {
        ...checked,
        issues: [...issues, ...res.issues],
        shots: res.shots.map((s) => ({ ...s, file: relative(dir, s.path).replace(/\\/g, '/') })),
      };
    };

    const sourcesOf = ({ html, css, js }) => JSON.stringify([html, css, js]);
    const before = sourcesOf(readTarget(dir));
    const created = await runAgent({ prompt: brief, cwd: dir, imagePaths: contextImages, stage: 'create' });
    if (isCanceled()) return canceled;
    if (!created.ok) return created;
    if (!readTarget(dir).html.trim()) {
      return { ok: false, error: 'AI가 화면 파일(target/screen.html)을 저장하지 않았습니다.' };
    }

    if (sourcesOf(readTarget(dir)) === before) {
      return { ok: false, error: 'AI가 화면을 바꾸지 않고 끝냈습니다. 요청 내용을 조금 더 구체적으로 적어 주세요.' };
    }

    report('화면 렌더링 확인 중');
    let result = await inspect('render-1');
    const warnings = [];
    if (isCanceled()) return canceled;
    const errorCount = (r) => r.issues.filter((i) => i.kind === 'error').length;
    const isBroken = (next) =>
      !next.target.html.trim() ||
      Boolean(next.captureError && !result.captureError) ||
      errorCount(next) > errorCount(result);
    let agentFailed = false;
    if (result.shots.length > 0) {
      const reviewed = await runAgent({
        prompt: buildReviewBrief({ brief, shots: result.shots, issues: result.issues, rawValues: result.rawValues }),
        cwd: dir,
        imagePaths: [...result.shots.map((s) => s.path), ...contextImages],
        stage: 'review',
      });
      if (isCanceled()) return canceled;
      if (reviewed.ok) {
        report('수정된 화면 확인 중');
        const second = await inspect('render-2');
        if (isCanceled()) return canceled;
        if (!isBroken(second)) {
          result = second;
        } else {
          restoreTarget(dir, result.target);
          warnings.push('다듬기 결과에 오류가 생겨 첫 결과를 사용했습니다.');
        }
      } else {
        agentFailed = true;
        warnings.push(`다듬기를 완료하지 못해 첫 결과를 사용했습니다: ${reviewed.error}`);
      }
    } else {
      warnings.push(
        result.captureError
          ? `렌더링 확인에 실패했습니다: ${result.captureError}`
          : '이 환경에서는 화면을 찍을 수 없어 렌더링 확인을 건너뛰었습니다.'
      );
    }

    if (result.rawValues.length > 0 && !agentFailed) {
      const fixed = await runAgent({
        prompt: buildTokenBrief({ brief, ...result }),
        cwd: dir,
        imagePaths: result.shots.map((s) => s.path),
        stage: 'review',
      });
      if (isCanceled()) return canceled;
      if (fixed.ok) {
        report('토큰으로 바꾼 화면 확인 중');
        const next = await inspect('render-3');
        if (isCanceled()) return canceled;
        if (isBroken(next)) warnings.push('값을 토큰으로 바꾼 결과에 오류가 생겨 이전 결과를 사용했습니다.');
        // This round is only about these values, so one that does not leave fewer of them has nothing to offer
        else if (next.rawValues.length < result.rawValues.length) result = next;
      } else {
        warnings.push(`값을 토큰으로 바꾸지 못해 이전 결과를 사용했습니다: ${fixed.error}`);
      }
    }

    const { target, issues, newTokens } = result;
    const oversized = ['html', 'css', 'js'].find((k) => target[k].length > MAX_SOURCE_CHARS[k]);
    if (oversized) {
      return { ok: false, error: `생성된 screen.${oversized}가 저장 한도(${MAX_SOURCE_CHARS[oversized]}자)를 넘었습니다.` };
    }
    warnings.push(...issues.filter((i) => i.kind !== 'layout').map((i) => i.message));
    const layoutCount = issues.filter((i) => i.kind === 'layout').length;
    if (layoutCount > 0) warnings.push(`글자가 잘리거나 화면 밖으로 나간 것으로 보이는 곳 ${layoutCount}개`);
    const rawValueCount = result.rawValues.length;
    if (rawValueCount > 0) warnings.push(rawValueWarning(rawValueCount));
    return {
      ok: true,
      warnings,
      rawValueCount,
      ...(Object.keys(newTokens).length > 0 ? { newTokens } : {}),
      parsed: {
        summary: target.meta.summary,
        screen: { ...target.meta, customHtml: target.html, customCss: target.css, customJs: target.js },
      },
    };
  } finally {
    try {
      // A CLI that was just killed can hold the folder for a moment on Windows
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (err) {
      console.warn(`[gdt] 임시 작업 폴더를 지우지 못했습니다: ${dir} (${err.message})`);
    }
  }
}

module.exports = {
  MAX_SOURCE_CHARS,
  SHELL_SLOTS,
  buildPreviewDocument,
  buildScreenBrief,
  runScreenWorkspaceTask,
};
