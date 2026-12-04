import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { benchmark } from '../game/simulation.js';

const { raw, ...report } = benchmark();
mkdirSync('docs', { recursive: true });
writeFileSync('assets/benchmark.json', JSON.stringify(report, null, 2) + '\n');
writeFileSync('docs/benchmark-decisions.jsonl.gz', gzipSync(raw.map(r => JSON.stringify(r)).join('\n') + '\n'));
console.table(Object.entries(report.results).map(([policy, { all }]) => ({
  policy, fights: all.n, boss: all.bossWins, player: all.playerWins, timeout: all.timeouts,
  bossDamage: all.bossDamage.toFixed(1), playerDamage: all.playerDamage.toFixed(1),
  seconds: all.duration.toFixed(1), updates: all.updates
})));
