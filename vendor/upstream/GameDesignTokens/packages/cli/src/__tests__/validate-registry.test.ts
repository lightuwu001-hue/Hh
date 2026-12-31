import { describe, expect, it } from 'vitest';
import { runCli } from '../index.js';

describe('gdt validate --registry', () => {
  it('validates the built-in tokens, recipes and compounds with no issues', async () => {
    const out: string[] = [];
    const code = await runCli(['validate', '--registry', '--json'], { stdout: (m) => out.push(m) });
    const { valid, report } = JSON.parse(out.join('\n'));
    expect(code).toBe(0);
    expect(valid).toBe(true);
    expect(report.issues).toEqual([]);
  });
});
