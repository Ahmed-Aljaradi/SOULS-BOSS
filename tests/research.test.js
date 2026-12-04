import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { benchmark, policies, presets, summarize } from '../game/simulation.js';

test('seeded benchmark repeats byte-for-byte at the report level', () => {
  const options={seeds:2,rounds:2};
  const one=benchmark(options);
  const two=benchmark(options);
  assert.deepEqual(one,two);
  assert.equal(one.raw.length,60);
  assert.ok(one.results.adaptive.all.updates>0);
  assert.equal(one.results.fixed.all.updates,0);
  assert.equal(one.results.random.all.updates,0);
});

test('published benchmark matches a fresh run and every graph series matches the raw data', () => {
  const published=JSON.parse(readFileSync(new URL('../assets/benchmark.json',import.meta.url)));
  const raw=gunzipSync(readFileSync(new URL('../docs/benchmark-decisions.jsonl.gz',import.meta.url)))
    .toString().trim().split('\n').map(line=>JSON.parse(line));
  const {raw:reproduced,...summary}=benchmark({seeds:published.protocol.seeds,rounds:published.protocol.rounds});
  assert.deepEqual(raw,reproduced);
  assert.deepEqual(summary,published);
  for(const policy of policies) {
    const rows=raw.filter(row=>row.policy===policy);
    assert.equal(rows.length,480);
    assert.deepEqual(summarize(rows),published.results[policy].all);
    for(const style of presets) assert.deepEqual(summarize(rows.filter(row=>row.style===style)),published.results[policy].styles[style]);
    for(const [round,stats] of published.results[policy].rounds.entries()){
      const bout=rows.filter(row=>row.round===round);
      const decisions=bout.flatMap(row=>row.log);
      assert.equal(stats.n,decisions.length);
      assert.equal(stats.bossRate,bout.filter(row=>row.status==='defeat').length/bout.length);
      assert.equal(stats.reward,decisions.reduce((sum,d)=>sum+d.reward,0)/decisions.length);
    }
  }
});
