import { COMBAT_VERSION, Fight, STEP, phases, upgradeOptions } from './combat.js';
import { Bandit, strategies } from './learning.js';
import { Duelist, fightRecord, presets, policies } from './simulation.js';
import { ArenaArt, attackName, graphicsPresets } from './art.js';
import { Sound, audioChannels, readAudioSettings } from './audio.js';
import { renderLab } from './research.js';
import { buttons as padButtons, GamepadInput } from './gamepad.js';
import { OpeningCinematic, openingSeenKey } from './opening.js';

const el = id => document.getElementById(id);
const stage = el('stage');
const panel = el('panel');
const overlay = el('overlay');
const lab = el('lab');
const art = new ArenaArt(el('arena'));
const frameRate = el('frame-rate');
const keys = new Set();
const just = new Set();
const gamepad = new GamepadInput();
const boundKeys = new Set(['KeyA','KeyD','ArrowDown','ArrowUp','KeyS','KeyW','Space','KeyJ','KeyK','ShiftLeft','KeyL','KeyQ','KeyR','Escape','Slash']);
const STORAGE = 'souls-boss-v1';
const reducedDefault = matchMedia('(prefers-reduced-motion: reduce)').matches;
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}; } catch {}
preferences.best = Number.isSafeInteger(preferences.best) ? Math.max(0,preferences.best) : 0;
preferences.audio = readAudioSettings(preferences.audio,preferences.volume);
delete preferences.volume;
preferences.reduced ??= reducedDefault;
preferences.graphics = Object.hasOwn(graphicsPresets,preferences.graphics) ? preferences.graphics : 'ultra';
art.setQuality(preferences.graphics);
preferences.human = Array.isArray(preferences.human) ? preferences.human.slice(-50) : [];
let model = new Bandit(preferences.model);
const sound = new Sound(preferences.audio);
const opening = new OpeningCinematic(el('opening'),sound);
let openingSeen = false;
try { openingSeen = localStorage.getItem(openingSeenKey)==='1'; } catch {}
let mode = 'adaptive', style = 'balanced', simPolicy = 'adaptive', state = 'home', dialog = null;
let fight, pilot, ending, report, dataRequest;
const previousPose = {step:0,shots:new WeakMap()};
let frameWindow = null, renderedFrames = 0;
let labKind = 'benchmark', labStyle = 'all';
let level = 1, build = {}, seed = 1, accumulator = 0, ticker = 0, visualTime = 0;
let feedback = '', feedbackUntil = 0, lastFocus;
const held = (...codes) => codes.some(code => keys.has(code));
const pressed = (...codes) => codes.some(code => just.has(code));
const keyboardAim = () => Number(held('ArrowUp','KeyW'))-Number(held('ArrowDown','KeyS'));
const keyboardMove = () => held('KeyA') && held('KeyD') ? lastDirection :
  Number(held('KeyD'))-Number(held('KeyA'));
let lastDirection=0, jumpDrop=false, lightAim=0, heavyAim=0, dashDirection=0;

function save() {
  preferences.model = model.save();
  try { localStorage.setItem(STORAGE,JSON.stringify(preferences)); } catch {}
  el('best').textContent = preferences.best ? 'Lv. '+preferences.best : '—';
}

function nav(view) {
  for (const button of document.querySelectorAll('.masthead nav button')) {
    button.classList.toggle('nav-active',button.dataset.action===view);
  }
}

function leaveFullscreen() {
  if (document.fullscreenElement === stage) document.exitFullscreen().catch(()=>{});
}

function screen(next) {
  const fullscreenView = next === 'fight' || next === 'cinematic';
  const enteringFight = fullscreenView && state !== 'fight' && state !== 'cinematic';
  state = next;
  const inLab = next === 'lab';
  stage.hidden = inLab;
  lab.hidden = !inLab;
  el('home').hidden = next !== 'home';
  el('hud').hidden = next !== 'fight';
  nav(inLab ? 'lab' : 'play-nav');
  if (next === 'cinematic') sound.setScene('cinematic');
  if (!fullscreenView) {
    leaveFullscreen();
    sound.setScene(inLab ? 'lab' : 'menu');
  } else if (enteringFight && document.fullscreenEnabled &&
    !document.fullscreenElement && navigator.userActivation?.isActive !== false) {
    stage.requestFullscreen().then(()=>{
      if (state !== 'fight' && state !== 'cinematic') leaveFullscreen();
    }).catch(()=>{});
  }
}

function home() {
  fight = pilot = ending = null;
  keys.clear();
  just.clear();
  close();
  screen('home');
}

function open(name, html, cls = '') {
  if (overlay.hidden) lastFocus = document.activeElement;
  dialog = name;
  sound.setPaused(state==='fight' && !ending);
  overlay.hidden = false;
  panel.className = 'panel '+cls;
  panel.innerHTML = html;
  panel.setAttribute('aria-label',panel.querySelector('h2')?.textContent || 'Game dialog');
  const controllerDefault = document.documentElement.classList.contains('using-controller')
    && panel.querySelector('button:not(:disabled)');
  (controllerDefault || panel).focus();
  gamepad.clear();
  just.clear();
}

function close() {
  dialog = null;
  gamepad.clear();
  sound.setPaused(false);
  overlay.hidden = true;
  if (lastFocus instanceof HTMLElement && lastFocus.isConnected) lastFocus.focus();
  lastFocus = null;
}

const button = (action, label, primary = false) => '<button class="'+(primary?'primary':'secondary')+'" data-action="'+action+'">'+label+'</button>';
const buttons = (...items) => '<div class="dialog-buttons">'+items.join('')+'</div>';
const eyebrow = name => '<p class="eyebrow"><span></span>'+name+'</p>';

function start(newRun = false, chosenSeed) {
  if (newRun) { level = 1; build = {}; seed = chosenSeed ?? Math.floor(Math.random()*4294967296); }
  const simulated = mode === 'simulation';
  const policy = simulated ? simPolicy : mode;
  fight = new Fight({ seed: (seed ^ Math.imul(level,2654435761)) >>> 0, level, build, policy,
    model: simulated ? (newRun || !fight ? new Bandit() : fight.model) : model, timed: simulated });
  pilot = simulated ? new Duelist(style,seed ^ 43987 ^ level) : null;
  ending = null;
  accumulator = 0;
  snapshotPose(fight);
  resetFrameRate();
  feedback = '';
  feedbackUntil = 0;
  keys.clear();
  just.clear();
  art.resetEffects();
  close();
  if (newRun && !simulated && !openingSeen) {
    screen('cinematic');
    opening.play(preferences.reduced,()=>{
      openingSeen = true;
      try { localStorage.setItem(openingSeenKey,'1'); } catch {}
      enterFight();
    });
    return;
  }
  enterFight();
}

function enterFight() {
  keys.clear();
  just.clear();
  gamepad.clear();
  screen('fight');
  sound.beginFight();
  if (!pilot) preferences.best = Math.max(level,preferences.best);
  save();
  hud();
}

function selectMode(value) {
  mode = value;
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',String(b.dataset.mode === value));
  el('mode-description').textContent = {
    adaptive:'The Sovereign learns from your combat behavior.',
    fixed:'Fight the Sovereign’s fixed tactical repertoire.',
    simulation:'Watch a simulated duelist fight the Sovereign.'
  }[value];
  el('start').firstElementChild.textContent = value === 'simulation' ? 'Set Up Duel' : 'Start Game';
}

function pause() {
  if (state !== 'fight' || ending) return;
  open('pause',eyebrow('The Ruined Cathedral')+'<h2>Paused</h2>'+buttons(button('resume','Resume',true),
    button('restart','Restart'),button('controls','Controls'),button('settings','Audio Settings'),
    button('lab','Research Lab'),button('home','Main Menu')));
}

document.addEventListener('fullscreenchange',()=>{
  if (!document.fullscreenElement && !dialog) pause();
});

function controls() {
  if (ending) return;
  const rows = [
    ['Move','A / D','Left stick or D-pad'],
    ['Jump / double jump','Space','✕'],
    ['Drop through platforms','↓ + Space','Down + ✕'],
    ['Aim airborne strikes','↑ / ↓','Up / Down'],
    ['Light / combo','J / LMB','R1'],
    ['Heavy attack','K','R2'],
    ['Dodge / dash','Left Shift','○'],
    ['Block','Hold L / RMB','Hold L1'],
    ['Perfect parry','Tap L / RMB','Tap L2'],
    ['Heal','Q','□'],
    ['Pause / resume','Esc','OPTIONS'],
    ['Show controls','?','△'],
    ['Retry after defeat','R','✕ on Retry']
  ];
  open('controls','<h2>Controls</h2><div class="table-scroll"><table class="control-bindings"><thead>'+
    '<tr><th scope="col">Action</th><th scope="col">Keyboard / mouse</th><th scope="col">PlayStation</th></tr></thead><tbody>'+
    rows.map(([label,keyboard,pad])=>'<tr><th scope="row">'+label+'</th><td>'+keyboard+'</td><td>'+pad+'</td></tr>').join('')+
    '</tbody></table></div><p>Tap parry just before impact. Evade dashed amber hazards. Attack close to a staggered boss for a critical counter. Use the stick or D-pad in menus, ✕ to confirm and ○ to go back.</p>'+
    buttons(button('back','Back',true)));
}

function settings() {
  if (ending) return;
  const quality = Object.keys(graphicsPresets).map(name=>
    '<option value="'+name+'" '+(preferences.graphics===name?'selected':'')+'>'+name[0].toUpperCase()+name.slice(1)+'</option>'
  ).join('');
  const mixers = audioChannels.map(([key,label]) =>
    '<label class="setting">'+label+' <input data-audio="'+key+'" type="range" min="0" max="1" step=".01" value="'+
    preferences.audio[key]+'"></label>').join('');
  open('settings','<h2>Settings</h2><label class="setting">Graphics quality <select id="graphics-quality">'+quality+
    '</select></label>'+mixers+'<label class="setting">Mute all audio <input data-audio="muted" type="checkbox" '+
    (preferences.audio.muted?'checked':'')+'></label><label class="setting">Reduced motion <input type="checkbox" id="reduced" '+
    (preferences.reduced?'checked':'')+'></label><p><a class="audio-credits" href="assets/audio/CREDITS.txt" target="_blank" rel="noopener">Audio credits</a></p>'+
    '<p>Reset the adaptive model saved on this device.</p>'+
    buttons(button('reset-prompt','Reset Learning'),button('back','Back',true)));
}

function simulation() {
  open('simulation','<h2>AI vs AI</h2><p>Choose how the simulated wanderer fights and which boss policy to watch.</p>'+
    '<label class="setting">Opponent style <select id="sim-style">'+presets.map(s=>'<option '+(s===style?'selected ':'')+'value="'+s+'">'+s[0].toUpperCase()+s.slice(1)+'</option>').join('')+
    '</select></label><label class="setting">Boss policy <select id="sim-policy">'+policies.map(p=>'<option '+(p===simPolicy?'selected ':'')+'value="'+p+'">'+p[0].toUpperCase()+p.slice(1)+'</option>').join('')+
    '</select></label><label class="setting">Seed (optional) <input id="sim-seed" type="number" min="0" max="4294967295" step="1" placeholder="Random"></label>'+
    buttons(button('simulate','Watch Duel',true),button('back','Back')));
}

function showLab() {
  if (state === 'fight' && fight.status === 'fight') {
    open('leave','<h2>Leave this duel?</h2><p>The current fight will end.</p>'+buttons(button('lab-confirm','Open Research Lab',true),button('back','Back')));
    return;
  }
  enterLab();
}

function enterLab() {
  home();
  screen('lab');
  const embedded = el('offline-benchmark');
  if (embedded) {
    report ??= JSON.parse(embedded.textContent);
    refreshLab();
    return;
  }
  refreshLab();
  dataRequest ??= fetch('assets/benchmark.json').then(response => {
    if (!response.ok) throw new Error('Could not fetch benchmark');
    return response.json();
  }).then(data => { report = data; }).catch(() => { report = false; }).finally(() => { if (state==='lab') refreshLab(); });
}

function refreshLab() {
  renderLab(lab,{ report: report ?? null, kind: labKind, style: labStyle, human: preferences.human.filter(row => row.combatVersion === COMBAT_VERSION) });
}

function exportHuman() {
  const data = { schema:1, source:'local human gameplay', fights:preferences.human };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'souls-boss-human-telemetry.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function progress(key) {
  const options = upgradeOptions(level,build);
  if (options.length && !options.some(u=>u.key===key)) return;
  if (key) build[key] = (build[key] || 0) + 1;
  level++;
  sound.play({type:'levelUp'});
  start();
}

function showOutcome() {
  let html;
  if (ending.kind === 'victory') {
    html = eyebrow('The Hollow Sovereign has fallen')+'<h2>BOSS DEFEATED</h2><h3>LEVEL UP</h3><p>Choose an upgrade for Level '+(level+1)+'. Health, stamina, and healing charges are restored.</p>';
    const options = upgradeOptions(level,build);
    html += options.length ? '<div class="upgrades">'+options.map(u=>'<button data-action="upgrade" data-upgrade="'+u.key+'"><b>'+u.name+'</b><small>'+u.detail+'</small></button>').join('')+'</div>' :
      buttons(button('advance','Next Level',true));
    html += buttons(button('home','Main Menu'));
  } else {
    const timeout = ending.kind === 'timeout';
    html = eyebrow(mode === 'simulation' ? 'Simulated duel' : 'The Sovereign endures')+'<h2>'+(timeout?'TIME EXPIRED':'YOU DIED')+'</h2>'+
      '<p>Boss Level '+level+(mode === 'simulation' ? '' : ' · Personal best Level '+preferences.best)+'</p>'+
      buttons(button('restart','Retry',true),button('home','Main Menu'));
  }
  open('outcome',html,ending.kind);
  if (ending.kind === 'defeat') sound.play({type:'defeatTitle'});
}

function updateBar(id,value,max) {
  const bar = el(id);
  const rounded = Math.ceil(value);
  if (bar.getAttribute('aria-valuenow') === String(rounded) && bar.getAttribute('aria-valuemax') === String(max)) return;
  bar.setAttribute('aria-valuemin','0');
  bar.setAttribute('aria-valuemax',String(max));
  bar.setAttribute('aria-valuenow',String(rounded));
  bar.firstElementChild.style.transform = 'scaleX('+value/max+')';
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function hud() {
  const { player:p,boss:b } = fight;
  updateBar('player-health',p.hp,p.maxHp);
  updateBar('player-stamina',p.stamina,p.maxStamina);
  updateBar('boss-health',b.hp,b.maxHp);
  setText(el('player-hp'),Math.ceil(p.hp)+' / '+p.maxHp);
  const charges = el('charges');
  if (charges.dataset.value !== String(p.charges)) {
    charges.dataset.value = p.charges;
    charges.setAttribute('aria-label',p.charges+' healing charges');
    charges.innerHTML=Array.from({length:3},(_,i)=>'<i class="'+(i>=p.charges?'empty':'')+'"></i>').join('');
  }
  setText(el('level'),'Level '+level);
  setText(el('mode'),mode==='adaptive'?'Adaptive Mode':mode==='fixed'?'Classic Mode':'AI vs AI · '+simPolicy);
  setText(el('phase'),phases[b.phase-1]);
  updateBar('boss-posture',b.posture,b.maxPosture);
  const posture = el('boss-posture');
  const broken = String(Boolean(b.broken));
  if (posture.dataset.broken !== broken) posture.dataset.broken = broken;
  const notice = el('attack-notice');
  const spec = b.action?.spec;
  const danger = spec?.shock || (spec?.fire && spec.fire !== 'blade') || spec?.wave;
  const dangerFlag = String(Boolean(danger));
  if (notice.dataset.danger !== dangerFlag) notice.dataset.danger = dangerFlag;
  const warning = danger ? ' · Evade' : spec?.fire === 'blade' ? ' · Parryable' : '';
  setText(notice,b.broken ? (b.criticalUsed ? 'Posture broken' : 'Posture broken · Attack for critical') :
    b.action ? attackName(b.action.name)+warning : '');
  setText(el('feedback'),visualTime<feedbackUntil?feedback:'');
}

function react(event) {
  art.add(event);
  sound.play(event);
  const message = { parry:'Perfect parry', postureBreak:feedback === 'Perfect parry' && visualTime < feedbackUntil ? 'Perfect parry · Posture broken' : 'Posture broken', critical:'Critical counter',
    phase:phases[event.phase-1], heal:'Health restored', victory:'Boss defeated' }[event.type];
  if (message) { feedback = message; feedbackUntil = visualTime+1; }
}

function input() {
  const pad = gamepad.combat();
  const keyboardBlock = held('KeyL','Mouse2');
  const jump=pressed('Space');
  const dash=pressed('ShiftLeft');
  const light=pressed('KeyJ','Mouse0');
  const heavy=pressed('KeyK');
  const controls = {
    move:keyboardMove() || pad.move,
    block:keyboardBlock || pad.block, guardOnly:pad.block && !keyboardBlock,
    parry:pressed('KeyL','Mouse2') || pad.parry,
    jump:jump || pad.jump, jumpHeld:held('Space') || pad.jumpHeld,
    drop:jump ? jumpDrop : pad.drop || (pad.jump && keyboardAim()<0),
    aim:heavy ? heavyAim : pad.heavy ? pad.aim : light ? lightAim : pad.aim,
    light:light || pad.light, heavy:heavy || pad.heavy,
    dash:dash || pad.dash, dashDirection:(dash ? dashDirection : pad.dashDirection) || undefined,
    heal:pressed('KeyQ') || pad.heal
  };
  just.clear();
  return controls;
}

function menuControls(direction, confirm) {
  const area = dialog ? panel : document.querySelector('.shell');
  const choices = [...area.querySelectorAll('button:not(:disabled), a[href], select:not(:disabled), input:not(:disabled)')]
    .filter(item=>item.getClientRects().length);
  const current = document.activeElement;
  const index = choices.indexOf(current);
  const fallback = !dialog && state==='home' && choices.includes(el('start')) ? el('start') : choices[0];
  if (direction) {
    const horizontal = direction==='left' || direction==='right';
    const delta = direction==='up' || direction==='left' ? -1 : 1;
    if (horizontal && index>=0 && current instanceof HTMLSelectElement) {
      const next = Math.min(current.options.length-1,Math.max(0,current.selectedIndex+delta));
      if (next !== current.selectedIndex) {
        current.selectedIndex = next;
        current.dispatchEvent(new Event('change',{bubbles:true}));
      }
    } else if (horizontal && index>=0 && current instanceof HTMLInputElement && current.type==='range') {
      if (delta<0) current.stepDown();
      else current.stepUp();
      current.dispatchEvent(new Event('input',{bubbles:true}));
    } else {
      (index<0 ? fallback : choices[(index+delta+choices.length)%choices.length])?.focus();
    }
  } else if (confirm) {
    const target = index<0 ? fallback : current;
    target?.focus();
    target?.click();
  }
}

function pollGamepad(now) {
  if (document.hidden) return;
  gamepad.poll();
  if (!gamepad.connected) return;

  if (gamepad.pressed) document.documentElement.classList.add('using-controller');
  if (state==='cinematic') {
    if (gamepad.hit(padButtons.cross) || gamepad.hit(padButtons.circle) || gamepad.hit(padButtons.options)) opening.finish();
    return;
  }
  if (gamepad.hit(padButtons.options) && state==='fight' && !ending) {
    if (dialog==='pause') close();
    else pause();
    return;
  }

  if (dialog || state!=='fight') {
    if (gamepad.hit(padButtons.circle)) {
      if (dialog==='outcome') return;
      if (dialog==='pause') close();
      else if (dialog && state==='fight') pause();
      else if (dialog) close();
      else if (state==='lab') home();
      return;
    }
    const direction = gamepad.menuDirection(now);
    if (direction) document.documentElement.classList.add('using-controller');
    const confirm = gamepad.hit(padButtons.cross);
    if (direction || confirm) menuControls(direction,confirm);
  } else if (!ending && gamepad.hit(padButtons.triangle) && !pilot) {
    controls();
  } else if (!ending && !pilot) {
    gamepad.enqueueCombat();
  }
}

document.addEventListener('pointerdown', event=>{
  if (event.isTrusted) {
    document.documentElement.classList.remove('using-controller');
    sound.ready();
  }
}, {capture:true, passive:true});
function checkpointLearning() {
  if (fight?.policy === 'adaptive' && fight.model === model &&
      model.updates !== preferences.model?.updates) save();
}

document.addEventListener('visibilitychange',()=>{
  sound.setHidden(document.hidden);
  resetFrameRate();
  ticker=0;
  if (document.hidden) checkpointLearning();
});
window.addEventListener('pagehide',checkpointLearning);

document.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  sound.ready();
  if (target.dataset.mode) { selectMode(target.dataset.mode); return; }
  switch(target.dataset.action) {
    case 'play-nav': if (state === 'lab') home(); break;
    case 'home': home(); break;
    case 'start': if (mode === 'simulation') simulation(); else start(true); break;
    case 'simulate': {
      const field = el('sim-seed');
      if (!field.reportValidity()) return;
      style = el('sim-style').value;
      simPolicy = el('sim-policy').value;
      start(true, field.value === '' ? undefined : field.valueAsNumber);
      break;
    }
    case 'pause': pause(); break;
    case 'resume': close(); break;
    case 'restart': start(); break;
    case 'settings': if (state === 'lab') home(); settings(); break;
    case 'controls': if (state === 'lab') home(); controls(); break;
    case 'back': if (state === 'fight') pause(); else close(); break;
    case 'lab': showLab(); break;
    case 'lab-confirm': enterLab(); break;
    case 'lab-benchmark': labKind = 'benchmark'; refreshLab(); break;
    case 'lab-human': labKind = 'human'; refreshLab(); break;
    case 'export': exportHuman(); break;
    case 'upgrade': progress(target.dataset.upgrade); break;
    case 'advance': progress(null); break;
    case 'reset-prompt':
      open('reset','<h2>Reset learning?</h2><p>The Sovereign will start with fresh tactical weights.</p>'+buttons(button('reset','Reset Learning',true),button('settings','Cancel')));
      break;
    case 'reset':
      model = new Bandit();
      if (fight && mode !== 'simulation') { fight.model = model; fight.decision = null; }
      save();
      settings();
      break;
  }
});
document.addEventListener('input',event => {
  const channel = event.target.dataset.audio;
  if (channel) {
    preferences.audio[channel] = channel==='muted' ? event.target.checked : Number(event.target.value);
    sound.setSettings(preferences.audio);
    save();
  }
  if (event.target.id === 'reduced') { preferences.reduced = event.target.checked; save(); }
});
document.addEventListener('change',event => {
  if (event.target.id === 'lab-style') { labStyle = event.target.value; refreshLab(); el('lab-style').focus(); }
  if (event.target.id === 'graphics-quality' && Object.hasOwn(graphicsPresets,event.target.value)) {
    preferences.graphics=event.target.value;
    art.setQuality(preferences.graphics);
    resetFrameRate();
    save();
  }
});
window.addEventListener('keydown',event => {
  if (event.isTrusted && !event.repeat) {
    document.documentElement.classList.remove('using-controller');
    sound.ready();
  }
  if (event.code === 'Tab' && dialog) {
    const items = [...panel.querySelectorAll('button:not(:disabled),select,input,a[href]')];
    if (!items.length) return;
    if (event.shiftKey && (document.activeElement===items[0] || document.activeElement===panel)) {
      event.preventDefault(); items.at(-1).focus();
    } else if (!event.shiftKey && document.activeElement===items.at(-1)) {
      event.preventDefault(); items[0].focus();
    }
  }
  if (event.repeat && event.code !== 'Tab') { if (state==='fight' && !dialog && boundKeys.has(event.code)) event.preventDefault(); return; }
  if (event.code === 'Escape') {
    if (state==='cinematic') opening.finish();
    else if (dialog === 'pause') close();
    else if (dialog && !ending) { if (state==='fight') pause(); else close(); }
    else if (state==='fight') pause();
    else if (state==='lab') home();
    return;
  }
  if (event.code === 'KeyR' && dialog === 'outcome' && ending.kind !== 'victory') { start(); return; }
  if (event.code === 'Slash' && state !== 'lab' && !ending && (!dialog || dialog==='pause')) { event.preventDefault(); controls(); return; }
  if (state==='fight' && !dialog && !ending && boundKeys.has(event.code)) {
    event.preventDefault();
    keys.add(event.code);
    just.add(event.code);
    if (event.code==='KeyA' || event.code==='KeyD') lastDirection=event.code==='KeyA' ? -1 : 1;
    if (event.code==='Space') jumpDrop=keyboardAim()<0;
    if (event.code==='KeyJ') lightAim=keyboardAim();
    if (event.code==='KeyK') heavyAim=keyboardAim();
    if (event.code==='ShiftLeft') dashDirection=keyboardMove();
  }
});
window.addEventListener('keyup',event=>keys.delete(event.code));
stage.addEventListener('pointerdown',event => {
  if (state!=='fight' || dialog || ending || event.target.closest('button') || ![0,2].includes(event.button)) return;
  event.preventDefault();
  keys.add('Mouse'+event.button);
  just.add('Mouse'+event.button);
  if (event.button===0) lightAim=keyboardAim();
});
window.addEventListener('pointerup',event=>keys.delete('Mouse'+event.button));
stage.addEventListener('contextmenu',event=>event.preventDefault());
window.addEventListener('blur',()=>{ keys.clear(); just.clear(); gamepad.blur(); });

function snapshotPose({player, boss, projectiles}) {
  previousPose.playerX=player.x;
  previousPose.playerY=player.y;
  previousPose.bossX=boss.x;
  previousPose.bossY=boss.y;
  previousPose.step++;
  for (const shot of projectiles) {
    let point=previousPose.shots.get(shot);
    if (!point) previousPose.shots.set(shot,point={});
    point.x=shot.x;
    point.y=shot.y;
    point.step=previousPose.step;
  }
}

function resetFrameRate() {
  frameWindow=null;
  renderedFrames=0;
  setText(frameRate,'— FPS');
}

function measureFrameRate(now) {
  if (frameWindow===null) {
    frameWindow=now;
    return;
  }
  renderedFrames++;
  const elapsed=now-frameWindow;
  if (elapsed>=1000) {
    setText(frameRate,Math.round(1000*renderedFrames/elapsed)+' FPS');
    frameWindow=now;
    renderedFrames=0;
  }
}

function advanceFight(dt) {
  let stepped=false;
  if (state === 'fight' && !dialog && !ending) {
    accumulator += dt;
    while (accumulator >= STEP && !ending) {
      snapshotPose(fight);
      stepped=true;
      const frozen = fight.freeze > 0;
      if (frozen) fight.tick();
      else fight.tick(pilot ? pilot.input(fight) : input());
      accumulator -= STEP;
      for (const event of fight.drain()) react(event);
      if (!frozen) sound.motion(fight);
      if (fight.status !== 'fight') {
        ending ={ kind:fight.status, elapsed:0 };
        if (!pilot) {
          preferences.human.push(fightRecord(fight,'human'));
          preferences.human = preferences.human.slice(-50);
          save();
        }
      }
    }
  }
  if (state === 'fight') {
    if (ending && !dialog) {
      ending.elapsed += dt;
      if (ending.elapsed >= (ending.kind==='victory'?1.4:1.16)) showOutcome();
    }
    if (stepped || ending) hud();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  pollGamepad(now);
  const dt = Math.min(.10, (now-(ticker || now))/1000);
  ticker = now;
  if (!dialog || state==='home') visualTime += dt;
  if (state==='cinematic') opening.update(now);
  advanceFight(dt);
  if (state !== 'lab' && (state!=='cinematic' || opening.revealArena)) {
    const interpolate = state==='fight' && !dialog && !ending && fight.freeze <= 0;
    art.render(visualTime,fight,ending,(dialog && state!=='home') ? 0 : dt,preferences.reduced,state==='home',
      interpolate ? previousPose : null,Math.min(1,accumulator/STEP));
    if (state==='fight' && !document.hidden) measureFrameRate(now);
  }
}

art.imagesReady.then(() => { el('start').disabled = false; }).catch(() => {
  el('mode-description').textContent = 'Arena artwork could not load. Reload the game to retry.';
});
save();
requestAnimationFrame(frame);
