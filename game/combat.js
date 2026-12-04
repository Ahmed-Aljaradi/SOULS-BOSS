import { Bandit, Observations, clamp, rng } from './learning.js';

export const WIDTH = 1440;
export const HEIGHT = 900;
export const FLOOR = 707;
export const STEP = 1 / 60;
export const LIMIT = 75;
const LEFT = 145;
const RIGHT = 1295;
const direction = n => Math.sign(n) || 1;
const approach = (value, target, delta) => value + clamp(target - value, -delta, delta);

export const moves = {
  slash:   { label: 'Crescent Cut', wind: .49, live: .17, recover: .62, reach: 155, top: 108, damage: 22, cuts: [0], pose: 'slash' },
  smash:   { label: 'Gravefall', wind: .69, live: .2, recover: .77, reach: 148, top: 210, damage: 32, cuts: [0], pose: 'overhead' },
  combo:   { label: 'Royal Requiem', wind: .43, live: .82, recover: .82, reach: 138, top: 115, damage: 15, cuts: [0, .34, .68], pose: 'slash', rush: 145 },
  thrust:  { label: 'Ashen Pursuit', wind: .43, live: .32, recover: .66, reach: 135, top: 87, damage: 25, cuts: [0], pose: 'thrust', rush: 715 },
  slam:    { label: 'Falling Crown', wind: .76, live: .23, recover: .88, reach: 218, top: 48, damage: 33, cuts: [0], pose: 'slam', drift: 310, shock: true },
  wave:    { label: 'Profane Wake', wind: .73, live: .24, recover: .79, reach: 105, top: 90, damage: 22, cuts: [0], pose: 'overhead', wave: { speed: 500, up: 55 } },
  guard:   { label: 'Iron Vigil', wind: .27, live: .64, recover: .61, reach: 0, damage: 0, cuts: [], pose: 'guard', guard: true },
  riposte: { label: 'Broken Oath', wind: .42, live: .17, recover: .75, reach: 177, top: 135, damage: 29, cuts: [0], pose: 'thrust' },
  delay:   { label: 'False Coronation', wind: 1.02, live: .19, recover: .65, reach: 184, top: 110, damage: 30, cuts: [0], pose: 'slash', drift: 105 },
  abyss:   { label: 'Black Benediction', wind: 1.07, live: .32, recover: .93, reach: 232, top: 170, damage: 34, cuts: [0], pose: 'abyss', wave: { speed: 415, up: 107 }, shock: true, unlock: 2 }
};

const attackGroups = [
  ['slash', 'combo', 'thrust'],
  ['guard', 'riposte'],
  ['delay', 'slash'],
  ['smash', 'slam'],
  ['wave', 'abyss', 'thrust']
];
const attacks = [
  { wind: .105, live: .105, end: .36, cost: 13, damage: 18, reach: 131 },
  { wind: .106, live: .11, end: .365, cost: 13, damage: 20, reach: 140 },
  { wind: .14, live: .13, end: .46, cost: 15, damage: 27, reach: 153 }
];
const heavy = { wind: .29, live: .16, end: .66, cost: 26, damage: 38, reach: 157 };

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
      staminaDelay: 0, move: 0, landed: 0, hit: 0, damageDealt: 0, buffer: null, jumpBuffer: 0
    };
    this.boss = {
      x: 990, y: 0, facing: -1, maxHp: Math.round(306 * (1 + Math.min(1.45, (level - 1) * .14))),
      power: 1 + Math.min(.65, (level - 1) * .065), pace: 1 - Math.min(.20, (level - 1) * .024),
      stun: 0, hit: 0, move: 0, action: null, damageDealt: 0, phase: 1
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

  playerAttack(type, combo = 0) {
    const p = this.player;
    const heavyAttack = type === 'heavy';
    const spec = heavyAttack ? heavy : attacks[combo];
    if (!this.spend(spec.cost)) return false;
    p.combo = combo;
    p.action = { type, t: 0, spec, hit: false, dir: p.facing };
    this.observe('attack');
    return true;
  }

  updatePlayer(input, dt) {
    const p = this.player;
    const b = this.boss;
    for (const timer of ['dashCooldown', 'invulnerable', 'stun', 'staminaDelay', 'parry', 'landed', 'hit', 'jumpBuffer']) {
      p[timer] = Math.max(0, p[timer] - dt);
    }
    if (input.light) p.buffer = { type: 'light', expires: this.time + .18 };
    if (input.heavy) p.buffer = { type: 'heavy', expires: this.time + .16 };
    if (input.jump) p.jumpBuffer = .13;
    if (p.buffer?.expires < this.time) p.buffer = null;
    const move = input.move || 0;
    const wasBlocking = p.block > 0;
    p.block = input.block && !p.action && p.stun === 0 ? p.block + dt : 0;
    if (p.block && !wasBlocking) {
      p.parry = .15;
      this.observe('block');
      this.react();
      this.emit('guard');
    }
    if (move && p.move && move !== p.move) this.observe('reverse');
    if (move) p.move = move;

    if (p.stun === 0) {
      const action = p.action;
      const canDash = !action || (action.spec && action.t > action.spec.wind + action.spec.live);
      if (input.dash && canDash && p.dashCooldown === 0 && this.spend(22)) {
        p.facing = move || p.facing;
        p.action = { type: 'dash', t: 0, dir: p.facing };
        p.invulnerable = .175;
        p.dashCooldown = .66 - (this.build.footwork || 0) * .055;
        p.block = 0;
        p.parry = 0;
        this.observe('dash');
        this.react();
        this.emit('dash');
      }
      if (!p.action && !p.block) {
        if (move) p.facing = move;
        if (p.jumpBuffer && p.jumps < 2) {
          const first = p.y === 0;
          p.vy = first ? 648 : 560;
          p.jumps++;
          p.jumpBuffer = 0;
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
          this.playerAttack(p.buffer.type);
          p.buffer = null;
        }
      }
      this.playerAction(dt);
      const current = p.action;
      const free = !current;
      const speed = p.block ? 118 : 297;
      const attackLunge = current?.spec && current.t >= current.spec.wind && current.t < current.spec.wind + .075;
      if (current?.type === 'dash' && current.t < .18) {
        p.vx = current.dir * 860;
      } else if (attackLunge) {
        p.vx = current.dir * 160;
      } else {
        p.vx = approach(p.vx, free ? move * speed : 0, (move ? 2290 : 2960) * dt);
      }
    } else {
      p.vx = approach(p.vx, 0, 1440 * dt);
    }
    const previous = p.x;
    p.x = clamp(p.x + p.vx * dt, LEFT, RIGHT);
    if (p.y < 80 && b.y < 70 && p.action?.type !== 'dash' && Math.abs(b.x - p.x) < 40) {
      p.x = clamp(b.x + direction(previous - b.x) * 40, LEFT, RIGHT);
    }
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy * dt;
      p.vy -= (p.action?.type === 'dash' && p.action.t < .18 ? 260 : 1780) * dt;
      if (p.y <= 0) {
        p.y = p.vy = p.jumps = 0;
        p.landed = .14;
        this.emit('land');
      }
    }
    if (!p.staminaDelay && !p.block && !p.action) {
      p.stamina = Math.min(p.maxStamina, p.stamina + (34 + (this.build.resolve || 0) * 4) * dt);
    }
  }

  playerAction(dt) {
    const p = this.player;
    const a = p.action;
    if (!a) return;
    const previous = a.t;
    a.t += dt;
    if (a.spec) {
      if (previous < a.spec.wind && a.t >= a.spec.wind) this.emit('swing', p.x, p.y, { heavy: a.type === 'heavy' });
      if (!a.hit && a.t >= a.spec.wind && a.t < a.spec.wind + a.spec.live) {
        const b = this.boss;
        const dx = (b.x - p.x) * a.dir;
        if (dx > -18 && dx < a.spec.reach && p.y + 38 >= b.y && p.y < b.y + 181) {
          a.hit = true;
          this.hitBoss(a.spec.damage * (1 + .09 * (this.build.edge || 0)), a.type === 'heavy');
        }
      }
      if (a.t >= a.spec.end - .075 && p.buffer?.type === 'light' && a.type === 'light' &&
          this.playerAttack('light', (p.combo + 1) % attacks.length)) {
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
    } else if (a.t >= .27) p.action = null;
  }

  hitBoss(damage, heavyAttack) {
    const b = this.boss;
    const a = b.action;
    if (a?.spec.guard && a.t >= a.wind && a.t <= a.wind + a.spec.live &&
        (this.player.x - b.x) * a.dir > 0) {
      a.counter = true;
      this.emit('deflect', b.x, b.y + 86);
      if (!heavyAttack) {
        this.freeze = .047;
        return;
      }
      damage *= .45;
    }
    const dealt = Math.min(b.hp, Math.round(damage * (b.stun ? 1.18 : 1)));
    b.hp -= dealt;
    this.player.damageDealt += dealt;
    b.hit = .14;
    this.freeze = heavyAttack ? .084 : .053;
    this.emit('bossHit', b.x, b.y + 90, { damage: dealt, heavy: heavyAttack });
    if (heavyAttack && (!a || a.t >= a.wind + a.spec.live)) b.stun = Math.max(b.stun, .22);
  }

  hitPlayer(damage, origin, parryable = true) {
    const p = this.player;
    const b = this.boss;
    if (p.invulnerable || p.hp <= 0) return 'evade';
    const frontal = (origin - p.x) * p.facing >= -12;
    if (parryable && frontal && p.block && p.parry && this.spend(9)) {
      b.stun = .67;
      b.y = 0;
      if (b.action) b.action.parried = true;
      this.closeDecision();
      this.nextTurn = Math.max(this.nextTurn, this.time + .56);
      this.freeze = .12;
      this.emit('parry', p.x + p.facing * 23, p.y + 62);
      return 'parry';
    }
    const guarded = frontal && p.block && this.spend(22);
    const dealt = Math.min(p.hp, Math.ceil(damage * (guarded ? .19 : 1)));
    p.hp -= dealt;
    b.damageDealt += dealt;
    p.hit = .19;
    p.invulnerable = guarded ? .11 : .24;
    p.stun = guarded ? .07 : .25;
    p.vx = direction(p.x - origin) * (guarded ? 175 : 452);
    p.action = null;
    this.freeze = .057;
    this.emit(guarded ? 'deflect' : 'playerHit', p.x, p.y + 57, { damage: dealt });
    return guarded ? 'guard' : 'hit';
  }

  startMove(name) {
    const b = this.boss;
    const spec = moves[name];
    b.facing = direction(this.player.x - b.x);
    b.action = { name, spec, t: 0, dir: b.facing, wind: spec.wind * b.pace, strikes: new Set() };
    this.lastMove = name;
    this.emit('tell', b.x, b.y, { name });
  }

  choose(distance) {
    const b = this.boss;
    const legal = distance > 285 ? [0, 4] : [0, 1, 2, 3, 4];
    const context = this.observed.context(this.time, distance, this.player);
    let decision;
    if (this.policy === 'adaptive') decision = this.model.select(context, legal, this.random);
    else if (this.policy === 'random') decision = { arm: legal[Math.floor(this.random() * legal.length)] };
    else {
      const repertoire = [0, 2, 3, 0, 1, 4];
      const arm = repertoire[this.log.length % repertoire.length];
      decision = { arm: legal.includes(arm) ? arm : 0 };
    }
    this.decision = {
      ...decision, context, legal, time: this.time, dealt: b.damageDealt, taken: this.player.damageDealt
    };
    const pool = attackGroups[decision.arm].filter(name => (moves[name].unlock || 1) <= this.level);
    const ranged = distance > 285 ? pool.filter(name => ['thrust', 'wave', 'abyss'].includes(name)) : pool;
    const choices = ranged.length > 1 ? ranged.filter(name => name !== this.lastMove) : ranged;
    const attack = choices[Math.floor(this.random() * choices.length)];
    this.decision.move = attack;
    this.startMove(attack);
  }

  closeDecision() {
    const d = this.decision;
    if (!d) return;
    const dealt = this.boss.damageDealt - d.dealt;
    const taken = this.player.damageDealt - d.taken;
    const reward = clamp((dealt - .72 * taken + (dealt ? 0 : -.9)) / 42, -1, 1);
    const update = this.policy === 'adaptive' ? this.model.learn(d.arm, d.context, reward) : null;
    this.log.push({ ...d, dealt, taken, reward, update });
    this.decision = null;
    this.boss.action = null;
  }

  updateBoss(dt) {
    const b = this.boss;
    const p = this.player;
    const distance = Math.abs(p.x - b.x);
    b.hit = Math.max(0, b.hit - dt);
    b.phase = b.hp / b.maxHp <= .42 ? 2 : 1;
    if (b.stun > 0) {
      b.stun = Math.max(0, b.stun - dt);
      b.move = 0;
      if (b.action) b.action.t += dt;
      return;
    }
    const a = b.action;
    if (!a) {
      b.facing = direction(p.x - b.x);
      b.move = distance > 130 ? 1 : 0;
      if (b.move) b.x = clamp(b.x + b.facing * (b.phase === 2 ? 154 : 127) * dt, LEFT, RIGHT);
      if (this.time >= this.nextTurn && distance < 680 && !this.projectiles.length) this.choose(distance);
      return;
    }
    b.move = 0;
    const spec = a.spec;
    const previous = a.t;
    a.t += dt;
    const live = a.t - a.wind;
    if (spec.pose === 'slam') b.y = live < 0 ? Math.sin(Math.PI * clamp(a.t / a.wind, 0, 1)) * 147 : 0;
    if (spec.drift && live < 0 && a.t > a.wind * .45 && distance > 58) b.x += a.dir * spec.drift * dt;
    if (spec.rush && live >= 0 && live < spec.live && distance > 33) {
      const travel = Math.min(spec.rush * dt, distance - 33);
      b.x += a.dir * travel;
    }
    b.x = clamp(b.x, LEFT, RIGHT);
    if (previous < a.wind && live >= 0) {
      if (!spec.guard) this.emit(spec.shock ? 'shock' : 'bossSwing', b.x, b.y, { name: a.name, dir: a.dir, reach: spec.reach });
      if (spec.wave) this.projectiles.push({ x: b.x + a.dir * 46, dir: a.dir, life: 1.18, ...spec.wave, damage: spec.damage });
    }
    for (const [i, cut] of spec.cuts.entries()) {
      if (a.strikes.has(i) || live < cut || live > cut + (a.name === 'thrust' ? .31 : .135)) continue;
      const dx = (p.x - b.x) * a.dir;
      const within = spec.shock ? Math.abs(dx) < spec.reach : dx > -21 && dx < spec.reach;
      if (within && p.y < b.y + spec.top && p.y + 72 > b.y) {
        a.strikes.add(i);
        if (this.hitPlayer(spec.damage * b.power, b.x, !spec.shock) === 'parry') return;
      }
    }
    if (a.counter && live >= spec.live) {
      this.startMove('riposte');
      return;
    }
    const recovery = Math.max(.46, spec.recover * b.pace - (b.phase === 2 ? .06 : 0));
    if (live >= spec.live + recovery && !this.projectiles.length) {
      this.closeDecision();
      this.nextTurn = this.time + (b.phase === 2 ? .15 : .29);
    }
  }

  tick(input = {}) {
    if (this.status !== 'fight') return;
    if (this.freeze > 0) {
      this.freeze -= STEP;
      return;
    }
    this.time += STEP;
    this.sample += STEP;
    if (this.sample >= .25) {
      this.sample -= .25;
      const dx = this.boss.x - this.player.x;
      this.observe('distance', Math.abs(dx));
      this.observe('advance', clamp((input.move || 0) * direction(dx) * .15, -.15, .15));
    }
    this.updatePlayer(input, STEP);
    if (this.boss.hp > 0) this.updateBoss(STEP);
    this.projectiles = this.projectiles.filter(wave => {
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
