/**
 * @gdt/studio — Antigravity CLI (`agy`), which runs Gemini
 * Owns: its arguments, the message it reads on stdin, and reading its event stream.
 * Must not know: what the work is, how the process is started or stopped.
 */

/** The work needs files only. Deny rules win over whatever the user's own settings allow, for this run alone. */
const DENIED_TOOLS = ['command(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)'];

/** @param canWrite the current folder is a prepared one that the AI edits; otherwise it only reads there */
function buildAgyArgs({ canWrite }) {
  const settings = {
    allowNonWorkspaceAccess: false,
    toolPermission: 'request-review',
    permissions: { allow: [], deny: canWrite ? DENIED_TOOLS : [...DENIED_TOOLS, 'write_file(*)'] },
  };
  return [
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--mode',
    'accept-edits',
    '--settings',
    JSON.stringify(settings),
  ];
}

/** @param imageNames pictures in the current folder, in the order the prompt lists them */
function buildAgyInput(promptText, imageNames = []) {
  const pictures = imageNames.length > 0 ? `The attached images are files in the current folder; open every one: ${imageNames.map((n) => `@${n}`).join(' ')}\n\n` : '';
  return `${JSON.stringify({ event: 'user', message: { content: pictures + promptText } })}\n`;
}

/** Collects one run from its lines: `text` is the answer so far, `ended` tells whether the
 * final event came, `error` why the run did not succeed */
function createAgyReader() {
  const run = { text: '', error: '', ended: false };
  /** @returns what happened: 'start' | 'text' | 'write' | 'read' | 'end', or null */
  const readLine = (line) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return null;
    }
    if (event?.event === 'init') return 'start';
    if (event?.event === 'step_update') {
      const step = event.step_update ?? {};
      if (step.step_type === 'tool') return /write|replace|edit/i.test(step.tool_name ?? '') ? 'write' : 'read';
      if (step.step_type !== 'agent_response' || typeof step.text_delta !== 'string') return null;
      run.text += step.text_delta;
      return 'text';
    }
    if (event?.event !== 'result') return null;
    run.ended = true;
    const { status, response, error } = event.result ?? {};
    if (typeof response === 'string' && response.trim()) run.text = response;
    if (status !== 'SUCCESS') run.error = error || `Gemini가 작업을 끝내지 못했습니다 (${status ?? '상태 없음'}).`;
    return 'end';
  };
  return { run, readLine };
}

module.exports = { buildAgyArgs, buildAgyInput, createAgyReader };
