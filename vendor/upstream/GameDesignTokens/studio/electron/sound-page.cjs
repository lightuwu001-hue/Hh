/**
 * @gdt/studio — The page that runs sounds.js
 * The script is the model's, so it runs in the sandboxed capture page without a network, and only samples come out.
 *
 * Owns: what sounds.js can call, checking what it hands over, writing those samples as a WAV file.
 * Must not know: what the sounds are for, where they are stored, or how they are judged.
 */
const { MAX_TEXT_LENGTH } = require('./asset-files.cjs');

const TIME_LIMIT_MS = 60000;
/** Long data crosses to and from the page in pieces: the browser takes no message over 100 MB */
const PIECE_BYTES = 12 * 1024 * 1024;
/** A script can log without end */
const MAX_CONSOLE_CHARS = 1000000;
/** So can it hand over sounds that are refused */
const MAX_PROBLEMS = 30;
const MAX_PROBLEM_CHARS = 500;

/** Nothing here can reach anything outside the page, so the script may use every way of computing the page has */
const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; worker-src blob: data:; base-uri 'none'; form-action 'none'";

const DESK = `window[Symbol.for('gdt-sounds')]`;

/** Runs inside the page */
function openDesk(maxConsoleChars, maxTextLength, maxProblems, maxProblemChars) {
  const sounds = [];
  const problems = [];
  let problemsLeftOut = 0;
  const recordings = new Map();
  const asked = [];
  let consoleText = '';
  let consoleLeftOut = 0;
  let hasRun = false;
  let done = false;
  let wake = () => {};

  const show = (value) => {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return String(value);
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...values) => {
      const line = `${values.map(show).join(' ')}\n`;
      if (consoleText.length + line.length <= maxConsoleChars) consoleText += line;
      else consoleLeftOut += line.length;
    };
  }

  const lineOf = (err) => /sounds\.js:(\d+)/.exec(err?.stack ?? '')?.[1];
  const addProblem = (text) => {
    if (problems.length >= maxProblems) problemsLeftOut += 1;
    else problems.push(text.length > maxProblemChars ? `${text.slice(0, maxProblemChars)}...` : text);
  };
  const failed = (what, line) => addProblem(`${what}${line ? ` (line ${line})` : ''}`);
  addEventListener('error', (event) => failed(event.message, event.error && !(event.error instanceof SyntaxError) ? lineOf(event.error) : event.lineno));
  addEventListener('unhandledrejection', (event) => failed(`Not caught: ${event.reason}`, lineOf(event.reason)));

  const readSamples = (given) => {
    if (given instanceof AudioBuffer) {
      return { sampleRate: given.sampleRate, channels: Array.from({ length: given.numberOfChannels }, (_, i) => given.getChannelData(i).slice()) };
    }
    if (!given || !Array.isArray(given.channels) || !given.channels.every((channel) => channel instanceof Float32Array)) {
      throw new Error(`takes an AudioBuffer or {sampleRate, channels: [Float32Array, ...]}, not ${Object.prototype.toString.call(given)}`);
    }
    const [first] = given.channels;
    if (given.channels.some((channel) => channel.length !== first.length)) throw new Error('has channels of different lengths');
    // Throws, with the browser's own reason, for a length, rate or number of channels that no browser plays
    new AudioBuffer({ length: first?.length ?? 0, numberOfChannels: given.channels.length, sampleRate: given.sampleRate });
    return { sampleRate: given.sampleRate, channels: given.channels.map((channel) => channel.slice()) };
  };

  window.sound = (name, description, given) => {
    const refuse = (why) => addProblem(`sound(${show(name).slice(0, 100)}) ${why}`);
    for (const [what, text] of [['name', name], ['description', description]]) {
      if (typeof text !== 'string' || !text.trim()) return refuse(`needs a ${what}`);
      if (text.length > maxTextLength) return refuse(`has a ${what} longer than ${maxTextLength} characters`);
    }
    if (sounds.some((other) => other.name === name)) return refuse('was handed over before under the same name');
    let samples;
    try {
      samples = readSamples(given);
    } catch (err) {
      return refuse(err.message);
    }
    if (!Number.isInteger(samples.sampleRate)) return refuse('has a sample rate that is not a whole number');
    const notFinite = samples.channels.reduce((sum, channel) => sum + channel.reduce((n, x) => n + !Number.isFinite(x), 0), 0);
    if (notFinite > 0) return refuse(`has ${notFinite} samples that are not finite numbers`);
    if (samples.channels.every((channel) => channel.every((x) => x === 0))) return refuse('is empty: every sample is 0');
    sounds.push({ name, description, ...samples });
  };

  window.recording = (given) =>
    new Promise((give, refuse) => {
      const id = String(given);
      const waiting = { give, refuse };
      if (recordings.has(id)) return void recordings.get(id).waiting.push(waiting);
      recordings.set(id, { pieces: [], waiting: [waiting] });
      asked.push(id);
      wake();
    });

  const end = () => {
    done = true;
    wake();
  };

  return {
    run(source) {
      const script = document.createElement('script');
      // On the line of the call, so that line numbers are those of the file
      script.textContent = `window[Symbol.for('gdt-sounds')].start(async () => {${source}\n});\n//# sourceURL=sounds.js`;
      document.head.append(script);
      // It did not even parse; the error event has said why
      if (!hasRun) end();
    },
    start(work) {
      hasRun = true;
      work().catch((err) => failed(String(err), lineOf(err))).then(end);
    },
    /** What the script needs next, or that it has ended */
    async next() {
      if (!done && asked.length === 0) await new Promise((next) => (wake = next));
      if (asked.length > 0) return { recording: asked.shift() };
      return {
        sounds: sounds.map(({ name, description, sampleRate, channels }) => ({ name, description, sampleRate, channelCount: channels.length, length: channels[0].length })),
        problems,
        problemsLeftOut,
        consoleText,
        consoleLeftOut,
      };
    },
    addPiece(id, base64) {
      recordings.get(id).pieces.push(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
    },
    async give(id, problem) {
      const { pieces, waiting } = recordings.get(id);
      recordings.delete(id);
      const bytes = await new Blob(pieces).arrayBuffer();
      for (const { give, refuse } of waiting) problem ? refuse(new Error(problem)) : give(bytes.slice(0));
    },
    read(index, channel, from, to) {
      const { buffer } = sounds[index].channels[channel];
      const bytes = new Uint8Array(buffer, from, to - from);
      let text = '';
      for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768));
      return btoa(text);
    },
  };
}

const PAGE = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}"><script>${DESK} = (${openDesk})(${[MAX_CONSOLE_CHARS, MAX_TEXT_LENGTH, MAX_PROBLEMS, MAX_PROBLEM_CHARS]});</script>`;

/** The samples as they are: 32-bit float, so nothing is rounded or cut off */
function encodeWav({ sampleRate, channels }) {
  const count = channels.length;
  const { length } = channels[0];
  const dataBytes = length * count * 4;
  const wav = Buffer.alloc(58 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(50 + dataBytes, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(18, 16);
  wav.writeUInt16LE(3, 20);
  wav.writeUInt16LE(count, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * count * 4, 28);
  wav.writeUInt16LE(count * 4, 32);
  wav.writeUInt16LE(32, 34);
  wav.write('fact', 38);
  wav.writeUInt32LE(4, 42);
  wav.writeUInt32LE(length, 46);
  wav.write('data', 50);
  wav.writeUInt32LE(dataBytes, 54);
  const samples = new Float32Array(length * count);
  channels.forEach((channel, c) => {
    for (let i = 0; i < length; i += 1) samples[i * count + c] = channel[i];
  });
  wav.set(new Uint8Array(samples.buffer), 58);
  return wav;
}

/** Hands bytes to a function of the page in pieces */
async function sendBytes(evaluate, bytes, call) {
  for (let at = 0; at < bytes.length; at += PIECE_BYTES) {
    await evaluate(call(JSON.stringify(bytes.subarray(at, at + PIECE_BYTES).toString('base64'))));
  }
}

async function readChannel(evaluate, sound, channel, length) {
  const bytes = new Uint8Array(length * 4);
  for (let at = 0; at < bytes.length; at += PIECE_BYTES) {
    const to = Math.min(bytes.length, at + PIECE_BYTES);
    bytes.set(Buffer.from(await evaluate(`${DESK}.read(${sound}, ${channel}, ${at}, ${to})`), 'base64'), at);
  }
  return new Float32Array(bytes.buffer);
}

/**
 * @param script what sounds.js holds
 * @param capture createScreenCapture's function
 * @param readRecording (id) => { bytes: Buffer } or { problem: string }, which the script gets as an error
 * @returns {Promise<{ sounds: { name, description, wav: Buffer, durationMs }[], problems: string[], consoleText: string, hostError?: string }>}
 * problems: what the author of the script has to change; hostError: why this computer could not run it at all
 */
async function renderSounds({ script, capture, readRecording, timeLimitMs = TIME_LIMIT_MS }) {
  const nothing = { sounds: [], problems: [], consoleText: '' };
  let hasStarted = false;
  const use = async (evaluate) => {
    await evaluate(`Boolean(${DESK})`);
    hasStarted = true;
    await evaluate(`${DESK}.run(${JSON.stringify(script)})`);
    for (;;) {
      const step = await evaluate(`${DESK}.next()`);
      if (!('recording' in step)) {
        const sounds = [];
        for (const [index, { name, description, sampleRate, channelCount, length }] of step.sounds.entries()) {
          const channels = [];
          for (let c = 0; c < channelCount; c += 1) channels.push(await readChannel(evaluate, index, c, length));
          sounds.push({ name, description, wav: encodeWav({ sampleRate, channels }), durationMs: (length / sampleRate) * 1000 });
        }
        const more = step.consoleLeftOut > 0 ? `(${step.consoleLeftOut} more characters)\n` : '';
        const problems = step.problemsLeftOut > 0 ? [...step.problems, `(${step.problemsLeftOut} more problems)`] : step.problems;
        return { sounds, problems, consoleText: step.consoleText + more };
      }
      const id = JSON.stringify(step.recording);
      const { bytes, problem = null } = readRecording(step.recording);
      if (bytes) await sendBytes(evaluate, bytes, (piece) => `${DESK}.addPiece(${id}, ${piece})`);
      await evaluate(`${DESK}.give(${id}, ${JSON.stringify(problem)})`);
    }
  };
  const run = await capture({ documentHtml: PAGE, use, timeLimitMs });
  if (run.ok) return run.value;
  if (run.timedOut) return { ...nothing, problems: [`sounds.js did not end within ${timeLimitMs / 1000} seconds.`] };
  // Such as a script that left the page or used up its memory
  if (hasStarted) return { ...nothing, problems: [`The page of sounds.js was gone before the script ended: ${run.error}`] };
  return { ...nothing, hostError: run.error };
}

module.exports = { PAGE_CSP, TIME_LIMIT_MS, encodeWav, renderSounds, sendBytes };
