import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Sound, SOUND_KEY } from "./events";

const SOUNDS: Sound[] = ["select", "play", "bigPlay", "pass", "deal", "turn", "nope", "win", "lose"];

const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });

/** Just enough of AudioContext to record what each sound builds. */
class FakeAudioContext {
  static made: FakeAudioContext[] = [];
  state: AudioContextState = "suspended";
  sampleRate = 48_000;
  currentTime = 1;
  destination = {};
  resume = vi.fn(() => Promise.resolve());
  oscillators: { type: string; frequency: ReturnType<typeof param>; started: number[] }[] = [];
  noises = 0;
  buffers = 0;
  connectedToOutput = 0;

  constructor() {
    FakeAudioContext.made.push(this);
  }

  private node<T extends object>(extra: T) {
    const connect = (to: object) => {
      if (to === this.destination) this.connectedToOutput += 1;
      return to;
    };
    return { connect, ...extra };
  }

  createOscillator() {
    const osc = this.node({ type: "", frequency: param(), started: [] as number[], start(at: number) { this.started.push(at); }, stop: vi.fn() });
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    return this.node({ gain: param() });
  }
  createBiquadFilter() {
    return this.node({ type: "", frequency: param(), Q: param() });
  }
  createBufferSource() {
    this.noises += 1;
    return this.node({ buffer: null, start: vi.fn(), stop: vi.fn() });
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    this.buffers += 1;
    const data = new Float32Array(length);
    return { sampleRate, getChannelData: () => data };
  }
}

type Listener = () => void;
let listeners: Map<string, Listener>;
let storage: Map<string, string>;

function stubBrowser({ audio = true } = {}) {
  listeners = new Map();
  vi.stubGlobal("window", {
    AudioContext: audio ? FakeAudioContext : undefined,
    addEventListener: (type: string, l: Listener) => listeners.set(type, l),
    removeEventListener: (type: string, l: Listener) => { if (listeners.get(type) === l) listeners.delete(type); },
  });
  if (audio) vi.stubGlobal("AudioContext", FakeAudioContext);
}

/** A fresh copy of the module: it keeps the audio context and setting between calls. */
const load = () => import("./play");

beforeEach(() => {
  vi.resetModules();
  FakeAudioContext.made = [];
  storage = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) });
});

afterEach(() => vi.unstubAllGlobals());

describe("sound setting", () => {
  it("starts from the saved setting", async () => {
    storage.set(SOUND_KEY, "off");
    stubBrowser();
    const { soundOn } = await load();
    expect(soundOn()).toBe(false);
  });

  it("saves a change and tells subscribers until they unsubscribe", async () => {
    stubBrowser();
    const { setSoundOn, soundOn, subscribeSound } = await load();
    const heard = vi.fn();
    const unsubscribe = subscribeSound(heard);
    setSoundOn(false);
    expect(soundOn()).toBe(false);
    expect(storage.get(SOUND_KEY)).toBe("off");
    expect(heard).toHaveBeenCalledTimes(1);
    unsubscribe();
    setSoundOn(true);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe("playSound", () => {
  it("builds every sound and sends it to the speakers", async () => {
    stubBrowser();
    const { playSound } = await load();
    for (const sound of SOUNDS) {
      const before = FakeAudioContext.made[0]?.connectedToOutput ?? 0;
      playSound(sound);
      expect(FakeAudioContext.made[0].connectedToOutput, sound).toBeGreaterThan(before);
    }
    expect(FakeAudioContext.made).toHaveLength(1); // one context, reused
  });

  it("starts just after the current time and staggers the notes of a jingle", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("win");
    const starts = FakeAudioContext.made[0].oscillators.map((o) => o.started[0]);
    expect(starts).toHaveLength(4);
    expect(starts[0]).toBeCloseTo(1.005);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it("slides the pitch only for sounds that ask for it", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("select");
    playSound("pass");
    const [select, pass] = FakeAudioContext.made[0].oscillators;
    expect(select.frequency.exponentialRampToValueAtTime).not.toHaveBeenCalled();
    expect(pass.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(200, expect.any(Number));
  });

  it("makes the noise once and reuses it, remaking it if the sample rate changes", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("deal");
    const c = FakeAudioContext.made[0];
    expect(c.noises).toBe(6);
    expect(c.buffers).toBe(1);
    playSound("play");
    expect(c.buffers).toBe(1);
    c.sampleRate = 44_100;
    playSound("play");
    expect(c.buffers).toBe(2);
  });

  it("wakes a suspended context, and only a suspended one", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("select");
    const c = FakeAudioContext.made[0];
    expect(c.resume).toHaveBeenCalledTimes(1);
    c.state = "running";
    playSound("select");
    expect(c.resume).toHaveBeenCalledTimes(1);
  });

  it("ignores a context that refuses to wake", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("select");
    const c = FakeAudioContext.made[0];
    const refused = Promise.reject(new Error("not allowed"));
    c.resume.mockReturnValueOnce(refused);
    playSound("select");
    await expect(refused).rejects.toThrow();
    expect(c.oscillators).toHaveLength(2);
  });

  it("stays quiet when sound is off", async () => {
    storage.set(SOUND_KEY, "off");
    stubBrowser();
    const { playSound } = await load();
    playSound("play");
    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it("does nothing in a browser without Web Audio", async () => {
    stubBrowser({ audio: false });
    const { playSound } = await load();
    expect(() => playSound("play")).not.toThrow();
    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it("does nothing outside the browser", async () => {
    const { playSound } = await load(); // no window stubbed
    expect(() => playSound("play")).not.toThrow();
    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it("never lets an audio failure break the game", async () => {
    stubBrowser();
    const { playSound } = await load();
    playSound("select");
    FakeAudioContext.made[0].createOscillator = () => { throw new Error("audio device lost"); };
    expect(() => playSound("select")).not.toThrow();
  });
});

describe("unlocking audio on the first tap", () => {
  it("wakes the audio on the first tap or key press, then stops listening", async () => {
    stubBrowser();
    await load();
    expect([...listeners.keys()].sort()).toEqual(["keydown", "pointerdown"]);
    listeners.get("pointerdown")!();
    expect(FakeAudioContext.made).toHaveLength(1);
    expect(listeners.size).toBe(0);
  });

  it("leaves the audio asleep when sound is off", async () => {
    storage.set(SOUND_KEY, "off");
    stubBrowser();
    await load();
    listeners.get("keydown")!();
    expect(FakeAudioContext.made).toHaveLength(0);
    expect(listeners.size).toBe(0);
  });
});
