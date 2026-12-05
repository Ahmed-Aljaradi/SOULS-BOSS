export const strategies = ['Pressure', 'Intercept', 'Feint', 'Skybreaker', 'Siege'];
export const features = ['bias', 'attacks', 'dodges', 'jumps', 'blocks', 'distance', 'reversals', 'reaction', 'heals', 'initiative', 'airborne', 'healing', 'parries', 'parryRate', 'blocked', 'guardTime', 'missedParries', 'counters', 'platformLandings', 'airTime', 'westTime', 'choirTime', 'eastTime', 'groundTime', 'repeatedAttack'];
const size = features.length;
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class Bandit {
  constructor(save) {
    this.updates = Number.isSafeInteger(save?.updates) ? Math.max(0, save.updates) : 0;
    this.weights = strategies.map((_, i) => {
      const row = save?.weights?.[i];
      const compatible = Array.isArray(row) && ([12, 18, size].includes(row.length)) && row.every(Number.isFinite);
      return Array.from({length:size}, (_, j) => compatible ? clamp(row[j] ?? 0, -3, 3) : 0);
    });
  }

  estimates(context, legal) {
    return legal.map(arm => dot(this.weights[arm], context));
  }

  select(context, legal, random) {
    const scores = this.estimates(context, legal);
    const best = Math.max(...scores);
    const ties = legal.filter((_, i) => scores[i] === best);
    const explored = random() < 0.16;
    const pool = explored ? legal : ties;
    return { arm: pool[Math.floor(random() * pool.length)], explored, greedy: ties.length === 1 ? ties[0] : null, scores };
  }

  learn(arm, context, reward) {
    const row = this.weights[arm];
    const before = dot(row, context);
    const error = clamp(reward, -1, 1) - before;
    const rate = 0.26 / (0.25 + dot(context, context));
    this.weights[arm] = row.map((v, i) => clamp(v * 0.998 + rate * error * context[i], -3, 3));
    this.updates++;
    return { before, after: dot(this.weights[arm], context), updates: this.updates };
  }

  save() {
    return { weights: this.weights, updates: this.updates };
  }
}

export class Observations {
  constructor() {
    this.events = [];
  }

  record(time, kind, value = 1) {
    this.events.push({ time, kind, value });
  }

  context(time, distance, player) {
    this.events = this.events.filter(event => time - event.time <= 7);
    const sum = kind => this.events.reduce((n, event) => n + (event.kind === kind ? event.value : 0), 0);
    const count = kind => this.events.filter(event => event.kind === kind).length;
    const rate = (kind, norm) => clamp(sum(kind) / norm, 0, 1);
    const terrain = this.events.filter(event => event.kind === 'terrain');
    const share = kind => terrain.filter(event => event.value === kind).length/Math.max(1, terrain.length);
    const attacks = this.events.filter(event => event.kind === 'attack');
    const repeats = attacks.filter((event, i) => i > 0 && event.value === attacks[i-1].value).length;
    return [1, clamp(attacks.length/14,0,1), rate('dash', 6), rate('jump', 8), rate('block', 4),
      clamp((sum('distance') + distance) / (count('distance') + 1) / 450, 0, 1),
      rate('reverse', 10), count('reaction') ? rate('reaction', count('reaction')) : 0.5,
      rate('heal', 2), clamp((sum('advance') + 3) / 6, 0, 1),
      Number(player.y > 28), Number(player.action?.type === 'heal'),
      rate('parryAttempt', 5), rate('parrySuccess', Math.max(1,count('parryAttempt'))),
      rate('blocked', 5), rate('heldBlock', 28), rate('parryFail', 5), rate('counter', 4),
      rate('platformLand', 5), share('air'), share('west'), share('choir'), share('east'), share('ground'),
      repeats/Math.max(1,attacks.length-1)];
  }
}
