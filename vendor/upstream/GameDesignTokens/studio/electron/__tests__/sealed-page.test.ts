import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { leakScript, openListeners } = require('./webrtc-leak.cjs') as {
  leakScript: (ports: object, waitMs: number) => string;
  openListeners: () => Promise<{ heard: Set<string>; ports: object; close: () => void }>;
};

/** Before headless-browser.cjs is loaded, which takes spawn as it is then */
const processes = require('node:child_process') as { spawn: (path: string, args: string[], options: object) => unknown };
const { spawn } = processes;
let isOpen = false;
processes.spawn = (path, args, options) =>
  spawn(path, isOpen ? args.filter((arg) => !/^--(webrtc-ip-handling-policy|host-resolver-rules)=/.test(arg)) : args, options);

type Capture = { captureScreen: ((options: object) => Promise<object>) & { isSealed?: boolean }; close: () => Promise<void> };
const { createHeadlessCapture } = require('../headless-capture.cjs') as { createHeadlessCapture: () => Capture | null };
const { renderSounds } = require('../sound-page.cjs') as {
  renderSounds: (options: object) => Promise<{ problems: string[]; consoleText: string; hostError?: string }>;
};

const capture = createHeadlessCapture();
afterAll(async () => {
  processes.spawn = spawn;
  await capture?.close();
}, 60000);

describe.skipIf(!capture)('WebRTC in the page of sounds.js', () => {
  const run = async (waitMs: number) => {
    const listeners = await openListeners();
    try {
      const { problems, consoleText, hostError } = await renderSounds({ script: leakScript(listeners.ports, waitMs), capture: capture!.captureScreen });
      // The attack ran to its end, so silence is not that of a script that broke
      expect([problems, consoleText, hostError]).toEqual([[], 'leaked\n', undefined]);
      return [...listeners.heard];
    } finally {
      listeners.close();
    }
  };

  it('carries data out of a browser without the switches, and nothing out of ours', async () => {
    const leaks = ['udp SECRETTOPUFRAG', 'udp SECRETNESTEDUFRAG'];
    // Elsewhere the system may look such names up without asking the network this way
    if (process.platform === 'win32') leaks.push('mdns SECRETTOPCANDIDATE', 'mdns SECRETNESTEDCANDIDATE');
    // A busy machine needs longer. The wait that let everything out is the one in which silence means something
    let waitMs = 4000;
    isOpen = true;
    let open = await run(waitMs);
    while (waitMs < 30000 && !leaks.every((leak) => open.includes(leak))) {
      waitMs *= 2;
      open = await run(waitMs);
    }
    await capture!.close();
    isOpen = false;
    expect(open).toEqual(expect.arrayContaining(leaks));

    expect(capture!.captureScreen.isSealed).toBe(true);
    expect(await run(waitMs)).toEqual([]);
  }, 240000);
});
