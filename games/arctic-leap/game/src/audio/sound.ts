import { SOUND_IDS } from '../assets/ids';
import type { Moment } from '../feedback/moments';
import type { HostAdapter } from '../host/host';
import { createRandom } from '../simulation/math';
import { admit, AMBIENCE_LEVEL, CUES, cueFor, GENERATED, type Cue, type CueName, type Ears, type Playing, type SoundName } from './mapping';
import { normalizeVolume, type Mute } from './mute';
import { SoundMaker } from './maker';
import { loudness, RATE, TAKES } from './synth';
import { Life, type Seen } from './life';

interface Clip { buffer: AudioBuffer; /** Brings the clip to its level. */ gain: number }
export type Clips = Record<SoundName, Clip>;

const factor = (decibels: number) => 10 ** (decibels / 20);

/** Factory recordings where the host has them, generated sounds for the rest. A file that cannot be read is replaced too. */
export async function loadClips(context: BaseAudioContext, host?: Pick<HostAdapter, 'assetBaseUrl' | 'sounds'>): Promise<Clips> {
  const maker = new SoundMaker();
  const load = async (name: SoundName): Promise<[SoundName, Clip]> => {
    const ambient = name === 'ambience', clip = (buffer: AudioBuffer, loud: number): [SoundName, Clip] =>
      [name, { buffer, gain: factor(ambient ? AMBIENCE_LEVEL : CUES[name].level) / Math.max(1e-6, loud) }];
    let buffer: AudioBuffer | null = null;
    if (host?.sounds?.includes(name)) {
      try {
        const answer = await fetch(`${host.assetBaseUrl}${name}.wav`);
        if (answer.ok) buffer = await context.decodeAudioData(await answer.arrayBuffer());
      } catch { /* the stand-in is used */ }
    }
    if (!buffer) {
      const { channels, loudness: loud } = await maker.make(name), made = context.createBuffer(channels.length, channels[0]!.length, RATE);
      channels.forEach((data, i) => made.copyToChannel(data, i));
      return clip(made, loud);
    }
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer!.getChannelData(i));
    return clip(buffer, loudness(channels, buffer.sampleRate, ambient));
  };
  try { return Object.fromEntries(await Promise.all([...SOUND_IDS, ...GENERATED].map(load))) as Clips; } finally { maker.dispose(); }
}

/** Never reaches full scale, whatever adds up in front of it. */
const CEILING = 0.8;

/** The sound graph. Works on any audio context, so a test can also render it without a loudspeaker. */
export class Mixer {
  private readonly out: GainNode;
  private readonly bed: GainNode;
  private readonly duck: GainNode;
  private readonly cues: GainNode;
  /** Which version of a sound comes next. */
  private readonly turns = new Map<CueName, number>();
  private voices: (Playing & { source: AudioBufferSourceNode; gain: GainNode })[] = [];
  private loop: AudioBufferSourceNode | null = null;

  constructor(private readonly context: BaseAudioContext, private readonly clips: Clips, muted: boolean, volume = 1) {
    const gain = (value: number, to: AudioNode) => { const node = context.createGain(); node.gain.value = value; node.connect(to); return node; };
    this.out = gain(muted ? 0 : normalizeVolume(volume), context.destination);
    const limit = context.createWaveShaper(), size = 2048;
    // Straight up to half of full scale, then bending towards the ceiling.
    limit.curve = Float32Array.from({ length: size + 1 }, (_, i) => { const x = (i / size) * 2 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.5 ? a : 0.5 + (CEILING - 0.5) * Math.tanh((a - 0.5) / (CEILING - 0.5))); });
    limit.connect(this.out);
    this.cues = gain(1, limit);
    this.duck = gain(1, limit);
    this.bed = gain(0, this.duck);
  }

  mute(muted: boolean, volume = 1) { this.glide(this.out.gain, muted ? 0 : normalizeVolume(volume), 0.02); }

  /** Fades the ambience in or out; `seconds` is about how long that takes. */
  ambience(on: boolean, seconds: number) {
    if (on && !this.loop) {
      const { buffer, gain } = this.clips.ambience, level = this.context.createGain();
      level.gain.value = gain;
      level.connect(this.bed);
      this.loop = this.context.createBufferSource();
      this.loop.buffer = buffer;
      this.loop.loop = true;
      this.loop.connect(level);
      this.loop.start();
    }
    this.glide(this.bed.gain, on ? 1 : 0, seconds / 4);
  }

  play(cue: Cue): boolean {
    const { context } = this, now = context.currentTime, clip = this.clips[cue.name];
    this.voices = this.voices.filter((v) => v.end > now);
    const { play, replaces } = admit(this.voices, cue.name, now);
    if (!play) return false;
    if (replaces >= 0) this.cut(replaces);
    const takes = TAKES[cue.name] ?? 1, turn = this.turns.get(cue.name) ?? 0, length = clip.buffer.duration / takes;
    this.turns.set(cue.name, (turn + 1) % takes);
    const source = context.createBufferSource(), gain = context.createGain(), pan = context.createStereoPanner();
    source.buffer = clip.buffer;
    source.playbackRate.value = cue.rate;
    // The panner splits a sound in the middle over two sides, 3 dB down on each.
    gain.gain.value = clip.gain * cue.gain * Math.SQRT2;
    pan.pan.value = cue.pan;
    source.connect(gain).connect(pan).connect(this.cues);
    source.onended = () => { source.disconnect(); gain.disconnect(); pan.disconnect(); };
    source.start(now, turn * length, length);
    this.voices.push({ name: cue.name, start: now, end: now + length / cue.rate, source, gain });
    if (CUES[cue.name].ducks) {
      this.duck.gain.cancelScheduledValues(now);
      this.duck.gain.setTargetAtTime(0.6, now, 0.03);
      this.duck.gain.setTargetAtTime(1, now + 0.3, 0.35);
    }
    return true;
  }

  /** Fades one sound away. */
  stop(name: CueName) {
    for (let i = this.voices.length; i--;) if (this.voices[i]!.name === name) this.cut(i);
  }

  /** Fades every cue away quickly enough to seem immediate, without a click. */
  silence() {
    while (this.voices.length) this.cut(0);
    this.glide(this.duck.gain, 1, 0.03);
  }

  private cut(index: number) {
    const [voice] = this.voices.splice(index, 1), now = this.context.currentTime;
    voice!.gain.gain.setTargetAtTime(0, now, 0.01);
    voice!.source.stop(now + 0.08);
  }

  private glide(parameter: AudioParam, to: number, time: number) {
    parameter.cancelScheduledValues(this.context.currentTime);
    parameter.setTargetAtTime(to, this.context.currentTime, time);
  }
}

/** What the page hands to the game: a context opened by the player's click, and the mute switch. */
export interface AudioAccess { context: AudioContext; mute: Mute }
export interface SoundLog { state: AudioContextState; muted: boolean; volume: number; played: readonly CueName[] }

/** Turns moments into sound. Without an audio context every call does nothing. */
export class Sound {
  private readonly random = createRandom(977);
  private readonly life = new Life();
  private readonly played: CueName[] = [];
  private stopListening: () => void = () => {};
  private sleep: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private disposed = false;

  private constructor(private readonly access: AudioAccess | null, private readonly mixer: Mixer | null, private readonly log: boolean) {
    if (access && mixer) this.stopListening = access.mute.onChange((muted, volume) => mixer.mute(muted, volume));
  }

  /** Sound is an extra: whatever goes wrong here, the game starts without it. */
  static async open(access: AudioAccess | null | undefined, host: HostAdapter, log = false): Promise<Sound> {
    if (!access) return new Sound(null, null, log);
    try {
      return new Sound(access, new Mixer(access.context, await loadClips(access.context, host), access.mute.muted, access.mute.volume), log);
    } catch (error) {
      console.warn('The game plays without sound.', error);
      return new Sound(access, null, log);
    }
  }

  /** The game runs: fades the ambience in. */
  resume() {
    if (this.disposed || this.running) return;
    this.running = true;
    clearTimeout(this.sleep);
    if (!this.mixer) return;
    // A quick restart after completion must not inherit its final cue or ducking.
    this.mixer.silence();
    void this.access!.context.resume().catch(() => {});
    this.mixer.ambience(true, 1.2);
  }

  /** The game waits. After the end of a run, its last sounds may finish. */
  pause(ended = false) {
    if (this.disposed || !this.running) return;
    this.running = false;
    clearTimeout(this.sleep);
    if (!this.mixer) return;
    if (!ended) this.mixer.silence();
    this.mixer.ambience(false, ended ? 2.5 : 0.6);
    this.sleep = setTimeout(() => {
      if (this.disposed || this.running) return;
      const context = this.access!.context;
      // Resume may race an already-issued suspend; reconcile after it settles.
      void context.suspend().then(async () => {
        if (this.running && !this.disposed) await context.resume();
      }).catch(() => {});
    }, ended ? 3500 : 900);
  }

  handle(moments: readonly Moment[], ears: Ears) {
    if (!this.running || this.disposed) return;
    for (const moment of moments) {
      const cue = cueFor(moment, ears, this.random);
      if (cue) this.play(cue);
    }
  }

  /** Call once per picture, with what it shows. */
  follow(seen: Seen) {
    if (!this.running || this.disposed) return;
    const { cues, still } = this.life.follow(seen);
    if (still) this.mixer?.stop('shake');
    for (const cue of cues) this.play(cue);
  }

  private play(cue: Cue) {
    // While the context is not running, sounds would pile up and play all at once later.
    if (!this.mixer || this.access!.context.state !== 'running' || !this.mixer.play(cue) || !this.log) return;
    this.played.push(cue.name);
    if (this.played.length > 200) this.played.shift();
  }

  /** For tests, through `?debug`. */
  report(): SoundLog { return { state: this.access?.context.state ?? 'closed', muted: this.access?.mute.muted ?? true, volume: this.access?.mute.volume ?? 0, played: [...this.played] }; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    clearTimeout(this.sleep);
    this.stopListening();
    if (!this.access || this.access.context.state === 'closed') return;
    // Close immediately: suspended contexts cannot advance scheduled fades.
    void this.access.context.close().catch(() => {});
  }
}
