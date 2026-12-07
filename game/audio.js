import { cues } from './audio-cues.js';

export const audioChannels = [
  ['master', 'Master Volume', .65],
  ['music', 'Music Volume', .66],
  ['effects', 'Sound Effects Volume', .83],
  ['ambient', 'Ambient Volume', .42]
];

export function readAudioSettings(saved, legacyMaster) {
  return {
    ...Object.fromEntries(audioChannels.map(([key, , fallback]) => {
      const value = saved?.[key] ?? (key === 'master' ? legacyMaster : undefined);
      return [key, Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback];
    })),
    muted: saved?.muted === true
  };
}

const battleFiles = ['guardian', 'infernal', 'wrath'];
const loopLength = 32;
const stemMix = [[.90,0,0], [.84,.73,0], [.69,.81,.82]];
const crowdedCues = new Set(['footPlayer','footBoss','fireCast','fireImpact','fireTell']);
const effects = {
  footBoss:'armoredStep', jump:'jump', doubleJump:'doubleJump', land:'land', drop:'step',
  dash:'dash', swordMiss:'miss', bossHit:'hit', playerHit:'hurt', parryFail:'failedParry', parry:'parry',
  healStart:'flask', heal:'heal', critical:'critical', postureBreak:'posture', stagger:'stagger',
  shock:'slam', levelUp:'levelUp', defeatTitle:'death', victory:'bossDefeat'
};

function ramp(param, value, now, seconds) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
  else {
    const held = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(held, now);
  }
  param.linearRampToValueAtTime(value, now+seconds);
}

function cathedralImpulse(context) {
  const rate = context.sampleRate;
  const length = Math.ceil(rate*3.15);
  const ir = context.createBuffer(2, length, rate);
  let seed = 24;
  for (let side=0; side<2; side++) {
    const samples = ir.getChannelData(side);
    let low = 0;
    for (let i=0; i<length; i++) {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      low += .23*(seed/2147483648-1-low);
      const t = i/rate;
      samples[i] = low*.24*(1-Math.exp(-t*28))*Math.exp(-2.65*t);
    }
    for (const [ms, gain] of [[23,.35],[43,.26],[67,.21],[102,.17],[149,.13],[222,.08]]) {
      samples[Math.round((ms+side*5)*rate/1000)] += gain;
    }
  }
  return ir;
}

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.scene = 'menu';
    this.phase = 1;
    this.paused = false;
    this.buffers = new Map();
    this.voices = new Map();
    this.sessions = {menu:null,battle:null,ambient:null,stinger:null};
    this.lastVariant = new Map();
    this.recentCues = new Map();
    this.embedded = null;
    if (document.location.protocol !== 'file:') this.essential = this.fetchTrack('effects');
  }

  async fetchTrack(name) {
    this.embedded ??= JSON.parse(document.getElementById('offline-audio')?.textContent || '{}');
    const embedded = this.embedded[name];
    if (embedded) return Uint8Array.from(atob(embedded), c=>c.charCodeAt(0)).buffer;
    const revision = { effects:'?v=3', cathedral:'?v=2' }[name] ?? '';
    try {
      if (['127.0.0.1', 'localhost'].includes(document.location.hostname)) {
        const local = await fetch('/audio-data/'+name+revision, { credentials:'same-origin' }).catch(()=>null);
        if (local?.ok && local.headers.get('Content-Type') === 'application/x-souls-boss-audio') {
          return await local.arrayBuffer();
        }
      }
      const response = await fetch('assets/audio/'+name+'.mp3'+revision, { credentials:'same-origin' });
      if (!response.ok) throw new Error('Missing audio: '+name);
      return await response.arrayBuffer();
    } catch {
      return null;
    }
  }

  buffer(name) {
    if (!this.buffers.has(name)) {
      const bytes = name === 'effects' && this.essential ? this.essential : this.fetchTrack(name);
      this.buffers.set(name, bytes.then(data=>data && this.context.decodeAudioData(data.slice(0))).catch(()=>null));
    }
    return this.buffers.get(name);
  }

  ready() {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine) return;
    if (!this.context) {
      const c = this.context = new AudioEngine({ latencyHint:'interactive' });
      this.master = c.createGain();
      this.visibility = c.createGain();
      this.limiter = c.createDynamicsCompressor();
      this.limiter.threshold.value = -7;
      this.limiter.knee.value = 5;
      this.limiter.ratio.value = 14;
      this.limiter.attack.value = .002;
      this.limiter.release.value = .17;
      const ceiling = c.createWaveShaper();
      ceiling.curve = Float32Array.from({length:2049},(_,i)=>{
        const x = i/1024-1;
        const above = Math.abs(x)-.78;
        return above<=0 ? x : Math.sign(x)*(.78+.16*Math.tanh(above/.16));
      });
      this.master.connect(this.visibility).connect(this.limiter).connect(ceiling).connect(c.destination);
      this.music = c.createGain();
      this.soundEffects = c.createGain();
      this.ambient = c.createGain();
      this.duck = c.createGain();
      this.room = c.createConvolver();
      this.room.buffer = cathedralImpulse(c);
      this.wet = c.createGain();
      this.wet.gain.value = .22;
      this.room.connect(this.wet).connect(this.soundEffects);
      this.music.connect(this.duck).connect(this.master);
      this.soundEffects.connect(this.master);
      this.ambient.connect(this.master);
      this.applySettings(true);
      this.setHidden(document.hidden);
      this.buffer('effects').then(buffer=>{ this.effectsBuffer = buffer; });
      this.sync();
      this.buffer('entrance');
      this.buffer('defeat');
      for (const name of battleFiles) this.buffer(name);
    }
    if (this.context.state !== 'running') this.context.resume().catch(()=>{});
  }

  setSettings(settings) {
    this.settings = settings;
    if (this.context) this.applySettings();
  }

  applySettings(immediate = false) {
    const { master, music, effects, ambient, muted } = this.settings;
    for (const [bus,value] of [[this.master,muted?0:master],[this.music,music],[this.soundEffects,effects],[this.ambient,ambient]]) {
      if (immediate) bus.gain.value = value;
      else ramp(bus.gain, value, this.context.currentTime, .07);
    }
  }

  setHidden(hidden) {
    if (this.context) ramp(this.visibility.gain, hidden?0:1, this.context.currentTime, .15);
  }

  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.mix(.30);
  }

  setScene(scene) {
    if (this.scene === scene) return;
    if (this.scene === 'defeat') this.fadeEffects(.14);
    this.scene = scene;
    if (this.context) this.sync();
  }

  async prepareOpening() {
    const c = this.context;
    if (!c) return null;
    const buffers = await Promise.all([this.buffer('narration'),this.buffer('overture')]);
    if (buffers.every(buffer=>!buffer)) return null;
    return () => {
      if (c.state!=='running') return null;
      const start = c.currentTime+.04;
      const sources = buffers.flatMap((buffer,i)=>{
        if (!buffer) return [];
        const source=c.createBufferSource();
        const gain=c.createGain();
        gain.gain.value=i===0 ? 1 : .76;
        source.buffer=buffer;
        source.connect(gain).connect(i===0 ? this.soundEffects : this.music);
        source.addEventListener('ended',()=>{ source.disconnect(); gain.disconnect(); },{once:true});
        source.start(start);
        return [{source,gain}];
      });
      return {
        elapsed:()=>c.currentTime-start,
        stop:()=>{
          for (const {source,gain} of sources) {
            ramp(gain.gain,0,c.currentTime,.20);
            source.stop(c.currentTime+.21);
          }
        }
      };
    };
  }

  beginFight() {
    if (this.scene === 'defeat') this.fadeEffects(.14);
    this.scene = 'battle';
    this.phase = 1;
    this.steps = null;
    this.recentCues.clear();
    if (!this.context) return;
    const now = this.context.currentTime;
    this.introUntil = now+4.15;
    ramp(this.wet.gain,.22,now,.18);
    this.retire('battle',.38);
    this.sync();
    this.stinger('entrance',.67);
  }

  finish(outcome) {
    if (outcome === 'defeat') {
      this.retire('battle',.23);
      this.retire('stinger',.22);
      this.setScene('defeat');
      if (!this.context) return;
      const now = this.context.currentTime;
      ramp(this.wet.gain,0,now,.31);
      this.fadeEffects(.20);
      return;
    }
    this.setScene('ending');
    const theme = outcome === 'victory' ? 'victory' : 'defeat';
    this.stinger(theme,.84);
  }

  fadeEffects(seconds) {
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const [source,gain] of this.voices) {
      ramp(gain.gain,0,now,seconds);
      source.stop(now+seconds+.02);
    }
  }

  sync() {
    const menu = this.scene === 'menu' || this.scene === 'lab';
    if (menu) this.loop('menu',['menu'],this.music);
    else this.retire('menu',.75);
    if (this.scene === 'battle') this.loop('battle',battleFiles,this.music,loopLength);
    else this.retire('battle',.68);
    if (this.scene !== 'ending' && this.scene !== 'defeat') this.retire('stinger',.36);
    this.loop('ambient',['cathedral'],this.ambient);
    this.mix(.65);
  }

  loop(key, names, bus, duration) {
    if (this.sessions[key]) return;
    const session = this.sessions[key] = { tracks:[], gain:null };
    Promise.all(names.map(name=>this.buffer(name))).then(buffers=>{
      if (this.sessions[key] !== session) return;
      const c = this.context;
      session.gain = c.createGain();
      session.gain.gain.value = 0;
      session.gain.connect(bus);
      const start = c.currentTime+.035;
      session.tracks = buffers.map(buffer=>{
        if (!buffer) return null;
        const source = c.createBufferSource();
        const level = c.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.loopEnd = Math.min(duration ?? buffer.duration,buffer.duration);
        level.gain.value = key === 'battle' ? 0 : 1;
        source.connect(level).connect(session.gain);
        source.addEventListener('ended',()=>{ source.disconnect(); level.disconnect(); },{once:true});
        source.start(start);
        return {source,level};
      });
      this.mix(key === 'battle' ? 1.10 : .65);
    });
  }

  mix(seconds) {
    if (!this.context) return;
    const t = this.context.currentTime;
    const { menu, battle, ambient } = this.sessions;
    if (menu?.gain) ramp(menu.gain.gain,this.scene==='lab'?.39:.64,t,seconds);
    if (ambient?.gain) ramp(ambient.gain.gain,this.paused ? .47 : this.scene==='defeat' ? .035 :
      this.scene==='ending' ? .26 : this.scene==='cinematic' ? .50 : this.scene==='battle' ? .59 : .69,t,seconds);
    if (battle?.gain) {
      const intro = (this.introUntil ?? 0)>t+seconds;
      ramp(battle.gain.gain,this.paused ? .20 : intro ? .39 : .87,t,seconds);
      if (intro && !this.paused) battle.gain.gain.linearRampToValueAtTime(.87,this.introUntil+.63);
      battle.tracks.forEach((track,i)=>{
        if (track) ramp(track.level.gain,stemMix[this.phase-1][i],t,seconds);
      });
    }
    const stinger = this.sessions.stinger;
    if (stinger?.gain && this.scene === 'battle') {
      ramp(stinger.gain.gain,this.paused ? .15 : stinger.volume,t,seconds);
    }
  }

  retire(key, seconds) {
    const session = this.sessions[key];
    if (!session) return;
    this.sessions[key] = null;
    if (!session.gain) return;
    const end = this.context.currentTime+seconds;
    ramp(session.gain.gain,0,this.context.currentTime,seconds);
    const tracks = session.tracks.filter(Boolean);
    for (const {source} of tracks) source.stop(end+.015);
    if (tracks.length) tracks.at(-1).source.addEventListener('ended',()=>session.gain.disconnect(),{once:true});
    else session.gain.disconnect();
  }

  stinger(name, volume, delay = 0) {
    if (!this.context) return;
    this.retire('stinger',.26);
    const session = this.sessions.stinger = { tracks:[], gain:null, volume };
    this.buffer(name).then(buffer=>{
      if (!buffer || this.sessions.stinger !== session) return;
      const c = this.context;
      const source = c.createBufferSource();
      source.buffer = buffer;
      session.gain = c.createGain();
      session.gain.gain.value = 0;
      session.tracks.push({source});
      source.connect(session.gain).connect(this.music);
      source.addEventListener('ended',()=>{
        source.disconnect();
        session.gain.disconnect();
        if (this.sessions.stinger === session) this.sessions.stinger = null;
      },{once:true});
      const start = c.currentTime+delay+.01;
      ramp(session.gain.gain,this.paused ? .15 : volume,start,.12);
      source.start(start);
    });
  }

  play(event) {
    if (!this.context) return;
    if (event.type === 'phase') {
      this.phase = event.phase;
      this.mix(.93);
    }
    if (event.type === 'parry') {
      const t = this.context.currentTime;
      ramp(this.duck.gain,.32,t,.032);
      this.duck.gain.setValueAtTime(.32,t+.17);
      this.duck.gain.linearRampToValueAtTime(1,t+.53);
    }
    if (event.type === 'victory' || event.type === 'defeat' || event.type === 'timeout') this.finish(event.type);
    if (event.type === 'defeatTitle') this.stinger('defeat',.62,.62);
    const cue = this.cueFor(event);
    if (cue) this.effect(cue,event);
  }

  cueFor({ type, heavy, fire, name, phase, guard, running }) {
    switch (type) {
      case 'footPlayer': return running?'run':'step';
      case 'swing': return heavy?'heavy':'light';
      case 'bossSwing': return fire?'burningBlade':'greatsword';
      case 'deflect': return guard==='boss'?'armorBlock':'block';
      case 'tell': return name==='slam'?'anticipateHeavy':'anticipate';
      case 'fireTell': return name==='meteors'?'meteorTell':'ignite';
      case 'fireCast': return name==='infernalWave'?'flameWave':'fireball';
      case 'fireImpact': return name==='meteors'?'meteor':name==='hellfire'?'floorFire':'explosion';
      case 'phase': return phase===3?'wrathRoar':'phaseRoar';
      default: return effects[type];
    }
  }

  effect(cue, event) {
    const c = this.context;
    const choices = cues[cue];
    const foot = event.type.startsWith('foot') || event.type==='drop';
    if (!this.effectsBuffer || !choices || c.state !== 'running' || document.hidden || (this.paused && foot)) return;
    if (this.voices.size >= (foot ? 12 : 24)) return;
    const last = this.lastVariant.get(cue);
    const index = choices.length===1 ? 0 : last===undefined ? Math.floor(Math.random()*choices.length) :
      (last+1+Math.floor(Math.random()*(choices.length-1)))%choices.length;
    this.lastVariant.set(cue,index);
    const [offset,duration,volume] = choices[index];
    const source = c.createBufferSource();
    const gain = c.createGain();
    const pan = c.createStereoPanner();
    const pitch = (foot ? .13 : .065)*(Math.random()-.5);
    source.buffer = this.effectsBuffer;
    source.playbackRate.value = 1+pitch;
    const now=c.currentTime;
    const recent=this.recentCues.get(event.type) ?? -Infinity;
    const crowded=crowdedCues.has(event.type);
    if (crowded) this.recentCues.set(event.type,now);
    gain.gain.value = volume*(crowded && now-recent<.11 ? .55 : 1);
    pan.pan.value = Number.isFinite(event.x) ? Math.max(-.68,Math.min(.68,(event.x-720)/690)) : 0;
    source.connect(gain).connect(pan).connect(this.soundEffects);
    if (!foot) pan.connect(this.room);
    this.voices.set(source,gain);
    source.addEventListener('ended',()=>{
      this.voices.delete(source);
      source.disconnect();
      gain.disconnect();
      pan.disconnect();
    },{once:true});
    source.start(now,offset,duration);
  }

  motion(fight) {
    if (!this.effectsBuffer || this.paused || this.scene !== 'battle') return;
    const {player,boss} = fight;
    this.steps ??= [{x:player.x,distance:0},{x:boss.x,distance:0}];
    for (const [i,actor] of [player,boss].entries()) {
      const step = this.steps[i];
      const distance = Math.abs(actor.x-step.x);
      step.x = actor.x;
      const moving = i===0 ? actor.grounded && !actor.action && Math.abs(actor.vx)>25 : !actor.y && actor.move;
      if (!moving || distance>40) continue;
      const running = Math.abs(actor.vx)>205;
      const stride = i===0 ? running?76:57 : 56;
      step.distance += distance;
      if (step.distance < stride) continue;
      step.distance %= stride;
      this.play({type:i===0?'footPlayer':'footBoss',x:actor.x,running});
    }
  }
}
