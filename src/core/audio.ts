/**
 * Every sound is synthesised with Web Audio, so there are no audio files to
 * download. Sound is off until the visitor turns it on.
 */
type Cue = "shing" | "whoosh" | "clunk" | "gong" | "thunder" | "shatter" | "swell" | "stamp" | "chime";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let wind: { stop(): void } | null = null;
let enabled = false;

function setup(): void {
  if (ctx) return;
  ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  out = ctx.createGain();
  out.gain.value = 0.6;
  out.connect(comp);
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

function env(at: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out!);
  return g;
}

function hiss(at: number, type: BiquadFilterType, from: number, to: number, peak: number, attack: number, decay: number, q = 1): void {
  const src = ctx!.createBufferSource();
  src.buffer = noise;
  const f = ctx!.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  src.connect(f).connect(env(at, peak, attack, decay));
  src.start(at, Math.random());
  src.stop(at + attack + decay + 0.1);
}

function tone(at: number, freq: number, peak: number, attack: number, decay: number, type: OscillatorType = "sine", endFreq = freq): void {
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  o.frequency.exponentialRampToValueAtTime(endFreq, at + attack + decay);
  o.connect(env(at, peak, attack, decay));
  o.start(at);
  o.stop(at + attack + decay + 0.1);
}

const cues: Record<Cue, (t: number) => void> = {
  shing: (t) => {
    hiss(t, "bandpass", 2400, 7800, 0.35, 0.09, 0.22, 3);
    [3140, 4230, 5610, 6890].forEach((f, i) => tone(t + 0.08, f, 0.09 / (i + 1), 0.005, 1.4 - i * 0.2));
  },
  whoosh: (t) => hiss(t, "bandpass", 380, 4200, 0.5, 0.09, 0.28, 1.4),
  clunk: (t) => {
    tone(t, 130, 0.5, 0.004, 0.28, "sine", 55);
    hiss(t, "lowpass", 1800, 200, 0.25, 0.003, 0.12);
  },
  gong: (t) => {
    [65, 98.5, 147, 201, 263, 330].forEach((f, i) => tone(t, f, 0.28 / (i + 1), 0.02, 4 - i * 0.45, "sine", f * 0.995));
    hiss(t, "lowpass", 900, 90, 0.18, 0.02, 1.6);
  },
  thunder: (t) => {
    hiss(t, "highpass", 3000, 900, 0.45, 0.004, 0.18);
    hiss(t + 0.03, "lowpass", 600, 50, 0.95, 0.04, 2.2);
    hiss(t + 0.45, "lowpass", 300, 40, 0.6, 0.2, 1.8);
  },
  shatter: (t) => {
    hiss(t, "highpass", 2500, 6000, 0.5, 0.003, 0.45);
    for (let i = 0; i < 16; i++) tone(t + Math.random() * 0.5, 2200 + Math.random() * 5200, 0.05, 0.002, 0.15 + Math.random() * 0.4);
  },
  swell: (t) => {
    hiss(t, "bandpass", 300, 1800, 0.16, 0.6, 0.8, 2);
    tone(t, 196, 0.07, 0.5, 0.9, "triangle", 392);
  },
  stamp: (t) => {
    tone(t, 90, 0.8, 0.003, 0.35, "sine", 38);
    hiss(t, "lowpass", 3200, 300, 0.4, 0.002, 0.16);
  },
  chime: (t) => [880, 1318.5, 1760].forEach((f, i) => tone(t + i * 0.07, f, 0.1, 0.005, 1.1)),
};

export function play(cue: Cue): void {
  if (!enabled || !ctx) return;
  cues[cue](ctx.currentTime + 0.01);
}

function startWind(): void {
  const src = ctx!.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx!.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 320;
  f.Q.value = 0.7;
  const lfo = ctx!.createOscillator();
  lfo.frequency.value = 0.07;
  const depth = ctx!.createGain();
  depth.gain.value = 190;
  lfo.connect(depth).connect(f.frequency);
  const g = ctx!.createGain();
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.09, ctx!.currentTime + 2);
  src.connect(f).connect(g).connect(out!);
  src.start();
  lfo.start();
  wind = {
    stop: () => {
      src.stop();
      lfo.stop();
    },
  };
}

export function setSound(on: boolean): void {
  enabled = on;
  if (on) {
    setup();
    void ctx!.resume();
    startWind();
    play("chime");
  } else {
    wind?.stop();
    wind = null;
    void ctx?.suspend();
  }
}

export const soundOn = (): boolean => enabled;

document.addEventListener("visibilitychange", () => {
  if (!enabled || !ctx) return;
  void (document.hidden ? ctx.suspend() : ctx.resume());
});
