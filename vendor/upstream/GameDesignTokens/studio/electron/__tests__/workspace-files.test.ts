import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const files = require('../workspace-files.cjs') as Record<string, (...args: any[]) => any>;

let dir: string;
let bundle: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gdt-files-test-'));
  bundle = {
    readScreens: vi.fn(() => ({ screens: { shop: { id: 'shop' } }, versions: { shop: 'v1' }, problems: [] })),
    saveScreen: vi.fn(() => ({ path: 'screens/shop.html', version: 'v2' })),
    refreshScreens: vi.fn(() => ({ updated: [], converted: [], problems: [] })),
  };
  files.setMockupsLoader!(() => bundle);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('workspace files', () => {
  it('reads screens with their versions and the rest as JSON', () => {
    mkdirSync(join(dir, 'gdt-workspace/compounds'), { recursive: true });
    writeFileSync(join(dir, 'gdt-workspace/compounds/card.json'), '{"id":"card"}');
    writeFileSync(join(dir, 'gdt-workspace/compounds/half.json'), '{"id":');
    expect(files.readWorkspaceContent!(dir)).toEqual({
      overlay: { compounds: { card: { id: 'card' } }, screens: { shop: { id: 'shop' } }, recipes: {} },
      screenVersions: { shop: 'v1' },
      screenProblems: [],
    });
  });

  it('still answers, with a problem, when screens cannot be read at all', () => {
    files.setMockupsLoader!(() => {
      throw new Error('no bundle');
    });
    expect(files.readWorkspaceContent!(dir)).toMatchObject({
      overlay: { screens: {} },
      screenProblems: [{ message: 'no bundle', severity: 'error' }],
    });
  });

  it('passes the base version on only when the client named one', () => {
    const save = (extra: object) => files.saveArtifact!(dir, { kind: 'screens', id: 'shop', spec: { name: '상점' }, ...extra });
    expect(save({ baseVersion: null })).toEqual({ version: 'v2' });
    save({});
    expect(bundle.saveScreen!.mock.calls.map((call) => call.slice(1))).toEqual([
      [{ id: 'shop', name: '상점' }, { baseVersion: null }],
      [{ id: 'shop', name: '상점' }, {}],
    ]);
    expect(files.saveArtifact!(dir, { kind: 'recipes', id: 'ui.press', spec: { id: 'ui.press' } })).toEqual({});
    expect(JSON.parse(readFileSync(join(dir, 'gdt-workspace/recipes/ui.press.json'), 'utf8'))).toEqual({ id: 'ui.press' });
  });

  it.each([
    [{ kind: '../screens', id: 'a', spec: {} }],
    [{ kind: 'screens', id: '../a', spec: {} }],
    [{ kind: 'recipes', id: 'a..b', spec: {} }],
    [{ kind: 'recipes', id: '', spec: {} }],
    [{ kind: 'recipes', id: 'a' }],
  ])('refuses %j', (artifact) => {
    expect(() => files.saveArtifact!(dir, artifact)).toThrow();
    expect(existsSync(join(dir, 'gdt-workspace'))).toBe(false);
  });

  it('answers a conflict with 409 and the place of the kept version', () => {
    const conflict = Object.assign(new Error('changed'), { code: 'screen-conflict', savedTo: 'gdt-workspace/screen-conflicts/a.html' });
    expect(files.toSaveErrorReply!(conflict)).toEqual({
      status: 409,
      body: { ok: false, code: 'screen-conflict', savedTo: 'gdt-workspace/screen-conflicts/a.html', error: 'changed' },
    });
    expect(files.toSaveErrorReply!(new Error('x')).status).toBe(400);
  });

  it('refreshes only a real project, and reports a failure until a refresh works again', () => {
    files.refreshWorkspaceScreens!(dir);
    expect(bundle.refreshScreens).not.toHaveBeenCalled();
    writeFileSync(join(dir, 'gdt.project.json'), '{}');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    bundle.refreshScreens!.mockImplementationOnce(() => {
      throw new Error('locked');
    });
    expect(files.refreshWorkspaceScreens!(dir).error).toContain('locked');
    expect(files.readWorkspaceContent!(dir).screenProblems[0].message).toContain('locked');
    expect(files.refreshWorkspaceScreens!(dir)).toEqual({ problems: [] });
    expect(files.readWorkspaceContent!(dir).screenProblems).toEqual([]);
  });
});
