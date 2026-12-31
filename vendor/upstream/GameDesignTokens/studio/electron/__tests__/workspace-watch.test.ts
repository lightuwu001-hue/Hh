import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { watchWorkspace } = require('../workspace-watch.cjs') as {
  watchWorkspace: (
    dir: string,
    options: { readSignature: (dir: string) => string; onChange: (file: string) => void }
  ) => { close: () => void; runOwnWrite: <T>(write: () => T) => T };
};

let dir: string;
let onChange: ReturnType<typeof vi.fn>;
let watching: ReturnType<typeof watchWorkspace>;

/** Everything but the token block, as the real signature does */
function readSignature(root: string): string {
  const folder = join(root, 'screens');
  if (!existsSync(folder)) return '';
  return readdirSync(folder)
    .map((name) => name + readFileSync(join(folder, name), 'utf8').replace(/\[tokens.*?\]/, ''))
    .join('\n');
}
const writeScreen = (text: string) => writeFileSync(join(dir, 'screens/shop.html'), text);
const settle = () => new Promise((done) => setTimeout(done, 300));

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gdt-watch-test-'));
  onChange = vi.fn();
  watching = watchWorkspace(dir, { readSignature, onChange });
  await settle();
  onChange.mockClear();
});
afterEach(() => {
  watching.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('workspace watch', () => {
  it('follows a screens folder that is created, removed and created again', async () => {
    for (const text of ['one', 'two']) {
      mkdirSync(join(dir, 'screens'));
      await settle();
      onChange.mockClear();
      writeScreen(text);
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('screens'), 3000);
      onChange.mockClear();
      writeScreen(`${text} edited`);
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('screens'), 3000);
      rmSync(join(dir, 'screens'), { recursive: true });
      await settle();
    }
  });

  it('stays silent for token blocks and own saves, but not for an outside edit just before one', async () => {
    mkdirSync(join(dir, 'screens'));
    writeScreen('[tokens a] body');
    await settle();
    onChange.mockClear();
    writeScreen('[tokens b] body');
    await settle();
    watching.runOwnWrite(() => writeScreen('[tokens b] own'));
    await settle();
    expect(onChange).not.toHaveBeenCalled();

    writeScreen('[tokens b] outside');
    watching.runOwnWrite(() => writeScreen('[tokens b] own again'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('reports project files and ignores kept versions', async () => {
    mkdirSync(join(dir, 'gdt-workspace/screen-conflicts'), { recursive: true });
    writeFileSync(join(dir, 'gdt-workspace/screen-conflicts/shop.html'), 'x');
    await settle();
    expect(onChange).not.toHaveBeenCalled();
    writeFileSync(join(dir, 'gdt.project.json'), '{}');
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('gdt.project.json'), 3000);
  });
});
