import type { AppliedMove } from '@/chess/position';

/**
 * All sounds are synthesised with Web Audio, so there are no audio files to load or license.
 * Browsers only allow sound after the first click or key press, so the context is created on demand.
 */
export type SoundName = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'end' | 'illegal' | 'brilliant' | 'great' | 'blunder' | 'done';

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let settings = { enabled: true, volume: 0.7 };

export function configureSound(next: { enabled: boolean; volume: number }): void {
  settings = next;
  if (master) master.gain.value = next.volume;
}

function prepare(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!context || !master || !noise) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = settings.volume;
    master.connect(context.destination);
    noise = context.createBuffer(1, Math.round(context.sampleRate * 0.25), context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state === 'suspended') void context.resume();
  return { ctx: context, out: master, noise };
}

type Kit = NonNullable<ReturnType<typeof prepare>>;

/** A piece landing on wood: a short filtered click with a low body under it. */
function knock({ ctx, out, noise: buffer }: Kit, at: number, { gain = 1, tone = 185, bright = 1900 } = {}): void {
  const click = ctx.createBufferSource();
  click.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = bright;
  band.Q.value = 0.9;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.55 * gain, at);
  clickGain.gain.exponentialRampToValueAtTime(0.001, at + 0.045);
  click.connect(band).connect(clickGain).connect(out);
  click.start(at);
  click.stop(at + 0.06);

  const wood = ctx.createOscillator();
  wood.type = 'sine';
  wood.frequency.setValueAtTime(tone * 1.6, at);
  wood.frequency.exponentialRampToValueAtTime(tone, at + 0.03);
  const woodGain = ctx.createGain();
  woodGain.gain.setValueAtTime(0.5 * gain, at);
  woodGain.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
  wood.connect(woodGain).connect(out);
  wood.start(at);
  wood.stop(at + 0.13);
}

function tone(
  { ctx, out }: Kit,
  at: number,
  frequency: number,
  { gain = 0.16, length = 0.3, type = 'triangle' as OscillatorType, slideTo = 0 } = {},
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(envelope).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const recipes: Record<SoundName, (kit: Kit, at: number) => void> = {
  move: (kit, at) => knock(kit, at),
  capture: (kit, at) => {
    knock(kit, at, { gain: 1.15, tone: 150, bright: 2700 });
    knock(kit, at + 0.035, { gain: 0.6, tone: 120, bright: 1500 });
  },
  castle: (kit, at) => {
    knock(kit, at);
    knock(kit, at + 0.1, { gain: 0.85, tone: 165 });
  },
  check: (kit, at) => {
    knock(kit, at, { bright: 2300 });
    tone(kit, at + 0.02, 880, { gain: 0.1, length: 0.16 });
    tone(kit, at + 0.09, 1174.7, { gain: 0.1, length: 0.22 });
  },
  promote: (kit, at) => {
    knock(kit, at);
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(kit, at + 0.05 + i * 0.055, f, { gain: 0.1, length: 0.28 }));
  },
  end: (kit, at) => {
    knock(kit, at);
    [392, 493.9, 587.3].forEach((f, i) => tone(kit, at + 0.06 + i * 0.015, f, { gain: 0.09, length: 0.9 }));
  },
  illegal: (kit, at) => tone(kit, at, 150, { gain: 0.12, length: 0.12, type: 'square', slideTo: 110 }),
  brilliant: (kit, at) => {
    [1318.5, 1975.5, 2637, 3322.4].forEach((f, i) => {
      tone(kit, at + i * 0.07, f, { gain: 0.075, length: 1.1 - i * 0.12, type: 'sine' });
      tone(kit, at + i * 0.07 + 0.19, f, { gain: 0.022, length: 0.8, type: 'sine' });
    });
  },
  great: (kit, at) => {
    tone(kit, at, 784, { gain: 0.09, length: 0.35, type: 'sine' });
    tone(kit, at + 0.08, 1174.7, { gain: 0.09, length: 0.5, type: 'sine' });
  },
  blunder: (kit, at) => {
    tone(kit, at, 233.1, { gain: 0.12, length: 0.3, slideTo: 207.7 });
    tone(kit, at + 0.16, 174.6, { gain: 0.12, length: 0.5, slideTo: 146.8 });
  },
  done: (kit, at) => {
    [523.3, 784, 1046.5].forEach((f, i) => tone(kit, at + i * 0.09, f, { gain: 0.08, length: 0.5, type: 'sine' }));
  },
};

export function playSound(name: SoundName, delay = 0): void {
  if (!settings.enabled || settings.volume <= 0) return;
  const kit = prepare();
  if (kit) recipes[name](kit, kit.ctx.currentTime + 0.005 + delay);
}

export function soundFor(move: AppliedMove): SoundName {
  if (move.mate) return 'end';
  if (move.check) return 'check';
  if (move.promotion) return 'promote';
  if (move.castle) return 'castle';
  return move.captured ? 'capture' : 'move';
}
