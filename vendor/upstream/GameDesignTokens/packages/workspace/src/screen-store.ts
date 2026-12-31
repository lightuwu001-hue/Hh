/** Reads and saves the project's screens. `screens/<id>.html` is the source; JSON screens are read until converted. */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_REGISTRY, composeDesignSystem, createEmptyRegistryOverlay, mergeRegistryOverlay } from '@gdt/core';
import type { ResolvedDesignSystem } from '@gdt/core';
import type {
  PlannedScreenSpec,
  ProjectCompositionSpec,
  RegistryOverlay,
  ScreenSpec,
} from '@gdt/schema';
import { readAssetPaths, toAssetRefs, toFilePaths, toFilePathsInPage, type AssetPaths } from './asset-paths.js';
import {
  normalizeScreen,
  parseScreen,
  refreshGeneratedBlocks,
  serializeScreen,
  type ScreenDefaults,
  type ScreenProblem,
} from './screen-document.js';

const SOURCE_KEYS = ['customHtml', 'customCss', 'customJs'] as const;
const LEGACY_DIR = 'gdt-workspace/screens';
const HISTORY_DIR = 'gdt-workspace/screen-history';

export interface ScreenSet {
  screens: Record<string, ScreenSpec>;
  /** Changes whenever the source of the screen changes, not when only its generated blocks do */
  versions: Record<string, string>;
  problems: ScreenProblem[];
}

export interface RefreshResult {
  updated: string[];
  converted: string[];
  problems: ScreenProblem[];
}

export class ScreenConflictError extends Error {
  readonly code = 'screen-conflict';
  constructor(
    readonly screenId: string,
    /** Where the refused version was kept, relative to the project folder */
    readonly savedTo: string
  ) {
    super(`'${screenId}' 화면이 다른 곳에서 먼저 바뀌었습니다. 저장하려던 내용은 ${savedTo}에 있습니다.`);
  }
}

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Key order is irrelevant, and an asset counts the same whether it is written as a reference or as a path */
function screenVersion(screen: ScreenSpec, assets: AssetPaths): string {
  const sortKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sortKeys(v)]));
  };
  return digest(sortKeys(mapSources(screen, (source) => toFilePaths(source, assets))));
}

const readText = (path: string) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');

export function screenPath(root: string, id: string): string {
  if (!/^[\w-]+(?:\.[\w-]+)*$/.test(id)) throw new Error(`화면 ID를 파일 이름으로 쓸 수 없습니다: ${id}`);
  return join(root, 'screens', `${id}.html`);
}

function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temp, text, { encoding: 'utf8', flag: 'wx' });
  try {
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

function readProject(root: string): ProjectCompositionSpec | null {
  const path = join(root, 'gdt.project.json');
  return existsSync(path) ? (JSON.parse(readText(path)) as ProjectCompositionSpec) : null;
}

function listFiles(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(ext) && !name.startsWith('.'))
    .sort()
    .map((name) => name.slice(0, -ext.length));
}

function mapSources(screen: ScreenSpec, change: (text: string) => string): ScreenSpec {
  const next = { ...screen };
  for (const key of SOURCE_KEYS) if (next[key]) next[key] = change(next[key]!);
  return next;
}

function parseFile(id: string, text: string, assets: AssetPaths, defaults?: ScreenDefaults) {
  const parsed = parseScreen(id, text, defaults);
  const spec = mapSources(parsed.spec, (source) =>
    toAssetRefs(source, assets, (file) =>
      parsed.warnings.push(`등록되지 않은 리소스입니다. gdt assets로 등록하세요: ${file}`)
    )
  );
  if (!spec.customHtml && !spec.customJs) throw new Error('화면 내용이 비어 있습니다.');
  return { spec, warnings: parsed.warnings, version: screenVersion(spec, assets) };
}

function plannedDefaults(root: string): Map<string, ScreenDefaults> {
  let planned: PlannedScreenSpec[] = [];
  try {
    planned = readProject(root)?.plannedScreens ?? [];
  } catch {
    // The caller that needs the project reports a damaged file; a screen can still be read without its plan
  }
  return new Map(
    planned.map(({ id, name, category, layer, notes }) => [
      id,
      { name, layer, category: category as ScreenSpec['category'], description: notes ?? '' },
    ])
  );
}

export function readScreens(root: string): ScreenSet {
  const result: ScreenSet = { screens: {}, versions: {}, problems: [] };
  const assets = readAssetPaths(root);
  const defaults = plannedDefaults(root);
  const htmlIds = listFiles(join(root, 'screens'), '.html');

  for (const id of htmlIds) {
    const file = `screens/${id}.html`;
    try {
      const { spec, version, warnings } = parseFile(id, readText(screenPath(root, id)), assets, defaults.get(id));
      result.screens[id] = spec;
      result.versions[id] = version;
      for (const message of warnings) result.problems.push({ file, message, severity: 'warning' });
    } catch (error) {
      result.problems.push({ file, message: (error as Error).message, severity: 'error' });
    }
  }

  for (const name of listFiles(join(root, LEGACY_DIR), '.json')) {
    const file = `${LEGACY_DIR}/${name}.json`;
    try {
      const spec = JSON.parse(readText(join(root, file))) as ScreenSpec;
      if (typeof spec?.id !== 'string') throw new Error('화면 ID가 없습니다.');
      if (htmlIds.includes(spec.id)) {
        const message = `screens/${spec.id}.html을 사용하므로 이 파일은 무시합니다.`;
        result.problems.push({ file, message, severity: 'warning' });
        continue;
      }
      result.screens[spec.id] = spec;
      result.versions[spec.id] = screenVersion(normalizeScreen(spec.id, spec, defaults.get(spec.id)), assets);
    } catch (error) {
      result.problems.push({ file, message: (error as Error).message, severity: 'error' });
    }
  }
  return result;
}

/** Digest of every screen's source. Refreshing generated blocks does not change it. */
export function screensSignature(root: string): string {
  const { versions, problems } = readScreens(root);
  return digest([Object.entries(versions).sort(), problems]);
}

function readJsonArtifacts<T extends { id: string }>(root: string, kind: 'compounds' | 'recipes', strict: boolean) {
  const found: Record<string, T> = {};
  for (const name of listFiles(join(root, 'gdt-workspace', kind), '.json')) {
    try {
      const item = JSON.parse(readText(join(root, 'gdt-workspace', kind, `${name}.json`))) as T;
      if (typeof item?.id === 'string') found[item.id] = item;
      else if (strict) throw new Error('Missing id');
    } catch (error) {
      // Without `strict` a file someone is still writing is skipped until it is complete
      if (strict) throw new Error(`${kind}/${name}.json을 읽을 수 없습니다. ${String(error)}`);
    }
  }
  return found;
}

export function loadWorkspaceOverlay(root: string, strict = false): RegistryOverlay {
  const { screens, problems } = readScreens(root);
  const unreadable = problems.find((p) => p.severity === 'error');
  if (strict && unreadable) throw new Error(`${unreadable.file}을 읽을 수 없습니다. ${unreadable.message}`);
  return {
    ...createEmptyRegistryOverlay(),
    compounds: readJsonArtifacts(root, 'compounds', strict),
    recipes: readJsonArtifacts(root, 'recipes', strict),
    screens,
  };
}

function composeProject(root: string, project: ProjectCompositionSpec, set: ScreenSet): ResolvedDesignSystem {
  const overlay: RegistryOverlay = {
    ...createEmptyRegistryOverlay(),
    compounds: readJsonArtifacts(root, 'compounds', false),
    recipes: readJsonArtifacts(root, 'recipes', false),
    screens: set.screens,
  };
  return composeDesignSystem(mergeRegistryOverlay(DEFAULT_REGISTRY, overlay), project);
}

/** Free name in a folder: `id.ext`, then `id-2.ext` */
function freePath(root: string, dir: string, id: string, ext: string): string {
  for (let n = 1; ; n += 1) {
    const path = `${dir}/${id}${n > 1 ? `-${n}` : ''}${ext}`;
    if (!existsSync(join(root, path))) return path;
  }
}

/** Keeps the old file: nothing a person or tool wrote is deleted by a conversion. */
function retireLegacy(root: string, id: string): void {
  for (const name of legacyFilesOf(root, id)) {
    const kept = join(root, freePath(root, `${HISTORY_DIR}/legacy`, name, '.json'));
    mkdirSync(dirname(kept), { recursive: true });
    renameSync(join(root, LEGACY_DIR, `${name}.json`), kept);
  }
}

/** JSON files holding this screen. Their name does not have to match the id. */
function legacyFilesOf(root: string, id: string): string[] {
  return listFiles(join(root, LEGACY_DIR), '.json').filter((name) => {
    if (name === id) return true;
    try {
      return (JSON.parse(readText(join(root, LEGACY_DIR, `${name}.json`))) as ScreenSpec)?.id === id;
    } catch {
      return false; // readScreens reports the damaged file
    }
  });
}

/**
 * @param baseVersion the version the caller started from, null when it saw no screen. Leave it out to save
 *   regardless; the previous file is kept in the history folder either way.
 */
export function saveScreen(
  root: string,
  screen: ScreenSpec,
  { baseVersion }: { baseVersion?: string | null } = {}
): { path: string; version: string } {
  const path = screenPath(root, screen.id);
  const set = readScreens(root);
  const project = readProject(root);
  if (!project) throw new Error('gdt.project.json이 없습니다. 먼저 프로젝트를 만드세요.');
  const ds = composeProject(root, project, set);
  const assets = readAssetPaths(root);
  const isFreeForm = Boolean(screen.customHtml?.trim());
  const screenIds = [...new Set([...Object.keys(set.screens), screen.id])];
  const text = isFreeForm
    ? serializeScreen(mapSources(screen, (source) => toFilePaths(source, assets)), { ds, screenIds })
    : `${JSON.stringify(screen, null, 2)}\n`;

  const previous = existsSync(path) ? readText(path) : null;
  const current = set.versions[screen.id] ?? (previous === null ? null : 'unreadable');
  if (baseVersion !== undefined && baseVersion !== current) {
    const kept = freePath(root, 'gdt-workspace/screen-conflicts', screen.id, isFreeForm ? '.html' : '.json');
    writeAtomic(join(root, kept), text);
    throw new ScreenConflictError(screen.id, kept);
  }

  // Screens built from nodes have no page of their own and stay JSON
  if (!isFreeForm) {
    if (previous !== null) throw new Error(`screens/${screen.id}.html이 이미 있어 노드 화면으로 바꿀 수 없습니다.`);
    const target = join(root, LEGACY_DIR, `${screen.id}.json`);
    if (existsSync(target) && readText(target) === text) return { path: target, version: current! };
    retireLegacy(root, screen.id);
    writeAtomic(target, text);
    return { path: target, version: readScreens(root).versions[screen.id]! };
  }
  const { version } = parseFile(screen.id, text, assets, plannedDefaults(root).get(screen.id));
  // Every replaced source is kept: agents save repeatedly, and an earlier one may be a person's edit
  if (previous !== null && version !== current) {
    writeAtomic(join(root, freePath(root, HISTORY_DIR, screen.id, '.html')), previous);
  }
  try {
    if (previous !== text) writeAtomic(path, text);
  } catch (error) {
    const kept = freePath(root, 'gdt-workspace/screen-conflicts', screen.id, '.html');
    writeAtomic(join(root, kept), text);
    throw new Error(`화면 파일을 쓸 수 없어 ${kept}에 저장했습니다. ${(error as Error).message}`);
  }
  retireLegacy(root, screen.id);
  return { path, version };
}

/** Brings every screen file in step with the project: tokens, neighbours, standard layout, JSON conversion. */
export function refreshScreens(root: string): RefreshResult {
  const result: RefreshResult = { updated: [], converted: [], problems: [] };
  const project = readProject(root);
  if (!project) return result;

  const before = readScreens(root);
  const htmlIds = listFiles(join(root, 'screens'), '.html');
  for (const [id, screen] of Object.entries(before.screens)) {
    if (htmlIds.includes(id) || !screen.customHtml?.trim()) continue;
    try {
      saveScreen(root, screen);
      result.converted.push(id);
    } catch (error) {
      const file = `${LEGACY_DIR}/${id}.json`;
      result.problems.push({ file, message: (error as Error).message, severity: 'error' });
    }
  }

  const set = readScreens(root);
  const parts = { ds: composeProject(root, project, set), screenIds: Object.keys(set.screens) };
  const assets = readAssetPaths(root);
  for (const id of listFiles(join(root, 'screens'), '.html')) {
    const screen = set.screens[id];
    if (!screen) continue;
    const path = screenPath(root, id);
    const text = readText(path);
    const refreshed = refreshGeneratedBlocks(text, parts);
    const next =
      refreshed === null
        ? serializeScreen(mapSources(screen, (source) => toFilePaths(source, assets)), parts)
        : toFilePathsInPage(refreshed, assets);
    if (next === text) continue;
    // A page that was not in the standard layout is rewritten as a whole, so its original is kept
    if (refreshed === null) writeAtomic(join(root, freePath(root, `${HISTORY_DIR}/imported`, id, '.html')), text);
    writeAtomic(path, next);
    result.updated.push(id);
  }
  result.problems.push(...set.problems);
  return result;
}

export function createStarterScreen(plan: Pick<PlannedScreenSpec, 'id' | 'name' | 'category' | 'layer' | 'notes'>): ScreenSpec {
  return {
    id: plan.id,
    name: plan.name,
    category: plan.category as ScreenSpec['category'],
    layer: plan.layer,
    description: plan.notes ?? '',
    defaultBackdrop: 'dark-dungeon',
    root: { id: `${plan.id}-root`, kind: 'SafeZone', children: [] },
    acts: [{ id: 'default', label: '기본', description: '' }],
    fixtures: { standard: {}, empty: {}, maxOverflow: {}, longText: {}, cjk: {} },
    customHtml: `<main class="screen" data-node-id="screen" data-node-label="${plan.name.replace(/[&<>"]/g, '')}">\n  <h1>${plan.name.replace(/[&<>]/g, '')}</h1>\n</main>`,
    customCss:
      '.screen { position: absolute; inset: 0; padding: 64px; color: var(--gdt-color-text-primary); }\n.screen h1 { font: 700 48px var(--gdt-font-display); }',
    customJs: '',
  };
}
