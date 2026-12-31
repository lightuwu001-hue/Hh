/**
 * @gdt/studio — Real input for a page in an Electron window
 * Electron's own sendInputEvent does not get past the outer page of an offscreen window, so the events go to the
 * frame over the DevTools protocol.
 *
 * Owns: the debugger connection to the window, and finding the frame in it.
 * Must not know: what is done on the page, or how an event is written (protocol-input.cjs).
 */
const { describeInput } = require('./protocol-input.cjs');

/**
 * For a window whose document holds one frame, at its top left corner and already loaded.
 * @returns {Promise<{ send(event): Promise<void>, close(): void }>} `send` ends when the frame has handled the event
 */
async function openElectronInput(contents) {
  const { debugger: connection } = contents;
  // Stays undefined, which means the window's own page, when the frame shares its process
  let sessionId;
  const onMessage = (_event, method, params) => {
    if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') sessionId = params.sessionId;
  };
  const close = () => {
    connection.removeListener('message', onMessage);
    if (connection.isAttached()) connection.detach();
  };
  connection.attach('1.3');
  try {
    connection.on('message', onMessage);
    await connection.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    // A window that is not shown never has the focus, and a page without it gets no focus styles
    await connection.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
  } catch (err) {
    close();
    throw err;
  }
  return {
    async send(event) {
      for (const [method, params] of describeInput(event)) await connection.sendCommand(method, params, sessionId);
    },
    close,
  };
}

module.exports = { openElectronInput };
