import { COMBAT_VERSION, Fight, LIMIT, STEP } from './combat.js';
import { Bandit, rng, strategies } from './learning.js';
import { ARENA_LEFT, ARENA_RIGHT } from './arena.js';

export const presets = ['aggressive', 'defensive', 'evasive', 'balanced', 'switching'];
export const policies = ['fixed', 'random', 'adaptive'];
export const SWITCH_TIME = 9;

const traits = {
  aggressive: { reach: 86, heavy: .32, react: .62, heal: .53, risk: .74 },
  defensive: { reach: 106, heavy: .24, react: .96, heal: .69, risk: .12 },
  evasive: { reach: 100, heavy: .24, react: .93, heal: .66, risk: .18 },
  balanced: { reach: 92, heavy: .32, react: .90, heal: .62, risk: .27 }
};

export class Duelist {
  constructor(style, seed) {
    this.style = style;
    this.random = rng(seed);
    this.reset();
  }

  reset() {
    this.next = 0;
    this.blockThrough = 0;
    this.seen = null;
    this.response = null;
  }

  input(fight) {
    const { player: p, boss: b, time } = fight;
    const style = this.style === 'switching' ? (time < SWITCH_TIME ? 'aggressive' : 'evasive') : this.style;
    const trait = traits[style];
    const dx = b.x - p.x;
    const d = Math.abs(dx);
    const toward = Math.sign(dx) || 1;
    const a = b.action;
    const input = { move: d > trait.reach || p.facing !== toward ? toward : 0, block: time < this.blockThrough };
    if (a !== this.seen) {
      this.seen = a;
      const reacts = a && this.random() < trait.react;
      const choice = this.random();
      this.response = reacts ? {
        when: a.wind - (.035 + this.random() * .095),
        kind: style === 'defensive' ? 'block' : style === 'evasive' ? (choice < .65 ? 'jump' : 'dash') : choice < .4 ? 'block' : 'dash'
      } : null;
    }
    const fire = a?.spec.fire;
    const hazards = a?.firePlan?.zones;
    if (hazards && !p.stun && !p.action && style !== 'aggressive') {
      const hazard = hazards.find(h => Math.abs(h.x-p.x) < h.half+20 &&
        h.age >= h.delay-.43 && h.age < h.delay+h.duration &&
        p.y+85 > h.y && p.y+10 < h.y+h.height);
      if (hazard) {
        const left = hazard.x-hazard.half-26;
        const right = hazard.x+hazard.half+26;
        input.move = left < ARENA_LEFT ? 1 : right > ARENA_RIGHT ? -1 : p.x < hazard.x ? -1 : 1;
        if (hazard.kind === 'floor') {
          if (p.grounded || (p.jumps < 2 && p.vy < 40)) input.jump = input.jumpHeld = true;
          else input.jumpHeld = p.vy > 0;
        } else if (hazard.age >= hazard.delay-.16) input.dash = true;
        return input;
      }
    }
    const shot = fight.projectiles.find(proj => proj.kind && (p.x-proj.x)*proj.dir >= 0 &&
      Math.abs(p.x-proj.x) < 114 && Math.abs(p.y+45-proj.y) < 87);
    if (shot && !p.stun && !p.action && style !== 'aggressive') {
      if (shot.kind === 'flameWave' || shot.y < p.y+55) {
        input.jump = p.grounded || p.vy < 65;
        input.jumpHeld = true;
      } else if (p.platform) {
        input.jump = input.drop = true;
      } else if (!p.grounded) input.dash = true;
      return input;
    }
    if (p.platform && b.y < p.y-95 && !p.action && !p.stun) {
      input.jump = input.drop = true;
      return input;
    }
    const shock = a && (a.spec.shock || a.spec.wave);
    const reactionReach = a ? Math.max(a.spec.reach + 80, a.spec.rush ? 330 : 0, a.spec.wave ? 470 : 0) : 0;
    if (a && (!fire || fire === 'blade') && this.response && a.t >= this.response.when && d < reactionReach && !p.action && !p.stun) {
      const kind = shock ? (a.spec.pose === 'abyss' ? 'dash' : 'jump') : this.response.kind;
      this.response = null;
      if (kind === 'block' && p.facing === toward) {
        this.blockThrough = time + .38;
        input.block = true;
      }
      if (kind === 'dash') {
        input.move = d < 142 && b.x > 215 && b.x < 1225 ? toward : -toward;
        input.dash = true;
      }
      if (kind === 'jump') input.jump = input.jumpHeld = true;
      this.next = time + .12;
      return input;
    }
    if (Math.abs(fight.projectiles[0]?.x - p.x) < 105 && style !== 'aggressive' && !p.action && !p.y && !p.stun) input.jump = true;
    if (time < this.next || p.action || p.stun || (input.block && !p.counter)) return input;
    if (b.broken > .22 && !b.criticalUsed && d < 147 && p.facing === toward) {
      input.light = true;
      return input;
    }
    if (p.charges && p.hp < p.maxHp * trait.heal &&
        (b.stun > .55 || (a && a.t >= a.wind+a.spec.live && (d > 150 || a.spec.recover >= .75)))) {
      input.heal = true;
      this.next = time + .9;
      return input;
    }
    if (d < 114 && b.y > p.y + 110 && !p.action && p.grounded && style !== 'defensive') {
      input.jump = input.jumpHeld = true;
      return input;
    }
    const opening = !a || b.stun || a.t > a.wind + a.spec.live;
    if (d < 137 && p.facing === toward && p.stamina >= 14 && (opening || this.random() < trait.risk)) {
      if (!p.grounded && Math.abs(b.y-p.y) >= 42) input.aim = Math.sign(b.y-p.y);
      input[this.random() < trait.heavy && p.stamina >= 28 ? 'heavy' : 'light'] = true;
      this.next = time + .18 + this.random() * .15;
    } else if (a && !opening && style !== 'aggressive' && d < 128 && p.hp < p.maxHp * trait.heal) {
      input.move = -toward;
    }
    return input;
  }
}

export function summarize(rows) {
  const n = rows.length;
  const counts = Object.fromEntries(strategies.map(name => [name, 0]));
  let bossWins = 0, playerWins = 0, bossDamage = 0, playerDamage = 0, duration = 0, updates = 0;
  const bins = Array.from({ length: 8 }, () => ({ n: 0, total: 0 }));
  const shift = Array.from({ length: 8 }, () => ({ n: 0, total: 0 }));
  for (const row of rows) {
    bossWins += Number(row.status === 'defeat');
    playerWins += Number(row.status === 'victory');
    bossDamage += row.bossDamage;
    playerDamage += row.playerDamage;
    duration += row.duration;
    let sinceSwitch = 0;
    for (const [i, decision] of row.log.entries()) {
      counts[strategies[decision.arm]]++;
      updates += Number(Boolean(decision.update));
      const bin = bins[Math.min(bins.length - 1, Math.floor(i / 4))];
      bin.n++;
      bin.total += decision.reward;
      if (row.style === 'switching' && decision.time >= SWITCH_TIME) {
        const slot = shift[Math.min(shift.length - 1, sinceSwitch++)];
        slot.n++;
        slot.total += decision.reward;
      }
    }
  }
  const means = values => values.map(bin => bin.n ? { n: bin.n, mean: bin.total / bin.n } : null);
  const plateau = shift.slice(3, 6).filter(bin => bin.n > 0);
  const reference = plateau.length === 3
    ? plateau.reduce((sum, bin) => sum + bin.total / bin.n, 0) / plateau.length : null;
  const recovery = reference === null ? -1 : shift.findIndex((bin, i) => i < 6 && bin.n && bin.total / bin.n >= reference - .03);
  return {
    n, bossWins, playerWins, timeouts: n - bossWins - playerWins, counts, updates,
    bossDamage: bossDamage / (n || 1), playerDamage: playerDamage / (n || 1), duration: duration / (n || 1),
    reward: means(bins), afterSwitch: means(shift),
    adaptationDecisions: recovery < 0 ? null : recovery + 1
  };
}

export function fightRecord(fight, style) {
  return {
    style, combatVersion:COMBAT_VERSION, level: fight.level, policy: fight.policy, status: fight.status, duration: fight.time,
    bossDamage: fight.boss.damageDealt, playerDamage: fight.player.damageDealt, log: fight.log
  };
}

export function benchmark({ seeds = 12, rounds = 8 } = {}) {
  const results = {};
  const raw = [];
  for (const policy of policies) {
    const rows = [];
    for (const [i, style] of presets.entries()) {
      for (let seed = 1; seed <= seeds; seed++) {
        const model = new Bandit();
        for (let round = 0; round < rounds; round++) {
          const sharedSeed = seed * 7919 + i * 101 + round * 104729;
          const fighter = new Duelist(style, sharedSeed ^ 0x5f3759df);
          const fight = new Fight({ policy, seed: sharedSeed, model, level: 2, timed: true });
          for (let frame = 0; fight.status === 'fight' && frame < (LIMIT + 25) / STEP; frame++) {
            fight.tick(fight.freeze > 0 ? undefined : fighter.input(fight));
            fight.drain();
          }
          if (fight.status === 'fight') throw new Error('Exceeded simulation step budget');
          rows.push({ seed, round, ...fightRecord(fight, style) });
        }
      }
    }
    results[policy] = {
      all: summarize(rows),
      styles: Object.fromEntries(presets.map(style => [style, summarize(rows.filter(row => row.style === style))])),
      rounds: Array.from({ length: rounds }, (_, round) => {
        const subset = rows.filter(row => row.round === round);
        const decisions = subset.flatMap(row => row.log);
        return { bossRate: subset.filter(row => row.status === 'defeat').length / subset.length,
          n: decisions.length, reward: decisions.reduce((sum, d) => sum + d.reward, 0) / decisions.length };
      })
    };
    for (const row of rows) raw.push(row);
  }
  return { protocol: { seeds, rounds, level: 2, limit: LIMIT, switchTime: SWITCH_TIME }, results, raw };
}
