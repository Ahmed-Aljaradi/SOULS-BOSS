# Adaptive boss research

## Model and observations

The boss selects one of five tactical arms at the end of its recovery window. Pressure groups close slashes, combos and a forward thrust. Intercept groups guard and counterattacks. Feint groups a delayed strike and slash. Skybreaker groups overhead attacks and a jumping slam. Siege groups waves, thrust and the level-2 dark-energy attack. Distance and level gates apply equally to all policies. If a group has multiple eligible moves, the engine selects one with its seeded PRNG and avoids repeating the previous move when possible. The guard can flow into a separately telegraphed riposte within the same tactic.

Each independent arm has an 18-element linear value predictor. Its inputs are a bias, attack rate, dodge rate, jump rate, block rate, average combat distance, movement reversals, first response timing during a visible tell, healing rate, time spent moving toward the boss, airborne state, visible healing state, parry attempts, parry success rate, successful blocks, time spent guarding, failed parries, and counters. Saved weights for the original 12 features carry forward and the six new weights start at zero. Event-based features use a trailing seven-second window. The engine records accepted actions and samples distance and movement every 0.25 seconds. It normalizes the measurements to [0, 1]. A missing reaction observation uses 0.5. Successful parries contribute direct boss HP damage to the decision reward. Posture affects the reward through resulting HP exchanges.

On 16% of adaptive decisions, the policy explores uniformly among legal arms. Otherwise it chooses the arm with the highest dot product, using seeded random tie breaking. After the attack and its recovery, or an interrupt or fight ending, it learns from the health damage actually exchanged within that decision. The reward is

```
r = clip((boss_damage - 0.72 * player_damage - whiff_penalty) / 42, -1, 1)
whiff_penalty = 0.9 when boss_damage = 0, otherwise 0
error = r - dot(w, x)
w' = clip(0.998 * w + 0.26 * error * x / (0.25 + dot(x, x)), -3, 3)
```

One tactic is active at a time. It cannot choose a future input, redirect a committed attack, change recovery or damage based on model weights, or trigger an out-of-range teleport. The shared engine passes all collisions, resources, hitstop, and phase scaling through common rules. Classic advances through a deterministic tactic sequence with a range fallback. Random samples uniformly from the same legal tactic set.

Each completed decision logs the context, legal arms, selected arm and move, time, net HP exchanged, bounded reward and, for adaptive trials, exploration status, scores, and prediction before and after training. The site stores the adaptive weights, settings, personal record and up to 50 finished human fights in local storage. Live simulated examples use a separate model and are excluded from both cached benchmark and local human telemetry. Local charts display fights from the current combat version. Older logs remain available in the local export.

## Protocol and measured results

Run `npm run benchmark` to regenerate the checked-in JSON summary and gzip-compressed JSONL experiment log. Tests regenerate the full benchmark and compare both files. The 60 Hz simulation applies the same hitstop as human play. A separate seeded player PRNG avoids coupling player choices directly to the boss's exploration draws. Each policy faces five controllers using the same seeds and inputs determined by its observed fight state. Seeds 1–12 and eight ordered fights per style are reused across policies. Level 2 unlocks the complete move set. Health, stamina, and positions reset at each bout. Only the adaptive policy carries a model across the eight bouts in each seed/style series. After 75 active simulation seconds, an unfinished bout is scored as a timeout. The switching controller changes from aggressive to evasive at 9 seconds if it survives that long.

| Style | Fixed boss wins | Random boss wins | Adaptive boss wins |
| --- | ---: | ---: | ---: |
| Aggressive | 24 / 96 | 44 / 96 | 48 / 96 |
| Defensive | 5 / 96 | 5 / 96 | 11 / 96 |
| Evasive | 23 / 96 | 20 / 96 | 32 / 96 |
| Balanced | 15 / 96 | 17 / 96 | 31 / 96 |
| Switching | 30 / 96 | 36 / 96 | 54 / 96 |

The adaptive policy's mean decision reward increased from 0.055 in bout 1 to 0.103 in bout 5 and finished at 0.079. The 3,597 adaptive decisions comprised 1,128 Pressure, 636 Intercept, 424 Feint, 719 Skybreaker, and 690 Siege selections. Frequency includes the effect of legal-arm gating. Adaptive won 176 bouts, fixed 97, and random 122.

The post-switch chart aligns rewards by the first decision chosen after 9 seconds. The descriptive speed measure is the earliest of the first six points within 0.03 below the mean at points 4–6. It returned decision 1 for all three policies in this sample. This measure has weak discrimination in this experiment. It uses surviving fights and a reference calculated from later outcomes. Use the reward curve, sample counts, and switching results together.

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
