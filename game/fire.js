import { ARENA_LEFT, ARENA_RIGHT, platforms, onPlatform } from './arena.js';
import { clamp } from './learning.js';

export const fireMoves = {
  infernalWave: { label:'Infernal Wave', phase:2, wind:.90, live:.24, recover:.86, pose:'overhead', fire:'wave', damage:24 },
  eruption: { label:'Flame Eruption', phase:2, wind:1.00, live:.66, recover:.78, pose:'overhead', fire:'eruption', damage:27 },
  barrage: { label:'Ember Barrage', phase:2, wind:.88, live:.56, recover:.85, pose:'thrust', fire:'barrage', damage:18 },
  burningSword: { label:'Burning Sword', phase:2, wind:.71, live:.94, recover:.91, pose:'slash', fire:'blade', reach:164, top:147, damage:19, cuts:[0,.38,.78], rush:160 },
  meteors: { label:'Meteor Storm', phase:3, wind:1.15, live:1.08, recover:.84, pose:'overhead', fire:'meteors', damage:26 },
  crimsonLeap: { label:'Crimson Leap', phase:3, wind:1.04, live:.46, recover:1.01, pose:'slam', fire:'leap', damage:31 },
  hellfire: { label:'Hellfire Floor', phase:3, wind:1.19, live:1.50, recover:.76, pose:'overhead', fire:'floor', damage:23 },
  flameCounter: { label:'Flame Counter', phase:2, wind:.53, live:.19, recover:.91, pose:'thrust', fire:'blade', reach:172, top:145, damage:29, cuts:[0], rush:295 }
};

const inside = (x, left, right) => x >= left && x <= right;
const boundX = x => clamp(x, ARENA_LEFT, ARENA_RIGHT);
const zone = (kind, x, y, half, height, delay, duration) => ({
  kind, x, y, half, height, delay, duration, age:0, hit:false
});

export function firePlan(action, player, boss) {
  const { fire } = action.spec;
  const { x, y } = player;
  const dir = action.dir;
  const target = platforms.find(platform => onPlatform(x, platform) && y >= platform.y - 12);
  const deck = target?.y ?? 0;
  const zones = [];
  const shots = [];
  const pulse = (kind, at, base, half, height, offset, duration) =>
    zones.push(zone(kind, boundX(at), base, half, height, action.wind + offset, duration));

  if (fire === 'wave') {
    shots.push({ at:action.wind, dir, y:24, vx:dir*440, vy:0, gravity:0, radius:31, life:1.8, kind:'flameWave' });
  }
  if (fire === 'eruption') {
    pulse('eruption', x, deck, 58, 118, 0, .34);
    pulse('eruption', x + (x > 720 ? -152 : 152), deck, 48, 106, .31, .29);
  }
  if (fire === 'barrage') {
    const distance = Math.max(110, Math.abs(x - boss.x));
    const middle = clamp((y+42-91)*335/distance, -100, 240);
    for (const [i, offset] of [-115, 0, 115].entries()) {
      shots.push({ at:action.wind+i*.17, dir, y:91, vx:dir*335, vy:middle+offset, gravity:offset*.22,
        radius:17, life:Math.min(3.55, distance/335+1), kind:'ember' });
    }
  }
  if (fire === 'meteors') {
    const side = x < 720 ? 1 : -1;
    for (const [i, offset] of [0, 188, -140].entries()) {
      const at = boundX(x + side*offset);
      const surface = platforms.find(platform => onPlatform(at, platform))?.y ?? 0;
      pulse('meteor', at, surface, 39, 555-surface, i*.26, .27);
    }
  }
  if (fire === 'leap') {
    action.landingX = boundX(clamp(x, boss.x-480, boss.x+480));
    const platform = target && onPlatform(action.landingX, target) ? target : null;
    action.landingY = platform?.y ?? 0;
    pulse('leap', action.landingX, action.landingY, 119, 92, 0, .39);
  }
  if (fire === 'floor') {
    const center = x < 560 ? 350 : x > 880 ? 1090 : 720;
    const other = center === 720 ? (x < 720 ? 1090 : 350) : center === 350 ? 1090 : 350;
    for (const at of [center, other]) pulse('floor', at, 0, 133, 47, 0, 1.50);
  }
  return { zones, shots };
}

export function advanceFire(fight, action, dt) {
  const { boss, player } = fight;
  const { zones, shots } = action.firePlan;
  while (shots.length && shots[0].at <= action.t) {
    const shot = shots.shift();
    fight.projectiles.push({ ...shot, x:boss.x+shot.dir*61, damage:action.spec.damage });
    fight.emit('fireCast', boss.x+shot.dir*61, shot.y, { name:action.name });
  }
  for (const hazard of zones) {
    const wasActive = hazard.age >= hazard.delay;
    hazard.age += dt;
    if (hazard.age < hazard.delay || hazard.age >= hazard.delay + hazard.duration) continue;
    if (!wasActive) fight.emit('fireImpact', hazard.x, hazard.y, { name:action.name, half:hazard.half });
    if (!hazard.hit && inside(player.x, hazard.x-hazard.half-14, hazard.x+hazard.half+14) &&
        player.y+85 > hazard.y && player.y+10 < hazard.y+hazard.height &&
        fight.hitPlayer(action.spec.damage*boss.power, hazard.x, false, false) !== 'evade') hazard.hit = true;
  }
}

export function advanceFireShot(shot, fight, dt) {
  shot.life -= dt;
  shot.x += shot.vx*dt;
  shot.y += shot.vy*dt;
  shot.vy += shot.gravity*dt;
  if (shot.life <= 0 || shot.x < ARENA_LEFT-42 || shot.x > ARENA_RIGHT+42 || shot.y < -35 || shot.y > 620) return false;
  if (Math.abs(shot.x-fight.player.x) < shot.radius+15 && shot.y+shot.radius > fight.player.y+12 &&
      shot.y-shot.radius < fight.player.y+91) {
    return fight.hitPlayer(shot.damage*fight.boss.power, shot.x-shot.dir*30, false, false) === 'evade';
  }
  return true;
}
