import test from 'node:test';
import assert from 'node:assert/strict';
import { Fight, moves, timings, upgradeOptions } from '../game/combat.js';
import { ARENA_LEFT, platforms } from '../game/arena.js';
import { fireMoves } from '../game/fire.js';
import { Bandit, Observations, features, rng, strategies } from '../game/learning.js';

function advance(fight, frames, input = {}) {
  for (let i = 0; i < frames; i++) fight.tick(input);
}

function practice() {
  const fight = new Fight();
  fight.nextTurn = Infinity;
  return fight;
}

test('movement observations reflect displacement after applying directional input', () => {
  const fight = practice();
  fight.player.x = ARENA_LEFT;
  fight.sample = .25;
  fight.tick({ move: -1 });
  assert.equal(fight.player.x, ARENA_LEFT);
  assert.equal(Math.abs(fight.observed.events.find(event => event.kind === 'advance').value), 0);
  assert.equal(fight.player.observedDirection, 0);

  advance(fight, 10, { move: 1 });
  assert.ok(fight.player.x > ARENA_LEFT);
  assert.equal(fight.player.observedDirection, 1);
});

test('movement accelerates and stops at arena bounds; two jumps and ground landing', () => {
  const fight = practice();
  const p = fight.player;
  const start = p.x;
  fight.tick({ move: 1 });
  assert.ok(p.x > start && p.vx < 332);
  advance(fight, 20, { move: 1 });
  assert.equal(p.vx, 332);
  fight.tick({ jump: true });
  advance(fight, 7);
  const lower = p.y;
  fight.tick({ jump: true });
  advance(fight, 8);
  assert.ok(p.y > lower && p.jumps === 2);
  const velocity = p.vy;
  fight.tick({ jump: true });
  assert.ok(p.vy < velocity);
  advance(fight, 60);
  assert.equal(p.y, 0);
  assert.equal(p.jumps, 0);
  advance(fight, 400, { move: -1 });
  assert.equal(p.x, 145);
});

test('dash spends stamina, has bounded invulnerability and respects cooldown', () => {
  const fight = practice();
  const p = fight.player;
  const start = p.x;
  fight.tick({ move: -1, dash: true });
  assert.equal(p.action.type, 'dash');
  assert.equal(p.stamina, 78);
  assert.ok(p.x < start);
  assert.equal(fight.hitPlayer(30, p.x+10), 'evade');
  advance(fight, 17);
  assert.equal(p.invulnerable, 0);
  assert.ok(p.dashCooldown > 0);
  fight.tick({ dash: true });
  assert.equal(p.action, null);
  assert.equal(fight.hitPlayer(30,p.x+10), 'hit');
  advance(fight, 135);
  assert.equal(p.stamina,p.maxStamina);
});

test('light combo chains through its buffer and heavy attacks hit once', () => {
  const fight = practice();
  const p = fight.player;
  const b = fight.boss;
  b.x = p.x+65;
  const start = b.hp;
  fight.tick({ light: true });
  advance(fight, 16);
  fight.tick({ light: true });
  advance(fight, 20);
  fight.tick({ light: true });
  advance(fight, 38);
  assert.equal(start-b.hp,65);
  const previous = b.hp;
  fight.tick({ heavy: true });
  advance(fight, 52);
  assert.equal(previous-b.hp,38);
  p.stamina=0;
  fight.tick({ heavy: true });
  assert.equal(p.action,null);
});

test('attack tells precede damage and recovery; tap guard parries while sustained guard chips', () => {
  const fight = practice();
  const {player:p,boss:b}=fight;
  b.x=p.x+66;
  const hp=p.hp;
  fight.startMove('slash');
  assert.equal(fight.drain()[0].type,'tell');
  advance(fight,28);
  assert.equal(p.hp,hp);
  fight.tick({ block:true });
  advance(fight,3,{block:true});
  assert.ok(fight.drain().some(e=>e.type==='parry'));
  assert.equal(p.hp,hp);
  assert.ok(b.stun>.5);
  advance(fight,60);
  fight.tick({ block:true });
  advance(fight,15,{block:true});
  assert.equal(fight.hitPlayer(21,b.x),'guard');
  assert.equal(p.hp,hp-4);
});

test('healing is delayed, finite and capped', () => {
  const fight = practice();
  fight.player.hp=50;
  fight.tick({heal:true});
  advance(fight,30);
  assert.equal(fight.player.hp,50);
  advance(fight,34);
  assert.equal(fight.player.hp,93);
  for(let i=0;i<2;i++){
    fight.player.hp=100;
    fight.tick({heal:true});
    advance(fight,60);
    assert.equal(fight.player.hp,116);
  }
  fight.player.hp=20;
  fight.tick({heal:true});
  advance(fight,60);
  assert.equal(fight.player.hp,20);
});

test('defeat and victory stop combat; build and difficulty scaling retain finite caps', () => {
  const fight=practice();
  fight.player.hp=0;
  fight.tick();
  assert.equal(fight.status,'defeat');
  const time=fight.time;
  advance(fight,90);
  assert.equal(fight.time,time);
  const win=practice();
  win.boss.hp=0;
  win.tick();
  assert.equal(win.status,'victory');
  const late=new Fight({level:900,build:{vigor:1,breath:1}});
  assert.equal(late.player.hp,134);
  assert.equal(late.player.stamina,113);
  assert.equal(late.player.charges,3);
  assert.ok(late.boss.power<=1.65);
  assert.ok(late.boss.pace>=.8);
  assert.equal(upgradeOptions(1,{}).length,3);
  assert.equal(upgradeOptions(1,{vigor:7,edge:8,breath:6,resolve:5,flask:6,footwork:5}).length,0);
  for(const move of Object.values(moves)) assert.ok(move.wind*.8 >= .21 && move.recover*.8 >= .46);
});

test('context is bounded and expires, and per-arm estimates learn, explore and restore', () => {
  const observation=new Observations();
  for(let i=0;i<40;i++) observation.record(i/10,'attack');
  observation.record(3,'dash');
  const context=observation.context(4,999,{y:60,action:{type:'heal'}});
  assert.ok(context.every(v=>v>=0 && v<=1));
  assert.equal(context[1],1);
  assert.equal(context[11],1);
  assert.equal(context.length,features.length);
  assert.equal(observation.context(18,100,{y:0})[1],0);
  const bandit=new Bandit();
  for(let i=0;i<70;i++){
    bandit.learn(0,context,.85);
    bandit.learn(1,context,-.85);
  }
  assert.ok(bandit.estimates(context,[0,1])[0] > .75);
  assert.ok(bandit.estimates(context,[0,1])[1] < -.75);
  const random=rng(10);
  const offers=Array.from({length:400},()=>bandit.select(context,[0,1],random));
  assert.ok(offers.filter(offer=>offer.arm===0).length>340);
  assert.ok(offers.some(offer=>offer.arm===1 && offer.explored));
  const snapshot=JSON.parse(JSON.stringify(bandit.save()));
  assert.deepEqual(new Bandit(snapshot).save(),snapshot);
  assert.equal(new Bandit().updates,0);
  const legacy=new Bandit({updates:17,weights:strategies.map(()=>Array(12).fill(.2))});
  assert.equal(legacy.updates,17);
  assert.deepEqual(legacy.weights[0],[...Array(12).fill(.2),...Array(features.length-12).fill(0)]);
});

test('adaptive rewards come from observed combat and only adaptive fights update the model', () => {
  for(const policy of ['adaptive','fixed','random']){
    const model=new Bandit();
    const fight=new Fight({policy,model,seed:12});
    advance(fight,800);
    assert.ok(fight.log.length>0);
    assert.equal(model.updates,policy==='adaptive'?fight.log.length:0);
    for(const sample of fight.log){
      assert.ok(strategies[sample.arm]);
      assert.ok(sample.legal.includes(sample.arm));
      assert.equal(sample.reward,Math.max(-1,Math.min(1,(sample.dealt-.72*sample.taken+(sample.dealt?0:-.9))/42)));
      assert.equal(Boolean(sample.update),policy==='adaptive');
    }
  }
});

test('tap height, held height and jump buffering use the same fixed-step physics', () => {
  const tap = practice();
  const held = practice();
  tap.tick({jump:true,jumpHeld:false});
  held.tick({jump:true,jumpHeld:true});
  advance(tap,17,{jumpHeld:false});
  advance(held,17,{jumpHeld:true});
  assert.ok(held.player.y > tap.player.y+40);
  const f=practice();
  Object.assign(f.player,{grounded:false,y:5,vy:-428,jumps:2,coyote:0});
  f.tick({jump:true,jumpHeld:true});
  assert.equal(f.player.y,0);
  f.tick({jumpHeld:true});
  assert.ok(f.player.y>0 && f.player.jumps===1);
  const coyote=practice();
  Object.assign(coyote.player,{grounded:false,y:12,vy:-27,jumps:1,coyote:timings.coyote});
  coyote.tick({jump:true,jumpHeld:true});
  assert.equal(coyote.player.jumps,1);
  assert.ok(coyote.player.vy>590);
});

test('perfect parry chips boss health, breaks posture and enables exactly one critical', () => {
  const f=practice();
  const {player:p,boss:b}=f;
  b.x=p.x+87;
  const hp=b.hp;
  b.posture=70;
  f.startMove('slash');
  advance(f,26);
  f.tick({parry:true});
  advance(f,5);
  assert.equal(p.hp,p.maxHp);
  assert.equal(b.hp,hp-14);
  assert.ok(b.broken>1 && b.posture===100);
  assert.equal(b.action,null);
  assert.ok(f.events.some(e=>e.type==='parry') && f.events.some(e=>e.type==='postureBreak'));
  while(f.freeze>0) f.tick();
  f.tick({light:true});
  assert.equal(p.action.type,'critical');
  advance(f,24);
  assert.equal(b.hp,hp-14-64);
  assert.equal(f.events.filter(e=>e.type==='critical').length,1);
  assert.equal(b.criticalUsed,true);
  advance(f,92);
  assert.equal(b.posture,0);
  assert.equal(b.broken,0);
});

test('early taps expire, cooldown defeats spam, held guard blocks, and shockwaves cannot be parried', () => {
  const f=practice();
  const {player:p,boss:b}=f;
  b.x=p.x+78;
  f.tick({parry:true,block:true});
  advance(f,9,{block:true});
  assert.equal(p.parry,0);
  assert.ok(p.parryCooldown>=.25);
  f.tick();
  f.tick({parry:true,block:true});
  assert.equal(p.parry,0);
  advance(f,24,{block:true});
  assert.equal(p.parry,0);
  assert.equal(f.hitPlayer(22,b.x),'guard');
  assert.equal(b.hp,b.maxHp);
  const shock=practice();
  shock.tick({parry:true});
  assert.equal(shock.hitPlayer(24,shock.boss.x,false),'hit');
  assert.equal(shock.boss.hp,shock.boss.maxHp);
  const context=f.observed.context(f.time,78,p);
  for (const key of ['parries','blocked','guardTime','missedParries']) assert.ok(context[features.indexOf(key)]>0);
});

test('dash buffers through recovery and a strike cannot hit twice', () => {
  const f=practice();
  f.boss.x=f.player.x+81;
  const hp=f.boss.hp;
  f.tick({heavy:true});
  advance(f,13);
  assert.equal(f.boss.hp,hp,'wind-up is outside the damage window');
  while(f.player.action.t < .34 || f.freeze>0) f.tick();
  assert.equal(f.boss.hp,hp-38);
  f.tick({dash:true,move:-1});
  advance(f,7);
  assert.equal(f.player.action.type,'dash');
  assert.equal(f.boss.hp,hp-38);
});


test('one-way platforms allow ascent, transfer, aerial dash and drop-through', () => {
  const f=practice();
  const [west,choir]=platforms;
  const {player:p}=f;
  p.x=west.right-36;
  f.tick({jump:true,jumpHeld:true});
  advance(f,19,{jumpHeld:true});
  assert.ok(p.y>west.y);
  assert.equal(p.platform,null);
  advance(f,52,{jumpHeld:true});
  assert.equal(p.platform,west);
  f.tick({jump:true,jumpHeld:true,move:1});
  advance(f,18,{jumpHeld:true,move:1});
  f.tick({jump:true,jumpHeld:true,move:1});
  advance(f,1,{jumpHeld:true,move:1});
  f.tick({dash:true,move:1,jumpHeld:true});
  assert.equal(p.airDash,true);
  advance(f,18,{move:-1,jumpHeld:true});
  advance(f,31,{jumpHeld:true});
  assert.equal(p.platform,choir);
  assert.equal(p.airDash,false);
  f.tick({jump:true,drop:true});
  assert.ok(p.y<choir.y);
  assert.equal(p.platform,null);
  advance(f,55);
  assert.equal(p.y,0);
});

test('airborne up and down attacks connect at their own vertical ranges', () => {
  for (const aim of [-1,1]) {
    const f=practice();
    const {player:p,boss:b}=f;
    Object.assign(p,{grounded:false,y:aim>0?38:240,vy:105});
    Object.assign(b,{x:p.x+34,y:aim>0?207:0});
    f.updateBoss=()=>{};
    f.tick({light:true,aim});
    assert.equal(p.action.aerialAim,aim>0?'up':'down');
    const hp=b.hp;
    advance(f,16,{jumpHeld:true});
    assert.ok(b.hp<hp);
  }
});

test('phases unlock fire at health boundaries and play transitions before attacking', () => {
  const f=practice();
  f.boss.hp=Math.floor(f.boss.maxHp*.65);
  f.tick();
  assert.equal(f.boss.phase,2);
  assert.ok(f.boss.phaseTime>0);
  f.boss.hp=Math.floor(f.boss.maxHp*.30);
  advance(f,70);
  assert.equal(f.boss.phase,3);
  assert.deepEqual(f.events.filter(e=>e.type==='phase').map(e=>e.phase),[2,3]);
  assert.equal(f.boss.action,null);
});

test('bandit learns on terrain observations and migrates eighteen-feature saves', () => {
  const observation=new Observations();
  for (const kind of ['west','choir','choir','east','air','ground']) observation.record(1,'terrain',kind);
  for (const pattern of [1,1,4]) observation.record(1,'attack',pattern);
  observation.record(1,'platformLand');
  const context=observation.context(2,180,{grounded:true,y:0});
  const values=Object.fromEntries(features.map((name,i)=>[name,context[i]]));
  assert.deepEqual([values.platformLandings,values.airTime,values.choirTime,values.groundTime,values.repeatedAttack],
    [.2,1/6,1/3,1/6,.5]);
  const saved={ updates:7,weights:strategies.map(()=>Array(18).fill(.1)) };
  const bandit=new Bandit(saved);
  assert.deepEqual(bandit.weights[0],[...Array(18).fill(.1),...Array(features.length-18).fill(0)]);
  bandit.learn(0,context,.9);
  assert.ok(bandit.weights[0][features.indexOf('choirTime')]>0);
});

test('each fire attack telegraphs, hits an exposed player and has an escape route', () => {
  const setups={
    infernalWave:{ x:720,bossX:480,dodge:(f)=>({jump:f.boss.action?.t>1.03,jumpHeld:true}) },
    eruption:{ x:720,bossX:480,dodge:()=>({move:1}) },
    barrage:{ x:720,bossX:480,dodge:()=>({move:-1,dash:true,jump:true,jumpHeld:true}) },
    burningSword:{ x:720,bossX:615,dodge:()=>({move:1}) },
    meteors:{ x:545,bossX:390,dodge:()=>({move:1}) },
    crimsonLeap:{ x:720,bossX:480,dodge:()=>({move:1}) },
    hellfire:{ x:410,bossX:640,dodge:f=>({jump:f.boss.action?.t>.86 && !f.player.platform,jumpHeld:true}) },
    flameCounter:{ x:720,bossX:615,dodge:f=>({move:1,dash:f.boss.action?.t>.44}) }
  };
  for (const [name,spec] of Object.entries(fireMoves)) {
    const setup=setups[name];
    for (const escaping of [false,true]) {
      const f=practice();
      f.player.x=setup.x;
      f.boss.x=setup.bossX;
      f.boss.phase=spec.phase;
      f.startMove(name);
      assert.equal(f.drain()[0].type,'fireTell',name);
      const hp=f.player.hp;
      advance(f,22);
      assert.equal(f.player.hp,hp,name+' windup');
      for(let i=0;i<400 && f.boss.action;i++) f.tick(escaping ? setup.dodge(f) : {});
      assert.equal(f.boss.action,null,name+' recovery');
      assert.equal(f.player.hp===hp,escaping,name+(escaping?' escape':' damage'));
    }
  }
});
