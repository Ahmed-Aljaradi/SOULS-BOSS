# SOULS BOSS

**Every victory makes you stronger. Every battle teaches your enemy.**

### [▶ PLAY NOW](https://ahmed-aljaradi.github.io/SOULS-BOSS/) · [Download v1.2.0](https://github.com/Ahmed-Aljaradi/SOULS-BOSS/releases/download/v1.2.0/SOULS-BOSS.zip) · [PDF User Guide](https://ahmed-aljaradi.github.io/SOULS-BOSS/output/pdf/souls-boss-user-guide.pdf)

On your first game, **Start Game** plays the full opening cinematic before the fight. The online and offline editions both include the cinematic, narration, and score. To play offline, extract the release ZIP and open **PLAY.html** in a desktop browser.

A single-arena dark fantasy boss rush by **Ahmed Aljaradi**. Duel the Hollow Sovereign, improve your build after each victory, and face an opponent that learns which tactics work against you. The playable game and headless experiment share the same deterministic combat engine.

![The Wanderer faces the Hollow Sovereign in the ruined cathedral](docs/readme-cover.png)

[Title screen](output/playwright/menu.png) · [Perfect parry](output/playwright/parry.png) · [v1.1.0 gameplay recording](output/playwright/duel.webm) · [Research Lab](output/playwright/research.png) · [Research methodology and limitations](docs/RESEARCH.md)

## Play

- **Adaptive Mode** updates a contextual bandit from actual damage exchanged during its tactics. Learning persists on this browser and can be reset in Settings.
- **Classic Mode** cycles through a fixed repertoire for a stable practice opponent.
- **AI vs AI** runs the same combat with a simulated player. Choose an aggressive, defensive, evasive, balanced, or switching opponent, the boss policy, and optionally a seed.
- **Research Lab** shows seeded policy comparisons and a separate view for finished human duels on your device.

| Action | Input |
| --- | --- |
| Move | A / D |
| Jump and double jump | Space. Hold to rise higher. |
| Drop through a platform | Down + Space (S also works) |
| Aim an airborne strike | Up or Down + J / K (W and S also work) |
| Light attack and three-hit combo | J / left mouse |
| Heavy attack | K |
| Directional dodge | Left Shift |
| Block or perfect parry | Hold L / right mouse to block. Tap within about 120 ms of impact to parry. |
| Critical counter | Use light or heavy attack at close range while the boss’s posture is broken. |
| Heal | Q |
| Pause / controls / retry | Escape / ? / R after defeat |

Tap guard within about 120 ms of a parryable hit to deal 14 boss HP and 38 posture damage. At full posture, the boss staggers for one close-range critical. Dashed amber markings and the **Evade** label identify unblockable fire hazards. The flaming sword strikes still accept a parry. You can dash once per jump and regain your aerial dash when you land.

The two lower stone platforms lead to the elevated choir platform. Jump through from below, land from above, and hold Down while pressing Jump to drop back into melee range. The Guardian uses sword attacks and can vault into a high strike. At 65% health the Infernal Sovereign adds fire waves, eruptions, embers, and a burning blade. Below 30%, Abyssal Wrath can also leap onto platforms, drop meteors, and ignite two ground sections. A roof blocks falling meteors from hitting you underneath, and an unmarked floor lane remains open during Hellfire Floor.

After a victory, choose an upgrade and enter the next level with restored resources. Your personal best is the highest boss level you reached in human play. Retry restores the current bout and keeps its upgrades.

Use Settings to adjust Master, Music, Sound Effects, and Ambient Volume or mute the mix. Sound starts with your first interaction.

### Play with a DualShock 4

Connect the controller with a data-capable micro-USB cable, or pair it over Bluetooth if your device exposes it to the browser. Open the game in a desktop browser, click the game once to give it focus and unlock audio, then press a controller button.

| Action | PlayStation control |
| --- | --- |
| Move | Left stick or D-pad |
| Jump / double jump | ✕ |
| Dodge / dash | ○ |
| Heal | □ |
| Light attack / heavy attack | R1 / R2 |
| Block / perfect parry | Hold L1 / tap L2 |
| Aim an aerial strike | Up or Down + R1 / R2 |
| Drop through a platform | Down + ✕ |
| Pause / resume | OPTIONS |
| Controls during the fight | △ |
| Navigate / confirm / back in menus | Left stick or D-pad / ✕ / ○ |

The fight controls follow the PlayStation layout in [FromSoftware's Elden Ring manual](https://www.fromsoftware.jp/manual/eldenring/ps4/operation.html). L2 triggers the game's timed parry. For pairing instructions, see [PlayStation Support](https://www.playstation.com/en-gb/support/hardware/ps4-pair-dualshock-4-wireless-with-pc-or-mac/).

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
| Fixed | 82 / 480 | 398 / 480 | 17.1% | 163.6 HP | 330.2 HP | 15.2 s |
| Random | 97 / 480 | 383 / 480 | 20.2% | 149.4 HP | 321.0 HP | 15.0 s |
| Adaptive | 178 / 480 | 302 / 480 | 37.1% | 154.8 HP | 301.9 HP | 14.1 s |

No bouts timed out. Adaptive made **2,907 online updates** and won 46/96 against the switching opponent, versus 25/96 for fixed and 27/96 for random. This run uses the three-phase cathedral, scripted opponents, and 25 model features. See the [cached summary](assets/benchmark.json) and [raw decision logs](docs/benchmark-decisions.jsonl.gz).

## Architecture

```mermaid
flowchart LR
    I["Human input or scripted duelist"] --> G["Shared 60 Hz combat rules"]
    G --> O["Observable combat events"]
    O --> C["25 context features"]
    C --> P["Fixed, random or online epsilon-greedy policy"]
    P --> T["Legal tactic and attack wind-up"]
    T --> G
    G --> R["Bounded damage reward"]
    R --> W["Update selected tactic weights"]
    W --> P
    G --> V["Canvas animation and audio"]
    R --> D["Decision logs and Research Lab"]
```

[Combat](game/combat.js) owns timing and progression, with [Arena](game/arena.js) handling one-way surfaces and [Fire](game/fire.js) handling timed hazards. [Learning](game/learning.js) owns context and weights. [Simulation](game/simulation.js) runs both the browser's AI duelist and the headless benchmark. [App](game/app.js) handles input, menus, resources and persistence. [Art](game/art.js) and [audio](game/audio.js) render the same combat events.

## License and attribution

Copyright 2026 Ahmed Aljaradi. Original code is released under the [MIT License](LICENSE). The crest and orchestral score were created for SOULS BOSS. The cathedral and original character sheets were produced using ImageGen, then registered and packed into the game’s pose atlases. [Art assets and animation workflow](docs/ART.md). The browser uses system serif and sans-serif fonts. The PDF uses standard PDF fonts. Playwright is a development dependency under Apache 2.0. The game serves all of its audio locally. [Audio system and sources](docs/AUDIO.md) · [Audio credits](assets/audio/CREDITS.txt).
