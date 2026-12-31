/**
 * @gdt/schema — 3-Layer Procedural Synth Audio & Tiered Event Schemas
 * Synthesizes rich genre-spanning sound cues (tactical digital, glass chime, metallic clang,
 * craft paper stamp, arcane sweep) with zero external audio sample dependencies.
 */

export type SynthWaveform = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type AudioChannelId = 'master' | 'ui' | 'sfx' | 'music' | 'voice';
export type IntensityTier = 1 | 2 | 3 | 4 | 5;
export type SoundSynthesisMode = 'tactile' | 'tonal' | 'sweep' | 'alert';
export type SoundMaterialId =
  | 'soft-tactile'
  | 'wood-paper'
  | 'glass-ceramic'
  | 'muted-tech'
  | 'warm-retro';

/** 3-Layer Procedural Micro-Synth Voice Patch */
export interface SynthPatchSpec {
  id: string;
  name: string;
  description: string;
  /** Layer 1: Click, impact, hammer, or paper/card friction noise transient */
  transient: {
    enabled: boolean;
    filterType: 'bandpass' | 'highpass' | 'lowpass';
    cutoffHz: number;
    q: number;
    gain: number;
    durationMs: number;
  };
  /** Layer 2: Pitched tonal/FM body + pitch envelope + harmonic partial */
  body: {
    waveform: SynthWaveform;
    baseHz: number;
    /** 2-Operator FM modulation ratio (e.g., 1.414 for metallic clang, 2.0 for warm bell, 0 = off) */
    fmRatio: number;
    fmIndex: number;
    /** Initial pitch multiplier sweeping to 1.0 over pitchSweepMs */
    pitchStartMultiplier: number;
    pitchSweepMs: number;
    /** Optional secondary harmonic overtone */
    overtoneRatio: number;
    overtoneGain: number;
  };
  /** Layer 3: Resonant tail & spatial micro-delay */
  tail: {
    lowpassCutoffHz: number;
    resonanceQ: number;
    delayMs: number;
    delayFeedbackGain: number;
  };
  /** Master amplitude envelope for each note */
  adsr: {
    attackMs: number;
    decayMs: number;
    sustainLevel: number;
    releaseMs: number;
    masterGain: number;
  };
}

export interface SynthNoteStep {
  /** Multiplier applied to SynthPatchSpec.body.baseHz */
  freqMultiplier: number;
  /** Offset from event trigger in milliseconds */
  offsetMs: number;
  /** Multiplier applied to note envelope duration (default 1.0) */
  durationScale?: number;
  /** Per-note gain multiplier (default 1.0) */
  velocity?: number;
  /** Boost transient impact noise on this note */
  accentTransient?: boolean;
}

export interface SoundEventSpec {
  id: string;
  name: string;
  description: string;
  channel: Exclude<AudioChannelId, 'master' | 'music'>;
  /** Sensory hierarchy tier: 1(Subtle) -> 5(Climactic). Validator enforces strict non-inverting gain bounds! */
  tier: IntensityTier;
  /** Synthesis character: non-tonal tactile click, soft tonal chime, airy sweep, or blunt low-mid alert */
  synthesisMode?: SoundSynthesisMode;
  notes: SynthNoteStep[];
  gain: number;
  minIntervalMs: number;
  /** Random ±pitch ratio jitter to prevent ear fatigue on rapid repeats */
  pitchJitter: number;
  /** Semitone step increase on consecutive combo/chain triggers (0 = off) */
  escalationSemitones: number;
  maxEscalationSteps: number;
  /** Optional BGM ducking profile triggered by this event */
  duckingProfile?: 'none' | 'subtle' | 'menu' | 'dramatic';
}

export interface AudioRulesSpec {
  channels: Record<AudioChannelId, { label: string; defaultGain: number }>;
  duckingProfiles: Record<
    'subtle' | 'menu' | 'dramatic',
    { targetGain: number; attackMs: number; holdMs: number; releaseMs: number }
  >;
  maxPolyphony: number;
  perEventMaxVoices: number;
  /** Validator enforces that every SoundEventSpec.gain falls inside its tier's [min, max] and tiers never invert */
  tierGainBounds: Record<IntensityTier, [number, number]>;
}
