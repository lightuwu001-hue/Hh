import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { synthesizeConceptDrafts } from '@gdt/core';
import { runCli } from '../index.js';
import { handleMcpRequest } from '../../../mcp/src/server.js';

const EMBER = { $type: 'color', $value: { l: 0.5, c: 0.1, h: 30 } };
const BRIGHT = { l: 0.9, c: 0.1, h: 30 };
let cwd: string;
const projectFile = () => join(cwd, 'gdt.project.json');
const readProject = () => JSON.parse(readFileSync(projectFile(), 'utf8'));
const screenText = () => readFileSync(join(cwd, 'screens/title-screen.html'), 'utf8');

async function gdt(...args: string[]) {
  const lines: string[] = [];
  await runCli(args, { cwd, stdout: (m) => lines.push(m), stderr: (m) => lines.push(m) });
  return lines.join('\n');
}

function callTool(name: string, args: Record<string, unknown>) {
  const reply = handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, cwd);
  expect(reply?.error).toBeUndefined();
  return JSON.parse((reply!.result as { content: Array<{ text: string }> }).content[0]!.text);
}

beforeEach(async () => {
  cwd = mkdtempSync(join(tmpdir(), 'gdt-screen-tokens-'));
  await gdt('scaffold', '--screens', 'title-screen');
  await gdt('screen', 'title-screen');
  const path = join(cwd, 'screens/title-screen.html');
  writeFileSync(path, screenText().replace(/(<style id="gdt-screen-css">)/, '$1\n.x { color: var(--gdt-fx-alias); }'));
  const tokenOverrides = { 'fx.ember': EMBER, 'fx.alias': { $type: 'color', $value: '{fx.ember}' } };
  writeFileSync(projectFile(), JSON.stringify({ ...readProject(), tokenOverrides }));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe('tokens only this project defines', () => {
  it('stay when the CLI or MCP resets them, and both say so', async () => {
    expect(JSON.parse(await gdt('set-token', '--reset', 'fx.ember', '--json'))).toMatchObject({ kept: true });
    expect(callTool('set_token_override', { tokenPath: 'fx.ember', reset: true })).toMatchObject({ kept: true, valid: true });
    expect(readProject().tokenOverrides['fx.ember']).toEqual(EMBER);
    await gdt('set-token', 'opacity.disabled', '0.3');
    expect(callTool('set_token_override', { tokenPath: 'opacity.disabled', reset: true })).not.toHaveProperty('kept');
    expect(readProject().tokenOverrides).not.toHaveProperty(['opacity.disabled']);
  });

  it('stay tokens when the CLI or MCP sets a bare value', async () => {
    await gdt('set-token', 'fx.ember', JSON.stringify(BRIGHT));
    expect(readProject().tokenOverrides['fx.ember']).toEqual({ ...EMBER, $value: BRIGHT });
    callTool('set_token_override', { tokenPath: 'fx.ember', value: EMBER.$value });
    expect(readProject().tokenOverrides['fx.ember']).toEqual(EMBER);
    expect(screenText()).toMatch(/--gdt-fx-ember:/);
  });

  it('survive a new look from MCP while a finished screen uses them', () => {
    const { pillars } = synthesizeConceptDrafts({ prompt: '낚시', references: [], pinnedDrafts: [], round: 1 })[0]!;
    callTool('materialize_draft_tokens', { pillars, tokenOverrides: { 'fx.ember': BRIGHT }, writeBundle: false });
    expect(readProject().tokenOverrides).toEqual({
      'fx.ember': { ...EMBER, $value: BRIGHT },
      'fx.alias': { $type: 'color', $value: '{fx.ember}' },
    });
    expect(screenText()).toMatch(/--gdt-fx-alias:/);
  });
});
