import { Bandit, Observations, clamp, rng } from './learning.js';
import { ARENA_LEFT as LEFT, ARENA_RIGHT as RIGHT, landingPlatform, onPlatform } from './arena.js';
import { advanceFire, advanceFireShot, fireMoves, firePlan } from './fire.js';

export const WIDTH = 1440;
export const HEIGHT = 900;
export const FLOOR = 707;
export const STEP = 1 / 60;
export const LIMIT = 75;
export const COMBAT_VERSION = 4;
export const phases = ['Guardian', 'Infernal Sovereign', 'Abyssal Wrath'];
export const timings = Object.freeze({ jumpBuffer: .105, coyote: .095, attackBuffer: .17,
  dashBuffer: .12, guardBuffer: .10, parry: .12, parryRecovery: .30 });
const direction = n => Math.sign(n) || 1;
const approach = (value, target, delta) => value + clamp(target - value, -delta, delta);
const groundRunSpeed = 332;

export const moves = {
  slash:   { label: 'Crescent Cut', wind: .49, live: .17, recover: .62, reach: 155, top: 108, damage: 22, cuts: [0], pose: 'slash' },
  smash:   { label: 'Gravefall', wind: .69, live: .2, recover: .77, reach: 148, top: 210, damage: 32, cuts: [0], pose: 'overhead', vault: true },
  combo:   { label: 'Royal Requiem', wind: .43, live: .82, recover: .82, reach: 138, top: 115, damage: 15, cuts: [0, .34, .68], pose: 'slash', rush: 145 },
  thrust:  { label: 'Ashen Pursuit', wind: .43, live: .32, recover: .66, reach: 135, top: 87, damage: 25, cuts: [0], pose: 'thrust', rush: 715 },
  slam:    { label: 'Falling Crown', wind: .76, live: .23, recover: .88, reach: 218, top: 48, damage: 33, cuts: [0], pose: 'slam', drift: 310, shock: true },
  wave:    { label: 'Profane Wake', wind: .73, live: .24, recover: .79, reach: 105, top: 90, damage: 22, cuts: [0], pose: 'overhead', wave: { speed: 500, up: 55 } },
  guard:   { label: 'Iron Vigil', wind: .27, live: .64, recover: .61, reach: 0, damage: 0, cuts: [], pose: 'guard', guard: true },
  riposte: { label: 'Broken Oath', wind: .42, live: .17, recover: .75, reach: 177, top: 135, damage: 29, cuts: [0], pose: 'thrust' },
  delay:   { label: 'False Coronation', wind: 1.02, live: .19, recover: .65, reach: 184, top: 110, damage: 30, cuts: [0], pose: 'slash', drift: 105 },
  ...fireMoves
};

const attackGroups = [
  ['slash', 'combo', 'thrust', 'burningSword'],
  ['guard', 'riposte', 'flameCounter'],
  ['delay', 'slash', 'eruption'],
  ['smash', 'slam', 'crimsonLeap', 'meteors'],
  ['infernalWave', 'barrage', 'hellfire', 'thrust']
];
const attacks = [
  { wind: .105, live: .105, end: .36, cost: 13, damage: 18, reach: 131 },
  { wind: .106, live: .11, end: .365, cost: 13, damage: 20, reach: 140 },
  { wind: .14, live: .13, end: .46, cost: 15, damage: 27, reach: 153 }
];
const heavy = { wind: .255, live: .145, end: .60, cost: 26, damage: 38, reach: 157 };
const critical = { wind: .195, live: .095, end: .58, cost: 0, damage: 64, reach: 146 };
const aerial = {
  up: { wind:.12, live:.14, end:.38, cost:15, damage:23, reach:79, low:70, top:200 },
  down: { wind:.13, live:.15, end:.40, cost:16, damage:26, reach:82, low:-126, top:46 }
};
const PLAYER_BODY = { halfWidth: 21, low: 10, high: 101 };
const BOSS_BODY = { halfWidth: 34, low: 10, high: 184 };

function intersects(x, y, dir, reach, low, high, target, body, radial = false) {
  const dx = (target.x - x) * dir;
  return (radial ? Math.abs(dx) - body.halfWidth < reach : dx + body.halfWidth > 0 && dx - body.halfWidth < reach) &&
    y + high > target.y + body.low && y + low < target.y + body.high;
}

export function activeBossCut(action) {
  const t = action.t - action.wind;
  const width = action.name === 'thrust' ? .26 : .115;
  return (action.spec.cuts ?? []).findIndex(cut => t >= cut && t < cut + width);
}

export const upgrades = [
  { key: 'vigor', name: 'Iron Pulse', detail: '+18 maximum health', cap: 7 },
  { key: 'edge', name: 'Silver Vow', detail: '+9% sword damage', cap: 8 },
  { key: 'breath', name: 'Pilgrim’s Breath', detail: '+13 maximum stamina', cap: 6 },
  { key: 'resolve', name: 'Ashen Resolve', detail: '+4 stamina per second', cap: 5 },
  { key: 'flask', name: 'Saint’s Mercy', detail: '+9 healing per charge', cap: 6 },
  { key: 'footwork', name: 'Spectral Step', detail: '−0.055 s dash cooldown', cap: 5 }
];

export function upgradeOptions(level, build) {
  const rotated = upgrades.map((_, i) => upgrades[(i + (level - 1) * 2) % upgrades.length]);
  return rotated.filter(u => (build[u.key] || 0) < u.cap).slice(0, 3);
}

export class Fight {
  constructor({ seed = 1, level = 1, policy = 'adaptive', model = new Bandit(), build = {}, timed = false } = {}) {
    this.random = rng(seed);
    Object.assign(this, { level, policy, model, build, timed });
    this.events = [];
    this.log = [];
    this.observed = new Observations();
    this.projectiles = [];
    this.time = 0;
    this.status = 'fight';
    this.freeze = 0;
    this.sample = 0;
    this.nextTurn = .92;
    this.lastMove = '';
    this.player = {
      x: 430, y: 0, vx: 0, vy: 0, facing: 1, jumps: 0, block: 0, parry: 0,
      maxHp: 116 + 18 * (build.vigor || 0), maxStamina: 100 + 13 * (build.breath || 0),
      charges: 3, dashCooldown: 0, invulnerable: 0, stun: 0, action: null, combo: 0,
      staminaDelay: 0, observedDirection: 0, landed: 0, platform: null, dropPlatform: null, airDash: false, hit: 0, damageDealt: 0, buffer: null, jumpBuffer: 0,
      dashBuffer: 0, dashDir: 0, guardBuffer: 0, guardHeld: false, parryCooldown: 0,
      parryPose: 0, counter: 0, grounded: true, coyote: timings.coyote, rising: 0, turning: 0
    };
    this.boss = {
      x: 990, y: 0, facing: -1, maxHp: Math.round(306 * (1 + Math.min(1.45, (level - 1) * .14))),
      power: 1 + Math.min(.65, (level - 1) * .065), pace: 1 - Math.min(.20, (level - 1) * .024),
      stun: 0, hit: 0, move: 0, vx: 0, action: null, damageDealt: 0, phase: 1,
      phaseTime: 0, posture: 0, maxPosture: 100, postureDelay: 0, broken: 0, criticalUsed: false
    };
    this.player.hp = this.player.maxHp;
    this.player.stamina = this.player.maxStamina;
    this.boss.hp = this.boss.maxHp;
  }

  emit(type, x = this.player.x, y = this.player.y, data = {}) {
    this.events.push({ type, x, y, ...data });
  }

  spend(cost) {
    if (this.player.stamina < cost) return false;
    this.player.stamina -= cost;
    this.player.staminaDelay = .55;
    return true;
  }

  observe(kind, value) {
    this.observed.record(this.time, kind, value);
  }

  react() {
    const a = this.boss.action;
    if (a && a.t < a.wind && !a.reacted) {
      a.reacted = true;
      this.observe('reaction', clamp(a.t / a.wind, 0, 1));
    }
  }

  playerAttack(type, combo = 0, aim = 0) {
    const p = this.player;
    const b = this.boss;
    const opening = b.broken > .22 && !b.criticalUsed && Math.abs(b.x-p.x) < 147 &&
      Math.abs(p.y-b.y) < 58 && (b.x-p.x)*p.facing > 0;
    const aerialAim = !opening && !p.grounded && aim ? (aim > 0 ? 'up' : 'down') : null;
    const spec = opening ? critical : aerialAim ? aerial[aerialAim] : type === 'heavy' ? heavy : attacks[combo];
    if (!this.spend(spec.cost)) return false;
    const counter = p.counter > 0 || opening;
    p.combo = combo;
    p.action = { type: opening ? 'critical' : type, t: 0, spec, hit: false, dir: p.facing, counter, aerialAim };
    p.counter = 0;
    if (opening) {
      b.criticalUsed = true;
      b.broken = Math.max(b.broken, .38);
    }
    this.observe('attack', aerialAim === 'up' ? 3 : aerialAim === 'down' ? 4 : type === 'heavy' ? 2 : 1);
    if (counter) this.observe('counter');
    return true;
  }

  playerTimers(input, dt) {
    const p = this.player;
    const hadParry = p.parry > 0;
    for (const timer of ['dashCooldown', 'invulnerable', 'stun', 'staminaDelay', 'parry',
      'landed', 'hit', 'jumpBuffer', 'dashBuffer', 'guardBuffer', 'parryCooldown',
      'parryPose', 'counter', 'coyote', 'rising', 'turning']) {
      p[timer] = Math.max(0, p[timer] - dt);
    }
    if (hadParry && !p.parry) {
      p.parryCooldown = timings.parryRecovery;
      this.observe('parryFail');
      this.emit('parryFail');
    }
    if (input.light || input.heavy) {
      p.buffer = { type:input.heavy ? 'heavy' : 'light', aim:input.aim, expires:this.time+timings.attackBuffer };
    }
    if (p.buffer?.expires < this.time) p.buffer = null;
    if (input.jump && input.drop && p.platform) {
      p.dropPlatform = p.platform;
      p.platform = null;
      p.grounded = false;
      p.y -= 2;
      p.vy = -140;
      p.coyote = p.jumpBuffer = 0;
      p.jumps = 1;
      this.emit('drop');
    } else if (input.jump) p.jumpBuffer = timings.jumpBuffer;
    if (input.dash) {
      p.dashBuffer = timings.dashBuffer;
      p.dashDir = input.dashDirection ?? (input.move || 0);
    }
    const guard = Boolean(input.block);
    if ((input.parry || (guard && !p.guardHeld && !input.guardOnly)) && !p.parryCooldown && !p.parry) {
      p.guardBuffer = timings.guardBuffer;
    }
    p.guardHeld = guard;
  }

  face(move) {
    if (!move || move === this.player.facing) return;
    this.player.facing = move;
    this.player.turning = .095;
  }

  updatePlayer(input, dt) {
    const p = this.player;
    const b = this.boss;
    this.playerTimers(input, dt);
    const move = input.move || 0;

    const action = p.action;
    const recover = action?.spec && action.t >= action.spec.wind + action.spec.live + .025;
    const canDash = !p.dashCooldown && (p.grounded || !p.airDash);
    if (!p.stun && p.dashBuffer && (!action || recover) && canDash && this.spend(22)) {
      this.face(p.dashDir || move);
      p.action = { type: 'dash', t: 0, dir: p.facing };
      p.invulnerable = .16;
      if (!p.grounded) {
        p.airDash = true;
        p.vy = clamp(p.vy, -75, 120);
      }
      p.dashCooldown = .60 - (this.build.footwork || 0) * .055;
      p.dashBuffer = p.parry = p.guardBuffer = 0;
      this.observe('dash');
      this.react();
      this.emit('dash');
    } else if (!p.stun && p.guardBuffer && (!action || recover)) {
      if (p.action) p.action = null;
      this.face(move);
      p.parry = timings.parry;
      p.guardBuffer = 0;
      this.observe('parryAttempt');
      this.react();
      this.emit('guard');
    }

    const wasBlocking = p.block > 0;
    p.block = p.guardHeld && !p.action && !p.stun && !p.counter ? p.block + dt : 0;
    if (p.block && !wasBlocking) this.observe('block');

    if (!p.stun) {
      if (!p.action && !p.block && !p.parry) {
        this.face(move);
        if (p.jumpBuffer && (p.grounded || p.coyote || p.jumps < 2)) {
          const first = p.grounded || p.coyote > 0;
          p.vy = first ? 660 : 595;
          p.jumps = first ? 1 : 2;
          p.grounded = false;
          p.platform = null;
          p.coyote = 0;
          p.jumpBuffer = p.landed = 0;
          p.rising = .20;
          this.observe('jump');
          this.react();
          this.emit(first ? 'jump' : 'doubleJump');
        }
        if (input.heal && p.charges && p.hp < p.maxHp) {
          p.charges--;
          p.action = { type: 'heal', t: 0, done: false };
          this.observe('heal');
          this.emit('healStart');
        }
        if (!p.action && p.buffer) {
          this.playerAttack(p.buffer.type, 0, p.buffer.aim);
          p.buffer = null;
        }
      }
      this.playerAction(dt);
      const current = p.action;
      const lunge = current?.spec && !current.aerialAim && current.t >= current.spec.wind - .045 && current.t < current.spec.wind + .08;
      if (current?.type === 'dash' && current.t < .16) {
        p.vx = current.dir * (current.t < .10 ? 1010 : 820);
      } else if (lunge) {
        p.vx = current.dir * (current.type === 'critical' ? 260 : 204);
      } else {
        const speed = p.block || p.parry ? 108 : p.grounded ? groundRunSpeed : 304;
        const accel = p.grounded ? (move ? 4350 : 5500) : (move ? 3220 : 1020);
        p.vx = approach(p.vx, current ? 0 : move * speed, accel * dt);
      }
    } else {
      p.vx = approach(p.vx, 0, 1580 * dt);
    }

    const previous = p.x;
    p.x = clamp(p.x + p.vx * dt, LEFT, RIGHT);
    if (p.y < 76 && b.y < 67 && p.action?.type !== 'dash' && Math.abs(b.x - p.x) < 43) {
      p.x = clamp(b.x + direction(previous - b.x) * 43, LEFT, RIGHT);
    }
    if (p.platform && !onPlatform(p.x, p.platform)) {
      p.grounded = false;
      p.platform = null;
      p.coyote = timings.coyote;
      p.jumps = 1;
    }
    if (!p.grounded) {
      const previousY = p.y;
      if (input.jumpHeld === false && p.vy > 240) p.vy = 240;
      const dash = p.action?.type === 'dash' && p.action.t < .16;
      const gravity = dash ? 420 : p.vy < 0 ? 2490 : input.jumpHeld && p.vy < 135 ? 1260 : 1920;
      p.y += p.vy * dt;
      p.vy = Math.max(-960, p.vy - gravity * dt);
      const platform = landingPlatform(previous, previousY, p.x, p.y, p.dropPlatform);
      if (p.dropPlatform && p.y < p.dropPlatform.y - 16) p.dropPlatform = null;
      if (platform || p.y <= 0) {
        p.y = platform?.y ?? 0;
        p.vy = p.jumps = 0;
        p.grounded = true;
        p.airDash = false;
        p.platform = platform;
        p.dropPlatform = null;
        p.coyote = timings.coyote;
        p.landed = .16;
        if (platform) this.observe('platformLand');
        this.emit('land');
      }
    } else {
      p.coyote = timings.coyote;
    }
    if (!p.staminaDelay && !p.block && !p.action) {
      p.stamina = Math.min(p.maxStamina, p.stamina + (36 + (this.build.resolve || 0) * 4) * dt);
    }
  }

  playerAction(dt) {
    const p = this.player;
    const a = p.action;
    if (!a) return;
    const previous = a.t;
    a.t += dt;
    if (a.spec) {
      const strong = a.type !== 'light';
      if (previous < a.spec.wind && a.t >= a.spec.wind) {
        this.emit('swing', p.x, p.y, { heavy: strong, dir: a.dir, reach: a.spec.reach, combo: p.combo, aim:a.aerialAim });
      }
      if (!a.hit && a.t >= a.spec.wind && a.t < a.spec.wind + a.spec.live &&
          intersects(p.x, p.y, a.dir, a.spec.reach, a.spec.low ?? (strong ? 18 : 38), a.spec.top ?? (strong ? 128 : 100), this.boss, BOSS_BODY, Boolean(a.aerialAim))) {
        a.hit = true;
        const boost = a.counter && a.type !== 'critical' ? 1.20 : 1;
        this.hitBoss(a.spec.damage * boost * (1 + .09 * (this.build.edge || 0)), strong, a.type === 'critical');
      }
      const activeEnd = a.spec.wind+a.spec.live;
      if (!a.hit && previous < activeEnd && a.t >= activeEnd) this.emit('swordMiss');
      if (a.t >= a.spec.end - .087 && p.buffer?.type === 'light' && a.type === 'light' &&
          this.playerAttack('light', (p.combo + 1) % attacks.length, p.buffer.aim)) {
        p.buffer = null;
        return;
      }
      if (a.t >= a.spec.end) p.action = null;
    } else if (a.type === 'heal') {
      if (!a.done && a.t >= .57) {
        p.hp = Math.min(p.maxHp, p.hp + 43 + 9 * (this.build.flask || 0));
        a.done = true;
        this.emit('heal');
      }
      if (a.t >= .9) p.action = null;
    } else if (a.t >= .225) p.action = null;
  }

  hitBoss(damage, heavyAttack, criticalHit = false) {
    const b = this.boss;
    const a = b.action;
    if (a?.spec.guard && a.t >= a.wind && a.t <= a.wind + a.spec.live &&
        (this.player.x - b.x) * a.dir > 0) {
      a.counter = true;
      this.emit('deflect', b.x, b.y + 86, { guard:'boss' });
      if (!heavyAttack) {
        this.freeze = .047;
        return;
      }
      damage *= .45;
    }
    const dealt = this.damageBoss(damage);
    const recover = !a || a.t >= a.wind + a.spec.live;
    if (recover || b.broken) b.vx = this.player.facing * (heavyAttack ? 205 : 95);
    this.freeze = criticalHit ? .135 : heavyAttack ? .073 : .047;
    this.emit(criticalHit ? 'critical' : 'bossHit', b.x, b.y + 90, { damage: dealt, heavy: heavyAttack });
    this.addPosture(heavyAttack ? 17 : 8);
    if (heavyAttack && recover) {
      b.stun = Math.max(b.stun, .18);
      if (b.hp && !b.broken && !criticalHit) this.emit('stagger',b.x,b.y);
    }
  }

  damageBoss(damage) {
    const b = this.boss;
    const dealt = Math.min(b.hp, Math.round(damage));
    b.hp -= dealt;
    this.player.damageDealt += dealt;
    b.hit = .145;
    return dealt;
  }

  addPosture(amount) {
    const b = this.boss;
    if (b.broken || b.hp <= 0) return;
    b.posture = Math.min(b.maxPosture, b.posture + amount);
    b.postureDelay = 2.10;
    if (b.posture < b.maxPosture) return;
    b.broken = 1.24;
    b.criticalUsed = false;
    b.action = null;
    b.vx = 0;
    b.y = 0;
    this.closeDecision();
    this.emit('postureBreak', b.x, b.y + 114);
  }

  hitPlayer(damage, origin, parryable = true, blockable = true) {
    const p = this.player;
    const b = this.boss;
    if (p.invulnerable || p.hp <= 0) return 'evade';
    const frontal = (origin - p.x) * p.facing >= -12;
    if (parryable && frontal && p.parry && this.spend(8)) {
      p.parry = p.block = 0;
      p.parryCooldown = .22;
      p.parryPose = .27;
      p.counter = .52;
      const dealt = this.damageBoss(14);
      this.observe('parrySuccess');
      b.stun = .55;
      b.action = null;
      b.vx = p.facing * 105;
      b.y = 0;
      this.freeze = .10;
      this.emit('parry', p.x + p.facing * 64, p.y + 72, { damage: dealt, dir: p.facing });
      this.addPosture(38);
      this.closeDecision();
      this.nextTurn = Math.max(this.nextTurn, this.time + .65);
      return 'parry';
    }
    const guarded = blockable && frontal && p.block && this.spend(22);
    if (guarded) this.observe('blocked');
    if (p.parry) {
      p.parry = 0;
      p.parryCooldown = timings.parryRecovery;
      this.observe('parryFail');
      this.emit('parryFail');
    }
    const dealt = Math.min(p.hp, Math.ceil(damage * (guarded ? .19 : 1)));
    p.hp -= dealt;
    b.damageDealt += dealt;
    p.hit = .19;
    p.invulnerable = guarded ? .11 : .24;
    p.stun = guarded ? .07 : .25;
    p.vx = direction(p.x - origin) * (guarded ? 175 : 452);
    p.action = null;
    this.freeze = .057;
    this.emit(guarded ? 'deflect' : 'playerHit', p.x, p.y + 57, { damage: dealt, dir: direction(p.x-origin), guard:guarded?'player':undefined });
    return guarded ? 'guard' : 'hit';
  }

  startMove(name) {
    const b = this.boss;
    const spec = moves[name];
    b.facing = direction(this.player.x - b.x);
    b.vx = 0;
    const action = { name, spec, t:0, dir:b.facing, wind:spec.fire ? Math.max(.49, spec.wind*b.pace) : spec.wind*b.pace,
      strikes:new Set(), originX:b.x, vault:spec.vault && this.player.y >= 70 };
    if (spec.fire) action.firePlan = firePlan(action, this.player, b);
    b.action = action;
    this.lastMove = name;
    this.emit(spec.fire ? 'fireTell' : 'tell', b.x, b.y, { name });
  }

  choose(distance) {
    const b = this.boss;
    const p = this.player;
    const elevated = p.y >= 88;
    const phase = b.phase;
    const recentlyAttacked = this.observed.events.some(event => event.kind === 'attack' && this.time-event.time < 1.35);
    const pools = attackGroups.map(group => group.filter(name => {
      const spec = moves[name];
      if ((spec.phase ?? 1) > phase) return false;
      if (name === 'flameCounter') return distance < 185 && !elevated && recentlyAttacked;
      if (name === 'guard' || name === 'riposte') return distance < 240 && !elevated;
      if (name === 'smash') return distance < (elevated ? 255 : 210);
      if (['barrage','eruption','meteors','crimsonLeap'].includes(name)) return true;
      if (elevated) return false;
      if (name === 'infernalWave' || name === 'hellfire') return true;
      return distance < (name === 'thrust' ? 410 : 240);
    }));
    const legal = pools.flatMap((pool, i) => pool.length ? [i] : []);
    if (!legal.length) return;
    const context = this.observed.context(this.time, distance, p);
    let decision;
    if (this.policy === 'adaptive') decision = this.model.select(context, legal, this.random);
    else if (this.policy === 'random') decision = { arm:legal[Math.floor(this.random()*legal.length)] };
    else {
      const repertoire = [0, 2, 3, 0, 1, 4];
      const arm = repertoire[this.log.length % repertoire.length];
      decision = { arm:legal.includes(arm) ? arm : legal[this.log.length%legal.length] };
    }
    this.decision = {
      ...decision, context, legal, time:this.time, dealt:b.damageDealt, taken:p.damageDealt
    };
    let pool = pools[decision.arm];
    const fire = pool.filter(name => moves[name].fire);
    if (fire.length && this.random() < (phase === 3 ? .78 : .64)) pool = fire;
    const choices = pool.length > 1 ? pool.filter(name => name !== this.lastMove) : pool;
    const attack = choices[Math.floor(this.random()*choices.length)];
    this.decision.move = attack;
    this.decision.phase = phase;
    this.startMove(attack);
  }

  closeDecision() {
    const d = this.decision;
    this.boss.action = null;
    if (!d) return;
    const dealt = this.boss.damageDealt - d.dealt;
    const taken = this.player.damageDealt - d.taken;
    const reward = clamp((dealt - .72 * taken + (dealt ? 0 : -.9)) / 42, -1, 1);
    const update = this.policy === 'adaptive' ? this.model.learn(d.arm, d.context, reward) : null;
    this.log.push({ ...d, dealt, taken, reward, update });
    this.decision = null;
  }

  updateBoss(dt) {
    const b = this.boss;
    const p = this.player;
    const distance = Math.abs(p.x - b.x);
    b.hit = Math.max(0, b.hit - dt);
    b.postureDelay = Math.max(0, b.postureDelay - dt);
    if (b.broken > 0) {
      b.broken = Math.max(0, b.broken - dt);
      if (!b.broken) b.posture = 0;
      b.move = 0;
      return;
    }
    if (!b.postureDelay) b.posture = Math.max(0, b.posture - (b.hp / b.maxHp > .45 ? 16 : 9) * dt);
    const health = b.hp / b.maxHp;
    const targetPhase = health < .30 ? 3 : health <= .65 ? 2 : 1;
    if (b.phase < targetPhase && !b.phaseTime && !b.action && !b.stun && !this.projectiles.length && !b.y) {
      b.phase++;
      b.phaseTime = b.phase === 3 ? .97 : .79;
      this.nextTurn = Math.max(this.nextTurn, this.time + b.phaseTime + .24);
      b.vx = 0;
      this.emit('phase', b.x, 95, { phase:b.phase });
    }
    if (b.phaseTime > 0) {
      b.phaseTime = Math.max(0, b.phaseTime - dt);
      b.move = 0;
      return;
    }
    if (b.stun > 0) {
      b.stun = Math.max(0, b.stun - dt);
      b.move = 0;
      b.y = Math.max(0, b.y - 540*dt);
      b.x = clamp(b.x + b.vx * dt, LEFT, RIGHT);
      b.vx = approach(b.vx, 0, 780 * dt);
      return;
    }
    const a = b.action;
    if (!a) {
      b.y = Math.max(0, b.y - 540*dt);
      b.facing = direction(p.x - b.x);
      const target = distance > 124 ? b.facing * (140 + (b.phase-1)*18) : 0;
      b.vx = approach(b.vx, target, (target ? 810 : 1700) * dt);
      b.move = Math.abs(b.vx) > 15 ? 1 : 0;
      const travel = b.facing * clamp(b.vx * b.facing * dt, -5, Math.max(0,distance-52));
      b.x = clamp(b.x + travel, LEFT, RIGHT);
      if (this.time >= this.nextTurn && distance < 1155 && !b.y && !this.projectiles.length) this.choose(distance);
      return;
    }
    b.move = 0;
    const spec = a.spec;
    const previous = a.t;
    a.t += dt;
    const live = a.t - a.wind;
    const progress = clamp(a.t/a.wind, 0, 1);
    if (spec.fire === 'leap') {
      const flight = clamp((progress-.24)/.76, 0, 1);
      b.x = a.originX + (a.landingX-a.originX)*flight;
      b.y = a.landingY*flight + Math.sin(Math.PI*flight)*215;
    } else if (a.vault) {
      const flight = clamp((progress-.25)/.75, 0, 1);
      const travel = clamp(a.dir*(p.x-a.originX)-92, 0, 140);
      a.vaultX ??= a.originX+a.dir*travel;
      b.x = a.originX+(a.vaultX-a.originX)*flight;
      b.y = live < 0 ? flight*125 : Math.max(0,125-live*490);
    } else if (spec.pose === 'slam') b.y = live < 0 ? Math.sin(Math.PI*progress)*147 : 0;
    if (a.firePlan) advanceFire(this, a, dt);
    if (spec.drift && live < 0 && a.t > a.wind * .45 && distance > 58) b.x += a.dir * spec.drift * dt;
    if (spec.rush && live >= 0 && live < spec.live && distance > 33) {
      const travel = Math.min(spec.rush * dt, distance - 33);
      b.x += a.dir * travel;
    }
    b.x = clamp(b.x, LEFT, RIGHT);
    if (previous < a.wind && live >= 0) {
      if (spec.shock) this.emit('shock', b.x, b.y, { name: a.name, dir: a.dir, reach: spec.reach });
      if (spec.wave) this.projectiles.push({ x: b.x + a.dir * 46, dir: a.dir, life: 1.18, ...spec.wave, damage: spec.damage });
    }
    const cut = activeBossCut(a);
    if (cut >= 0 && a.emitted !== cut) {
      a.emitted = cut;
      if (!spec.shock) this.emit('bossSwing', b.x, b.y, { name: a.name, dir: a.dir, reach: spec.reach, fire:spec.fire === 'blade' });
    }
    const low = spec.shock || spec.pose === 'overhead' ? 0 : 34;
    if (cut >= 0 && !a.strikes.has(cut) &&
        intersects(b.x, b.y, a.dir, spec.reach, low, spec.top, p, PLAYER_BODY, spec.shock)) {
      a.strikes.add(cut);
      if (this.hitPlayer(spec.damage * b.power, b.x, !spec.shock) === 'parry') return;
    }
    if (a.counter && live >= spec.live) {
      this.startMove('riposte');
      return;
    }
    const recovery = Math.max(.59, spec.recover * b.pace - (b.phase-1)*.035);
    if (live >= spec.live + recovery && !this.projectiles.length) {
      this.closeDecision();
      this.nextTurn = this.time + (.29 - (b.phase-1)*.055);
    }
  }

  tick(input = {}) {
    if (this.status !== 'fight') return;
    if (this.freeze > 0) {
      this.freeze -= STEP;
      return;
    }
    this.time += STEP;
    const previousX = this.player.x;
    this.updatePlayer(input, STEP);
    const travel = this.player.x - previousX;
    if (Math.abs(travel) >= 1) {
      const move = Math.sign(travel);
      if (this.player.observedDirection && move !== this.player.observedDirection) this.observe('reverse');
      this.player.observedDirection = move;
    }
    this.sample += STEP;
    if (this.sample >= .25) {
      this.sample -= .25;
      const dx = this.boss.x - this.player.x;
      this.observe('distance', Math.abs(dx));
      this.observe('advance', clamp(travel / (groundRunSpeed * STEP) * direction(dx) * .15, -.15, .15));
      if (this.player.block) this.observe('heldBlock');
      this.observe('terrain', this.player.platform?.id ?? (this.player.grounded ? 'ground' : 'air'));
    }
    if (this.boss.hp > 0) this.updateBoss(STEP);
    else this.projectiles.length = 0;
    this.projectiles = this.projectiles.filter(wave => {
      if (wave.kind) return advanceFireShot(wave, this, STEP);
      wave.life -= STEP;
      wave.x += wave.dir * wave.speed * STEP;
      if (Math.abs(wave.x - this.player.x) < 35 && this.player.y < wave.up) {
        this.hitPlayer(wave.damage * this.boss.power * .75, wave.x - wave.dir * 35, false);
        return false;
      }
      return wave.life > 0 && wave.x > LEFT - 28 && wave.x < RIGHT + 28;
    });
    if (this.player.hp <= 0 || this.boss.hp <= 0 || (this.timed && this.time >= LIMIT)) {
      this.status = this.player.hp <= 0 ? 'defeat' : this.boss.hp <= 0 ? 'victory' : 'timeout';
      this.closeDecision();
      this.emit(this.status, this.status === 'victory' ? this.boss.x : this.player.x);
    }
  }

  drain() {
    const events = this.events;
    this.events = [];
    return events;
  }
}
