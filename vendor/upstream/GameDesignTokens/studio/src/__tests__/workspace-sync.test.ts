import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeNewScreenProblems, getScreenBaseVersion, saveCustomScreenArtifact } from '../workspace-sync.js';

const screen = { id: 'shop', name: '상점' };

/** Stands in for the host: accepts a save only when it names the current version */
function fakeHost(initial: string | null) {
  const host = { version: initial, bases: [] as unknown[] };
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const { baseVersion } = JSON.parse(init.body).customArtifact;
    host.bases.push(baseVersion);
    await new Promise((done) => setTimeout(done, 5));
    if (baseVersion !== host.version) {
      return Response.json({ ok: false, code: 'screen-conflict', savedTo: 'kept.html', error: 'changed' }, { status: 409 });
    }
    host.version = `v${host.bases.length}`;
    return Response.json({ ok: true, version: host.version });
  });
  return host;
}

afterEach(() => vi.unstubAllGlobals());

describe('screen saves', () => {
  it('builds each save on the version the previous one returned, even while that is on its way', async () => {
    const host = fakeHost(null);
    const state = { localMode: true, screenVersions: {} as Record<string, string> };
    const first = saveCustomScreenArtifact(state, screen, getScreenBaseVersion(state, 'shop'));
    const second = saveCustomScreenArtifact(state, screen, getScreenBaseVersion(state, 'shop'));
    expect([await first, await second]).toEqual([{ ok: true, version: 'v1' }, { ok: true, version: 'v2' }]);
    await saveCustomScreenArtifact(state, screen, getScreenBaseVersion(state, 'shop'));
    expect(host.bases).toEqual([null, 'v1', 'v2']);
    expect(state.screenVersions.shop).toBe('v3');
  });

  it('conflicts when the file changed after the edit started, although the studio has reloaded since', async () => {
    const host = fakeHost('old');
    const state = { localMode: true, screenVersions: { shop: 'old' } as Record<string, string> };
    const base = getScreenBaseVersion(state, 'shop');
    host.version = 'outside';
    state.screenVersions = { shop: 'outside' };
    expect(await saveCustomScreenArtifact(state, screen, base)).toMatchObject({ ok: false, conflict: true, savedTo: 'kept.html' });
    expect(state.screenVersions.shop).toBe('outside');
    expect(await getScreenBaseVersion(state, 'shop')).toBe('outside');
  });

  it('names a problem once, and again when it comes back', () => {
    const problem = { file: 'screens/shop.html', message: '깨짐' };
    expect(describeNewScreenProblems([problem])).toContain('screens/shop.html: 깨짐');
    expect(describeNewScreenProblems([problem])).toBeNull();
    expect(describeNewScreenProblems([])).toBeNull();
    expect(describeNewScreenProblems([problem])).not.toBeNull();
  });
});
