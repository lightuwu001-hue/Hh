/**
 * @gdt/studio — Tells workspace changes that need a studio reload from ones that do not.
 * The asset library reads its own folder and manifest, so a change there is not an outside edit of the project.
 */

/** @param filename path the root watcher reported, relative to the workspace */
function isRootReloadChange(filename) {
  if (!filename) return false;
  const path = filename.replace(/\\/g, '/');
  // The bare folder name says nothing about what changed; the watcher inside the folder does
  return path === 'gdt.project.json' || path === 'ui-feedback.json' ||
    (path.startsWith('gdt-workspace/') && isCustomReloadChange(path.slice('gdt-workspace/'.length)));
}

/** Screens saved as JSON by older versions. Like `screens/*.html`, they are compared by signature. */
function isCustomScreenChange(filename) {
  return Boolean(filename) && /^screens([/\\]|$)/.test(filename);
}

/** @param filename path the gdt-workspace watcher reported, relative to that folder; null when unknown */
function isCustomReloadChange(filename) {
  if (!filename) return true;
  const path = filename.replace(/\\/g, '/');
  // The running browser host's own files, and work folders the AI is still writing in
  if (/^\.work(\/|$)|^\.studio-server\./.test(path)) return false;
  // Kept copies and review snapshots are not the project's current state
  if (/^(source|portable-history|screen-history|screen-conflicts)(\/|$)|^portable-id\.json$/.test(path)) return false;
  return !(path === 'assets' || path.startsWith('assets/') || path.startsWith('assets.json'));
}

module.exports = { isCustomReloadChange, isCustomScreenChange, isRootReloadChange };
