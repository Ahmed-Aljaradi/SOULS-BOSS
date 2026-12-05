import { expect, test } from '@playwright/test';

test('audio unlock, battle stems, timed cues and mixer controls work in the game', async ({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { fight, sound };'});
  });
  await page.goto('./');
  const audio = callback=>page.evaluate(async source=>{
    const {sound,fight}=await import('./game/app.js');
    return Function('sound','fight','return ('+source+')(sound,fight)')(sound,fight);
  },callback.toString());
  expect(await audio(sound=>Boolean(sound.context))).toBe(false);
  await page.getByRole('button',{name:'Adaptive Mode'}).click();
  await expect.poll(()=>audio(sound=>({
    running:sound.context?.state==='running',
    menu:Boolean(sound.sessions.menu?.tracks[0]),
    foley:Boolean(sound.effectsBuffer),
    ambience:Boolean(sound.sessions.ambient?.tracks[0])
  }))).toEqual({running:true,menu:true,foley:true,ambience:true});

  await page.getByRole('button',{name:'Start Game'}).click();
  await expect.poll(()=>audio(sound=>sound.sessions.battle?.tracks.filter(Boolean).length)).toBe(3);
  await expect.poll(()=>audio(sound=>sound.sessions.stinger?.tracks[0]?.source.buffer.duration)).toBeGreaterThan(4.5);
  expect(await audio(sound=>sound.sessions.battle.tracks.map(track=>track.source.loopEnd))).toEqual([32,32,32]);
  await audio((sound,fight)=>{
    fight.nextTurn=Infinity;
    window.originalTracks=sound.sessions.battle.tracks.map(track=>track.source);
    window.heard=[];
    window.deathTitles=[];
    const effect=sound.effect.bind(sound);
    sound.effect=(cue,event)=>{
      const before=sound.voices.size;
      effect(cue,event);
      if (sound.voices.size>before) {
        window.heard.push(cue);
        if (cue==='death') window.deathTitles.push(document.querySelector('#panel h2')?.textContent);
      }
    };
  });

  await page.keyboard.down('Space');
  await page.waitForFunction(()=>window.heard.includes('jump'));
  await page.keyboard.up('Space');
  await page.keyboard.press('Space');
  await expect.poll(()=>audio(()=>window.heard.includes('doubleJump'))).toBe(true);
  expect(await audio(()=>window.heard.filter(cue=>['light','heavy','parry'].includes(cue)))).toEqual([]);
  await page.keyboard.press('KeyJ');
  await expect.poll(()=>audio(()=>window.heard.includes('light')&&window.heard.includes('miss'))).toBe(true);
  await audio((sound,{boss})=>{boss.hp=Math.floor(boss.maxHp*.62);});
  await expect(page.locator('#phase')).toHaveText('Infernal Sovereign');
  await expect.poll(()=>audio(sound=>sound.sessions.battle.tracks[1].level.gain.value)).toBeGreaterThan(.56);
  await audio((sound,{boss})=>{boss.hp=Math.floor(boss.maxHp*.26);});
  await expect(page.locator('#phase')).toHaveText('Abyssal Wrath');
  await expect.poll(()=>audio(sound=>sound.sessions.battle.tracks[2].level.gain.value)).toBeGreaterThan(.58);
  expect(await audio(sound=>window.originalTracks.every((source,i)=>sound.sessions.battle.tracks[i].source===source))).toBe(true);

  await audio((sound,fight)=>{
    const {player,boss}=fight;
    boss.x=player.x+62;
    player.parry=.10;
    fight.hitPlayer(25,boss.x);
  });
  await expect.poll(()=>audio(()=>window.heard.includes('parry'))).toBe(true);
  await audio((sound,fight)=>{
    fight.player.parry=0;
    fight.player.block=.25;
    fight.player.invulnerable=0;
    fight.hitPlayer(23,fight.boss.x);
    fight.player.parry=.001;
  });
  await expect.poll(()=>audio(()=>window.heard.includes('block')&&window.heard.includes('failedParry'))).toBe(true);

  await audio((sound,fight)=>{fight.startMove('barrage');});
  await expect.poll(()=>audio(()=>window.heard.includes('fireball'))).toBe(true);
  await audio((sound,fight)=>{
    fight.projectiles.length=0;
    fight.player.invulnerable=3;
    fight.startMove('eruption');
  });
  await expect.poll(()=>audio(()=>window.heard.includes('explosion'))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading',{name:'Paused'})).toBeVisible();
  await expect.poll(()=>audio(sound=>sound.sessions.battle.gain.gain.value)).toBeLessThan(.25);
  await page.getByRole('button',{name:'Audio Settings'}).click();
  for (const [name,key] of [
    ['Master Volume','master'],['Music Volume','music'],['Sound Effects Volume','effects'],['Ambient Volume','ambient']
  ]) {
    await page.getByRole('slider',{name,exact:true}).press('Home');
    expect(await page.evaluate(key=>JSON.parse(localStorage.getItem('souls-boss-v1')).audio[key],key)).toBe(0);
    await page.getByRole('slider',{name,exact:true}).press('End');
  }
  await page.getByRole('checkbox',{name:'Mute all audio'}).check();
  await expect.poll(()=>audio(sound=>sound.master.gain.value)).toBeLessThan(.01);
  await page.getByRole('checkbox',{name:'Mute all audio'}).uncheck();
  await expect.poll(()=>audio(sound=>sound.master.gain.value)).toBeGreaterThan(.98);
  await expect(page.getByRole('link',{name:'Audio credits'})).toHaveAttribute('href','assets/audio/CREDITS.txt');
  await page.getByRole('button',{name:'Back'}).click();
  await page.getByRole('button',{name:'Resume'}).click();
  await expect.poll(()=>audio(sound=>sound.sessions.battle.gain.gain.value)).toBeGreaterThan(.80);
  expect(await audio(sound=>window.originalTracks.every((source,i)=>sound.sessions.battle.tracks[i].source===source))).toBe(true);

  await audio((sound,fight)=>{fight.boss.hp=0;});
  await expect.poll(()=>audio(sound=>sound.sessions.stinger?.tracks[0]?.source.buffer.duration)).toBeGreaterThan(7);
  await expect(page.getByRole('heading',{name:'BOSS DEFEATED'})).toBeVisible();
  await page.getByRole('button',{name:/Iron Pulse/}).click();
  await expect.poll(()=>audio(()=>window.heard.includes('levelUp'))).toBe(true);
  await audio((sound,fight)=>{fight.player.hp=0;});
  await expect(page.getByRole('heading',{name:'YOU DIED'})).toBeVisible();
  await expect.poll(()=>audio(sound=>sound.sessions.stinger?.tracks[0]?.source.buffer.duration)).toBeGreaterThan(5.3);
  expect(await audio(()=>['phaseRoar','wrathRoar','bossDefeat','death'].every(name=>window.heard.includes(name)))).toBe(true);
  expect(await audio(()=>window.deathTitles)).toEqual(['YOU DIED']);
  await expect.poll(()=>audio(sound=>sound.sessions.ambient.gain.gain.value)).toBeLessThan(.05);
  await page.getByRole('button',{name:'Retry'}).click();
  await expect.poll(()=>audio(sound=>sound.wet.gain.value)).toBeGreaterThan(.20);
  expect(errors).toEqual([]);
});

test('saved volume and mute persist while a legacy master value migrates',async({page})=>{
  await page.goto('./');
  await page.evaluate(()=>localStorage.setItem('souls-boss-v1',JSON.stringify({volume:.38})));
  await page.reload();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByRole('slider',{name:'Master Volume',exact:true})).toHaveValue('0.38');
  await page.getByRole('slider',{name:'Music Volume',exact:true}).press('Home');
  await page.getByRole('checkbox',{name:'Mute all audio'}).check();
  await page.reload();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByRole('slider',{name:'Master Volume',exact:true})).toHaveValue('0.38');
  await expect(page.getByRole('slider',{name:'Music Volume',exact:true})).toHaveValue('0');
  await expect(page.getByRole('slider',{name:'Sound Effects Volume',exact:true})).toHaveValue('0.83');
  await expect(page.getByRole('checkbox',{name:'Mute all audio'})).toBeChecked();
});
