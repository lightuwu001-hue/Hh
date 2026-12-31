import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioContext } from '../../../app/context.js';
import { getKnownAssetIds } from '../known-assets.js';
import { buildAssetPayload, followWorkspaceFolder, refreshMockupAssets } from '../mockup-assets.js';

const answer = (items: unknown[]) =>
  new Response(JSON.stringify({ ok: true, maxBytes: 1, items, usage: {}, unreadable: [] }), { status: 200 });

const context = { state: { localMode: true, workspaceDir: 'A' }, showToast: vi.fn(), render: vi.fn() } as unknown as StudioContext;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null });
  vi.stubGlobal('window', { location: { origin: 'http://127.0.0.1:1' } });
});
afterEach(() => vi.unstubAllGlobals());

describe('assets known to the mockups', () => {
  it('offers an item with missing fields to the AI instead of failing', async () => {
    fetchMock.mockResolvedValue(answer([{ id: 'a', kind: 'image', file: 'a.png', url: '/x', missing: false }]));
    await refreshMockupAssets(context);
    expect(buildAssetPayload()?.prompt).toContain('asset://a');
  });

  it('reads the list again only after the workspace folder changed', async () => {
    fetchMock.mockImplementation(async () => answer([{ id: 'b', kind: 'image', file: 'b.png', missing: false }]));
    followWorkspaceFolder(context);
    expect(fetchMock).not.toHaveBeenCalled();
    context.state.workspaceDir = 'B';
    followWorkspaceFolder(context);
    await vi.waitFor(() => expect([...getKnownAssetIds()!]).toEqual(['b']));
    followWorkspaceFolder(context);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores the answer of an older request', async () => {
    let answerOld!: (res: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((done) => (answerOld = done)));
    const old = refreshMockupAssets(context);
    fetchMock.mockResolvedValueOnce(answer([{ id: 'new', kind: 'image', file: 'n.png', missing: false }]));
    await refreshMockupAssets(context);
    answerOld(answer([{ id: 'old', kind: 'image', file: 'o.png', missing: false }]));
    await old;
    expect([...getKnownAssetIds()!]).toEqual(['new']);
  });
});
