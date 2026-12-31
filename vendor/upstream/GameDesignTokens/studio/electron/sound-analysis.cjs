/**
 * @gdt/studio — What a sound file looks like and measures
 * For an author that cannot hear: a picture (waveform and spectrogram) and plain numbers, read from the file itself.
 *
 * Owns: the measurements, the picture, how both are put into words.
 * Must not know: who made the file, and whether a number is good or bad.
 */
const { PAGE_CSP, sendBytes } = require('./sound-page.cjs');

const TIME_LIMIT_MS = 60000;
/** Below this a sample counts as silence in the measurements */
const SILENCE_DB = -60;
/** The picture shows levels from here up to 0 dB, the same in every picture so that they can be compared */
const PICTURE_FLOOR_DB = -100;
const BAND_EDGES_HZ = [125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const TOOLS = `window[Symbol.for('gdt-analysis')]`;

/** Runs inside the page, and in Node for its numbers. Everything it uses is inside it, because it is sent as text */
function createAnalysis(silenceDb, floorDb, bandEdges) {
  const toDb = (amplitude) => (amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity);
  const powerOfTwo = (n) => 2 ** Math.round(Math.log2(n));

  /** The transform, in place, for one length that is a power of two */
  function createTransform(n) {
    const cos = Float64Array.from({ length: n / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / n));
    const sin = Float64Array.from({ length: n / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / n));
    return (re, im) => {
      for (let i = 1, j = 0; i < n; i += 1) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i >= j) continue;
        const x = re[i];
        const y = im[i];
        re[i] = re[j];
        im[i] = im[j];
        re[j] = x;
        im[j] = y;
      }
      for (let half = 1, step = n / 2; half < n; half *= 2, step /= 2) {
        for (let start = 0; start < n; start += 2 * half) {
          for (let k = 0; k < half; k += 1) {
            const i = start + k;
            const j = i + half;
            const c = cos[k * step];
            const s = sin[k * step];
            const x = re[j] * c - im[j] * s;
            const y = re[j] * s + im[j] * c;
            re[j] = re[i] - x;
            im[j] = im[i] - y;
            re[i] += x;
            im[i] += y;
          }
        }
      }
    };
  }

  /** Power per frequency around a sample, where 1 is a full-scale sine; channels are averaged */
  function createSpectrum(windowSize, size) {
    const hann = Float64Array.from({ length: windowSize }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / windowSize));
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    const transform = createTransform(size);
    return (channels, center) => {
      const power = new Float64Array(size / 2 + 1);
      for (const channel of channels) {
        re.fill(0);
        im.fill(0);
        const start = Math.round(center - windowSize / 2);
        for (let i = 0; i < windowSize; i += 1) re[i] = (channel[start + i] ?? 0) * hann[i];
        transform(re, im);
        for (let k = 0; k < power.length; k += 1) power[k] += (re[k] ** 2 + im[k] ** 2) / (windowSize / 4) ** 2 / channels.length;
      }
      return power;
    };
  }

  /** ITU-R BS.1770 momentary loudness: K-weighted, over the loudest 400 ms. A shorter sound is followed by silence */
  function measureLoudness(channels, rate) {
    // The weighting filter is not defined where its shelf lies near or above half the rate
    if (rate < 8000) return null;
    const shelf = () => {
      const k = Math.tan((Math.PI * 1681.974450955533) / rate);
      const q = 0.7071752369554196;
      const high = 10 ** (3.999843853973347 / 20);
      const band = high ** 0.4996667741545416;
      const a0 = 1 + k / q + k * k;
      return [(high + (band * k) / q + k * k) / a0, (2 * (k * k - high)) / a0, (high - (band * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
    };
    const highPass = () => {
      const k = Math.tan((Math.PI * 38.13547087602444) / rate);
      const q = 0.5003270373238773;
      const a0 = 1 + k / q + k * k;
      return [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
    };
    const filter = ([b0, b1, b2, a1, a2]) => {
      let z1 = 0;
      let z2 = 0;
      return (x) => {
        const y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        // In silence these fade into numbers so small that the processor takes many times as long over them
        if (Math.abs(z1) < 1e-30) z1 = 0;
        if (Math.abs(z2) < 1e-30) z2 = 0;
        return y;
      };
    };
    const step = Math.round(rate / 100);
    const energy = new Float64Array(Math.ceil(channels[0].length / step));
    for (const channel of channels) {
      const first = filter(shelf());
      const second = filter(highPass());
      for (let i = 0; i < channel.length; i += 1) energy[Math.floor(i / step)] += second(first(channel[i])) ** 2;
    }
    let sum = 0;
    let loudest = 0;
    for (let i = 0; i < energy.length; i += 1) {
      sum += energy[i] - (i >= 40 ? energy[i - 40] : 0);
      loudest = Math.max(loudest, sum);
    }
    return loudest > 0 ? -0.691 + 10 * Math.log10(loudest / (40 * step)) : null;
  }

  function measureFrequencies(channels, rate) {
    const size = 4096;
    const spectrum = createSpectrum(size, size);
    const total = new Float64Array(size / 2 + 1);
    for (let center = 0; center < channels[0].length + size / 2; center += size / 2) {
      spectrum(channels, center).forEach((power, k) => (total[k] += power));
    }
    const all = total.reduce((sum, power) => sum + power, 0);
    const hz = (k) => (k * rate) / size;
    const below = (share) => {
      let sum = 0;
      return hz(total.findIndex((power) => (sum += power) >= share * all));
    };
    const top = total.indexOf(Math.max(...total));
    // The peak lies between two bins; a parabola through the levels around it finds it
    const [left, middle, right] = [top - 1, top, top + 1].map((k) => Math.log(total[k] || Number.MIN_VALUE));
    const inside = top > 0 && top < total.length - 1;
    const edges = [0, ...bandEdges.filter((edge) => edge < rate / 2), rate / 2];
    return {
      strongestHz: hz(top + (inside ? (left - right) / (2 * (left - 2 * middle + right)) : 0)),
      halfBelowHz: below(0.5),
      mostBelowHz: below(0.95),
      bands: edges.slice(1).map((to, i) => {
        const isLast = i === edges.length - 2;
        const share = total.reduce((sum, power, k) => sum + (hz(k) >= edges[i] && (isLast || hz(k) < to) ? power : 0), 0) / all;
        return { fromHz: edges[i], toHz: to, share };
      }),
    };
  }

  function measure(channels, rate) {
    const { length } = channels[0];
    const ms = (samples) => (samples / rate) * 1000;
    const quiet = 10 ** (silenceDb / 20);
    let peak = 0;
    let peakAt = 0;
    let squares = 0;
    let atFullScale = 0;
    let first = length;
    let last = -1;
    for (const channel of channels) {
      for (let i = 0; i < length; i += 1) {
        const size = Math.abs(channel[i]);
        if (size > peak) [peak, peakAt] = [size, i];
        if (size >= 1) atFullScale += 1;
        if (size > quiet) {
          if (i < first) first = i;
          if (i > last) last = i;
        }
        squares += size * size;
      }
    }
    return {
      durationMs: ms(length),
      sampleRate: rate,
      channelCount: channels.length,
      peakDb: toDb(peak),
      peakAtMs: ms(peakAt),
      rmsDb: toDb(Math.sqrt(squares / length / channels.length)),
      loudness: measureLoudness(channels, rate),
      atFullScale,
      silenceBeforeMs: ms(first),
      silenceAfterMs: ms(length - 1 - last),
      firstSamples: channels.map((channel) => channel[0]),
      lastSamples: channels.map((channel) => channel[length - 1]),
      averages: channels.map((channel) => channel.reduce((sum, x) => sum + x, 0) / length),
      ...(peak > 0 ? measureFrequencies(channels, rate) : {}),
    };
  }

  /** Dark to light, so that a stronger level is always the lighter one */
  function heat(level) {
    const stops = [[8, 8, 20], [60, 20, 110], [180, 45, 105], [245, 130, 50], [255, 245, 190]];
    const at = Math.min(0.9999, Math.max(0, level)) * (stops.length - 1);
    const i = Math.floor(at);
    return stops[i].map((from, c) => Math.round(from + (stops[i + 1][c] - from) * (at - i)));
  }

  /** @returns a PNG as base64 */
  function draw(channels, rate) {
    const box = { left: 64, width: 880, wave: 110, gap: 14, spectrum: 300, top: 24, bottom: 34 };
    const spectrumTop = box.top + channels.length * (box.wave + box.gap);
    const canvas = document.createElement('canvas');
    canvas.width = box.left + box.width + 70;
    canvas.height = spectrumTop + box.spectrum + box.bottom;
    const g = canvas.getContext('2d');
    const text = (words, x, y, align = 'left') => {
      g.fillStyle = '#d8dbe2';
      g.textAlign = align;
      g.fillText(words, x, y);
    };
    g.fillStyle = '#15171c';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.font = '11px sans-serif';
    const { length } = channels[0];

    channels.forEach((channel, c) => {
      const top = box.top + c * (box.wave + box.gap);
      const y = (value) => top + ((1 - Math.max(-1, Math.min(1, value))) / 2) * box.wave;
      g.fillStyle = '#0b0c10';
      g.fillRect(box.left, top, box.width, box.wave);
      for (const value of [1, 0, -1]) {
        g.fillStyle = '#3a3e49';
        g.fillRect(box.left, Math.round(y(value)), box.width, 1);
        text(String(value), box.left - 6, y(value) + 4, 'right');
      }
      g.fillStyle = '#7fc8f8';
      for (let x = 0; x < box.width; x += 1) {
        const from = Math.floor((x * length) / box.width);
        const to = Math.max(from + 1, Math.floor(((x + 1) * length) / box.width));
        let low = Infinity;
        let high = -Infinity;
        for (let i = from; i < to; i += 1) {
          low = Math.min(low, channel[i]);
          high = Math.max(high, channel[i]);
        }
        g.fillRect(box.left + x, y(high), 1, Math.max(1, y(low) - y(high)));
      }
    });
    text(`amplitude${channels.length > 1 ? ', one row per channel' : ''}`, box.left, 15);

    const windowSize = powerOfTwo(rate * 0.021);
    // Where a column is longer than a window, as many windows as cover it, half over each other
    const windows = Math.max(1, Math.ceil(length / box.width / (windowSize / 2)));
    // Padded for a smoother picture, which minutes of sound leave no time for
    const size = windowSize * (windows > 8 ? 1 : 4);
    const spectrum = createSpectrum(windowSize, size);
    const lowest = 20;
    const octaves = Math.log2(rate / 2 / lowest);
    const pixels = g.createImageData(box.width, box.spectrum);
    for (let x = 0; x < box.width; x += 1) {
      const power = spectrum(channels, ((x + 0.5 / windows) * length) / box.width);
      for (let w = 1; w < windows; w += 1) {
        spectrum(channels, ((x + (w + 0.5) / windows) * length) / box.width).forEach((level, k) => {
          if (level > power[k]) power[k] = level;
        });
      }
      for (let y = 0; y < box.spectrum; y += 1) {
        const bin = (lowest * 2 ** (octaves * (1 - (y + 0.5) / box.spectrum)) * size) / rate;
        const k = Math.min(power.length - 2, Math.floor(bin));
        const db = 10 * Math.log10(power[k] + (power[k + 1] - power[k]) * (bin - k) + 1e-20);
        pixels.data.set([...heat(1 - db / floorDb), 255], (y * box.width + x) * 4);
      }
    }
    g.putImageData(pixels, box.left, spectrumTop);
    for (const hz of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter((f) => f < rate / 2)) {
      const y = spectrumTop + box.spectrum * (1 - Math.log2(hz / lowest) / octaves);
      g.fillStyle = 'rgba(255,255,255,.18)';
      g.fillRect(box.left, Math.round(y), box.width, 1);
      text(hz < 1000 ? `${hz} Hz` : `${hz / 1000} kHz`, box.left - 6, y + 4, 'right');
    }
    for (let y = 0; y < box.spectrum; y += 1) {
      g.fillStyle = `rgb(${heat(1 - y / box.spectrum)})`;
      g.fillRect(box.left + box.width + 10, spectrumTop + y, 10, 1);
    }
    text('0 dB', box.left + box.width + 24, spectrumTop + 9);
    text(`${floorDb} dB`, box.left + box.width + 24, spectrumTop + box.spectrum);
    const totalMs = (length / rate) * 1000;
    const digits = totalMs < 50 ? 1 : 0;
    for (let i = 0; i <= 8; i += 1) {
      const x = box.left + (box.width * i) / 8;
      g.fillStyle = '#8b90a0';
      g.fillRect(Math.round(x), spectrumTop + box.spectrum, 1, 5);
      text(`${((totalMs * i) / 8).toFixed(digits)}${i === 8 ? ' ms' : ''}`, x, spectrumTop + box.spectrum + 18, 'center');
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }

  /** The rate a WAV file names; other formats do not say it to a page, which then reads them at 48 kHz */
  function findRate(bytes) {
    const view = new DataView(bytes);
    const word = (at) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
    if (bytes.byteLength < 12 || word(0) !== 'RIFF' || word(8) !== 'WAVE') return 48000;
    for (let at = 12; at + 16 <= bytes.byteLength; at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) % 2)) {
      if (word(at) === 'fmt ') return view.getUint32(at + 12, true);
    }
    return 48000;
  }

  let pieces = [];
  return {
    measure,
    addPiece(base64) {
      pieces.push(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
    },
    async analyse() {
      const bytes = await new Blob(pieces).arrayBuffer();
      pieces = [];
      try {
        const buffer = await new OfflineAudioContext(1, 1, findRate(bytes)).decodeAudioData(bytes);
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
        return { measured: measure(channels, buffer.sampleRate), picture: draw(channels, buffer.sampleRate) };
      } catch (err) {
        return { problem: String(err) };
      }
    },
  };
}

const ARGUMENTS = [SILENCE_DB, PICTURE_FLOOR_DB, BAND_EDGES_HZ];
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}"><script>${TOOLS} = (${createAnalysis})(...${JSON.stringify(ARGUMENTS)});</script>`;

/**
 * Each file has a page of its own, so that one the browser fails on takes no other with it.
 * @param file Buffer of an audio file
 * @param capture createScreenCapture's function
 * @returns {Promise<{ measured, png: Buffer } | { problem: string } | { hostError: string }>}
 * problem: what is wrong with this file; hostError: why this computer could not look at any
 */
async function analyseAudio(file, { capture, timeLimitMs = TIME_LIMIT_MS }) {
  let hasStarted = false;
  const run = await capture({
    documentHtml: PAGE,
    timeLimitMs,
    use: async (evaluate) => {
      await evaluate(`Boolean(${TOOLS})`);
      hasStarted = true;
      await sendBytes(evaluate, file, (piece) => `${TOOLS}.addPiece(${piece})`);
      return evaluate(`${TOOLS}.analyse()`);
    },
  });
  if (run.ok) {
    const { problem, measured, picture } = run.value;
    return problem ? { problem: `the browser could not decode it: ${problem}` } : { measured, png: Buffer.from(picture, 'base64') };
  }
  if (!hasStarted) return { hostError: run.error };
  return { problem: run.timedOut ? `looking at it took over ${timeLimitMs / 1000} seconds` : `the browser failed on it: ${run.error}` };
}

const round = (value, digits = 0) => (Number.isFinite(value) ? String(Number(value.toFixed(digits))) : 'none');
const list = (values) => values.map((value) => round(value, 4)).join(' / ');

const PICTURE_NOTE = `Each picture shows the amplitude over time, and below it the level per frequency (log scale) over the same time, where 0 dB is a full-scale sine. In a long sound each column shows the strongest level within its time.`;

/** The numbers as lines of text */
function describeMeasurements(m) {
  return [
    `${round(m.durationMs, 1)} ms, ${m.sampleRate} Hz, ${m.channelCount} channel${m.channelCount > 1 ? 's' : ''}`,
    `peak ${round(m.peakDb, 1)} dBFS at ${round(m.peakAtMs, 1)} ms, RMS ${round(m.rmsDb, 1)} dBFS, loudest 400 ms ${m.loudness === null ? 'not measured' : `${round(m.loudness, 1)} LUFS`}`,
    `samples at or over full scale: ${m.atFullScale}`,
    `below ${SILENCE_DB} dBFS: the first ${round(m.silenceBeforeMs, 1)} ms and the last ${round(m.silenceAfterMs, 1)} ms`,
    `first sample ${list(m.firstSamples)}, last sample ${list(m.lastSamples)}, average ${list(m.averages)}`,
    m.bands && `strongest frequency ${round(m.strongestHz)} Hz; half of the energy lies below ${round(m.halfBelowHz)} Hz, 95% below ${round(m.mostBelowHz)} Hz`,
    m.bands && `energy by frequency: ${m.bands.map((b) => `${round(b.fromHz)}-${round(b.toHz)} Hz ${round(b.share * 100, 1)}%`).join(', ')}`,
  ].filter(Boolean);
}

module.exports = {
  PICTURE_NOTE,
  analyseAudio,
  describeMeasurements,
  /** The same numbers without a page */
  measureSamples: (channels, rate) => createAnalysis(...ARGUMENTS).measure(channels, rate),
};
