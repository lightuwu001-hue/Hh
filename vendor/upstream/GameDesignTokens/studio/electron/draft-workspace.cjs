/**
 * @gdt/studio — Concept draft workspace
 * Makes the four concept drafts, each in its own throwaway folder. The model writes a draft there as files, sees it
 * rendered, and corrects the same files.
 *
 * Owns: the folders and what is in them, reading the drafts back, keeping a draft when its correction goes wrong.
 * Must not know: how an AI is run, how a draft is rendered, how its code is made safe or its pillars are normalised
 * (all are injected). What the model is told about design is in draft-prompts.cjs.
 */
const { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { extname, join } = require('node:path');
const { readText, writeText } = require('./agent-folder.cjs');
const { DRAFT_SLOTS, buildMetaFormat, buildSingleDraftPrompt, buildVisualCriticPrompt } = require('./draft-prompts.cjs');
const { readJson } = require('./token-values.cjs');

/** Far above any real draft. It only keeps a runaway file out of the project; nothing is ever cut to fit */
const MAX_DRAFT_CHARS = 300000;
const RENDER_FILE = 'render.png';

function writePinnedDraft(dir, draft, number) {
  const folder = `pinned/${number}`;
  mkdirSync(join(dir, folder), { recursive: true });
  const { id: _id, source: _source, previewHtml, previewCss, ...facts } = draft;
  const files = [];
  const add = (name, text) => {
    writeText(join(dir, folder, name), text);
    files.push(`${folder}/${name}`);
  };
  if (previewHtml) add('specimen.html', previewHtml);
  if (previewCss) add('specimen.css', previewCss);
  add('meta.json', JSON.stringify(facts, null, 2));
  return { title: draft.title, branchTag: draft.branchTag, rationale: draft.rationale, files };
}

/** Everything is copied in, for an AI that can read only its own folder */
function prepareFolder(root, slot, { visualRefs, pinnedDrafts }) {
  const dir = join(root, slot.idSuffix);
  mkdirSync(join(dir, 'target'), { recursive: true });
  if (visualRefs.length > 0) mkdirSync(join(dir, 'references'));
  const references = visualRefs.map(({ path, label }, i) => {
    const file = `references/reference-${i + 1}${extname(path).toLowerCase() || '.png'}`;
    copyFileSync(path, join(dir, file));
    return { file, label };
  });
  const pinned = pinnedDrafts.map((draft, i) => writePinnedDraft(dir, draft, i + 1));
  return { dir, references, pinned };
}

/**
 * @returns draft, and what is wrong with it: `errors` ({ forModel, forUser }) and `removed` (for the model).
 *   It is usable when both files hold something and neither is over the limit.
 */
function readDraft(dir, { id, index, metaFormat, normalizeDraft }) {
  const errors = [];
  const metaPath = join(dir, 'target', 'meta.json');
  const metaProblems = [];
  const meta = readJson(metaPath, metaProblems);
  if (!readText(metaPath).trim()) metaProblems.push('meta.json is missing or empty.');
  for (const problem of metaProblems) {
    errors.push({ forModel: `target/${problem} It has this shape:\n${metaFormat}`, forUser: 'meta.json을 읽을 수 없음' });
  }

  const written = {
    html: readText(join(dir, 'target', 'specimen.html')),
    css: readText(join(dir, 'target', 'specimen.css')),
  };
  const draft = normalizeDraft({ ...meta, id, previewHtml: written.html, previewCss: written.css }, index);
  const kept = { html: draft.previewHtml ?? '', css: draft.previewCss ?? '' };

  const removed = [];
  let usable = true;
  for (const key of ['html', 'css']) {
    const name = `specimen.${key}`;
    const { length } = written[key];
    if (length > MAX_DRAFT_CHARS) {
      usable = false;
      errors.push({
        forModel: `target/${name} has ${length} characters. More than ${MAX_DRAFT_CHARS} cannot be stored, and it is not cut for you.`,
        forUser: `${name}가 저장 한도(${MAX_DRAFT_CHARS}자)를 넘음 (${length}자)`,
      });
    } else if (!kept[key]) {
      usable = false;
      errors.push({
        forModel: `target/${name} is missing, or holds nothing that can be shown.`,
        forUser: `${name}가 없거나 비어 있음`,
      });
    }
    if (kept[key] !== written[key].trim()) {
      const what =
        key === 'html'
          ? 'scripts, inline event handlers, javascript: links, and iframe, object, embed, meta, link and base tags'
          : '@import of anything but web fonts, </style>, expression() and javascript:';
      removed.push(`target/${name} holds something that is removed before it is shown. Not allowed: ${what}.`);
    }
  }
  const fonts = Array.isArray(meta.fontImports) ? meta.fontImports.map((url) => String(url).trim()) : [];
  const refused = fonts.filter((url) => !draft.fontImports?.includes(url));
  if (refused.length > 0) removed.push(`target/meta.json: these fontImports are not loaded: ${refused.join(', ')}`);
  return { draft, errors, removed, usable };
}

const describeErrors = (read) => read.errors.map((error) => error.forUser).join(', ');

/**
 * @param visualRefs { path, label }[] pictures of the reference UI
 * @param runAgent ({ prompt, cwd, imagePaths, stage }) => Promise<{ ok, error?, canceled? }>
 * @param normalizeDraft (written, index) => ConceptDraft without what may not run or load; never shortens its code
 * @param captureSpecimen optional ({ html, css, fontImports, outPath, backdropColor }) => Promise<{ ok }>
 * @param report (label, step) => void
 * @param workRoot optional folder to make the work folders in, for an AI that cannot reach the OS temp folder
 * @returns the drafts that worked out, and a warning in Korean for each one that did not
 */
async function runDraftWorkspaceTask({
  payload,
  styleContract = null,
  visualRefs = [],
  runAgent,
  normalizeDraft,
  captureSpecimen = null,
  report = () => {},
  isCanceled = () => false,
  workRoot = tmpdir(),
}) {
  const root = mkdtempSync(join(workRoot, 'gdt-drafts-'));
  const canceled = { ok: false, canceled: true, error: '사용자가 AI 작업을 취소했습니다.' };
  const round = payload.round || 1;
  try {
    const pieces = DRAFT_SLOTS.map((slot, index) => ({
      slot,
      ...prepareFolder(root, slot, { visualRefs, pinnedDrafts: payload.pinnedDrafts ?? [] }),
      reading: { id: `r${round}-${slot.idSuffix}`, index, metaFormat: buildMetaFormat(slot, round), normalizeDraft },
    }));

    /** Failures are returned, never thrown: the other pieces are still at work in their folders */
    const runPiece = async ({ dir, references, reading }, { prompt, extraImages = [], stage }) => {
      try {
        const imagePaths = [...references.map((ref) => ref.file), ...extraImages].map((file) => join(dir, file));
        const run = await runAgent({ prompt, cwd: dir, imagePaths, stage });
        return run.ok ? { ok: true, read: readDraft(dir, reading) } : run;
      } catch (err) {
        return { ok: false, error: err.message };
      }
    };
    /** Starts all pieces in the same turn, so that the AI of a conversation is handed them together */
    const runAll = async (batch, label, step, toRun) => {
      let doneCount = 0;
      const tell = () => report(label, `${step} · ${doneCount}/${batch.length} 완료`);
      tell();
      return Promise.all(
        batch.map(async (piece) => {
          const outcome = await runPiece(piece, toRun(piece));
          doneCount += 1;
          tell();
          return { piece, outcome };
        })
      );
    };
    const wasCanceled = (results) => isCanceled() || results.some(({ outcome }) => outcome.canceled);

    const created = await runAll(pieces, 'UI 문법 기반 시안 4종을 생성 중...', '2/3단계', ({ slot, references, pinned }) => ({
      prompt: buildSingleDraftPrompt(payload, slot, { styleContract, visualRefs: references, pinnedDrafts: pinned }),
      stage: 'create',
    }));
    if (wasCanceled(created)) return canceled;

    report('시안 렌더링 캡처 및 시각 교정 준비 중...', '3/3단계');
    for (const { piece, outcome } of created) {
      piece.read = outcome.read;
      piece.failure = outcome.error;
      if (!captureSpecimen || !piece.read?.usable) continue;
      const { draft } = piece.read;
      const outPath = join(piece.dir, RENDER_FILE);
      try {
        const shot = await captureSpecimen({
          html: draft.previewHtml,
          css: draft.previewCss,
          fontImports: draft.fontImports ?? [],
          outPath,
          backdropColor: (draft.pillars?.color?.palette?.panel?.l ?? 0.2) >= 0.57 ? '#e5e5e5' : '#1c1c1e',
        });
        piece.hasShot = Boolean(shot?.ok) && existsSync(outPath);
      } catch (err) {
        console.warn(`[gdt] 시안 ${piece.slot.letter}를 렌더링하지 못했습니다: ${err.message}`);
      }
      if (isCanceled()) return canceled;
    }

    const warnings = [];
    const toCorrect = pieces.filter(
      ({ read, hasShot }) => read && (hasShot || read.errors.length + read.removed.length > 0)
    );
    if (toCorrect.length > 0) {
      const corrected = await runAll(toCorrect, '레퍼런스 대비 시각 교정 중...', '3/3단계', ({ slot, references, read, hasShot }) => ({
        prompt: buildVisualCriticPrompt({
          slot,
          styleContract,
          visualRefs: references,
          renderFile: hasShot ? RENDER_FILE : null,
          problems: [...read.errors.map((error) => error.forModel), ...read.removed],
        }),
        extraImages: hasShot ? [RENDER_FILE] : [],
        stage: 'review',
      }));
      if (wasCanceled(corrected)) return canceled;
      for (const { piece, outcome } of corrected) {
        const before = piece.read;
        const isWorse = outcome.ok && (!outcome.read.usable || outcome.read.errors.length > before.errors.length);
        if (outcome.ok && (!before.usable || !isWorse)) {
          piece.read = outcome.read;
        } else if (before.usable) {
          const reason = outcome.ok ? describeErrors(outcome.read) : outcome.error;
          warnings.push(`시안 ${piece.slot.letter}의 교정을 마치지 못해 교정 전 시안을 사용했습니다: ${reason}`);
        }
      }
    }

    const drafts = [];
    const failures = [];
    for (const { slot, read, failure } of pieces) {
      if (!read?.usable) {
        failures.push(`시안 ${slot.letter}를 만들지 못했습니다: ${read ? describeErrors(read) : failure}`);
        continue;
      }
      drafts.push(read.draft);
      if (read.errors.length > 0) warnings.push(`시안 ${slot.letter}: ${describeErrors(read)}`);
      if (read.removed.length > 0) warnings.push(`시안 ${slot.letter}에서 허용하지 않는 코드나 글꼴 주소를 뺐습니다.`);
    }
    if (drafts.length === 0) return { ok: false, error: failures.join(' / ') };
    return { ok: true, drafts, warnings: [...failures, ...warnings] };
  } finally {
    try {
      // A CLI that was just killed can hold the folder for a moment on Windows
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (err) {
      console.warn(`[gdt] 임시 작업 폴더를 지우지 못했습니다: ${root} (${err.message})`);
    }
  }
}

module.exports = { MAX_DRAFT_CHARS, runDraftWorkspaceTask };
