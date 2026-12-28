/**
 * All sound is synthesized at runtime with the Web Audio API: no audio files.
 * Continuous wind, ice scrape and fridge compressor hum reuse long-lived nodes;
 * one-shot sounds create short-lived nodes only on game events.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;

  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private scrapeGain!: GainNode;
  private scrapeFilter!: BiquadFilterNode;
  private humGain!: GainNode;
  private humFilter!: BiquadFilterNode;
  private humOsc1!: OscillatorNode;
  private humOsc2!: OscillatorNode;

  private windBuffer!: AudioBuffer;
  private whiteBuffer!: AudioBuffer;

  /** Call from a user gesture (button or key) so the browser allows playback. */
  ensure(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }

    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    const ctx = new Ctor();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(ctx.destination);

    // Looping noise beds: brown noise for wind, white noise for impacts.
    const loopLength = Math.floor(ctx.sampleRate * 2.2);
    this.windBuffer = ctx.createBuffer(1, loopLength, ctx.sampleRate);
    const windData = this.windBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < loopLength; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      windData[i] = last * 3.4;
    }

    const whiteLength = Math.floor(ctx.sampleRate * 0.9);
    this.whiteBuffer = ctx.createBuffer(1, whiteLength, ctx.sampleRate);
    const whiteData = this.whiteBuffer.getChannelData(0);
    for (let i = 0; i < whiteLength; i++) whiteData[i] = Math.random() * 2 - 1;

    // Wind howl
    const wind = ctx.createBufferSource();
    wind.buffer = this.windBuffer;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.75;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // Icy belly scrape
    const scrape = ctx.createBufferSource();
    scrape.buffer = this.whiteBuffer;
    scrape.loop = true;
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 1200;
    this.scrapeFilter = ctx.createBiquadFilter();
    this.scrapeFilter.type = "bandpass";
    this.scrapeFilter.frequency.value = 2300;
    this.scrapeFilter.Q.value = 0.9;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0.0001;
    scrape.connect(highpass).connect(this.scrapeFilter).connect(this.scrapeGain).connect(this.master);
    scrape.start();

    // Low, ominous two-tone fridge compressor hum.
    this.humOsc1 = ctx.createOscillator();
    this.humOsc1.type = "sawtooth";
    this.humOsc1.frequency.value = 46;
    const humGain1 = ctx.createGain();
    humGain1.gain.value = 0.3;

    this.humOsc2 = ctx.createOscillator();
    this.humOsc2.type = "sine";
    this.humOsc2.frequency.value = 92;
    const humGain2 = ctx.createGain();
    humGain2.gain.value = 0.55;

    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = "lowpass";
    this.humFilter.frequency.value = 150;
    this.humFilter.Q.value = 2.2;

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.0001;

    this.humOsc1.connect(humGain1).connect(this.humFilter);
    this.humOsc2.connect(humGain2).connect(this.humFilter);
    this.humFilter.connect(this.humGain).connect(this.master);
    this.humOsc1.start();
    this.humOsc2.start();
  }

  /** Update continuous sound layers. Safe to call every frame. */
  update(speed: number, drift: number, proximity: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const t = ctx.currentTime;
    const p = Math.max(0, Math.min(1, proximity));
    const sp = Math.max(0, speed);

    this.windGain.gain.setTargetAtTime(0.028 + sp * 0.0032, t, 0.14);
    this.windFilter.frequency.setTargetAtTime(300 + sp * 23, t, 0.16);
    this.windFilter.Q.setTargetAtTime(0.65 + p * 0.5, t, 0.2);

    this.scrapeGain.gain.setTargetAtTime(Math.min(0.15, 0.008 + Math.abs(drift) * 0.055 + sp * 0.0008), t, 0.07);
    this.scrapeFilter.frequency.setTargetAtTime(1500 + sp * 38 + Math.abs(drift) * 650, t, 0.1);

    this.humGain.gain.setTargetAtTime(0.035 + p * 0.42, t, 0.09);
    this.humOsc1.frequency.setTargetAtTime(45 + p * 6, t, 0.25);
    this.humOsc2.frequency.setTargetAtTime(90 + p * 12, t, 0.25);
    this.humFilter.frequency.setTargetAtTime(120 + p * 140, t, 0.12);
  }

  /** Mute the continuous bed when returning to the title or after game over. */
  quiet(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.0001, t, 0.2);
    this.scrapeGain.gain.setTargetAtTime(0.0001, t, 0.2);
    this.humGain.gain.setTargetAtTime(0.0001, t, 0.2);
  }

  /** Heavy metal junk welding onto the penguin. */
  clang(power = 1): void {
    this.ensure();
    if (!this.ctx) return;
    const v = 0.055 * power;
    const partials = [486, 733, 1189, 1717, 2413, 3181];
    for (let i = 0; i < partials.length; i++) {
      this.ping(partials[i] * (0.96 + Math.random() * 0.08), v * (1 - i * 0.1), 0.22 + i * 0.06, i < 2 ? "square" : "triangle", partials[i] * 0.985);
    }
    this.noiseBurst(0.1, 0.09, "highpass", 2200, 0.6);
    this.ping(98, 0.16, 0.16, "sine", 58);
  }

  /** Snake-eyes on a fragile ice barricade. */
  smash(): void {
    this.ensure();
    if (!this.ctx) return;
    this.noiseBurst(0.26, 0.36, "bandpass", 3000, 0.7);
    this.ping(1280, 0.08, 0.18, "triangle", 980);
    this.ping(1900, 0.06, 0.22, "triangle", 1560);
    this.ping(2860, 0.05, 0.3, "sine", 2300);
    this.ping(72, 0.22, 0.28, "sine", 42);
  }

  /** Barricade hit without enough mass. */
  crash(): void {
    this.ensure();
    if (!this.ctx) return;
    this.noiseBurst(0.34, 0.42, "lowpass", 430, 0.8);
    this.ping(110, 0.26, 0.34, "sawtooth", 48);
    this.ping(168, 0.16, 0.24, "square", 82);
    this.noiseBurst(0.12, 0.16, "bandpass", 1700, 0.8);
  }

  /** Rubber-squish hop. */
  hop(): void {
    this.ensure();
    if (!this.ctx) return;
    this.ping(188, 0.15, 0.13, "sine", 430);
    this.noiseBurst(0.065, 0.11, "lowpass", 850, 1.0);
  }

  /** Soft landing thump. */
  land(): void {
    if (!this.ctx) return;
    this.ping(82, 0.13, 0.14, "sine", 45);
    this.noiseBurst(0.055, 0.12, "lowpass", 500, 0.9);
  }

  /** Comedic game-over stinger: the compressor wins. */
  caught(): void {
    this.ensure();
    if (!this.ctx) return;
    this.ping(195, 0.28, 1.25, "sawtooth", 36);
    this.ping(260, 0.12, 0.8, "square", 48);
    this.noiseBurst(0.24, 1.1, "lowpass", 360, 0.9);
    this.noiseBurst(0.1, 0.25, "bandpass", 1900, 0.8);
  }

  private ping(freq: number, volume: number, duration: number, type: OscillatorType, endFreq?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  private noiseBurst(volume: number, duration: number, filterType: BiquadFilterType, freq: number, q: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), t + duration);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.03);
  }
}
