# Adaptive boss research

## Model and observations

The boss selects one of five tactical arms after recovering. Phase, distance and elevation gate the moves available to every policy. Pressure covers sword combos, thrusts and Burning Sword. Intercept covers guard and counters, with Flame Counter eligible after a recent close-range attack. Feint includes delayed cuts and Flame Eruption. Skybreaker includes overhead strikes, Crimson Leap and Meteor Storm. Siege includes thrusts and the long-range fire attacks. The seeded move selection favors available fire moves in later phases and avoids repeating the previous move when the selected pool has an alternative. The guard can flow into a separately telegraphed riposte within the same tactic.

Each arm has a 25-element linear predictor. The original 18 inputs describe attacks, dodges, jumps, guarding, spacing, reactions, healing, and parry and counter behavior. Seven additional inputs measure platform landings, time airborne, time on each of the three platforms, ground time, and the fraction of consecutive attacks that repeat the same type. The engine observes accepted actions and samples terrain and movement every 0.25 seconds within a seven-second window. Saved 12- and 18-feature models retain their original weights and initialize new inputs at zero. A missing reaction observation uses 0.5. Perfect parries contribute direct boss HP damage to the decision reward. Posture feeds into the reward through the resulting HP exchanges.

On 16% of adaptive decisions, the policy explores uniformly among legal arms. Otherwise it chooses the arm with the highest dot product, using seeded random tie breaking. After the attack and its recovery, or an interrupt or fight ending, it learns from the health damage actually exchanged within that decision. The reward is

```
r = clip((boss_damage - 0.72 * player_damage - whiff_penalty) / 42, -1, 1)
whiff_penalty = 0.9 when boss_damage = 0, otherwise 0
error = r - dot(w, x)
w' = clip(0.998 * w + 0.26 * error * x / (0.25 + dot(x, x)), -3, 3)
```

One tactic is active at a time. It cannot choose a future input, redirect a committed attack, change recovery or damage based on model weights, or change committed hazard positions. The shared engine passes all collisions, resources, hitstop, and phase scaling through common rules. Classic advances through a deterministic tactic sequence with a range fallback. Random samples uniformly from the same legal tactic set.

Each completed decision logs the context, legal arms, selected arm, move and phase, fight time, net HP exchanged, bounded reward and, for adaptive trials, exploration status, scores, and prediction before and after training. The site stores the adaptive weights, settings, personal record and up to 50 finished human fights in local storage. Completed updates are also checkpointed when the page is hidden or left during a fight. Live simulated examples use a separate model and are excluded from both cached benchmark and local human telemetry. The local lab reports damage success by selected move and changes in tactic shares across completed Adaptive duels from the current combat version. Older logs remain available in the local export.

## Protocol and measured results

Run `npm run benchmark` to regenerate the checked-in JSON summary and gzip-compressed JSONL experiment log. Tests regenerate the full benchmark and compare both files. The 60 Hz simulation applies the same hitstop as human play. A separate seeded player PRNG avoids coupling player choices directly to the boss's exploration draws. Each policy faces five controllers using the same seeds and inputs determined by its observed fight state. Seeds 1–12 and eight ordered fights per style are reused across policies. Each fight starts in Guardian. Reaching 65% boss health unlocks the second phase, and bringing it below 30% unlocks the third. Health, stamina, and positions reset at each bout. Only the adaptive policy carries a model across the eight bouts in each seed/style series. After 75 active simulation seconds, an unfinished bout is scored as a timeout. The switching controller changes from aggressive to evasive at 9 seconds if it survives that long.

| Style | Fixed boss wins | Random boss wins | Adaptive boss wins |
| --- | ---: | ---: | ---: |
| Aggressive | 21 / 96 | 18 / 96 | 43 / 96 |
| Defensive | 1 / 96 | 6 / 96 | 17 / 96 |
| Evasive | 26 / 96 | 30 / 96 | 39 / 96 |
| Balanced | 9 / 96 | 16 / 96 | 33 / 96 |
| Switching | 25 / 96 | 27 / 96 | 46 / 96 |

The adaptive policy made 2,907 updates across 1,025 Pressure, 534 Intercept, 363 Feint, 302 Skybreaker, and 683 Siege selections. These frequencies include the effect of legal-arm gating. Adaptive won 178 bouts, fixed 82, and random 97. Adaptive mean reward was 0.047 in bout one and 0.069 in bout eight.

The post-switch chart aligns rewards by the first decision chosen after nine seconds. The descriptive speed measure requires samples at decisions 4–6 to estimate a reference. In the adaptive switching sample, 11 bouts supplied a fourth post-switch decision and none supplied a sixth. Read the curve with the sample count at each point.

## Limitations

- Each controller uses a scripted response menu. Defensive agents with consistent parries performed particularly well. Human play could have a different policy ranking.
- The seven-second observation window mixes behavior before and after a style switch. The aggregate comparison cannot attribute gains to any individual feature.
- The benchmark compares these implementations on one level in one arena. It does not isolate the benefit of context from the benefit of learning, estimate statistical significance, or measure human enjoyment.
- The proxy reward trades health damage against damage taken. It does not directly optimize wins, enjoyment, fairness, or learning speed.
- The logged outcomes are measurements from the evaluated runs. Counterfactual outcomes for unselected tactics are unavailable.
- The browser renders with Canvas 2D. Automated cadence testing covers the test machine and CI runner. Performance on the named Intel Core i7-6820HQ hardware was not measured.

## References

1. Li, Chu, Langford, and Schapire (2010). [A Contextual-Bandit Approach to Personalized News Article Recommendation](https://arxiv.org/abs/1003.0146). This game uses linear epsilon-greedy prediction rather than the paper's LinUCB algorithm.
2. Sutton and Barto (2018). [Reinforcement Learning: An Introduction, Second Edition](https://mitpress.mit.edu/9780262039246/reinforcement-learning/). Bandit exploration and incremental estimates.
3. Fiedler (2004). [Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/). Fixed-step simulation and render integration.
