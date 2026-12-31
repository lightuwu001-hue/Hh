/**
 * @gdt/studio — Sound workspace
 * Hands the look, the parts, the user's images and recordings to a local AI CLI in a throwaway folder. The model writes the
 * script that makes the sounds, sees what each one looks like and measures, and has the parts play them.
 *
 * Owns: the folder, the order of the rounds, which result is kept.
 * Must not know: how a CLI is spawned, how a script runs or a sound is measured, what the AI is told.
 */
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, extname, join, relative } = require('node:path');
const { PARTS_PAGE_WIDTH, copyReferences, readText, writeSpecimen, writeText } = require('./agent-folder.cjs');
const { analyseAudio } = require('./sound-analysis.cjs');
const { buildSoundBrief, buildSoundReviewBrief } = require('./sound-brief.cjs');
const { listRecordings, readSound, storeSounds } = require('./sound-library.cjs');
const { renderSounds } = require('./sound-page.cjs');
const { SOUND_RESEARCH } = require('./sound-research.cjs');

/** Looks at the sounds once, then once more only when there is something it has not seen */
const MAX_REVIEWS = 2;

/** Puts the picture of a file next to it, or says why there is none */
async function describeFile(bytes, { capture, dir, picture }) {
  const { hostError, problem, measured, png } = await analyseAudio(bytes, { capture });
  if (hostError) return { hostError };
  if (problem) return { problem };
  mkdirSync(dirname(join(dir, picture)), { recursive: true });
  writeFileSync(join(dir, picture), png);
  return { measured, picture };
}

/** @returns {{ bytes: Buffer } | { problem: string }}: the user can delete or lock a file while the AI works */
function readRecording({ id, path }) {
  try {
    return { bytes: readFileSync(path) };
  } catch (err) {
    return { problem: err.code === 'ENOENT' ? `Recording "${id}" was deleted during the run` : `Recording "${id}" cannot be read: ${err.message}` };
  }
}

/**
 * @param payload { project, prompt?, note?, about? }: about is the name of the sound the note is about
 * @param runAgent ({ prompt, cwd, imagePaths, stage }) => Promise<{ ok, error?, canceled? }>
 * @param previewDesign (project) => { documentHtml?, tokensCss?, tokens?, playedSounds?, problems }
 * @param captureScreen createScreenCapture's function; without it nothing can be computed. The script gets the user's
 * recordings only where it is `isSealed`
 * @param workRoot optional folder to make the work folder in, for an AI that cannot reach the OS temp folder
 * @returns { ok, sounds: AuthoredSounds, partsJs, warnings } with every sound stored in the asset library
 */
async function runSoundWorkspaceTask({
  workspaceDir,
  payload,
  runAgent,
  previewDesign,
  captureScreen,
  captureSpecimen = null,
  report = () => {},
  isCanceled = () => false,
  workRoot = tmpdir(),
}) {
  if (!captureScreen) {
    return { ok: false, error: '소리를 계산하고 확인할 브라우저(Chrome이나 Edge)가 없어 소리를 만들 수 없습니다.' };
  }
  const { project } = payload;
  const design = project?.authoredDesign;
  if (!design?.parts?.html?.trim()) return { ok: false, error: '부품이 없습니다. 먼저 시안으로 부품을 만들어 주세요.' };
  const canceled = { ok: false, canceled: true, error: '사용자가 AI 작업을 취소했습니다.' };
  const hostFailure = (why) => ({ ok: false, error: `소리를 확인할 페이지를 열지 못했습니다: ${why}` });
  const dir = mkdtempSync(join(workRoot, 'gdt-sounds-'));
  const target = join(dir, 'target');
  const warnings = [];
  const inFolder = (path) => relative(dir, path).replace(/\\/g, '/');
  try {
    report('소리 만들기 준비 중');
    const start = previewDesign(project);
    if (!start.tokens) return { ok: false, error: `디자인을 읽지 못했습니다: ${start.problems.join(' / ')}` };
    const { parts } = design;
    const partsJs = parts.js ?? '';
    const current = design.sounds ?? { script: '', items: [] };

    writeText(join(dir, 'tokens.json'), JSON.stringify(start.tokens, null, 1));
    writeText(join(dir, 'tokens.css'), start.tokensCss);
    const look = project.conceptStyleReference;
    if (look?.previewHtml) await writeSpecimen(join(dir, 'style'), look, captureSpecimen);
    const references = copyReferences(workspaceDir, join(dir, 'references'));
    mkdirSync(join(dir, 'research'));
    writeText(join(dir, 'research', 'ui-sounds.md'), SOUND_RESEARCH);
    const shown = await captureScreen({
      documentHtml: start.documentHtml,
      outDir: join(dir, 'parts'),
      actIds: ['default'],
      width: PARTS_PAGE_WIDTH,
      fitHeight: true,
    });
    if (!shown.ok) return hostFailure(shown.error);
    writeText(join(dir, 'parts', 'parts.html'), parts.html);
    writeText(join(dir, 'parts', 'parts.css'), parts.css);
    mkdirSync(target);
    writeText(join(target, 'parts.js'), partsJs);
    if (current.script) writeText(join(target, 'sounds.js'), current.script);
    if (current.identity) writeText(join(target, 'identity.md'), current.identity);
    if (isCanceled()) return canceled;

    const describe = (bytes, picture) => describeFile(bytes, { capture: captureScreen, dir, picture });
    const currentSounds = [];
    for (const [index, item] of current.items.entries()) {
      const wav = readSound(workspaceDir, item.assetId);
      if (!wav) continue;
      const described = await describe(wav, `current-sounds/sound-${index + 1}.png`);
      if (described.hostError) return hostFailure(described.hostError);
      currentSounds.push({ ...item, ...described });
    }

    const recordings = [];
    for (const item of listRecordings(workspaceDir)) {
      const { bytes, problem } = readRecording(item);
      const file = `recordings/${item.id}${extname(item.file).toLowerCase()}`;
      if (bytes) {
        mkdirSync(join(dir, 'recordings'), { recursive: true });
        writeFileSync(join(dir, file), bytes);
      }
      const described = bytes ? await describe(bytes, `recordings/${item.id}.png`) : { problem };
      if (described.hostError) return hostFailure(described.hostError);
      if (described.problem) warnings.push(`녹음을 살펴보지 못했습니다: ${item.file} (${described.problem})`);
      recordings.push({ ...item, ...described, file: bytes && file });
    }
    const canReadRecordings = Boolean(captureScreen.isSealed);
    if (recordings.length > 0 && !canReadRecordings) {
      warnings.push(
        '이 앱의 페이지는 이름 조회(DNS)로 데이터가 밖으로 나가는 것을 막지 못해, 소리를 만드는 스크립트에 녹음을 넘기지 않았습니다. AI는 녹음을 참고만 했습니다. 브라우저에서 여는 스튜디오에서는 녹음으로 소리를 만들 수 있습니다.'
      );
    }
    const giveRecording = (id) => {
      const item = recordings.find((entry) => entry.id === id);
      if (!item) return { problem: `There is no recording "${id}"` };
      return canReadRecordings ? readRecording(item) : { problem: 'The script cannot read recordings on this computer' };
    };

    const shots = shown.shots.map((shot) => shot.path);
    const brief = buildSoundBrief({
      payload,
      hasStyle: Boolean(look?.previewHtml),
      references,
      partsShots: shots.map(inFolder),
      hasScript: Boolean(current.script),
      hasIdentity: Boolean(current.identity),
      currentSounds,
      recordings,
      canReadRecordings,
    });
    const picturesOf = (list) => list.filter((entry) => entry.picture).map((entry) => join(dir, entry.picture));
    const material = [...references.map((r) => join(dir, r.file)), ...shots, ...picturesOf(currentSounds), ...picturesOf(recordings)];

    const inspect = async (outName) => {
      const script = readText(join(target, 'sounds.js'));
      const js = readText(join(target, 'parts.js'));
      const identity = readText(join(target, 'identity.md')).trim();
      const rendered = script.trim()
        ? await renderSounds({ script, capture: captureScreen, readRecording: giveRecording })
        : { sounds: [], problems: ['sounds.js must be written.'], consoleText: '' };
      if (rendered.hostError) return { hostError: rendered.hostError };
      const { consoleText } = rendered;
      const sounds = [];
      for (const [index, sound] of rendered.sounds.entries()) {
        const described = await describe(sound.wav, `${outName}/sound-${index + 1}.png`);
        if (described.hostError) return { hostError: described.hostError };
        sounds.push({ ...sound, ...described });
      }
      const problems = [...rendered.problems, ...sounds.filter((s) => s.problem).map((s) => `"${s.name}" cannot be read back, ${s.problem}`)];
      if (!identity) problems.push('identity.md must be written.');
      const usable = sounds.filter((sound) => !sound.problem);

      const names = new Set(usable.map((sound) => sound.name));
      const preview = previewDesign({ ...project, authoredDesign: { ...design, parts: { ...parts, js } } });
      const played = preview.playedSounds;
      problems.push(...played.names.filter((name) => !names.has(name)).map((name) => `parts.js plays "${name}", but there is no such sound.`));
      const keepsParts = Boolean(js.trim()) || !partsJs.trim();
      if (!keepsParts) problems.push('parts.js is empty, but the parts had a script.');
      const page = await captureScreen({
        documentHtml: preview.documentHtml,
        outDir: join(dir, outName, 'parts'),
        actIds: ['default'],
        width: PARTS_PAGE_WIDTH,
      });
      if (!page.ok) return { hostError: page.error };
      problems.push(...page.issues.filter((issue) => issue.kind === 'error').map((issue) => `parts.js: ${issue.message}`));

      if (consoleText) writeText(join(dir, outName, 'console.txt'), consoleText);
      return {
        script,
        js,
        identity,
        sounds: usable,
        problems,
        unplayed: played.isComplete ? [...names].filter((name) => !played.names.includes(name)) : [],
        consoleText,
        consoleFile: consoleText && `${outName}/console.txt`,
        isUsable: usable.length > 0 && keepsParts,
      };
    };
    const hasUnseen = (result, seen) =>
      !seen ||
      result.problems.length > 0 ||
      result.consoleText !== seen.consoleText ||
      result.sounds.length !== seen.sounds.length ||
      result.sounds.some(({ name, wav }, index) => name !== seen.sounds[index].name || !wav.equals(seen.sounds[index].wav));

    const specimen = [join(dir, 'style', 'specimen.png')].filter((path) => existsSync(path));
    if (isCanceled()) return canceled;
    const created = await runAgent({ prompt: brief, cwd: dir, imagePaths: [...specimen, ...material], stage: 'create' });
    if (isCanceled()) return canceled;
    if (!created.ok) return created;
    report('만든 소리 확인 중');
    let result = await inspect('review-1');
    if (result.hostError) return hostFailure(result.hostError);
    let seen = null;
    for (let review = 1; review <= MAX_REVIEWS && hasUnseen(result, seen); review += 1) {
      if (isCanceled()) return canceled;
      seen = result;
      const reviewed = await runAgent({
        prompt: buildSoundReviewBrief(brief, result, review === MAX_REVIEWS),
        cwd: dir,
        imagePaths: [...picturesOf(result.sounds), ...specimen, ...material],
        stage: 'review',
      });
      if (isCanceled()) return canceled;
      if (!reviewed.ok) {
        warnings.push(`다듬기를 완료하지 못했습니다: ${reviewed.error}`);
        break;
      }
      report('다듬은 소리 확인 중');
      const next = await inspect(`review-${review + 1}`);
      if (next.hostError && result.isUsable) {
        warnings.push(`다듬은 소리를 확인하지 못해 이전 결과를 사용했습니다: ${next.hostError}`);
        break;
      }
      if (next.hostError) return hostFailure(next.hostError);
      if (result.isUsable && (!next.isUsable || next.problems.length > result.problems.length)) {
        warnings.push('다듬기 결과에 문제가 늘어 이전 결과를 사용했습니다.');
        break;
      }
      result = next;
    }
    if (isCanceled()) return canceled;
    if (!result.isUsable) return { ok: false, error: `소리를 완성하지 못했습니다: ${result.problems.join(' / ')}` };
    warnings.push(...result.problems);

    report('소리를 리소스에 저장 중');
    const { items, added, error } = storeSounds(workspaceDir, result.sounds, current.items);
    if (error) {
      const stored = added.length > 0 ? ` 이미 저장한 파일은 리소스에 남아 있습니다: ${added.join(', ')}` : ' 저장한 파일은 없습니다.';
      return { ok: false, error: `소리를 리소스에 저장하지 못했습니다: ${error}.${stored}` };
    }
    return { ok: true, sounds: { script: result.script, ...(result.identity && { identity: result.identity }), items }, partsJs: result.js, warnings };
  } finally {
    try {
      // A CLI that was just killed can hold the folder for a moment on Windows
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (err) {
      console.warn(`[gdt] 임시 작업 폴더를 지우지 못했습니다: ${dir} (${err.message})`);
    }
  }
}

module.exports = { runSoundWorkspaceTask };
