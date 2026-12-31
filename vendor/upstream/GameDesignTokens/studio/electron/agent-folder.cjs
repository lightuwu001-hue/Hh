/**
 * @gdt/studio — Material for an AI CLI's work folder
 * What every folder task hands over the same way: the confirmed look and the user's reference images.
 *
 * Must not know: what the task makes, or how a CLI is run.
 */
const { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { extname, isAbsolute, join, relative, resolve } = require('node:path');

/** Width the parts page is made for and captured at */
const PARTS_PAGE_WIDTH = 1200;

function readText(path) {
  // PowerShell writes a byte order mark, which JSON.parse refuses
  return existsSync(path) ? readFileSync(path, 'utf8').replace(/^\uFEFF/, '') : '';
}

function writeText(path, text) {
  writeFileSync(path, String(text ?? ''), 'utf8');
}

function isInside(baseDir, target) {
  const rel = relative(baseDir, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/** Writes a concept specimen in full, with its notes and, when it can be rendered, a picture */
async function writeSpecimen(dir, style, captureSpecimen) {
  mkdirSync(dir, { recursive: true });
  writeText(join(dir, 'specimen.html'), style.previewHtml);
  writeText(join(dir, 'specimen.css'), style.previewCss);
  const notes = [
    `# ${style.title || 'Confirmed style'}`,
    style.rationale,
    style.fontImports?.length ? `Fonts:\n${style.fontImports.join('\n')}` : '',
  ];
  writeText(join(dir, 'notes.md'), notes.filter(Boolean).join('\n\n'));
  if (!captureSpecimen) return;
  await captureSpecimen({
    html: style.previewHtml,
    css: style.previewCss,
    fontImports: style.fontImports,
    outPath: join(dir, 'specimen.png'),
  });
}

function copyReferences(workspaceDir, outDir) {
  const refRoot = resolve(workspaceDir, 'gdt-workspace', 'references');
  let session;
  try {
    session = JSON.parse(readText(resolve(workspaceDir, 'gdt-workspace', 'draft-session.json')) || '{}');
  } catch {
    return [];
  }
  const copied = [];
  for (const ref of Array.isArray(session?.references) ? session.references : []) {
    if (!ref?.workspacePath) continue;
    const source = resolve(workspaceDir, ref.workspacePath);
    if (!isInside(refRoot, source) || !existsSync(source)) continue;
    mkdirSync(outDir, { recursive: true });
    const name = `reference-${copied.length + 1}${extname(source).toLowerCase() || '.png'}`;
    copyFileSync(source, join(outDir, name));
    copied.push({ file: `references/${name}`, intent: ref.intent || 'all', note: ref.note || '' });
  }
  return copied;
}

module.exports = { PARTS_PAGE_WIDTH, copyReferences, readText, writeSpecimen, writeText };
