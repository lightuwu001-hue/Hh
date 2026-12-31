/**
 * @gdt/renderer-web — Soft Tactile WebAudio Procedural Micro-Synth Engine
 * Separates non-tonal tactile micro-interactions, airy directional sweeps, warm tonal chimes,
 * and low-mid blunt alerts with pink-weighted noise, anti-harshness EQ, and soft limiting.
 */

import type { AudioRulesSpec, SoundEventSpec, SoundSynthesisMode, SynthPatchSpec } from '@gdt/schema';

// Web Audio lowpass/highpass Q is expressed in dB; -3.01 dB equals Butterworth (Q ≈ 0.707, zero resonant peak).
const BUTTERWORTH_Q_DB = -3.01;
// Calibrates UI cues into a comfortable commercial game mix range (~ -14 to -20 dBFS).
const UI_HEADROOM_SCALE = 0.46;

function resolveSynthesisMode(event: SoundEventSpec): SoundSynthesisMode {
  if (event.synthesisMode) return event.synthesisMode;
  const id = event.id;
  if (id === 'ui.modalOpen' || id === 'ui.modalClose' || id === 'flow.shutter') return 'sweep';
  if (id === 'ui.reject' || id === 'ui.alertCritical') return 'alert';
  if (
    id === 'ui.confirmMajor' ||
    id === 'ui.toast' ||
    id === 'ui.stepComplete' ||
    id === 'ui.milestone' ||
    id === 'ui.holdCharge'
  ) {
    return 'tonal';
  }
  return 'tactile';
}

export class ProceduralSynthEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private muted = false;
  private masterVolume = 0.85;
  private lastTriggerByEvent = new Map<string, number>();
  private comboStepByEvent = new Map<string, { step: number; lastAt: number }>();
  private pinkNoiseBuffer: AudioBuffer | null = null;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMasterVolume(vol01: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol01));
  }

  private ensureContext(): { ctx: AudioContext; destination: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    if (!this.ctx) {
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.masterBus && this.ctx) {
      // Gentle ear-fatigue dip around 2.75 kHz (human speech/harshness sensitivity band)
      const presenceDip = this.ctx.createBiquadFilter();
      presenceDip.type = 'peaking';
      presenceDip.frequency.value = 2750;
      presenceDip.Q.value = 1.05;
      presenceDip.gain.value = -5.5;

      // Smooth high-shelf safety roll-off above 4.8 kHz
      const highRoll = this.ctx.createBiquadFilter();
      highRoll.type = 'lowpass';
      highRoll.frequency.value = 4800;
      highRoll.Q.value = BUTTERWORTH_Q_DB;

      // Soft dynamics limiter prevents clipping on rapid clicks or layered chimes
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 16;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.08;

      presenceDip.connect(highRoll);
      highRoll.connect(limiter);
      limiter.connect(this.ctx.destination);
      this.masterBus = presenceDip;
    }

    if (!this.pinkNoiseBuffer && this.ctx) {
      // Paul Kellet's pink-noise approximation: warm, organic foley spectrum (paper/wood/air) without digital hiss
      const length = Math.floor(this.ctx.sampleRate * 0.35);
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let seed = 0x12345678;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let peak = 0.001;

      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = (seed / 4294967296) * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
        data[i] = sample;
        const abs = Math.abs(sample);
        if (abs > peak) peak = abs;
      }
      const norm = 0.9 / peak;
      for (let i = 0; i < length; i++) {
        data[i] *= norm;
      }
      this.pinkNoiseBuffer = buf;
    }

    return { ctx: this.ctx, destination: this.masterBus! };
  }

  /** Plays a SoundEventSpec through the active material SynthPatchSpec */
  public playEvent(
    event: SoundEventSpec,
    patch: SynthPatchSpec,
    rules: AudioRulesSpec,
    options?: { comboOverride?: number; bypassThrottle?: boolean }
  ): void {
    if (this.muted || this.masterVolume <= 0.001) return;
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, destination } = audio;

    const nowMs = performance.now();
    if (!options?.bypassThrottle) {
      const prevAt = this.lastTriggerByEvent.get(event.id) ?? -Infinity;
      if (nowMs - prevAt < event.minIntervalMs) return;
    }
    this.lastTriggerByEvent.set(event.id, nowMs);

    // Track escalating combo pitch steps (resets after 1.6s idle)
    let escStep = options?.comboOverride ?? 0;
    if (options?.comboOverride === undefined && event.escalationSemitones > 0) {
      const prevCombo = this.comboStepByEvent.get(event.id);
      if (prevCombo && nowMs - prevCombo.lastAt < 1600) {
        escStep = Math.min(event.maxEscalationSteps, prevCombo.step + 1);
      } else {
        escStep = 0;
      }
      this.comboStepByEvent.set(event.id, { step: escStep, lastAt: nowMs });
    }
    const escalationRatio = Math.pow(2, (escStep * event.escalationSemitones) / 12);

    const mode = resolveSynthesisMode(event);
    const channelGain = rules.channels[event.channel]?.defaultGain ?? 0.82;
    const masterGainVal =
      this.masterVolume *
      (rules.channels.master?.defaultGain ?? 0.9) *
      channelGain *
      event.gain *
      patch.adsr.masterGain *
      UI_HEADROOM_SCALE;

    // Deterministic-ish micro pitch jitter to prevent robotic repetition
    const jitterRand = ((Math.sin(nowMs * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const jitterRatio = 1 + (jitterRand * 2 - 1) * event.pitchJitter;

    // Per-mode warm lowpass ceiling so UI sounds stay round and pleasant
    const modeCutoffCap =
      mode === 'tactile'
        ? 1750
        : mode === 'alert'
          ? 1150
          : mode === 'sweep'
            ? 1900
            : 2350;

    const tailFilter = ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.value = Math.max(420, Math.min(modeCutoffCap, patch.tail.lowpassCutoffHz));
    tailFilter.Q.value = BUTTERWORTH_Q_DB;

    const outBus = ctx.createGain();
    outBus.gain.value = Math.max(0.001, Math.min(0.85, masterGainVal));
    tailFilter.connect(outBus);
    outBus.connect(destination);

    // Subtle spatial micro-delay ONLY for tonal confirmations and air sweeps (never on frequent clicks!)
    if (
      (mode === 'tonal' || mode === 'sweep') &&
      patch.tail.delayMs > 6 &&
      patch.tail.delayFeedbackGain > 0.02
    ) {
      const delay = ctx.createDelay(0.4);
      delay.delayTime.value = Math.min(0.18, patch.tail.delayMs / 1000);
      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 1400;
      wetFilter.Q.value = BUTTERWORTH_Q_DB;
      const fb = ctx.createGain();
      fb.gain.value = Math.min(0.24, patch.tail.delayFeedbackGain);
      const wet = ctx.createGain();
      wet.gain.value = Math.min(0.22, patch.tail.delayFeedbackGain * 0.75);

      tailFilter.connect(delay);
      delay.connect(wetFilter);
      wetFilter.connect(fb);
      fb.connect(delay);
      wetFilter.connect(wet);
      wet.connect(outBus);
    }

    // Airy directional whoosh layer for modal open/close and screen transitions
    if (mode === 'sweep' && this.pinkNoiseBuffer) {
      const firstMult = event.notes[0]?.freqMultiplier ?? 1;
      const lastMult = event.notes[event.notes.length - 1]?.freqMultiplier ?? firstMult;
      const isRising = lastMult >= firstMult;
      this.playSweepNoise(ctx, tailFilter, ctx.currentTime, isRising, patch.tail.lowpassCutoffHz);
    }

    for (const step of event.notes) {
      const startTime = ctx.currentTime + step.offsetMs / 1000;
      const durScale = step.durationScale ?? 1.0;
      const velocity = step.velocity ?? 1.0;

      if (mode === 'tactile') {
        this.playTactileStep(ctx, tailFilter, patch, step, startTime, durScale, velocity, escalationRatio, jitterRatio);
      } else if (mode === 'alert') {
        this.playAlertStep(ctx, tailFilter, patch, step, startTime, durScale, velocity, jitterRatio);
      } else if (mode === 'sweep') {
        this.playSweepCushionStep(ctx, tailFilter, patch, step, startTime, durScale, velocity, jitterRatio);
      } else {
        this.playTonalStep(ctx, tailFilter, patch, step, startTime, durScale, velocity, escalationRatio, jitterRatio);
      }
    }
  }

  /** Mode 1: Short, non-tonal physical tap/pop (hover, click, cancel, toggle, tab, slider) */
  private playTactileStep(
    ctx: AudioContext,
    dest: AudioNode,
    patch: SynthPatchSpec,
    step: SoundEventSpec['notes'][number],
    startTime: number,
    durScale: number,
    velocity: number,
    escalationRatio: number,
    jitterRatio: number
  ): void {
    // Keep tactile body firmly in the warm physical low-mid pocket (< 440 Hz)
    const clampedBase = Math.max(180, Math.min(410, patch.body.baseHz));
    const targetHz = Math.max(120, Math.min(440, clampedBase * step.freqMultiplier * escalationRatio * jitterRatio));
    const dropStartHz = Math.min(720, targetHz * Math.max(1.42, patch.body.pitchStartMultiplier));
    const dropEndHz = Math.max(85, targetHz * 0.72);
    const sweepSec = Math.max(0.012, Math.min(0.032, (patch.body.pitchSweepMs / 1000) * Math.max(0.65, durScale)));

    const attackSec = 0.0022;
    const decaySec = Math.max(0.018, Math.min(0.068, 0.056 * durScale));
    const totalSec = attackSec + decaySec;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.92, startTime + attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + totalSec);
    env.connect(dest);

    const osc = ctx.createOscillator();
    // Square/sawtooth softened to triangle for retro/tech tactile clicks; sine for organic/console clicks
    osc.type =
      patch.body.waveform === 'square' || patch.body.waveform === 'sawtooth'
        ? 'triangle'
        : patch.body.waveform;
    osc.frequency.setValueAtTime(dropStartHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(targetHz, startTime + sweepSec * 0.55);
    osc.frequency.exponentialRampToValueAtTime(dropEndHz, startTime + totalSec);

    osc.connect(env);
    osc.start(startTime);
    osc.stop(startTime + totalSec + 0.012);

    // Soft pink-noise tactile contact layer (rounded 1.5ms onset prevents digital spike!)
    if (patch.transient.enabled && this.pinkNoiseBuffer) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.pinkNoiseBuffer;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      const bpHz = Math.max(850, Math.min(1850, patch.transient.cutoffHz * jitterRatio));
      nFilter.frequency.setValueAtTime(bpHz, startTime);
      nFilter.Q.setValueAtTime(Math.max(0.9, Math.min(1.6, patch.transient.q)), startTime);

      const nEnv = ctx.createGain();
      const tDur = Math.max(0.009, Math.min(0.022, (patch.transient.durationMs / 1000) * Math.max(0.7, durScale)));
      const accent = step.accentTransient ? 1.18 : 0.78;
      const peakGain = Math.min(0.42, patch.transient.gain * velocity * accent);

      nEnv.gain.setValueAtTime(0.0001, startTime);
      nEnv.gain.linearRampToValueAtTime(peakGain, startTime + 0.0016);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + tDur);

      noiseSrc.connect(nFilter);
      nFilter.connect(nEnv);
      nEnv.connect(dest);
      noiseSrc.start(startTime);
      noiseSrc.stop(startTime + tDur + 0.008);
    }
  }

  /** Mode 2: Airy directional noise sweep for modal open/close & screen transitions */
  private playSweepNoise(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    isRising: boolean,
    patchCutoffHz: number
  ): void {
    if (!this.pinkNoiseBuffer) return;
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const highHz = Math.max(1050, Math.min(1650, patchCutoffHz * 0.78));
    const lowHz = 460;
    filter.frequency.setValueAtTime(isRising ? lowHz : highHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(isRising ? highHz : lowHz, startTime + 0.11);
    filter.Q.setValueAtTime(1.15, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.28, startTime + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.135);

    noiseSrc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    noiseSrc.start(startTime);
    noiseSrc.stop(startTime + 0.15);
  }

  /** Gentle low-mid sine arrival cushion paired with sweep motion */
  private playSweepCushionStep(
    ctx: AudioContext,
    dest: AudioNode,
    patch: SynthPatchSpec,
    step: SoundEventSpec['notes'][number],
    startTime: number,
    durScale: number,
    velocity: number,
    jitterRatio: number
  ): void {
    const clampedBase = Math.max(200, Math.min(400, patch.body.baseHz));
    const targetHz = Math.max(150, Math.min(540, clampedBase * step.freqMultiplier * jitterRatio));
    const attackSec = 0.011;
    const decaySec = Math.max(0.055, Math.min(0.14, 0.095 * durScale));
    const totalSec = attackSec + decaySec;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.72, startTime + attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + totalSec);
    env.connect(dest);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(targetHz * 0.94, startTime);
    osc.frequency.exponentialRampToValueAtTime(targetHz, startTime + 0.028);
    osc.connect(env);
    osc.start(startTime);
    osc.stop(startTime + totalSec + 0.015);
  }

  /** Mode 3: Warm, rounded tonal chime (confirm, toast, step complete, milestone, hold charge) */
  private playTonalStep(
    ctx: AudioContext,
    dest: AudioNode,
    patch: SynthPatchSpec,
    step: SoundEventSpec['notes'][number],
    startTime: number,
    durScale: number,
    velocity: number,
    escalationRatio: number,
    jitterRatio: number
  ): void {
    const clampedBase = Math.max(220, Math.min(440, patch.body.baseHz));
    const targetHz = Math.max(180, Math.min(780, clampedBase * step.freqMultiplier * escalationRatio * jitterRatio));
    // Soft bloom attack eliminates sharp electronic beep onset
    const attackSec = Math.max(0.009, Math.min(0.020, (patch.adsr.attackMs / 1000) * 1.9));
    const decaySec = Math.max(0.055, Math.min(0.18, (patch.adsr.decayMs / 1000) * durScale));
    const releaseSec = Math.max(0.075, Math.min(0.32, (patch.adsr.releaseMs / 1000) * durScale));
    const totalSec = attackSec + decaySec + releaseSec;

    const noteEnv = ctx.createGain();
    noteEnv.gain.setValueAtTime(0.0001, startTime);
    noteEnv.gain.linearRampToValueAtTime(velocity * 0.88, startTime + attackSec);
    noteEnv.gain.exponentialRampToValueAtTime(
      Math.max(0.002, velocity * Math.max(0.08, Math.min(0.28, patch.adsr.sustainLevel))),
      startTime + attackSec + decaySec
    );
    noteEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + totalSec);
    noteEnv.connect(dest);

    // Primary warm body: sine for organic/glass/console, lowpass-filtered triangle/square for tech/retro
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = patch.body.waveform === 'sawtooth' ? 'triangle' : patch.body.waveform;
    const pitchLift = Math.min(1.06, Math.max(1.0, 1 + (patch.body.pitchStartMultiplier - 1) * 0.14));
    bodyOsc.frequency.setValueAtTime(targetHz * pitchLift, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(targetHz, startTime + 0.022);

    // Subtle, short-lived FM only for material color (glass/ceramic/wood), never metallic screech
    const safeFmIndex = Math.min(0.16, patch.body.fmIndex);
    if (patch.body.fmRatio > 0 && safeFmIndex > 0.01) {
      const modOsc = ctx.createOscillator();
      modOsc.type = 'sine';
      modOsc.frequency.setValueAtTime(targetHz * patch.body.fmRatio, startTime);

      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(targetHz * safeFmIndex, startTime);
      modGain.gain.exponentialRampToValueAtTime(0.5, startTime + Math.min(0.045, totalSec * 0.35));

      modOsc.connect(modGain);
      modGain.connect(bodyOsc.frequency);
      modOsc.start(startTime);
      modOsc.stop(startTime + Math.min(0.06, totalSec) + 0.01);
    }

    bodyOsc.connect(noteEnv);
    bodyOsc.start(startTime);
    bodyOsc.stop(startTime + totalSec + 0.02);

    // Gentle 2x harmonic shimmer that fades much faster than the fundamental so the tail stays pure
    const safeOvertone = Math.min(0.13, patch.body.overtoneGain);
    if (safeOvertone > 0.02 && patch.body.overtoneRatio > 0 && targetHz * patch.body.overtoneRatio <= 1850) {
      const overOsc = ctx.createOscillator();
      overOsc.type = 'sine';
      overOsc.frequency.setValueAtTime(targetHz * patch.body.overtoneRatio, startTime);

      const overEnv = ctx.createGain();
      overEnv.gain.setValueAtTime(0.0001, startTime);
      overEnv.gain.linearRampToValueAtTime(velocity * safeOvertone, startTime + attackSec * 1.1);
      overEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + totalSec * 0.48);

      overOsc.connect(overEnv);
      overEnv.connect(dest);
      overOsc.start(startTime);
      overOsc.stop(startTime + totalSec * 0.52 + 0.01);
    }
  }

  /** Mode 4: Blunt, calm low-mid rejection / warning pulse (zero piercing buzzer) */
  private playAlertStep(
    ctx: AudioContext,
    dest: AudioNode,
    patch: SynthPatchSpec,
    step: SoundEventSpec['notes'][number],
    startTime: number,
    durScale: number,
    velocity: number,
    jitterRatio: number
  ): void {
    const clampedBase = Math.max(190, Math.min(340, patch.body.baseHz));
    const targetHz = Math.max(115, Math.min(290, clampedBase * step.freqMultiplier * jitterRatio));
    const attackSec = 0.005;
    const decaySec = Math.max(0.048, Math.min(0.13, 0.088 * durScale));
    const totalSec = attackSec + decaySec;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.9, startTime + attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + totalSec);
    env.connect(dest);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(targetHz * 1.08, startTime);
    osc.frequency.exponentialRampToValueAtTime(targetHz * 0.90, startTime + totalSec);
    osc.connect(env);
    osc.start(startTime);
    osc.stop(startTime + totalSec + 0.015);

    if (step.accentTransient && this.pinkNoiseBuffer) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.pinkNoiseBuffer;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(780, startTime);
      nFilter.Q.setValueAtTime(1.2, startTime);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, startTime);
      nEnv.gain.linearRampToValueAtTime(0.22 * velocity, startTime + 0.002);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.016);

      noiseSrc.connect(nFilter);
      nFilter.connect(nEnv);
      nEnv.connect(dest);
      noiseSrc.start(startTime);
      noiseSrc.stop(startTime + 0.022);
    }
  }
}
