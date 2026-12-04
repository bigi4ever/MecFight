// MecFight – tiny synthesized sound effects (no audio files).
'use strict';

const Sfx = {
  ctx: null,
  on: true,
  noiseBuf: null,
  last: {},

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  },

  // Skip a sound if the same one played a moment ago (machine guns).
  gate(name, gap) {
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < gap) return false;
    this.last[name] = now;
    return true;
  },

  tone(freq, dur, type, vol, slide) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol || 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  },

  noise(dur, vol, freq) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq || 1200, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, (freq || 1200) * 0.2), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.ctx.destination);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  },

  laser()   { this.tone(980, 0.14, 'sawtooth', 0.04, -700); },
  pulse()   { if (this.gate('pulse', 60)) this.tone(1400, 0.08, 'square', 0.03, -900); },
  cannon()  { this.noise(0.25, 0.25, 1800); this.tone(120, 0.18, 'triangle', 0.12, -60); },
  mg()      { if (this.gate('mg', 70)) this.noise(0.05, 0.08, 3500); },
  missile() { if (this.gate('missile', 50)) this.noise(0.3, 0.07, 2200); },
  rail()    { this.tone(2200, 0.35, 'sawtooth', 0.05, -2000); this.noise(0.3, 0.2, 4000); },
  hit()     { if (this.gate('hit', 40)) this.noise(0.08, 0.12, 2600); },
  boom()    { this.noise(0.7, 0.4, 700); this.tone(70, 0.5, 'sine', 0.2, -30); },
  alarm()   { this.tone(520, 0.18, 'square', 0.05); setTimeout(() => this.tone(390, 0.25, 'square', 0.05), 200); },
  flame()   { if (this.gate('flame', 90)) this.noise(0.16, 0.06, 900); },
  scatter() { this.noise(0.3, 0.3, 2400); this.tone(90, 0.15, 'triangle', 0.1, -40); },
  plasma()  { this.tone(300, 0.4, 'sine', 0.08, -220); this.tone(620, 0.25, 'square', 0.025, 400); },
  mortar()  { this.noise(0.2, 0.25, 600); this.tone(160, 0.2, 'sine', 0.12, -100); },
  land()    { this.noise(0.18, 0.15, 400); },
};
