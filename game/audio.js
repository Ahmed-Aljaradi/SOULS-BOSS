export class Sound {
  constructor(volume) {
    this.volume = volume;
  }

  ready() {
    if (!this.context && window.AudioContext) {
      const c = this.context = new AudioContext();
      this.output = c.createGain();
      this.output.gain.value = this.volume * .56;
      this.output.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.ambience = c.createGain();
      this.ambience.gain.value = .07;
      this.ambience.connect(this.output);
      for (const [freq, type, gain] of [[55,'sine',.10],[82.43,'sine',.061],[110.2,'triangle',.019]]) {
        const osc = c.createOscillator();
        const amp = c.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        amp.gain.value = gain;
        osc.connect(amp).connect(this.ambience);
        osc.start();
      }
    }
    if (this.context?.state === 'suspended') this.context.resume().catch(() => {});
  }

  setVolume(volume) {
    this.volume = volume;
    if (this.context) this.output.gain.setTargetAtTime(volume * .56, this.context.currentTime, .04);
  }

  tone(freq, end, length, volume, type = 'sine', offset = 0) {
    const c = this.context;
    const t = c.currentTime + offset;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + length);
    g.gain.setValueAtTime(.001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + .012);
    g.gain.exponentialRampToValueAtTime(.001, t + length);
    osc.connect(g).connect(this.output);
    osc.start(t);
    osc.stop(t + length + .02);
  }

  breath(freq, length, volume, type = 'bandpass') {
    const c = this.context;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(55,freq*.3), t+length);
    const g = c.createGain();
    g.gain.setValueAtTime(volume,t);
    g.gain.exponentialRampToValueAtTime(.001,t+length);
    src.connect(filter).connect(g).connect(this.output);
    src.start(t,Math.random()*.37,length);
  }

  play(type, heavy, event) {
    if (this.context?.state !== 'running') return;
    if (type === 'swing') this.breath(heavy ? 1250 : 3070,.16,.24);
    if (type === 'bossSwing' || type === 'shock') {
      this.breath(type === 'shock' ? 450 : event?.fire ? 1520 : 1150,.33,.42);
      if (event?.fire) this.tone(204,78,.22,.11,'sawtooth');
      this.tone(106,42,.3,.22,'triangle');
    }
    if (type === 'tell') this.tone(155,85,.19,.06,'triangle');
    if (type === 'bossHit' || type === 'playerHit' || type === 'deflect') {
      this.breath(type === 'deflect' ? 3700 : 1250,.13,.28);
      this.tone(type === 'deflect' ? 720 : 88,43,.16,.19,'triangle');
    }
    if (type === 'parry') {
      this.breath(4640,.21,.27);
      for (const f of [431,767,1179]) this.tone(f,f*.917,.34,.12,'triangle');
    }
    if (type === 'postureBreak' || type === 'critical') {
      this.breath(2400,.28,.35);
      this.tone(145,62,.39,.25,'triangle');
      this.tone(870,551,.42,.20,'triangle');
    }
    if (type === 'fireTell') {
      this.breath(570,.34,.16,'lowpass');
      this.tone(76,146,.43,.11,'triangle');
    }
    if (type === 'fireCast') {
      this.breath(1870,.25,.27);
      this.tone(172,62,.28,.14,'triangle');
    }
    if (type === 'fireImpact') {
      this.breath(680,.37,.36);
      this.tone(72,31,.39,.23);
    }
    if (type === 'phase') {
      const wrath=event?.phase===3;
      this.breath(wrath?880:480,.72,.25,'lowpass');
      this.tone(wrath?43:63,108,.68,.20,'triangle');
      this.tone(wrath?190:146,75,.62,.16,'sine',.14);
    }
    if (type === 'dash') this.breath(1380,.17,.25);
    if (type === 'jump' || type === 'doubleJump') this.tone(115,192,.13,.08,'triangle');
    if (type === 'land') this.breath(340,.13,.24,'lowpass');
    if (type === 'heal') for (const [i,f] of [293.7,440,587.3].entries()) this.tone(f,f,.38,.095,'sine',.065*i);
    if (type === 'victory') for (const [i,f] of [146.8,220,293.7,349.2,440].entries()) this.tone(f,f,1.47,.13,'sine',.14*i);
    if (type === 'defeat') for (const [i,f] of [110,155.6,196].entries()) this.tone(f,f*.51,1.4,.17,'triangle',.15*i);
  }
}
