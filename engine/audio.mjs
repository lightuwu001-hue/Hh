/* ============================================================================
 * audio.mjs — มิกเซอร์เสียงสังเคราะห์แบบบริสุทธิ์ (ไม่มี WebAudio จนกว่าจะ attach)
 * ให้ PCM Float32Array ที่กำหนดได้ซ้ำ → ใช้ทดสอบ/ออฟไลน์ได้ และต่อ AudioContext ได้
 * ==========================================================================*/
'use strict';
import { mulberry32, clamp } from './core.mjs';

export const SFX = {
  hit: { freq: 180, dur: 0.16, type: 'noise', gain: 0.55 },
  sword: { freq: 720, dur: 0.12, type: 'triangle', gain: 0.35 },
  skill: { freq: 420, dur: 0.34, type: 'sine', gain: 0.42 },
  pickup: { freq: 880, dur: 0.18, type: 'sine', gain: 0.30 },
  step: { freq: 110, dur: 0.08, type: 'noise', gain: 0.22 },
  drone: { freq: 62, dur: 1.20, type: 'saw', gain: 0.16 },
};

export class AudioBus {
  constructor(opts = {}) {
    this.sampleRate = opts.sampleRate || 22050;
    this.master = opts.master === undefined ? 0.7 : opts.master;
    this.voices = []; this.nextId = 1; this.time = 0;
    this.rnd = mulberry32(opts.seed === undefined ? 4242 : opts.seed);
    this.played = 0;
  }
  play(name, opts = {}) {
    const p = { ...(typeof name === 'string' ? (SFX[name] || {}) : name), ...opts };
    const v = { id: this.nextId++, freq: 220, dur: 0.2, type: 'sine', gain: 0.4,
      attack: 0.008, release: 0.10, t: 0, ...p };
    this.voices.push(v); this.played++; return v;
  }
  osc(v, t) {
    const ph = t * v.freq;
    switch (v.type) {
      case 'square': return (ph % 1) < 0.5 ? 1 : -1;
      case 'saw': return 2 * (ph % 1) - 1;
      case 'triangle': return 1 - 4 * Math.abs((ph % 1) - 0.5);
      case 'noise': return this.rnd() * 2 - 1;
      default: return Math.sin(ph * Math.PI * 2);
    }
  }
  env(v, t) {
    const a = Math.min(1, t / Math.max(1e-4, v.attack));
    const r = Math.min(1, Math.max(0, (v.dur - t) / Math.max(1e-4, v.release)));
    return a * r;
  }
  /** เรนเดอร์ PCM ช่วงเวลาหนึ่ง (mono) และปลด voice ที่หมดอายุ */
  render(seconds = 0.1) {
    const n = Math.max(1, Math.round(seconds * this.sampleRate));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (const v of this.voices) {
        const t = v.t + i / this.sampleRate;
        if (t <= v.dur) s += this.osc(v, t) * this.env(v, t) * v.gain;
      }
      out[i] = clamp(s * this.master, -1, 1);
    }
    this.time += seconds;
    for (const v of this.voices) v.t += seconds;
    this.voices = this.voices.filter((v) => v.t < v.dur);
    return out;
  }
  rms(buf) { let s = 0; for (const x of buf) s += x * x; return Math.sqrt(s / Math.max(1, buf.length)); }
  stop() { const n = this.voices.length; this.voices.length = 0; return n; }
}

/** อะแดปเตอร์ออกจริง: รับ AudioContext ของเบราว์เซอร์เมื่อมี (ทางเลือก) */
export class WebAudioOutput {
  constructor(bus, ctx) { this.bus = bus; this.ctx = ctx; }
  play(name, opts) {
    const bus = this.bus, v = bus.play(name, opts);
    if (!this.ctx || !this.ctx.createOscillator) return v;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = v.type === 'noise' ? 'square' : (v.type === 'saw' ? 'sawtooth' : v.type);
    o.frequency.value = v.freq;
    g.gain.value = v.gain * bus.master;
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + v.dur);
    return v;
  }
}
