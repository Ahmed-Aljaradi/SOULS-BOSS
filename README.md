# SOULS BOSS

**Every victory makes you stronger. Every battle teaches your enemy.**

### [▶ PLAY NOW](https://ahmed-aljaradi.github.io/souls-boss/) · [Download and Play](https://github.com/Ahmed-Aljaradi/souls-boss/releases/download/v1.0.1/SOULS-BOSS.zip?download=1) · [PDF User Guide](https://ahmed-aljaradi.github.io/souls-boss/output/pdf/souls-boss-user-guide.pdf)

If GitHub Pages is unreachable, download the ZIP, extract it, and open **PLAY.html** in a desktop browser. The downloaded game runs offline without an install, server, or GitHub account.

A single-arena dark fantasy boss rush by **Ahmed Aljaradi**. Duel the Hollow Sovereign, improve your build after each victory, and face an opponent that learns which tactics work against you. The playable game and headless experiment share the same deterministic combat engine.

![Live duel in the ruined cathedral with the Wanderer and the Hollow Sovereign](output/playwright/arena.png)

[Title screen](output/playwright/menu.png) · [Gameplay GIF](output/playwright/duel.gif) · [Research Lab](output/playwright/research.png) · [Research methodology and limitations](docs/RESEARCH.md)

## Play

- **Adaptive Mode** updates a contextual bandit from actual damage exchanged during its tactics. Learning persists on this browser and can be reset in Settings.
- **Classic Mode** cycles through a fixed repertoire for a stable practice opponent.
- **AI vs AI** runs the same combat with a simulated player. Choose an aggressive, defensive, evasive, balanced, or switching opponent, the boss policy, and optionally a seed.
- **Research Lab** shows seeded policy comparisons and a separate view for finished human duels on your device.

| Action | Input |
| --- | --- |
| Move | A / D |
| Jump and double jump | Space |
| Light attack and three-hit combo | J / left mouse |
| Heavy attack | K |
| Directional dodge | Left Shift |
| Block or parry | Hold L / right mouse. Start the guard just before impact to parry |
| Heal | Q |
| Pause / controls / retry | Escape / ? / R after defeat |

Read the wind-up, evade the hit, and punish recovery. Dash invulnerability is brief. Jump ground waves. After a victory, choose an upgrade and enter the next level with restored resources. Your personal best is the highest boss level you reached in human play. Retry restores the current bout and keeps its upgrades.

## Run on Windows or locally

Install Node.js 22 or newer. Open PowerShell in the checkout and start the static server.

```powershell
git clone https://github.com/Ahmed-Aljaradi/souls-boss.git
cd souls-boss
npm.cmd start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in Edge, Chrome, or another modern browser with a keyboard. The served game has zero runtime dependencies. It uses Canvas 2D, DOM, Web Audio and local storage. Windows play uses the desktop browser.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run benchmark
npx.cmd playwright install chromium
npm.cmd run test:browser
```

Set `SB_BASE_URL` to the deployed site URL, including the trailing slash, to run the same browser tests against Pages. Set `SB_BROWSER_CHANNEL=msedge` to use an installed Edge on Windows. GitHub Actions runs the automated suites before deploying.

## Benchmark

Each policy faced five scripted styles at level 2 over 12 seeds and eight ordered bouts per seed and style. All policies used the same fixed-step game. The adaptive weights persisted within each eight-bout series.

| Boss policy | Boss wins | Player wins | Boss win rate | Boss damage per fight | Player damage per fight | Mean duration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fixed | 439 / 480 | 41 / 480 | 91.5% | 227.0 HP | 265.1 HP | 17.4 s |
| Random | 422 / 480 | 58 / 480 | 87.9% | 222.9 HP | 269.8 HP | 17.7 s |
| Adaptive | 449 / 480 | 31 / 480 | 93.5% | 219.3 HP | 256.8 HP | 17.0 s |

There were zero timeouts. Adaptive made **4,450 online updates** and led in aggregate win rate, while losing the comparison against the switching opponent (86/96 versus fixed 94/96 and random 91/96). The results describe the scripted agents and current reward. See the [cached summary](assets/benchmark.json) and [raw decision logs](docs/benchmark-decisions.jsonl.gz).

## Architecture

```mermaid
flowchart LR
    I["Human input or scripted duelist"] --> G["Shared 60 Hz combat rules"]
    G --> O["Observable combat events"]
    O --> C["12 context features"]
    C --> P["Fixed, random or online epsilon-greedy policy"]
    P --> T["Legal tactic and attack wind-up"]
    T --> G
    G --> R["Bounded damage reward"]
    R --> W["Update selected tactic weights"]
    W --> P
    G --> V["Canvas animation and audio"]
    R --> D["Decision logs and Research Lab"]
```

[Combat](game/combat.js) owns timing, collision and progression rules. [Learning](game/learning.js) owns context and weights. [Simulation](game/simulation.js) runs both the browser's AI duelist and the headless benchmark. [App](game/app.js) handles input, menus, resources and persistence. [Art](game/art.js) and [audio](game/audio.js) render the same combat events.

## License and attribution

Copyright 2026 Ahmed Aljaradi. Original code is released under the [MIT License](LICENSE). The crest, cathedral, characters, screenshots, and synthesized audio were created for SOULS BOSS. The browser uses system serif and sans-serif fonts. The PDF uses standard PDF fonts. Playwright is a development dependency under Apache 2.0. No external game art, audio, or runtime asset service is used.
