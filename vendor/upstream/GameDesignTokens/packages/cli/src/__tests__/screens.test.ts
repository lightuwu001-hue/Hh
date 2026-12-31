import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readScreens } from '@gdt/workspace';
import { runCli } from '../index.js';
import { handleMcpRequest } from '../../../mcp/src/server.js';

let cwd: string;
const screenFile = () => join(cwd, 'screens/title-screen.html');

async function gdt(...args: string[]) {
  const lines: string[] = [];
  const errors: string[] = [];
  const code = await runCli(args, { cwd, stdout: (m) => lines.push(m), stderr: (m) => errors.push(m) });
  return { code, out: lines.join('\n'), err: errors.join('\n') };
}

function callTool(name: string, args: Record<string, unknown> = {}) {
  const reply = handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, cwd);
  expect(reply?.error).toBeUndefined();
  return JSON.parse((reply!.result as { content: Array<{ text: string }> }).content[0]!.text);
}

beforeEach(async () => {
  cwd = mkdtempSync(join(tmpdir(), 'gdt-screens-'));
  await gdt('scaffold', '--screens', 'title-screen');
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe('screens/<id>.html as the only place a mockup is edited', () => {
  it('starts the file of a planned screen once and then checks it', async () => {
    const first = await gdt('screen', 'title-screen', '--json');
    expect(JSON.parse(first.out)).toMatchObject({ path: screenFile(), created: true });
    const before = readFileSync(screenFile(), 'utf8');

    const second = JSON.parse((await gdt('screen', 'title-screen', '--json')).out);
    expect(second.created).toBe(false);
    expect(second.report.issues).toBeInstanceOf(Array);
    expect(readFileSync(screenFile(), 'utf8')).toBe(before);
  });

  it('refuses a screen nobody planned', async () => {
    await expect(gdt('screen', 'unknown-screen')).rejects.toThrow('unknown-screen');
    expect(existsSync(join(cwd, 'screens/unknown-screen.html'))).toBe(false);
  });

  it('brings screen files up to date when the CLI or MCP changes a token', async () => {
    await gdt('screen', 'title-screen');
    const start = readFileSync(screenFile(), 'utf8');
    const spec = readScreens(cwd).screens['title-screen'];

    await gdt('set-token', 'color.accent.primary', '{"l":0.78,"c":0.16,"h":64}');
    const afterCli = readFileSync(screenFile(), 'utf8');
    expect(afterCli).not.toBe(start);

    callTool('set_token_override', { tokenPath: 'color.accent.primary', value: { l: 0.8, c: 0.1, h: 200 } });
    expect(readFileSync(screenFile(), 'utf8')).not.toBe(afterCli);
    expect(readScreens(cwd).screens['title-screen']).toEqual(spec);
  });

  it('reports an unreadable screen file as an error in both validators', async () => {
    await gdt('screen', 'title-screen');
    const broken = readFileSync(screenFile(), 'utf8').replace('id="gdt-screen">', 'id="gdt-screen">oops');
    writeFileSync(screenFile(), broken);
    const cli = await gdt('validate', '--json');
    expect(cli.code).toBe(1);
    expect(JSON.parse(cli.out).issues).toContainEqual(
      expect.objectContaining({ severity: 'error', path: expect.stringContaining('title-screen.html') })
    );
    expect(callTool('validate_project').valid).toBe(false);
    expect((await gdt('screen', 'title-screen')).code).toBe(1);
  });

  it('adds the used assets and their guide to the handoff of the CLI and MCP', async () => {
    await gdt('screen', 'title-screen');
    const spec = readScreens(cwd).screens['title-screen']!;
    mkdirSync(join(cwd, 'gdt-workspace/assets'), { recursive: true });
    writeFileSync(join(cwd, 'gdt-workspace/assets/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    const item = { kind: 'icon', displayName: '', purpose: '', bytes: 1, source: '', license: 'CC0', tags: [] };
    writeFileSync(
      join(cwd, 'gdt-workspace/assets.json'),
      JSON.stringify({ version: '1.0', items: [{ ...item, id: 'icon', file: 'icon.svg' }, { ...item, id: 'gone', file: 'gone.svg' }] })
    );
    const saved = callTool('upsert_custom_artifact', {
      kind: 'screen',
      spec: { ...spec, customHtml: `${spec.customHtml}<img src="asset://icon"><img src="asset://gone">` },
    });
    expect(saved).toMatchObject({ saved: true, savedTo: screenFile() });

    for (const write of [() => gdt('handoff'), () => handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_handoff_context', arguments: { writeBundle: true } } }, cwd)]) {
      rmSync(join(cwd, 'design-handoff'), { recursive: true, force: true });
      await write();
      const guide = readFileSync(join(cwd, 'design-handoff/guide/assets.md'), 'utf8');
      expect(guide).toContain('파일 없음');
      expect(existsSync(join(cwd, 'design-handoff/guide/assets/icon.svg'))).toBe(false);
    }
    await gdt('handoff', '--copy-assets');
    expect(existsSync(join(cwd, 'design-handoff/guide/assets/icon.svg'))).toBe(true);
  }, 20_000);
});
